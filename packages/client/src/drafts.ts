// What is being written and was not sent: the text, who it names, the message it answers and the
// files that go with it, for each place one writes in. It is there when its writer comes back to the
// chat, also after the app was closed (unsent.ts says where it is kept). It belongs to the device
// it was written on: nothing of it goes to the server before it is sent, but for the files, which
// wait there (attachments.ts). Nothing here grows old: it goes when it is sent or taken out.
import { useSyncExternalStore } from 'react'
import type { ChannelFile, ChannelMessage } from '@openkumi/shared'
import { t } from '@openkumi/shared/i18n'
import type { Draft, Tag } from './tags'
import { remembered, useRemembered } from './unsent'

/** A file picked to go with what is being written. How it gets to the server is in attachments.ts. */
export interface Pending {
  id: string
  name: string
  /** Its media type, as far as the device can tell. */
  type: string
  /** Something to show it by while it waits: an address of the picture on this device. */
  preview?: string
  /** The bot it goes up for. One written in a channel goes into the channel's files instead. */
  botId?: string
  /** Its id on the server, once it is there waiting to be sent; in a channel, its path there. */
  staged?: string
  /** When it got there. */
  stagedAt?: number
  /** In a channel: the file as its message names it. */
  shared?: ChannelFile
  /** The name the device keeps its own copy under, until the file is sent or taken out. Null while there is none yet, or when it could not be kept; missing where files are not kept at all. */
  copy?: string | null
  /** It did not go up, and the message goes without it. */
  error?: string
  /** What was wrong is that the environment could not be reached: it goes up when it can be again. */
  unreached?: boolean
  /** It is no longer on the device, nor on the server: only its owner can pick it again. */
  lost?: boolean
}

export interface Writing extends Draft {
  /** The message it answers, in a channel. */
  reply: ChannelMessage | null
  /** What answering put in front of it, the name of the bot answered: it goes again with the answer. */
  led: string
  files: Pending[]
  /** Kept from before the app was opened: who it names is looked up again (`brought` in tags.ts). */
  before?: boolean
}

const NOTHING: Writing = { text: '', tags: [], reply: null, led: '', files: [] }

/** Where a device keeps its own copies of picked files, in the app's storage. */
export interface Copies {
  /** Copies a file of the device's under a name of ours. Throws when it cannot. */
  keep(uri: string, name: string): void
  /** Where the copy is now, or null when it is gone. */
  uri(name: string): string | null
  remove(name: string): void
}
/** Set by an app that keeps its files too: the phone. In the window, the files of a draft last as long as it is open. */
export let copies: Copies | null = null
export const keepFiles = (place: Copies) => void (copies = place)

/** The server throws a file that waits away after a day, when another comes: one waiting about that long goes up again. */
export const STALE = 20 * 60 * 60_000

/** What is written down of files: not how they are shown, which is found again. */
export const packed = (files: Pending[]) => files.filter((f) => f.copy !== undefined).map(({ preview, lost, ...file }) => (lost ? { ...file, error: undefined } : file))

/** What is written down of names: who it is, not all that is known about them, which may be another by the time it is read. */
export const packedTags = (tags: Tag[]): Tag[] => tags.map(({ from, to, named: { mention, label, wakes, off } }) => ({ from, to, named: { mention, label, wakes, off } }))

/** A file as it was kept: shown by the copy, and up on the server for as long as it waits there. */
export function back(file: Pending): Pending {
  const uri = file.copy ? (copies?.uri(file.copy) ?? null) : null
  const copy = uri && file.copy
  const waits = !!file.shared || (!!file.staged && Date.now() - (file.stagedAt ?? 0) < STALE)
  const { staged, stagedAt, ...rest } = file
  return {
    ...(waits ? file : rest),
    copy,
    ...(uri && file.type.startsWith('image/') && { preview: uri }),
    ...(!uri && !waits && { lost: true, error: t('No longer on this device') }),
  }
}

const writings = remembered<Writing>('draft', {
  save({ text, tags, reply, led, files }) {
    const kept = packed(files)
    if (!text && !reply && !kept.length) return null
    return {
      text,
      ...(tags.length && { tags: packedTags(tags) }),
      ...(reply && { reply }),
      ...(led && { led }),
      ...(kept.length && { files: kept }),
    }
  },
  load({ text = '', tags = [] as Tag[], reply = null, led = '', files = [] as Pending[] }) {
    return { text, tags, reply, led, files: files.map(back), before: true }
  },
  dropped: ({ files }) => dropped(files),
})
let dropped = (_files: Pending[]) => {}
/** `fn` lets go of the files of a draft that went with its bot (attachments.ts). */
export const onDropped = (fn: (files: Pending[]) => void) => void (dropped = fn)

/** What is being written at a place, as it stands, outside of any view. */
export const writingAt = (place: string): Writing => writings.get(place) ?? NOTHING
/** What is being written at a place. */
export const useWriting = (place: string): Writing => useRemembered(writings, place) ?? NOTHING

/** The message answered there, for what shows only that: it is not drawn again with every letter. */
export const useReplying = (place: string): ChannelMessage | null => useSyncExternalStore(writings.onChange, () => writingAt(place).reply)

/** With a change to it. What has nothing in it any more is gone. */
function changed(now: Writing, change: Partial<Writing>): Writing | null {
  const next = { ...now, ...change }
  return next.text || next.reply || next.files.length ? next : null
}

/** Changes what is being written at a place. */
export const write = (place: string, change: Partial<Writing>) => writings.set(place, changed(writingAt(place), change))

/**
 * For a message about to be sent from a place: changes what is being written there once it is known
 * whether the message got there. By then another environment may be showing, with a bot or a channel
 * of the same id, which is none of this one's business.
 */
export function whereWritten(place: string): (change: (now: Writing) => Partial<Writing>) => void {
  const there = writings.there(place)
  return (change) => there((now = NOTHING) => changed(now, change(now)))
}

/** Takes away all that is being written at a place. Its files are let go of in attachments.ts. */
export const unwrite = (place: string) => writings.set(place, null)

/** The places where something is being written, as it stands. */
export const placesWritten = (): string[] => [...writings.all().keys()]

// ---- which chats have something unsent, for the lists

/** Whether somebody wrote anything: not when all there is, is the name that answering put there. */
const written = ({ text, led, files }: Writing) => files.length > 0 || !!(led && text.startsWith(led) ? text.slice(led.length) : text).trim()

let marked: ReadonlySet<string> = new Set()
function places(): ReadonlySet<string> {
  const now = [...writings.all()].filter(([, writing]) => written(writing)).map(([place]) => place)
  // The same one while the same chats have something, so the lists are not drawn again with every letter.
  if (now.length !== marked.size || now.some((place) => !marked.has(place))) marked = new Set(now)
  return marked
}
/** The places that have something unsent. */
export const useUnsentPlaces = () => useSyncExternalStore(writings.onChange, places)

/** How much of a draft is said where it is named. */
const WORDS = 70

/** What is unsent at a place, in a few words: how the text begins, or how many photos or files there are. */
export function draftWords(place: string): string {
  const { text, files } = writingAt(place)
  const line = text.replace(/\s+/g, ' ').trim()
  const begins = line.length > WORDS ? `${line.slice(0, WORDS).replace(/\s+\S*$/, '')}…` : line
  const photos = files.filter((f) => f.type.startsWith('image/')).length
  return [
    begins && t('“{words}”', { words: begins }),
    photos > 0 && t('{count, plural, one {# photo} other {# photos}}', { count: photos }),
    files.length > photos && t('{count, plural, one {# file} other {# files}}', { count: files.length - photos }),
  ]
    .filter(Boolean)
    .join(' · ')
}
