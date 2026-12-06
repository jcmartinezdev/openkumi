// Speaking to YouTube's web API with a bot's sign-in (account.ts): the YouTube Data API, where
// videos, playlists and comments are, its upload addresses, and YouTube Analytics. Google has no
// server for agents for YouTube, as it has for Gmail and Calendar, and asks its owner nothing
// there: what a bot may do is the owner's settings alone (approvals.ts).
import type { YouTubeChannel } from '@openkumi/shared'
import * as account from './account.ts'
import type { At } from './call.ts'

export const API = 'https://youtube.googleapis.com/youtube/v3/'
export const UPLOAD = 'https://youtube.googleapis.com/upload/youtube/v3/'
export const ANALYTICS = 'https://youtubeanalytics.googleapis.com/v2/'

/** Something YouTube refused, with its reason ("quotaExceeded", "forbidden"), for what follows to tell apart. */
export class YouTubeError extends Error {
  readonly status: number
  readonly reason: string
  constructor(message: string, status: number, reason: string) {
    super(message)
    this.status = status
    this.reason = reason
  }
}

/** YouTube's limits for the day were reached: they start again at midnight in California. (Its asking to slow down for a moment, a 429, is not that: it is tried again soon.) */
export const isLimit = (e: unknown) => e instanceof YouTubeError && (e.reason === 'quotaExceeded' || e.reason === 'uploadLimitExceeded')

/** Where a request goes: a test's stand-in for Google takes everything said to Google, by the server's name. */
const where = (url: string) => {
  const u = new URL(url)
  return account.serverAt(`${u.origin}${u.pathname}`) + u.search
}

/** The places YouTube may send an upload on to (an upload's own address): its own servers, or the test's stand-in. The bot's key goes nowhere else. */
const OURS = new Set(['https://youtube.googleapis.com', 'https://www.googleapis.com', new URL(account.serverAt('https://youtube.googleapis.com/')).origin])

export interface Sent {
  body?: Buffer | string
  headers?: Record<string, string>
  signal?: AbortSignal
  /** How long it may take, in ms: a minute unless said. */
  timeout?: number
  /** The address is one YouTube gave (an upload's own), used as it is. */
  given?: boolean
  /** The key to send it with, where what is sent has to go with the same key as something before it: it is not renewed here (see StaleKey). */
  key?: account.Session
}

/** The key a request was given was turned down (it ran out): what was sent with it is done again with a fresh one. */
export class StaleKey extends Error {}

/**
 * Sends one request to YouTube with the bot's key, and gives its answer as it came. The key is the
 * same account's from first try to last; a key Google turned down is renewed once, and then
 * `account.Refused` says the sign-in is gone.
 */
export async function send(at: At, method: string, url: string, sent: Sent = {}): Promise<Response> {
  const target = sent.given ? url : where(url)
  if (sent.given && !OURS.has(new URL(url).origin)) throw new Error('YouTube gave an address that is not its own. Try again.')
  let fresh = false
  for (;;) {
    const { token, account: signed } = sent.key ?? (await account.session(at.botId, at.id, fresh))
    if (at.account !== undefined && signed !== at.account) throw new Error(`${at.name} was signed in to again while this was under way. Try again.`)
    const timeout = AbortSignal.timeout(sent.timeout ?? 60_000)
    const answer = await fetch(target, {
      method,
      headers: { authorization: `Bearer ${token}`, ...sent.headers },
      body: sent.body === undefined ? undefined : typeof sent.body === 'string' ? sent.body : new Uint8Array(sent.body),
      signal: sent.signal ? AbortSignal.any([sent.signal, timeout]) : timeout,
      redirect: 'manual',
    })
    if (answer.status === 401 && sent.key) {
      await answer.body?.cancel().catch(() => {})
      throw new StaleKey('The key was turned down.')
    }
    if (answer.status === 401 && !fresh) {
      // This hour's key may have been taken back early: once more with a new one.
      await answer.body?.cancel().catch(() => {})
      fresh = true
      continue
    }
    if (answer.status === 401) throw new account.Refused(`Google no longer takes ${at.name}’s sign-in.`)
    return answer
  }
}

/** What YouTube said went wrong, in words, with its reason. */
export function errorOf(at: At, status: number, raw: string): YouTubeError {
  let json: any = {}
  try {
    json = JSON.parse(raw)
  } catch {
    // Said below without YouTube's words.
  }
  const reason = String(json?.error?.errors?.[0]?.reason ?? (status === 429 ? 'rateLimitExceeded' : json?.error?.status ?? ''))
  const said = String(json?.error?.message ?? '').replace(/<[^>]*>/g, '').slice(0, 400)
  if (reason === 'quotaExceeded') return new YouTubeError(`YouTube’s limit for OpenKumi was reached for today${said ? ` (${said})` : ''}. It starts again at midnight in California.`, status, reason)
  if (reason === 'rateLimitExceeded' || status === 429) return new YouTubeError(`YouTube asked OpenKumi to slow down for a moment${said ? ` (${said})` : ''}. Try again in a minute.`, status, reason || 'rateLimitExceeded')
  if (reason === 'uploadLimitExceeded') return new YouTubeError(`The channel uploaded as many videos as YouTube allows it in a day. It can upload again tomorrow.`, status, reason)
  return new YouTubeError(`${at.name}: ${said || `YouTube answered ${status}.`}`, status, reason)
}

/** YouTube's answer, read as JSON; an answer that came cut short is no answer. */
export async function answerOf<T>(at: At, answer: Response): Promise<T> {
  const raw = await answer.text()
  if (!answer.ok) throw errorOf(at, answer.status, raw)
  if (!raw) return {} as T
  try {
    return JSON.parse(raw) as T
  } catch {
    throw new Error(`${at.name} answered with something that is not an answer. Try again.`)
  }
}

/** Asks YouTube for something, with what goes with it as JSON. */
export async function ask<T = any>(at: At, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  return answerOf<T>(at, await send(at, method, url, { body: body === undefined ? undefined : JSON.stringify(body), headers: { accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, signal }))
}

/** A query string, without what is left out. */
export const query = (values: Record<string, string | number | boolean | undefined>) =>
  new URLSearchParams(Object.entries(values).flatMap(([k, v]) => (v === undefined || v === '' ? [] : [[k, String(v)]]))).toString()

// ---- the channel

/** The channel of the account signed in, and where its uploads are listed. */
export async function channelOf(at: At, signal?: AbortSignal): Promise<{ channel: YouTubeChannel; uploads: string }> {
  const found = await ask<{ items?: any[] }>(at, 'GET', `${API}channels?${query({ part: 'snippet,statistics,contentDetails', mine: true })}`, undefined, signal)
  const c = found?.items?.[0]
  if (!c?.id) throw new Error('This Google Account has no YouTube channel. Make one at youtube.com, then sign in again and pick it.')
  const stats = c.statistics ?? {}
  return {
    channel: {
      id: String(c.id),
      title: String(c.snippet?.title ?? ''),
      handle: typeof c.snippet?.customUrl === 'string' ? c.snippet.customUrl : '',
      subscribers: stats.hiddenSubscriberCount ? null : Number(stats.subscriberCount ?? 0),
      videos: Number(stats.videoCount ?? 0),
      picture: String(c.snippet?.thumbnails?.default?.url ?? ''),
    },
    uploads: String(c.contentDetails?.relatedPlaylists?.uploads ?? ''),
  }
}

/** The channel's playlists, by name. */
export async function playlistsOf(at: At, signal?: AbortSignal): Promise<{ id: string; title: string }[]> {
  const all: { id: string; title: string }[] = []
  let page: string | undefined
  // Four pages of fifty: a channel with more is not one a bot sorts videos into by name.
  for (let n = 0; n < 4; n++) {
    const found = await ask<{ items?: any[]; nextPageToken?: string }>(at, 'GET', `${API}playlists?${query({ part: 'snippet', mine: true, maxResults: 50, pageToken: page })}`, undefined, signal)
    for (const p of found?.items ?? []) if (p?.id) all.push({ id: String(p.id), title: String(p.snippet?.title ?? '') })
    page = found?.nextPageToken
    if (!page) break
  }
  return all
}
