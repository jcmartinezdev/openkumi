// The same Today on the computer and phone. Opening it does not open or mark any
// conversation read. Its links take the owner to the message, approval or run itself.
import { useEffect, useMemo, useState } from 'react'
import type { Agenda, AgendaItem, AgendaSource, Automation, Bot, BriefingSettings, DailySummary } from '@openkumi/shared'
import { locale, t } from '@openkumi/shared/i18n'
import { attentionOf, type Standing } from './attention'
import { momentFromToday, onHome } from './automations'
import { useBotOrder } from './bots'
import { useMe, usePeople } from './channels'
import { reportPreview } from './reports'
import { api, saveSettings, useStore } from './store'
import { mood } from './morning'
import { type Waiting, greeting, greetingName, waitingBots } from './today'

/** Older servers still have a live overview. Only servers advertising the setting can save it or summarize. */
const fallback: BriefingSettings = { bots: null, topics: ['attention', 'replies', 'automations'], schedule: 'daily', time: '07:00', focus: '' }
export const topics = { attention: t('Requests and alerts'), replies: t('Recent replies'), automations: t('Upcoming and missed runs') }
export const repeats: readonly [BriefingSettings['schedule'], string][] = [['off', t('No schedule')], ['daily', t('Every day')], ['weekdays', t('Weekdays')]]
export const words = {
  title: t('Daily briefing'),
  customize: t('Customize briefing'),
  day: t('Your day'),
  news: t('Good to know'),
  needs: t('Needs you'),
  allDay: t('All day'),
  events: t('Events'),
  tasks: t('To-dos'),
  all: t('All'),
  tomorrow: t('Tomorrow'),
  today: t('Still open today'),
  tomorrowSetting: t('Show tomorrow after 18:00'),
  fromChats: t('To-dos and events from chats'),
  context: t('Include recent chats and notes'),
  automate: t('Automations today'),
  update: t('Update'),
  done: t('Answered'),
  hide: t('Show less'),
  partial: t('Some bots couldn’t update.'),
  unavailable: t('Some calendars or tasks couldn’t load.'),
  taskFailed: t('Couldn’t complete the task. Refresh and try again.'),
  complete: t('Complete in Todoist'),
  sources: t('Include updates from'),
  topics: t('Topics'),
  schedule: t('AI summary'),
  focus: t('What should the summary focus on?'),
  example: t('For example, meetings, travel and deadlines'),
  generate: t('Summarize now'),
  clears: t('Changing the bots, topics or focus clears today’s summary. Select Summarize now to replace it.'),
  generating: t('Preparing your summary…'),
  failed: t('Could not prepare the summary. Try again.'),
  select: t('Choose at least one bot and one topic. Scheduled summaries need requests or replies.'),
  live: t('Latest updates'),
  time: t('Briefing time'),
  empty: t('You’re all caught up. New updates from your bots will appear here.'),
  noReplies: t('No recent replies or requests to summarize.'),
  disclose: t('Each selected bot uses its own AI provider to summarize recent chat, notes and open commitments. This may count toward your usage. Tools and web search are off. Calendar and Todoist lists are read separately.'),
  legacy: (name: string) => t('Summaries use {name}’s AI provider and may count toward your usage. We send your focus, selected requests and the latest reply previews from the past 24 hours. Tools and web search are off.', { name }),
}

export interface Update {
  bot: Bot
  threadId: string
  item: number
  at: number
  text: string
  kind: 'needs' | 'read' | 'new' | 'reply' | 'failed'
  action: string
}

const rank = { needs: 0, read: 1, failed: 2, new: 3, reply: 4 }
const day = 86_400_000

/** Match the server's inputs even when a held message or browser request takes over the live row. */
export function hasBriefingInput(bots: Bot[], threads: Standing['threads'], plan: BriefingSettings, now: number) {
  const selected = new Set(bots.filter((b) => !plan.bots || plan.bots.includes(b.id)).map((b) => b.id))
  return threads.some((thread) => {
    if (thread.parentId || thread.archivedAt || !selected.has(thread.botId)) return false
    if (thread.flag) return plan.topics.includes('attention')
    return plan.topics.includes('replies') && !!thread.last && !!thread.lastAt && thread.lastAt >= now - day
  })
}

/** Old unanswered requests stay here. Ordinary previews age out even when unread. */
export function dailyUpdates(bots: Bot[], state: Standing, plan: BriefingSettings, now: number): Update[] {
  const rows: Update[] = []
  for (const bot of bots) {
    if (plan.bots && !plan.bots.includes(bot.id)) continue
    const thread = state.threads.find((thread) => thread.botId === bot.id && !thread.parentId && !thread.archivedAt)
    if (!thread) continue
    const { mark, reason } = attentionOf(bot.id, state)
    const source = { bot, threadId: thread.id }
    if (mark === 'needs' || mark === 'read') {
      if (!plan.topics.includes('attention')) continue
      const flag = thread.flag?.reason === reason ? thread.flag : null
      const action = mark === 'read' ? t('Read update') : flag?.approval ? t('Review request') : flag?.questions ? t('Answer') : t('Open chat')
      // A pending approval, question, held queue or browser belongs to the live chat, not a past message.
      rows.push({ ...source, item: mark === 'read' ? flag?.item ?? 0 : 0, at: flag?.at ?? thread.updatedAt, text: reason, kind: mark, action })
    } else if (mark === 'failed') {
      if (plan.topics.includes('attention') && thread.updatedAt >= now - day)
        rows.push({ ...source, item: 0, at: thread.updatedAt, text: t('Stopped with an error'), kind: 'failed', action: t('Open chat') })
    } else if (plan.topics.includes('replies')) {
      const at = thread.lastAt ?? thread.updatedAt
      if (!thread.last || at < now - day) continue
      const text = thread.last.split('\n').map(reportPreview).filter(Boolean).join(' ')
      if (text) rows.push({ ...source, item: thread.told ?? 0, at, text, kind: mark === 'new' ? 'new' : 'reply', action: t('Read update') })
    }
  }
  return rows.sort((a, b) => rank[a.kind] - rank[b.kind] || b.at - a.at)
}

/** Follow the existing show-on-home choice. A failed or missed run links to its automation for recovery. */
export function dailyRuns(bots: Bot[], automations: Automation[], plan: BriefingSettings, now: number) {
  if (!plan.topics.includes('automations')) return []
  const selected = new Map(bots.filter((b) => !plan.bots || plan.bots.includes(b.id)).map((b) => [b.id, b]))
  const tomorrow = new Date(now).setHours(24, 0, 0, 0)
  return automations.flatMap((a) => {
    const bot = selected.get(a.botId)
    if (!bot || !onHome(a)) return []
    const trouble = (a.lastStatus === 'failed' || a.lastStatus === 'missed') && a.updatedAt >= now - day
    const running = a.lastStatus === 'running'
    if (!trouble && !running && (!a.enabled || !a.nextRunAt || a.nextRunAt >= tomorrow)) return []
    const when = trouble ? a.lastStatus === 'failed' ? t('Failed') : t('Missed') : running ? t('Working…') : momentFromToday(a.nextRunAt!, now)
    return [{ bot, automation: a, when, trouble, order: trouble ? -1 : running ? 0 : a.nextRunAt! }]
  }).sort((a, b) => a.order - b.order)
}

/** One automation run on the day Today shows, as the computer draws it on its line. */
export interface Mark {
  bot: Bot
  automation: Automation
  at: number
  /** "HH:MM", in the time zone of the computer that runs the bots. */
  time: string
  state: 'done' | 'stopped' | 'failed' | 'missed' | 'running' | 'next'
  /** What the computer's list says for when: the time, or how it went. */
  when: string
}

/**
 * The runs of the day Today shows (tomorrow after 18:00), for the computer's line: each automation
 * Today lists that ran, runs or was missed that day, at its time, and its next run when that falls
 * on the day. What dailyRuns lists that is not on that day (trouble from the past day, a run still
 * going, or tonight's runs while the line shows tomorrow) is in `off`, so nothing it lists is lost.
 */
export function runMarks(bots: Bot[], automations: Automation[], plan: BriefingSettings, now: number, { wanted, today, zone }: { wanted: string; today: string; zone?: string }) {
  const on: Mark[] = [], off: Mark[] = []
  if (!plan.topics.includes('automations')) return { on, off }
  const selected = new Map(bots.filter((b) => !plan.bots || plan.bots.includes(b.id)).map((b) => [b.id, b]))
  const dayOf = (at: number) => new Date(at).toLocaleDateString('en-CA', { timeZone: zone })
  const timeOf = (at: number) => new Date(at).toLocaleTimeString('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  for (const automation of automations) {
    const bot = selected.get(automation.botId)
    if (!bot || !onHome(automation)) continue
    const mark = (at: number, state: Mark['state'], when?: string): Mark => {
      const time = timeOf(at)
      const said = { running: t('Working…'), failed: t('Failed'), missed: t('Missed'), stopped: t('Stopped'), done: time, next: time }[state]
      return { bot, automation, at, time, state, when: when ?? said }
    }
    const { lastRunAt: last, lastStatus: status, nextRunAt: next } = automation
    if (status) {
      const state = status === 'completed' ? 'done' : status
      const trouble = (state === 'failed' || state === 'missed') && automation.updatedAt >= now - day
      // A run that could not even start has no time of its own: it is kept, by when it was saved.
      if (last && dayOf(last) === wanted) on.push(mark(last, state))
      else if (state === 'running' || trouble) off.push(mark(last ?? automation.updatedAt, state))
    }
    if (automation.enabled && next) {
      if (dayOf(next) === wanted) on.push(mark(next, 'next'))
      // Tonight's, while the line shows tomorrow: said with its day, so it is not taken for tomorrow's.
      else if (dayOf(next) === today && next > now) off.push(mark(next, 'next', t('today {time}', { time: timeOf(next) })))
    }
  }
  const order = { failed: 0, missed: 0, running: 1, stopped: 2, done: 2, next: 2 }
  on.sort((a, b) => a.at - b.at)
  off.sort((a, b) => order[a.state] - order[b.state] || a.at - b.at)
  return { on, off }
}

export interface Point {
  bot: Bot
  threadId: string
  item: number
  text: string
  action?: string
  answered?: boolean
}
export interface Entry extends AgendaItem {
  event: boolean
  bot?: Bot
  threadId?: string
  item?: number
  detail: string
  color?: string
  past?: boolean
  late?: boolean
  /** Where it comes from: its calendar or list, or the bot that said it. */
  origin?: string
}
export const filters = [['all', words.all], ['events', words.events], ['tasks', words.tasks]] as const
export type Filter = typeof filters[number][0]

const normal = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const fingerprint = ({ title, day, time, event }: Entry) => [event, normal(title) || title, day, event ? time : ''].join('|')
export const sourceName = (s: AgendaSource) => s.service === 'todoist' ? 'Todoist' : [s.name, s.service === 'apple-calendar' ? 'Apple Calendar' : 'Google Calendar'].join(' · ')
export const sourceLabel = (s: AgendaSource, bots: Bot[]) => [sourceName(s), bots.find(b => b.id === s.botId)?.name].filter(Boolean).join(' · ')

/** Both apps apply the same order, preview limits, and preference for authoritative records. */
export function assemble(bots: Bot[], rows: Update[], summary: DailySummary | null, plan: BriefingSettings, agenda: Agenda | undefined, day: string, tomorrow: string, clock: string, completed: string[] = []) {
  const evening = clock >= '18:00' && plan.tomorrow !== false
  const wanted = evening ? tomorrow : day
  const events: Entry[] = [], tasks: Entry[] = [], carry: Entry[] = []
  const needs: Point[] = [], news: Point[] = [], since: Point[] = []
  const seen = new Set(completed)
  const add = (entry: Entry) => {
    const { event, time, identity } = entry
    // Two real tasks can have the same title. Only use the title when matching a chat mention.
    const id = fingerprint(entry)
    if (identity ? seen.has(identity) : entry.bot && seen.has(id)) return
    if (identity) seen.add(identity)
    seen.add(id)
    if (event) {
      if (entry.day !== wanted) return
      entry.past = !evening && !!entry.time && (entry.end ? entry.end <= clock : entry.time < clock)
      events.push(entry)
    } else {
      entry.late = entry.day < day || (entry.day === day && !!time && time < clock)
      entry.detail = [entry.late ? t('Overdue') : time, entry.detail].filter(Boolean).join(' · ')
      if (evening && entry.day <= day) carry.push(entry)
      else if (entry.day <= wanted) tasks.push(entry)
    }
  }
  for (const row of agenda?.items ?? []) {
    const s = agenda?.sources.find(s => s.key === row.source)
    if (!s || plan.excluded?.includes(s.key) || !bots.some(b => b.id === s.botId && (!plan.bots || plan.bots.includes(b.id)))) continue
    add({ ...row, event: s.service !== 'todoist', color: s.color, title: row.title || t('Busy'), detail: [row.location, sourceName(s)].filter(Boolean).join(' · '), origin: sourceName(s) })
  }
  const sources = summary?.sources ?? []
  for (const row of rows) {
    const source = sources.find(s => s.threadId === row.threadId && !s.failed)
    const covered = source?.lines && row.at <= summary!.at && row.item === source.item
    if (row.kind === 'needs' || row.kind === 'read' || row.kind === 'failed') {
      const current = covered && source.lines?.find(line => line.kind === 'needs')
      needs.push({ ...row, text: current ? current.text : row.text })
    } else if (!covered) {
      const list = summary && row.at > summary.at ? since : news
      list.push({ ...row, action: undefined })
    }
  }
  for (const source of sources) {
    const bot = bots.find(b => b.id === source.botId)
    if (!bot || (plan.bots && !plan.bots.includes(bot.id))) continue
    const live = rows.find(row => row.threadId === source.threadId)
    const waiting = live && ['needs','failed','read'].includes(live.kind)
    if (source.answered && !waiting) needs.push({ bot, threadId: source.threadId, item: 0, text: words.done, answered: true })
    for (const line of source.lines ?? []) {
      const link = { bot, threadId: source.threadId, item: line.item }
      if (line.kind === 'event' || line.kind === 'task') {
        if (plan.chatTasks !== false && line.day) add({ ...link, source: bot.id, event: line.kind === 'event', day: line.day, time: line.time, end: line.end, title: line.text, detail: bot.name, origin: bot.name })
      } else if ((!waiting && source.flagAt === undefined) || (line.kind === 'news' && line.item !== source.item)) {
        const list = line.kind === 'needs' ? needs : news
        if (![...list, ...since].some(p => p.threadId === source.threadId && normal(p.text) === normal(line.text))) list.push({ ...link, text: line.text })
      }
    }
  }
  events.sort((a,b) => (a.time ?? '').localeCompare(b.time ?? ''))
  for (const list of [tasks, carry]) list.sort((a,b) => a.day.localeCompare(b.day) || (a.priority ?? 4) - (b.priority ?? 4) || (a.time ?? '99').localeCompare(b.time ?? '99'))
  const remaining = events.filter(e => !e.past)
  const counts = [
    events.length || carry.length ? t('{count, plural, one {# event} other {# events}}', { count: remaining.length }) : '',
    tasks.length ? t('{count, plural, one {# to-do} other {# to-dos}}', { count: tasks.length }) : '',
  ].filter(Boolean).join(' · ')
  return { events, tasks, carry, needs, news, since, counts, evening, wanted, clock,
    preview: [...remaining.slice(0, 2), ...tasks.slice(0, 2)], title: evening ? words.tomorrow : words.day,
    hasDay: !!(events.length || tasks.length || carry.length), nowLine: remaining.length < events.length && remaining.length > 0 }
}

/**
 * The bots that wait for their owner, as Today shows them first (a card each) and its tab counts
 * them: of the bots Today covers, as its owner chose them, and the hidden ones, which cannot be
 * chosen there and have nowhere else to say so. None while Today leaves requests out.
 */
export function useWaiting(): Waiting[] {
  const { listed, hidden } = useBotOrder()
  const plan = useStore((s) => s.settings.briefing) ?? fallback
  const threads = useStore((s) => s.threads)
  const browsers = useStore((s) => s.browsers)
  const queue = useStore((s) => s.queue)
  return useMemo(() => {
    if (!plan.topics.includes('attention')) return []
    const covered = listed.filter((b) => !plan.bots || plan.bots.includes(b.id))
    return waitingBots([...covered, ...hidden], { threads, browsers, queue })
  }, [listed, hidden, plan, threads, browsers, queue])
}

export function useBriefing(visible = true) {
  const { listed } = useBotOrder()
  const main = useStore((s) => s.bots[0])
  const plan = useStore((s) => s.settings.briefing) ?? fallback
  const supported = useStore((s) => !!s.defaults.briefing)
  const team = useStore((s) => s.defaults.briefing?.team !== undefined)
  const connected = useStore((s) => s.connected)
  const zone = useStore((s) => s.about.timeZone) || undefined
  const threads = useStore((s) => s.threads)
  const browsers = useStore((s) => s.browsers)
  const queue = useStore((s) => s.queue)
  const automations = useStore((s) => s.automations)
  const result = useStore((s) => s.briefing)
  const me = useMe()
  const name = greetingName(usePeople().find((person) => person.name === me)?.display ?? '', me)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  const rows = useMemo(() => dailyUpdates(listed, { threads, browsers, queue }, plan, now), [listed, threads, browsers, queue, plan, now])
  const runs = useMemo(() => dailyRuns(listed, automations, plan, now), [listed, automations, plan, now])
  // The bots that wait for their owner, shown first as cards of their own, with a yes when that is all one waits for.
  const waiting = useWaiting()
  const date = new Date(now)
  const day = date.toLocaleDateString('en-CA', { timeZone: zone })
  const tomorrow = new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10)
  const clock = date.toLocaleTimeString('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' })
  const hello = greeting(name, new Date(day + 'T' + clock))
  const summary = result && result.sources.every(s => listed.some(b => b.id === s.botId) && (!plan.bots || plan.bots.includes(s.botId))) ? result : null
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [completing, setCompleting] = useState<string>()
  const [completed, setCompleted] = useState<{ key: string; tasks: string[] }>()
  const [data, setData] = useState<{ key: string; agenda?: Agenda }>()
  const permissions = useStore(s => s.powerSettingsVersion)
  const database = useStore(s => s.database)
  // A read itself changes the connection status. Only a change in access should restart it.
  const access = listed.map(bot => [bot.id, ...bot.superpowers.filter(id => id === 'google-calendar' || id === 'apple-calendar' || id === 'todoist')
    .map(id => [id, permissions[bot.id + '/' + id]])]).sort()
  const key = JSON.stringify([database, plan.bots, plan.excluded, plan.tomorrow, access, day, clock >= '18:00'])
  const agenda = data?.key === key ? data.agenda : undefined
  const unavailable = data?.key === key && (!agenda || !!agenda.unavailable.length)
  useEffect(() => {
    if (!team || !visible || !connected) return
    let cancelled = false
    const load = async () => {
      const agenda = await api<Agenda>('GET', '/api/briefing/agenda').catch(() => undefined)
      if (!cancelled) setData({ key, agenda })
    }
    void load()
    const timer = setInterval(load, 5 * 60_000)
    return () => { cancelled = true; clearInterval(timer) }
  }, [key, refresh, connected, team, visible])
  const reload = () => { setError(''); setRefresh(r => r+1) }
  const complete = async (item: Entry) => {
    if (!item.ticket || completing || !connected) return
    setCompleting(item.ticket)
    setError('')
    try {
      await api('POST', '/api/briefing/complete', { ticket: item.ticket, confirmed: item.ask })
      setCompleted(old => ({ key, tasks: [...(old?.key === key ? old.tasks : []), fingerprint(item)] }))
      if (agenda) setData({ key, agenda: { ...agenda, items: agenda.items.filter(row => row.ticket !== item.ticket && (!item.identity || item.identity !== row.identity)) } })
    } catch { setError(words.taskFailed) }
    finally { setCompleting(undefined); setRefresh(r=>r+1) }
  }
  const generate = async (includeContext = false) => {
    reload()
    try { await api('POST', '/api/briefing', { team: team && includeContext }) }
    catch (e) { setError((e as Error).message) }
  }
  const { status, at } = summary ?? {}
  const model = assemble(listed, rows, summary, plan, agenda, day, tomorrow, clock, completed?.key === key ? completed.tasks : [])
  const line = useMemo(() => runMarks(listed, automations, plan, now, { wanted: model.wanted, today: day, zone }), [listed, automations, plan, now, model.wanted, day, zone])
  const hasPreview = hasBriefingInput(listed, threads, plan, now)
  const partial = summary?.sources.some(s => s.failed)
  const working = status === 'working'
  const fresh = !!(model.since.length || (at && rows.some(r => r.at > at)))
  const canGenerate = supported && connected && !working && (hasPreview || team && plan.topics.includes('replies') && listed.some(b => !plan.bots || plan.bots.includes(b.id)))
  const offerContext = team && !plan.team && plan.topics.includes('replies')
  const needsConsent = !team || (offerContext && (!summary || !hasPreview))
  const stamped = at && (summary?.sources.length || model.since.length) ? momentFromToday(at, now) : ''
  const note = error || (status === 'failed' ? words.failed : working ? words.generating : partial ? words.partial : '')
  const art = mood(Number(clock.slice(0,2)), working, model.needs.some(p => !p.answered), fresh)
  const [expanded, setExpanded] = useState(false)
  // A bot that waits has its card over the page already: it is not said again under Needs you.
  const carded = new Set(waiting.map((w) => w.bot.id))
  const sections = [
    { title: words.needs, points: model.needs.filter((p) => p.answered || !carded.has(p.bot.id)) },
    { title: at ? t('Since {time}', { time: stamped }) : words.live, points: model.since },
    { title: words.news, points: expanded ? model.news : model.news.slice(0,2), more: model.news.length > 2
      ? expanded ? words.hide : t('{count} more', { count: model.news.length-2 }) : '' },
  ].filter(s => s.points.length)
  const disclosure = team ? words.disclose : words.legacy(main?.name ?? '')
  return { main, listed, hello, runs, line, waiting, summary, connected, supported, team, plan, generate, canGenerate, needsConsent, offerContext, hasPreview,
    disclosure, note, art, sections, expanded, setExpanded, stamped, model, sources: agenda?.sources ?? [], unavailable,
    completing, complete, reload, date: date.toLocaleDateString(locale('en-GB'), { timeZone: zone, weekday: 'long', month: 'long', day: 'numeric' }) }
}

export type Briefing = ReturnType<typeof useBriefing>

/** Keep following visible bots until the person chooses a specific set. */
export function useBriefingForm(plan: BriefingSettings, bots: Bot[]) {
  const [draft, setDraft] = useState(plan)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const picked = bots.filter((b) => !draft.bots || draft.bots.includes(b.id)).map((b) => b.id)
  const change = (patch: Partial<BriefingSettings>) => setDraft((before) => ({ ...before, ...patch }))
  const toggle = <T,>(list: T[], key: T) => list.includes(key) ? list.filter((k) => k !== key) : [...list, key]
  const exclude = (key: string) => change({ excluded: toggle(draft.excluded ?? [], key) })
  const valid = !!picked.length && !!draft.topics.length && (draft.schedule === 'off' || (!!draft.time && draft.topics.some((topic) => topic !== 'automations')))
  const save = async (after: () => void) => {
    if (!valid || busy) return
    setBusy(true)
    try {
      await saveSettings({ briefing: { ...draft, time: draft.time || plan.time, bots: draft.bots === null ? null : picked } })
      after()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return {
    draft, change, exclude, picked, valid, busy, error, save,
    bot: (id: string) => change({ bots: toggle(picked, id) }),
    topic: (key: keyof typeof topics) => change({ topics: toggle(draft.topics, key) }),
  }
}
