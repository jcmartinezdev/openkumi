// Videos going up to YouTube. An upload is started by a bot (on its own, or once its owner said
// yes on its card) and then goes on by itself, apart from any turn of the bot's: the file is sent
// in pieces to an upload address YouTube gives (a "resumable" upload), so that a connection that
// drops, a computer that sleeps or a server that restarts picks up where it stopped; then the
// captions, the playlist and the picture go with it, and YouTube is watched until it has processed
// the video. Its card in the bot's conversation (an 'upload' item) is changed as it goes, and how
// many bytes went is told to the apps live. How it ended reaches the bot as a message.
//
// What an upload is, and how far it got, is kept in the person's folder (youtube-uploads.json), so
// that one cut off by a stop of the server goes on when it starts again. YouTube's upload address
// is kept there too, and nowhere the apps or the bot can read it.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { AnswerSaid, ApprovalCard, Upload, VideoCard } from '@openkumi/shared'
import * as accounts from '../accounts.ts'
import * as agent from '../agent.ts'
import { emit, HOME } from '../config.ts'
import * as db from '../db.ts'
import { getBot } from '../bots.ts'
import { enabledSuperpowers, powerSettings, superpowerName } from '../superpowers.ts'
import * as ws from '../workspace.ts'
import * as account from './account.ts'
import type { At } from './call.ts'
import { API, type Sent, StaleKey, UPLOAD, YouTubeError, answerOf, ask, channelOf, errorOf, isLimit, query, send } from './youtube-api.ts'

/** An upload, as it is kept. */
export interface Job {
  id: string
  botId: string
  power: string
  /** The Google Account it goes up with: signed in as another since, it stops. */
  account: string
  /** The item in the bot's conversation that shows it. */
  thread: string
  item: number
  /** The file, by its path in the bot's workspace, and what it was when the upload started: changed since, it is not sent. */
  file: string
  size: number
  mtime: number
  type: string
  /** What YouTube is told of the video (videos.insert: snippet and status). */
  meta: Record<string, unknown>
  notify: boolean
  thumbnail?: string
  captions?: { file: string; language: string; name: string }
  playlist?: { id: string; title: string }
  /** What the owner is shown of it, and what it is in a line. */
  video: VideoCard
  what: string
  /** YouTube's upload address for it, once it gave one. */
  session?: string
  state: Upload['state']
  sent: number
  videoId?: string
  until?: number
  note?: string
  steps: NonNullable<Upload['steps']>
  /** When it was started, and whether the bot started it on its own (not asked about): those count toward the owner's "at most so many a day". */
  at: number
  own?: boolean
  /** The channel it goes to, by YouTube's id: signed in to another since, it stops. */
  channel?: string
  /** When YouTube had all of it, for how long it is watched while YouTube processes it. */
  processingSince?: number
  /** Its last piece went to YouTube and what came of it is not known yet: YouTube may have all of it, so it cannot be stopped until that is known, also after a restart. */
  last?: boolean
  /** The bot was told how it ended. */
  told?: boolean
}

const FILE = () => path.join(HOME, 'youtube-uploads.json')
/** How long an upload that ended is remembered, for the bot to list and for the uploads a day to be counted. */
const KEPT = 14 * 86_400_000
/** Pieces of the file, each a multiple of 256 KB as YouTube wants. */
const PIECE = 8 * 1024 * 1024
/** How often YouTube is asked whether it has processed a video, and for how long at most. A test's stand-in is quick. */
const LOOK = process.env.OPENKUMI_FAKE_GOOGLE ? 150 : 15_000
const LOOK_FOR = 3 * 3_600_000
/** How long a connection that keeps failing is tried again before the upload fails. */
const TRY_FOR = 30 * 60_000

let jobs: Job[] | null = null
const all = (): Job[] => {
  if (jobs) return jobs
  try {
    const kept = JSON.parse(fs.readFileSync(FILE(), 'utf8'))
    jobs = Array.isArray(kept) ? kept : []
  } catch {
    jobs = []
  }
  return jobs
}
function save() {
  const now = Date.now()
  jobs = all().filter((j) => !ended(j) || now - j.at < KEPT)
  // Written beside it, then put in its place: a stop part-way leaves the uploads as they were, not none.
  fs.writeFileSync(`${FILE()}.new`, JSON.stringify(jobs, null, 1), { mode: 0o600 })
  fs.renameSync(`${FILE()}.new`, FILE())
}
const ended = (j: Job) => j.state === 'done' || j.state === 'scheduled' || j.state === 'failed' || j.state === 'stopped'

/** What is under way, by upload: stopping it ends it. */
const running = new Map<string, AbortController>()
/** Uploads waiting for YouTube to take uploads again. */
const timers = new Map<string, NodeJS.Timeout>()
/** What to do once an upload's run has let go (taken up again under a bot's new id). */
const handoff = new Map<string, () => void>()

const atOf = (j: Job): At => ({ botId: j.botId, id: j.power, name: superpowerName(j.power), url: API, account: j.account })

/** The card an upload shows in the conversation, as it is now. */
const itemOf = (j: Job): Upload => ({
  type: 'upload',
  id: j.id,
  power: j.power,
  powerName: superpowerName(j.power),
  video: j.video,
  state: j.state,
  sent: j.sent,
  size: j.size,
  ...(j.videoId ? { videoId: j.videoId, url: urlOf(j) } : {}),
  ...(j.note ? { note: j.note } : {}),
  ...(j.until ? { until: j.until } : {}),
  ...(j.steps.length ? { steps: j.steps } : {}),
})
const urlOf = (j: Job) => (j.video.short ? `https://youtube.com/shorts/${j.videoId}` : `https://youtu.be/${j.videoId}`)

/** Keeps where an upload is, and shows it on its card. */
function show(j: Job) {
  save()
  try {
    db.changeItem(j.item, itemOf(j))
  } catch {
    // Its conversation is gone: it goes on, unseen.
  }
}

const lastTold = new Map<string, number>()
/** How many bytes went, told to the apps a few times a second at most. */
function progress(j: Job, sent: number) {
  j.sent = sent
  const now = Date.now()
  if (now - (lastTold.get(j.id) ?? 0) < 300 && sent < j.size) return
  lastTold.set(j.id, now)
  emit({ type: 'upload.progress', threadId: j.thread, item: j.item, sent, size: j.size })
}

/** What an upload is, to start one. */
export type Start = Pick<Job, 'botId' | 'power' | 'account' | 'channel' | 'own' | 'file' | 'size' | 'mtime' | 'type' | 'meta' | 'notify' | 'thumbnail' | 'captions' | 'playlist' | 'video' | 'what'>

/** Starts an upload: its card goes into the bot's conversation, and it goes on by itself. */
export function start(given: Start): Job {
  const thread = agent.conversation(given.botId)
  const j: Job = { ...given, id: `up_${crypto.randomBytes(6).toString('base64url')}`, thread: thread.id, item: 0, state: 'uploading', sent: 0, steps: [], at: Date.now() }
  j.item = db.addItem(thread.id, itemOf(j)).id
  all().push(j)
  save()
  void go(j)
  return j
}

/** How many uploads a bot started on its own in the last day, for its owner's "at most so many a day": not those asked about, stopped, or failed before anything went up. */
export const ownToday = (botId: string, power: string) => all().filter((j) => j.botId === botId && j.power === power && j.own && Date.now() - j.at < 86_400_000 && j.state !== 'stopped' && !(j.state === 'failed' && !j.videoId)).length

/** A bot's uploads, newest first, for it to list. */
export const uploadsOf = (botId: string, power: string) => all().filter((j) => j.botId === botId && j.power === power).sort((a, b) => b.at - a.at)

/** The owner stops an upload that has not reached YouTube yet. */
export function stop(botId: string, id: string): void {
  const j = all().find((x) => x.id === id && x.botId === botId)
  if (!j) throw new Error('There is no such upload.')
  if (j.state !== 'uploading' && j.state !== 'waiting') throw new Error(j.videoId ? 'It is on YouTube already. Delete it in YouTube Studio if it should not be there.' : 'It is not going up any more.')
  if (j.last) throw new Error('All of it went to YouTube, which may be taking it in right now. Wait a moment: if it is up, delete it in YouTube Studio if it should not be there.')
  running.get(id)?.abort()
  clearTimeout(timers.get(id))
  timers.delete(id)
  const session = j.session
  Object.assign(j, { state: 'stopped', note: '', until: undefined, session: undefined })
  show(j)
  tell(j)
  // What YouTube had of it is let go, so it holds no half video.
  if (session) void send(atOf(j), 'DELETE', session, { given: true, timeout: 15_000 }).then((r) => r.body?.cancel(), () => {})
}

/** Starts again what was under way when the server last stopped. */
export function resume() {
  for (const j of all()) if (!ended(j)) void go(j)
}

/**
 * A bot's id changed (move.ts): its uploads go on under the new one. One under way was working with
 * the old id's sign-in and folder: it is let go, and taken up again from where YouTube has it once
 * it has let go, so that the two never send at once.
 */
export function moved(from: string, to: string) {
  const mine = all().filter((j) => j.botId === from)
  if (!mine.length) return
  for (const j of mine) j.botId = to
  save()
  for (const j of mine) {
    const was = running.get(j.id)
    if (!was) {
      void go(j)
      continue
    }
    // Taken up again the moment the old run lets go, however long that takes.
    handoff.set(j.id, () => void go(j))
    was.abort()
  }
}

/** A bot is deleted, or its superpower switched off: what it has under way stops, quietly. */
export function forget(botId: string, power?: string) {
  for (const j of all()) {
    if (j.botId !== botId || (power && j.power !== power) || ended(j)) continue
    running.get(j.id)?.abort()
    clearTimeout(timers.get(j.id))
    Object.assign(j, { state: 'stopped', note: `${superpowerName(j.power)} was switched off.`, session: undefined, told: true })
    show(j)
  }
}

// ---- going up

class Gone extends Error {}
/** YouTube took the video but would not have it. */
class Rejected extends Error {}
const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((done, fail) => {
    const t = setTimeout(done, ms)
    signal.addEventListener('abort', () => (clearTimeout(t), fail(new Gone('stopped'))), { once: true })
  })
/** Midnight in California, when YouTube's day begins again, a few minutes after. With a test's stand-in for Google, a few seconds from now. */
function nextDay(): number {
  const now = Date.now()
  if (process.env.OPENKUMI_FAKE_GOOGLE) return now + 2_000
  const there = new Date(new Date(now).toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }))
  const midnight = new Date(there)
  midnight.setHours(24, 5, 0, 0)
  return now + (midnight.getTime() - there.getTime())
}

/** An upload that waits for YouTube's next day goes on by itself then. */
function arm(j: Job) {
  clearTimeout(timers.get(j.id))
  timers.set(j.id, setTimeout(() => (timers.delete(j.id), void go(j)), Math.min(Math.max(0, (j.until ?? 0) - Date.now()), 2 ** 31 - 1)))
}

/** Does an upload from where it got to, until it ended or waits. */
async function go(j: Job): Promise<void> {
  if (running.has(j.id) || ended(j)) return
  if (j.state === 'waiting' && (j.until ?? 0) > Date.now()) return arm(j)
  const stopper = new AbortController()
  running.set(j.id, stopper)
  const signal = stopper.signal
  try {
    if (!getBot(j.botId) || !enabledSuperpowers(j.botId).includes(j.power)) throw new Error(`${superpowerName(j.power)} is not active for the bot any more.`)
    if (accounts.accountOf(j.botId, j.power) !== j.account) throw new Error(`${superpowerName(j.power)} was signed in to again with another account.`)
    if (j.channel && powerSettings(j.botId, j.power).channel?.id !== j.channel) throw new Error(`${superpowerName(j.power)} was signed in to again with another channel.`)
    if (j.state === 'waiting' || j.state === 'uploading') {
      if (j.state === 'waiting') Object.assign(j, { state: 'uploading', until: undefined, note: '' }), show(j)
      j.videoId = await sendFile(j, signal)
      Object.assign(j, { state: 'processing', sent: j.size, session: undefined, processingSince: Date.now(), last: false })
      show(j)
    }
    // Each of these is done once: after a restart, only what was not done yet.
    await alongside(j, signal)
    await processed(j, signal)
    Object.assign(j, { state: j.video.publishAt && j.video.publishAt > Date.now() ? 'scheduled' : 'done' })
    show(j)
    tell(j)
  } catch (e: any) {
    if (e instanceof Gone || signal.aborted) return
    if (isLimit(e) && !j.videoId) {
      // YouTube takes no more uploads today: it goes up by itself when it does again.
      Object.assign(j, { state: 'waiting', until: nextDay(), note: e.message, session: undefined, sent: 0, last: false })
      show(j)
      return arm(j)
    }
    // Up, but YouTube could not be asked how it went: it is there all the same.
    Object.assign(j, { state: j.videoId && !(e instanceof Rejected) ? 'done' : 'failed', note: (e instanceof account.Refused ? `${superpowerName(j.power)} is not signed in any more. Sign the bot in again under Superpowers.` : String(e?.message ?? e)).split('\n')[0].slice(0, 300), session: undefined, last: false })
    show(j)
    tell(j)
  } finally {
    if (running.get(j.id) === stopper) {
      running.delete(j.id)
      const next = handoff.get(j.id)
      handoff.delete(j.id)
      next?.()
    }
  }
}

/** The file, still as it was when the upload started. */
function fileOf(j: Job): string {
  const { abs } = ws.resolve(j.botId, j.file)
  let stat: fs.Stats
  try {
    stat = fs.statSync(abs)
  } catch {
    throw new Error(`${j.file} is not there any more.`)
  }
  if (stat.size !== j.size || Math.round(stat.mtimeMs) !== j.mtime) throw new Error(`${j.file} changed while it went up. Start the upload again.`)
  return abs
}

/** Tries something that reaches YouTube again while the connection fails (a computer asleep, Wi-Fi gone), for a while: until `until`. */
async function retrying<T>(signal: AbortSignal, work: () => Promise<T>, until = Date.now() + TRY_FOR): Promise<T> {
  for (let n = 0; ; n++) {
    try {
      return await work()
    } catch (e: any) {
      if (signal.aborted) throw new Gone('stopped')
      // A connection that went, an answer that did not come, YouTube's own trouble, or its asking to slow down for a moment.
      const passing = e instanceof TypeError || e?.name === 'TimeoutError' || (e instanceof YouTubeError && (e.status >= 500 || e.status === 429 || e.reason === 'rateLimitExceeded'))
      if (!passing || Date.now() > until) throw e
      await wait(Math.min(60_000, 1000 * 2 ** Math.min(n, 6)), signal)
    }
  }
}

/** Sends the file in pieces, from where YouTube says it has it up to; gives YouTube's id for the video. */
async function sendFile(j: Job, signal: AbortSignal): Promise<string> {
  const at = atOf(j)
  const abs = fileOf(j)
  for (;;) {
    if (!j.session) {
      // The channel the sign-in reaches is the one the upload is for, and the upload is opened with the very key that was
      // asked: a sign-in again in between, to another channel, cannot send the video there. An upload once opened goes to
      // the channel it was opened for.
      const opened = await retrying(signal, async () => {
        for (let fresh = false; ; fresh = true) {
          const key = await account.session(at.botId, at.id, fresh)
          if (key.account !== j.account) throw new Error(`${superpowerName(j.power)} was signed in to again with another account.`)
          try {
            if (j.channel) {
              const found = await answerOf<{ items?: { id?: string }[] }>(at, await send(at, 'GET', `${API}channels?${query({ part: 'id', mine: true })}`, { key, signal }))
              if (found?.items?.[0]?.id !== j.channel) throw new Error(`${superpowerName(j.power)} was signed in to again with another channel.`)
            }
            // Every part the body has is named, or YouTube leaves it out (paid product placement, when declared).
            const answer = await send(at, 'POST', `${UPLOAD}videos?${query({ uploadType: 'resumable', part: Object.keys(j.meta).join(','), notifySubscribers: j.notify })}`, {
              body: JSON.stringify(j.meta),
              headers: { 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-length': String(j.size), 'x-upload-content-type': j.type },
              signal,
              key,
            })
            if (!answer.ok) throw errorOf(at, answer.status, await answer.text())
            return answer
          } catch (e) {
            // This hour's key ran out on the way: both are done again with a fresh one.
            if (!(e instanceof StaleKey)) throw e
            if (fresh) throw new account.Refused(`Google no longer takes ${at.name}’s sign-in.`)
          }
        }
      })
      await opened.body?.cancel().catch(() => {})
      const location = opened.headers.get('location')
      if (!location) throw new Error('YouTube gave no address to upload to. Try again.')
      j.session = location
      j.sent = 0
      save()
    }
    // Where YouTube has it up to: after a drop, it may have more or less than was sent.
    let offset = await retrying(signal, () => hasUpTo(j, signal))
    if (typeof offset === 'string') return offset
    // After a restart: the last piece that went before it did not complete the upload.
    if (j.last) (j.last = false), save()
    if (offset === null) {
      // The upload address lapsed (they last a week): from the start, with a new one.
      j.session = undefined
      continue
    }
    progress(j, offset)
    // A piece that does not get there is sent again after a while, longer each time, for as long as connections are tried
    // again, counted from the first failure since YouTube last took a piece.
    let failures = 0
    let failingSince = 0
    let confirmed = offset
    const after = async (e: unknown): Promise<number | string | null> => {
      if (signal.aborted) throw new Gone('stopped')
      failingSince ||= Date.now()
      if (Date.now() - failingSince > TRY_FOR) throw e
      await wait(Math.min(60_000, 1000 * 2 ** Math.min(failures++, 6)), signal)
      // How much YouTube has is asked again, within the same while: it may have more than its last answer said.
      const now = await retrying(signal, () => hasUpTo(j, signal), failingSince + TRY_FOR)
      // Not all of it after all: the last piece is not on its way any more.
      if (typeof now !== 'string' && j.last) (j.last = false), save()
      // It got further: it is going, and the while starts again from the next failure.
      if (typeof now === 'number' && now > confirmed) (confirmed = now), (failures = 0), (failingSince = 0)
      return now
    }
    const fd = fs.openSync(abs, 'r')
    try {
      while (offset < j.size) {
        if (signal.aborted) throw new Gone('stopped')
        fileOf(j)
        const end = Math.min(offset + PIECE, j.size)
        const piece = Buffer.alloc(end - offset)
        fs.readSync(fd, piece, 0, piece.length, offset)
        // Kept before the last piece goes, so that a stop meanwhile, or after a restart, knows YouTube may have all of it.
        if (end === j.size && !j.last) (j.last = true), save()
        {
          let answer: Response
          try {
            answer = await send(at, 'PUT', j.session!, { body: piece, headers: { 'content-type': j.type, 'content-range': `bytes ${offset}-${end - 1}/${j.size}` }, signal, timeout: 10 * 60_000, given: true })
          } catch (e) {
            const now = await after(e)
            if (typeof now === 'string') return now
            if (now === null) break
            offset = now
            continue
          }
          if (answer.status === 308) {
            await answer.body?.cancel().catch(() => {})
            offset = rangeEnd(answer)
            if (offset > confirmed) (confirmed = offset), (failures = 0), (failingSince = 0)
            if (j.last && offset < j.size) (j.last = false), save()
            progress(j, offset)
            continue
          }
          if (answer.ok) {
            try {
              return idOf(await answerOf<{ id?: string }>(at, answer))
            } catch (e) {
              // Its answer was cut off on the way: YouTube has the video all the same, and says so when asked.
              const now = await after(e)
              if (typeof now === 'string') return now
              if (now === null) break
              offset = now
              continue
            }
          }
          if (answer.status === 404 || answer.status === 410) break
          const failed = errorOf(at, answer.status, await answer.text())
          // YouTube's own trouble, or its asking to slow down for a moment (a 429, or a 403 that says so): sent again after a while.
          if (answer.status >= 500 || answer.status === 429 || failed.reason === 'rateLimitExceeded') {
            const now = await after(failed)
            if (typeof now === 'string') return now
            if (now === null) break
            offset = now
            continue
          }
          // YouTube has more, or less, than this piece starts from (a piece sent before landed late): from where it has it.
          if (answer.status === 400) {
            const now = await retrying(signal, () => hasUpTo(j, signal))
            if (typeof now === 'string') return now
            // Its address lapsed: from the start, with a new one.
            if (now === null) break
            if (now !== offset) {
              if (j.last && now < j.size) (j.last = false), save()
              offset = now
              continue
            }
          }
          throw failed
        }
      }
      if (offset >= j.size) {
        const now = await retrying(signal, () => hasUpTo(j, signal))
        if (typeof now === 'string') return now
      }
    } finally {
      fs.closeSync(fd)
    }
    // Its address lapsed: it starts over with a new one, and its last piece is not on its way any more.
    j.session = undefined
    if (j.last) (j.last = false), save()
  }
}

const idOf = (video: { id?: string }) => {
  if (!video?.id) throw new Error('YouTube took the video without saying its id. Look for it in YouTube Studio.')
  return String(video.id)
}
/** The byte after the last YouTube has, from its Range header ("bytes=0-1048575"). */
const rangeEnd = (answer: Response) => {
  const range = /bytes=0-(\d+)/.exec(answer.headers.get('range') ?? '')
  return range ? Number(range[1]) + 1 : 0
}

/** How far YouTube has the file: a number of bytes, the video's id when it has all of it, or null when the upload address lapsed. */
async function hasUpTo(j: Job, signal: AbortSignal): Promise<number | string | null> {
  const at = atOf(j)
  const answer = await send(at, 'PUT', j.session!, { headers: { 'content-range': `bytes */${j.size}` }, signal, given: true })
  if (answer.status === 308) {
    await answer.body?.cancel().catch(() => {})
    return rangeEnd(answer)
  }
  if (answer.ok) return idOf(await answerOf<{ id?: string }>(at, answer))
  const raw = await answer.text()
  if (answer.status === 404 || answer.status === 410) return null
  throw errorOf(at, answer.status, raw)
}

/** Sends something to YouTube, again while the connection fails or YouTube has trouble of its own, and gives its answer. */
const sure = <T = unknown>(at: At, signal: AbortSignal, method: string, url: string, sent: Omit<Sent, 'signal'>) => retrying(signal, async () => answerOf<T>(at, await send(at, method, url, { ...sent, signal })))

/** A step that goes with the video, done or not: one that fails leaves the video up, and says why. */
async function step(j: Job, name: string, work: () => Promise<void>) {
  if (j.steps.some((s) => s.name === name && s.ok)) return
  try {
    await work()
    j.steps = [...j.steps.filter((s) => s.name !== name), { name, ok: true }]
  } catch (e: any) {
    if (e instanceof Gone) throw e
    const forbidden = e instanceof YouTubeError && e.status === 403 && name === 'Thumbnail'
    const note = forbidden ? 'YouTube lets this channel use its own thumbnails once it is verified: at youtube.com/verify.' : String(e?.message ?? e).split('\n')[0].slice(0, 200)
    j.steps = [...j.steps.filter((s) => s.name !== name), { name, ok: false, note }]
  }
  show(j)
}

/** The captions, the playlist and, for a video that is not a Short, the picture: done as soon as YouTube has the video. */
async function alongside(j: Job, signal: AbortSignal) {
  const at = atOf(j)
  if (j.captions) {
    const c = j.captions
    await step(j, 'Captions', async () => {
      const { abs } = ws.resolve(j.botId, c.file)
      const boundary = `openkumi-${crypto.randomBytes(8).toString('hex')}`
      const body = Buffer.concat([
        Buffer.from(`--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ snippet: { videoId: j.videoId, language: c.language, name: c.name } })}\r\n--${boundary}\r\ncontent-type: application/octet-stream\r\n\r\n`),
        fs.readFileSync(abs),
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ])
      await sure(at, signal, 'POST', `${UPLOAD}captions?${query({ part: 'snippet', uploadType: 'multipart' })}`, { body, headers: { 'content-type': `multipart/related; boundary=${boundary}` }, timeout: 120_000 })
    })
  }
  if (j.playlist) {
    const p = j.playlist
    await step(j, 'Playlist', async () => void (await retrying(signal, () => ask(at, 'POST', `${API}playlistItems?part=snippet`, { snippet: { playlistId: p.id, resourceId: { kind: 'youtube#video', videoId: j.videoId } } }, signal))))
  }
  // A Short's picture is taken only once YouTube has processed it.
  if (j.thumbnail && !j.video.short) await thumbnail(j, signal)
}

async function thumbnail(j: Job, signal: AbortSignal) {
  const at = atOf(j)
  const file = j.thumbnail!
  await step(j, 'Thumbnail', async () => {
    const { abs } = ws.resolve(j.botId, file)
    const picture = fs.readFileSync(abs)
    const type = /\.png$/i.test(file) ? 'image/png' : 'image/jpeg'
    await sure(at, signal, 'POST', `${UPLOAD}thumbnails/set?${query({ videoId: j.videoId, uploadType: 'media' })}`, { body: picture, headers: { 'content-type': type }, timeout: 120_000 })
  })
}

/** Waits for YouTube to have processed the video, then sets a Short's picture. */
async function processed(j: Job, signal: AbortSignal) {
  const at = atOf(j)
  const until = (j.processingSince ?? Date.now()) + LOOK_FOR
  for (let n = 0; ; n++) {
    const found = await retrying(signal, () => ask<{ items?: any[] }>(at, 'GET', `${API}videos?${query({ part: 'status,processingDetails', id: j.videoId })}`, undefined, signal))
    const v = found?.items?.[0]
    const status = v?.status ?? {}
    // Not there: deleted, or the sign-in reaches another channel now, which does not see it.
    if (!v && j.channel && (await retrying(signal, () => channelOf(at, signal))).channel.id !== j.channel) throw new Error(`${superpowerName(j.power)} was signed in to again with another channel, so OpenKumi no longer sees how YouTube processes it.`)
    if (!v || status.uploadStatus === 'deleted') throw new Rejected('YouTube has no such video any more: it was deleted.')
    if (status.uploadStatus === 'rejected') throw new Rejected(`YouTube rejected the video (${String(status.rejectionReason ?? 'no reason given')}).`)
    if (status.uploadStatus === 'failed' || v.processingDetails?.processingStatus === 'failed') throw new Rejected(`YouTube could not process the video (${String(status.failureReason ?? v.processingDetails?.processingFailureReason ?? 'no reason given')}).`)
    if (status.uploadStatus === 'processed' || v.processingDetails?.processingStatus === 'succeeded') break
    if (Date.now() > until) {
      j.note = 'YouTube is still processing it. It shows on the channel once it is done.'
      return
    }
    // Often at first, then less: each look costs some of the day's quota that everyone using OpenKumi shares.
    await wait(Math.min(LOOK * 2 ** n, LOOK * 20), signal)
  }
  if (j.thumbnail && j.video.short) await thumbnail(j, signal)
  // Without a picture of its own, its card shows the one YouTube made.
  if (!j.video.thumbnail?.path && !j.video.thumbnail?.url) j.video = { ...j.video, thumbnail: { url: `https://i.ytimg.com/vi/${j.videoId}/hqdefault.jpg` } }
}

// ---- telling the bot

const PRIVACY_SAID = { public: 'public', unlisted: 'unlisted: only people with the link can watch it', private: 'private: only the user can watch it' }

/** The bot is told how an upload ended, in a message of its own; the apps show the upload's card instead of it. */
function tell(j: Job) {
  if (j.told) return
  j.told = true
  save()
  const title = j.video.title
  const done = j.state === 'done' || j.state === 'scheduled'
  const steps = j.steps.map((s) => (s.ok ? `${s.name.toLowerCase()}: done` : `${s.name.toLowerCase()}: not done (${s.note})`)).join('; ')
  const text =
    j.state === 'stopped'
      ? `[The user stopped the upload of “${title}” to YouTube. Nothing of it is on YouTube. Do not upload it again unless they ask.]`
      : j.state === 'failed'
        ? `[The upload of “${title}” to YouTube failed: ${j.note}]`
        : j.state === 'scheduled'
          ? `[“${title}” is on YouTube, private until ${new Date(j.video.publishAt!).toISOString()}, when YouTube makes it public: ${urlOf(j)} (video id ${j.videoId}).${steps ? ` Beside the video: ${steps}.` : ''}${j.note ? ` ${j.note}` : ''}]`
          : `[“${title}” is on YouTube, ${PRIVACY_SAID[j.video.privacy]}: ${urlOf(j)} (video id ${j.videoId}).${steps ? ` Beside the video: ${steps}.` : ''}${j.note ? ` ${j.note}` : ''}]`
  const card: ApprovalCard = { kind: 'call', question: `Upload “${title}” to YouTube?`, why: '', lines: [{ label: 'Video', value: j.file }, ...(j.videoId ? [{ label: 'On YouTube', value: urlOf(j) }] : [])], video: j.video }
  const said: AnswerSaid = { answer: done ? 'allowed' : j.state === 'stopped' ? 'declined' : 'failed', what: j.what, powerName: superpowerName(j.power), power: j.power, outcome: done ? `Up at ${urlOf(j)}` : (j.note ?? ''), card, upload: j.id }
  try {
    agent.postMessage(agent.conversation(j.botId).id, { source: 'user', text, approval: said }, { always: true })
  } catch {
    // The bot is gone, or its conversation can only be read: the card says it all.
  }
}
