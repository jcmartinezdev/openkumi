// The same Today on the computer and phone. Opening it does not open or mark any
// conversation read. Its links take the owner to the message, approval or run itself.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Automation, Bot, BriefingSettings } from '@openkumi/shared'
import { locale, t } from '@openkumi/shared/i18n'
import { attentionOf, type Standing } from './attention'
import { momentFromToday, onHome } from './automations'
import { useBotOrder } from './bots'
import { useMe, usePeople } from './channels'
import { reportPreview } from './reports'
import { api, saveSettings, useStore } from './store'
import { greeting, greetingName } from './today'

/** Older servers still have a live overview. Only servers advertising the setting can save it or summarize. */
const fallback: BriefingSettings = { bots: null, topics: ['attention', 'replies', 'automations'], schedule: 'daily', time: '07:00', focus: '' }
export const topics = { attention: t('Requests and alerts'), replies: t('Recent replies'), automations: t('Upcoming and missed runs') }
export const repeats: readonly [BriefingSettings['schedule'], string][] = [['off', t('No schedule')], ['daily', t('Every day')], ['weekdays', t('Weekdays')]]
export const words = {
  title: t('Daily briefing'),
  customize: t('Customize briefing'),
  listen: t('Listen'),
  stop: t('Stop listening'),
  spoken: t('Spoken briefing'),
  automatic: t('Read aloud the first time I open Today each day on this device.'),
  speechError: t('Could not read the briefing aloud on this device.'),
  sources: t('Include updates from'),
  topics: t('Topics'),
  schedule: t('AI summary'),
  focus: t('What should the summary focus on?'),
  example: t('For example, meetings, travel and deadlines'),
  generate: t('Summarize now'),
  clears: t('Changing the bots, topics or focus clears today’s summary. Select Summarize now to replace it.'),
  generating: t('Preparing your summary…'),
  failed: t('Could not prepare the summary. Check the main assistant’s model and try again.'),
  select: t('Choose at least one bot and one topic. Scheduled summaries need requests or replies.'),
  live: t('Latest updates'),
  time: t('Briefing time'),
  empty: t('You’re all caught up. New updates from your bots will appear here.'),
  noReplies: t('No recent replies or requests to summarize.'),
  disclose: (name: string) => t('Summaries use {name}’s AI provider and may count toward your usage. We send your focus, selected requests and the latest reply previews from the past 24 hours. Tools and web search are off.', { name }),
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

export function overview(rows: Update[], runs = 0) {
  const waiting = rows.filter((row) => row.kind === 'needs')
  const news = rows.filter((row) => row.kind !== 'needs')
  const sentences: string[] = []
  if (waiting.length === 1) sentences.push(t('{bot} needs you', { bot: waiting[0].bot.name }) + '.')
  else if (waiting.length) sentences.push(t('{count, plural, one {# bot is waiting for you.} other {# bots are waiting for you.}}', { count: waiting.length }))
  const count = news.length + runs
  if (news.length === 1 && !runs) sentences.push(t('{bot} has an update.', { bot: news[0].bot.name }))
  else if (count) sentences.push(t('{count, plural, one {# update from your bots.} other {# updates from your bots.}}', { count }))
  return sentences.join(' ') || words.empty
}

export function useBriefing() {
  const { listed } = useBotOrder()
  const main = useStore((s) => s.bots[0])
  const plan = useStore((s) => s.settings.briefing) ?? fallback
  const supported = useStore((s) => !!s.defaults.briefing)
  const connected = useStore((s) => s.connected)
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
  const date = new Date(now)
  const hello = greeting(name, date)
  const summary = result && result.at >= now - day && result.sources.every((s) => listed.some((b) => b.id === s.botId) && (!plan.bots || plan.bots.includes(s.botId))) ? result : null
  const lead = summary?.text || overview(rows, runs.length)
  // Read new or outstanding items even after a scheduled summary has been prepared.
  const unspoken = rows.filter((row) => !summary?.text || !summary.sources.some((source) =>
    source.threadId === row.threadId && source.item === row.item && row.at <= summary.at,
  ))
  const speech = [hello, lead, ...unspoken.map((row) => row.bot.name + '. ' + row.text), ...runs.map((run) => run.automation.title + ', ' + run.when)].join('\n')
  const [error, setError] = useState('')
  const generate = async () => {
    setError('')
    try {
      await api('POST', '/api/briefing')
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const status = summary?.status
  const hasPreview = useMemo(() => hasBriefingInput(listed, threads, plan, now), [listed, threads, plan, now])
  const note = error || (status === 'failed' ? words.failed : status === 'working' ? words.generating : status === 'empty' && !hasPreview ? words.noReplies : '')
  const canGenerate = supported && connected && status !== 'working' && hasPreview
  return { main, listed, rows, runs, lead, summary, connected, supported, plan, generate, canGenerate, note, now, hello, date: date.toLocaleDateString(locale('en-GB'), { weekday: 'long', month: 'long', day: 'numeric' }), speech }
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
    draft, change, picked, valid, busy, error, save,
    bot: (id: string) => change({ bots: toggle(picked, id) }),
    topic: (key: keyof typeof topics) => change({ topics: toggle(draft.topics, key) }),
  }
}

/** Reading private messages aloud is a device choice, scoped to this person's database.
 * The stored value is the last day read, or an empty string when automatic playback is off. */
export interface Reader {
  get(key: string): Promise<string | null>
  put(key: string, value: string): Promise<void>
  speak(text: string, end: (failed?: boolean) => void): () => void
}

export function useReading(reader: Reader, text: string, visible: boolean) {
  const database = useStore((s) => s.database)
  const ready = useStore((s) => s.connected && !s.syncing && !s.call)
  const key = 'openkumi.briefing.' + database
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState(false)
  const [last, setLast] = useState<string | null>()
  // The setting can be edited during a call or while the view is covered.
  useEffect(() => {
    if (!database) return
    let gone = false
    reader.get(key).then((value) => {
      if (!gone) setLast(value)
    }).catch(() => { if (!gone) setError(true) })
    return () => { gone = true }
  }, [reader, key, database])

  const remember = (value: string) => {
    setLast(value)
    void reader.put(key, value).catch(() => {
      // Do not restart automatic playback if recording completion failed.
      if (!!value !== !!last) setLast(last)
      setError(true)
    })
  }
  const current = useRef<(() => void) | null>(null)
  const stop = () => current.current?.()
  const play = () => {
    if (!text || !visible || !ready || current.current) return
    const today = new Date().toDateString()
    setError(false)
    setPlaying(true)
    const done = (failed = false) => {
      if (current.current !== cancel) return
      current.current = null
      setPlaying(false)
      setError(failed)
      // Stopping deliberately counts as heard. A speech error can retry on the next visit.
      if (!failed && last && last !== today) remember(today)
    }
    let cancel: () => void
    try {
      const halt = reader.speak(text, (failed) => queueMicrotask(() => done(failed)))
      cancel = () => { done(); halt() }
      current.current = cancel
    } catch {
      setError(true)
      setPlaying(false)
    }
  }
  const latest = useRef(play)
  latest.current = play
  useEffect(() => {
    if (!visible || !ready || !database) return
    if (last && last !== new Date().toDateString()) latest.current()
    return stop
  }, [visible, ready, database, last])
  const auto = last === undefined ? undefined : !!last
  const automatic = (on: boolean) => remember(on ? new Date().toDateString() : '')
  return { playing, ready, toggle: playing ? stop : play, auto, automatic, error }
}
