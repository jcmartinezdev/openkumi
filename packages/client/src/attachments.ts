// Files the owner is about to send with a message. Each goes up to the server as soon as it is
// picked, where it waits out of the bot's sight, so it is there by the time the message goes; it is
// thrown away if the owner changes their mind. They are part of what is being written (drafts.ts), a
// draft for each bot's conversation, thread and channel, so looking at a subagent and coming back
// does not lose them. An app that keeps what is unsent (the phone) keeps a copy of each too, and sends
// it up again when the server no longer has it. How a file is read and made smaller is up to each app.
import { useEffect } from 'react'
import type { Attachment, ChannelFile } from '@openkumi/shared'
import { t } from '@openkumi/shared/i18n'
import { botById } from './bots'
import { type Pending, STALE, copies, onDropped, unwrite, useWriting, write, writingAt } from './drafts'
import { ApiError, api, onEnvironmentChange, passing, request, stateNow, useStore } from './store'
import { environmentNow, homeOf, placeNow } from './unsent'

export type { Pending }

/** Pictures are sent no larger than this on their long side: models see no more than that, and a phone's photo is many times it. */
export const PICTURE_SIDE = 2048
/** As many files as one message takes (the server's limit too). */
export const MAX = 10

/**
 * The middle of a picture that has the shape of what was seen of it, as a camera fills its place on
 * the screen: where it starts and how large it is. Null when it has that shape already.
 */
export function cropTo(picture: { width: number; height: number }, seen: { width: number; height: number }): { originX: number; originY: number; width: number; height: number } | null {
  const scale = Math.min(picture.width / seen.width, picture.height / seen.height)
  const width = Math.round(seen.width * scale)
  const height = Math.round(seen.height * scale)
  if (!(width > 0 && height > 0) || (picture.width - width) / picture.width + (picture.height - height) / picture.height < 0.02) return null
  return { originX: Math.floor((picture.width - width) / 2), originY: Math.floor((picture.height - height) / 2), width, height }
}

/**
 * A file picked on the device: what it is called, and how to read it. A picture is read made
 * smaller, which can change its kind (a large PNG becomes a JPEG), so its name comes with it, and
 * where the smaller one is on the device, when it is a file there.
 */
export interface Picked {
  name: string
  type: string
  preview?: string
  read: () => Promise<{ body: Blob; name: string; uri?: string }>
}

/** Called with a file's preview when it is no longer shown, for the app to let go of it. */
let release = (_preview: string) => {}
export const onRelease = (fn: (preview: string) => void) => void (release = fn)

/** The files picked since the app was opened, and how to read them. One from before is read from its copy. */
const reading = new Map<string, Pick<Picked, 'read' | 'preview'>>()
/** The files on their way up now. */
const going = new Map<string, Promise<'trouble' | void>>()

/** Messages kept until they can be sent (outbox.ts) have files too: one sent from a draft as its files were still on their way up takes them along. */
interface Holder {
  find(id: string): Pending | undefined
  patch(id: string, values: Partial<Pending>): void
}
let holder: Holder | undefined
export const alsoHeldBy = (other: Holder) => void (holder = other)

const channelOf = (place: string) => (place.startsWith('channel:') ? homeOf(place).slice(8) : '')
const inDraft = (place: string, id: string) => writingAt(place).files.find((f) => f.id === id)
const fileAt = (place: string, id: string) => inDraft(place, id) ?? holder?.find(id)
function patch(place: string, id: string, values: Partial<Pending>) {
  if (inDraft(place, id)) write(place, { files: writingAt(place).files.map((f) => (f.id === id ? { ...f, ...values } : f)) })
  if (holder?.find(id)) holder.patch(id, values)
}

/** A file's bytes again, from the copy the device keeps. */
async function fromCopy({ copy, name }: Pending): ReturnType<Picked['read']> {
  const uri = copy && copies?.uri(copy)
  if (!uri) throw new Error(t('No longer on this device'))
  return { body: await (await fetch(uri)).blob(), name }
}

/** Sends one file up to wait for its message, once the device has its own copy of it. Settles when it is there or did not get there, which the file then says: with 'trouble' when that was the server's. */
export function sendOne(from: string, file: Pending): Promise<'trouble' | void> {
  const already = going.get(file.id)
  if (already) return already
  const way = goUp(from, file)
  going.set(file.id, way)
  return way
}

async function goUp(from: string, file: Pending): Promise<'trouble' | void> {
  const { id } = file
  /** Where it is by now: the bot's id may change while it is on its way. */
  let place = from
  const environment = environmentNow()
  let read = false
  try {
    const { body, name, uri } = await (reading.get(id)?.read() ?? fromCopy(file))
    read = true
    place = placeNow(from)
    // Taken out meanwhile, or another environment is being shown, which is not to have it.
    if (!fileAt(place, id)) return
    if (copies && uri && !file.copy) {
      const copy = `${id}${/\.[a-z0-9]{1,8}$/i.exec(name)?.[0] ?? ''}`
      try {
        copies.keep(uri, copy)
        patch(place, id, { copy })
      } catch {
        // No room for it: it goes up as it is, and is there for as long as the server keeps it.
      }
    }
    const channel = channelOf(place)
    const botId = botById(stateNow().bots, file.botId)?.id ?? file.botId ?? ''
    const send = () =>
      channel
        ? request('POST', `/api/channels/${encodeURIComponent(channel)}/files?path=${encodeURIComponent(name)}`, body, 'application/octet-stream', true)
        : request('POST', `/api/bots/${encodeURIComponent(botId)}/attachments?name=${encodeURIComponent(name)}`, body, undefined, true)
    // Once more when the connection went while it was on its way, and is back by now.
    const res = await send().catch((e) => (e instanceof ApiError || !stateNow().connected || !fileAt(placeNow(from), id) ? Promise.reject(e) : send()))
    const saved: Pick<Attachment, 'id' | 'type'> & ChannelFile = await res.json()
    place = placeNow(from)
    // Taken out while it was on its way: it is not wanted after all. What a channel was given stays in its files.
    if (!fileAt(place, id)) return void (channel || environmentNow() !== environment || forget(botId, saved.id))
    patch(place, id, channel ? { staged: saved.path, shared: saved } : { staged: saved.id, stagedAt: Date.now(), type: saved.type })
  } catch (e) {
    place = placeNow(from)
    const unreached = read && passing(e)
    // Out of reach, or a server in trouble, is nothing wrong with the file: it waits, and goes up when it can.
    if (!unreached || stateNow().connected) patch(place, id, { error: (e as Error).message || t('Could not be sent'), ...(unreached && { unreached }) })
    if (unreached && e instanceof ApiError) return 'trouble'
  } finally {
    going.delete(id)
  }
}

/** Sends up the files of a draft that are not on the server: kept from before, gone from there by now, or picked while it could not be reached. */
function sendUp(place: string) {
  for (const file of writingAt(place).files) {
    if (file.lost || going.has(file.id)) continue
    const stale = !!file.stagedAt && !!file.copy && Date.now() - file.stagedAt > STALE
    if (file.staged ? !stale : file.error && !file.unreached) continue
    patch(place, file.id, { staged: undefined, stagedAt: undefined, error: undefined, unreached: undefined })
    void sendOne(place, file)
  }
}

/** Tries again with the files of a draft that did not go up. */
export function tryAgain(place: string) {
  const { files } = writingAt(place)
  write(place, { files: files.map((f) => (f.error && !f.lost ? { ...f, error: undefined, unreached: undefined } : f)) })
  sendUp(place)
}

/** The files waiting to go with what is being written at a place. Ones that are not on the server go up while it is looked at. */
export function usePending(place: string): Pending[] {
  const { files } = useWriting(place)
  const connected = useStore((s) => s.connected)
  useEffect(() => {
    if (connected) sendUp(place)
  }, [place, connected])
  return files
}

/** Adds files to a draft and sends each up to wait for the message. At most `MAX` wait at once. */
export function addFiles(place: string, botId: string, picked: Picked[]) {
  const room = MAX - writingAt(place).files.length
  for (const file of picked.slice(0, Math.max(0, room))) {
    const one: Pending = { id: Math.random().toString(36).slice(2), name: file.name, type: file.type, preview: file.preview, ...(botId && { botId }), ...(copies && { copy: null }) }
    reading.set(one.id, file)
    write(place, { files: [...writingAt(place).files, one] })
    void sendOne(place, one)
  }
}

const forget = (botId: string, staged: string) => void api('DELETE', `/api/bots/${encodeURIComponent(botId)}/attachments/${staged}`).catch(() => {})

/** Lets go of what the device holds of files that are no longer in a draft. One that a message kept to be sent has too stays. */
export function letGo(files: Pending[]) {
  for (const { id, preview, copy } of files) {
    if (holder?.find(id)) continue
    reading.delete(id)
    if (preview) release(preview)
    if (copy) copies?.remove(copy)
  }
}
onDropped(letGo)

/** Throws files away on the server that were to go to a bot. What a channel was given stays in its files. */
export const takeBack = (files: Pending[]) => files.forEach((f) => f.staged && f.botId && !holder?.find(f.id) && forget(f.botId, f.staged))

/** Takes a file out of a draft, and throws it away on the server if it got there. */
export function removeFile(place: string, id: string) {
  const file = inDraft(place, id)
  if (!file) return
  write(place, { files: writingAt(place).files.filter((f) => f.id !== id) })
  takeBack([file])
  letGo([file])
}

/** Whether a draft's files are all on the server (or have failed, and will be left out). */
export const ready = (files: Pending[]) => files.every((f) => f.staged || f.error)

/** Takes files that went with a message out of the draft. The conversation has them now. */
export function sent(from: string, ids: string[]) {
  const place = placeNow(from)
  const { files } = writingAt(place)
  write(place, { files: files.filter((f) => !ids.includes(f.id)) })
  letGo(files.filter((f) => ids.includes(f.id)))
}

/** Deletes what is being written at a place, with its files. */
export function deleteDraft(place: string) {
  const { files } = writingAt(place)
  unwrite(place)
  takeBack(files)
  letGo(files)
}

// A window does not keep the files of its drafts: they go as it leaves the environment they were picked in.
onEnvironmentChange(() => {
  for (const { preview } of reading.values()) if (preview) release(preview)
  reading.clear()
})

/** A size for people to read: "820 B", "14 KB", "3.1 MB". */
export const sizeOf = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)

/** The pictures every app can show, and models see. */
export const isPicture = (type: string) => /^image\/(png|jpeg|gif|webp)$/.test(type)

/** Where the conversation keeps a file that was sent in it. */
export const keptAt = (threadId: string, id: string) => `/api/threads/${encodeURIComponent(threadId)}/attachments/${id}`

/** The videos the apps play: MP4 and QuickTime, as phones and cameras make them, and WebM. */
export const isVideo = (type: string) => /^video\/(mp4|quicktime|webm)$/.test(type)

/** What a bot shows its owner as a gallery: photos (a phone's HEIC ones too) and videos. Anything else is a card. */
export const inGallery = (type: string) => isPicture(type) || type === 'image/heic' || type === 'image/heif' || isVideo(type)

/**
 * A small picture of a photo or video the conversation keeps, for a gallery's tile: a JPEG of a few
 * dozen kilobytes instead of the photo itself. A computer that cannot make one answers 404, and the
 * app shows the photo instead.
 */
export const previewAt = (threadId: string, id: string) => `${keptAt(threadId, id)}/preview`

/** An address a player can stream a video the conversation keeps from (it cannot send the access code): asked for with POST. */
export const mediaAt = (threadId: string, id: string) => `${keptAt(threadId, id)}/media`

/**
 * How many tiles a gallery of `count` photos and videos shows: all of up to six; of more, six, the
 * last saying how many more there are ("+13").
 */
export const galleryTiles = (count: number): { shown: number; more: number } => (count <= 6 ? { shown: count, more: 0 } : { shown: 6, more: count - 6 })

/** What a gallery holds, in words: "19 photos", "2 videos", "17 photos and 2 videos". */
export function galleryWords(files: Pick<Attachment, 'type'>[]): string {
  const videos = files.filter((f) => isVideo(f.type)).length
  const photos = files.length - videos
  if (!videos) return t('{count, plural, one {# photo} other {# photos}}', { count: photos })
  if (!photos) return t('{count, plural, one {# video} other {# videos}}', { count: videos })
  return t('{photos, plural, one {# photo} other {# photos}} and {videos, plural, one {# video} other {# videos}}', { photos, videos })
}

/** A short word for a file's kind, shown on its card: "PDF", "CSV", "DOCX". */
export const kindOf = (name: string, type: string) => (type === 'application/pdf' ? 'PDF' : name.includes('.') ? name.split('.').pop()!.toUpperCase().slice(0, 5) : t('File'))
