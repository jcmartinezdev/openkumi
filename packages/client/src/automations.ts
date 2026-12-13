// Automations in words, the same in every app: what starts one, when it runs next, how its runs
// and its watch's looks went, and how the list of them is grouped by bot and counted.
import { useEffect, useRef, useState } from 'react'
import type { Automation, Between, Bot, Schedule, Thread, Trigger, Watch, WatchCheck } from '@openkumi/shared'
import { locale, t, tx } from '@openkumi/shared/i18n'
import { api, useStore } from './store'

export const DAY_LETTERS = [
  tx('Sunday, in one letter', 'S'),
  tx('Monday, in one letter', 'M'),
  tx('Tuesday, in one letter', 'T'),
  tx('Wednesday, in one letter', 'W'),
  tx('Thursday, in one letter', 'T'),
  tx('Friday, in one letter', 'F'),
  tx('Saturday, in one letter', 'S'),
]
export const DAY_NAMES = [t('Sunday'), t('Monday'), t('Tuesday'), t('Wednesday'), t('Thursday'), t('Friday'), t('Saturday')]
/** The days in three letters, Sunday first: "Mon". 1 January 2023 was a Sunday. */
const DAY_SHORT = [0, 1, 2, 3, 4, 5, 6].map((day) => new Date(2023, 0, 1 + day).toLocaleDateString(locale('en-GB'), { weekday: 'short' }))
/** Monday first, as a week is usually laid out. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0]

const pad = (n: number) => String(n).padStart(2, '0')
const clock = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

/** The time zone of the device the app is on. */
export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** A moment in a few words: "today 08:00", "tomorrow 08:00", "Thu 13 Nov, 08:00". */
export function moment(time: number, now = Date.now()): string {
  const d = new Date(time)
  const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000)
  if (days === 0) return t('today {time}', { time: clock(d) })
  if (days === 1) return t('tomorrow {time}', { time: clock(d) })
  if (days === -1) return t('yesterday {time}', { time: clock(d) })
  const year = d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`
  return `${DAY_SHORT[d.getDay()]} ${d.getDate()} ${d.toLocaleString(locale('en-GB'), { month: 'short' })}${year}, ${clock(d)}`
}

/** A moment as `moment` says it, but by its time alone when that is today: "17:00", "tomorrow 08:00". */
export function momentFromToday(time: number, now = Date.now()): string {
  const d = new Date(time)
  return new Date(time).setHours(0, 0, 0, 0) === new Date(now).setHours(0, 0, 0, 0) ? clock(d) : moment(time, now)
}

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

const every = (minutes: number) => {
  const hours = minutes / 60
  return Number.isInteger(hours) ? (hours === 1 ? t('every hour') : t('every {hours} hours', { hours })) : t('every {minutes} minutes', { minutes })
}

/** Days of the week in a few words: "Every day", "Weekdays", "Mon, Wed, Fri". */
function daysLabel(days: number[]): string {
  const list = days.join()
  return !days.length ? t('Every day') : list === '1,2,3,4,5' ? t('Weekdays') : list === '0,6' ? t('Weekends') : upper(WEEK.filter((d) => days.includes(d)).map((d) => DAY_SHORT[d]).join(', '))
}

/**
 * When an automation runs, e.g. "Weekdays at 08:00", "Every 6 hours, 07:00–21:00", "Weekdays,
 * every 30 minutes, 09:00–18:00". A time of day is kept in the time zone of the computer running
 * OpenKumi; `zone` names it when it is not this device's.
 */
export function scheduleLabel(s: Schedule, zone?: string): string {
  if (s.type === 'once') return t('Once, {when}', { when: moment(s.at) })
  const elsewhere = zone && zone !== localZone() ? ` (${zone})` : ''
  if (s.type === 'daily') return `${t('{days} at {time}', { days: daysLabel(s.days), time: s.time })}${elsewhere}`
  if (!s.between) return upper(every(s.minutes))
  const { from, until, days } = s.between
  return `${days.length ? `${daysLabel(days)}, ${every(s.minutes)}` : upper(every(s.minutes))}, ${from}–${until}${elsewhere}`
}

/** The shortest time, in minutes, between two runs of an automation that repeats, as the server has it. */
const MIN_INTERVAL = 5

const minuteOf = (time: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time)
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN
}

/**
 * The times of day an automation that repeats every `minutes` runs at within its hours, as the
 * server works them out: the first hour, then every `minutes` up to the second, that one too.
 */
export function timesBetween(minutes: number, between: Between): string[] {
  const times: string[] = []
  // Whole minutes, as the server keeps them; while what is typed is too often for it, there are none.
  const every = Math.round(minutes)
  if (!(every >= MIN_INTERVAL)) return times
  for (let t = minuteOf(between.from), until = minuteOf(between.until); t <= until; t += every) times.push(`${pad(Math.floor(t / 60))}:${pad(t % 60)}`)
  return times
}

/** What is wrong with hours to keep to, as the server would refuse them, or null when nothing is. */
export function hoursTrouble(minutes: number, between: Between): string | null {
  const [from, until] = [minuteOf(between.from), minuteOf(between.until)]
  if (!(Math.round(minutes) >= MIN_INTERVAL)) return t('It can repeat at most every {minutes} minutes.', { minutes: MIN_INTERVAL })
  if (Number.isNaN(from) || Number.isNaN(until)) return t('Give both times.')
  if (until <= from) return t('It has to end after it starts, on the same day: {until} is not after {from}.', { from: between.from, until: between.until })
  if (Math.round(minutes) > until - from)
    return t('{every} does not fit between {from} and {until}: it would run only at {from}. For one run a day, run it at a time of day instead.', { every: upper(every(minutes)), from: between.from, until: between.until })
  return null
}

const listed = (items: string[]) => (items.length > 1 ? t('{list} and {last}', { list: items.slice(0, -1).join(', '), last: items.at(-1) }) : items[0])

/**
 * When an automation kept to hours runs, for its form: "Runs at 07:00, 13:00 and 19:00", or when
 * there are too many to list, "Runs 19 times, from 09:00 to 18:00".
 */
export function hoursLabel(minutes: number, between: Between): string {
  const times = timesBetween(minutes, between)
  return !times.length ? '' : times.length <= 8 ? t('Runs at {times}', { times: listed(times) }) : t('Runs {count} times, from {from} to {until}', { count: times.length, from: times[0], until: times.at(-1) })
}

/** The days an automation kept to hours runs on, after its times: "every day", "on weekdays", "on Mon, Wed and Fri". */
export function hoursDays(days: number[]): string {
  const list = days.join()
  return !days.length ? t('every day') : list === '1,2,3,4,5' ? t('on weekdays') : list === '0,6' ? t('at weekends') : t('on {days}', { days: listed(WEEK.filter((d) => days.includes(d)).map((d) => DAY_SHORT[d])) })
}

/** What a watch looks at, in full: the app and its tool, or the page's address. */
export const watchLabel = (watch: Watch) => (watch.on === 'tool' ? `${watch.app}: ${watch.tool.replace(/^mcp__[A-Za-z0-9-]+?__/, '').replace(/_/g, ' ')}` : watch.url)

/** How often a watch looks: "every 15 minutes". */
export const watchEvery = (watch: Watch) => upper(every(watch.every))

/** Where a watched page is, without the rest of its address: "example.com". */
function site(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** What starts an automation, in a few words: "Weekdays at 08:00", "When Linear changes". */
export function triggerLabel(trigger: Trigger, zone?: string): string {
  if (trigger.kind === 'time') return scheduleLabel(trigger.schedule, zone)
  if (trigger.kind === 'hook') return t('When {app} calls', { app: trigger.hook.app })
  return t('When {what} changes', { what: trigger.watch.on === 'tool' ? trigger.watch.app : site(trigger.watch.url) })
}

const LOOK_LABEL: Record<WatchCheck['outcome'], string> = { baseline: t('First look'), unchanged: t('No change'), changed: tx('what a watch found', 'Changed'), failed: t('Failed') }

/** How a watch's latest look went, and when: "No change, today 08:00". */
export const lookLabel = (check: WatchCheck) => `${LOOK_LABEL[check.outcome]}, ${moment(check.at)}`

export const STATUS_LABEL: Record<NonNullable<Automation['lastStatus']>, string> = {
  running: t('Running'),
  completed: t('Done'),
  failed: t('Failed'),
  stopped: t('Stopped'),
  missed: t('Missed'),
}

/** When an automation runs next (a watch: when it looks next), or why it does not. One that starts on an app's calls has no time until one comes. */
export const nextRun = (automation: Automation) =>
  !automation.enabled ? t('Paused') : automation.nextRunAt ? upper(moment(automation.nextRunAt)) : automation.trigger.kind === 'hook' ? t('When {app} calls', { app: automation.trigger.hook.app }) : t('Will not run again')

/** What went wrong the last time, when the runs beneath the automation cannot say it. */
export function trouble(automation: Automation): string | null {
  if (automation.lastStatus === 'missed' && automation.lastRunAt) return t('Missed {when}, when the computer was off or asleep', { when: moment(automation.lastRunAt) })
  // A run that failed before it had a thread of its own has nowhere else to say so.
  if (automation.lastStatus === 'failed' && automation.lastError && !automation.lastThreadId) return t('Could not start: {error}', { error: automation.lastError })
  // A look that failed starts no run, so only the automation can say it.
  if (automation.lastCheck?.outcome === 'failed') {
    const when = moment(automation.lastCheck.at)
    const reason = automation.lastCheck.detail
    return reason == null ? t('Could not look {when}: no reason given', { when }) : t('Could not look {when}: {reason}', { when, reason })
  }
  return null
}

/** Where an automation stands, in one line. */
export const standing = (automation: Automation) =>
  [
    automation.enabled && automation.nextRunAt ? (automation.trigger.kind === 'watch' ? t('Looks {when}', { when: moment(automation.nextRunAt) }) : t('Next {when}', { when: moment(automation.nextRunAt) })) : nextRun(automation),
    trouble(automation),
  ]
    .filter(Boolean)
    .join(' · ')

/** When an automation runs next, beside it in a list: "Tomorrow 08:00", a watch's "Looks today 14:15", or why it does not. */
export const upcoming = (automation: Automation) =>
  automation.enabled && automation.nextRunAt && automation.trigger.kind === 'watch' ? t('Looks {when}', { when: moment(automation.nextRunAt) }) : nextRun(automation)

/**
 * How many times a week an automation runs by the clock. One that runs once, watches, or waits for
 * its app to call has no such count: 0. One that repeats at all hours is counted as if it ran all week.
 */
export function runsPerWeek(trigger: Trigger): number {
  if (trigger.kind !== 'time') return 0
  const s = trigger.schedule
  if (s.type === 'once') return 0
  if (s.type === 'daily') return s.days.length || 7
  if (!s.between) return Math.floor((7 * 24 * 60) / Math.max(s.minutes, MIN_INTERVAL))
  return timesBetween(s.minutes, s.between).length * (s.between.days.length || 7)
}

/** What starts an automation, as far as the rule for Today reads it: a form's draft gives no more than this. */
export type HomeTrigger = { kind: Trigger['kind']; schedule?: { type: Schedule['type']; minutes?: number } }

/**
 * Whether Today lists an automation among the ones that run today when nothing says otherwise: not
 * a watch or one an app's calls start, which run whenever something happens, and not one that runs
 * more often than once an hour. Those would fill the list, and the rest would be lost in it.
 * Without a trigger to go by, it is listed. The server tells bots the same (`homeByRule` in
 * apps/server/src/automations.ts). The field keeps the name it had when this was the phone's first
 * screen (`onHome`).
 */
export function onHomeByRule(trigger: HomeTrigger | undefined): boolean {
  if (!trigger) return true
  if (trigger.kind !== 'time') return false
  return !(trigger.schedule?.type === 'interval' && (trigger.schedule.minutes ?? 60) < 60)
}

/** Whether Today lists it: as its owner or a bot set it, else by the rule (a server from before the switch knows only the rule). */
export const onHome = (automation: Automation) => automation.onHome ?? onHomeByRule(automation.trigger)

/**
 * What a form keeps, and sends as it is, once the switch is flipped: null when the switch now says
 * what the rule says for what starts it, so it keeps following the rule should that change; else
 * what was chosen. Until it is flipped, the form keeps what was saved, so a save sends only a change.
 */
export const homeToSend = (shown: boolean, trigger: HomeTrigger | undefined) => (shown === onHomeByRule(trigger) ? null : shown)

/** How many runs a week the automations that are on add up to. */
const weekly = (automations: Automation[]) => automations.reduce((sum, a) => sum + (a.enabled ? runsPerWeek(a.trigger) : 0), 0)

/** Soonest first; one that will not run again by the clock last. */
export const bySoonest = (a: Automation, b: Automation) => (a.nextRunAt ?? Infinity) - (b.nextRunAt ?? Infinity) || a.title.localeCompare(b.title)

/** A bot's automations, under it in a list. `bot` is missing for automations of a bot the app does not know. */
export interface BotAutomations {
  botId: string
  bot: Bot | undefined
  automations: Automation[]
}

/**
 * Automations under the bots that do them: in the order `bots` come in (the sidebar's), soonest
 * first within each bot. A bot with none is left out; automations of a bot not among `bots` come last.
 */
export function groupByBot(automations: Automation[], bots: Bot[]): BotAutomations[] {
  const groups = new Map<string, BotAutomations>(bots.map((bot) => [bot.id, { botId: bot.id, bot, automations: [] }]))
  for (const automation of [...automations].sort(bySoonest)) {
    if (!groups.has(automation.botId)) groups.set(automation.botId, { botId: automation.botId, bot: undefined, automations: [] })
    groups.get(automation.botId)!.automations.push(automation)
  }
  return [...groups.values()].filter((group) => group.automations.length)
}

/** What a bot's automations come to, beside its name: "3 automations · 8 runs a week". */
export function botCount(automations: Automation[]): string {
  const runs = weekly(automations)
  const many = t('{count, plural, one {# automation} other {# automations}}', { count: automations.length })
  return runs ? `${many} · ${t('{count, plural, one {{count} run a week} other {{count} runs a week}}', { count: runs })}` : many
}

/**
 * Every automation in a few words, in parts to put a dot between: "10 automations from 5 bots",
 * "about 45 runs a week", "next: Daily brief, tomorrow 08:00". A part with nothing to say is left out.
 */
export function overview(automations: Automation[]): string[] {
  const bots = new Set(automations.map((a) => a.botId)).size
  const runs = weekly(automations)
  // A watch's next time is when it looks, which may start nothing.
  const next = automations.filter((a) => a.enabled && a.nextRunAt && a.trigger.kind !== 'watch').sort(bySoonest)[0]
  return [
    t('{automations, plural, one {# automation} other {# automations}} from {bots, plural, one {# bot} other {# bots}}', { automations: automations.length, bots }),
    runs ? t('{count, plural, one {about {count} run a week} other {about {count} runs a week}}', { count: runs }) : '',
    next ? t('next: {title}, {when}', { title: next.title, when: moment(next.nextRunAt!) }) : '',
  ].filter(Boolean)
}

/**
 * Whether an automation needs its owner to look at it: its watch could not look (and may have been
 * paused for it), or, while it is on, its last run failed or was missed. It stops needing a look
 * once a run or a look goes well.
 */
export const needsLook = (automation: Automation) =>
  automation.lastCheck?.outcome === 'failed' || (automation.enabled && (automation.lastStatus === 'failed' || automation.lastStatus === 'missed'))

/** What is wrong with an automation that needs a look, in one line, or null when nothing is. */
export const problem = (automation: Automation) =>
  trouble(automation) ?? (automation.lastStatus === 'failed' ? (automation.lastRunAt ? t('The last run failed, {when}', { when: moment(automation.lastRunAt) }) : t('The last run failed')) : null)

/** When a run started, as a list of runs shows it: "Today 08:00". */
export const runTime = (run: Thread) => upper(moment(run.createdAt))

/**
 * How a run went. Only the automation knows that its latest run was stopped; the rest the thread
 * says. A missed time, or a run that could not start, has no thread, and leaves the run before it as
 * it was. "Done" is a run that was passed on to the conversation; "Nothing new" one that found
 * nothing, and stayed among the runs.
 */
export function runStatus(run: Thread, automation: Automation): string {
  if (run.status === 'running') return t('Running')
  if (run.status === 'error') return t('Failed')
  const last = run.id === automation.lastThreadId ? automation.lastStatus : null
  if (last === 'stopped' || last === 'running') return STATUS_LABEL[last]
  return run.nothingNew ? t('Nothing new') : t('Done')
}

/** How the latest run went, as `runStatus` says it when that run is among `runs`. */
export function lastRunStatus(automation: Automation, runs: Thread[]): string | null {
  if (!automation.lastStatus) return null
  const last = runs.find((r) => r.id === automation.lastThreadId)
  return automation.lastStatus === 'completed' && last?.nothingNew ? t('Nothing new') : STATUS_LABEL[automation.lastStatus]
}

/**
 * How the latest run went and when, beside an automation in a list: "Done, today 08:00", "Nothing
 * new, today 19:00", "Running now", or "No runs yet". `tone` is for the mark before it.
 */
export function lastRun(automation: Automation, runs: Thread[]): { text: string; tone: 'running' | 'done' | 'quiet' | 'bad' | 'none' } {
  if (automation.lastStatus === 'running') return { text: t('Running now'), tone: 'running' }
  const status = lastRunStatus(automation, runs)
  if (!status) return { text: t('No runs yet'), tone: 'none' }
  const text = automation.lastRunAt ? `${status}, ${moment(automation.lastRunAt)}` : status
  const tone = automation.lastStatus === 'failed' || automation.lastStatus === 'missed' ? 'bad' : status === t('Nothing new') ? 'quiet' : automation.lastStatus === 'completed' ? 'done' : 'none'
  return { text, tone }
}

/**
 * An automation's runs, newest first. The server keeps every run, so they are fetched a page at a time:
 * the newest when the view opens, older ones with `showOlder`. What the environment reports while
 * the view is open (a run starting, or finishing) is laid over them.
 */
export function useRuns(automationId: string | undefined): { runs: Thread[]; more: boolean; showOlder: () => void; error: string } {
  const threads = useStore((s) => s.threads)
  const connected = useStore((s) => s.connected)
  const [fetched, setFetched] = useState<{ automationId: string; runs: Thread[]; more: boolean } | null>(null)
  const [error, setError] = useState('')
  /** Counts the requests, so that an answer to one made before the last is dropped. */
  const asked = useRef(0)
  const fetchPage = (id: string, before?: number) => {
    const mine = ++asked.current
    api<{ runs: Thread[]; more: boolean }>('GET', `/api/automations/${encodeURIComponent(id)}/runs${before ? `?before=${before}` : ''}`).then(
      (page) => {
        if (mine !== asked.current) return
        setError('')
        setFetched((had) => ({ automationId: id, runs: before && had?.automationId === id ? [...had.runs, ...page.runs] : page.runs, more: page.more }))
      },
      (e: Error) => mine === asked.current && setError(e.message),
    )
  }
  // Fetched again when the connection comes back: runs may have started and finished meanwhile.
  useEffect(() => {
    if (automationId && connected) fetchPage(automationId)
  }, [automationId, connected])
  const own = fetched && fetched.automationId === automationId ? fetched : null
  const byId = new Map((own?.runs ?? []).map((r) => [r.id, r]))
  for (const t of threads) if (automationId && t.automationId === automationId) byId.set(t.id, t)
  const runs = [...byId.values()].sort((a, b) => b.createdAt - a.createdAt)
  const showOlder = () => automationId && own?.more && fetchPage(automationId, own.runs.at(-1)?.createdAt)
  return { runs, more: !!own?.more, showOlder, error }
}

/**
 * A run's first message: the automation's prompt and, when a watch or an app's call started it,
 * what OpenKumi added about that, with a heading for it.
 */
export function runBrief(text: string): { prompt: string; change: string | null; heading: string } {
  const m = text.match(/^([\s\S]*?)\n\n<(watch_change|hook_events)>\n([\s\S]*)\n<\/\2>$/)
  return m ? { prompt: m[1], change: m[3], heading: m[2] === 'hook_events' ? t('What happened') : t('What changed') } : { prompt: text, change: null, heading: '' }
}

/** Who made an automation, in words: "you", or the bot's name. */
export function madeBy(automation: Automation, bots: { id: string; name: string }[]): string {
  if (automation.createdBy === 'user') return t('you')
  return bots.find((b) => b.id === automation.createdBy)?.name ?? t('a bot that was deleted')
}
