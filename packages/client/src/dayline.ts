// The day as a line, as Today draws it on a wide window: from 07:00 to 23:00 (wider when something
// falls outside), with each timed event as a block and each automation run as its bot's face at its
// time. This works out where each goes and in which lane, so nothing written on the line overlaps.
// Positions are in pixels of a line `width` wide; times are minutes of the day.

/** The narrowest an event's block is drawn, so its time can be read; and the widest it grows to fit its title. */
export const BLOCK = 118
const WIDEST = 240
/** A run's face, the gap after it and its padding; and how far the face reaches before its time. */
const FACE = 34
export const HALF_FACE = 12
/** About how wide one character of a run's words is, at 12px; and of an event's title, in bold. */
const CHAR = 6.6
const BOLD = 7.2
/** Space kept between two things in the same lane. */
const GAP = 10

export interface LineEvent<T> {
  item: T
  /** Minutes of the day it starts and ends; one without an end is drawn half an hour long. */
  start: number
  end?: number
  /** Its title, which its block grows to fit when it can. */
  label?: string
}
export interface LineMark<T> {
  item: T
  /** Minute of the day it runs. */
  at: number
  /** The words beside the face, for how much room they take. */
  label: string
}

/** Minutes of the day from "HH:MM". */
export const minutes = (time: string) => {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + (m || 0)
}

/** The hours the line covers: 07:00 to 23:00, and as much more as what is on it needs. */
export function lineRange(times: number[]) {
  const from = Math.floor(Math.min(7 * 60, ...times) / 60) * 60
  const to = Math.min(24 * 60, Math.ceil(Math.max(23 * 60, ...times) / 60) * 60)
  return { from, to }
}

/** Each in the first lane where the one before it has ended; items sorted by where they start. */
function lanes(spans: { left: number; right: number }[]) {
  const ends: number[] = []
  return spans.map(({ left, right }) => {
    const lane = ends.findIndex((end) => end + GAP <= left)
    if (lane >= 0) {
      ends[lane] = right
      return lane
    }
    return ends.push(right) - 1
  })
}

/**
 * Where everything goes on a line `width` pixels wide. An event's block is at least BLOCK wide, grows
 * to fit its title (up to WIDEST), and is kept inside the line. A run's face is centred on its time,
 * its words after it, or before it when they would run past the end; `left` and `width` are the room
 * it takes, which is what its lane is chosen by. `now` (minutes) places the now-line when it falls
 * on the line.
 */
export function layLine<E, M>(width: number, events: LineEvent<E>[], marks: LineMark<M>[], now?: number) {
  const ends = events.map((e) => Math.min(24 * 60, Math.max(e.end !== undefined && e.end > e.start ? e.end : e.start + 30, e.start + 15)))
  const { from, to } = lineRange([...events.map((e) => e.start), ...ends, ...marks.map((m) => m.at)])
  const perMinute = width / (to - from)
  const x = (minute: number) => (minute - from) * perMinute

  const blocks = events
    .map((e, i) => {
      const fit = Math.min(WIDEST, (e.label?.length ?? 0) * BOLD + 24)
      const w = Math.min(width, Math.max((ends[i] - e.start) * perMinute, BLOCK, fit))
      const left = Math.max(0, Math.min(x(e.start), width - w))
      return { item: e.item, start: e.start, end: ends[i], left, width: w, lane: 0 }
    })
    .sort((a, b) => a.left - b.left)
  lanes(blocks.map((b) => ({ left: b.left, right: b.left + b.width }))).forEach((lane, i) => (blocks[i].lane = lane))

  const pins = marks
    .map((m) => {
      const at = x(m.at)
      const w = Math.min(width, FACE + m.label.length * CHAR)
      // Drawn with its face centred on its time: its words after it, or before it near the end.
      const flip = at - HALF_FACE + w > width && at + HALF_FACE - w >= 0
      return { item: m.item, at: m.at, x: at, left: flip ? at + HALF_FACE - w : at - HALF_FACE, width: w, flip, lane: 0 }
    })
    .sort((a, b) => a.left - b.left)
  lanes(pins.map((p) => ({ left: p.left, right: p.left + p.width }))).forEach((lane, i) => (pins[i].lane = lane))

  // An hour mark each hour, or every other one when they would crowd.
  const step = perMinute * 60 < 34 ? 120 : 60
  const hours: { minute: number; x: number }[] = []
  for (let minute = from; minute <= to; minute += step) hours.push({ minute, x: x(minute) })

  return {
    from, to, hours, x,
    blocks,
    pins,
    eventLanes: blocks.reduce((n, b) => Math.max(n, b.lane + 1), 0),
    pinLanes: pins.reduce((n, p) => Math.max(n, p.lane + 1), 0),
    now: now !== undefined && now >= from && now <= to ? x(now) : undefined,
  }
}
