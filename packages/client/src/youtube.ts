// How both apps show a video a bot puts on YouTube: on the card that asks the owner (a VideoCard),
// and as it goes up (an 'upload' item): its chapters, its length, the facts beside it, and the
// words for how far it got. The cards themselves are drawn by each app.
import type { AnswerSaid, Upload, VideoCard, VideoPrivacy } from '@openkumi/shared'
import { locale, t } from '@openkumi/shared/i18n'

/** A size for people to read, as files are shown everywhere: "820 B", "14 KB", "3.1 MB". Here rather than borrowed, so nothing else comes with it. */
const sizeOf = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)

/** A length as YouTube shows one: "0:24", "5:18", "1:02:03". */
export function videoLength(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return ''
  const s = Math.round(seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const rest = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${rest}` : `${m}:${rest}`
}

export interface Chapter {
  /** Where it starts, in seconds, and as written ("1:05"). */
  at: number
  time: string
  title: string
}

/**
 * The chapters a description gives, as YouTube reads them: lines that start with a time, the first at
 * 0:00, at least three, each later than the one before. Otherwise none.
 */
export function chaptersOf(description: string): Chapter[] {
  const found: Chapter[] = []
  for (const line of description.split('\n')) {
    const m = /^\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s*[-–—:]?\s*(.+?)\s*$/.exec(line)
    if (!m) continue
    const at = Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3])
    found.push({ at, time: `${m[1] ? `${m[1]}:` : ''}${m[2]}:${m[3]}`, title: m[4] })
  }
  if (found.length < 3 || found[0].at !== 0 || found.some((c, i) => i > 0 && c.at <= found[i - 1].at)) return []
  return found
}

/**
 * What the owner changed of a video on its card before saying yes: its title, description, who can
 * see it and when it goes public (null: as soon as it is up). As the server takes it (an approval's `edit`).
 */
export interface VideoChanges {
  title: string
  description: string
  privacy: VideoPrivacy
  publishAt: number | null
}
/** A video's card as changes start from: as it is. */
export const changesOf = (video: VideoCard): VideoChanges => ({ title: video.title, description: video.description, privacy: video.privacy, publishAt: video.publishAt ?? null })
/** Whether changes differ from the video as its card showed it: only then are they sent, as the server reckons it too. */
export const changedFrom = (video: VideoCard, edit: VideoChanges) => edit.title !== video.title || edit.description !== video.description || edit.privacy !== video.privacy || edit.publishAt !== (video.publishAt ?? null)

export const PRIVACY_WORD: Record<VideoPrivacy, string> = { public: t('Public'), unlisted: t('Unlisted'), private: t('Private') }
/** What each choice means, in a line. */
export const PRIVACY_ABOUT: Record<VideoPrivacy, string> = { public: t('Everyone can find and watch it.'), unlisted: t('Only people with the link.'), private: t('Only you.') }

const DAY = new Intl.DateTimeFormat(locale('en-GB'), { weekday: 'short', day: 'numeric', month: 'short' })
const TIME = new Intl.DateTimeFormat(locale('en-GB'), { hour: '2-digit', minute: '2-digit' })
/** When a scheduled video goes public: "Tue 9 Dec, 17:00", with the year when it is not this one. */
export function whenWords(at: number, now = Date.now()): string {
  const d = new Date(at)
  const year = d.getFullYear() !== new Date(now).getFullYear() ? ` ${d.getFullYear()}` : ''
  return `${DAY.format(d)}${year}, ${TIME.format(d)}`
}

/** What the file is, in a line: "fare.mp4 · vertical · 4.2 MB", "tour.mp4 · 1080p · 106 MB". */
export function fileWords(video: VideoCard): string {
  const name = video.path?.split('/').pop() ?? ''
  const shape = video.width && video.height ? (video.height > video.width ? t('vertical') : video.height === video.width ? t('square') : `${Math.min(video.width, video.height)}p`) : ''
  return [name, shape, video.size !== undefined ? sizeOf(video.size) : ''].filter(Boolean).join(' · ')
}

/** The facts beside a video on its card, a label and a value each, in the order they are shown. */
export function videoFacts(video: VideoCard): { label: string; value: string; thumbnail?: true }[] {
  const tags = video.tags.length > 3 ? `${video.tags.slice(0, 2).join(', ')} +${video.tags.length - 2}` : video.tags.join(', ')
  return [
    ...(video.thumbnail?.path ? [{ label: t('Thumbnail'), value: video.thumbnail.path.split('/').pop()!, thumbnail: true as const }] : []),
    ...(video.playlist ? [{ label: t('Playlist'), value: video.playlist }] : []),
    ...(video.captions ? [{ label: t('Captions'), value: video.captions }] : []),
    { label: t('Made for kids'), value: video.forKids ? t('Yes') : t('No') },
    ...(tags ? [{ label: t('Tags'), value: tags }] : []),
    { label: t('AI-altered'), value: video.altered ? t('Yes') : t('No') },
    ...(video.path ? [{ label: t('File'), value: fileWords(video) }] : []),
    { label: t('Paid promotion'), value: video.paid ? t('Yes') : t('No') },
  ]
}


/** An answer the conversation shows as the upload it started or ended (that card says it all). */
export const shownAsUpload = (said: AnswerSaid) => !!said.upload

/** How far an upload got, as its card's mark says it, and the mark's tone. */
export function uploadMark(upload: Pick<Upload, 'state'>): { word: string; tone: 'running' | 'later' | 'allowed' | 'declined' | 'failed' } {
  switch (upload.state) {
    case 'uploading':
      return { word: t('Uploading'), tone: 'running' }
    case 'processing':
      return { word: t('YouTube is processing it'), tone: 'later' }
    case 'done':
      return { word: t('Uploaded'), tone: 'allowed' }
    case 'scheduled':
      return { word: t('Scheduled'), tone: 'later' }
    case 'waiting':
      return { word: t('Waiting'), tone: 'running' }
    case 'stopped':
      return { word: t('Stopped'), tone: 'declined' }
    default:
      return { word: t('Failed'), tone: 'failed' }
  }
}

/** How much went, of how much: "66 of 106 MB". */
export function sentWords(sent: number, size: number): string {
  const mb = (n: number) => n / 1024 / 1024
  if (size < 1024 * 1024) return t('{sent} of {size}', { sent: sizeOf(sent), size: sizeOf(size) })
  const whole = mb(size) >= 10
  return t('{sent} of {size} MB', { sent: whole ? Math.round(mb(sent)) : mb(sent).toFixed(1), size: whole ? Math.round(mb(size)) : mb(size).toFixed(1) })
}

/**
 * About how long is left, from how fast it went since it was first seen going (`from`, at `since`):
 * "About 40 seconds left", "About 3 minutes left". Nothing until there is enough to tell.
 */
export function timeLeft(from: { at: number; sent: number }, now: { at: number; sent: number }, size: number): string {
  const seconds = (now.at - from.at) / 1000
  const went = now.sent - from.sent
  if (seconds < 2 || went <= 0) return ''
  const left = (size - now.sent) / (went / seconds)
  if (left < 10) return t('Almost done')
  if (left < 60) return t('About {count} seconds left', { count: Math.round(left / 10) * 10 })
  if (left < 3600) return t('{count, plural, one {About {count} minute left} other {About {count} minutes left}}', { count: Math.round(left / 60) })
  return t('{count, plural, one {About {count} hour left} other {About {count} hours left}}', { count: Math.round(left / 3600) })
}

/** What is said under a video once it is up: who can see it, and when a scheduled one goes public. */
export function upWords(upload: Pick<Upload, 'state' | 'video' | 'note'>): string {
  const v = upload.video
  if (upload.state === 'scheduled' && v.publishAt) return t('Private until {when}, then public', { when: whenWords(v.publishAt) })
  return t('{privacy} on {channel}', { privacy: PRIVACY_WORD[v.privacy], channel: v.channel })
}
