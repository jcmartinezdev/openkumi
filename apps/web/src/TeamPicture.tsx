// A picture of your team to share: you and your bots as Team View draws them, the lines between
// you, a few fun facts and the totals. It holds names and numbers only, never what anyone wrote,
// and the bots' names can be left out. It is drawn on a canvas, so what is shown is what is saved.
import { useEffect, useRef, useState } from 'react'
import type { Team } from '@openkumi/shared'
import { mascotSvg } from '@openkumi/client/mascot'
import { type Fact, type Layout, type Tally, YOU, onLine, thickness } from '@openkumi/client/team'
import { locale, t } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { Dialog } from './Modals'

const WIDTH = 1080
const HEIGHT = 1350
const FONT = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'
/** Where the team stands on the picture: the drawing Team View uses, a pixel to a unit. */
const NET = { x: 40, y: 236 }

interface Props {
  team: Team
  counted: Tally
  placed: Layout
  facts: Fact[]
  close: () => void
}

export function TeamPicture({ team, counted, placed, facts, close }: Props) {
  const [names, setNames] = useState(true)
  const [said, setSaid] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current
    if (el) void draw(el, { team, counted, placed, facts, names })
  }, [team, counted, placed, facts, names])

  const picture = () => new Promise<Blob>((resolve, reject) => canvas.current!.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No picture'))), 'image/png'))
  const save = async () => {
    const url = URL.createObjectURL(await picture())
    const a = document.createElement('a')
    a.href = url
    a.download = t('My team.png')
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
  const copy = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture() })])
      setSaid(t('Copied. Paste it wherever you share it.'))
    } catch {
      setSaid(t('It could not be copied. Save it instead.'))
    }
  }

  return (
    <Dialog title={t('Share your team')} close={close} wide>
      <div className="team-share">
        <canvas ref={canvas} width={WIDTH} height={HEIGHT} className="team-share-picture" role="img" aria-label={t('A picture of you and your bots')} />
        <div className="team-share-side">
          <p>{t('A picture of who works with whom, and how much. Nothing anyone wrote is in it.')}</p>
          <label className="team-share-switch">
            <input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} />
            {t('Show the bots’ names')}
          </label>
          <span className="grow" />
          {said && <p className="team-share-said" role="status">{said}</p>}
          <button className="primary" onClick={() => void save()}><Icon name="download" size={14} /> {t('Save picture')}</button>
          <button onClick={() => void copy()}>{t('Copy picture')}</button>
        </div>
      </div>
    </Dialog>
  )
}

/** Loads an SVG as a picture to draw. */
function image(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  })
}

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

async function draw(canvas: HTMLCanvasElement, { team, counted, placed, facts, names }: Omit<Props, 'close'> & { names: boolean }) {
  const ctx = canvas.getContext('2d')!
  const pictures = new Map<string, HTMLImageElement>()
  await Promise.all(
    team.bots.filter((bot) => placed.spots[bot.id]).map(async (bot) => {
      pictures.set(bot.id, await image(mascotSvg(bot.look, bot.emoji, { crop: 'full', id: `share-${bot.id}` })).catch(() => null as never))
    }),
  )

  // The card: deep violet, lit from two corners.
  const back = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT)
  back.addColorStop(0, '#15132b')
  back.addColorStop(1, '#1d1030')
  ctx.fillStyle = back
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  for (const [x, y, r, colour] of [[200, 130, 620, 'rgba(70, 52, 170, 0.75)'], [980, 1150, 560, 'rgba(150, 45, 115, 0.6)']] as const) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r)
    glow.addColorStop(0, colour)
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
  }

  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `700 60px ${FONT}`
  ctx.fillText(t('Me and my bots'), 64, 128)
  const day = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' })
  ctx.globalAlpha = 0.72
  ctx.font = `500 28px ${FONT}`
  ctx.fillText(t('{from} – {to} · {count, plural, one {# bot} other {# bots}}', { from: day.format(team.from), to: day.format(team.to), count: team.bots.filter((bot) => !bot.gone).length }), 64, 178)
  ctx.globalAlpha = 1

  // The lines, then everyone on them.
  ctx.save()
  ctx.translate(NET.x, NET.y)
  ctx.lineCap = 'round'
  for (const [key, line] of Object.entries(placed.lines)) {
    const p = placed.spots[line.a]
    const q = placed.spots[line.b]
    const owner = onLine(key).includes(YOU)
    const dead = [line.a, line.b].some((id) => team.bots.find((bot) => bot.id === id)?.gone)
    ctx.strokeStyle = owner ? 'rgba(140, 180, 255, 0.45)' : 'rgba(255, 255, 255, 0.3)'
    ctx.lineWidth = thickness(counted.lines[key] ?? 0, owner)
    ctx.setLineDash(dead ? [2, 9] : [])
    ctx.beginPath()
    ctx.moveTo(p.x, p.y)
    ctx.quadraticCurveTo(line.c.x, line.c.y, q.x, q.y)
    ctx.stroke()
  }
  ctx.setLineDash([])
  const plate = (text: string, x: number, y: number) => {
    ctx.font = `600 17px ${FONT}`
    const w = ctx.measureText(text).width + 18
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)'
    rounded(ctx, x - w / 2, y, w, 26, 13)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.fillText(text, x, y + 19)
    ctx.textAlign = 'start'
  }
  for (const bot of team.bots) {
    const spot = placed.spots[bot.id]
    const img = pictures.get(bot.id)
    if (!spot || !img) continue
    const h = (spot.size * 224) / 200
    ctx.save()
    if (bot.gone) {
      ctx.globalAlpha = 0.4
      ctx.filter = 'grayscale(1)'
    }
    ctx.drawImage(img, spot.x - spot.size / 2, spot.y - h * 0.56, spot.size, h)
    ctx.restore()
    if (names) plate(bot.name, spot.x, spot.y + h * 0.44 + 4)
  }
  const you = placed.spots[YOU]
  const glow = ctx.createRadialGradient(you.x - 10, you.y - 12, 2, you.x, you.y, you.size / 2)
  glow.addColorStop(0, '#ffffff')
  glow.addColorStop(0.3, '#d6e4ff')
  glow.addColorStop(1, '#7ea2ea')
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(you.x, you.y, you.size / 2, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.fillStyle = '#1e3a8a'
  ctx.beginPath()
  ctx.arc(you.x, you.y - 7, 8, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(you.x, you.y + 13, 14, 9, 0, Math.PI, 0)
  ctx.fill()
  plate(t('You'), you.x, you.y + you.size / 2 + 6)
  ctx.restore()

  // A few fun facts, and the totals.
  // The picture speaks for its owner: "my", where the page says "your". Without the bots' names, the
  // facts that name bots (or an automation, in its owner's words) are left out too.
  const mine: Record<string, string> = { 'go-to': t('My go-to bot'), friends: t('Best friends'), superpower: t('Favourite superpower'), automation: t('Hardest-working automation') }
  const shown = (names ? Object.keys(mine) : ['superpower']).map((key) => facts.find((fact) => fact.key === key)).filter((fact): fact is Fact => !!fact)
  let y = 880
  for (const fact of shown) {
    ctx.font = `500 24px ${FONT}`
    ctx.globalAlpha = 0.7
    ctx.fillStyle = '#ffffff'
    ctx.fillText(mine[fact.key], 64, y)
    ctx.globalAlpha = 1
    ctx.font = `600 24px ${FONT}`
    ctx.textAlign = 'right'
    ctx.fillText(fact.title.length > 40 ? `${fact.title.slice(0, 39)}…` : fact.title, WIDTH - 64, y)
    ctx.textAlign = 'start'
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)'
    ctx.fillRect(64, y + 18, WIDTH - 128, 1.5)
    y += 58
  }
  const totals: [number, string][] = [
    [counted.totals.mine, t('messages from me')],
    [counted.totals.messages, t('between my bots')],
    [counted.totals.runs, t('automation runs')],
  ]
  const boxW = (WIDTH - 128 - 2 * 20) / 3
  totals.forEach(([n, label], i) => {
    const x = 64 + i * (boxW + 20)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)'
    rounded(ctx, x, 1132, boxW, 112, 18)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.font = `700 40px ${FONT}`
    ctx.fillText(String(n), x + 22, 1186)
    ctx.globalAlpha = 0.75
    ctx.font = `500 20px ${FONT}`
    ctx.fillText(label, x + 22, 1220)
    ctx.globalAlpha = 1
  })
  ctx.globalAlpha = 0.75
  ctx.font = `500 22px ${FONT}`
  ctx.fillText(t('Made with OpenKumi'), 64, HEIGHT - 44)
  ctx.textAlign = 'right'
  ctx.fillText('openkumi.ai', WIDTH - 64, HEIGHT - 44)
  ctx.textAlign = 'start'
  ctx.globalAlpha = 1
}

