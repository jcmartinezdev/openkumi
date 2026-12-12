// Superpowers: what a bot can do beyond its own tools, such as working in the user's Notion or
// researching a question properly. Every one ships with OpenKumi, as a folder in superpowers/<id>:
//   superpower.json   its name, what it is for and what a bot can do with it, its service, and how its app calls (a webhook)
//                     A service is at one address for everyone, or, for one each owner runs at home, at
//                     an address the owner gives when activating it (see ServiceAddress).
//   icon.svg          its app icon, on a square, with nothing outside a viewBox (the apps round its corners)
//   README.md         its page in the app
//   instructions.md   how the bot goes about it, read when a task calls for it
// and anything else the bot reads: more instructions, pages to show (show_page), and what its voice
// is told on a call (superpower.json "call").
// Beside them, categories.json lists the groups the catalog shows, in its order. A superpower names
// the ones it belongs to, as many as fit, so the same one can be found under each.
// A superpower has instructions, a service the bot signs in to and works in (over MCP, see mcp.ts),
// or both. Each is switched on for one bot at a time, by the owner; a bot cannot switch one on.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Allowance, NewPosts, PasswordSignIn, PowerSettings, Superpower, SuperpowerAction } from '@openkumi/shared'
import * as accounts from './accounts.ts'
import { announce } from './bots.ts'
import * as google from './google/account.ts'
import { HOME, ROOT, botDir, emit, privateDir, readSecrets, writeSecret } from './config.ts'
import { remove as removeHook } from './hooks.ts'
import * as mcp from './mcp.ts'
import { track } from './telemetry.ts'
import { kitSupport } from './video/index.ts'
import { type Kit, kitNote, videoBackends } from './video/kits.ts'

/** Where a superpower's tools come from: a service on the web, or a program run on this computer. */
export interface Service {
  name: string
  /** Where it is, when that is the same for everyone. */
  url?: string
  /** It is where each owner says it is: every bot has an address of its own, kept with its sign-in (mcp.ts). */
  address?: ServiceAddress
  /**
   * 'return-address': the bot does not register with the service. It says who it is with the
   * address its browser comes back to, as services that go by IndieAuth want (Home Assistant).
   */
  client?: 'return-address'
  command?: string
  args?: string[]
  /** What the bot asks the service for when it signs in. Without them, whatever the service offers. */
  scopes?: string[]
  /** Its tools that only read, by the service's own names, where the service does not say so itself. Only these can be watched. */
  reads?: string[]
  /** The only tools of the service a bot gets, by the service's own names, for a service that offers far more than the superpower is for. All of them when not given. */
  tools?: string[]
  /**
   * The bot signs in only inside its own browser, so the service is told of that way back alone.
   * For services that refuse the desktop app's address (openkumi://), and with it the sign-in.
   */
  botBrowserOnly?: boolean
  /**
   * With `botBrowserOnly`: the owner's own browser can sign in after all, by coming back to this
   * address on the computer it is on (http://127.0.0.1:<port>/), where the desktop app waits for it.
   * For a service that refuses openkumi:// but takes that, and whose page a bot's browser cannot
   * always get through (Canva's checks turn away a browser without a window).
   */
  loopback?: boolean
  /** What the owner and the bot are told when nothing answers at its address, such as an app on this computer that is not open. */
  unreachable?: string
}

/**
 * A service each owner runs themselves, such as at home: OpenKumi asks where it is, and looks for
 * the service there.
 */
export interface ServiceAddress {
  /** What the owner is asked, in a line. */
  ask: string
  /** An address like the one wanted, as an example. */
  example: string
  /** Where the service is at that address. The first of these that is there is used, so an older version's path can come second. */
  paths: string[]
  /** What the owner is told when none of the paths is there. */
  missing?: string
}

/**
 * How an app's webhook is set up, and how its calls are checked and read (hooks.ts). Each app does
 * these its own way, so each superpower says how in its superpower.json, under "hooks".
 */
export interface HookRecipe {
  /** What the owner does in the app, a step each; "{address}" stands for the address OpenKumi gives. */
  setup: string[]
  /** The header the app puts its signature in: an HMAC-SHA256 of the call's body made with the secret, written as `encoding` (hex unless said) after `prefix`. */
  signature: { header: string; encoding?: 'hex' | 'base64'; prefix?: string }
  /** What the app calls about. A call is about the first of these whose `when` values it has, by where they are in it ("data.id"). */
  events: { id: string; name: string; when: Record<string, string> }[]
  /** The values of a call that are passed on to a run, by where they are in it. Only ids, numbers and the like get through, never what someone wrote. */
  pass: string[]
  /** Where a call about a change holds what changed: the names of those fields are passed on. */
  changed?: string
}

/**
 * How OpenKumi follows work a bot handed to the superpower's app until it ends (follow.ts), without
 * a model: a tool that waits a while for it, called again and again, and one that looks at it in
 * between. Each app does these its own way, so the superpower says how in its superpower.json,
 * under "follow". Where a value is in an answer is written as a path of names: "thread.title".
 */
export interface FollowRecipe {
  /** What is followed, in a word, as the owner and the bot are told: "thread". */
  noun: string
  /** The argument both tools take its id in: "threadId". */
  id: string
  /** Waits a while for it to end. `going` says it is still going (the wait ran out); once not, `status` says how it ended. */
  wait: { tool: string; arguments?: Record<string, unknown>; going: string; status: string }
  /** Looks at it, first and between waits: what it is called, and whether it waits for the owner (true, or a count above 0). */
  look: { tool: string; arguments?: Record<string, unknown>; title: string; needsYou: string }
  /** How it ended, in the app's words: what counts as failed, and as stopped in the app. Any other end is done. */
  failed?: string[]
  stopped?: string[]
}

interface Manifest {
  name: string
  /** The groups it belongs to in the catalog, such as "Productivity" or "Travel". */
  categories?: string[]
  tagline: string
  /** What the bot is told the superpower is for, in a line. */
  summary: string
  can: string[]
  /** Its tagline and what it can do in other languages, by language ("es"), as the catalog shows them there. */
  translations?: Record<string, { tagline?: unknown; can?: unknown }>
  mcp?: (
    | {
        url: string
        scopes?: string[]
        botBrowserOnly?: boolean
        loopback?: boolean
        /**
         * For an app on this computer that writes down where it listens: the JSON file it writes
         * ("~/" for the home folder) and the key that holds its address there. Only an address on
         * this computer is taken; until there is one, `url` is used as it is.
         */
        origin?: { file: string; key: string }
        unreachable?: string
        /** What the owner does to sign a bot in, a step each ("{bot}" for its name), when the service's page asks for something they make first. */
        signInSteps?: string[]
      }
    | {
        /** Asked of the owner for each bot, in place of a `url`. The bot signs in inside its own browser alone. */
        address: ServiceAddress
        scopes?: string[]
        client?: 'return-address'
        unreachable?: string
      }
    | { command: string; args?: string[] }
  ) & { reads?: string[]; tools?: string[] }
  hooks?: HookRecipe
  follow?: FollowRecipe
  /**
   * What the bot's voice is told on a call (calls.ts), for a superpower the voice can use by itself,
   * such as hosting a game: a file of its folder, and the file in the bot's workspace where the bot
   * writes down what it makes ready for a call.
   */
  call?: { instructions: string; prepared?: string }
  site?: string
  /**
   * What it lets a bot do that the owner decides about, each with what it is called, its default,
   * and, for a service's tools, the tools that are that action (by the service's own names). The
   * tools of no action only read, and are always there.
   */
  actions?: (SuperpowerAction & { tools?: string[] })[]
  /** It is activated with an account and an app-specific password (see PasswordSignIn). */
  password?: PasswordSignIn
  /**
   * It works in a service OpenKumi speaks to itself, with settings of its own: a calendar (CalDAV) at
   * `url`, a mailbox (iCloud's, or with "find" one at any provider, whose servers are found from its
   * address, mail/find.ts), or a calendar, mailbox, Search Console or YouTube channel at Google,
   * reached through Google's server for it (`google`, an address) once the owner signed the bot in
   * with their Google Account for `scopes`.
   */
  builtin?: { kind: 'calendar'; url: string } | { kind: 'mail'; servers: 'icloud' | 'find' } | { kind: 'calendar' | 'mail' | 'search-console' | 'youtube'; google: string; scopes: string[] }
  /**
   * Its service publishes posts, and OpenKumi knows how its tools say when a post goes out (the
   * service, by name: typefully.ts for Typefully). A post the bot writes without a time then goes
   * where the owner set (PowerSettings.newPosts), and each call of its draft tools is the actions it
   * really is: writing, scheduling or publishing, whatever tool it goes through.
   */
  posts?: 'typefully'
  /** Local programs for its tools, each downloaded on first use (video/kits.ts). */
  kits?: Kit[]
}

/** The superpowers that ship with OpenKumi. Tests bring a set of their own. */
export const SUPERPOWERS = process.env.OPENKUMI_SUPERPOWERS ?? path.join(ROOT, 'superpowers')
const ID = /^[a-z0-9][a-z0-9-]{0,40}$/

function manifest(id: string): Manifest | null {
  if (!ID.test(id)) return null
  try {
    return JSON.parse(fs.readFileSync(path.join(SUPERPOWERS, id, 'superpower.json'), 'utf8'))
  } catch {
    return null
  }
}
/** The tagline and lines of what it can do in each language its folder has them in, when they are whole: a line for each line. */
function translationsOf(m: Manifest): Superpower['translations'] {
  const out: NonNullable<Superpower['translations']> = {}
  for (const [language, said] of Object.entries(m.translations ?? {})) {
    if (typeof said?.tagline !== 'string' || !said.tagline.trim()) continue
    const can = Array.isArray(said.can) && said.can.length === m.can.length && said.can.every((line) => typeof line === 'string') ? (said.can as string[]) : undefined
    out[language] = { tagline: said.tagline, ...(can ? { can } : {}) }
  }
  return Object.keys(out).length ? out : undefined
}
const ids = () => (fs.existsSync(SUPERPOWERS) ? fs.readdirSync(SUPERPOWERS).filter((id) => manifest(id)).sort() : [])
/** The groups a superpower belongs to; one that names none is under "Other". */
const groupsOf = (m: Manifest) => {
  const named = Array.isArray(m.categories) ? m.categories.filter((c) => typeof c === 'string' && c.trim()) : []
  return named.length ? [...new Set(named)] : ['Other']
}

/** The groups the catalog shows, in its order: those in categories.json, then any other a superpower names, by name. */
export function superpowerCategories(): string[] {
  let listed: string[] = []
  try {
    const json = JSON.parse(fs.readFileSync(path.join(SUPERPOWERS, 'categories.json'), 'utf8'))
    if (Array.isArray(json)) listed = json.filter((c) => typeof c === 'string')
  } catch {
    // Without the list, the groups go by name.
  }
  const named = new Set(ids().flatMap((id) => groupsOf(manifest(id)!)))
  return [...listed.filter((c) => named.has(c)), ...[...named].filter((c) => !listed.includes(c)).sort()]
}

const hasInstructions = (id: string) => fs.existsSync(path.join(SUPERPOWERS, id, 'instructions.md'))

/** A superpower's app icon. Every app draws it at its own size, so its size is given by a viewBox alone. */
function iconOf(id: string): string {
  try {
    const svg = fs.readFileSync(path.join(SUPERPOWERS, id, 'icon.svg'), 'utf8').trim()
    return svg.length < 20_000 && /^<svg[^>]*\bviewBox=/.test(svg) && !/^<svg[^>]*\b(width|height)=/.test(svg) ? svg : ''
  } catch {
    return ''
  }
}

/** A superpower's app icon alone, for an app that shows it beside what a bot did with it, without the whole catalog. */
export function superpowerIcon(id: string): string {
  if (!manifest(id)) throw new Error('No such superpower')
  return iconOf(id)
}

/** The files that make up its page in the app. Everything else in its folder is for the bot to read. */
const PAGE_FILES = new Set(['superpower.json', 'icon.svg', 'README.md'])

/** What a bot with it can read, by path in its folder, its instructions first. The owner can read them too. */
function filesOf(id: string): string[] {
  const found: string[] = []
  const walk = (rel: string) => {
    for (const entry of fs.readdirSync(path.join(SUPERPOWERS, id, rel), { withFileTypes: true })) {
      const at = rel ? `${rel}/${entry.name}` : entry.name
      if (entry.name.startsWith('.')) continue
      if (entry.isDirectory()) walk(at)
      else if (entry.isFile() && !(!rel && PAGE_FILES.has(entry.name))) found.push(at)
    }
  }
  try {
    walk('')
  } catch {
    // A folder that went away has nothing to read.
  }
  return found.sort((a, b) => Number(b === 'instructions.md') - Number(a === 'instructions.md') || a.localeCompare(b))
}

/** One of the files a bot with the superpower reads, for its owner to read on its page. */
export function superpowerFile(id: string, rel: string): { path: string; text: string } {
  if (!manifest(id) || !filesOf(id).includes(rel)) throw new Error('No such file')
  const text = fs.readFileSync(path.join(SUPERPOWERS, id, rel), 'utf8')
  if (text.includes('\0')) throw new Error('This file cannot be shown here')
  return { path: rel, text }
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])
/** An address on this computer, which nothing outside it can answer. */
const onThisComputer = (url: string) => LOOPBACK_HOSTS.has(new URL(url).hostname)

/** Where an app on this computer says it listens now, with `url`'s path, or `url` itself when it says nothing usable. */
function currentAddress(url: string, origin: { file: string; key: string } | undefined): string {
  if (!origin || typeof origin.file !== 'string' || typeof origin.key !== 'string') return url
  try {
    const file = origin.file.startsWith('~/') ? path.join(os.homedir(), origin.file.slice(2)) : origin.file
    const said = JSON.parse(fs.readFileSync(file, 'utf8'))[origin.key]
    const at = new URL(String(said))
    if (!/^https?:$/.test(at.protocol) || !LOOPBACK_HOSTS.has(at.hostname)) return url
    const wanted = new URL(url)
    const now = new URL(at.origin)
    now.pathname = wanted.pathname
    now.search = wanted.search
    return now.href
  } catch {
    return url
  }
}

export function serviceOf(id: string): Service | null {
  const m = manifest(id)
  if (!m?.mcp) return null
  const reads = Array.isArray(m.mcp.reads) ? m.mcp.reads.map(String) : undefined
  const tools = Array.isArray(m.mcp.tools) ? m.mcp.tools.map(String) : undefined
  if ('address' in m.mcp) {
    const { ask, example, paths, missing } = m.mcp.address ?? {}
    const usable = typeof ask === 'string' && typeof example === 'string' && Array.isArray(paths) && paths.length > 0 && paths.every((p) => typeof p === 'string' && p.startsWith('/'))
    if (!usable) return null
    return {
      name: m.name,
      address: { ask, example, paths, missing: typeof missing === 'string' ? missing : undefined },
      client: m.mcp.client === 'return-address' ? 'return-address' : undefined,
      scopes: m.mcp.scopes,
      reads,
      tools,
      // The owner's own browser may be on a phone away from home, where the address leads nowhere; the bot's is where the server is.
      botBrowserOnly: true,
      unreachable: typeof m.mcp.unreachable === 'string' ? m.mcp.unreachable : undefined,
    }
  }
  if (!('url' in m.mcp)) return { name: m.name, command: m.mcp.command, args: m.mcp.args, reads, tools }
  const { url, scopes, botBrowserOnly, loopback, origin, unreachable } = m.mcp
  return {
    name: m.name,
    url: currentAddress(url, origin),
    scopes,
    reads,
    tools,
    botBrowserOnly: botBrowserOnly === true,
    loopback: botBrowserOnly === true && loopback === true,
    unreachable: typeof unreachable === 'string' ? unreachable : undefined,
  }
}

/** How work a bot handed to a superpower's app is followed, when its superpower says how, and the app is one the bot reaches over MCP. */
export function followRecipe(id: string): FollowRecipe | null {
  const follow = manifest(id)?.follow
  const names = (list: unknown) => list === undefined || (Array.isArray(list) && list.every((x) => typeof x === 'string'))
  const step = (s: any, ...paths: string[]) =>
    !!s && typeof s.tool === 'string' && paths.every((p) => typeof s[p] === 'string' && s[p]) && (s.arguments === undefined || (!!s.arguments && typeof s.arguments === 'object' && !Array.isArray(s.arguments)))
  const whole = !!follow && typeof follow.noun === 'string' && typeof follow.id === 'string' && !!follow.id && step(follow.wait, 'going', 'status') && step(follow.look, 'title', 'needsYou') && names(follow.failed) && names(follow.stopped)
  return whole && serviceOf(id) ? follow : null
}

/** The steps a superpower's sign-in takes on the owner's side, when it gives any. */
function signInStepsOf(m: Manifest): string[] {
  const steps = m.mcp && 'signInSteps' in m.mcp ? m.mcp.signInSteps : undefined
  return Array.isArray(steps) ? steps.filter((step): step is string => typeof step === 'string' && step.trim() !== '') : []
}

/** How a superpower's app calls OpenKumi, when it can and its superpower says how. */
export function hookRecipe(id: string): HookRecipe | null {
  const hooks = manifest(id)?.hooks
  const whole = hooks && typeof hooks.signature?.header === 'string' && Array.isArray(hooks.events) && Array.isArray(hooks.pass) && Array.isArray(hooks.setup)
  return whole ? hooks : null
}

/** A superpower's name, or its id when it is gone. */
export const superpowerName = (id: string) => manifest(id)?.name ?? id

const ALLOWANCES = new Set<string>(['own', 'ask', 'never'])

/**
 * What a superpower lets a bot do that its owner decides about, each with the tools of its service
 * that are that action, by the service's own names (none for one OpenKumi speaks to itself, whose
 * tools say which action a call is).
 */
export function actionsOf(id: string): (SuperpowerAction & { tools: string[] })[] {
  const listed = manifest(id)?.actions
  if (!Array.isArray(listed)) return []
  return listed.flatMap((a) =>
    typeof a?.id === 'string' && typeof a.name === 'string'
      ? [
          {
            id: a.id,
            name: a.name,
            about: typeof a.about === 'string' ? a.about : '',
            // What the service asks its owner about every time can never be the bot's to do alone.
            default: ALLOWANCES.has(a.default) && !(a.noOwn === true && a.default === 'own') ? a.default : 'ask',
            ...(a.noOwn === true ? { noOwn: true } : {}),
            tools: Array.isArray(a.tools) ? a.tools.map(String) : [],
          },
        ]
      : [],
  )
}

/** The service whose posts a superpower publishes, for one that does (see Manifest.posts). */
export function postsOf(id: string): 'typefully' | null {
  return manifest(id)?.posts === 'typefully' && serviceOf(id) ? 'typefully' : null
}

/** How a superpower is activated with an app-specific password, when it is. */
export function passwordOf(id: string): PasswordSignIn | null {
  const p = manifest(id)?.password
  return p && typeof p.account === 'string' && typeof p.password === 'string' && Array.isArray(p.steps) && typeof p.link?.url === 'string' ? p : null
}

/** The service OpenKumi speaks to itself for a superpower, when it does. */
export function builtinOf(id: string): Manifest['builtin'] | null {
  const b = manifest(id)?.builtin
  if (!b) return null
  if ('google' in b) return (b.kind === 'calendar' || b.kind === 'mail' || b.kind === 'search-console' || b.kind === 'youtube') && typeof b.google === 'string' && URL.canParse(b.google) && Array.isArray(b.scopes) && b.scopes.every((s) => typeof s === 'string') ? b : null
  if (b.kind === 'calendar' && typeof (b as { url?: unknown }).url === 'string') return b
  if (b.kind === 'mail' && ['icloud', 'find'].includes((b as { servers?: string }).servers ?? '')) return b
  return null
}

/** Local tools available to this bot, once each even if two superpowers use the same kit. */
export function kitTools(botId: string) {
  const kits = enabledSuperpowers(botId).flatMap((id) => {
    const declared = manifest(id)?.kits
    return Array.isArray(declared) ? declared : []
  })
  return kitSupport(kits).tools
}

/** Whether a superpower works in Google, and so is activated by signing in with a Google Account (google/account.ts). */
export const worksInGoogle = (id: string) => {
  const b = builtinOf(id)
  return !!b && 'google' in b
}

/** A superpower that works in an app is active only once the bot is signed in to it: on a sign-in page, or with a password. */
export const needsSignIn = (id: string) => {
  const service = serviceOf(id)
  return !!(service?.url || service?.address || passwordOf(id) || worksInGoogle(id))
}

/** A superpower's folder, for reading its instructions. */
export const superpowerDir = (id: string) => path.join(SUPERPOWERS, id)

// ---- which bot has which

/** Where a service OpenKumi speaks to itself is, for display. */
function builtinHost(id: string): string {
  const b = builtinOf(id)
  if (b && 'google' in b) return new URL(b.google).host
  if (b?.kind === 'calendar') return new URL((b as { url: string }).url).host
  if (b?.kind !== 'mail') return ''
  return (b as { servers?: string }).servers === 'find' ? 'your mail provider' : 'imap.mail.me.com'
}

/**
 * A bot's superpowers.json: the superpowers switched on for it (`on`), and how it may use each, as
 * its owner set it (`settings`). It is beside the bot's workspace, where the bot cannot change it.
 */
interface BotPowers {
  on: string[]
  settings?: Record<string, PowerSettings>
}
const botFile = (botId: string) => path.join(botDir(botId), 'superpowers.json')

function readBotFile(botId: string): BotPowers {
  try {
    const kept = JSON.parse(fs.readFileSync(botFile(botId), 'utf8'))
    return { on: Array.isArray(kept?.on) ? kept.on : [], ...(kept?.settings && typeof kept.settings === 'object' ? { settings: kept.settings } : {}) }
  } catch {
    return { on: [] }
  }
}
const writeBotFile = (botId: string, kept: BotPowers) => fs.writeFileSync(botFile(botId), JSON.stringify(kept, null, 2) + '\n')

/** The superpowers switched on for a bot that OpenKumi still has. */
export function enabledSuperpowers(botId: string): string[] {
  return readBotFile(botId).on.filter((id) => typeof id === 'string' && !!manifest(id)).sort()
}
/** Told each time a superpower is switched on or off for a bot, however that came about: in settings, on a card in the conversation, or by signing in. */
type Switched = (botId: string, id: string, on: boolean) => void
const switchedListeners = new Set<Switched>()
export function onSwitched(fn: Switched): () => void {
  switchedListeners.add(fn)
  return () => switchedListeners.delete(fn)
}

function record(botId: string, list: string[]) {
  const kept = readBotFile(botId)
  const was = new Set(kept.on)
  const on = [...new Set(list)].sort()
  writeBotFile(botId, { ...kept, on })
  const changed = [...on.filter((id) => !was.has(id)).map((id) => [id, true] as const), ...[...was].filter((id) => !on.includes(id)).map((id) => [id, false] as const)]
  for (const [id, now] of changed) {
    for (const fn of switchedListeners) {
      try {
        fn(botId, id, now)
      } catch (e) {
        console.error(`[superpowers] after ${id} was switched ${now ? 'on' : 'off'} for ${botId}:`, e)
      }
    }
  }
}

/**
 * The superpowers there are, in a few words each, for a bot looking for one to offer its owner: by
 * name, with what it is for and how the owner activates it. Without the icons and pages the apps
 * get, which a bot has no use for.
 */
export function superpowerBriefs(): { id: string; name: string; tagline: string; categories: string[]; can: string[]; activated: 'sign-in' | 'password' | 'google' | 'one tap'; onFor: string[] }[] {
  return ids()
    .map((id) => {
      const m = manifest(id)!
      return {
        id,
        name: m.name,
        tagline: m.tagline,
        categories: groupsOf(m),
        can: Array.isArray(m.can) ? m.can.filter((c) => typeof c === 'string') : [],
        activated: passwordOf(id) ? ('password' as const) : worksInGoogle(id) ? ('google' as const) : needsSignIn(id) ? ('sign-in' as const) : ('one tap' as const),
        onFor: botsWith(id),
      }
    })
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
}

/** Whether there is a superpower of this id. */
export const isSuperpower = (id: string) => !!manifest(id)

/** A local superpower can be activated as long as at least one of its kits works here. */
export function cannotActivate(id: string): string | null {
  const { available, problem } = kitSupport(manifest(id)?.kits)
  return !available.length && problem ? `${superpowerName(id)} cannot be used on this computer. ${problem}` : null
}

/** How a bot may use a superpower, as its owner set it, each action that was never set having its default. */
export function powerSettings(botId: string, id: string): PowerSettings {
  const kept = readBotFile(botId).settings?.[id]
  const actions: Record<string, Allowance> = {}
  for (const action of actionsOf(id)) {
    const chosen = kept?.actions?.[action.id]
    actions[action.id] = typeof chosen === 'string' && ALLOWANCES.has(chosen) ? chosen : action.default
  }
  if (id === 'video-studio') {
    const available = videoBackends()
    return { actions, videoBackend: available.find((name) => name === kept?.videoBackend) ?? available[0] }
  }
  return { ...(kept && typeof kept === 'object' ? kept : {}), actions }
}

/**
 * Keeps how a bot may use a superpower. The apps showing it are told. Settings that are already so
 * (a look at the account that found nothing new) are neither written again nor made known.
 */
export function savePowerSettings(botId: string, id: string, settings: PowerSettings) {
  const kept = readBotFile(botId)
  if (JSON.stringify(kept.settings?.[id]) === JSON.stringify(settings)) return
  writeBotFile(botId, { ...kept, settings: { ...kept.settings, [id]: settings } })
  emit({ type: 'superpower.settings', botId, id })
}

/** Forgets how a bot may use a superpower: activated again, it starts from the defaults. */
export function forgetSettings(botId: string, id: string) {
  const kept = readBotFile(botId)
  if (!kept.settings?.[id]) return
  const { [id]: gone, ...rest } = kept.settings
  writeBotFile(botId, { ...kept, settings: rest })
}

/** What a bot may do with one of a superpower's actions. */
export function allowanceOf(botId: string, id: string, action: string): Allowance {
  return powerSettings(botId, id).actions[action] ?? 'ask'
}
const botsWith = (id: string) => fs.readdirSync(path.join(HOME, 'bots')).filter((botId) => enabledSuperpowers(botId).includes(id))

/** Every superpower, by name, those that work in an app among those that are know-how only. */
export function listSuperpowers(): Superpower[] {
  const groups = superpowerCategories()
  return ids().map((id): Superpower => {
    const m = manifest(id)!
    let about = ''
    try {
      about = fs.readFileSync(path.join(SUPERPOWERS, id, 'README.md'), 'utf8')
    } catch {
      // One without a page of its own still has its tagline.
    }
    const service = serviceOf(id)
    const hooks = hookRecipe(id)
    return {
      id,
      name: m.name,
      icon: iconOf(id),
      categories: groupsOf(m).sort((a, b) => groups.indexOf(a) - groups.indexOf(b)),
      tagline: m.tagline,
      about,
      can: m.can,
      translations: translationsOf(m),
      instructions: hasInstructions(id),
      files: filesOf(id),
      signIn: needsSignIn(id),
      botBrowserOnly: !!service?.botBrowserOnly,
      loopback: !!service?.loopback,
      signInSteps: signInStepsOf(m),
      service: service
        ? service.address
          ? `your ${m.name}`
          : !service.url
            ? 'a program on this computer'
            : onThisComputer(service.url)
              ? `${m.name} on this computer`
              : new URL(service.url).host
        : builtinOf(id)
          ? builtinHost(id)
          : null,
      address: service?.address ? { ask: service.address.ask, example: service.address.example } : null,
      site: m.site ?? '',
      onFor: botsWith(id),
      hooks: hooks && { events: hooks.events.map(({ id, name }) => ({ id, name })), setup: hooks.setup.map(String) },
      actions: actionsOf(id).map(({ tools, ...action }) => action),
      password: passwordOf(id),
      builtin: builtinOf(id)?.kind ?? null,
      posts: !!postsOf(id),
      signInWith: worksInGoogle(id) ? { name: 'Google', ready: !!google.client(), manage: google.MANAGE } : null,
    }
  }).sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
}

export const announceSuperpowers = () => emit({ type: 'superpowers', superpowers: listSuperpowers(), categories: superpowerCategories() })

export async function setSuperpower(botId: string, id: string, on: boolean) {
  const m = manifest(id)
  if (!m) throw new Error('No such superpower')
  // One that takes a password, or a Google Account, is activated once its account is kept; one with a sign-in page, by signing in.
  if (on && needsSignIn(id) && !((passwordOf(id) || worksInGoogle(id)) && accounts.accountOf(botId, id))) throw new Error(`${m.name} becomes active once the bot is signed in to it.`)
  const why = on && cannotActivate(id)
  if (why) throw new Error(why)
  const now = enabledSuperpowers(botId)
  if (on === now.includes(id)) return
  record(botId, on ? [...now, id] : now.filter((other) => other !== id))
  track('superpower switched', { superpower: id, on })
  if (on) {
    accounts.activated(botId, id)
    mcp.wake(botId, id)
  } else {
    await mcp.forget(botId, id)
    // Its account and its settings go with it: activated again, it starts afresh.
    accounts.forget(botId, id)
    forgetSettings(botId, id)
    // Without the app's tools a bot cannot read what a call is about, so its webhook goes too.
    removeHook(botId, id)
  }
}

/** A bot has signed in to a superpower's app, which makes the superpower active for it. */
export function signedIn(botId: string, id: string) {
  const now = enabledSuperpowers(botId)
  if (now.includes(id)) return
  record(botId, [...now, id])
  announceSuperpowers()
  announce(botId)
}

const SAID: Record<Allowance, string> = { own: 'on your own', ask: 'only once the user says yes (the call shows them a card and waits for them)', never: 'never' }

/** Where a post the bot writes without a time goes, as the bot is told it. */
const NEW_POSTS: Record<NewPosts, string> = {
  drafts: 'it stays a draft',
  queue: 'OpenKumi puts it in the next free slot of the queue',
  now: 'OpenKumi publishes it at once',
}

/** What a bot is told of how its owner lets it use a superpower: each action, and whether it may, and where its new posts go. */
function allowancesFor(botId: string, id: string): string {
  const actions = actionsOf(id)
  if (!actions.length) return ''
  const { actions: chosen, newPosts } = powerSettings(botId, id)
  const posts = postsOf(id) ? ` A post you write with no time given: ${NEW_POSTS[newPosts ?? 'drafts']}.` : ''
  return `What the user lets you do: ${actions.map((a) => `${a.name}: ${SAID[chosen[a.id]]}`).join('; ')}.${posts}`
}

/** What a bot is told about its superpowers: a line each, with where its instructions are and anything that is wrong. */
export function superpowerIndex(botId: string, problems: Record<string, string>): string[] {
  return enabledSuperpowers(botId).map((id) => {
    const m = manifest(id)!
    const how = [
      hasInstructions(id) && `Instructions: superpowers/${id}/instructions.md.`,
      (m.mcp || builtinOf(id)) && `Its tools' names start with mcp__${id}__.`,
      kitLine(m),
      id === 'video-studio' && videoBackends().length && `New video projects default to ${powerSettings(botId, id).videoBackend}. If the user names a renderer, pass backend to video_new for this project only. Available: ${videoBackends().join(', ')}.`,
      allowancesFor(botId, id),
      problems[id] && `Not available right now: ${problems[id]}.`,
    ].filter(Boolean)
    return `- ${m.name}: ${m.summary}${how.length ? ` ${how.join(' ')}` : ''}`
  })
}

/** Name only tools the bot can call, along with any setup still needed or unavailable. */
function kitLine(m: Manifest): string {
  if (!m.kits) return ''
  const { available, tools, problem } = kitSupport(m.kits)
  if (!tools.length) return problem && `Not available right now: ${problem}`
  return [`Its tools: ${tools.map((t) => t.name).join(', ')}.`, ...available.map(kitNote), problem].filter(Boolean).join(' ')
}

/** What a call is told about one of a bot's superpowers: the voice's instructions, and where the bot writes down what it makes ready. */
export interface CallPart {
  name: string
  instructions: string
  /** A path in the bot's workspace. */
  prepared?: string
}

/** The most of a superpower's instructions for a call that the voice is given. */
const CALL_INSTRUCTIONS = 12_000

/** What the bot's voice is told about its superpowers on a call: those that say anything for one. */
export function callParts(botId: string): CallPart[] {
  return enabledSuperpowers(botId).flatMap((id): CallPart[] => {
    const call = manifest(id)?.call
    if (typeof call?.instructions !== 'string' || !filesOf(id).includes(call.instructions)) return []
    try {
      const instructions = fs.readFileSync(path.join(SUPERPOWERS, id, call.instructions), 'utf8').trim().slice(0, CALL_INSTRUCTIONS)
      return [{ name: manifest(id)!.name, instructions, ...(typeof call.prepared === 'string' ? { prepared: call.prepared } : {}) }]
    } catch {
      return []
    }
  })
}

/** The names of a bot's superpowers, for telling the other bots what it can do. */
export const superpowerNames = (botId: string) => enabledSuperpowers(botId).map((id) => manifest(id)!.name)

/**
 * A bot used to have skills, connections and plugins, each switched on in a place of its own, and
 * OpenKumi kept a copy of every skill in ~/.openkumi/skills. Whatever a bot had that is now a
 * superpower stays switched on; the rest goes, along with the sign-ins, which were for addresses
 * that are no longer used.
 */
export function moveToSuperpowers() {
  for (const botId of fs.readdirSync(path.join(HOME, 'bots'))) {
    const dir = botDir(botId)
    const had = new Set<string>()
    const read = (file: string, key: string) => {
      try {
        for (const id of JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'))[key] ?? []) had.add(String(id))
      } catch {}
    }
    read('plugins.json', 'installed')
    read('mcp.json', 'enabled')
    try {
      for (const name of fs.readdirSync(path.join(dir, 'skills'))) had.add(name)
    } catch {}
    const carried = [...had].filter((id) => manifest(id))
    if (carried.length) record(botId, [...enabledSuperpowers(botId), ...carried])
    // The skills folder only ever held links into the catalog, never the bot's own files.
    for (const old of ['skills', 'mcp.json', 'plugins.json']) fs.rmSync(path.join(dir, old), { recursive: true, force: true })
    fs.rmSync(path.join(privateDir(botId), 'mcp'), { recursive: true, force: true })
  }
  const catalog = path.join(HOME, 'skills')
  if (fs.existsSync(catalog)) {
    // Copies of the skills that came with OpenKumi go. A skill the owner put there is theirs, so it is left where it is.
    for (const name of fs.readdirSync(catalog)) if (fs.existsSync(path.join(catalog, name, '.bundled'))) fs.rmSync(path.join(catalog, name), { recursive: true, force: true })
    if (fs.readdirSync(catalog).every((name) => name === '.DS_Store')) fs.rmSync(catalog, { recursive: true, force: true })
  }
  fs.rmSync(path.join(HOME, 'mcp.json'), { force: true })
  // What the Google plugins were set up with, and OpenKumi's registration with Google, from while it had Google superpowers.
  if (readSecrets().plugins) writeSecret('plugins', null)
  if (readSecrets().registrations) writeSecret('registrations', null)
}
