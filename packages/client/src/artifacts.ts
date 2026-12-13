import { useEffect, useMemo, useRef, useState } from 'react'
import type { Artifact, ArtifactCard, ArtifactSummary } from '@openkumi/shared'
import { locale, t } from './i18n'
import { api, stateNow, useStore } from './store'

export const examples = () => [
  t('Show your automation runs and token usage over the last 24 hours. Refresh hourly.'),
  t('Turn my latest report into an interactive page with filters and a trend chart.'),
  t('Build a project tracker from my connected tools. Group open issues by status.'),
]

export function frequency(every: number) {
  if (!every) return t('Manual refresh')
  if (every === 60) return t('Hourly')
  if (every === 1440) return t('Daily')
  if (every % 60 === 0) return t('Every {n} hours', { n: every / 60 })
  return t('Every {n} min', { n: every })
}

export function when(at: number) {
  const d = new Date(at)
  const date = d.toDateString() === new Date().toDateString() ? {} : { month: 'short', day: 'numeric' } as const
  return d.toLocaleString(locale(), { ...date, hour: '2-digit', minute: '2-digit' })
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
    label: page ? (card.revision === 1 ? t('Created in Live artifacts') : t('Updated in Live artifacts'))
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
export function artifactHtml({ data, history, reports, refreshed, html }: Artifact) {
  const json = JSON.stringify({ data, history, reports, refreshed }).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
  return '<script>window.artifact=' + json + '</script>' + html
}

/** One read when opened, then follow server events, including edits and refreshes on other devices. */
export function useArtifact(id: string) {
  const database = useStore(s => s.database)
  const connected = useStore(s => s.connected)
  const pages = useStore(s => s.artifacts)
  const summary = pages?.find(p => p.id === id)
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
  }, [database, connected, endpoint, summary?.revision, summary?.attempted, reload])
  const page = summary && detail?.database === database && detail.page.id === id ? detail.page : undefined
  const html = useMemo(() => page && artifactHtml(page), [page])
  const refresh = async () => {
    if (busy || !connected || !summary) return
    setBusy(true)
    setError('')
    try {
      await api('POST', endpoint + '/refresh')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return {
    summary, html, refresh, connected, busy, retry: () => retry(n => n + 1),
    error: !connected ? t('Reconnecting…') : pages && !summary ? t('Artifact no longer available') : error,
  }
}
