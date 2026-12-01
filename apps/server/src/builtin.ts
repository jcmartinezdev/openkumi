// The superpowers whose service OpenKumi speaks to itself, rather than over MCP: Apple Calendar
// (CalDAV) and iCloud Mail (IMAP and SMTP), activated with an Apple app-specific password the owner
// makes for them (accounts.ts). Here is what they have in common: checking an account before it is
// kept, how one stands, the owner's settings for them, and their tools, which come from
// apple/calendar.ts and apple/mail.ts with those settings applied.
import type { Allowance, PowerSettings, PowerSettingsView, SuperpowerStatus } from '@openkumi/shared'
import * as accounts from './accounts.ts'
import * as calendar from './apple/calendar.ts'
import * as mail from './apple/mail.ts'
import { getBot } from './bots.ts'
import type { ServiceTool } from './mcp.ts'
import { actionsOf, builtinOf, enabledSuperpowers, forgetSettings, powerSettings, savePowerSettings, superpowerName } from './superpowers.ts'

function needBuiltin(id: string) {
  const b = builtinOf(id)
  if (!b) throw new Error('That superpower is not one OpenKumi speaks to itself.')
  return b
}

/** What the bot is told when the service turned its password down. */
export const refusedPassword = (id: string) => `${superpowerName(id)} did not accept its app-specific password. The user activates it again, with a new one, under Superpowers in your settings.`

/**
 * The tools a bot gets for one of these superpowers, with its owner's settings applied. `report` is
 * told how the service stands when a call finds out (a password it no longer takes).
 */
export function toolsFor(botId: string, id: string, report: (status: SuperpowerStatus) => void): ServiceTool[] {
  const b = needBuiltin(id)
  const { account, password } = accounts.credentials(botId, id)
  const bot = getBot(botId)
  const setup = { botId, botName: bot?.name ?? 'The bot', id, name: superpowerName(id), account, password, settings: powerSettings(botId, id), report }
  return b.kind === 'calendar' ? calendar.tools({ ...setup, url: b.url }) : mail.tools(setup)
}

/** How one of a bot's superpowers stands: its account is tried. */
export async function status(botId: string, id: string): Promise<SuperpowerStatus> {
  const b = needBuiltin(id)
  let creds: { account: string; password: string }
  try {
    creds = accounts.credentials(botId, id)
  } catch (e: any) {
    return { state: 'needs-login', tools: 0, error: String(e?.message ?? e) }
  }
  try {
    if (b.kind === 'calendar') await calendar.check(b.url, creds.account, creds.password)
    else await mail.check(creds.account, creds.password)
    return { state: 'connected', tools: toolsFor(botId, id, () => {}).length, signedIn: true }
  } catch (e: any) {
    if (e instanceof calendar.Refused || e instanceof mail.Refused) return { state: 'needs-login', tools: 0 }
    return { state: 'error', tools: 0, error: String(e?.message ?? e).split('\n')[0].slice(0, 300) }
  }
}

/** A superpower's settings for a bot, as its page shows them. `fresh` looks again at what the account has (calendars, folders). */
export async function view(botId: string, id: string, fresh = false): Promise<PowerSettingsView> {
  const b = builtinOf(id)
  const account = accounts.accountOf(botId, id)
  if (b && account && fresh) {
    const { password } = accounts.credentials(botId, id)
    const merge = await lookAgain(botId, id, account, password)
    // What was found goes into the settings as they are now, and only if the account is still the one looked at.
    if (accounts.accountOf(botId, id) === account) savePowerSettings(botId, id, merge(powerSettings(botId, id)))
  }
  const settings = powerSettings(botId, id)
  return { settings, account, ...(b?.kind === 'mail' ? { sendsAs: mail.sendsAs(account ?? '', settings) } : {}) }
}

/**
 * Looks at what the account has now (its calendars, or its folders and addresses), and gives how to
 * put that into settings: new ones added with the safe choice, gone ones dropped. The looking is done
 * first, so what the owner changed meanwhile is what it goes into.
 */
async function lookAgain(botId: string, id: string, account: string, password: string): Promise<(settings: PowerSettings) => PowerSettings> {
  const b = needBuiltin(id)
  const botName = getBot(botId)?.name ?? 'The bot'
  if (b.kind === 'calendar') {
    const found = await calendar.calendarsOf(b.url, account, password)
    return (settings) => calendar.withCalendars(settings, found)
  }
  const found = await mail.lookAt(account, password)
  return (settings) => mail.withMailbox(settings, found, account, botName)
}

/**
 * The owner gives a bot's account and app-specific password, to activate the superpower or to
 * replace the password of one that is active. It is tried first, and kept only if it works; what
 * the account has (its calendars, its folders) is then there to choose from before it is active.
 */
export async function givePassword(botId: string, id: string, given: { account?: unknown; password?: unknown }): Promise<PowerSettingsView> {
  needBuiltin(id)
  const account = typeof given.account === 'string' ? given.account.trim() : ''
  const password = typeof given.password === 'string' ? given.password.replace(/\s+/g, '') : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account)) throw new Error('Give the account as a whole address, such as you@icloud.com.')
  if (!password) throw new Error('Give the app-specific password.')
  const merge = await lookAgain(botId, id, account, password)
  accounts.keep(botId, id, account, password, enabledSuperpowers(botId).includes(id))
  savePowerSettings(botId, id, merge(powerSettings(botId, id)))
  await close(botId, id)
  return view(botId, id)
}

/** Activating was given up: the account kept for it goes, and what was chosen meanwhile. One that was active stays as it was. */
export function giveUp(botId: string, id: string) {
  if (!accounts.pending(botId, id)) return
  accounts.forget(botId, id)
  forgetSettings(botId, id)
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
      next.actions[action] = choice as Allowance
    }
  }
  const b = builtinOf(id)
  const rest = Object.fromEntries(Object.entries(patch).filter(([key]) => key !== 'actions'))
  if (Object.keys(rest).length) {
    if (!b) throw new Error(`${superpowerName(id)} has only its actions to set.`)
    const botName = getBot(botId)?.name ?? 'The bot'
    Object.assign(next, b.kind === 'calendar' ? calendar.changed(now, rest, bool) : mail.changed(now, rest, bool, accounts.accountOf(botId, id) ?? '', botName))
  }
  savePowerSettings(botId, id, next)
  return next
}

/** Ends what a bot keeps open for a superpower (a mailbox). */
export const close = (botId: string, id: string) => mail.close(botId, id)
/** Ends everything a bot keeps open, when it is deleted. */
export const closeBot = (botId: string) => mail.closeBot(botId)
export const closeAll = () => mail.closeAll()
