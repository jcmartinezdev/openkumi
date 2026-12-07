// A bot's earlier conversations, and a search through everything that was said to it and by it.
// A bot has one conversation; when its owner starts fresh, the one so far is set aside and listed
// here, where it can be read, searched, continued or deleted.
import { useEffect, useRef, useState } from 'react'
import type { Bot, HistoryMatch, Thread } from '@openkumi/shared'
import { locale, t } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { usePrefs } from './prefs'
import { api, navigate, useStore } from './store'

/** A date as it is said: "3 Nov", with the year when it is not this one. */
export function day(time: number): string {
  const date = new Date(time)
  return date.toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })
}

/** The time a conversation spans: one day, or from one to another. */
const span = (t: Thread) => (day(t.createdAt) === day(t.archivedAt ?? t.updatedAt) ? day(t.createdAt) : `${day(t.createdAt)} – ${day(t.archivedAt ?? t.updatedAt)}`)

/** `text` with the words that were searched for marked. */
function Marked({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return <>{text}</>
  const pattern = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  return <>{text.split(pattern).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</>
}

export function History({ bot, open, setOpen }: { bot: Bot; open: boolean; setOpen: (open: boolean) => void }) {
  const threads = useStore((s) => s.threads)
  const { confirmDelete } = usePrefs()
  const [query, setQuery] = useState('')
  /** What the search found, or null while nothing has been asked or the answer is on its way. */
  const [matches, setMatches] = useState<HistoryMatch[] | null>(null)
  const [error, setError] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)

  const earlier = threads.filter((t) => t.botId === bot.id && !t.parentId && t.archivedAt).sort((a, b) => b.archivedAt! - a.archivedAt!)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const searching = words.length > 0

  useEffect(() => {
    if (!open) return
    setQuery('')
    setError('')
    search.current?.focus()
    const outside = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener('mousedown', outside)
    return () => window.removeEventListener('mousedown', outside)
  }, [open])

  // Asks a moment after the typing stops; an answer to an earlier question is dropped.
  useEffect(() => {
    setMatches(null)
    if (!open || !searching) return
    let stale = false
    const wait = setTimeout(() => {
      api<{ matches: HistoryMatch[] }>('GET', `/api/bots/${bot.id}/search?q=${encodeURIComponent(query)}`).then(
        (found) => !stale && (setMatches(found.matches), setError('')),
        (e) => !stale && setError(e.message),
      )
    }, 180)
    return () => ((stale = true), clearTimeout(wait))
  }, [query, open, bot.id])

  const go = (threadId: string, itemId = 0) => (setOpen(false), navigate(bot.id, threadId, itemId))
  const remove = (thread: Thread) => {
    if (confirmDelete && !confirm(t('Delete the conversation “{title}”? This cannot be undone.', { title: thread.title }))) return
    api('DELETE', `/api/threads/${thread.id}`).catch((e) => setError(e.message))
  }

  return (
    <div className="earlier" ref={root}>
      <button className={`icon ${open ? 'on' : ''}`} title={t('Earlier conversations')} aria-label={t('Earlier conversations')} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="history" size={17} />
      </button>
      {open && (
        <div className="earlier-pop" role="dialog" aria-label={t('Earlier conversations with {name}', { name: bot.name })} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false))}>
          <label className="model-search">
            <Icon name="search" size={14} />
            <input ref={search} value={query} placeholder={t('Search what was said with {name}', { name: bot.name })} aria-label={t('Search conversations')} spellCheck={false} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <div className="earlier-list">
            {error && <div className="notice error">{error}</div>}
            {searching ? (
              <>
                {matches?.map((m) => {
                  const thread = threads.find((th) => th.id === m.threadId)
                  return (
                    <button key={m.itemId} className="earlier-row" onClick={() => go(m.threadId, m.itemId)}>
                      <span className="earlier-meta">
                        <strong>{m.from === 'user' ? t('You') : m.from === 'bot' ? bot.name : m.from === 'automation' ? t('An automation') : m.from === 'other' ? (m.name ?? t('Another bot')) : t('A subagent')}</strong>
                        <span>{thread?.archivedAt ? t('{day} · earlier conversation', { day: day(m.createdAt) }) : day(m.createdAt)}</span>
                      </span>
                      <span className="earlier-snippet"><Marked text={m.snippet} words={words} /></span>
                    </button>
                  )
                })}
                {matches?.length === 0 && <div className="earlier-empty">{t('Nothing was said with all of these words.')}</div>}
              </>
            ) : (
              <>
                {earlier.map((thread) => (
                  <div key={thread.id} className="item">
                    <button className="earlier-row" onClick={() => go(thread.id)}>
                      <span className="earlier-title">{thread.title}</span>
                      <span className="earlier-meta"><span>{span(thread)}</span></span>
                    </button>
                    <button className="icon reveal" title={t('Delete this conversation')} aria-label={t('Delete the conversation {title}', { title: thread.title })} onClick={() => remove(thread)}>
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                ))}
                {!earlier.length && <div className="earlier-empty">{t('Nothing has been set aside yet. When you start fresh, the conversation so far is kept here, and can be continued.')}</div>}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
