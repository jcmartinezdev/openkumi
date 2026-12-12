// The superpowers whose service OpenKumi speaks to itself, with settings of their own for what a
// bot may do there: Apple Calendar (CalDAV) and iCloud Mail (IMAP and SMTP), activated with an Apple
// app-specific password the owner makes for them, Email (a mailbox at any provider, whose servers
// are found from its address, mail/find.ts), and Google Calendar, Gmail, Google Search Console
// and YouTube, signed in to with the owner's Google Account and reached through Google's own
// servers (google/). Here is what they have in common: checking an account before it is kept, how one
// stands, the owner's settings for them, and their tools, which come from apple/ and google/ with
// those settings applied.
import type { Allowance, MailFound, PowerSettings, PowerSettingsView, ServiceQuestion, SuperpowerStatus } from '@openkumi/shared'
import crypto from 'node:crypto'
import * as accounts from './accounts.ts'
import * as calendar from './apple/calendar.ts'
import * as finder from './mail/find.ts'
import { AuthError, type MailAccount } from './mail/mailbox.ts'
import * as mail from './mail/tools.ts'
import { ServiceAsks, answerServicesWith } from './approvals.ts'
import { getBot } from './bots.ts'
import { emit } from './config.ts'
import { videoBackends } from './video/kits.ts'
import * as google from './google/account.ts'
import * as gcal from './google/calendar.ts'
import { type Answer, Asks, type At, type Earlier, call, withAnswer } from './google/call.ts'
import * as gmail from './google/mail.ts'
import * as gsc from './google/search-console.ts'
import * as uploads from './google/uploads.ts'
import * as youtube from './google/youtube.ts'
import type { ServiceTool } from './mcp.ts'
import { track } from './telemetry.ts'
import { actionsOf, builtinOf, enabledSuperpowers, forgetSettings, postsOf, powerSettings, savePowerSettings, superpowerName } from './superpowers.ts'
import * as typefully from './typefully.ts'

function needBuiltin(id: string) {
  const b = builtinOf(id)
  if (!b) throw new Error('That superpower is not one OpenKumi speaks to itself.')
  return b
}

/** Whether a superpower's mailbox can be at any provider, found from its address (Email), and not at one the superpower names (iCloud Mail). */
export const mailAnywhere = (id: string) => {
  const b = builtinOf(id)
  return !!b && !('google' in b) && b.kind === 'mail' && b.servers === 'find'
}

/** How OpenKumi signs in to a mail superpower's mailbox: at the servers kept with the account, or at iCloud's for the superpower that is iCloud's. */
function mailAccount(id: string, creds: { account: string; password: string; where?: accounts.Where }): MailAccount {
  if (mailAnywhere(id)) {
    if (!creds.where) throw new Error('There is no account for this superpower. The user activates it again, under Superpowers in your settings.')
    return { user: creds.where.user, password: creds.password, servers: creds.where.servers }
  }
  const icloud = finder.providerOf('icloud')!
  return { user: creds.account, password: creds.password, servers: { imap: icloud.imap!, smtp: icloud.smtp! } }
}

/** How a mailbox at any provider stands, as its page shows it: who runs it, its servers, and how its password is made there. */
function mailFound(where: accounts.Where): MailFound {
  const p = where.listed ? finder.providerOf(where.listed) : undefined
  const app = p?.signIn === 'app-password'
  return { provider: where.provider, source: where.source as MailFound['source'], servers: where.servers, user: where.user, signIn: app ? 'app-password' : 'password', password: p?.password ?? (app ? 'App password' : 'Password'), steps: p?.steps ?? [], link: p?.link ?? null, note: '', superpower: null }
}

const SOURCES = new Set(['list', 'mx', 'domain', 'database', 'dns', 'guess', 'hand'])

/**
 * Looks up the mailbox of an address for a superpower that can be at any provider: who runs it,
 * where its servers are and how one signs in there, for the owner to see before giving a password.
 */
export async function findMail(id: string, address: unknown): Promise<MailFound> {
  if (!mailAnywhere(id)) throw new Error(`${superpowerName(id)} is not looked up from an address.`)
  const found = await finder.find(typeof address === 'string' ? address : '', superpowerName)
  // Which source answered, and for a provider of OpenKumi's own list its id there: never the address, its domain or a server.
  const listed = found.source === 'list' || found.source === 'mx' ? finder.providers().find((p) => p.name === found.provider && (!found.servers || p.imap?.host === found.servers.imap.host))?.id : undefined
  track('mail servers looked up', { how: found.source === 'hand' ? 'none' : found.source, ...(listed ? { provider: listed } : {}) })
  return found
}

/** Where a bot's use of a superpower that works in Google goes: Google's server for it. Null for any other. */
function googleAt(botId: string, id: string): At | null {
  const b = builtinOf(id)
  return b && 'google' in b ? { botId, id, name: superpowerName(id), url: b.google } : null
}

/** Whether a superpower works in Google, and so is signed in to with a Google Account. */
export const worksInGoogle = (id: string) => {
  const b = builtinOf(id)
  return !!b && 'google' in b
}

/** What a superpower that works in Google asks Google for when it signs in. */
export const googleScopes = (id: string): string[] => {
  const b = builtinOf(id)
  return b && 'google' in b ? b.scopes : []
}

/** Google's "always allow" for a whole tool: what the owner tells it so that it stops asking. */
const ALWAYS = 'ALLOW_TOOL_ALWAYS'

/** The owner told Google to always allow one of its tools for a bot, for the account that was asked: noted, and the apps showing the superpower's settings look again. */
function alwaysAllowed(botId: string, id: string, tool: string, account: string) {
  google.noteAllowed(botId, id, tool, account)
  emit({ type: 'superpower.settings', botId, id })
}

/**
 * What the owner's earlier answers got in work that Google then asked about again (a search of two
 * calendars, answered "once" for the first): kept here, in memory alone, until the next answer does
 * the work over, so the first is not asked about again. Gone after a while, or when the server
 * stops: Google then simply asks once more.
 */
const answered = new Map<string, { botId: string; id: string; earlier: Earlier; at: number }>()
const ANSWERED_FOR = 60 * 60_000

/** What a question of Google's is answered with, as it is kept with the question. */
interface Asked extends Omit<Answer, 'option'> {
  /** Where what earlier answers got is (`answered`). */
  chain?: string
}

/** What a question of Google's is answered with: the call it was about and whose account it was, and where what earlier answers got is. */
function replyOf(botId: string, id: string, asks: Asks): string {
  const now = Date.now()
  for (const [chain, kept] of answered) if (now - kept.at > ANSWERED_FOR) answered.delete(chain)
  let chain: string | undefined
  if (asks.earlier.length) {
    chain = crypto.randomBytes(12).toString('base64url')
    answered.set(chain, { botId, id, earlier: asks.earlier, at: now })
  }
  // With the account whose key the call was made with, as the call itself says: not whoever is signed in by now.
  return JSON.stringify({ tool: asks.tool, args: asks.args, state: asks.state, slot: asks.slot, account: asks.account, ...(chain ? { chain } : {}) } satisfies Asked)
}

/** A question of Google's as it was kept, when it is still this sign-in's to answer. */
function askedOf(botId: string, power: string, reply: string): Asked {
  let asked: Asked
  try {
    asked = JSON.parse(reply)
  } catch {
    throw new Error('That question can no longer be answered. The bot can ask again.')
  }
  // Signed in as someone else since: the question, and what was read for it, were the other account's.
  if (!asked.account || asked.account !== accounts.accountOf(botId, power)) throw new Error(`${superpowerName(power)} was signed in to again since Google asked this. The bot can ask again.`)
  return asked
}

/** A tool that works in Google, whose calls say so in OpenKumi's own way when Google asks its owner something first. */
function asking(botId: string, id: string, account: string, tool: ServiceTool): ServiceTool {
  const turned = async <T>(work: () => Promise<T> | T): Promise<T> => {
    try {
      return await work()
    } catch (e) {
      if (!(e instanceof Asks)) throw e
      const asks = new ServiceAsks(e.question, replyOf(botId, id, e), `${tool.own.replace(/_/g, ' ')} in ${tool.app}`)
      if (e.again) asks.again = e.again
      throw asks
    }
  }
  return {
    ...tool,
    run: (args, ctx) => turned(() => tool.run(args, ctx)),
    call: (args, signal) => turned(() => tool.call(args, signal)),
    ...(tool.plan
      ? {
          plan: async (args, ctx) => {
            const plan = await turned(() => tool.plan!(args, ctx))
            // What it would do is this account's to do: a card made of it says so, and the owner's yes goes no further.
            return { ...plan, account, run: (how) => turned(() => plan.run(how)), ...(plan.draft ? { draft: () => turned(() => plan.draft!()) } : {}) }
          },
        }
      : {}),
  }
}

// The owner answered a question of Google's on a card: the bot's call is made again, and the one call in it that Google
// asked about goes to Google with their choice.
answerServicesWith(
  async (botId, power, reply, option, work) => {
    const asked = askedOf(botId, power, reply)
    const kept = asked.chain ? answered.get(asked.chain) : undefined
    if (asked.chain) answered.delete(asked.chain)
    // What earlier answers got is kept an hour: after that it is read anew, and asked about anew if Google wants to.
    const earlier = kept && kept.botId === botId && kept.id === power && Date.now() - kept.at <= ANSWERED_FOR ? kept.earlier : []
    const { value, reached } = await withAnswer({ tool: asked.tool, args: asked.args, state: asked.state, slot: asked.slot, account: asked.account, option }, earlier, work)
    // Told to always allow one of its tools, Google stops asking about it for a while: the owner is shown until when.
    // Only when Google was told: a call that was no longer made (its calendar hidden meanwhile) told it nothing.
    if (option === ALWAYS && reached) alwaysAllowed(botId, power, asked.tool, asked.account)
    return value
  },
  (botId, power, reply) => void askedOf(botId, power, reply),
)

/** What the bot is told when the service turned its password down. */
export const refusedPassword = (id: string) => `${superpowerName(id)} did not accept its ${mailAnywhere(id) ? 'password' : 'app-specific password'}. The user activates it again, with a new one, under Superpowers in your settings.`

/**
 * The tools a bot gets for one of these superpowers, with its owner's settings applied. `report` is
 * told how the service stands when a call finds out (a password it no longer takes).
 */
export function toolsFor(botId: string, id: string, report: (status: SuperpowerStatus) => void): ServiceTool[] {
  const b = needBuiltin(id)
  const bot = getBot(botId)
  const at = googleAt(botId, id)
  if (at) {
    const account = accounts.accountOf(botId, id)
    if (!account) throw new Error('There is no account for this superpower. The user activates it again, under Superpowers in your settings.')
    const setup = { ...at, botName: bot?.name ?? 'The bot', account, settings: powerSettings(botId, id), report }
    // Search Console's and YouTube's tools are OpenKumi's own, over Google's web API, and Google asks its owner nothing there.
    if (b.kind === 'search-console') return gsc.tools(setup)
    if (b.kind === 'youtube') return youtube.tools(setup)
    return (b.kind === 'calendar' ? gcal.tools(setup) : gmail.tools(setup)).map((tool) => asking(botId, id, account, tool))
  }
  const creds = accounts.credentials(botId, id)
  const { account, password } = creds
  const setup = { botId, botName: bot?.name ?? 'The bot', id, name: superpowerName(id), account, password, settings: powerSettings(botId, id), report }
  if (b.kind === 'calendar') return calendar.tools({ ...setup, url: (b as { url: string }).url })
  const box = mailAccount(id, creds)
  return mail.tools({ ...setup, user: box.user, servers: box.servers, ...(creds.where ? { heldTo: JSON.stringify([account, box.user, box.servers.imap.host, box.servers.imap.port, box.servers.imap.secure, box.servers.smtp.host, box.servers.smtp.port, box.servers.smtp.secure]) } : {}) })
}

/** How one of a bot's superpowers stands: its account is tried. */
export async function status(botId: string, id: string): Promise<SuperpowerStatus> {
  const b = needBuiltin(id)
  let creds: ReturnType<typeof accounts.credentials>
  try {
    creds = accounts.credentials(botId, id)
  } catch (e: any) {
    return { state: 'needs-login', tools: 0, error: String(e?.message ?? e) }
  }
  try {
    const at = googleAt(botId, id)
    if (at) await (b.kind === 'calendar' ? gcal.check(at) : b.kind === 'search-console' ? gsc.check(at) : b.kind === 'youtube' ? youtube.check(at) : gmail.check(at))
    else if (b.kind === 'calendar') await calendar.check((b as { url: string }).url, creds.account, creds.password)
    else await mail.check(mailAccount(id, creds))
    return { state: 'connected', tools: toolsFor(botId, id, () => {}).length, signedIn: true }
  } catch (e: any) {
    if (e instanceof calendar.Refused || e instanceof mail.Refused || e instanceof google.Refused) return { state: 'needs-login', tools: 0 }
    return { state: 'error', tools: 0, error: String(e?.message ?? e).split('\n')[0].slice(0, 300) }
  }
}

/** A superpower's settings for a bot, as its page shows them. `fresh` looks again at what the account has (calendars, folders). */
export async function view(botId: string, id: string, fresh = false): Promise<PowerSettingsView> {
  const b = builtinOf(id)
  const account = accounts.accountOf(botId, id)
  if (b && account && fresh) {
    const { password, where } = accounts.credentials(botId, id)
    const merge = await lookAgain(botId, id, account, password, where)
    // What was found goes into the settings as they are now, and only if the account is still the one looked at.
    if (accounts.accountOf(botId, id) === account) savePowerSettings(botId, id, merge(powerSettings(botId, id)))
  }
  const settings = powerSettings(botId, id)
  if (id === 'video-studio') return { settings, account, videoBackends: videoBackends() }
  // Search Console has nothing of anyone else's in it, and Google asks nothing about reading it.
  if (b && 'google' in b && b.kind === 'search-console') return { settings, account }
  // Nor YouTube: what can be chosen for every video goes with its settings.
  if (b && 'google' in b && b.kind === 'youtube') return { settings, account, youtube: { categories: youtube.CATEGORIES.map(([id, name]) => ({ id, name })), languages: youtube.LANGUAGES.map(([id, name]) => ({ id, name })) } }
  if (b && 'google' in b) return { settings, account, reading: { until: account ? google.allowedUntil(botId, id, b.kind === 'calendar' ? gcal.READS : gmail.READS) : null } }
  const where = account && mailAnywhere(id) ? accounts.whereOf(botId, id) : null
  return { settings, account, ...(b?.kind === 'mail' ? { sendsAs: mail.sendsAs(account ?? '', settings) } : {}), ...(where ? { mail: mailFound(where) } : {}) }
}

/**
 * Looks at what the account has now (its calendars, or its folders and addresses), and gives how to
 * put that into settings: new ones added with the safe choice, gone ones dropped. The looking is done
 * first, so what the owner changed meanwhile is what it goes into.
 */
async function lookAgain(botId: string, id: string, account: string, password: string, where?: accounts.Where): Promise<(settings: PowerSettings) => PowerSettings> {
  const b = needBuiltin(id)
  const botName = getBot(botId)?.name ?? 'The bot'
  const at = googleAt(botId, id)
  if (at && b.kind === 'calendar') {
    const found = await gcal.calendarsOf(at)
    return (settings) => gcal.withCalendars(settings, found)
  }
  if (at && b.kind === 'search-console') {
    const found = await gsc.sitesOf(at)
    return (settings) => gsc.withSites(settings, found)
  }
  if (at && b.kind === 'youtube') {
    const found = await youtube.lookAt(at)
    return (settings) => youtube.withChannel(settings, found, botName)
  }
  if (at) {
    const found = await gmail.lookAt(at)
    return (settings) => gmail.withMailbox(settings, found, botName)
  }
  if (b.kind === 'calendar') {
    const found = await calendar.calendarsOf((b as { url: string }).url, account, password)
    return (settings) => calendar.withCalendars(settings, found)
  }
  const found = await mail.lookAt(mailAccount(id, { account, password, where }))
  return (settings) => mail.withMailbox(settings, found, account, botName)
}

/**
 * The owner gives a bot's account and app-specific password, to activate the superpower or to
 * replace the password of one that is active. It is tried first, and kept only if it works; what
 * the account has (its calendars, its folders) is then there to choose from before it is active.
 */
export async function givePassword(botId: string, id: string, given: { account?: unknown; password?: unknown; servers?: unknown; user?: unknown; source?: unknown }): Promise<PowerSettingsView> {
  needBuiltin(id)
  if (worksInGoogle(id)) throw new Error(`${superpowerName(id)} is activated by signing in with Google, not with a password.`)
  const account = typeof given.account === 'string' ? given.account.trim() : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account)) throw new Error(`Give the account as a whole address, such as ${mailAnywhere(id) ? 'you@example.com' : 'you@icloud.com'}.`)
  if (mailAnywhere(id)) return giveMailPassword(botId, id, account, given)
  const password = typeof given.password === 'string' ? given.password.replace(/\s+/g, '') : ''
  if (!password) throw new Error('Give the app-specific password.')
  const merge = await lookAgain(botId, id, account, password)
  accounts.keep(botId, id, account, password, enabledSuperpowers(botId).includes(id))
  savePowerSettings(botId, id, merge(powerSettings(botId, id)))
  await close(botId, id)
  return view(botId, id)
}

/**
 * The same for a mailbox that can be at any provider: with the address and the password come the
 * servers the owner was shown (or typed) and the name to sign in with. They are checked for what
 * they are, a provider that OpenKumi knows takes no password is turned away before anything is sent
 * to it, and the password is kept sealed to those servers.
 */
async function giveMailPassword(botId: string, id: string, account: string, given: { password?: unknown; servers?: unknown; user?: unknown; source?: unknown }): Promise<PowerSettingsView> {
  const domain = finder.domainOf(account)
  if (!domain) throw new Error('Give the account as a whole address, such as you@example.com.')
  if (given.servers === undefined) throw new Error(`Update OpenKumi on this device to activate ${superpowerName(id)}: it has to show you the mail servers first.`)
  const servers = finder.checkedServers(given.servers)
  const user = typeof given.user === 'string' && given.user.trim() ? given.user.trim() : account
  if (user.length > 320 || /[\u0000-\u001f\u007f]/.test(user)) throw new Error('That user name cannot be one.')
  // A provider OpenKumi knows takes no password is turned away by the address alone, whatever servers came with it.
  const byDomain = finder.providers().find((p) => p.domains.includes(domain))
  if (byDomain && byDomain.signIn !== 'app-password' && byDomain.signIn !== 'password') throw new Error(byDomain.note || `${byDomain.name} cannot be signed in to with a password.`)
  // Whose servers these are, by OpenKumi's own list: only the provider they belong to, not the one the address would have.
  const listed = finder.providers().find((p) => p.imap?.host === servers.imap.host && p.smtp?.host === servers.smtp.host)
  const typed = typeof given.password === 'string' ? given.password : ''
  if (!typed.trim()) throw new Error('Give the password.')
  // A known provider's app password is shown in groups with spaces between them, which are not part of it. Any other password goes as it was typed.
  const tries = [listed?.signIn === 'app-password' ? typed.replace(/\s+/g, '') : typed]
  const where: accounts.Where = { servers, user, provider: listed?.name ?? domain, listed: listed?.id ?? '', source: typeof given.source === 'string' && SOURCES.has(given.source) ? given.source : 'hand' }
  let merge: Awaited<ReturnType<typeof lookAgain>> | undefined
  let password = ''
  for (const one of tries) {
    try {
      merge = await lookAgain(botId, id, account, one, where)
      password = one
      break
    } catch (e) {
      if (!(e instanceof AuthError) || one === tries.at(-1)) throw e instanceof AuthError ? new Error(`${where.provider} did not accept that ${listed?.signIn === 'app-password' ? 'app password' : 'password'}.${listed?.refused ? ` ${listed.refused}` : ''}`) : e
    }
  }
  accounts.keep(botId, id, account, password, enabledSuperpowers(botId).includes(id), where)
  savePowerSettings(botId, id, merge!(powerSettings(botId, id)))
  await close(botId, id)
  return view(botId, id)
}

/**
 * A bot was just signed in with Google for a superpower (google/account.ts kept the account): what
 * the account has (its calendars, its labels) goes into the settings, to choose from before the
 * superpower is active, or into those it has when it was signed in again.
 */
export async function signedInWithGoogle(botId: string, id: string): Promise<void> {
  const account = accounts.accountOf(botId, id)
  if (!account) throw new Error('The sign-in was not kept.')
  try {
    const merge = await lookAgain(botId, id, account, '')
    if (accounts.accountOf(botId, id) === account) savePowerSettings(botId, id, merge(powerSettings(botId, id)))
  } catch (e) {
    // Signed in, but Google would not show what the account has: one that was being activated is not kept half done.
    if (accounts.pending(botId, id)) giveUp(botId, id)
    throw e
  }
}

/** Activating was given up: the account kept for it goes, and what was chosen meanwhile. One that was active stays as it was. */
export function giveUp(botId: string, id: string) {
  google.cancel(botId, id)
  if (!accounts.pending(botId, id)) return
  accounts.forget(botId, id)
  google.forget(botId, id)
  forgetSettings(botId, id)
}

// ---- Google's own questions about reading, answered ahead of time
// Google asks its owner before an app reads what other people sent or made, and leaves that out
// until they said yes. So that a bot does not run into this with its first search, the owner is
// shown those questions when they activate the superpower (and again whenever they like): OpenKumi
// makes the reading calls itself, and each one Google asks about is put in front of them.

interface Asking {
  botId: string
  id: string
  /** The Google Account that was asked about. */
  account: string
  /** Which of the superpower's reading steps Google asked about. */
  step: number
  /** What the step before found, which the one after starts from. */
  before: unknown
  asks: Asks
  at: number
}
/** The questions put to an owner this way that wait for an answer, by a name only the app asking has. */
const askings = new Map<string, Asking>()

function stepsOf(id: string) {
  const kind = builtinOf(id)?.kind
  // Search Console has no such questions.
  return kind === 'calendar' ? gcal.permissionSteps : kind === 'mail' ? gmail.permissionSteps : []
}

/** Goes through a superpower's reading steps from `from` on, until Google asks about one or all are done. */
async function readOn(botId: string, id: string, from: number, before: unknown, answer?: Answer): Promise<{ question?: ServiceQuestion; token?: string; done?: true }> {
  const open = googleAt(botId, id)
  if (!open) throw new Error(`${superpowerName(id)} has no questions of this kind.`)
  // All of it is one account's: signed in as someone else part-way, the rest is not gone through with the other's key.
  const at: At = { ...open, account: answer?.account ?? accounts.accountOf(botId, id) ?? undefined }
  const steps = stepsOf(id)
  let found = before
  for (let step = from; step < steps.length; step++) {
    // Answered, it is the call Google asked about that is made again, as it was made.
    const args = answer && step === from ? answer.args : steps[step].args(found)
    // Nothing to look at (no mail, say): Google has nothing to ask about either.
    if (!args) break
    const work = () => call(at, steps[step].tool, args)
    try {
      if (answer && step === from) {
        const { value, reached } = await withAnswer(answer, [], work)
        found = value
        if (answer.option === ALWAYS && reached) alwaysAllowed(botId, id, steps[step].tool, answer.account)
      } else found = await work()
    } catch (e) {
      if (!(e instanceof Asks)) throw e
      const now = Date.now()
      for (const [token, a] of askings) if (now - a.at > 30 * 60_000 || (a.botId === botId && a.id === id)) askings.delete(token)
      const token = crypto.randomBytes(12).toString('base64url')
      askings.set(token, { botId, id, account: e.account, step, before: found, asks: e, at: now })
      return { question: e.question, token }
    }
  }
  return { done: true }
}

/** Starts putting Google's questions about reading to the owner: the first of them, or `done` when Google asks nothing (any more). */
export const askAboutReading = (botId: string, id: string) => readOn(botId, id, 0, undefined)

/** The owner answered one of them: the next, or `done`. A refusal ends it, and Google goes on asking when the bot reads. */
export async function answerAboutReading(botId: string, id: string, token: unknown, option: unknown): Promise<{ question?: ServiceQuestion; token?: string; done?: true }> {
  const asking = typeof token === 'string' ? askings.get(token) : undefined
  if (!asking || asking.botId !== botId || asking.id !== id || asking.account !== accounts.accountOf(botId, id)) throw new Error('That question is no longer open. Start again.')
  const chosen = asking.asks.question.options.find((o) => o.id === option)
  if (!chosen) throw new Error('Pick one of the choices Google gave.')
  askings.delete(token as string)
  if (chosen.no) return { done: true }
  const { tool, args, state, slot, account } = asking.asks
  return readOn(botId, id, asking.step, asking.before, { tool, args, state, slot, account, option: chosen.id })
}

const ALLOWANCES = new Set<string>(['own', 'ask', 'never'])
const bool = (value: unknown, name: string) => {
  if (typeof value !== 'boolean') throw new Error(`${name} is true or false.`)
  return value
}

/**
 * The owner changes how a bot may use one of its superpowers. Any superpower with actions has a
 * choice for each; the ones here have more. Only what can be chosen is taken.
 */
export function changeSettings(botId: string, id: string, patch: Record<string, unknown>): PowerSettings {
  const now = powerSettings(botId, id)
  const next: PowerSettings = { ...now, actions: { ...now.actions } }
  if (patch.actions !== undefined) {
    if (!patch.actions || typeof patch.actions !== 'object') throw new Error('actions is an object.')
    const known = new Set(actionsOf(id).map((a) => a.id))
    for (const [action, choice] of Object.entries(patch.actions as Record<string, unknown>)) {
      if (!known.has(action)) throw new Error(`${superpowerName(id)} has no action “${action}”.`)
      if (typeof choice !== 'string' || !ALLOWANCES.has(choice)) throw new Error('Each action is "own", "ask" or "never".')
      // What the service asks its owner about every time, a bot cannot be let do alone.
      if (choice === 'own' && actionsOf(id).find((a) => a.id === action)?.noOwn) throw new Error(`${superpowerName(id)} asks you about this every time, so it cannot be done without asking.`)
      next.actions[action] = choice as Allowance
    }
  }
  const b = builtinOf(id)
  const rest = Object.fromEntries(Object.entries(patch).filter(([key]) => key !== 'actions'))
  if (id === 'video-studio' && Object.keys(rest).length) {
    const backend = videoBackends().find((name) => name === rest.videoBackend)
    if (!backend || Object.keys(rest).length !== 1) throw new Error('Choose an available Video Studio renderer.')
    next.videoBackend = backend
  } else if (postsOf(id)) {
    // Where new posts go is all a service that publishes posts has besides its actions, and the two are kept in step.
    const { newPosts, ...other } = rest
    if (Object.keys(other).length) throw new Error(`${superpowerName(id)} has only its actions and where new posts go to set.`)
    Object.assign(next, typefully.settle(next, newPosts))
  } else if (Object.keys(rest).length) {
    // The sites a Search Console account has are what Google says they are: there is nothing to choose.
    if (!b || b.kind === 'search-console') throw new Error(`${superpowerName(id)} has only its actions to set.`)
    const botName = getBot(botId)?.name ?? 'The bot'
    const account = accounts.accountOf(botId, id) ?? ''
    Object.assign(next, b.kind === 'calendar' ? calendar.changed(now, rest, bool) : b.kind === 'youtube' ? youtube.changed(now, rest, bool) : 'google' in b ? gmail.changed(now, rest, bool, account, botName) : mail.changed(now, rest, bool, account, botName))
  }
  savePowerSettings(botId, id, next)
  return next
}

/** Ends what a bot keeps open for a superpower (a mailbox, uploads to YouTube under way), and what is remembered of its sign-in with Google. */
export const close = async (botId: string, id: string) => {
  google.forget(botId, id)
  uploads.forget(botId, id)
  for (const [token, asking] of askings) if (asking.botId === botId && asking.id === id) askings.delete(token)
  for (const [chain, kept] of answered) if (kept.botId === botId && kept.id === id) answered.delete(chain)
  await mail.close(botId, id)
}
/** Ends everything a bot keeps open, when it is deleted. */
export const closeBot = async (botId: string) => {
  google.forgetBot(botId)
  for (const [token, asking] of askings) if (asking.botId === botId) askings.delete(token)
  for (const [chain, kept] of answered) if (kept.botId === botId) answered.delete(chain)
  await mail.closeBot(botId)
}
export const closeAll = () => mail.closeAll()
