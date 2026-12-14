import { useEffect, useMemo, useRef, useState } from 'react'
import type { Artifact, ArtifactCard, ArtifactGlance, ArtifactSummary, ArtifactRecord, Automation, Look, RecordChange, RecordDraft, RecordValues } from '@openkumi/shared'
import { BODY_COLORS, UNDECIDED } from './mascot'
import { locale, t } from './i18n'
import { api, stateNow, useStore } from './store'

export const examples = () => [
  t('Show your automation runs and token usage over the last 24 hours. Refresh hourly.'),
  t('Turn my latest report into an interactive page with filters and a trend chart.'),
  t('Build a personal finance tracker where I can add expenses and see spending by category.'),
  t('Build a project tracker from my connected tools. Group open issues by status.'),
]

export function frequency(every: number) {
  if (!every) return t('Manual refresh')
  if (every === 60) return t('Hourly')
  if (every === 1440) return t('Daily')
  if (every === 10080) return t('Weekly')
  if (every % 1440 === 0) return t('Every {n} days', { n: every / 1440 })
  if (every % 60 === 0) return t('Every {n} hours', { n: every / 60 })
  return t('Every {n} min', { n: every })
}

export function when(at: number) {
  const d = new Date(at)
  const date = d.toDateString() === new Date().toDateString() ? {} : { month: 'short', day: 'numeric' } as const
  return d.toLocaleString(locale(), { ...date, hour: '2-digit', minute: '2-digit' })
}

// ---- A tile's number, drawn by each app from the glance the server works out.

/** The number as a tile shows it, with its unit. Long ones are shortened, such as 54K. */
export function glanceNumber({ value, prefix = '', suffix = '' }: ArtifactGlance) {
  const size = Math.abs(value)
  const format = size >= 100_000 ? { notation: 'compact', maximumFractionDigits: 1 } as const
    : { maximumFractionDigits: size < 10 ? 2 : size < 100 ? 1 : 0 }
  return prefix + new Intl.NumberFormat(locale(), format).format(value) + suffix
}

/** How the number moved since the period before, and whether that is good news. None without one to compare. */
export function glanceChange({ value, previous, better }: ArtifactGlance) {
  if (previous === undefined || previous === 0) return undefined
  const percent = Math.round(((value - previous) / Math.abs(previous)) * 100)
  const way = percent > 0 ? 'up' : percent < 0 ? 'down' : 'same'
  return {
    way, text: `${way === 'up' ? '▲' : way === 'down' ? '▼' : ''} ${Math.abs(percent)}%`.trim(),
    tone: way === 'same' ? 'quiet' : (way === better) ? 'good' : 'bad',
    said: way === 'up' ? t('Up {n}% on the period before', { n: percent }) : way === 'down' ? t('Down {n}% on the period before', { n: -percent }) : t('Same as the period before'),
  } as const
}

/**
 * A tile's chart in a box of this size: a line with the area under it, or bars from zero (up, or
 * down for values below it) with the last `recent` ones strong. Path data, for an SVG on the
 * computer and Skia on the phone.
 */
export function glancePaths(values: number[], width: number, height: number, bars: boolean, recent = 0) {
  const n = values.length
  if (n < 2 || width <= 0 || height <= 0) return null
  if (bars) {
    const hi = Math.max(...values, 0)
    const lo = Math.min(...values, 0)
    const span = hi - lo || 1
    // Where zero is: the foot for counts, higher up when some values are below it.
    const zero = 4 + (hi / span) * (height - 4)
    const gap = n > 40 ? 1 : 3
    const w = Math.max(1, (width - gap * (n - 1)) / n)
    const r = Math.min(2.5, w / 2)
    return {
      bars: values.map((v, i) => {
        const x = i * (w + gap)
        const size = Math.max(2, (Math.abs(v) / span) * (height - 4))
        const d = v < 0 ? `M${f(x)} ${f(zero)}V${f(zero + size)}H${f(x + w)}V${f(zero)}Z`
          : `M${f(x)} ${f(zero)}V${f(zero - size + r)}Q${f(x)} ${f(zero - size)} ${f(x + r)} ${f(zero - size)}H${f(x + w - r)}Q${f(x + w)} ${f(zero - size)} ${f(x + w)} ${f(zero - size + r)}V${f(zero)}Z`
        return { d, strong: !recent || i >= n - recent }
      }),
    }
  }
  const lo = Math.min(...values)
  const span = Math.max(...values) - lo || 1
  // The lowest value sits a little above the foot, so the area under the line has some body.
  const points = values.map((v, i) => [(i / (n - 1)) * width, 3 + (1 - (v - lo) / span) * (height * 0.78 - 3)])
  const line = 'M' + points.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')
  return { line, area: `${line}L${f(width)} ${height}L0 ${height}Z`, end: points[n - 1] }
}
const f = (n: number) => Math.round(n * 10) / 10

/** A bot's own colour, the colour of its body, which its tiles' charts take. */
export const botColor = (look: Look | undefined) => BODY_COLORS[(look ?? UNDECIDED).color]?.hex ?? BODY_COLORS.cloud.hex

/** Two colours (#rrggbb) mixed, `amount` of the second: a bot's colour darkened for a line on white. */
export function mixColor(a: string, b: string, amount: number) {
  const parse = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
  const [x, y] = [parse(a), parse(b)]
  return '#' + x.map((c, i) => Math.round(c + (y[i] - c) * amount).toString(16).padStart(2, '0')).join('')
}

export function useLibrary(botId?: string) {
  const artifacts = useStore(s => s.artifacts)
  const bots = useStore(s => s.bots)
  const [query, setQuery] = useState('')
  const owners = useMemo(() => new Map(bots.map(b => [b.id, b])), [bots])
  const pages = useMemo(() => artifacts?.filter(p => (!botId || p.botId === botId) && owners.has(p.botId))
    .sort((a, b) => b.edited - a.edited), [artifacts, owners, botId])
  const searchable = (pages?.length ?? 0) > 3 || !!query
  const needle = query.trim().toLowerCase()
  const visible = needle ? pages?.filter(p => [p.title, p.description, owners.get(p.botId)?.name].join(' ').toLowerCase().includes(needle)) : pages
  return { pages, owners, searchable, query, setQuery, visible }
}

export function useArtifactLabel(id: string) {
  const pages = useStore(s => s.artifacts)
  if (id === 'new') return t('New artifact')
  if (!pages) return t('Live artifacts')
  const page = pages.find(p => p.id === id)
  return page ? t('Change “{title}”', { title: page.title }) : t('Artifact no longer available')
}

export function useArtifactCard(card: ArtifactCard) {
  const pages = useStore(s => s.artifacts)
  const page = pages?.find(p => p.id === card.artifactId)
  return {
    id: page?.id,
    title: page?.title ?? card.title,
    label: page && card.draft ? t('Draft · Review before saving') : page ? (card.revision === 1 ? t('Created in Live artifacts') : t('Updated in Live artifacts'))
      : pages ? t('Artifact no longer available') : t('Live artifacts'),
  }
}

/** From either entry point the prompt goes through the normal conversation and queue. */
export function useArtifactPrompt(openChat: (bot: string) => void, target?: ArtifactSummary, initial?: string) {
  const bots = useStore(s => s.bots)
  const connected = useStore(s => s.connected)
  const [picked, pick] = useState<string>()
  const owner = target?.botId ?? initial
  const bot = owner ? bots.find(b => b.id === owner) : bots.find(b => b.id === picked) ?? bots[0]
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const locked = useRef(false)
  const ready = !!bot && connected && !sending && !!text.trim()
  const send = async () => {
    if (!bot || !ready || locked.current) return
    locked.current = true
    setSending(true)
    setError('')
    const database = stateNow().database
    try {
      await api('POST', '/api/bots/' + encodeURIComponent(bot.id) + '/messages', { text: text.trim(), artifactId: target?.id ?? 'new' })
      if (database === stateNow().database) {
        setText('')
        openChat(bot.id)
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      locked.current = false
      setSending(false)
    }
  }
  return { bots, bot, pick, text, setText, ready, sending, send, error: !connected ? t('Reconnecting…') : !bots.length ? t('No bots yet') : !bot ? t('Choose a bot') : error }
}

/** Keep untrusted report strings inside JSON even when they contain closing script tags. */
export function artifactHtml({ data, history, reports, refreshed, html, collections, records }: Artifact) {
  const groups = records && collections && Object.fromEntries(collections.map(c => [
    c.name, records.rows.filter(r => r.collection === c.name).map(({ id, values }) => ({ id, values })),
  ]))
  const json = JSON.stringify({ data, history, reports, refreshed, records: groups }).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
  // The bridge can only open an editor. The actual controls live outside this document.
  const bridge = groups ? `<script>(function(){
    function request(collection,id,values){
      if(navigator.userActivation && !navigator.userActivation.isActive)return;
      var m={openkumi:'record',collection:collection,id:id,values:values};
      if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify(m));
      else window.parent.postMessage(m,'*');
    }
    window.artifact.storage={add:function(name,values){request(name,undefined,values)},edit:function(name,id){request(name,id)}};
  })()</script>` : ''
  return '<script>window.artifact=' + json + '</script>' + bridge + html
}

/**
 * Where a page's reports come from: when the newest was saved, the automations that write them (from
 * the server's reading of their prompts) and when one runs next on its clock. None for a page without reports.
 */
export function reportState(page: Pick<Artifact, 'botId' | 'data' | 'reports' | 'writers'> | undefined, automations: Automation[]) {
  const files = page ? Object.values(page.reports) : []
  if (!page || !files.length) return undefined
  const writers = (page.writers ?? []).flatMap(id => automations.filter(a => a.id === id && a.botId === page.botId))
  // A watch's next time is its next look, which may not start a run.
  const upcoming = writers.flatMap(a => a.enabled && a.nextRunAt && a.trigger.kind === 'time' ? [a.nextRunAt] : [])
  return {
    saved: Math.max(...files.map(f => f.modified)),
    writers,
    working: writers.find(a => a.lastStatus === 'running'),
    next: upcoming.length ? Math.min(...upcoming) : undefined,
    /** Every source is a report, so a reread can only show what was saved last. */
    only: Object.keys(page.data).every(name => name in page.reports),
  }
}
export type ReportState = NonNullable<ReturnType<typeof reportState>>

/** What Refresh asks first on a page made from reports: a reread finds nothing new until a report is written. */
export function refreshQuestion(report: ReportState, bot: string) {
  const time = when(report.saved)
  const { working, writers } = report
  return {
    title: t('Get new data?'),
    text: working ? t('“{automation}” is writing a new report. This page updates when it’s saved.', { automation: working.title })
      : writers.length ? t('This page shows a report saved {time}. Refresh only reads it again. For new data, run the automation that writes it. That uses {bot}’s model and can take a few minutes.', { time, bot })
      : t('This page shows a report saved {time}. Refresh only reads it again. No automation writes this report, so ask {bot} in chat for new data.', { time, bot }),
    runs: working ? [] : writers.slice(0, 3).map(a => ({ id: a.id, label: t('Run “{automation}”', { automation: a.title }) })),
    reread: t('Just refresh'),
  }
}

/** One read when opened, then follow server events, including edits and refreshes on other devices. */
export function useArtifact(id: string, draft?: string) {
  const database = useStore(s => s.database)
  const connected = useStore(s => s.connected)
  const pages = useStore(s => s.artifacts)
  const automations = useStore(s => s.automations)
  const summary = pages?.find(p => p.id === id)
  const bot = useStore(s => s.bots.find(b => b.id === summary?.botId))
  // Which automations write the reports is worked out from their prompts, so look again when the bot's change.
  const prompts = useMemo(() => automations.filter(a => a.botId === summary?.botId).map(a => a.id + '\n' + a.prompt).join('\0'),
    [automations, summary?.botId])
  const endpoint = '/api/artifacts/' + encodeURIComponent(id)
  const [detail, setDetail] = useState<{ database: string; page: Artifact }>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reload, retry] = useState(0)
  useEffect(() => {
    if (!connected || !summary) return
    let current = true
    api<Artifact>('GET', endpoint).then(page => {
      if (current) {
        setDetail({ database, page })
        setError('')
      }
    }, e => { if (current) setError(e.message) })
    return () => { current = false }
  }, [database, connected, endpoint, summary, reload, prompts])
  const page = summary && detail?.database === database && detail.page.id === id ? detail.page : undefined
  const editor = useRecords(page, connected, draft)
  const html = useMemo(() => page && artifactHtml(page), [page])
  const report = useMemo(() => reportState(page, automations), [page, automations])
  const act = async (path: string) => {
    if (busy || !connected || !summary) return
    setBusy(true)
    setError('')
    try {
      await api('POST', path)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return {
    summary, html, connected, busy, editor, retry: () => retry(n => n + 1), report,
    /** Refresh asks this first when the page is made from reports. */
    question: report && refreshQuestion(report, bot?.name ?? ''),
    reread: () => act(endpoint + '/refresh'),
    /** Starts an automation that writes the page's report. The page is read again once the new report is saved. */
    run: (automation: string) => act('/api/automations/' + encodeURIComponent(automation) + '/run'),
    error: !connected ? t('Reconnecting…') : pages && !summary ? t('Artifact no longer available') : error,
  }
}

export type RecordRequest = { collection: string; id?: string; values?: RecordValues }
export type RecordEditor = ReturnType<typeof useRecords>
type Panel = 'list' | 'history' | 'backup' | 'edit' | 'remove' | 'erase' | 'export'
export const recordSummary = (row: ArtifactRecord) => Object.values(row.values).map(v =>
  typeof v === 'boolean' ? (v ? t('Yes') : t('No')) : String(v)).join(' · ')
export const changeName = (change: RecordChange) => !change.after ? t('Deleted') : change.before ? t('Edited') : t('Added')

function useRecords(page: Artifact | undefined, connected: boolean, draft?: string) {
  const [panel, show] = useState<Panel>()
  const [name, select] = useState('')
  const [query, search] = useState('')
  const [backup, setBackup] = useState<{ date: string; rows: ArtifactRecord[] }>()
  const [entry, setEntry] = useState<{ restoring?: boolean; id?: string; proposal?: string; values: RecordValues; revision: number; version: number }>()
  const [error, fail] = useState('')
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [limit, setLimit] = useState(40)
  const books = page?.collections ?? []
  const collection = books.find(c => c.name === name) ?? books[0]
  const records = page?.records
  const removing = panel === 'remove' ? records?.rows.find(r => r.id === entry?.id) : undefined
  const path = '/api/artifacts/' + encodeURIComponent(page?.id ?? '')
  const source = panel === 'backup' ? backup?.rows : records?.rows
  const rows = source?.filter(r => r.collection === collection?.name && (!query || recordSummary(r).toLowerCase().includes(query.toLowerCase()))) ?? []
  const changes = records?.changes.filter(c => (c.after ?? c.before)?.collection === collection?.name) ?? []
  const open = (next?: Panel) => {
    if (lock.current) return
    fail('')
    show(next)
    if (next === 'list' || next === 'backup' || !next) { search(''); setLimit(40) }
    if (next !== 'backup') setBackup(undefined)
    if (next === 'erase' && records && page) setEntry({ values: {}, revision: page.revision, version: records.version })
  }
  async function recover(date: string) {
    if (lock.current || !connected) return
    lock.current = true
    setBusy(true)
    fail('')
    try {
      const rows = await api<ArtifactRecord[]>('GET', path + '/backups/' + encodeURIComponent(date))
      setBackup({ date, rows })
      search('')
      setLimit(40)
      show('backup')
    } catch (e) { fail((e as Error).message) }
    finally { lock.current = false; setBusy(false) }
  }
  function edit({ collection: key, id, values = {} }: RecordRequest, proposal?: string, restoring = false) {
    const group = books.find(c => c.name === key)
    if (!page || !group || !records || lock.current) return
    const saved = records.rows.find(r => r.collection === key && r.id === id)
    if (id !== undefined && !saved && !restoring) return
    const initial: RecordValues = {}
    for (const f of group.fields) {
      const value = saved && !restoring ? saved.values[f.name] : values[f.name]
      if (value !== undefined) initial[f.name] = value
      else if (!f.optional && f.type === 'boolean') initial[f.name] = false
      else if (!saved && f.type === 'date' && !f.optional) {
        const now = new Date()
        initial[f.name] = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
      }
    }
    select(key)
    setEntry({ id, proposal, restoring, values: initial, revision: page.revision, version: records.version })
    open('edit')
  }
  const reviewed = useRef('')
  useEffect(() => {
    if (panel || !draft || !records || !connected || !/^\d+$/.test(draft) || reviewed.current === path + '/' + draft) return
    let current = true
    api<RecordDraft>('GET', path + '/draft/' + draft).then(d => {
      if (!current) return
      reviewed.current = path + '/' + draft
      edit(d, d.proposal)
    }, e => {
      if (!current) return
      reviewed.current = path + '/' + draft
      show('list')
      fail(e.message)
    })
    return () => { current = false }
  }, [path, draft, records, connected, panel])
  const stale = entry && (entry.version !== records?.version || entry.revision !== page?.revision)
  const ready = connected && !busy && !stale && !!entry && collection?.fields.every(f =>
    f.optional || String(entry.values[f.name] ?? '').trim().length > 0)
  async function save() {
    if (lock.current || !entry || !connected || stale || !collection || !page) return
    if (panel !== 'erase' && panel !== 'remove' && (panel !== 'edit' || !ready)) return
    lock.current = true
    setBusy(true)
    fail('')
    try {
      const { version, revision, id, proposal } = entry
      if (panel === 'erase') await api('DELETE', path, { version, revision })
      else {
        const values: RecordValues = {}
        if (panel !== 'remove') for (const f of collection.fields) {
          const v = entry.values[f.name]
          if (v === undefined || v === '') continue
          if (f.type === 'number' && typeof v === 'string') {
            const decimal = v.trim().replace(',', '.')
            const n = Number(decimal)
            if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(decimal) || !Number.isFinite(n)) throw new Error(t('Check the number in {field}.', { field: f.label }))
            values[f.name] = n
          } else values[f.name] = v
        }
        await api('POST', path + '/records', {
          version, revision, id, proposal, collection: collection.name, values,
          action: panel === 'remove' ? 'delete' : entry.restoring ? 'restore' : id ? 'update' : 'insert',
        })
      }
      show(undefined)
    } catch (e) { fail((e as Error).message) }
    finally { lock.current = false; setBusy(false) }
  }
  const title = panel === 'backup' ? t('Backup') : panel === 'history' ? t('Recent changes') : panel === 'remove' ? t('Delete entry?') :
    panel === 'erase' ? t('Delete artifact?') : panel === 'export' ? t('Export records') :
    panel === 'edit' ? (entry?.restoring ? t('Restore entry') : entry?.proposal ? t('Review draft') : entry?.id ? t('Edit entry') : t('New entry')) : t('Records')
  return {
    backups: records?.backups ?? [], recover, date: backup?.date,
    enabled: !!records, count: records?.rows.length ?? 0, pageTitle: page?.title, title, panel, open, books, collection, entry,
    ready, busy, save, query, search, fail, connected, removing,
    error: stale && (panel === 'edit' || panel === 'remove' || panel === 'erase') ? t('This changed on another device. Close and reopen to review the latest version.') : error,
    choose: (key: string) => { select(key); search(''); setLimit(40) },
    rows: rows.slice(0, limit), more: rows.length > limit ? () => setLimit(limit + 40) : undefined, changes,
    request: (r: RecordRequest) => { if (!panel) edit(r) },
    add: () => edit({ collection: collection.name }),
    edit: (r: ArtifactRecord) => edit(r),
    restore: (r: ArtifactRecord) => edit(r, undefined, true),
    set: (field: string, value: string | boolean) => setEntry(prev => prev && { ...prev, values: { ...prev.values, [field]: value } }),
    file: (format: 'csv' | 'json') => ({ path: path + '/export/' + collection.name + '/' + format, name: collection.name + '.' + format }),
  }
}
