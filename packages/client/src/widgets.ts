// A phone's widgets (apps/mobile/modules/widgets), as far as it can be worked out apart from the
// phone: what a tap on one asks for, and whether there is anything new for them to show.
import type { Bot } from '@openkumi/shared'
import type { State } from './store'

/** What a tap asks for: a page of the app, or to write, say something or call. `library` and `app` name nothing. */
export type TapKind = 'artifact' | 'library' | 'automation' | 'chat' | 'type' | 'speak' | 'call' | 'app'
export interface Tap {
  kind: TapKind
  /** The artifact, the automation or the bot. */
  id: string
  /** What shows that the tap comes from a widget, and not from a link someone wrote. */
  pass: string
}

const NAMED: TapKind[] = ['artifact', 'automation', 'chat', 'type', 'speak', 'call']
const KINDS: TapKind[] = [...NAMED, 'library', 'app']

/** The tap a link is (openkumi://widget/call?id=kumi&pass=…), or null for any other link. */
export function tapOf(link: string): Tap | null {
  const found = /^[a-z-]+:\/\/widget\/([a-z]+)(?:\?([^#]*))?$/.exec(link)
  if (!found) return null
  const given = new URLSearchParams(found[2] ?? '')
  const kind = KINDS.find((kind) => kind === found[1])
  const id = given.get('id') ?? ''
  // From widgets newer than the app, or made up: the app opens, and that is all.
  if (!kind || (NAMED.includes(kind) && !id)) return { kind: 'app', id: '', pass: '' }
  return { kind, id, pass: given.get('pass') ?? '' }
}

/**
 * What a tap may do. One that has the microphone listen has to come from a widget, which `ours`
 * says: anyone can write a link, and one in a web page is not to start a call. It opens the
 * conversation instead.
 */
export const allowed = (tap: Tap, ours: boolean): TapKind => (ours ? tap.kind : tap.kind === 'speak' ? 'type' : tap.kind === 'call' ? 'chat' : tap.kind)

/** Everything the widgets show, in a line: they are drawn anew when it changes. */
export function widgetNews({ bots, artifacts, automations, settings }: Pick<State, 'bots' | 'artifacts' | 'automations' | 'settings'>): string {
  return JSON.stringify([
    bots.map((bot) => [bot.id, bot.name, faceOf(bot)]),
    settings.botSort === 'manual' && settings.botOrder,
    settings.hiddenBots,
    artifacts?.map((page) => [page.id, page.botId, page.title, page.edited, page.every, page.refreshed, !!page.error, page.glance]),
    automations.map((one) => [one.id, one.botId, one.title, one.lastRunAt, one.lastStatus]),
  ])
}

/** What a bot's pictures are drawn from. The number goes up when they are drawn another way. */
export const faceOf = (bot: Pick<Bot, 'emoji' | 'look'>) => JSON.stringify([1, bot.emoji, bot.look])
