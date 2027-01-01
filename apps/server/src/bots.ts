// Bots are folders under ~/.openkumi/bots. bot.md holds what the owner controls (name, description,
// model, rules); superpowers.json beside it says what more the bot may do. Nothing here is
// reachable by the bot's own file tools, which are confined to its workspace.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Bot, Effort, Look, ProactivePace } from '@openkumi/shared'
import { HOME, botDir, emit, privateDir, readSecrets, workspaceDir, writeSecret } from './config.ts'
import * as db from './db.ts'
import { formatFrontMatter, parseFrontMatter } from './frontmatter.ts'
import { CHOOSE_LOOK, cleanLook, lookFrom, lookQuestion, readChoice, readLook, writeLook } from './look.ts'
import { askOnce, getProvider, providerInfos } from './providers/index.ts'
import { settings as appSettings, onSettingsChange, updateSettings } from './settings.ts'
import { enabledSuperpowers } from './superpowers.ts'
import { track } from './telemetry.ts'
import { scaffold, starterInLanguage } from './workspace.ts'

// The catalog belongs to clients. Keep the starter's stable slug as metadata only,
// including newer starters an older server may never have seen.
function templateId(value: unknown): Pick<Bot, 'templateId'> {
  return typeof value === 'string' && /^[a-z][a-z-]{0,62}$/.test(value) ? { templateId: value } : {}
}

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
/** How hard a model can be set to think; empty leaves it to the model. */
export const EFFORTS = ['', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']
/** What a bot runs on when nothing says, and nothing is connected to choose from. */
const FALLBACK = 'codex'
const file = (id: string) => path.join(botDir(id), 'bot.md')

/**
 * Settings as stored in bot.md; the list of superpowers is read from its own file. Whether the
 * bot sends proactive updates is written only once its owner chose (`proactiveOn`): until then the
 * main assistant does and the others do not, whichever bot that is at the time.
 */
type Settings = Omit<Bot, 'superpowers' | 'choosingLook' | 'proactive'> & { proactiveOn?: boolean; proactivePace: ProactivePace }
/** A look can be changed a part at a time. The id changes only by moving the bot (moveFolder). */
export type BotPatch = Partial<Omit<Settings, 'id' | 'formerIds' | 'createdAt' | 'look'>> & { look?: Partial<Look> }

/** How often a bot may be set to look for something to tell its owner: 'auto', or so many times a day. */
export const PACES: ProactivePace[] = ['auto', 0.5, 1, 2, 3, 4]
/** A pace as it was written or sent, or undefined when it is none. */
const paceFrom = (value: unknown): ProactivePace | undefined => PACES.find((pace) => String(pace) === String(value).trim().toLowerCase())

function readSettings(id: string): Settings | undefined {
  if (!ID.test(id)) return
  let text: string
  try {
    text = fs.readFileSync(file(id), 'utf8')
  } catch {
    return
  }
  // The file may have been edited by hand, so every field falls back to a default.
  const { data, body } = parseFrontMatter(text)
  const flag = (value: string | undefined, fallback: boolean) => (value === undefined ? fallback : /^(true|yes|on|1)$/i.test(value))
  return {
    id,
    // Only a bot whose id changed has any (moveFolder).
    ...formerIdsOf(data.former_ids, id),
    ...templateId(data.template),
    name: data.name || id,
    emoji: data.emoji || '🤖',
    description: oneLine(data.description ?? ''),
    look: readLook(data.look, id),
    voice: voiceName(data.voice),
    rules: body.trim(),
    provider: data.provider || FALLBACK,
    model: data.model ?? '',
    effort: (EFFORTS.includes(data.effort) ? data.effort : '') as Effort,
    webSearch: flag(data.web_search, true),
    headless: !flag(data.show_browser, false),
    ...(data.proactive === undefined ? {} : { proactiveOn: flag(data.proactive, false) }),
    proactivePace: paceFrom(data.proactive_pace) ?? 'auto',
    createdAt: Date.parse(data.created) || fs.statSync(file(id)).birthtimeMs,
  }
}

function formerIdsOf(written: string | undefined, id: string): Pick<Settings, 'formerIds'> {
  const formerIds = [...new Set((written ?? '').split(/[\s,]+/))].filter((former) => ID.test(former) && former !== id)
  return formerIds.length ? { formerIds } : {}
}

function writeSettings(s: Settings) {
  fs.mkdirSync(botDir(s.id), { recursive: true })
  const front = {
    name: s.name,
    ...(s.templateId ? { template: s.templateId } : {}),
    emoji: s.emoji,
    description: s.description,
    look: writeLook(s.look),
    // Only written once one was chosen.
    ...(s.voice ? { voice: s.voice } : {}),
    provider: s.provider,
    model: s.model,
    effort: s.effort,
    web_search: s.webSearch,
    show_browser: !s.headless,
    // Only written once its owner chose.
    ...(s.proactiveOn === undefined ? {} : { proactive: s.proactiveOn }),
    ...(s.proactivePace === 'auto' ? {} : { proactive_pace: s.proactivePace }),
    created: new Date(s.createdAt).toISOString(),
    ...(s.formerIds?.length ? { former_ids: s.formerIds.join(', ') } : {}),
  }
  fs.writeFileSync(file(s.id), formatFrontMatter(front, s.rules))
}

/** A voice by name ("juniper"), or empty for the usual one. Which names there are is Codex's to say (calls.ts). */
const voiceName = (value: unknown) => (typeof value === 'string' && /^[a-z]{1,30}$/.test(value.trim()) ? value.trim() : '')

/** Bots whose model is choosing their look right now. */
const choosing = new Set<string>()

/** Every bot's settings, the oldest bot first: that one is the main assistant. */
const allSettings = (): Settings[] =>
  fs
    .readdirSync(path.join(HOME, 'bots'))
    .map(readSettings)
    .filter((s): s is Settings => !!s)
    .sort((a, b) => a.createdAt - b.createdAt)

/** A bot from its settings. `main` is the main assistant's id, looked up when it is not given and is needed. */
function full({ proactiveOn, proactivePace, ...s }: Settings, main?: string): Bot {
  return {
    ...s,
    superpowers: enabledSuperpowers(s.id),
    ...(choosing.has(s.id) ? { choosingLook: true } : {}),
    proactive: { on: proactiveOn ?? s.id === (main ?? allSettings()[0]?.id), pace: proactivePace },
  }
}

export function getBot(id: string): Bot | undefined {
  const settings = readSettings(id)
  return settings && full(settings)
}

export function listBots(): Bot[] {
  const all = allSettings()
  return all.map((settings) => full(settings, all[0].id))
}

/** The main assistant: the first bot. It alone makes bots, and new bots run on what it runs on unless Settings says otherwise. */
export const mainBot = (): Bot | undefined => listBots()[0]

// Once an app says which language its owner reads OpenKumi in, bots' instructions still as
// OpenKumi started them are written again in it (starterInLanguage).
onSettingsChange((now, before) => {
  if (now.language && now.language !== before.language) for (const bot of listBots()) void starterInLanguage(bot.id)
})

/** Tells the UI about a bot again, after something about it changed. */
export function announce(id: string) {
  const bot = getBot(id)
  if (bot) emit({ type: 'bot.upsert', bot })
  return bot
}

/** Every other bot is told a bot's description, so it is kept to one short line. */
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 200)

/** A description from what a new bot is for: its first sentence, when nothing else was given. */
function describe(purpose: string): string {
  const line = oneLine(purpose)
  const sentence = line.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? line
  return sentence.length <= 200 ? sentence : line.slice(0, 199) + '…'
}

function clean(patch: Record<string, unknown>): BotPatch {
  const out: Record<string, unknown> = {}
  const str = (k: keyof BotPatch, max: number) => {
    if (typeof patch[k] === 'string') out[k] = (patch[k] as string).slice(0, max)
  }
  str('name', 80)
  str('emoji', 8)
  if (typeof patch.description === 'string') out.description = oneLine(patch.description)
  str('rules', 8000)
  str('provider', 40)
  str('model', 100)
  if (EFFORTS.includes(patch.effort as string)) out.effort = patch.effort
  if (typeof patch.webSearch === 'boolean') out.webSearch = patch.webSearch
  if (typeof patch.headless === 'boolean') out.headless = patch.headless
  if (typeof patch.voice === 'string') out.voice = voiceName(patch.voice)
  const look = cleanLook(patch.look)
  if (Object.keys(look).length) out.look = look
  // As the apps send it (Bot.proactive): either part, or both.
  const proactive = patch.proactive as { on?: unknown; pace?: unknown } | null | undefined
  if (proactive && typeof proactive === 'object') {
    if (typeof proactive.on === 'boolean') out.proactiveOn = proactive.on
    const pace = paceFrom(proactive.pace)
    if (pace !== undefined) out.proactivePace = pace
  }
  return out
}

/** A readable folder name from a name, e.g. "Trip Planner" -> "trip-planner". Empty when nothing in it can be one. */
const slugOf = (name: string) => name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '')

/**
 * The bot that has an id, or had it: one it had before still reaches it (formerIds), for what
 * still calls it that way. Only where an id comes from outside, such as a bot's tool call or an app
 * that has not heard of the change yet; everything else knows the current one.
 */
export function findBot(id: string): Bot | undefined {
  return getBot(id) ?? (ID.test(id) ? listBots().find((bot) => bot.formerIds?.includes(id)) : undefined)
}

/** Why no bot can take an id, if none can: it is a page of the app, or it is, or was, another bot's. */
function takenBy(id: string, bot?: Bot): string | undefined {
  // "settings" and "automations" are pages of the app, so no bot may have those addresses.
  if (id === 'settings' || id === 'automations') return `“${id}” is the address of a page in the app, so no bot can have it as its id.`
  // What the owner made is marked "user" (an automation's createdBy), and a bot with that id would pass for the owner.
  if (id === 'user') return '“user” stands for you, so no bot can have it as its id.'
  // A folder there that is not a bot's is not taken over either.
  if (fs.existsSync(botDir(id))) return `${getBot(id)?.name ?? 'Another bot'} already has the id “${id}”.`
  const before = listBots().find((other) => other.id !== bot?.id && other.formerIds?.includes(id))
  if (before) return `“${id}” was ${before.name}’s id, and what was written to it then still reaches ${before.name}.`
}

/** A readable folder name from the bot's name, e.g. "Trip Planner" -> "trip-planner". */
function newId(name: string): string {
  const slug = slugOf(name)
  if (!slug) return `bot-${crypto.randomBytes(4).toString('hex')}`
  for (let n = 1; ; n++) {
    const id = n === 1 ? slug : `${slug}-${n}`
    if (!takenBy(id)) return id
  }
}

/** The id the owner asked a bot to have, as an id: "Trip Planner" is "trip-planner". */
export function idFrom(given: unknown, bot: Bot): string {
  const id = typeof given === 'string' ? slugOf(given) : ''
  if (!id) throw new Error('An id is made of letters a to z, digits and "-", such as "trip-planner".')
  if (id === bot.id) return id
  const taken = takenBy(id, bot)
  if (taken) throw new Error(taken)
  return id
}

/**
 * Moves a bot's folder to a new id, and keeps the one it leaves among the ids that still reach
 * it. The rest of a move (what is filed under the id elsewhere, and its vault) is move.ts's. Gives
 * back what puts the folder back as it was, should what comes after this fail.
 */
export function moveFolder(from: string, to: string): () => void {
  const settings = readSettings(from)
  if (!settings) throw new Error(`No bot with id ${from}`)
  const before = fs.readFileSync(file(from), 'utf8')
  fs.renameSync(botDir(from), botDir(to))
  const back = () => {
    fs.renameSync(botDir(to), botDir(from))
    fs.writeFileSync(file(from), before)
  }
  try {
    // Its look is written down too: one it never chose is made from its id, which is changing.
    writeSettings({ ...settings, id: to, formerIds: [from, ...(settings.formerIds ?? []).filter((former) => former !== to)] })
  } catch (e) {
    back()
    throw e
  }
  return back
}

type Engine = Pick<Settings, 'provider' | 'model' | 'effort'>

/**
 * What a new bot runs on: the engine chosen in Settings, with its default model; else what the
 * main assistant runs on, with its model and effort, so that a bot made from a chat with it works
 * as it does; else the first provider that is ready to use.
 */
function newBotEngine(): Engine {
  const usable = providerInfos().filter((p) => p.connected && p.enabled !== false)
  const chosen = usable.find((p) => p.id === appSettings().defaultProvider)
  if (chosen) return { provider: chosen.id, model: '', effort: '' }
  const main = mainBot()
  if (main && usable.some((p) => p.id === main.provider)) return { provider: main.provider, model: main.model, effort: main.effort }
  return { provider: usable[0]?.id ?? FALLBACK, model: '', effort: '' }
}

/**
 * The main assistant is made when OpenKumi first starts, before it has looked at which programs
 * are installed and signed in, so it is made on Codex (the fallback) even where only Claude Code,
 * Grok or a local model is ready. Once the providers are known, and each time they change (a
 * sign-in, "Check again"), a main assistant that cannot run on its engine moves to one that is
 * ready, chosen as for a new bot; but only while it has no model chosen and has never answered
 * anything, so an engine it has worked on, or that someone chose a model of, is kept. Installs made
 * before this was done, whose main assistant was left on Codex with nothing to run it, move too.
 *
 * So do the other bots made while there was no model at all, which are on Codex for the same
 * reason. They move only where Codex is not installed: one that someone put on an engine which is
 * only signed out, or on a local model that is not running, stays where it was put.
 */
export function settleEngines() {
  const providers = providerInfos()
  const usable = providers.filter((p) => p.connected && p.enabled !== false)
  if (!usable.length) return
  const noFallback = !providers.find((p) => p.id === FALLBACK)?.path
  // The main assistant is the first of them, so the others find it on its new engine and follow it there.
  for (const [i, bot] of listBots().entries()) {
    if (bot.model || usable.some((p) => p.id === bot.provider)) continue
    if (i > 0 && !(bot.provider === FALLBACK && noFallback)) continue
    if (db.hasAnswered(bot.id)) continue
    const engine = newBotEngine()
    updateBot(bot.id, engine)
    console.log(`${bot.name} was on ${bot.provider}, which is not ready, and has never answered: it runs on ${engine.provider} now.`)
  }
}

/**
 * `purpose` seeds the new bot's own instructions, which it maintains from then on. Without a
 * description, the first sentence of the purpose stands in, for the owner to change. A bot made
 * without a look gets one from its own model, which chooses from its name and purpose once it
 * exists (and the emoji on its sign too, when none was given).
 */
export async function createBot(input: Record<string, unknown>, by: 'user' | 'bot' | 'server' = 'user'): Promise<Bot> {
  const { look, provider, ...patch } = clean(input)
  const name = patch.name?.trim()
  if (!name) throw new Error('A bot needs a name')
  const purpose = typeof input.purpose === 'string' ? input.purpose.slice(0, 8000) : ''
  const app = appSettings()
  const id = newId(name)
  const made: Settings = {
    id,
    ...(by === 'user' ? templateId(input.templateId) : {}),
    emoji: '🤖',
    look: { ...lookFrom(id), ...look },
    voice: '',
    rules: '',
    // A model and effort go with their engine: a bot given only an engine has that engine's defaults.
    ...(provider ? { provider, model: '', effort: '' as const } : newBotEngine()),
    webSearch: app.defaultWebSearch,
    headless: !app.defaultShowBrowser,
    proactivePace: 'auto',
    createdAt: Date.now(),
    ...patch,
    name,
    description: patch.description || describe(purpose),
  }
  writeSettings(made)
  fs.mkdirSync(privateDir(made.id), { recursive: true })
  await scaffold(made.id, name, purpose)
  if (!look) void dress(id, purpose, !patch.emoji)
  track('bot created', { by, engine: made.provider })
  return announce(made.id)!
}

export function updateBot(id: string, patch: Record<string, unknown>): Bot {
  const settings = readSettings(id)
  if (!settings) throw new Error(`No bot with id ${id}`)
  const { look, ...rest } = clean(patch)
  const next = { ...settings, ...rest, look: { ...settings.look, ...look } }
  if (!next.name.trim()) throw new Error('A bot needs a name')
  writeSettings(next)
  // An app showing its proactive updates fetches them again, and its looks go by the new pace from the next one.
  if (next.proactiveOn !== settings.proactiveOn || next.proactivePace !== settings.proactivePace) emit({ type: 'proactive.changed', botId: id })
  return announce(id)!
}

/** Has a model choose a look and an emoji for a bot of this name and purpose. Null when its answer was no use. */
async function chooseLook(providerId: string, model: string, name: string, purpose: string, signal: AbortSignal, botId?: string) {
  const provider = getProvider(providerId)
  if (!provider.info().connected) throw new Error(`${provider.info().name} is not connected, so it cannot choose a look.`)
  return readChoice(await askOnce(provider, { botId, model, instructions: CHOOSE_LOOK, text: lookQuestion(name, purpose), signal }))
}

/** A new bot's model chooses its look. Whatever the owner changes meanwhile is kept, and a failure leaves the look it was made with. */
async function dress(id: string, purpose: string, emoji: boolean) {
  const before = getBot(id)
  if (!before) return
  choosing.add(id)
  announce(id)
  try {
    const choice = await chooseLook(before.provider, before.model, before.name, purpose, AbortSignal.timeout(120_000), id)
    const now = readSettings(id)
    if (!choice || !now) return
    updateBot(id, {
      ...(writeLook(now.look) === writeLook(before.look) ? { look: choice.look } : {}),
      ...(emoji && now.emoji === before.emoji ? { emoji: choice.emoji } : {}),
    })
  } catch {
    // The look it was made with is a fine look.
  } finally {
    choosing.delete(id)
    announce(id)
  }
}

/**
 * "Pick for me": a look chosen by a bot's own model, from its name and what it is for (its rules and
 * its own instructions). Before a bot exists, by the model a new bot would run on. Nothing is saved.
 */
export async function pickLook(input: Record<string, unknown>): Promise<{ look: Look; emoji: string }> {
  const bot = typeof input.botId === 'string' ? findBot(input.botId) : undefined
  if (input.botId !== undefined && !bot) throw new Error(`No bot with id ${input.botId}`)
  const name = (typeof input.name === 'string' && input.name.trim()) || bot?.name || 'A new bot'
  let purpose = typeof input.purpose === 'string' ? input.purpose : ''
  if (bot && !purpose.trim()) {
    let own = ''
    try {
      own = fs.readFileSync(path.join(workspaceDir(bot.id), 'AGENTS.md'), 'utf8')
    } catch {}
    purpose = [bot.description, bot.rules, own.slice(0, 3000)].filter(Boolean).join('\n\n')
  }
  const engine = bot ?? newBotEngine()
  const choice = await chooseLook(engine.provider, engine.model, name, purpose, AbortSignal.timeout(120_000), bot?.id)
  if (!choice) throw new Error('The model did not come up with a look. Try again, or choose one yourself.')
  return choice
}

export function deleteBot(id: string) {
  if (!readSettings(id)) return
  fs.rmSync(botDir(id), { recursive: true, force: true })
  track('bot deleted')
  emit({ type: 'bot.delete', id })
  // A bot made later under the same name gets the same id, and should not take this one's place in the owner's order, or be hidden.
  const { botOrder, hiddenBots, briefing } = appSettings()
  if (botOrder.includes(id) || hiddenBots.includes(id) || briefing.bots?.includes(id)) {
    const bots = briefing.bots && briefing.bots.filter((other) => other !== id)
    updateSettings({
      botOrder: botOrder.filter((other) => other !== id),
      hiddenBots: hiddenBots.filter((other) => other !== id),
      briefing: { ...briefing, bots, schedule: bots?.length === 0 ? 'off' : briefing.schedule },
    })
  }
}

/**
 * OpenKumi once had its own ChatGPT sign-in. Bots that ran on it now run on Codex, which uses
 * the same ChatGPT account through OpenAI's own program; the model each bot had chosen is kept.
 */
export function moveOffChatGPTSignIn() {
  for (const bot of listBots()) if (bot.provider === 'chatgpt') updateBot(bot.id, { provider: 'codex' })
  const app = appSettings()
  if (app.defaultProvider === 'chatgpt' || app.disabledProviders.includes('chatgpt')) {
    updateSettings({
      defaultProvider: app.defaultProvider === 'chatgpt' ? '' : app.defaultProvider,
      disabledProviders: app.disabledProviders.filter((id) => id !== 'chatgpt'),
    })
  }
  // The sign-in it kept is of no use to anything now.
  if (readSecrets().chatgpt) writeSecret('chatgpt', null)
}

/**
 * Bots used to be rows in the database, with a browser profile at the top of their folder.
 * This writes each one out as a folder in the current layout, keeping its id and its logins.
 */
export async function importLegacyBots(rows: Record<string, any>[]) {
  for (const r of rows) {
    const id = String(r.id)
    if (!ID.test(id) || fs.existsSync(file(id))) continue
    const profile = path.join(botDir(id), 'browser-profile')
    if (fs.existsSync(profile)) {
      fs.mkdirSync(privateDir(id), { recursive: true })
      fs.renameSync(profile, path.join(privateDir(id), 'browser-profile'))
    }
    const memory = String(r.memory ?? '').trim()
    if (memory) {
      fs.mkdirSync(path.join(workspaceDir(id), 'memory'), { recursive: true })
      fs.writeFileSync(path.join(workspaceDir(id), 'memory', 'notes.md'), `# Notes from earlier conversations\n\n${memory}\n`)
    }
    await scaffold(id, String(r.name), String(r.instructions ?? ''))
    // Written last: its presence is what marks the bot as imported.
    writeSettings({
      id,
      name: String(r.name),
      emoji: String(r.emoji || '🤖'),
      description: '',
      look: lookFrom(id),
      voice: '',
      rules: '',
      provider: String(r.provider || FALLBACK),
      model: String(r.model ?? ''),
      effort: (EFFORTS.includes(r.effort) ? r.effort : '') as Effort,
      webSearch: !!r.web_search,
      headless: !!r.headless,
      proactivePace: 'auto',
      createdAt: Number(r.created_at) || Date.now(),
    })
  }
}
