// How both apps draw what a bot asked to do (an Approval's card) and how it went: the words for
// its outcome, the day on an event's tile, a mail's people, and when it was answered. Nothing here
// reaches the server; the cards themselves are drawn by each app.
import type { ApprovalAnswer, ApprovalCard, EventCard, VideoCard } from '@openkumi/shared'
import { locale, t, tx } from '@openkumi/shared/i18n'

/** What is done, by the first word of a card's question, and what it reads once done or once refused. */
const VERBS: Record<string, readonly [done: string, not: string]> = {
  Send: [tx('what became of a card', 'Sent'), t('Not sent')],
  Add: [t('Added'), tx('what became of a card', 'Not added')],
  Move: [t('Moved'), t('Not moved')],
  Change: [t('Changed'), t('Not changed')],
  Delete: [t('Deleted'), t('Kept')],
  Answer: [t('Answered'), t('Not answered')],
  Archive: [t('Archived'), t('Not archived')],
  Mark: [t('Marked'), t('Not marked')],
  Label: [t('Labelled'), t('Not labelled')],
  Flag: [t('Flagged'), t('Not flagged')],
  Complete: [t('Completed'), t('Not completed')],
  Invite: [t('Invited'), t('Not invited')],
  Upload: [t('Uploaded'), t('Not uploaded')],
  Schedule: [t('Scheduled'), t('Not scheduled')],
  Reply: [t('Replied'), t('Not replied')],
  Hold: [t('Held'), t('Not held')],
  Remove: [t('Removed'), t('Kept')],
  Publish: [t('Published'), t('Not published')],
  Make: [t('Done'), t('Not done')],
  Put: [t('Done'), t('Not done')],
}

/** How it went, in a word or two, as the card's mark says it: "Sent", "Not sent", "Moved", "Kept", "Kept as draft", "Failed". */
export function outcomeWord(answer: ApprovalAnswer, card?: Pick<ApprovalCard, 'kind' | 'question'>): string {
  if (answer === 'drafted') return t('Kept as draft')
  if (answer === 'failed') return t('Failed')
  const verb = card?.kind === 'mail' ? 'Send' : /^\s*(\p{L}+)/u.exec(card?.question ?? '')?.[1]
  const words = verb ? VERBS[verb] : undefined
  return answer === 'allowed' ? (words?.[0] ?? t('Done')) : (words?.[1] ?? t('Not done'))
}

/** What the owner presses to say yes to what the bot wants to do, by the first word of its question. */
const YES: Record<string, string> = {
  Add: t('Add it'),
  Move: t('Move it'),
  Change: t('Change it'),
  Delete: t('Delete it'),
  Mark: t('Mark it'),
  Flag: t('Flag it'),
  Answer: t('Answer it'),
  Archive: t('Archive it'),
  Make: t('Make it'),
  Schedule: t('Schedule it'),
  Hold: t('Hold it'),
  Remove: t('Remove it'),
  Publish: t('Publish it'),
  Put: t('Put it'),
}

/** What the owner presses to say yes, by what the bot wants to do: "Send", "Move it", "Allow". */
export function yesLabel(card: Pick<ApprovalCard, 'kind' | 'question'> & { video?: VideoCard }): string {
  if (card.kind === 'mail') return t('Send')
  // A video going up says what happens to it: it is uploaded, or uploaded to go public later.
  if (card.video?.path) return card.video.publishAt ? t('Schedule') : t('Upload')
  if (/^Reply\b/.test(card.question)) return t('Reply')
  const verb = /^(Add|Move|Change|Delete|Mark|Flag|Answer|Archive|Make|Schedule|Hold|Remove|Publish|Put)\b/.exec(card.question)?.[1]
  return verb ? YES[verb] : t('Allow')
}

/** An event's day as its tile shows it: "DEC", "5", "Fri". Nothing for a day that cannot be read. */
export function dayTile(day: string | undefined): { month: string; date: string; weekday: string } | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const at = new Date(`${day}T12:00:00Z`)
  if (Number.isNaN(at.getTime())) return null
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale('en-GB'), { ...options, timeZone: 'UTC' }).format(at)
  return { month: part({ month: 'short' }).toUpperCase(), date: String(at.getUTCDate()), weekday: part({ weekday: 'short' }) }
}

/** The colour of an event's calendar on its tile: the one its service gives, or one of its own made from its name. */
export function calendarColour(card: Pick<Extract<ApprovalCard, { kind: 'event' }>, 'calendar' | 'color'>): string {
  return card.color && /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(card.color) ? card.color : `hsl(${hueOf(card.calendar)}, 68%, 48%)`
}

/** What an event, changed, no longer has: its old title, time and place where they differ, and the people and lines it loses. */
export interface EventChanges {
  title?: string
  when?: string
  where?: string
  people: string[]
  details: string[]
}

/**
 * An event as it is drawn: as it will be, with what it changes from; gone, when it is deleted. A
 * change or a delete that was said no to, or failed, left the event as it was: it is drawn so.
 */
export function eventShown(card: Extract<ApprovalCard, { kind: 'event' }>, answer?: ApprovalAnswer): { event: EventCard; was: EventChanges; gone: boolean } | null {
  const undone = answer === 'declined' || answer === 'failed'
  const event = undone ? (card.before ?? card.after) : (card.after ?? card.before)
  if (!event) return null
  const gone = !card.after && !undone
  const before = card.before && card.after && !undone ? card.before : undefined
  const kept = new Set((event.people ?? []).map((p) => person(p).address.toLowerCase()))
  const lines = new Set(event.details ?? [])
  const was: EventChanges = {
    ...(before && before.title !== event.title ? { title: before.title } : {}),
    ...(before && before.when !== event.when ? { when: before.when } : {}),
    ...(before?.where && before.where !== event.where ? { where: before.where } : {}),
    people: (before?.people ?? []).filter((p) => !kept.has(person(p).address.toLowerCase())),
    details: (before?.details ?? []).filter((d) => !lines.has(d)),
  }
  return { event, was, gone }
}

/** One of an event's other lines, by what it says: its notes, a link, its alerts, or anything else. */
export function detailKind(line: string): { kind: 'notes' | 'link' | 'alerts' | 'other'; text: string } {
  const found = /^(Notes|Link|Alerts): ([\s\S]*)$/.exec(line)
  if (!found) return { kind: 'other', text: line }
  return { kind: found[1].toLowerCase() as 'notes' | 'link' | 'alerts', text: found[2] }
}

/** Someone a mail goes to, or comes from: "Lena Brandt <lena@example.com>" as its name and address. */
export function person(given: string): { name: string; address: string } {
  const found = /^\s*"?(.*?)"?\s*<([^>]+)>\s*$/.exec(given)
  if (found && found[1].trim()) return { name: found[1].trim(), address: found[2].trim() }
  const address = (found?.[2] ?? given).trim()
  return { name: '', address }
}

/** Up to two letters for someone's round mark: of their name, or of their address. */
export function initials(given: string): string {
  const { name, address } = person(given)
  const words = (name || address.split('@')[0])
    .replace(/[^\p{L}\p{N}\s._-]/gu, '')
    .split(/[\s._-]+/)
    .filter(Boolean)
  const letters = (name ? words.slice(0, 2) : words.slice(0, 1)).map((w) => [...w][0]?.toUpperCase() ?? '').join('')
  return letters || '@'
}

/** A hue for someone's round mark, the same for them on every card and device. */
export function hueOf(given: string): number {
  const key = (person(given).address || given).toLowerCase()
  let hue = 17
  for (const char of key) hue = (hue * 31 + char.charCodeAt(0)) % 360
  return hue
}

const pad = (n: number) => String(n).padStart(2, '0')

/** When it was answered, in a few words: "10:06" today, "Tue 10:06" this week, "3 Dec" before that. */
export function shortWhen(at: number, now = Date.now()): string {
  const then = new Date(at)
  const today = new Date(now)
  const clock = `${pad(then.getHours())}:${pad(then.getMinutes())}`
  if (then.toDateString() === today.toDateString()) return clock
  const days = (new Date(today.toDateString()).getTime() - new Date(then.toDateString()).getTime()) / 86_400_000
  if (days > 0 && days < 7) return `${then.toLocaleDateString(locale('en-GB'), { weekday: 'short' })} ${clock}`
  return then.toLocaleDateString(locale('en-GB'), { day: 'numeric', month: 'short', ...(then.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) })
}

/** How many lines of a mail an answered card shows before "Show the whole mail". */
export const MAIL_LINES = 5
