// Each page runs in an isolated frame. Chat pages can report clicked links.
// Saved artifacts can request an editor outside the frame, where the user controls saving.
import type { RecordRequest } from '@openkumi/client/artifacts'
import { useEffect, useRef, useState } from 'react'
import { PAGE_MAX_HEIGHT, pageDocument, pageHeight, readPageMessage, themeMessage } from '@openkumi/client/page'
import { t } from '@openkumi/client/i18n'
import { desktop } from './desktop'
import { Icon } from './Icon'
import { Dialog } from './Modals'
import { appearance, useAppearance } from './prefs'

/** The address of a page, once the app behind the window has it. The same page gets the same address. */
function usePageAddress(html: string, artifact: boolean): string | null {
  const [address, setAddress] = useState<{ html: string; url: string } | null>(null)
  useEffect(() => {
    let current = true
    desktop.showPage(pageDocument(html, 'dark', artifact)).then((url) => current && setAddress({ html, url }), () => {})
    return () => void (current = false)
  }, [html, artifact])
  return address?.html === html ? address.url : null
}

function Frame({ html, title, fit, onHeight, artifact = false, onRecord }: { artifact?: boolean; onRecord?: (request: RecordRequest) => void; html: string; title: string; fit: boolean; onHeight?: (height: number) => void }) {
  const url = usePageAddress(html, artifact)
  const frame = useRef<HTMLIFrameElement>(null)
  const theme = useAppearance()
  // The colours it starts with are in its address; later changes are sent to it, so it is not loaded again.
  const [first] = useState(theme)
  useEffect(() => frame.current?.contentWindow?.postMessage(themeMessage(theme), '*'), [theme])

  const latest = useRef(onHeight)
  latest.current = onHeight
  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return
      const message = readPageMessage(e.data)
      if (artifact && message?.kind === 'record' && document.activeElement === frame.current && navigator.userActivation?.isActive) onRecord?.(message.request)
      if (message?.kind === 'size') latest.current?.(message.height)
      // The app opens links in the computer's browser, when someone has just clicked in the page:
      // a page cannot open things by itself.
      else if (!artifact && message?.kind === 'open' && document.activeElement === frame.current && navigator.userActivation?.isActive) window.open(message.url)
    }
    window.addEventListener('message', listen)
    return () => window.removeEventListener('message', listen)
  }, [artifact, onRecord])

  if (!url) return null
  return (
    <iframe
      ref={frame}
      src={`${url}#theme=${first}`}
      title={title}
      // Scripts, and nothing else: no access to the app, no forms, no taking over the window.
      sandbox="allow-scripts"
      scrolling={fit ? 'no' : undefined}
      onLoad={() => frame.current?.contentWindow?.postMessage(themeMessage(appearance()), '*')}
    />
  )
}

export function PageFrame({ title, html, height, artifact, onRecord }: { artifact?: boolean; onRecord?: (request: RecordRequest) => void; title: string; html: string; height: number }) {
  // Until the page says how tall it is, the bot's own guess.
  const [measured, setMeasured] = useState<number | null>(null)
  const [full, setFull] = useState(false)
  const shown = pageHeight(measured ?? height)
  return (
    <figure className="page" aria-label={title}>
      <div className="page-frame" style={{ height: shown }}>
        <Frame artifact={artifact} onRecord={onRecord} html={html} title={title} fit onHeight={setMeasured} />
      </div>
      {measured !== null && measured > PAGE_MAX_HEIGHT && <div className="page-more">{t('The page is taller than shown here. Open it full size to see all of it.')}</div>}
      <div className="page-actions">
        <button className="icon" title={t('Open full size')} aria-label={t('Open {title} full size', { title })} onClick={() => setFull(true)}>
          <Icon name="expand" size={15} />
        </button>
      </div>
      {full && <PageViewer artifact={artifact} onRecord={r => { setFull(false); onRecord?.(r) }} title={title} html={html} close={() => setFull(false)} />}
    </figure>
  )
}

/** A page at full size, over the app: one in the conversation, or a page a bot saved as a file. */
export function PageViewer({ title, html, close, artifact, onRecord }: { artifact?: boolean; onRecord?: (request: RecordRequest) => void; title: string; html: string; close: () => void }) {
  return (
    <Dialog title={title} close={close} full>
      <div className="page-full">
        <Frame artifact={artifact} onRecord={onRecord} html={html} title={title} fit={false} />
      </div>
    </Dialog>
  )
}
