// Coordinates are in the overlay's CSS pixels until the final crop. The image Electron
// returns can have a different scale (or even aspect ratio) from the display.
export interface Point { x: number; y: number }
export interface Area extends Point { width: number; height: number }
export interface Mark { kind: 'arrow' | 'hide'; start: Point; end: Point }

export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

export function between(a: Point, b: Point): Area {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) }
}

export function fitImage(image: ImageBitmap, width: number, height: number): Area {
  const scale = Math.min(width / image.width, height / image.height)
  const w = Math.round(image.width * scale)
  const h = Math.round(image.height * scale)
  return { x: Math.floor((width - w) / 2), y: Math.floor((height - h) / 2), width: w, height: h }
}

// Look outwards from the pointer for continuous borders on either side of it.
// Sample across a strip, so individual letters usually don't count as a border.
// On photographs or unbounded text give the person a movable crop around the point.
export function suggest(image: ImageData, point: Point): Area {
  const { width, height, data } = image
  function range(horizontal: boolean, maximum: number) {
    const limit = horizontal ? width : height
    const cross = horizontal ? height : width
    const at = Math.floor(horizontal ? point.x : point.y)
    const mid = Math.floor(horizontal ? point.y : point.x)
    const before = Math.max(0, mid - 24)
    const after = Math.min(cross, mid + 24)
    const stride = horizontal ? 4 : width * 4
    function edge(dir: number) {
      for (let i = at + dir * 4; i > 0 && i < limit && Math.abs(i - at) < maximum; i += dir) {
        let changes = 0
        for (let j = before; j < after; j += 3) {
          const k = (horizontal ? i + width * j : i * width + j) * 4
          const d = k - stride
          const contrast = Math.abs(data[k] - data[d]) + Math.abs(data[k + 1] - data[d + 1]) + Math.abs(data[k + 2] - data[d + 2])
          if (contrast > 32) changes++
        }
        if (changes >= Math.ceil((after - before) / 3) * .8) return i
      }
      return dir < 0 ? 0 : limit
    }
    const a = edge(-1)
    const b = edge(1)
    if (b - a >= (horizontal ? 56 : 26) && b - a <= maximum) return [a, b]
    const size = Math.min(limit, horizontal ? 324 : 134)
    const start = clamp(at - size / 2, 0, limit - size)
    return [start, start + size]
  }
  const [x, right] = range(true, Math.min(720, width * .92))
  const [y, bottom] = range(false, Math.min(410, height * .8))
  return { x, y, width: right - x, height: bottom - y }
}

export function beside(area: Area, w: number, h: number, viewWidth: number, viewHeight: number): Point {
  const gap = 16
  const right = area.x + area.width + gap
  const left = area.x - w - gap
  const below = area.y + area.height + gap
  const above = area.y - h - gap
  const side = right + w <= viewWidth - gap || left >= gap
  const x = side ? (right + w <= viewWidth - gap ? right : left) : area.x + (area.width - w) / 2
  const y = side ? area.y + (area.height - h) / 2 : below + h <= viewHeight - gap || above < gap ? below : above
  return { x: clamp(x, gap, viewWidth - w - gap), y: clamp(y, gap, viewHeight - h - gap) }
}

/** Draw the same pixels for the editor and the file. Masks go last, even if a later
 * arrow crosses them. Use integer device-pixel edges so no translucent fringe survives. */
export function drawCrop(canvas: HTMLCanvasElement, image: ImageBitmap, size: Area, area: Area, marks: Mark[]) {
  const sx = image.width / size.width
  const sy = image.height / size.height
  const left = Math.ceil(area.x * sx)
  const top = Math.ceil(area.y * sy)
  const width = Math.max(1, Math.floor((area.x + area.width) * sx) - left)
  const height = Math.max(1, Math.floor((area.y + area.height) * sy) - top)
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })!
  ctx.drawImage(image, left, top, width, height, 0, 0, width, height)
  const px = (p: Point) => ({ x: p.x * sx - left, y: p.y * sy - top })
  ctx.lineWidth = Math.max(2, 2.6 * sx)
  ctx.strokeStyle = '#ed482b'
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const mark of marks) {
    if (mark.kind !== 'arrow') continue
    const a = px(mark.start)
    const b = px(mark.end)
    const angle = Math.atan2(b.y - a.y, b.x - a.x)
    const length = Math.min(13 * sx, .35 * Math.hypot(b.x - a.x, b.y - a.y))
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    for (const offset of [-.5, .5]) {
      ctx.moveTo(b.x, b.y)
      ctx.lineTo(b.x - length * Math.cos(angle + offset), b.y - length * Math.sin(angle + offset))
    }
    ctx.stroke()
  }
  ctx.fillStyle = '#101113'
  for (const mark of marks) {
    if (mark.kind !== 'hide') continue
    const r = between(px(mark.start), px(mark.end))
    const x = Math.floor(r.x)
    const y = Math.floor(r.y)
    ctx.fillRect(x, y, Math.ceil(r.x + r.width) - x, Math.ceil(r.y + r.height) - y)
  }
}
