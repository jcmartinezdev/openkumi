// How both apps show work a bot has OpenKumi follow in an app, such as a T3 Code thread (a 'follow'
// item, changed in place as it goes, and the messages that wake the bot about it): the words for
// where it stands, and its tone. The cards themselves are drawn by each app.
import type { Follow, FollowNote, FollowState } from '@openkumi/shared'

/** Whether it is still followed: only then can following it be stopped. */
export const stillFollowed = (state: FollowState) => state === 'following' || state === 'needs_you'

/** Where it stands, in a word or two, and its tone (the same tones as an upload's card). */
export function followMark(follow: Pick<Follow, 'state' | 'powerName'>): { word: string; tone: 'running' | 'later' | 'allowed' | 'declined' | 'failed' } {
  switch (follow.state) {
    case 'following':
      return { word: 'Following', tone: 'later' }
    case 'needs_you':
      return { word: 'Needs you', tone: 'running' }
    case 'done':
      return { word: 'Done', tone: 'allowed' }
    case 'failed':
      return { word: 'Failed', tone: 'failed' }
    case 'interrupted':
      return { word: `Stopped in ${follow.powerName}`, tone: 'declined' }
    case 'unfollowed':
      return { word: 'Not followed', tone: 'declined' }
    default:
      return { word: 'Lost track', tone: 'failed' }
  }
}

const TIME = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })

/** How long something took: "under a minute", "12 min", "1 h 5 min", "3 days". */
export function lasted(ms: number): string {
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 1) return 'under a minute'
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 48) return `${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`
  return `${Math.floor(hours / 24)} days`
}

/** The line under its title: what it is, and since when it is followed, or when it ended and after how long. */
export function followLine(follow: Follow): string {
  const noun = follow.noun.charAt(0).toUpperCase() + follow.noun.slice(1)
  if (stillFollowed(follow.state)) return `${noun} in ${follow.powerName} · followed since ${TIME.format(follow.since)}`
  const end = follow.ended ?? follow.since
  return `${noun} in ${follow.powerName} · ended ${TIME.format(end)}, after ${lasted(end - follow.since)}`
}

/** What its card says beneath, when there is something to say: what stands in the way, why following it ended, or what waits for the owner. */
export function followAbout(follow: Follow): string {
  if (follow.state === 'needs_you') return `It waits for an approval or an answer from you in ${follow.powerName}.`
  if (follow.state === 'following') return follow.note ? `${follow.note} Following goes on once it can.` : ''
  return follow.note ?? ''
}

/** A message that woke the bot about it, in a line: "T3 Code thread “Fix the date test” is done". */
export function followNoteWords(note: FollowNote): string {
  const what = `${note.powerName} ${note.noun} “${note.title}”`
  switch (note.state) {
    case 'needs_you':
      return `${what} waits for you`
    case 'done':
      return `${what} is done`
    case 'failed':
      return `${what} failed`
    case 'interrupted':
      return `${what} was stopped in ${note.powerName}`
    case 'lost':
      return `Stopped following ${what}${note.note ? `: ${note.note}` : ''}`
    default:
      return `${what}: ${note.state}`
  }
}

/** Where the owner stops following it. */
export const stopFollowingPath = (botId: string, id: string) => `/api/bots/${encodeURIComponent(botId)}/follows/${encodeURIComponent(id)}/stop`
