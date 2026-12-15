// The photos and videos a bot showed its owner, as one gallery in the conversation: one photo
// large, a few side by side, many as six tiles, the last saying how many more there are. Under a
// gallery of more than one, what it holds and one button that downloads exactly those, into a
// folder the person picks. A tile opens them all large, to go through with the arrows. Tiles are
// drawn from the small previews the computer makes, or the photo itself where it makes none.
import { useEffect, useState } from 'react'
import type { Attachment } from '@openkumi/shared'
import { galleryTiles, galleryWords, isVideo, keptAt, mediaAt, previewAt } from '@openkumi/client/attachments'
import { t } from '@openkumi/client/i18n'
import { usePicture } from './Attachments'
import { desktop, inDesktopApp } from './desktop'
import { Icon } from './Icon'
import { Dialog } from './Modals'
import { api, download, request, serverFile } from './store'

export function Gallery({ threadId, files }: { threadId: string; files: Attachment[] }) {
  const [viewing, setViewing] = useState<number | null>(null)
  const { shown, more } = galleryTiles(files.length)
  const many = files.length > 1
  return (
    <div className={`gallery${many ? '' : ' lone'}`}>
      <div className={`gallery-tiles n${Math.min(shown, 6)}`}>
        {files.slice(0, shown).map((f, n) => (
          <Tile key={f.id} threadId={threadId} file={f} more={n === shown - 1 ? more : 0} lone={!many} view={() => setViewing(n)} />
        ))}
      </div>
      {many && (
        <div className="gallery-foot">
          <span className="gallery-words">{galleryWords(files)}</span>
          <DownloadAll threadId={threadId} files={files} />
        </div>
      )}
      {viewing !== null && <Viewer threadId={threadId} files={files} at={viewing} go={setViewing} close={() => setViewing(null)} />}
    </div>
  )
}

/** A tile: the preview of a photo or video, or the photo itself where the computer makes no preview. */
function Tile({ threadId, file, more, lone, view }: { threadId: string; file: Attachment; more: number; lone: boolean; view: () => void }) {
  const video = isVideo(file.type)
  const small = usePicture(previewAt(threadId, file.id))
  // No preview from this computer: the photo itself (a video has only its mark then), kept only while the tile is shown.
  const whole = useOwnPicture(small.gone && !video ? keptAt(threadId, file.id) : '')
  const [broken, setBroken] = useState(false)
  const url = broken ? null : (small.url ?? whole.url)
  const label = more ? t('{count} more photos and videos', { count: more }) : video ? t('Play {name}', { name: file.name }) : t('Open {name}', { name: file.name })
  return (
    <span className="gallery-tile">
      <button className="gallery-open" title={file.name} aria-label={label} onClick={view}>
        {url ? <img src={url} alt="" draggable={false} onError={() => setBroken(true)} /> : !broken && (!small.gone || (!video && !whole.gone)) ? <span className="spinner" /> : <Icon name={video ? 'video' : 'image'} size={22} />}
        {video && !more && <span className="gallery-play"><Icon name="play" size={lone ? 26 : 18} /></span>}
        {!!more && <span className="gallery-more">+{more}</span>}
      </button>
      {lone && (
        <button className="gallery-save" title={t('Download')} aria-label={t('Download {name}', { name: file.name })} onClick={() => void download(keptAt(threadId, file.id), file.name).catch(() => {})}>
          <Icon name="download" size={15} />
        </button>
      )}
    </span>
  )
}

/** Downloads exactly what is in the gallery into one folder the person picks, saying how far it has got. */
export function DownloadAll({ threadId, files }: { threadId: string; files: Attachment[] }) {
  const [state, setState] = useState<{ done: number } | { into: string } | { error: string } | null>(null)
  const working = !!state && 'done' in state
  const go = async () => {
    // Outside the desktop app there is no folder to pick: each goes where the browser puts downloads.
    if (!inDesktopApp || !desktop.chooseFolder || !desktop.startFile) {
      for (const f of files) await download(keptAt(threadId, f.id), f.name).catch(() => {})
      return
    }
    const folder = await desktop.chooseFolder()
    if (!folder) return
    try {
      for (const [n, f] of files.entries()) {
        setState({ done: n })
        await saveInto(folder.id, keptAt(threadId, f.id), f.name)
      }
      setState({ into: folder.name })
    } catch (e) {
      setState({ error: (e as Error).message })
    }
  }
  return (
    <>
      {state && 'into' in state && <span className="gallery-note"><Icon name="check" size={13} />{t('In {folder}', { folder: state.into })}</span>}
      {state && 'error' in state && <span className="gallery-note bad" title={state.error}>{t('Not all were downloaded')}</span>}
      <button className="gallery-all" onClick={() => void go()} disabled={working}>
        {working ? <span className="spinner" /> : <Icon name="download" size={14} />}
        {working ? t('{at} of {count}', { at: (state as { done: number }).done + 1, count: files.length }) : t('Download {count}…', { count: files.length })}
      </button>
    </>
  )
}

/** How much of a file is gathered before it is handed to the app to write. */
const PART = 4 * 1024 * 1024

/** Fetches a file of the server into a folder picked, a part at a time: a large video is never held whole. */
async function saveInto(folder: string, at: string, name: string) {
  const res = await request('GET', at)
  const { id } = await desktop.startFile!(folder, name)
  let ok = false
  try {
    const reader = res.body!.getReader()
    let parts: Uint8Array[] = []
    let size = 0
    const hand = async () => {
      const part = new Uint8Array(size)
      let at = 0
      for (const p of parts) {
        part.set(p, at)
        at += p.length
      }
      parts = []
      size = 0
      await desktop.writeFile!(id, part)
    }
    for (;;) {
      const { done, value } = await reader.read()
      if (value) parts.push(value), (size += value.length)
      if (size >= PART || (done && size)) await hand()
      if (done) break
    }
    ok = true
  } finally {
    await desktop.endFile!(id, ok)
  }
}

/** The gallery large, one at a time: the arrows (on screen or the keyboard's) go through them. */
function Viewer({ threadId, files, at, go, close }: { threadId: string; files: Attachment[]; at: number; go: (n: number) => void; close: () => void }) {
  const file = files[at]
  const many = files.length > 1
  const step = (by: number) => go((at + by + files.length) % files.length)
  useEffect(() => {
    if (!many) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') (e.preventDefault(), step(-1))
      else if (e.key === 'ArrowRight') (e.preventDefault(), step(1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  return (
    <Dialog title={many ? t('{at} of {count}', { at: at + 1, count: files.length }) : file.name} close={close} full>
      <div className="picture-full gallery-full" onMouseDown={(e) => e.target === e.currentTarget && close()}>
        {isVideo(file.type) ? <Played key={file.id} threadId={threadId} file={file} /> : <Large key={file.id} threadId={threadId} file={file} />}
        {many && (
          <>
            <button className="gallery-step back" aria-label={t('Previous')} title={t('Previous')} onClick={() => step(-1)}><Icon name="chevron" size={18} /></button>
            <button className="gallery-step" aria-label={t('Next')} title={t('Next')} onClick={() => step(1)}><Icon name="chevron" size={18} /></button>
          </>
        )}
      </div>
      <div className="picture-actions">
        <span className="gallery-name">{many ? file.name : ''}</span>
        <button className="ghost" onClick={() => void download(keptAt(threadId, file.id), file.name).catch(() => {})}>
          <Icon name="download" size={14} /> {t('Download')}
        </button>
      </div>
    </Dialog>
  )
}

/** A photo at its full size, or its preview where the window cannot draw it (a phone's HEIC). */
function Large({ threadId, file }: { threadId: string; file: Attachment }) {
  const whole = useOwnPicture(keptAt(threadId, file.id))
  // 1: the photo itself could not be drawn; 2: nor its preview.
  const [failed, setFailed] = useState(0)
  const original = failed === 0 && !whole.gone
  const small = usePicture(original ? '' : previewAt(threadId, file.id))
  // Neither drawn: it can still be downloaded, below.
  if (failed === 2 || (!original && small.gone)) return <span className="gallery-error">{t('This photo cannot be shown here.')}</span>
  const url = original ? whole.url : small.url
  return url ? <img src={url} alt={file.name} onError={() => setFailed(original ? 1 : 2)} /> : <span className="spinner" />
}

/**
 * A photo at its full size, kept only while it is on screen: a gallery's photos can weigh far more
 * than its tiles, and one gone through would otherwise stay in the window's memory.
 */
function useOwnPicture(key: string): { url: string | null; gone: boolean } {
  const [state, setState] = useState<{ key: string; url: string | null; gone: boolean }>({ key, url: null, gone: false })
  useEffect(() => {
    if (!key) return
    let live = true
    let url: string | null = null
    request('GET', key)
      .then((res) => res.blob())
      .then(
        (blob) => {
          url = URL.createObjectURL(blob)
          if (live) setState({ key, url, gone: false })
          else URL.revokeObjectURL(url)
        },
        () => live && setState({ key, url: null, gone: true }),
      )
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [key])
  return state.key === key ? state : { url: null, gone: false }
}

/** A video, streamed from an address the computer makes for it. */
function Played({ threadId, file }: { threadId: string; file: Attachment }) {
  const [src, setSrc] = useState<string | null>(null)
  const [error, setError] = useState('')
  const poster = usePicture(previewAt(threadId, file.id))
  useEffect(() => {
    let live = true
    api<{ address: string }>('POST', mediaAt(threadId, file.id))
      .then(async ({ address }) => live && setSrc((await serverFile(address)).uri))
      .catch((e: Error) => live && setError(e.message))
    return () => void (live = false)
  }, [threadId, file.id])
  if (error) return <span className="gallery-error">{error}</span>
  return src ? <video src={src} poster={poster.url ?? undefined} controls autoPlay playsInline aria-label={file.name} /> : <span className="spinner" />
}
