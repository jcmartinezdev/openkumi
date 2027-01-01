// The month, hours and days of a month's story in words, the ink it is written in, and which
// month's story this phone has been shown (app/story.tsx, src/StoryCard.tsx, src/storyPicture.ts).
import { useSyncExternalStore } from 'react'
import Storage from 'expo-sqlite/kv-store'
import type { Story } from '@openkumi/client/story'
import { useStore } from '@openkumi/client/store'
import { locale, t } from '@openkumi/client/i18n'

/** What is written on a jelly's colour. */
export const INK = '#2b2333'

/** As it stands at the start of a line: some languages write months and days small. */
const capital = (words: string) => words.slice(0, 1).toLocaleUpperCase(locale()) + words.slice(1)

export const monthName = ({ month }: Story) => capital(new Intl.DateTimeFormat(locale(), { month: 'long' }).format(month.start))
export const dayName = (at: number) => capital(new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(at))
export const shortDay = (at: number) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' }).format(at)
export const beganOn = (at: number) => t('since {date}', { date: new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long' }).format(at) })
/** An hour of the day, as the phone's language writes it: "9:00 AM", "09:00". Its narrow space is one the picture's font does not have. */
export const hourOf = (hour: number) => new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit' }).format(new Date(2026, 0, 15, hour % 24)).replace(/\u202f/g, '\u00a0')

// ---- what was opened

const SEEN = 'story-seen:'
const looking = new Set<() => void>()
const seenOf = (database: string) => {
  try {
    return Storage.getItemSync(SEEN + database)
  } catch {
    return null
  }
}

/** The month whose story this phone opened, or put away, last. */
export function useSeenStory(): string | null {
  const database = useStore((s) => s.database)
  return useSyncExternalStore(
    (fn) => (looking.add(fn), () => void looking.delete(fn)),
    () => seenOf(database),
  )
}

/** Today no longer points at this month's story; Stats still has it. */
export function sawStory(database: string, { month }: Story) {
  try {
    Storage.setItemSync(SEEN + database, month.key)
  } catch {
    return
  }
  looking.forEach((fn) => fn())
}
