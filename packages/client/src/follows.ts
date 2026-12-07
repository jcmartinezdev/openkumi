// How both apps show work a bot has OpenKumi follow in an app, such as a T3 Code thread (a 'follow'
// item, changed in place as it goes, and the messages that wake the bot about it): the words for
// where it stands, and its tone. The cards themselves are drawn by each app.
import type { Follow, FollowNote, FollowState } from '@openkumi/shared'
import { locale, t } from '@openkumi/shared/i18n'

/** Whether it is still followed: only then can following it be stopped. */
export const stillFollowed = (state: FollowState) => state === 'following' || state === 'needs_you'

/** Where it stands, in a word or two, and its tone (the same tones as an upload's card). */
export function followMark(follow: Pick<Follow, 'state' | 'powerName'>): { word: string; tone: 'running' | 'later' | 'allowed' | 'declined' | 'failed' } {
  switch (follow.state) {
    case 'following':
      return { word: t('Following'), tone: 'later' }
    case 'needs_you':
      return { word: t('Needs you'), tone: 'running' }
    case 'done':
      return { word: t('Done'), tone: 'allowed' }
    case 'failed':
      return { word: t('Failed'), tone: 'failed' }
    case 'interrupted':
      return { word: t('Stopped in {app}', { app: follow.powerName }), tone: 'declined' }
    case 'unfollowed':
      return { word: t('Not followed'), tone: 'declined' }
    default:
      return { word: t('Lost track'), tone: 'failed' }
  }
}

const TIME = new Intl.DateTimeFormat(locale('en-GB'), { hour: '2-digit', minute: '2-digit' })

/** How long something took: "under a minute", "12 min", "1 h 5 min", "3 days". */
export function lasted(ms: number): string {
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 1) return t('under a minute')
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 48) return `${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`
  return t('{count} days', { count: Math.floor(hours / 24) })
}

/** The line under its title: what it is, and since when it is followed, or when it ended and after how long. */
export function followLine(follow: Follow): string {
  const noun = follow.noun.charAt(0).toUpperCase() + follow.noun.slice(1)
  if (stillFollowed(follow.state)) return t('{noun} in {app} · followed since {time}', { noun, app: follow.powerName, time: TIME.format(follow.since) })
  const end = follow.ended ?? follow.since
  return t('{noun} in {app} · ended {time}, after {lasted}', { noun, app: follow.powerName, time: TIME.format(end), lasted: lasted(end - follow.since) })
}

/** What its card says beneath, when there is something to say: what stands in the way, why following it ended, or what waits for the owner. */
export function followAbout(follow: Follow): string {
  if (follow.state === 'needs_you') return t('It waits for an approval or an answer from you in {app}.', { app: follow.powerName })
  if (follow.state === 'following') return follow.note ? t('{note} Following goes on once it can.', { note: follow.note }) : ''
  return follow.note ?? ''
}

/** A message that woke the bot about it, in a line: "T3 Code thread “Fix the date test” is done". */
export function followNoteWords(note: FollowNote): string {
  const what = `${note.powerName} ${note.noun} “${note.title}”`
  switch (note.state) {
    case 'needs_you':
      return t('{what} waits for you', { what })
    case 'done':
      return t('{what} is done', { what })
    case 'failed':
      return t('{what} failed', { what })
    case 'interrupted':
      return t('{what} was stopped in {app}', { what, app: note.powerName })
    case 'lost':
      return note.note ? t('Stopped following {what}: {note}', { what, note: note.note }) : t('Stopped following {what}', { what })
    default:
      return `${what}: ${note.state}`
  }
}

/** Where the owner stops following it. */
export const stopFollowingPath = (botId: string, id: string) => `/api/bots/${encodeURIComponent(botId)}/follows/${encodeURIComponent(id)}/stop`
