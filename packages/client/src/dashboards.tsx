// What both apps share of dashboards: their words, what a bot can read, the starters, a dashboard
// being set up (the builder) and one being looked at. Each app draws them its own way:
// apps/web/src/Dashboards.tsx on the computer, apps/mobile/app/dashboards/ on the phone.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Dashboard, DashboardDetail, DashboardDraft, DashboardPreview, DashboardSource, DashboardSpec, DashboardSummary, FeedNumbers, Sample, Widget } from '@openkumi/shared'
import { api, useStore, stateNow } from './store'
import { locale, msg, t, tx } from './i18n'
import { useSecrets } from './secrets'

export const boardName = () => t('Dashboards')
/** A bot's draft on a chat card is opened as `draft-<its item>`. */
export const draftItemOf = (id?: string) => (id && /^draft-\d+$/.test(id) ? Number(id.slice(6)) : undefined)
export type Points = DashboardDetail['history'][string]
const root = '/api/dashboards'
const endpoint = (id: string) => root + '/' + encodeURIComponent(id)
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

// ---- words

/** The sources in the order they are offered. */
export const SOURCES: DashboardSource[] = ['runs', 'tokens', 'report', 'json', 'posthog', 'sentry', 'linear']
const NAMES: Record<DashboardSource, string> = {
  runs: msg('Automation runs'),
  tokens: msg('Tokens'),
  json: msg('A number from the web'),
  report: msg('Bot report'),
  posthog: 'PostHog',
  sentry: 'Sentry',
  linear: 'Linear',
}
const ABOUT: Record<DashboardSource, string> = {
  runs: msg('How many started · 24h'),
  tokens: msg('In and out, per hour'),
  json: msg('A price, a rate, any public JSON feed'),
  report: msg('A number from a JSON report in the bot’s files'),
  posthog: msg('How often an event happened · 24h'),
  sentry: msg('Error events in the last hour'),
  linear: msg('A team’s open issues'),
}
export const sourceName = (source: DashboardSource) => t(NAMES[source])
export const sourceAbout = (source: DashboardSource) => t(ABOUT[source])
/** What a widget shows, under its title. */
export const widgetLabel = (w: Widget) =>
  ({
    runs: t('Automation runs · 24h'),
    tokens: t('Tokens · 24 hourly buckets'),
    linear: w.account ? t('Open issues · latest 20') : t('Recent issues · latest 20'),
    posthog: w.field + ' · 24h',
    sentry: t('Error events · 1h'),
    json: w.field,
    report: w.field.startsWith('kpi:') ? w.field.slice(4) : w.field,
  })[w.source]
/** How often each widget can be read, in minutes. 1440 is once a day, at 09:00. */
export const EVERY = [15, 30, 60, 1440] as const
export const frequency = (v: number) => (v === 1440 ? t('Daily at 09:00') : v === 60 ? t('Hourly') : t('Every {n} min', { n: v }))
/** The short words for the choice of how often. */
export const everyShort = (v: number) => (v === 1440 ? t('Daily') : v === 60 ? t('Hourly') : t('{n} min', { n: v }))
export const CHARTS = ['number', 'line', 'bars'] as const
export const chartName = (chart: Widget['chart']) => ({ number: t('Number'), line: t('Line'), bars: t('Bars'), list: t('List') })[chart]
export const num = (v: number) => v.toLocaleString(locale(), { maximumFractionDigits: 4 })
/** A reading as a report wrote it: 15.3k, 3.2%, 65 s; any other as a number. */
export const shown = (sample: Sample) => {
  const unit = sample.report?.unit
  if (unit === 'k') return num(sample.value / 1000) + 'k'
  return num(sample.value) + (unit === 's' ? ' s' : (unit ?? ''))
}
/** A number made short for a small tile: 250,290 is 250K. */
export const short = (v: number) => (Math.abs(v) >= 10000 ? v.toLocaleString(locale(), { notation: 'compact', maximumFractionDigits: 1 }) : num(v))
/** A time today, or a day and time. */
export function when(at?: number) {
  if (!at) return '—'
  const d = new Date(at)
  return new Date().toDateString() === d.toDateString()
    ? d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleString(locale(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}
/** Whether, and when, a dashboard asks the bot's model anything. */
export const modelUse = (spec: Pick<DashboardSpec, 'mode' | 'commentary'>) =>
  spec.commentary ? t('Model after each refresh') : spec.mode === 'investigate' ? t('Model on each crossing') : t('No model')
/** The alert as a line: “Runs at or above 10”. */
export function alertLine(spec: DashboardSpec) {
  const w = spec.rule && spec.mode !== 'monitor' && spec.widgets.find((x) => x.id === spec.rule!.widget)
  if (!w) return ''
  return spec.rule!.below
    ? t('{widget} below {threshold}', { widget: w.title, threshold: num(spec.rule!.threshold) })
    : t('{widget} at or above {threshold}', { widget: w.title, threshold: num(spec.rule!.threshold) })
}
/** What a list says of a dashboard, beyond its number: only what is worth saying. */
export function mark(d: DashboardSummary): { text: string; tone: 'alert' | 'error' | 'quiet' } | undefined {
  if (d.status === 'archived') return { text: t('Archived'), tone: 'quiet' }
  if (d.notice) return { text: t('Alert'), tone: 'alert' }
  if (d.stale) return { text: t('Check access'), tone: 'error' }
  if (d.status === 'paused') return { text: t('Paused'), tone: 'quiet' }
}

/** Where a value sits between the smallest and largest, from 0 to 1, for a small chart drawn anywhere. */
export function spark(values: number[]) {
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  return values.map((v) => (hi === lo ? 0.5 : (v - lo) / (hi - lo)))
}

// Position by elapsed time. Leave gaps for failures and host sleep. Retain the extrema
// of each group when fitting thirty days of frequent checks on a small screen.
export function plot(points: Points, bars: boolean, every: number) {
  const values = points.flatMap((p) => (p.value === null ? [] : [p.value]))
  if (!values.length) return []
  const lo = bars ? Math.min(0, ...values) : Math.min(...values)
  const hi = bars ? Math.max(0, ...values) : Math.max(...values)
  const y = (v: number) => (hi === lo ? 50 : 94 - 88 * ((v - lo) / (hi - lo)))
  const start = points[0].at
  const duration = points[points.length - 1].at - start || 1
  const step = Math.max(1, Math.ceil(points.length / (bars ? 42 : 90)))
  let last = -1
  const dots = []
  for (let i = 0; i < points.length; i += step) {
    const indices = points.slice(i, i + step).flatMap((p, j) => (p.value === null ? [] : [i + j]))
    if (!indices.length) continue
    const min = indices.reduce((a, b) => (points[a].value! <= points[b].value! ? a : b))
    const max = indices.reduce((a, b) => (points[a].value! >= points[b].value! ? a : b))
    const end = indices[indices.length - 1]
    for (const j of bars ? [end] : [...new Set([indices[0], min, max, end])].sort((a, b) => a - b)) {
      const point = points[j]
      let gap = last < 0
      for (let k = last + 1; k <= j && !gap; k++) gap = points[k].value === null || points[k].at - points[k - 1].at > every * 90000
      dots.push({ x: 4 + 312 * ((point.at - start) / duration), y: y(point.value!), base: y(0), gap, point })
      last = j
    }
  }
  return dots
}

// ---- the list

/** A person's dashboards (or one bot's): pinned first, then by bot, newest first. */
export function useBoards(bot?: string) {
  const boards = useStore((s) => s.dashboards)
  const bots = useStore((s) => s.bots)
  return useMemo(() => {
    if (!boards) return undefined
    const order = new Map(bots.map((b, i) => [b.id, i]))
    const mine = boards.filter((d) => (!bot || d.botId === bot) && order.has(d.botId))
    const sorted = [...mine].sort((a, b) => order.get(a.botId)! - order.get(b.botId)! || b.updated - a.updated)
    const live = sorted.filter((d) => d.status !== 'archived')
    return {
      pinned: live.filter((d) => d.pinned),
      others: live.filter((d) => !d.pinned),
      archived: sorted.filter((d) => d.status === 'archived'),
      alerts: live.filter((d) => d.notice),
      all: mine,
    }
  }, [boards, bots, bot])
}

// ---- what a bot can read

/**
 * What a source needs before a bot can read it: nothing, a link (a public feed), a key in the bot's
 * vault (Sentry), or its superpower switched on (PostHog), or signed in again.
 */
export type Need = 'ready' | 'link' | 'key' | 'activate' | 'sign-in'
/** The superpower a source is read through, where it is. Linear can also be read with a key. */
export const POWER: Partial<Record<DashboardSource, string>> = { posthog: 'posthog', linear: 'linear' }
export const KEY_SITE: Partial<Record<DashboardSource, string>> = { sentry: 'sentry.io', linear: 'api.linear.app' }

export function useReadiness(botId: string) {
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  const status = useStore((s) => s.superpowerStatus[botId])
  const { data: vault } = useSecrets(botId)
  return useMemo(() => {
    const keys = (source: DashboardSource) => {
      const site = source === 'posthog' ? undefined : KEY_SITE[source]
      return site ? (vault?.secrets ?? []).filter((k) => !k.user && k.sites.includes(site)).map((k) => k.name) : []
    }
    const power = (id: string): Need =>
      !bot?.superpowers.includes(id) ? 'activate' : status?.[id]?.state === 'needs-login' || status?.[id]?.state === 'error' ? 'sign-in' : 'ready'
    const need = (source: DashboardSource): Need => {
      if (source === 'runs' || source === 'tokens' || source === 'report') return 'ready'
      if (source === 'json') return 'link'
      if (source === 'posthog') return power('posthog')
      if (source === 'sentry') return keys('sentry').length ? 'ready' : 'key'
      const linear = power('linear')
      return linear === 'ready' || keys('linear').length ? 'ready' : linear
    }
    // The key a new widget starts with: Sentry's always, Linear's only when its superpower is not there to read with.
    const keysFor = (source: DashboardSource) => (source === 'linear' && power('linear') === 'ready' ? [] : keys(source))
    return { need, keys, keysFor, linearConnected: power('linear') === 'ready' }
  }, [bot, status, vault])
}
/** The words for what a source needs, on a chip beside it. */
export function needWords(need: Need, source: DashboardSource) {
  if (need === 'ready') return t('Ready')
  if (need === 'link') return t('Paste a link')
  if (need === 'key') return t('Needs a key')
  if (need === 'sign-in') return t('Sign in again')
  return t('Activate {name}', { name: sourceName(source) })
}

// ---- starters

export interface Starter {
  id: string
  title: string
  about: string
  /** The source that decides whether it is ready. */
  source: DashboardSource
}
export const STARTERS: { id: string; title: string; about: string; source: DashboardSource }[] = [
  { id: 'activity', title: msg('Bot activity'), about: msg('Automation runs and tokens'), source: 'runs' },
  { id: 'web', title: msg('A number from the web'), about: msg('A price, a rate, any public feed'), source: 'json' },
  { id: 'posthog', title: msg('PostHog event'), about: msg('How often an event happened'), source: 'posthog' },
  { id: 'sentry', title: msg('Sentry errors'), about: msg('Error events in the last hour'), source: 'sentry' },
  { id: 'linear', title: msg('Linear issues'), about: msg('A team’s open issues'), source: 'linear' },
]
export const starterTitle = (s: (typeof STARTERS)[number]) => t(s.title)
export const starterAbout = (s: (typeof STARTERS)[number]) => t(s.about)

let made = 0
/** A widget of a source, as it starts: titled after its source, read hourly. */
export function widgetOf(source: DashboardSource, keys: string[] = []): Widget {
  return {
    id: 'w' + Date.now().toString(36) + (made++).toString(36),
    title: source === 'json' || source === 'report' ? '' : sourceName(source),
    source,
    target: '',
    field: '',
    // Sentry is read with a key; Linear with its superpower, unless keys are given because it is not there.
    account: source === 'sentry' || source === 'linear' ? (keys[0] ?? '') : '',
    region: 'us',
    every: source === 'json' ? 1440 : source === 'sentry' ? 15 : 60,
    chart: source === 'linear' ? 'list' : source === 'runs' || source === 'sentry' ? 'bars' : 'line',
  }
}
const empty = (): DashboardSpec => ({ title: '', widgets: [], mode: 'monitor', commentary: false })
/** A starter's dashboard, and the widget still to be set up (opened first), if any. */
export function fromStarter(id: string, keys: (s: DashboardSource) => string[]): { spec: DashboardSpec; open?: string } {
  if (id === 'activity') return { spec: { ...empty(), title: t('Bot activity'), widgets: [widgetOf('runs'), widgetOf('tokens')] } }
  const starter = STARTERS.find((s) => s.id === id)
  if (!starter) return { spec: empty() }
  const w = widgetOf(starter.source, keys(starter.source))
  return { spec: { ...empty(), title: t(starter.title), widgets: [w] }, open: w.id }
}

/** Whether a widget has all it needs to be read. */
export function complete(w: Widget) {
  if (!w.title.trim()) return false
  if (w.source === 'json') return /^https:\/\/\S+$/.test(w.target) && !!w.field
  if (w.source === 'report') return /^files\/.+\.json$/.test(w.target) && !!w.field
  if (w.source === 'posthog') return !!w.field.trim() && (!w.account || /^\d+$/.test(w.target))
  if (w.source === 'sentry') return !!w.account && /^\d+$/.test(w.target) && !!w.field.trim()
  if (w.source === 'linear') return !!w.target.trim()
  return true
}
/** What a widget reads, so a change of only its title or chart does not read it again. */
const readKey = (w: Widget, view?: DashboardSpec['view']) =>
  JSON.stringify([w.source, w.target, w.field, w.account, w.region, view?.table?.widget === w.id ? view.table : null])

/** Only presentation data crosses into the isolated page. Never give it the spec or source settings. */
export function dashboardHtml(
  spec: DashboardSpec,
  readings: Record<string, { latest?: Sample; error?: string; binding?: string }>,
  board?: Pick<DashboardDetail, 'spec' | 'history'>,
  rows: Dashboard['table'] = [],
) {
  if (!spec.view) return
  const widgets = spec.view.ids.map((id) => {
    const widget = spec.widgets.find((w) => w.id === id)!
    const { latest, error, binding = widget.binding } = readings[id] ?? {}
    const saved = board?.spec.widgets.find((w) => w.id === id)
    return {
      title: widget.title,
      value: latest?.value ?? null,
      display: latest ? shown(latest) : '—',
      at: latest?.at ?? null,
      stale: !!error,
      // Changing a source clears its history on save. Preview the same reset.
      history: saved && saved.binding === binding && readKey(saved) === readKey(widget) ? board?.history[id] ?? [] : [],
    }
  })
  // A report cell can contain closing tags. Keep it data even inside a script element.
  const data = JSON.stringify({ widgets, rows }).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
  return '<script>window.dashboard=' + data + '</script>' + spec.view.html
}

/** Apply only the design. Keep the saved sources, ids, order, thresholds and check intervals. */
export function withDesign(board: Dashboard, draft: DashboardSpec): DashboardSpec | undefined {
  const view = draft.view
  if (!view || board.status === 'archived' || board.title !== draft.title) return
  const ids = new Map<string, string>()
  for (const w of draft.widgets) {
    const matches = board.spec.widgets.filter((old) => readKey(old) === readKey(w))
    if (matches.length !== 1) return
    ids.set(w.id, matches[0].id)
  }
  if (new Set(ids.values()).size !== ids.size) return
  const table = view.table && { ...view.table, widget: ids.get(view.table.widget)! }
  return { ...board.spec, view: { html: view.html, ids: view.ids.map((id) => ids.get(id)!), table } }
}

// ---- the builder

export interface Reading {
  key: string
  reading: boolean
  sample?: Sample
  binding?: string
  table?: Dashboard['table']
  error?: string
}
export type Alert = { widget: string; below: boolean; threshold: number; investigate: boolean }

/**
 * A dashboard being set up or changed, on one screen that already looks like it: each widget is read
 * once as soon as it can be (with no model and no alert), so it shows its real number. Saving reads
 * them all again, and that reading is the first point of each history.
 */
export function useBuilder({ bot, board, start, draftItem }: { bot: string; board?: DashboardDetail; start?: { spec?: DashboardSpec }; draftItem?: number }) {
  const connected = useStore((s) => s.connected)
  const [spec, setSpec] = useState<DashboardSpec>(() => start?.spec ?? board?.spec ?? empty())
  // The revision the changes are made to: a change saved meanwhile elsewhere makes saving refuse, not overwrite it.
  const [revision] = useState(board?.revision)
  // A saved dashboard's widgets show what they last read; one that failed is read again, since the
  // owner may have come to fix its account.
  const [readings, setReadings] = useState<Record<string, Reading>>(() =>
    Object.fromEntries(
      (board?.spec.widgets ?? []).flatMap((w) => {
        const r = board!.readings[w.id]
        // Preview the same fresh reports we will save with the design.
        if (w.source === 'report' && spec.view?.ids.includes(w.id)) return []
        return r?.latest && !r.error ? [[w.id, { key: readKey(w), reading: false, sample: r.latest }]] : []
      }),
    ),
  )
  const [busy, setBusy] = useState<'draft' | 'save'>()
  const [error, setError] = useState('')
  /** The words a draft was made from, and what was there before it, for Undo. */
  const [drafted, setDrafted] = useState<{ prompt: string; before: DashboardSpec }>()
  const asking = useRef(new Set<string>())

  // Read each widget that can be read and has not been read as it is now.
  useEffect(() => {
    if (!connected) return
    for (const w of spec.widgets) {
      const key = readKey(w, spec.view)
      const known = readings[w.id]
      if (!complete(w) || known?.key === key || asking.current.has(w.id + key)) continue
      asking.current.add(w.id + key)
      setReadings((r) => ({ ...r, [w.id]: { key, reading: true } }))
      const view = spec.view?.table?.widget === w.id ? { ...spec.view, ids: [w.id] } : undefined
      api<DashboardPreview>('POST', root + '/preview', {
        botId: bot,
        spec: { title: spec.title.trim() || w.title, widgets: [w], mode: 'monitor', commentary: false, view },
      })
        .then(
          (p) => setReadings((r) => (r[w.id]?.key === key ? { ...r, [w.id]: { key, reading: false, sample: p.readings[w.id], binding: p.spec.widgets[0].binding, table: p.table } } : r)),
          (e) => setReadings((r) => (r[w.id]?.key === key ? { ...r, [w.id]: { key, reading: false, error: message(e).replace(/^.*? · /, '') } } : r)),
        )
        .finally(() => asking.current.delete(w.id + key))
    }
  }, [spec.widgets, connected, bot, readings, spec.title, spec.view])

  const widgets = spec.widgets
  const change = (next: DashboardSpec) => {
    setError('')
    setSpec(next)
  }
  const alert: Alert | undefined =
    spec.mode !== 'monitor' && spec.rule ? { ...spec.rule, investigate: spec.mode === 'investigate' } : undefined
  const numeric = widgets.filter((w) => w.source !== 'linear')
  const ready = !!widgets.length && widgets.every((w) => complete(w) && readings[w.id]?.sample && readings[w.id].key === readKey(w, spec.view))
  const html = ready && spec.view ? dashboardHtml(
    spec, Object.fromEntries(widgets.map((w) => [w.id, { latest: readings[w.id].sample, binding: readings[w.id].binding }])),
    board, spec.view.table ? readings[spec.view.table.widget]?.table : undefined,
  ) : undefined
  return {
    spec,
    html,
    readings,
    removeDesign: () => change({ ...spec, view: undefined }),
    busy,
    error,
    drafted,
    alert,
    numeric,
    ready,
    setTitle: (title: string) => change({ ...spec, title }),
    add: (w: Widget) => change({ ...spec, widgets: [...widgets, w].slice(0, 8) }),
    update: (w: Widget) => {
      // Done on a widget whose read failed reads it again, as it is.
      if (readings[w.id]?.error) setReadings(({ [w.id]: _, ...rest }) => rest)
      change({ ...spec, widgets: widgets.map((x) => (x.id === w.id ? w : x)) })
    },
    remove: (id: string) => {
      const rest = widgets.filter((w) => w.id !== id)
      change({ ...spec, view: spec.view?.ids.includes(id) ? undefined : spec.view, widgets: rest, ...(spec.rule?.widget === id ? { mode: 'monitor', rule: undefined } : {}) })
    },
    move: (from: number, to: number) => {
      const next = [...widgets]
      next.splice(to, 0, ...next.splice(from, 1))
      change({ ...spec, widgets: next })
    },
    setAlert: (a: Alert | undefined) =>
      change(a ? { ...spec, mode: a.investigate ? 'investigate' : 'alert', rule: { widget: a.widget, below: a.below, threshold: a.threshold } } : { ...spec, mode: 'monitor', rule: undefined }),
    setCommentary: (commentary: boolean) => change({ ...spec, commentary }),
    /** The bot's model drafts the dashboard from what to track; accounts are left to the owner. */
    async draft(prompt: string) {
      if (busy || !prompt.trim()) return
      setBusy('draft')
      setError('')
      try {
        const proposal = await api<DashboardSpec>('POST', root + '/propose', {
          botId: bot,
          id: board?.id,
          revision,
          prompt: prompt.trim(),
          spec: { ...spec, title: spec.title.trim() || '-' },
        })
        // Sentry is read with a key; one the bot has is chosen for it.
        setDrafted({ prompt: prompt.trim(), before: spec })
        setSpec(proposal)
      } catch (e) {
        setError(message(e))
      } finally {
        setBusy(undefined)
      }
    },
    undo() {
      if (!drafted) return
      setSpec(drafted.before)
      setDrafted(undefined)
    },
    /** Read every source once more and keep the dashboard. Resolves to its id. */
    async save(): Promise<string | undefined> {
      if (busy) return
      setBusy('save')
      setError('')
      const database = stateNow().database
      try {
        const title = spec.title.trim() || widgets[0]?.title || t('Dashboard')
        // A bot's draft is saved under the id its chat card keeps, so the card then opens it.
        const preview = await api<DashboardPreview>('POST', root + '/preview', { botId: bot, id: board?.id, revision, draftItem: board && !spec.view ? undefined : draftItem, spec: { ...spec, title } })
        const saved = await api<{ id: string }>('POST', root, { ticket: preview.ticket })
        return stateNow().database === database ? saved.id : undefined
      } catch (e) {
        setError(message(e))
      } finally {
        setBusy(undefined)
      }
    },
  }
}
export type Builder = ReturnType<typeof useBuilder>

/** The numbers in a public feed, read once its address looks whole, to choose the one a widget shows. */
export function useFeed(address: string) {
  const [state, setState] = useState<{ address: string; feed?: FeedNumbers; error?: string; loading: boolean }>({ address: '', loading: false })
  useEffect(() => {
    const url = address.trim()
    if (!/^https:\/\/[^/\s]+\.[^/\s]+/.test(url)) return setState({ address: url, loading: false })
    let current = true
    setState({ address: url, loading: true })
    const timer = setTimeout(() => {
      api<FeedNumbers>('POST', root + '/fields', { url })
        .then(
          (feed) => current && setState({ address: url, feed, loading: false }),
          (e) => current && setState({ address: url, error: message(e), loading: false }),
        )
    }, 500)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [address])
  return state
}

// ---- a bot's draft, on its chat card

/** A bot's draft in its chat, for the builder to open; the bot is the conversation's. */
export function useDraft(item?: number) {
  const connected = useStore((s) => s.connected)
  const [draft, setDraft] = useState<DashboardDraft & { botId: string; item: number }>()
  const [error, setError] = useState('')
  useEffect(() => {
    if (!connected || !item) return
    let current = true
    api<DashboardDraft & { botId: string }>('GET', root + '/drafts/' + item).then(
      (d) => current && (setDraft({ ...d, item }), setError('')),
      (e) => current && setError(message(e)),
    )
    return () => {
      current = false
    }
  }, [item, connected])
  const saved = useStore((s) => (draft ? s.dashboards?.find((d) => d.id === draft.dashboardId) : undefined))
  const list = useStore((s) => s.dashboards)
  const matches = draft?.spec.view && !saved ? list?.filter((d) => d.botId === draft.botId && d.title === draft.spec.title && d.status !== 'archived') : []
  const { d } = useBoard(matches?.length === 1 ? matches[0].id : undefined)
  const design = d && draft && withDesign(d, draft.spec)
  // Freeze the version the owner chose to review. A concurrent edit must fail the revision check.
  const [chosen, choose] = useState<{ item: number; board: DashboardDetail; spec: DashboardSpec }>()
  const upgrade = chosen && chosen.item === item ? chosen : undefined
  return {
    draft: draft && draft.item === item ? { ...draft, spec: upgrade?.spec ?? draft.spec } : undefined,
    saved, error, board: upgrade?.board,
    apply: !upgrade && d && design && item ? () => choose({ item, board: d, spec: design }) : undefined,
  }
}

/** Once saved on any device, the same chat card opens the board, including after a rename. */
export function useDashboardCard(item: number, draft: DashboardDraft) {
  const saved = useStore((s) => s.dashboards?.find((d) => d.id === draft.dashboardId))
  const widgets = draft.spec.widgets
  const metrics = saved
    ? []
    : widgets.flatMap((w) => {
        const reading = draft.readings?.[w.id]
        return reading ? [{ id: w.id, title: w.title, value: shown(reading) }] : []
      })
  const commonReport = metrics.length && widgets.every((w) => w.source === 'report' && w.target === widgets[0].target)
  return {
    id: saved?.id ?? 'draft-' + item,
    title: saved?.title ?? draft.spec.title,
    detail: saved
      ? (saved.notice?.body ?? mark(saved)?.text ?? t('Saved in Dashboards'))
      : commonReport
        ? [t('Bot report'), draft.readings?.[widgets[0].id]?.report?.file, widgets.every((w) => w.every === widgets[0].every) && frequency(widgets[0].every)].filter(Boolean).join(' · ')
        : widgets.filter((w) => !draft.readings?.[w.id]).map((w) => w.title).join(' · '),
    metrics,
    action: saved ? t('Open dashboard') : t('Review dashboard'),
  }
}

// ---- a dashboard, opened

/** One dashboard with its history, fetched again when it changes, and what can be done with it. */
export function useBoard(id?: string) {
  const database = useStore((s) => s.database)
  const connected = useStore((s) => s.connected)
  const summary = useStore((s) => s.dashboards?.find((d) => d.id === id))
  const [detail, setDetail] = useState<DashboardDetail>()
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [working, setWorking] = useState(false)
  useEffect(() => {
    if (!connected || !id) return
    let current = true
    api<DashboardDetail>('GET', endpoint(id)).then(
      (d) => current && (setDetail(d), setError('')),
      (e) => current && setError(message(e)),
    )
    return () => {
      current = false
    }
  }, [id, summary?.updated, database, connected, reload])
  const d = detail?.id === id ? detail : undefined
  async function act(work: () => Promise<unknown>) {
    if (working || !connected) return
    setWorking(true)
    setError('')
    try {
      await work()
      if (stateNow().database === database) setReload((n) => n + 1)
    } catch (e) {
      setError(message(e))
    } finally {
      setWorking(false)
    }
  }
  const request = (action: string, incident?: string) => api('PATCH', endpoint(id!), { revision: d!.revision, action, incident })
  return {
    d,
    html: useMemo(() => d && !d.tableError ? dashboardHtml(d.spec, d.readings, d, d.table) : undefined, [d]),
    summary,
    error,
    busy: working || !connected,
    retry: () => setReload((n) => n + 1),
    refresh: () => act(() => api('POST', endpoint(id!) + '/refresh')),
    pause: () => act(() => request('paused')),
    resume: () => act(() => request('active')),
    restore: () => act(() => request('paused')),
    pin: () => act(() => request('pin')),
    archive: () => act(() => request('archived')),
    dismiss: () => act(() => request('dismiss', d?.notice?.id)),
    investigate: () => act(() => api('POST', endpoint(id!) + '/investigate', { revision: d!.revision, incident: d!.incident!.id })),
    review: (issue: { title: string; description: string; draftId: string; incident: string; revision: number }, approve: boolean) =>
      act(() => api('POST', endpoint(id!) + '/review', { ...issue, approve })),
  }
}
export type Board = ReturnType<typeof useBoard>

/** Whether an alert can be looked into, and an issue reviewed, from the dashboard as it is. */
export function incidentState(d: DashboardDetail) {
  const { rule } = d.spec
  const staleMetric = !rule || !!d.readings[rule.widget]?.error
  const incident = d.incident
  return {
    incident,
    canInvestigate: !!incident && d.status === 'active' && !incident.action && !incident.draft && !staleMetric,
    canApprove: !!incident?.draft && !staleMetric && !d.readings[incident.draft.widget]?.error,
    linear: incident?.draft && d.spec.widgets.find((w) => w.id === incident.draft!.widget),
  }
}
/** The words for how a widget's source is read now: when it was tried, when it worked, when it is next. */
export function sourceLines(d: DashboardDetail, w: Widget) {
  const r = d.readings[w.id]
  return {
    what: [w.account, w.target, widgetLabel(w)].filter(Boolean).join(' · '),
    times: [frequency(w.every), t('Last attempt {time}', { time: when(r?.attempted) }), t('Last success {time}', { time: when(r?.latest?.at) })].join(' · '),
    next: d.status === 'active' && r ? t('Next check {time}', { time: when(r.next) }) : '',
    error: r?.error,
  }
}
export const dismissWord = () => tx('dashboard', 'Dismiss')
export const pauseWord = () => tx('dashboard', 'Pause')
