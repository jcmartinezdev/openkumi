// What a subagent, or a run of an automation, reports to the conversation above it. The server wraps
// it in tags meant for the bot; the apps read it back out of them to show it in a card.
import type { Automation } from '@openkumi/shared'
import { cardTime } from './asks'
import { localZone, triggerLabel } from './automations'

/** A report as the apps show it. A watch that was paused has no run, so it has no `run`. */
export type Report = {
  kind: 'subagent' | 'automation'
  name: string
  /** The automation it came from, to find what starts it. */
  automation?: string
  /** The thread of the subagent or the run, to open it from the report. */
  run?: string
  /** 'completed', 'failed', 'stopped', or 'paused' for a watch that could not be looked at. */
  status: string
  body: string
}

/** Reads a report out of the text the bot was given, or null for text that is not one. */
export function parseReport(text: string): Report | null {
  const m = text.match(/^<(subagent_notification|automation_result)>\n(?:Subagent|Automation) "(.*?)" \((?:id|automation): ([^\s,)]+)(?:, run: ([^\s)]+))?\) — (\w+)\n([\s\S]*)\n<\/\1>$/)
  if (!m) return null
  const [, tag, name, id, run, status, body] = m
  return tag === 'subagent_notification' ? { kind: 'subagent', name, run: id, status, body } : { kind: 'automation', name, automation: id, run, status, body }
}

/** What became of it, in a word or two: "ran", "failed", "was paused". */
export const reportWord = (status: string) => (status === 'completed' ? 'ran' : status === 'paused' || status === 'stopped' ? `was ${status}` : status)

/** A run that failed, or a watch that was paused: its card starts open, with a mark on its tile. */
export const reportTrouble = (status: string) => status === 'failed' || status === 'paused'

/** How it ended, beside its name, when it did not simply finish: "Failed", "Paused", "Stopped". */
export const reportState = (status: string) => (status === 'completed' ? '' : status.charAt(0).toUpperCase() + status.slice(1))

/**
 * What a report's card shows on its left, from what starts the automation: the app it watches or
 * that calls it (its icon, or its first letter), a globe for a web page, a clock face at the time
 * of day it runs, a loop for one that repeats, the date of one that runs once. A subagent has its
 * own mark, and an automation that is no longer there a plain clock.
 */
export type ReportTile =
  | { kind: 'app'; power: string; name: string }
  | { kind: 'page' }
  | { kind: 'face'; time: string }
  | { kind: 'loop' }
  | { kind: 'day'; month: string; day: number }
  | { kind: 'subagent' }
  | { kind: 'clock' }

/** The superpower a tool belongs to, from its name ("mcp__linear__list_issues"), or '' when it says none. */
const powerOf = (tool: string) => /^mcp__(.+?)__/.exec(tool)?.[1] ?? ''

export function reportTile(report: Report, automation?: Automation): ReportTile {
  if (report.kind === 'subagent') return { kind: 'subagent' }
  const trigger = automation?.trigger
  if (!trigger) return { kind: 'clock' }
  if (trigger.kind === 'hook') return { kind: 'app', power: trigger.hook.power, name: trigger.hook.app }
  if (trigger.kind === 'watch') return trigger.watch.on === 'page' ? { kind: 'page' } : { kind: 'app', power: powerOf(trigger.watch.tool), name: trigger.watch.app }
  const s = trigger.schedule
  if (s.type === 'daily') return { kind: 'face', time: s.time }
  if (s.type === 'once') {
    const d = new Date(s.at)
    return { kind: 'day', month: d.toLocaleString('en-GB', { month: 'short' }), day: d.getDate() }
  }
  return { kind: 'loop' }
}

/** The clock's outline, as a path on a 24-unit square: circles are written as two arcs. */
const DIAL = 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0'

/** A clock face with its hands at a time of day ("07:30"), as a path on a 24-unit square. */
export function clockFace(time: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time)
  if (!m) return `${DIAL}M12 7v5l3.5 2`
  const [hours, minutes] = [Number(m[1]), Number(m[2])]
  const hand = (degrees: number, length: number) => {
    const r = ((degrees - 90) * Math.PI) / 180
    return `M12 12L${(12 + length * Math.cos(r)).toFixed(2)} ${(12 + length * Math.sin(r)).toFixed(2)}`
  }
  return `${DIAL}${hand(((hours % 12) + minutes / 60) * 30, 4.6)}${hand(minutes * 6, 6.4)}`
}

/** How long after its time a run of an automation that runs at a time of day may report for its schedule to say when it ran. */
const ON_TIME_MINUTES = 60

/**
 * The card's grey line: what started it, in the words the Automations page uses, and when it
 * reported: "When Gmail changes · 11:42", "Every 2 hours, 08:00–20:00 · 14:00". A schedule that
 * names its time says when already, for a run that reported soon after it, on its day; one run by
 * hand, or late, says when it reported.
 */
export function reportLine(report: Report, automation: Automation | undefined, at: number, zone?: string, now = Date.now()): string {
  const when = at > 0 ? cardTime(at, now) : ''
  const join = (what: string) => (when ? `${what} · ${when}` : what)
  if (report.kind === 'subagent') return join('Subagent')
  if (!automation) return join('Automation')
  const { trigger } = automation
  const label = triggerLabel(trigger, zone)
  if (trigger.kind === 'time' && trigger.schedule.type === 'once') return label
  if (trigger.kind === 'time' && trigger.schedule.type === 'daily' && onTime(trigger.schedule.time, when, zone)) return label
  return join(label)
}

/** Whether a report at `when` ("11:42", on the day itself) came soon after `time`, in this device's time zone. */
function onTime(time: string, when: string, zone?: string): boolean {
  if (zone && zone !== localZone()) return false
  const minute = (t: string) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(t)
    return m ? Number(m[1]) * 60 + Number(m[2]) : NaN
  }
  const after = minute(when) - minute(time)
  return after >= 0 && after <= ON_TIME_MINUTES
}

/**
 * The report's first line in plain words, without its Markdown: what its card shows of it while
 * folded. Reports open with what came of the run, so it is the line worth seeing.
 */
export function reportPreview(body: string): string {
  for (const raw of body.split('\n')) {
    const line = raw
      .trim()
      // A table's rule, a fence or a horizontal line says nothing.
      .replace(/^(\|?[\s:|-]+\|?|```.*|[-*_]{3,})$/, '')
      .replace(/^#{1,6}\s+/, '')
      .replace(/^>\s?/, '')
      .replace(/^([-*+]|\d+[.)])\s+/, '')
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/(\*\*|__)(.+?)\1/g, '$2')
      .replace(/(^|[^\w*])[*_]([^*_\n]+)[*_](?=[^\w*]|$)/g, '$1$2')
      .replace(/`([^`]*)`/g, '$1')
      .replace(/^\|\s*|\s*\|$/g, '')
      .replace(/\s*\|\s*/g, ' · ')
      .replace(/\s+/g, ' ')
      .trim()
    if (line) return line
  }
  return ''
}
