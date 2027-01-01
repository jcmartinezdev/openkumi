// A message that arrived well after its owner wrote it, because their phone could not reach the
// computer until then (outbox.ts): both apps say both times under it.
import type { Late } from '@openkumi/shared'
import { locale, t } from '@openkumi/shared/i18n'

/** How long after it was written a message counts as late, in milliseconds. The server has its own copy (apps/server/src/history.ts). */
export const LATE_AFTER = 3 * 60_000

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString()

/** "Written 14:05, sent 19:32", with the day of each when they are not the same; empty for one that was not late. */
export function lateLine(late: Late | undefined, now = Date.now()): string {
  if (!late || late.sent - late.written < LATE_AFTER) return ''
  const two = (n: number) => String(n).padStart(2, '0')
  const clock = (at: number, day: boolean) => {
    const d = new Date(at)
    const time = `${two(d.getHours())}:${two(d.getMinutes())}`
    return day ? `${d.toLocaleDateString(locale('en-GB'), { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}` : time
  }
  const apart = !sameDay(late.written, late.sent)
  return t('Written {written}, sent {sent}', { written: clock(late.written, apart || !sameDay(late.written, now)), sent: clock(late.sent, apart) })
}
