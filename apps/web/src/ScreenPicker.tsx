import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { t } from '@openkumi/client/i18n'
import { desktop } from './desktop'
import { Icon } from './Icon'
import { between, clamp, drawCrop, fitImage, suggest, type Area, type Mark, type Point } from './screenSelection'

export interface Selection {
  image: ImageBitmap
  size: Area
  area: Area
  marks: Mark[]
}

const point = (e: PointerEvent, size: Area): Point => {
  const box = e.currentTarget.getBoundingClientRect()
  return {
    x: size.x + clamp((e.clientX - box.left) / box.width, 0, 1) * size.width,
    y: size.y + clamp((e.clientY - box.top) / box.height, 0, 1) * size.height,
  }
}

function movement(key: string, precise: boolean) {
  const step = precise ? 1 : 12
  const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0
  const dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0
  return { dx, dy }
}

function Crop({ image, size, area, marks }: Selection) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => drawCrop(canvas.current!, image, size, area, marks), [image, size, area, marks])
  return <canvas ref={canvas} />
}

function Review({ selection, done }: { selection: Selection; done: (marks: Mark[]) => void }) {
  const [marks, setMarks] = useState(selection.marks)
  const [tool, setTool] = useState<Mark['kind']>('arrow')
  const [mark, setMark] = useState<Mark | null>(null)
  const { area } = selection
  const keyHelp = t('Use the arrow keys to move. Press Enter to start and finish a mark.')
  const [cursor, setCursor] = useState({ x: area.x + area.width / 2, y: area.y + area.height / 2 })
  const commit = (end: Point) => {
    if (mark && (end.x !== mark.start.x || end.y !== mark.start.y)) setMarks([...marks, { ...mark, end }])
    setMark(null)
  }
  const undo = () => setMarks((list) => list.slice(0, -1))
  const doneRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    doneRef.current?.focus()
    const keys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') undo()
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [])
  return (
    <div className="screen-review">
      <section role="dialog" aria-modal="true" aria-label={t('Review selection')} className="screen-card">
        <div className="screen-row">
          <strong className="grow">{t('Review selection')}</strong>
          <button className="icon" aria-label={t('Cancel')} onClick={() => done(selection.marks)}><Icon name="x" /></button>
        </div>
        <div className="screen-mark" role="application" tabIndex={0} aria-label={keyHelp}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (e.repeat) return
              if (mark) commit(cursor)
              else setMark({ kind: tool, start: cursor, end: cursor })
              return
            }
            const { dx, dy } = movement(e.key, e.altKey)
            if (!dx && !dy) return
            e.preventDefault()
            const next = { x: clamp(cursor.x + dx, area.x, area.x + area.width), y: clamp(cursor.y + dy, area.y, area.y + area.height) }
            setCursor(next)
            if (mark) setMark({ ...mark, end: next })
          }}
          onBlur={() => { if (mark) commit(mark.end) }}
          onPointerDown={(e) => {
            if (e.button !== 0 || !e.isPrimary) return
            if (mark) commit(mark.end)
            e.currentTarget.setPointerCapture(e.pointerId)
            const start = point(e, area)
            setMark({ kind: tool, start, end: start })
          }}
          onPointerMove={(e) => {
            if (mark && e.currentTarget.hasPointerCapture(e.pointerId)) setMark({ ...mark, end: point(e, area) })
          }}
          onPointerCancel={() => setMark(null)}
          onPointerUp={(e) => {
            if (!mark || !e.currentTarget.hasPointerCapture(e.pointerId)) return
            commit(point(e, area))
          }}>
          <Crop {...selection} marks={mark ? [...marks, mark] : marks} />
          <i aria-hidden style={{ left: (cursor.x - area.x) / area.width * 100 + '%', top: (cursor.y - area.y) / area.height * 100 + '%' }} />
        </div>
        <div className="screen-row">
          <button aria-pressed={tool === 'arrow'} onClick={() => setTool('arrow')}><Icon name="arrow" size={15} />{t('Arrow')}</button>
          <button aria-pressed={tool === 'hide'} onClick={() => setTool('hide')}><Icon name="eyeOff" size={15} />{t('Hide')}</button>
          <button className="icon" disabled={!marks.length} title={t('Undo')} aria-label={t('Undo')} onClick={undo}><Icon name="undo" size={16} /></button>
          <span className="grow" />
          <button ref={doneRef} className="primary" onClick={() => done(marks)}>{t('Done')}</button>
        </div>
        <small className="screen-drag-help">{tool === 'arrow' ? t('Drag to draw an arrow.') : t('Drag to cover private details. The bot only gets the edited image.')}</small>
        <small className="screen-key-help">{keyHelp}</small>
      </section>
    </div>
  )
}

interface Props {
  locked: boolean
  children: (selection: Selection, review: () => void) => ReactNode
}

export function ScreenPicker({ locked, children }: Props) {
  const [shot, setShot] = useState<{ image: ImageBitmap; size: Area }>()
  const [area, setArea] = useState<Area>()
  const [hover, setHover] = useState<Area>()
  // Keep the masks in display coordinates when a crop is redrawn or resized.
  const [marks, setMarks] = useState<Mark[]>([])
  const [editing, setEditing] = useState(false)
  const [failed, setFailed] = useState(false)
  const background = useRef<HTMLCanvasElement>(null)
  const prompt = useRef<HTMLDivElement>(null)
  const keyboardMove = useRef(false)
  const pixels = useRef<ImageData>(null)
  const origin = useRef<Point>(null)
  const handle = useRef<Point>(null)
  const [drag, setDrag] = useState<Area>()

  useEffect(() => {
    let image: ImageBitmap | undefined
    let gone = false
    async function read() {
      const bytes = await desktop.screen.snapshot()
      const bitmap = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/png' }))
      if (gone) return bitmap.close()
      image = bitmap
      const size = fitImage(image, innerWidth, innerHeight)
      const sample = new OffscreenCanvas(size.width, size.height).getContext('2d')!
      sample.drawImage(image, 0, 0, size.width, size.height)
      pixels.current = sample.getImageData(0, 0, size.width, size.height)
      setShot({ image, size })
    }
    read().catch(() => setFailed(true))
    return () => { gone = true; image?.close(); pixels.current = null }
  }, [])

  useLayoutEffect(() => {
    if (shot) {
      background.current!.getContext('2d')!.drawImage(shot.image, 0, 0)
      background.current!.parentElement?.focus()
    }
    if (shot || failed) desktop.screen.ready()
  }, [shot, failed])

  // Keep arrow keys on the picker. A pointer selection or resize is ready for typing.
  useLayoutEffect(() => {
    if (area && !editing && !keyboardMove.current) prompt.current?.querySelector('textarea')?.focus()
    keyboardMove.current = false
  }, [area, editing])

  useEffect(() => {
    if (!editing) return
    const cancel = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopImmediatePropagation()
        setEditing(false)
      }
    }
    window.addEventListener('keydown', cancel, true)
    return () => window.removeEventListener('keydown', cancel, true)
  }, [editing])

  if (failed) return <button className="screen-tip" onClick={() => window.close()}>{t('Could not capture the screen.')} <Icon name="x" /></button>
  if (!shot) return null
  const { size, image } = shot
  const view = { x: 0, y: 0, width: size.width, height: size.height }
  const visible = drag ?? area ?? hover
  const selection = area && { ...shot, area, marks }
  const release = () => { origin.current = handle.current = null; setDrag(undefined) }
  const guess = (at: Point) => suggest(pixels.current!, at)
  return <>
    <div className="screen-pick" style={{ left: size.x, top: size.y, width: size.width, height: size.height }}
      tabIndex={0} role="application" aria-label={t('Click a section or drag an area')} inert={editing}
      onKeyDown={(e) => {
        if (locked || origin.current) return
        const rect = area ?? hover ?? guess({ x: size.width / 2, y: size.height / 2 })
        if (e.key === 'Enter') {
          e.preventDefault()
          if (area) prompt.current?.querySelector('textarea')?.focus()
          else setArea(rect)
          return
        }
        const { dx, dy } = movement(e.key, e.altKey)
        if (!dx && !dy) return
        e.preventDefault()
        const next = e.shiftKey
          ? { ...rect, width: clamp(rect.width + dx, 6, size.width - rect.x), height: clamp(rect.height + dy, 6, size.height - rect.y) }
          : { ...rect, x: clamp(rect.x + dx, 0, size.width - rect.width), y: clamp(rect.y + dy, 0, size.height - rect.height) }
        if (area) {
          keyboardMove.current = true
          setArea(next)
        } else setHover(next)
      }}
      onPointerDown={(e) => {
        if (locked || e.button !== 0 || !e.isPrimary) return
        const corner = (e.target as HTMLElement).dataset.corner
        handle.current = area && corner ? { x: area.x + (corner[1] === 'w' ? area.width : 0), y: area.y + (corner[0] === 'n' ? area.height : 0) } : null
        e.currentTarget.setPointerCapture(e.pointerId)
        origin.current = point(e, view)
        setHover(undefined)
      }}
      onPointerMove={(e) => {
        if (locked || !e.isPrimary) return
        const at = point(e, view)
        if (!origin.current) {
          if (!area) setHover(guess(at))
          return
        }
        if (Math.hypot(at.x - origin.current.x, at.y - origin.current.y) > 3) setDrag(between(handle.current ?? origin.current, at))
      }}
      onPointerLeave={() => setHover(undefined)}
      onPointerCancel={release}
      onPointerUp={(e) => {
        if (!origin.current || !e.isPrimary || locked) return
        const at = point(e, view)
        const box = between(handle.current ?? origin.current, at)
        if (box.width >= 6 && box.height >= 6) {
          setArea(box)
        } else if (!handle.current) {
          setArea(guess(at))
        }
        release()
      }}>
      <canvas ref={background} width={image.width} height={image.height} />
      {visible && <div className="screen-area" style={{ left: visible.x, top: visible.y, width: visible.width, height: visible.height }}>
        {selection && !drag && <>
          {marks.length > 0 && <Crop {...selection} />}
          {['nw', 'ne', 'sw', 'se'].map((corner) => <i key={corner} className={corner} data-corner={corner} />)}
        </>}
      </div>}
    </div>
    {!selection && !drag && <div className="screen-tip">
      <Icon name="area" size={17} />{t('Click a section or drag an area')}
      <button className="icon" aria-label={t('Cancel')} title={t('Cancel')} onClick={() => window.close()}><Icon name="x" size={15} /></button>
    </div>}
    {selection && <div ref={prompt} inert={editing} style={{ visibility: drag ? 'hidden' : 'visible' }}>{children(selection, () => setEditing(true))}</div>}
    {editing && selection && <Review selection={selection} done={(next) => { setMarks(next); setEditing(false) }} />}
  </>
}
