// The order the bots are listed in, in the computer's sidebar and on the phone's first screen: as
// they were made, the one last talked with first, or the owner's own order. Which it is, and the
// owner's order, are settings kept on the server, so every device lists them the same way.
// Everywhere else the bots stay as the server sends them, as they were made: the first of those
// is the main assistant.
// The owner can also hide a bot they only use through their other bots (Settings.hiddenBots): both
// lists then show it apart, folded away under Hidden at their foot. It works as any other bot does.
import { useMemo } from 'react'
import type { Bot, BotSort, Thread } from '@openkumi/shared'
import { t } from '@openkumi/shared/i18n'
import { saveSettings, useStore } from './store'

/**
 * The bot with this id, or the one that had it before (Bot.formerIds): an address, a notification
 * or a message from before a bot's id changed still finds it.
 */
export function botById(bots: Bot[], id: string | undefined): Bot | undefined {
  if (!id) return undefined
  return bots.find((bot) => bot.id === id) ?? bots.find((bot) => bot.formerIds?.includes(id))
}

/** The id a bot has now, from one it may have had before: what a screen opened for a bot goes on with. */
export const useBotId = (id: string) => useStore((s) => botById(s.bots, id)?.id ?? id)

/** The orders to choose from, as both apps call them. */
export const BOT_SORTS: readonly (readonly [BotSort, string])[] = [
  ['created', t('Date created')],
  ['recent', t('Last message')],
  ['manual', t('My own order')],
]

/**
 * The bots in the order chosen. `bots` come as they were made, and stay so among bots the order
 * does not tell apart. A server from before there was a choice says nothing: as they were made.
 */
export function sortBots(bots: Bot[], threads: Thread[], sort: BotSort | undefined, order: string[] = []): Bot[] {
  if (sort === 'recent') {
    // When something last happened in each bot's conversation: the time shown beside it. A bot
    // nothing has been said to yet goes by when it was made, so a new one starts at the top.
    const last = new Map<string, number>()
    for (const t of threads) if (!t.parentId && !t.archivedAt && !last.has(t.botId)) last.set(t.botId, t.updatedAt)
    const at = (bot: Bot) => last.get(bot.id) ?? bot.createdAt
    return [...bots].sort((a, b) => at(b) - at(a))
  }
  if (sort === 'manual') {
    // A bot the order does not name (one made since) comes after the ones it does.
    const place = new Map(order.map((id, i) => [id, i]))
    const at = (bot: Bot) => place.get(bot.id) ?? order.length
    return [...bots].sort((a, b) => at(a) - at(b))
  }
  return bots
}

/** The ids with one of them moved to the place `to`, counted in the list as it is afterwards. */
export function moved(ids: string[], id: string, to: number): string[] {
  const rest = ids.filter((other) => other !== id)
  rest.splice(Math.max(0, Math.min(rest.length, to)), 0, id)
  return rest
}

/**
 * The ids with one of them moved to the place `to` among the ones `shown` (the bots listed, not
 * hidden), counted as that list is afterwards. Each hidden one stays just after the bot listed
 * before it (or first, if none was), so it comes back next to the same bots when it is shown again.
 */
export function movedAmong(ids: string[], shown: string[], id: string, to: number): string[] {
  const order = moved(shown, id, to)
  // Put back where it was: nothing changes, whatever is hidden around it.
  if (order.every((other, i) => other === shown[i])) return ids
  const listed = new Set(shown)
  const after = new Map<string | null, string[]>()
  let last: string | null = null
  for (const other of ids) {
    // The one moved is no landmark: what was hidden after it stays where it was.
    if (listed.has(other)) last = other === id ? last : other
    else after.set(last, [...(after.get(last) ?? []), other])
  }
  return [...(after.get(null) ?? []), ...order.flatMap((other) => [other, ...(after.get(other) ?? [])])]
}

/**
 * The ids of the bots hidden from the list, of those there are (`bots` as the server sends them).
 * Never the main assistant, the first of them: it is always listed.
 */
export function hiddenIds(bots: Bot[], hidden: string[] | undefined): Set<string> {
  return new Set((hidden ?? []).filter((id) => id !== bots[0]?.id && bots.some((bot) => bot.id === id)))
}

/** The bots as a list shows them, the order they are in, which are hidden, and the ways to change that. */
export function useBotOrder() {
  const all = useStore((s) => s.bots)
  const threads = useStore((s) => s.threads)
  const chosen = useStore((s) => s.settings.botSort)
  const order = useStore((s) => s.settings.botOrder)
  const hiding = useStore((s) => s.settings.hiddenBots)
  // A server from before the bots could be ordered would not keep the choice: there is none to offer.
  const choosable = useStore((s) => s.defaults.botSort !== undefined)
  // Nor one from before bots could be hidden: none is.
  const hidable = useStore((s) => s.defaults.hiddenBots !== undefined)
  const bots = useMemo(() => sortBots(all, threads, chosen, order), [all, threads, chosen, order])
  const { listed, hidden } = useMemo(() => {
    const ids = hiddenIds(all, hiding)
    return { listed: bots.filter((bot) => !ids.has(bot.id)), hidden: bots.filter((bot) => ids.has(bot.id)) }
  }, [all, bots, hiding])
  const sort: BotSort = chosen ?? 'created'
  return {
    /** Every bot, in the order chosen: what a list that has them all shows (search, automations). */
    bots,
    /** The bots listed, without the hidden ones: the sidebar's and the phone's list, and ⌘1–9. */
    listed,
    /** The bots hidden from the list, in the order chosen. */
    hidden,
    sort,
    choosable,
    hidable,
    /** Hides a bot from the list, or lists it again. The main assistant is always listed. */
    hide(id: string, hide: boolean): Promise<void> {
      const rest = [...hiddenIds(all, hiding)].filter((other) => other !== id)
      return saveSettings({ hiddenBots: hide && id !== all[0]?.id ? [...rest, id] : rest })
    },
    /** Orders the bots this way. Their own order, before the owner made one, starts as what is showing. */
    choose(next: BotSort): Promise<void> {
      const arranged = (order ?? []).some((id) => all.some((bot) => bot.id === id))
      return saveSettings({ botSort: next, ...(next === 'manual' && !arranged ? { botOrder: bots.map((bot) => bot.id) } : {}) })
    },
    /** Puts a bot at the place `to` of the list of the bots listed, which makes the order the owner's own. */
    move(id: string, to: number): Promise<void> {
      return saveSettings({ botSort: 'manual', botOrder: movedAmong(bots.map((bot) => bot.id), listed.map((bot) => bot.id), id, to) })
    },
  }
}
