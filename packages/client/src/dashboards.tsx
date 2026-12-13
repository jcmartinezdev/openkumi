// One flow for the two apps. Only the controls, chart drawing and navigation are platform-specific.
import { useEffect, useState, type ComponentType, type ReactNode } from 'react'
import type { DashboardDetail, DashboardDraft, DashboardPreview, DashboardSource, DashboardSpec, DashboardSummary, Sample, Widget } from '@openkumi/shared'
import { api, useStore, stateNow } from './store'
import { locale, t, tx } from './i18n'
import { useSecrets } from './secrets'

export const boardName = () => t('Dashboards')
export const draftItemOf = (id?: string) => id && /^draft-\d+$/.test(id) ? Number(id.slice(6)) : undefined

/** Once saved on any device, the same chat card opens the board, including after a rename. */
export function useDashboardCard(item: number, draft: DashboardDraft) {
  const saved = useStore((s) => s.dashboards?.find((d) => d.id === draft.dashboardId))
  const widgets = draft.spec.widgets
  const metrics = saved ? [] : widgets.flatMap((w) => {
    const reading = draft.readings?.[w.id]
    return reading ? [{ id: w.id, title: w.title, value: displayValue(reading) }] : []
  })
  const commonReport = metrics.length && widgets.every((w) => w.source === 'report' && w.target === widgets[0].target)
  return {
    id: saved?.id ?? 'draft-' + item,
    title: saved?.title ?? draft.spec.title,
    detail: saved ? status(saved) : commonReport
      ? [t('Bot report'), draft.readings?.[widgets[0].id]?.report?.file, widgets.every((w) => w.every === widgets[0].every) && frequency(widgets[0].every)].filter(Boolean).join(' · ')
      : widgets.filter((w) => !draft.readings?.[w.id]).map((w) => w.title).join(' · '),
    metrics,
    action: saved ? t('Open dashboard') : t('Review dashboard'),
  }
}
export type Points = DashboardDetail['history'][string]
export interface DashboardUI {
  Box: ComponentType<{ kind?: 'row' | 'grid' | 'reports' | 'card' | 'banner' | 'space' | 'line' | 'warning' | 'hero'; children: ReactNode }>
  Text: ComponentType<{ tone?: 'title' | 'name' | 'small' | 'metric' | 'accent' | 'error'; children: ReactNode }>
  Button: ComponentType<{ on: () => void; kind?: 'primary' | 'link' | 'active' | 'danger'; disabled?: boolean; children: ReactNode }>
  Input: ComponentType<{ label: string; value: string; set: (v: string) => void; hint?: string; multi?: boolean }>
  Chart: ComponentType<{ points: Points; bars: boolean; name: string; every: number }>
  Face: ComponentType<{ id: string }>
  link: (url: string) => void
  connect: (botId: string, keys: boolean) => void
}
type Props = { ui: DashboardUI; id?: string; bot?: string; go: (id?: string, bot?: string) => void }
const date = (at?: number) =>
  at ? new Date(at).toLocaleString(locale(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'
const num = (v: number) => v.toLocaleString(locale(), { maximumFractionDigits: 4 })
const displayValue = (sample: Sample) => {
  const unit = sample.report?.unit
  if (unit === 'k') return num(sample.value / 1000) + 'k'
  return num(sample.value) + (unit === 's' ? ' s' : unit ?? '')
}
const modes = () => ({ monitor: t('Monitor'), alert: t('Alert'), investigate: t('Investigate') })
const names = () => ({
  runs: t('Automation runs'),
  tokens: t('Tokens'),
  linear: 'Linear',
  sentry: 'Sentry',
  posthog: 'PostHog',
  json: t('Public JSON'),
  report: t('Bot report'),
})
const frequency = (v: number) => (v === 1440 ? t('Daily at 09:00') : v === 60 ? t('Hourly') : v + ' min')
const chartNames = () => ({ number: t('Number'), line: t('Line'), bars: t('Bars'), list: t('List') })
const label = (w: Widget) =>
  ({
    runs: t('Automation runs · 24h'),
    tokens: t('Tokens · 24 hourly buckets'),
    linear: w.account ? t('Open issues · latest 20') : t('Recent issues · latest 20'),
    posthog: w.field + ' · 24h',
    sentry: t('Error events · 1h'),
    json: w.field,
    report: w.field,
  })[w.source]
const fresh = (source: DashboardSource, id: string): Widget => ({
  id,
  title: names()[source],
  source,
  target: '',
  field: '',
  account: '',
  region: 'us',
  every: 60,
  chart: source === 'linear' ? 'list' : 'line',
})
const initial = (): DashboardSpec => ({ title: '', widgets: [fresh('runs', 'w1')], mode: 'monitor', commentary: false })
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const root = '/api/dashboards'
const endpoint = (id: string) => root + '/' + encodeURIComponent(id)
const status = (d: DashboardSummary) =>
  d.status === 'archived' ? t('Archived') : d.status === 'paused' ? t('Paused') : d.stale ? t('Check access') : modes()[d.mode]
const request = (id: string, revision: number, action: string, incident?: string) => api('PATCH', endpoint(id), { revision, action, incident })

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

export function DashboardScreen(props: Props) {
  const { ui, id, bot, go } = props
  const { Text, Box, Button } = ui
  const database = useStore((s) => s.database)
  const boards = useStore((s) => s.dashboards)
  const bots = useStore((s) => s.bots)
  const connected = useStore((s) => s.connected)
  const [detail, setDetail] = useState<DashboardDetail>()
  const [draft, setDraft] = useState<DashboardDraft & { botId: string; item: number }>()
  const [error, setError] = useState('')
  const [archived, setArchived] = useState(false)
  const [reload, setReload] = useState(0)
  const [working, setWorking] = useState(false)
  const selected = boards?.find((b) => b.id === id)
  const draftItem = draftItemOf(id)
  const single = id && id !== 'new'
  useEffect(() => {
    if (!single || !id || !connected) return
    let current = true
    const request = draftItem
      ? api<DashboardDraft & { botId: string }>('GET', root + '/drafts/' + draftItem)
      : api<DashboardDetail>('GET', endpoint(id))
    request
      .then((d) => {
        if (!current) return
        if ('dashboardId' in d) setDraft({ ...d, item: draftItem! })
        else setDetail(d)
        setError('')
      })
      .catch((e) => {
        if (current) setError(message(e))
      })
    return () => {
      current = false
    }
  }, [id, draftItem, selected?.updated, database, connected, reload, single])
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
  if (!boards) return <Text>{t('Dashboards unavailable')}</Text>
  const all = boards.filter((b) => !bot || b.botId === bot)
  const visible = all.filter((b) => (b.status === 'archived') === archived)
  const row = (d: DashboardSummary) => (
    <Box key={d.id} kind="line">
      <Box>
        <Button kind="link" on={() => go(d.id)}>
          {d.title}
        </Button>
        <Text tone={d.notice || d.stale ? 'error' : 'small'}>
          {d.notice?.body ?? status(d)} · {date(d.updated)}
        </Text>
      </Box>
      {archived ? (
        <Button disabled={working || !connected} on={() => act(() => request(d.id, d.revision, 'paused'))}>
          {t('Restore')}
        </Button>
      ) : (
        <Button on={() => go(d.id)}>{t('Open')}</Button>
      )}
    </Box>
  )
  const owner = bots.find((b) => b.id === bot)
  return (
    <Box kind="space">
      {!connected && <Text tone="error">{t('Reconnecting…')}</Text>}
      {error && (
        <Box kind="warning">
          <Text tone="error">{error}</Text>
          <Button on={() => setReload((n) => n + 1)}>{t('Retry')}</Button>
        </Box>
      )}
      {!id ? (
        <>
          <Box kind="row">
            <Text tone="title">{archived ? t('Archived dashboards') : (owner?.name ?? boardName())}</Text>
            <Button kind="primary" on={() => go('new', bot)}>
              {t('New dashboard')}
            </Button>
          </Box>
          <Box kind="row">
            <Button kind={!archived ? 'active' : undefined} on={() => setArchived(false)}>
              {t('All dashboards')}
            </Button>
            <Button kind={archived ? 'active' : undefined} on={() => setArchived(true)}>
              {t('Archived')} · {all.filter((d) => d.status === 'archived').length}
            </Button>
          </Box>
          {!visible.length && (
            <Box kind="hero">
              <Text tone="name">{archived ? t('No archived dashboards') : t('What should your bot track?')}</Text>
              {!archived && <Text tone="small">{t('Choose a bot and its data sources. Charts update without a model.')}</Text>}
            </Box>
          )}
          {!archived && visible.some((d) => d.pinned) && (
            <Box kind="card">
              <Text tone="accent">{t('Pinned')}</Text>
              {visible.filter((d) => d.pinned).map(row)}
            </Box>
          )}
          {bots.map((b) => {
            const mine = visible.filter((d) => d.botId === b.id)
            return mine.length ? (
              <Box key={b.id} kind="card">
                <Box kind="row">
                  <FaceName ui={ui} id={b.id} />
                  <Text tone="small">{mine.length}</Text>
                  {!archived && (
                    <Button kind="link" on={() => go('new', b.id)}>
                      {t('Add')}
                    </Button>
                  )}
                </Box>
                {mine.map(row)}
              </Box>
            ) : null
          })}
        </>
      ) : id === 'new' ? (
        owner ? (
          <Editor {...props} bot={owner.id} close={() => go()} />
        ) : (
          <>
            <Text tone="title">{t('Choose a bot')}</Text>
            {bots.map((b) => (
              <Box kind="card" key={b.id}>
                <Box kind="row">
                  <FaceName ui={ui} id={b.id} />
                  <Button on={() => go('new', b.id)}>{t('Choose')}</Button>
                </Box>
                <Text tone="small">{b.description}</Text>
              </Box>
            ))}
          </>
        )
      ) : draftItem && draft?.item === draftItem ? (
        boards.some((b) => b.id === draft.dashboardId) ? (
          <Button kind="primary" on={() => go(draft.dashboardId)}>{t('Open dashboard')}</Button>
        ) : (
          <Editor {...props} bot={draft.botId} draft={draft} close={() => go()} />
        )
      ) : detail?.id === id && selected ? (
        <Overview {...props} d={detail} act={act} busy={!connected || working} />
      ) : (
        <Text>{error || tx('dashboard', 'Loading…')}</Text>
      )}
    </Box>
  )
}

function FaceName({ ui, id }: { ui: DashboardUI; id: string }) {
  const { Face, Text } = ui
  const bot = useStore((s) => s.bots.find((b) => b.id === id))
  return (
    <>
      <Face id={id} />
      <Text tone="name">{bot?.name}</Text>
    </>
  )
}

function Tile({ ui, w, sample, points, problem }: { ui: DashboardUI; w: Widget; sample?: Sample; points?: Points; problem?: string }) {
  const { Box, Text, Chart } = ui
  return (
    <Box kind="card">
      <Box kind="row">
        <Text tone="name">{w.title}</Text>
        <Text tone="small">{w.source === 'runs' || w.source === 'tokens' ? 'OpenKumi' : names()[w.source]}</Text>
      </Box>
      {!(w.source === 'report' && w.field === 'kpi:' + w.title) && (
        <Text tone="small">{w.source === 'runs' && w.title === names().runs ? '24h' : label(w)}</Text>
      )}
      {problem && (
        <Text tone="error">
          {t('Stale')} · {problem}
        </Text>
      )}
      {sample?.rows ? (
        <>
          {!sample.rows.length && <Text>{t('No issues')}</Text>}
          {sample.rows.map((row) => (
            <Box key={row.key} kind="line">
              <Text tone="accent">{row.key}</Text>
              <Text>{row.title}</Text>
              <Text tone="small">{row.state}</Text>
            </Box>
          ))}
          {sample.more && <Text tone="small">{t('More issues in Linear')}</Text>}
        </>
      ) : (
        <>
          <Text tone="metric">{sample ? displayValue(sample) : '—'}</Text>
          {points &&
            w.chart !== 'number' &&
            (points.length > 1 ? (
              <Chart every={w.every} points={points} bars={w.chart === 'bars'} name={w.title} />
            ) : (
              <Text tone="small">{t('History starts with the first reading.')}</Text>
            ))}
        </>
      )}
      {sample?.report && <Text tone="small">{sample.report.file} · {date(sample.report.modified)}</Text>}
      <Text tone="small">
        {t('Last success')} · {date(sample?.at)} · {frequency(w.every)}
      </Text>
    </Box>
  )
}

function Overview({ d, ui, go, busy, act, ...props }: Props & { d: DashboardDetail; busy: boolean; act: (fn: () => Promise<unknown>) => void }) {
  const { Box, Text, Button, Input } = ui
  const [tab, setTab] = useState<'overview' | 'sources' | 'activity' | 'edit' | 'archive' | 'review'>('overview')
  const [range, setRange] = useState(1)
  const [issue, setIssue] = useState({ title: '', description: '', incident: '', draftId: '', revision: 0 })
  const [editing, setEditing] = useState(d)
  const { rule } = d.spec
  const incident = d.incident
  const staleMetric = !rule || !!d.readings[rule.widget].error
  const active = d.status === 'active'
  const change = (action: string) => act(() => request(d.id, d.revision, action, d.notice?.id))
  const edit = () => {
    setEditing(d)
    setTab('edit')
  }
  if (tab === 'edit') return <Editor {...props} go={go} ui={ui} bot={d.botId} d={editing} close={() => setTab('overview')} />
  if (
    tab === 'review' &&
    incident?.draft &&
    incident.draft.draftId === issue.draftId &&
    incident.id === issue.incident &&
    issue.revision === d.revision
  ) {
    const send = (approve: boolean) =>
      act(async () => {
        await api('POST', endpoint(d.id) + '/review', { ...issue, approve })
        setTab('overview')
      })
    return (
      <Box kind="card">
        <Text tone="title">{t('Review issue')}</Text>
        <Text>
          Linear · {d.spec.widgets.find((w) => w.id === incident.draft?.widget)?.account} ·{' '}
          {d.spec.widgets.find((w) => w.id === incident.draft?.widget)?.target}
        </Text>
        <Input label={t('Title')} value={issue.title} set={(title) => setIssue({ ...issue, title })} />
        <Input label={t('Description')} value={issue.description} multi set={(description) => setIssue({ ...issue, description })} />
        <Box kind="row">
          <Button disabled={busy || staleMetric || !!d.readings[incident.draft.widget].error} kind="primary" on={() => send(true)}>
            {t('Create issue in Linear')}
          </Button>
          <Button disabled={busy} on={() => send(false)}>
            {t('Decline')}
          </Button>
          <Button on={() => setTab('overview')}>{t('Back')}</Button>
        </Box>
      </Box>
    )
  }
  const visibleTab = tab === 'review' ? 'overview' : tab
  return (
    <>
      <Box kind="row">
        <FaceName ui={ui} id={d.botId} />
        <Text tone="accent">{status(d)}</Text>
        <Text tone="small">
          {d.spec.commentary ? t('Model on refresh') : d.mode === 'investigate' ? t('Model on crossing') : t('No model on refresh')}
        </Text>
      </Box>
      <Box kind="row">
        <Text tone="title">{d.title}</Text>
        {active && (
          <Button disabled={busy} kind="primary" on={() => act(() => api('POST', endpoint(d.id) + '/refresh'))}>
            {busy ? t('Checking…') : t('Refresh')}
          </Button>
        )}
        {d.status !== 'archived' && (
          <Button disabled={busy} on={edit}>
            {t('Edit')}
          </Button>
        )}
      </Box>
      {tab === 'archive' ? (
        <Box kind="warning">
          <Text>{t('Archive this dashboard and stop all checks?')}</Text>
          <Box kind="row">
            <Button
              kind="danger"
              disabled={busy}
              on={() =>
                act(async () => {
                  await request(d.id, d.revision, 'archived')
                  go()
                })
              }
            >
              {t('Archive')}
            </Button>
            <Button on={() => setTab('overview')}>{t('Cancel')}</Button>
          </Box>
        </Box>
      ) : null}
      {incident && (
        <Box kind="banner">
          <Text tone="name">{incident.body}</Text>
          <Text tone="small">{date(incident.at)}</Text>
          {incident.report && <Text>{incident.report}</Text>}
          {incident.action && <Text>{incident.action}</Text>}
          <Box kind="row">
            {active && !incident.action && !incident.draft && (
              <Button
                disabled={busy || staleMetric}
                on={() => act(() => api('POST', endpoint(d.id) + '/investigate', { revision: d.revision, incident: incident.id }))}
              >
                {t('Investigate with model')}
              </Button>
            )}
            {incident.issueUrl && <Button on={() => ui.link(incident.issueUrl!)}>{t('Open in Linear')}</Button>}
            {incident.draft && (
              <Button
                on={() => {
                  setIssue({ ...incident.draft!, incident: incident.id, revision: d.revision })
                  setTab('review')
                }}
              >
                {t('Review issue')}
              </Button>
            )}
            {d.notice && (
              <Button disabled={busy} on={() => change('dismiss')}>
                {tx('dashboard', 'Dismiss')}
              </Button>
            )}
          </Box>
        </Box>
      )}
      <Box kind="row">
        {(
          [
            ['overview', t('Overview')],
            ['sources', t('Sources')],
            ['activity', t('Activity & usage')],
          ] as const
        ).map(([v, name]) => (
          <Button key={v} kind={visibleTab === v ? 'active' : undefined} on={() => setTab(v)}>
            {name}
          </Button>
        ))}
      </Box>
      {visibleTab === 'overview' && (
        <>
          <Box kind="row">
            {[1, 7, 30].map((n) => (
              <Button key={n} kind={range === n ? 'active' : 'link'} on={() => setRange(n)}>
                {n === 1 ? '24h' : n === 7 ? t('7 days') : t('30 days')}
              </Button>
            ))}
            {rule && (
              <Text tone="small">
                {d.spec.widgets.find((w) => w.id === rule.widget)?.title} {rule.below ? '<' : '≥'} {num(rule.threshold)}
              </Text>
            )}
          </Box>
          <Box kind={d.spec.widgets.every((w) => w.source === 'report') ? 'reports' : 'grid'}>
            {d.spec.widgets.map((w) => (
              <Tile
                key={w.id}
                ui={ui}
                w={w}
                sample={d.readings[w.id]?.latest}
                problem={d.readings[w.id]?.error}
                points={d.history[w.id]?.filter((p) => p.at >= Date.now() - range * 86400000)}
              />
            ))}
          </Box>
          {d.comment && (
            <Box kind="card">
              <Text tone="name">{t('Bot commentary')}</Text>
              <Text>{d.comment}</Text>
            </Box>
          )}
        </>
      )}
      {visibleTab === 'sources' &&
        d.spec.widgets.map((w) => {
          const r = d.readings[w.id]
          return (
            <Box key={w.id} kind="card">
              <Text tone="name">
                {w.title} · {names()[w.source]}
              </Text>
              <Text>{[w.account, w.target, label(w)].filter(Boolean).join(' · ')}</Text>
              <Text tone="small">
                {frequency(w.every)} · {t('Last attempt')} {date(r.attempted)} · {t('Last success')} {date(r.latest?.at)}
              </Text>
              {active && (
                <Text tone="small">
                  {t('Next check')} · {date(r.next)}
                </Text>
              )}
              {r.error && <Text tone="error">{r.error}</Text>}
              <Box kind="row">
                {(w.account || w.source === 'linear') && <Button on={() => ui.connect(d.botId, !!w.account)}>{t('Account access')}</Button>}
                {d.status !== 'archived' && <Button on={edit}>{t('Source settings')}</Button>}
              </Box>
            </Box>
          )
        })}
      {visibleTab === 'activity' && (
        <Box kind="card">
          <Box kind="row">
            <Text tone="name">
              {d.reads} {t('Source reads')}
            </Text>
            <Text tone="name">
              {d.modelRuns} {t('Model runs')}
            </Text>
            <Text tone="name">
              {num(d.tokens)} {t('Tokens')}
            </Text>
          </Box>
          {d.activity.map((a, i) => (
            <Box kind="line" key={i}>
              <Text>{a.text}</Text>
              <Text tone="small">{date(a.at)}</Text>
            </Box>
          ))}
        </Box>
      )}
      <Box kind="row">
        <Button disabled={busy} on={() => change(active ? 'paused' : d.status === 'archived' ? 'paused' : 'active')}>
          {active ? tx('dashboard', 'Pause') : d.status === 'archived' ? t('Restore') : t('Resume')}
        </Button>
        {d.status !== 'archived' && (
          <>
            <Button disabled={busy} on={() => change('pin')}>
              {d.pinned ? t('Unpin') : t('Pin')}
            </Button>
            <Button kind="link" on={() => setTab('archive')}>
              {t('Archive')}
            </Button>
          </>
        )}
      </Box>
    </>
  )
}

function Editor({ ui, bot, d, draft, go, close }: Props & { bot: string; d?: DashboardDetail; draft?: DashboardDraft & { item: number }; close: () => void }) {
  const { Box, Text, Button, Input } = ui
  const [spec, set] = useState<DashboardSpec>(() => d?.spec ?? draft?.spec ?? initial())
  const [step, stage] = useState(d || draft ? 1 : 0)
  const [active, select] = useState(0)
  const [problem, error] = useState('')
  const [busy, working] = useState(false)
  const [prompt, describe] = useState('')
  const [threshold, limit] = useState(String(spec.rule?.threshold ?? 10))
  const [preview, show] = useState<DashboardPreview>()
  const connected = useStore((s) => s.connected)
  const database = useStore((s) => s.database)
  const botStatus = useStore((s) => s.superpowerStatus[bot]?.linear?.state)
  const { data: vault } = useSecrets(bot)
  const steps = [t('Describe'), t('Sources'), t('Widgets'), t('Rules'), t('Preview')]
  const w = spec.widgets[active]
  const widgets = spec.widgets
  const patch = (value: Partial<Widget>) => set({ ...spec, widgets: widgets.map((x, i) => (i === active ? { ...w, ...value } : x)) })
  const enabled = widgets.filter((x) => x.source !== 'linear')
  const target = enabled.find((x) => x.id === spec.rule?.widget) ?? enabled[0]
  const move = (i: number, by: number) => {
    const next = [...widgets]
    next.splice(i + by, 0, ...next.splice(i, 1))
    set({ ...spec, widgets: next })
    select(i + by)
  }
  const timeZone = useStore((s) => s.about.timeZone)
  const args = { id: d?.id, revision: d?.revision, botId: bot, draftItem: draft?.item, spec }
  const host = w.source === 'posthog' ? w.region + '.posthog.com' : w.source === 'linear' ? 'api.linear.app' : 'sentry.io'
  const keys = vault?.secrets.filter((k) => !k.user && k.sites.includes(host))
  const changeStep = (n: number) => {
    error('')
    stage(n)
  }
  async function submit(action: 'ask' | 'preview' | 'save') {
    working(true)
    error('')
    try {
      if (action === 'ask') {
        const proposed = await api<DashboardSpec>('POST', root + '/propose', { ...args, prompt })
        select(0)
        set(proposed)
        limit(String(proposed.rule?.threshold ?? 10))
        stage(1)
      } else if (action === 'preview') {
        if (spec.mode !== 'monitor' && (!target || !threshold.trim() || !Number.isFinite(Number(threshold))))
          throw new Error(t('Choose a numeric widget and a threshold.'))
        const rule = spec.mode === 'monitor' ? undefined : { widget: target.id, threshold: Number(threshold), below: !!spec.rule?.below }
        const result = await api<DashboardPreview>('POST', root + '/preview', { ...args, spec: { ...spec, rule } })
        show(result)
        stage(4)
      } else {
        const result = await api<{ id: string }>('POST', root, { ticket: preview?.ticket })
        if (stateNow().database === database) {
          if (d) close()
          else go(result.id)
        }
      }
    } catch (e) {
      error(message(e))
    } finally {
      working(false)
    }
  }
  const rule = (below: boolean, widget: string) => ({ widget, below, threshold: Number(threshold) })
  return (
    <>
      <Box kind="row">
        <FaceName ui={ui} id={bot} />
        <Text tone="small">{step + 1} / 5</Text>
        <Button kind="link" disabled={busy} on={close}>
          {t('Cancel')}
        </Button>
      </Box>
      <Text tone="title">{steps[step]}</Text>
      {step === 0 && (
        <Box kind="card">
          <Input multi label={t('What should your bot track?')} value={prompt} set={describe} hint={t('Track automation runs and alert me at 10.')} />
          <Text tone="small">{t('Uses a model to suggest settings. You review every source before saving.')}</Text>
          <Box kind="row">
            <Button kind="primary" disabled={busy || !connected || !prompt.trim()} on={() => submit('ask')}>
              {t('Suggest dashboard')}
            </Button>
            <Button disabled={busy} on={() => changeStep(1)}>
              {t('Set up manually')}
            </Button>
          </Box>
        </Box>
      )}
      {step === 1 && (
        <>
          <Input label={t('Dashboard name')} hint={t('Desktop launch')} value={spec.title} set={(title) => set({ ...spec, title })} />
          <Box kind="row">
            {widgets.map((x, i) => (
              <Button key={x.id} kind={i === active ? 'active' : undefined} on={() => select(i)}>
                {i + 1} · {x.title}
              </Button>
            ))}
            {widgets.length < 8 && (
              <Button
                kind="link"
                on={() => {
                  select(widgets.length)
                  set({ ...spec, widgets: [...widgets, fresh('runs', 'w' + Date.now())] })
                }}
              >
                {t('Add widget')}
              </Button>
            )}
          </Box>
          <Box kind="card">
            <Text tone="name">{t('Data source')}</Text>
            <Box kind="row">
              {Object.entries(names()).map(([source, name]) => (
                <Button
                  key={source}
                  kind={source === w.source ? 'active' : undefined}
                  on={() => {
                    if (source !== w.source) patch(fresh(source as DashboardSource, w.id))
                  }}
                >
                  {name}
                </Button>
              ))}
            </Box>
            {w.source === 'report' ? (
              <>
                <Input label={t('Report file')} value={w.target} hint="files/reports/weekly/YYYY-MM-DD.json" set={(target) => patch({ target })} />
                <Text tone="small">{t('Use YYYY-MM-DD.json for the latest dated file. Checks read the file without running the automation.')}</Text>
                <Input label={t('Numeric field')} value={w.field} hint="totals.visitors" set={(field) => patch({ field })} />
                <Text tone="small">{t('Use a field path such as totals.visitors or a KPI label such as kpi:Visitors.')}</Text>
              </>
            ) : w.source === 'json' ? (
              <>
                <Input label={t('Public HTTPS address')} value={w.target} hint="https://example.org/data.json" set={(target) => patch({ target })} />
                <Input label={t('Numeric field')} value={w.field} hint="data.total" set={(field) => patch({ field })} />
              </>
            ) : w.source === 'tokens' || w.source === 'runs' ? (
              <Text tone="small">{label(w)}</Text>
            ) : (
              <>
                {w.source === 'posthog' && (
                  <Box kind="row">
                    {(['us', 'eu'] as const).map((region) => (
                      <Button key={region} kind={region === w.region ? 'active' : undefined} on={() => patch({ region, account: '' })}>
                        {region.toUpperCase()}
                      </Button>
                    ))}
                  </Box>
                )}
                {w.source === 'linear' && (
                  <Box kind="row">
                    <Button kind={!w.account ? 'active' : undefined} on={() => patch({ account: '' })}>
                      {t('Bot connection')}
                    </Button>
                    <Button kind="link" on={() => ui.connect(bot, false)}>
                      {botStatus === 'connected' ? t('Connected') : t('Connect Linear')}
                    </Button>
                  </Box>
                )}
                <Text tone="small">{t('API key saved for {host}', { host })}</Text>
                <Box kind="row">
                  {keys?.map((k) => (
                    <Button key={k.name} kind={w.account === k.name ? 'active' : undefined} on={() => patch({ account: k.name })}>
                      {k.name}
                    </Button>
                  ))}
                  <Button kind="link" on={() => ui.connect(bot, true)}>
                    {t('Manage keys')}
                  </Button>
                </Box>
                <Input
                  label={w.source !== 'linear' ? t('Project ID') : w.account ? t('Team UUID') : t('Team')}
                  value={w.target}
                  set={(target) => patch({ target })}
                />
                {w.source !== 'linear' && (
                  <Input label={w.source === 'sentry' ? t('Organization slug') : t('Event name')} value={w.field} set={(field) => patch({ field })} />
                )}
                <Text tone="small">{label(w)}</Text>
              </>
            )}
            <Text tone="name">
              {t('Check every')} · {timeZone}
            </Text>
            <Box kind="row">
              {[15, 30, 60, 1440].map((every) => (
                <Button key={every} kind={every === w.every ? 'active' : undefined} on={() => patch({ every })}>
                  {frequency(every)}
                </Button>
              ))}
            </Box>
            {widgets.length > 1 && (
              <Button
                kind="link"
                on={() => {
                  select(0)
                  set({ ...spec, widgets: widgets.filter((x) => x !== w) })
                }}
              >
                {t('Remove widget')}
              </Button>
            )}
          </Box>
        </>
      )}
      {step === 2 && (
        <>
          {widgets.map((x, i) => (
            <Box key={x.id} kind="card">
              <Box kind="row">
                <Button kind={i === active ? 'active' : undefined} on={() => select(i)}>
                  {i + 1} · {x.title}
                </Button>
                {i > 0 && <Button on={() => move(i, -1)}>{t('Move up')}</Button>}
                {i < widgets.length - 1 && <Button on={() => move(i, 1)}>{t('Move down')}</Button>}
              </Box>
              {i === active && (
                <>
                  <Input label={t('Widget title')} value={w.title} set={(title) => patch({ title })} />
                  {w.source !== 'linear' && (
                    <Box kind="row">
                      {(['number', 'line', 'bars'] as const).map((chart) => (
                        <Button key={chart} kind={w.chart === chart ? 'active' : undefined} on={() => patch({ chart })}>
                          {chartNames()[chart]}
                        </Button>
                      ))}
                    </Box>
                  )}
                </>
              )}
            </Box>
          ))}
        </>
      )}
      {step === 3 && (
        <>
          <Box kind="card">
            <Box kind="row">
              {(['monitor', 'alert', 'investigate'] as const).map((mode) => (
                <Button
                  key={mode}
                  disabled={!enabled.length && mode !== 'monitor'}
                  kind={spec.mode === mode ? 'active' : undefined}
                  on={() => set({ ...spec, mode })}
                >
                  {modes()[mode]}
                </Button>
              ))}
            </Box>
            <Text>
              {spec.mode === 'monitor'
                ? t('Refresh charts silently.')
                : spec.mode === 'alert'
                  ? t('Send one fixed notification per crossing.')
                  : t('Send readings to the model on a crossing. Review any issue before creation.')}
            </Text>
            {spec.mode === 'investigate' && <Text tone="small">{t('Issue drafts require a Linear widget with an API key.')}</Text>}
            {spec.mode !== 'monitor' && target && (
              <>
                <Box kind="row">
                  {enabled.map((x) => (
                    <Button key={x.id} kind={target === x ? 'active' : undefined} on={() => set({ ...spec, rule: rule(!!spec.rule?.below, x.id) })}>
                      {x.title}
                    </Button>
                  ))}
                </Box>
                <Box kind="row">
                  {[false, true].map((below) => (
                    <Button
                      key={String(below)}
                      kind={!!spec.rule?.below === below ? 'active' : undefined}
                      on={() => set({ ...spec, rule: rule(below, target.id) })}
                    >
                      {below ? t('Below') : t('At or above')}
                    </Button>
                  ))}
                </Box>
                <Input label={t('Threshold')} value={threshold} set={limit} />
              </>
            )}
          </Box>
          <Box kind="card">
            <Box kind="row">
              <Text tone="name">{t('Bot commentary')}</Text>
              <Button kind={spec.commentary ? 'active' : undefined} on={() => set({ ...spec, commentary: !spec.commentary })}>
                {spec.commentary ? t('On') : t('Off')}
              </Button>
            </Box>
            <Text tone="small">{t('When enabled, every successful refresh sends current readings to the model, even without an alert.')}</Text>
          </Box>
          <Text tone="small">{t('Preview reads the sources once. No model or alerts.')}</Text>
        </>
      )}
      {step === 4 && preview && (
        <>
          <Text tone="name">
            {preview.spec.title} · {modes()[spec.mode]}
          </Text>
          <Text tone="accent">
            {spec.commentary ? t('Model on refresh') : spec.mode === 'investigate' ? t('Model on crossing') : t('No model on refresh')}
          </Text>
          {preview.spec.rule && (
            <Text>
              {target.title} {preview.spec.rule.below ? '<' : '≥'} {threshold}
            </Text>
          )}
          <Box kind={preview.spec.widgets.every((w) => w.source === 'report') ? 'reports' : 'grid'}>
            {preview.spec.widgets.map((x) => (
              <Box key={x.id}>
                <Tile ui={ui} w={x} sample={preview.readings[x.id]} />
                <Text tone="small">{[x.account, x.target].filter(Boolean).join(' · ')}</Text>
              </Box>
            ))}
          </Box>
          {d && <Text tone="small">{t('Changed sources start a new history. Saving clears pending drafts.')}</Text>}
        </>
      )}
      {!!problem && <Text tone="error">{problem}</Text>}
      {step > 0 && (
        <Box kind="row">
          <Button disabled={busy} on={() => changeStep(step - 1)}>
            {step === 1 ? t('Ask bot') : t('Back')}
          </Button>
          {draft && step < 3 && widgets.every((x) => x.source === 'report') && (
            <Button kind="link" disabled={busy || !connected || !spec.title.trim()} on={() => submit('preview')}>
              {t('Skip to preview')}
            </Button>
          )}
          <Button
            disabled={busy || !connected || (step === 1 && !spec.title.trim())}
            kind="primary"
            on={() => (step < 3 ? changeStep(step + 1) : submit(step === 3 ? 'preview' : 'save'))}
          >
            {busy ? t('Checking…') : step === 4 ? t('Save dashboard') : step === 3 ? t('Preview') : t('Continue')}
          </Button>
        </Box>
      )}
    </>
  )
}
