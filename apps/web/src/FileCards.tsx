// Files in a conversation that are no photo, on the computer: one as a card that shows what is in it
// (a page, a slide, the first rows or lines, a frame of a video, a sound to play where it is), several
// as one list. A click opens the file over the conversation, in the viewers the Files tab has (the
// pages of a PDF or the words the bot reads of it, a table, a player), with Download and, on the
// computer running OpenKumi, Open on this Mac. What each kind shows is shared with the phone
// (@openkumi/client/fileCards).
import { type ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { Attachment, FileFacts } from '@openkumi/shared'
import { keptAt, previewAt, sizeOf } from '@openkumi/client/attachments'
import { CARD_TEXT, type CardKind, badgeOf, cardKind, clock, factsLine, firstLines, hasPicture, markdownLine, middle, pdfWordsAt, readsText, useFileFacts, useFileText } from '@openkumi/client/fileCards'
import { type PdfReading, opensInItsApp, readTable } from '@openkumi/client/workspace'
import { t } from '@openkumi/client/i18n'
import { usePicture } from './Attachments'
import { DownloadAll } from './Gallery'
import { Icon } from './Icon'
import { Markdown } from './Markdown'
import { Dialog } from './Modals'
import { OtherFile, PdfPages, PdfText, SoundPlayer, TableView, VideoPlayer, useBlob } from './Preview'
import { onServer } from './settingsUi'
import { api, download, useStore } from './store'

/** The most of a sound played from its card: a larger one opens in the viewer, which says where to play it. */
const CARD_SOUND = 300 * 1024 * 1024

/** Saves a copy of a file a conversation keeps onto this computer, through the app's usual "save as". */
const save = (threadId: string, file: Attachment) => void download(keptAt(threadId, file.id), file.name).catch(() => {})

/** The files that are no photo: one as a card, several as a list, each opening the viewer. */
export function FileCards({ threadId, files }: { threadId: string; files: Attachment[] }) {
  const [open, setOpen] = useState<number | null>(null)
  if (!files.length) return null
  return (
    <>
      {files.length === 1 ? (
        <FileCard threadId={threadId} file={files[0]} open={() => setOpen(0)} />
      ) : (
        <div className="file-many">
          <div className="file-list">
            {files.map((f, n) => <FileRow key={f.id} threadId={threadId} file={f} open={() => setOpen(n)} />)}
          </div>
          <div className="gallery-foot">
            <span className="gallery-words">{t('{count, plural, one {# file} other {# files}}', { count: files.length })} · {sizeOf(files.reduce((sum, f) => sum + f.size, 0))}</span>
            <DownloadAll threadId={threadId} files={files} />
          </div>
        </div>
      )}
      {open !== null && <FileViewer threadId={threadId} files={files} at={open} close={() => setOpen(null)} />}
    </>
  )
}

/** A name on one line that keeps its end (and so its kind) whatever room there is: only its start gives way. */
function EndKept({ name, className = '' }: { name: string; className?: string }) {
  // By characters, not code units, so an emoji is never cut in two.
  const chars = Array.from(name)
  const cut = Math.max(0, chars.length - 10)
  return (
    <span className={`end-kept ${className}`} title={name}>
      <span>{chars.slice(0, cut).join('')}</span>
      <span>{chars.slice(cut).join('')}</span>
    </span>
  )
}

/** A file's badge: a few letters on its kind's colour. */
function Badge({ name, kind, big }: { name: string; kind: CardKind; big?: boolean }) {
  const { tag, color } = badgeOf(name, kind)
  if (kind === 'archive') return <span className={`fc-badge${big ? ' big' : ''}`} style={{ background: color }}><Icon name="archive" size={big ? 20 : 15} /></span>
  return <span className={`fc-badge${big ? ' big' : ''}`} style={{ background: color }}>{tag}</span>
}

/** One file: what is in it, then its name and what it is. */
function FileCard({ threadId, file, open }: { threadId: string; file: Attachment; open: () => void }) {
  const kind = cardKind(file.name, file.type)
  const facts = useFileFacts(threadId, file)
  if (kind === 'sound' && file.size <= CARD_SOUND) return <SoundCard threadId={threadId} file={file} facts={facts} />
  const top = hasPicture(kind) ? <PictureTop threadId={threadId} file={file} kind={kind} facts={facts} /> : readsText(kind) ? <TextTop threadId={threadId} file={file} kind={kind} /> : null
  return (
    <button className={`file-card${top ? '' : ' small'}`} onClick={open} title={t('Open {name}', { name: file.name })}>
      {top}
      <span className="fc-foot">
        {kind !== 'video' && <Badge name={file.name} kind={kind} big={!top} />}
        <span className="fc-text">
          <span className="fc-name">{middle(file.name, 80)}</span>
          <span className="fc-meta">{factsLine(file, kind, facts)}</span>
        </span>
        {!top && <Icon name="chevron" size={13} />}
      </span>
    </button>
  )
}

/** The first page, slide or sheet, or a frame of a video, as the computer drew it. None where it draws none. */
function PictureTop({ threadId, file, kind, facts }: { threadId: string; file: Attachment; kind: CardKind; facts: FileFacts | null }) {
  const { url, gone } = usePicture(previewAt(threadId, file.id))
  if (gone) return null
  return (
    <span className={`fc-thumb ${kind === 'video' ? 'wide' : kind === 'slides' ? 'wide page' : 'page'}`}>
      {url ? <img src={url} alt="" /> : <span className="spinner" />}
      {kind === 'video' && <span className="fc-play"><Icon name="play" size={18} /></span>}
      {kind === 'video' && !!facts?.seconds && <span className="fc-length">{clock(facts.seconds)}</span>}
    </span>
  )
}

/** The first rows of a table, or the first lines of a text, as the app writes them. */
function TextTop({ threadId, file, kind }: { threadId: string; file: Attachment; kind: CardKind }) {
  const text = useFileText(threadId, file, true, CARD_TEXT)
  const table = useMemo(() => (kind === 'table' && typeof text === 'string' ? readTable(text, /\.tsv$/i.test(file.name), 5) : null), [kind, text, file.name])
  if (text instanceof Error || (typeof text === 'string' && !text.trim())) return null
  if (text === null) return <span className="fc-lines"><span className="spinner" /></span>
  if (table) {
    return (
      <span className="fc-table">
        <table>
          <thead><tr>{table.header.slice(0, 4).map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
          <tbody>{table.rows.map((r, n) => <tr key={n}>{r.slice(0, 4).map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody>
        </table>
        <span className="fc-fade" />
      </span>
    )
  }
  return (
    <span className={`fc-lines${kind === 'markdown' ? ' md' : ''}`}>
      {kind === 'markdown' ? (
        firstLines(text, 10)
          .split('\n')
          .map((line, n) => {
            const md = markdownLine(line)
            return <span key={n} className={`fc-md${md.heading === 1 ? ' h1' : md.heading ? ' h' : ''}${md.done ? ' done' : ''}`}>{md.text || ' '}</span>
          })
      ) : (
        <pre>{firstLines(text)}</pre>
      )}
      <span className="fc-fade" />
    </span>
  )
}

/** A sound, played where it is: its wave to see where it is and click to jump. */
function SoundCard({ threadId, file, facts }: { threadId: string; file: Attachment; facts: FileFacts | null }) {
  const [wanted, setWanted] = useState(false)
  const { src, failed } = useBlob(keptAt(threadId, file.id), wanted)
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [length, setLength] = useState(0)
  const [broken, setBroken] = useState(false)
  const total = length || facts?.seconds || 0
  // Played as soon as it has come, as it was asked to.
  useEffect(() => {
    if (src) void audio.current?.play().catch(() => {})
  }, [src])
  const toggle = () => {
    if (!src) return setWanted(true)
    const a = audio.current
    if (a) a.paused ? void a.play().catch(() => {}) : a.pause()
  }
  const peaks = facts?.peaks ?? Array.from({ length: 48 }, () => 0.22)
  const at = total ? time / total : 0
  return (
    <div className="file-card sound">
      <div className="fc-sound">
        <button className="fc-sound-play" aria-label={playing ? t('Pause') : t('Play {name}', { name: file.name })} onClick={toggle} disabled={failed || broken}>
          {wanted && !src && !failed ? <span className="spinner" /> : <Icon name={playing ? 'pause' : 'play'} size={16} />}
        </button>
        <div
          className="fc-wave"
          role="slider"
          tabIndex={0}
          aria-label={t('Where in {name}', { name: file.name })}
          aria-valuemin={0}
          aria-valuemax={Math.round(total)}
          aria-valuenow={Math.round(time)}
          onClick={(e) => {
            if (!audio.current || !total) return
            const box = e.currentTarget.getBoundingClientRect()
            audio.current.currentTime = ((e.clientX - box.left) / box.width) * total
          }}
          onKeyDown={(e) => {
            const a = audio.current
            if (e.key === ' ') return e.preventDefault(), toggle()
            if (!a || !total || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return
            e.preventDefault()
            a.currentTime = Math.max(0, Math.min(total, a.currentTime + (e.key === 'ArrowRight' ? 5 : -5)))
          }}
        >
          {peaks.map((p, i) => <i key={i} style={{ height: `${Math.max(10, p * 100)}%` }} className={(i + 0.5) / peaks.length <= at ? 'played' : undefined} />)}
        </div>
        <span className="fc-time">{clock(playing || time ? time : total)}</span>
      </div>
      <div className="fc-sound-name">
        <EndKept name={file.name} />
        <button className="icon" onClick={() => save(threadId, file)} title={t('Save a copy of {name}', { name: file.name })}><Icon name="download" size={13} /></button>
      </div>
      {(failed || broken) && <div className="fc-sound-note">{t('This recording could not be played here. Download it to play it.')}</div>}
      {src && (
        <audio
          ref={audio}
          src={src}
          preload="metadata"
          onLoadedMetadata={(e) => setLength(e.currentTarget.duration)}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={() => setBroken(true)}
        />
      )}
    </div>
  )
}

/** One file of several, as a row: a small picture of it (or its badge), its name and what it is. */
function FileRow({ threadId, file, open }: { threadId: string; file: Attachment; open: () => void }) {
  const kind = cardKind(file.name, file.type)
  const facts = useFileFacts(threadId, file)
  const { url, gone } = usePicture(hasPicture(kind) ? previewAt(threadId, file.id) : '')
  return (
    <button className="file-row-card" onClick={open} title={t('Open {name}', { name: file.name })}>
      {hasPicture(kind) && !gone ? <span className="fr-thumb">{url && <img src={url} alt="" />}</span> : <Badge name={file.name} kind={kind} big />}
      <span className="fc-text">
        <EndKept name={file.name} className="fc-name one" />
        <span className="fc-meta">{factsLine(file, kind, facts)}</span>
      </span>
    </button>
  )
}

/** The name of the bot whose conversation it is, for what its viewers say about what the bot reads. */
const useBotName = (threadId: string) =>
  useStore((s) => {
    const thread = s.threads.find((th) => th.id === threadId)
    return s.bots.find((b) => b.id === thread?.botId)?.name ?? t('the bot')
  })

/** The files over the conversation, one at a time, with ← and → between several. */
export function FileViewer({ threadId, files, at, close }: { threadId: string; files: Attachment[]; at: number; close: () => void }) {
  const [n, setN] = useState(at)
  const file = files[n] ?? files[0]
  const kind = cardKind(file.name, file.type)
  const facts = useFileFacts(threadId, file)
  const [words, setWords] = useState(false)
  const many = files.length > 1
  const go = (to: number) => {
    setN((to + files.length) % files.length)
    setWords(false)
    setError('')
  }
  useEffect(() => {
    if (!many) return
    const onKey = (e: KeyboardEvent) => {
      // Not while writing, inside a PDF's find box, or in a player, whose arrows move along what it plays.
      if (e.defaultPrevented || (e.target as HTMLElement)?.closest?.('input, textarea, [contenteditable], audio, video, [role="slider"]')) return
      if (e.key === 'ArrowRight') go(n + 1)
      if (e.key === 'ArrowLeft') go(n - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const [error, setError] = useState('')
  const openHere =
    onServer() && opensInItsApp(file.name)
      ? () => {
          setError('')
          api('POST', '/api/reveal', { threadId, file: file.id, open: true }).catch((e) => setError((e as Error).message))
        }
      : undefined
  return (
    <Dialog title={file.name} close={close} full>
      <div className="fv-bar">
        <Badge name={file.name} kind={kind} />
        <span className="fv-meta">{factsLine(file, kind, facts)}</span>
        {many && (
          <span className="fv-step">
            <button className="icon" onClick={() => go(n - 1)} title={t('Previous')} aria-label={t('Previous')}><Icon name="back" size={14} /></button>
            {t('{at} of {count}', { at: n + 1, count: files.length })}
            <button className="icon" onClick={() => go(n + 1)} title={t('Next')} aria-label={t('Next')}><Icon name="chevron" size={14} /></button>
          </span>
        )}
        <span className="grow" />
        {error && <span className="fv-error" title={error}>{error}</span>}
        {kind === 'pdf' && (
          <span className="segmented" role="group">
            <button className={words ? '' : 'active'} aria-pressed={!words} onClick={() => setWords(false)}>{t('Pages')}</button>
            <button className={words ? 'active' : ''} aria-pressed={words} onClick={() => setWords(true)}>{t('Text')}</button>
          </span>
        )}
        {openHere && <button onClick={openHere}><Icon name="external" size={14} /> {t('Open on this Mac')}</button>}
        <button onClick={() => save(threadId, file)}><Icon name="download" size={14} /> {t('Download')}</button>
      </div>
      <div className="fv-body" key={file.id}>
        <FileBody threadId={threadId} file={file} kind={kind} facts={facts} words={words} openHere={openHere} />
      </div>
    </Dialog>
  )
}

function FileBody({ threadId, file, kind, facts, words, openHere }: { threadId: string; file: Attachment; kind: CardKind; facts: FileFacts | null; words: boolean; openHere?: () => void }) {
  const url = keptAt(threadId, file.id)
  const botName = useBotName(threadId)
  const elsewhere = (note: string) => <OtherFile path={file.name} size={file.size} note={note} openHere={openHere} save={() => save(threadId, file)} />
  const tooLarge = elsewhere(t('This file is too large to play here. Download it to play it.'))
  if (kind === 'pdf') return words ? <PdfWords threadId={threadId} file={file} botName={botName} /> : <Suspense fallback={<p className="muted pv-message">{t('Loading…')}</p>}><PdfPages url={url} /></Suspense>
  if (kind === 'video') return <VideoPlayer url={url} name={file.name} size={file.size} tooLarge={tooLarge} />
  if (kind === 'sound') return <SoundPlayer url={url} name={file.name} size={file.size} tooLarge={tooLarge} />
  if (readsText(kind)) return <TextBody threadId={threadId} file={file} kind={kind} />
  if (kind === 'document' || kind === 'sheet' || kind === 'slides') return <FirstPage threadId={threadId} file={file} kind={kind} fallback={elsewhere(t('This kind of file cannot be shown here. Download it, or open it in its app.'))} />
  if (kind === 'archive' && facts?.inside) {
    return (
      <div className="pv">
        <div className="pv-pad">
          <div className="fv-inside">
            <h3>{t('Inside')}</h3>
            {facts.inside.map((f) => <div key={f.name} className="fv-inside-row"><span>{f.name}</span><span>{sizeOf(f.size)}</span></div>)}
            {(facts.files ?? 0) > facts.inside.length && <div className="fv-inside-row muted">{t('{count, plural, one {# more file} other {# more files}}', { count: (facts.files ?? 0) - facts.inside.length })}</div>}
          </div>
          <p className="muted fv-note">{t('OpenKumi cannot open a ZIP. Download it, or ask the bot to unpack it and show you what is inside.')}</p>
        </div>
      </div>
    )
  }
  return elsewhere(t('This kind of file cannot be shown here. Download it, or open it in its app.'))
}

/** The words the bot reads of a PDF the conversation keeps. */
function PdfWords({ threadId, file, botName }: { threadId: string; file: Attachment; botName: string }) {
  const [state, setState] = useState<{ reading: PdfReading | null; error: string }>({ reading: null, error: '' })
  useEffect(() => {
    let live = true
    api<PdfReading>('GET', pdfWordsAt(threadId, file.id)).then(
      (reading) => live && setState({ reading, error: '' }),
      (e) => live && setState({ reading: null, error: (e as Error).message }),
    )
    return () => void (live = false)
  }, [threadId, file.id])
  return <PdfText reading={state.reading} error={state.error} botName={botName} />
}

/** A table, a Markdown file written out, or any other text as it is. */
function TextBody({ threadId, file, kind }: { threadId: string; file: Attachment; kind: CardKind }) {
  const text = useFileText(threadId, file, true)
  if (text instanceof Error) return <p className="muted pv-message">{text.message}</p>
  if (text === null) return <p className="muted pv-message">{t('Loading…')}</p>
  if (kind === 'table') return <TableView text={text} tabs={/\.tsv$/i.test(file.name)} />
  return (
    <div className="pv">
      <div className="pv-pad">
        <div className="fv-text">{kind === 'markdown' ? <Markdown text={text} /> : <pre>{text}</pre>}</div>
      </div>
    </div>
  )
}

/** A Word, Excel or PowerPoint file (and kin) by its first page, as the computer drew it: the whole of it opens in its app. */
function FirstPage({ threadId, file, kind, fallback }: { threadId: string; file: Attachment; kind: CardKind; fallback: ReactNode }) {
  const { url, gone } = usePicture(previewAt(threadId, file.id))
  if (gone) return <>{fallback}</>
  return (
    <div className="pv">
      <div className="pv-pad fv-first">
        {url ? <img src={url} alt={file.name} className={kind === 'slides' ? 'slide' : kind === 'sheet' ? 'sheet' : 'page'} /> : <span className="spinner" />}
        <p className="muted fv-note">{kind === 'slides' ? t('This is the first slide. Open it in its app, or download it, to see all of it.') : kind === 'sheet' ? t('This is the first sheet. Open it in its app, or download it, to see all of it.') : t('This is the first page. Open it in its app, or download it, to see all of it.')}</p>
      </div>
    </div>
  )
}
