/// <reference types="vite/client" />
// A PDF from a bot's workspace as its pages, drawn with pdf.js (what the server reads PDFs with
// too), so its words can be selected, copied and found. Beside them the pages small, to jump to
// one; above them which page is in view, find, and zoom. Loaded only once a PDF is opened: pdf.js
// is large. Scripts in a PDF never run, and its links open in the computer's browser.
import { useEffect, useRef, useState } from 'react'
import { AnnotationMode, GlobalWorkerOptions, type PDFDocumentProxy, PixelsPerInch, type RenderTask, getDocument } from 'pdfjs-dist'
import { EventBus, LinkTarget, PDFFindController, PDFLinkService, PDFViewer } from 'pdfjs-dist/web/pdf_viewer.mjs'
import viewerStyles from 'pdfjs-dist/web/pdf_viewer.css?inline'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { richText, t, tx } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { request } from './store'

GlobalWorkerOptions.workerSrc = workerUrl

// pdf.js's stylesheet is made for a page of its own: it styles .sidebar and .dialog, which the app
// has too. Here it holds inside a PDF's view only, with what it sets on the page's root set there.
const scoped = document.createElement('style')
scoped.textContent = `@scope (.pdf-view) {\n${viewerStyles.replace(/:root\b/g, ':scope')}\n}`
document.head.append(scoped)

/** Where the files pdf.js reads besides the PDF are (see pdfFiles in vite.config.ts). */
const files = (folder: string) => new URL(`/pdfjs/${folder}/`, location.href).href

/** The zooms the − and + buttons step through; Fit width is the one a PDF opens at. */
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]
/** The room left around a page at Fit width, on each side. */
const MARGIN = 24

/** Whether the pages are shown small on the side: kept while the window is open, from PDF to PDF. */
let thumbsShown = true

interface Matches {
  current: number
  total: number
}

export default function PdfPages({ url }: { url: string }) {
  const container = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const findField = useRef<HTMLInputElement>(null)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [error, setError] = useState('')
  const [shown, setShown] = useState<{ viewer: PDFViewer; bus: EventBus } | null>(null)
  const [page, setPage] = useState(1)
  /** The page number being typed, until Enter. */
  const [typed, setTyped] = useState<string | null>(null)
  const [scale, setScale] = useState(1)
  /** Whether the pages follow the width there is (Fit width), rather than a zoom of their own. */
  const [fitted, setFitted] = useState(true)
  const fitting = useRef(true)
  /** How wide the first page is at 100%, to fit it to the room with a margin. */
  const plain = useRef(0)
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<Matches | null>(null)
  const fitAgain = useRef<() => unknown>(() => {})
  const [thumbs, setThumbs] = useState(thumbsShown)

  // The PDF's bytes, fetched with the access code, then taken apart in pdf.js's worker.
  useEffect(() => {
    let current = true
    let task: ReturnType<typeof getDocument> | null = null
    setDoc(null)
    setError('')
    request('GET', url)
      .then((res) => res.arrayBuffer())
      .then((data) => {
        if (!current) return
        task = getDocument({ data: new Uint8Array(data), cMapUrl: files('cmaps'), standardFontDataUrl: files('standard_fonts'), wasmUrl: files('wasm'), iccUrl: files('iccs'), enableXfa: false })
        return task.promise.then((opened) => void (current && setDoc(opened)))
      })
      .catch((e) => current && setError(e?.name === 'PasswordException' ? t('This PDF is locked with a password, so it cannot be shown here. Download it to open it.') : t('This PDF could not be shown: {reason}', { reason: String(e?.message ?? e) })))
    return () => {
      current = false
      void task?.destroy()
    }
  }, [url])

  // The pages, drawn as they scroll into sight.
  useEffect(() => {
    if (!doc || !container.current || !sheet.current) return
    const bus = new EventBus()
    const links = new PDFLinkService({ eventBus: bus, externalLinkTarget: LinkTarget.BLANK, externalLinkRel: 'noopener noreferrer nofollow' })
    const finder = new PDFFindController({ eventBus: bus, linkService: links })
    const viewer = new PDFViewer({ container: container.current, viewer: sheet.current, eventBus: bus, linkService: links, findController: finder, annotationMode: AnnotationMode.ENABLE, removePageBorders: true })
    links.setViewer(viewer)
    const box = container.current
    const fit = () => fitting.current && plain.current && viewer.pagesCount && (viewer.currentScale = Math.max(0.25, (box.clientWidth - 2 * MARGIN) / plain.current))
    let gone = false
    void doc.getPage(1).then((first) => !gone && ((plain.current = first.getViewport({ scale: 1 }).width * PixelsPerInch.PDF_TO_CSS_UNITS), fit()), () => {})
    bus.on('pagesinit', fit)
    // Once every page's size is known, the widest one is fitted, so a landscape page among portrait ones fits too.
    bus.on('pagesloaded', () => {
      let widest = 0
      for (let i = 0; i < viewer.pagesCount; i++) {
        const view = viewer.getPageView(i)?.viewport
        if (view) widest = Math.max(widest, view.width / view.scale)
      }
      if (widest) plain.current = widest * PixelsPerInch.PDF_TO_CSS_UNITS
      fit()
    })
    bus.on('pagechanging', ({ pageNumber }: { pageNumber: number }) => setPage(pageNumber))
    bus.on('scalechanging', ({ scale }: { scale: number }) => setScale(scale))
    bus.on('updatefindmatchescount', ({ matchesCount }: { matchesCount: Matches }) => setMatches(matchesCount))
    bus.on('updatefindcontrolstate', ({ matchesCount }: { matchesCount: Matches }) => setMatches(matchesCount))
    viewer.setDocument(doc)
    links.setDocument(doc)
    setShown({ viewer, bus })
    // Fit width follows the room there is, as the window or the file list change.
    const room = new ResizeObserver(fit)
    room.observe(box)
    fitAgain.current = fit
    return () => {
      gone = true
      room.disconnect()
      viewer.setDocument(null)
      links.setDocument(null)
      setShown(null)
    }
  }, [doc])

  // Find: every match marked, the current one scrolled to.
  const find = (again: boolean, previous = false) =>
    shown?.bus.dispatch('find', { source: null, type: again ? 'again' : '', query, caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: previous, matchDiacritics: false })
  useEffect(() => {
    if (!shown) return
    if (query.trim()) return void find(false)
    shown.bus.dispatch('findbarclose', { source: null })
    setMatches(null)
  }, [query, shown])

  // ⌘F finds in the PDF while it has the focus; elsewhere it still finds a file by name.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'f' || !(document.activeElement as HTMLElement | null)?.closest?.('.pdf-view')) return
      e.preventDefault()
      e.stopPropagation()
      findField.current?.focus()
      findField.current?.select()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const pages = doc?.numPages ?? 0
  const go = (n: number) => shown && n >= 1 && n <= pages && (shown.viewer.currentPageNumber = n)
  const zoom = (step: 1 | -1) => {
    if (!shown) return
    fitting.current = false
    setFitted(false)
    shown.viewer.currentScale = step > 0 ? (ZOOMS.find((z) => z > scale + 0.01) ?? ZOOMS.at(-1)!) : ([...ZOOMS].reverse().find((z) => z < scale - 0.01) ?? ZOOMS[0])
  }
  const fitWidth = () => {
    fitting.current = true
    setFitted(true)
    fitAgain.current()
  }
  const toggleThumbs = () => setThumbs((on) => (thumbsShown = !on))

  if (error) return <p className="muted pv-message">{error}</p>
  const q = query.trim()
  return (
    <div className="pv pdf-view">
      <div className="pdf-bar">
        <button className={`icon ${thumbs ? 'on' : ''}`} title={thumbs ? t('Hide the pages on the side') : t('Show the pages on the side')} aria-label={t('Pages on the side')} aria-pressed={thumbs} onClick={toggleThumbs}><Icon name="sidebar" size={15} /></button>
        <span className="divider" />
        <span className="pdf-pageno">
          {richText('Page {number} of {pages}', {
            number: (
              <input
                aria-label={t('Page')}
                value={typed ?? String(page)}
                inputMode="numeric"
                onFocus={(e) => e.target.select()}
                onChange={(e) => setTyped(e.target.value.replace(/\D/g, ''))}
                onBlur={() => setTyped(null)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') go(Number(typed) || page), setTyped(null), e.currentTarget.blur()
                  if (e.key === 'Escape') e.stopPropagation(), setTyped(null), e.currentTarget.blur()
                }}
              />
            ),
            pages: String(pages || '…'),
          })}
        </span>
        <span className="grow" />
        <label className="pdf-find">
          <Icon name="search" size={13} />
          <input
            ref={findField}
            aria-label={t('Find in the PDF')}
            placeholder={t('Find in PDF')}
            value={query}
            spellCheck={false}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.preventDefault(), q && find(true, e.shiftKey)
              if (e.key === 'Escape' && query) e.stopPropagation(), setQuery('')
            }}
          />
          {q && matches && <span className="count">{matches.total ? t('{current} of {total}', { current: matches.current, total: matches.total }) : tx('no matches found', 'None')}</span>}
          {q && (
            <>
              <button className="icon" title={t('Previous match (⇧↩)')} aria-label={t('Previous match')} disabled={!matches?.total} onClick={() => find(true, true)}><Icon name="chevron" size={12} /></button>
              <button className="icon" title={t('Next match (↩)')} aria-label={t('Next match')} disabled={!matches?.total} onClick={() => find(true)}><Icon name="chevron" size={12} /></button>
            </>
          )}
        </label>
        <span className="divider" />
        <button className="icon" title={t('Smaller')} aria-label={t('Zoom out')} disabled={!shown} onClick={() => zoom(-1)}><Icon name="minus" size={15} /></button>
        <button className="pdf-zoom" title={t('Fit the width')} disabled={!shown} onClick={fitWidth}>
          {fitted ? t('Fit width') : `${Math.round(scale * 100)}%`}
        </button>
        <button className="icon" title={t('Larger')} aria-label={t('Zoom in')} disabled={!shown} onClick={() => zoom(1)}><Icon name="plus" size={15} /></button>
      </div>
      <div className={`pdf-body ${thumbs ? '' : 'no-thumbs'}`}>
        {thumbs && doc && <Thumbnails doc={doc} page={page} go={go} />}
        <div className="pdf-stage">
          {/* pdf.js wants the box it scrolls in to be placed absolutely. */}
          <div ref={container} className="pdf-scroll" tabIndex={0} aria-label={t('Pages')}>
            <div ref={sheet} className="pdfViewer" />
          </div>
          {!doc && <p className="muted pv-message">{t('Loading…')}</p>}
        </div>
      </div>
    </div>
  )
}

function Thumbnails({ doc, page, go }: { doc: PDFDocumentProxy; page: number; go: (n: number) => void }) {
  return (
    <div className="pdf-thumbs" aria-label={t('Pages')}>
      {Array.from({ length: doc.numPages }, (_, i) => (
        <Thumbnail key={i} doc={doc} number={i + 1} current={page === i + 1} go={go} />
      ))}
    </div>
  )
}

/** One page, small: drawn once it scrolls into sight. */
function Thumbnail({ doc, number, current, go }: { doc: PDFDocumentProxy; number: number; current: boolean; go: (n: number) => void }) {
  const button = useRef<HTMLButtonElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  /** Its height for its width: A4 until the page says otherwise. */
  const [shape, setShape] = useState(842 / 595)
  useEffect(() => {
    let task: RenderTask | null = null
    let gone = false
    const seen = new IntersectionObserver(
      async ([entry]) => {
        if (!entry.isIntersecting) return
        seen.disconnect()
        try {
          const pdfPage = await doc.getPage(number)
          if (gone || !canvas.current) return
          const plain = pdfPage.getViewport({ scale: 1 })
          const viewport = pdfPage.getViewport({ scale: (72 * devicePixelRatio) / plain.width })
          canvas.current.width = Math.round(viewport.width)
          canvas.current.height = Math.round(viewport.height)
          setShape(plain.height / plain.width)
          task = pdfPage.render({ canvas: canvas.current, viewport })
          await task.promise
        } catch {
          // A page that cannot be drawn small stays blank; the page itself says what is wrong.
        }
      },
      { root: button.current?.parentElement, rootMargin: '300px 0px' },
    )
    seen.observe(button.current!)
    return () => {
      gone = true
      seen.disconnect()
      task?.cancel()
    }
  }, [doc, number])
  useEffect(() => void (current && button.current?.scrollIntoView({ block: 'nearest' })), [current])
  return (
    <button ref={button} className={`pdf-thumb ${current ? 'current' : ''}`} aria-label={t('Page {number}', { number })} aria-current={current ? 'page' : undefined} onClick={() => go(number)}>
      <span className="mini" style={{ height: Math.round(72 * shape) }}>
        <canvas ref={canvas} />
      </span>
      {number}
    </button>
  )
}
