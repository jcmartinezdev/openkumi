// Whom a phone's share sheet can send something to (apps/mobile/modules/share): the sheet is a
// program of its own, so the app writes it down for it, as the app itself lists them.
import type { ChannelMention } from '@openkumi/shared'
import { hiddenIds, sortBots } from './bots'
import { channelLists, nameable } from './channels'
import type { State } from './store'

/** `Whom` in apps/mobile/modules/share/shared/Whom.swift: change both. */
export interface Whom {
  /** The phone's name at its computer (`deviceTag`), and what it calls that computer. */
  tag: string
  computer: string
  /** The main assistant first, then the others in the order the app lists them, without the hidden ones. `former` are ids a bot had before. */
  bots: { id: string; name: string; former?: string[] }[]
  /** The others whose conversation something happened in last, the newest first. */
  recent: string[]
  /** The open channels this person is in, and who can be named in each. */
  channels: { id: string; name: string; named: { label: string; mention: ChannelMention; wakes: boolean }[] }[]
}

/** As many as fit above the whole list without hiding it. */
const RECENT = 3

export function whomOf({ bots, threads, settings, channels, people, about }: Pick<State, 'bots' | 'threads' | 'settings' | 'channels' | 'people' | 'about'>, { tag, computer }: Pick<Whom, 'tag' | 'computer'>): Whom {
  const [main, ...others] = bots
  const hidden = hiddenIds(bots, settings.hiddenBots)
  const shown = others.filter((bot) => !hidden.has(bot.id))
  const talked = new Set(threads.filter((t) => !t.parentId && !t.archivedAt).map((t) => t.botId))
  return {
    tag,
    computer,
    bots: [...(main ? [main] : []), ...sortBots(shown, threads, settings.botSort, settings.botOrder)].map(({ id, name, formerIds }) => ({ id, name, ...(formerIds?.length && { former: formerIds }) })),
    recent: sortBots(shown, threads, 'recent').filter((bot) => talked.has(bot.id)).slice(0, RECENT).map((bot) => bot.id),
    // A server from before channels sends none.
    channels: channelLists(channels ?? [], settings.hiddenChannels)
      .listed.filter((channel) => channel.me === 'joined')
      .map((channel) => ({ id: channel.id, name: channel.name, named: nameable(channel, about.person ?? '', people ?? []).map(({ label, mention, wakes }) => ({ label, mention, wakes })) })),
  }
}
