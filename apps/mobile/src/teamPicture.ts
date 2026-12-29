// A picture of your team to share from the phone: the same picture the computer saves
// (apps/web/src/TeamPicture.tsx), drawn with Skia off the screen and handed to the share sheet
// (Save Image, Messages, AirDrop…). Names and numbers only, never what anyone wrote.
import { Alert } from 'react-native'
import { ImageFormat, PaintStyle, Skia, StrokeCap, TileMode, matchFont } from '@shopify/react-native-skia'
import { Directory, File, Paths } from 'expo-file-system'
import type { Team } from '@openkumi/shared'
import { SIGN, VIEWS, mascotSvg } from '@openkumi/client/mascot'
import { type Fact, type Tally, YOU, layout, onLine, thickness } from '@openkumi/client/team'
import { locale, t } from '@openkumi/client/i18n'
import { saving } from '../modules/save'
import { chooseOne } from './dialogs'
import { ANDROID } from './platform'

const WIDTH = 1080
const HEIGHT = 1350
const NET = { x: 40, y: 236 }
const PERSON = 'M8 8a4 4 0 1 0 8 0 4 4 0 1 0-8 0M4.5 20.5a7.5 7.5 0 0 1 15 0'

const font = (size: number, weight: 'normal' | 'bold' | '500' | '600' = 'normal') => matchFont({ fontFamily: 'Helvetica Neue', fontSize: size, fontWeight: weight })
const fill = (colour: string, alpha = 1) => {
  const paint = Skia.Paint()
  paint.setColor(Skia.Color(colour))
  paint.setAlphaf(alpha)
  paint.setAntiAlias(true)
  return paint
}

/** Whether this build of the app can share the picture; Android's cannot yet, and offers no button for it. */
export const canShareTeam = !ANDROID || !!saving

/** Asks whether the bots' names go in the picture, as the computer's Show the bots' names does, and shares it. */
export function askToShare(what: { team: Team; counted: Tally; facts: Fact[] }) {
  chooseOne(
    { options: [t('Share with the bots’ names'), t('Share without names'), t('Cancel')], cancelButtonIndex: 2, title: t('Share your team') },
    (picked) => picked < 2 && void shareTeam({ ...what, names: picked === 0 }),
  )
}

/** Draws the picture and opens the share sheet with it. */
async function shareTeam({ team, counted, facts, names }: { team: Team; counted: Tally; facts: Fact[]; names: boolean }) {
  if (!saving) return Alert.alert(t('Could not share'), t('This build of the app cannot share pictures yet. Update it from TestFlight.'))
  let folder: Directory | null = null
  try {
    const bytes = draw(team, counted, facts, names)
    folder = new Directory(Paths.cache, 'outgoing', `team-${Date.now()}`)
    folder.create({ intermediates: true })
    const file = new File(folder, t('My team.png'))
    file.create()
    file.write(bytes)
    await saving.share([file.uri])
  } catch (e) {
    Alert.alert(t('Could not share'), (e as Error).message)
  } finally {
    try {
      folder?.delete()
    } catch {}
  }
}

function draw(team: Team, counted: Tally, facts: Fact[], names: boolean): Uint8Array {
  const surface = Skia.Surface.Make(WIDTH, HEIGHT)
  if (!surface) throw new Error(t('The picture could not be drawn.'))
  const canvas = surface.getCanvas()
  const back = Skia.Paint()
  back.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y: 0 }, { x: WIDTH, y: HEIGHT }, [Skia.Color('#15132b'), Skia.Color('#1d1030')], null, TileMode.Clamp))
  canvas.drawRect(Skia.XYWHRect(0, 0, WIDTH, HEIGHT), back)
  for (const [x, y, r, colour] of [[200, 130, 620, 'rgba(70, 52, 170, 0.75)'], [980, 1150, 560, 'rgba(150, 45, 115, 0.6)']] as const) {
    const glow = Skia.Paint()
    glow.setShader(Skia.Shader.MakeRadialGradient({ x, y }, r, [Skia.Color(colour), Skia.Color('rgba(0,0,0,0)')], null, TileMode.Clamp))
    canvas.drawRect(Skia.XYWHRect(0, 0, WIDTH, HEIGHT), glow)
  }
  const day = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' })
  canvas.drawText(t('Me and my bots'), 64, 128, fill('#ffffff'), font(60, 'bold'))
  canvas.drawText(t('{from} – {to} · {count, plural, one {# bot} other {# bots}}', { from: day.format(team.from), to: day.format(team.to), count: team.bots.filter((bot) => !bot.gone).length }), 64, 178, fill('#ffffff', 0.72), font(28, '500'))

  // The lines, then everyone on them, as the computer places them.
  const placed = layout(team, counted)
  canvas.save()
  canvas.translate(NET.x, NET.y)
  for (const [key, line] of Object.entries(placed.lines)) {
    const p = placed.spots[line.a]
    const q = placed.spots[line.b]
    const owner = onLine(key).includes(YOU)
    const paint = fill(owner ? '#8cb4ff' : '#ffffff', owner ? 0.45 : 0.3)
    paint.setStyle(PaintStyle.Stroke)
    paint.setStrokeCap(StrokeCap.Round)
    paint.setStrokeWidth(thickness(counted.lines[key] ?? 0, owner))
    const whole = Skia.PathBuilder.Make().moveTo(p.x, p.y).quadTo(line.c.x, line.c.y, q.x, q.y).build()
    const dead = [line.a, line.b].some((id) => team.bots.find((bot) => bot.id === id)?.gone)
    canvas.drawPath((dead && Skia.Path.Dash(whole, 2, 9, 0)) || whole, paint)
  }
  const plate = (text: string, x: number, y: number) => {
    const f = font(17, '600')
    const w = f.measureText(text).width + 18
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x - w / 2, y, w, 26), 13, 13), fill('#000000', 0.38))
    canvas.drawText(text, x - (w - 18) / 2, y + 19, fill('#ffffff'), f)
  }
  const emoji = matchFont({ fontFamily: 'Apple Color Emoji', fontSize: 20 })
  for (const bot of team.bots) {
    const spot = placed.spots[bot.id]
    if (!spot) continue
    const scale = spot.size / VIEWS.full.width
    const h = VIEWS.full.height * scale
    const svg = Skia.SVG.MakeFromString(mascotSvg(bot.look, bot.emoji, { crop: 'full', bare: true }))
    const x = spot.x - spot.size / 2
    const y = spot.y - h * 0.56
    canvas.save()
    if (bot.gone) canvas.saveLayer(fill('#ffffff', 0.4))
    canvas.translate(x, y)
    if (svg) canvas.drawSvg(svg, spot.size, h)
    // Skia's SVG draws no emoji: the sign's is written over it, as the phone's mascots have it.
    const size = SIGN.size * scale * 0.82
    const sized = matchFont({ fontFamily: 'Apple Color Emoji', fontSize: size })
    const w = (sized ?? emoji).measureText(bot.emoji).width
    canvas.drawText(bot.emoji, (SIGN.x - VIEWS.full.x) * scale - w / 2, (SIGN.y - VIEWS.full.y) * scale + size * 0.36, fill('#000000'), sized ?? emoji)
    if (bot.gone) canvas.restore()
    canvas.restore()
    if (names) plate(bot.name, spot.x, spot.y + h * 0.44 + 4)
  }
  const you = placed.spots[YOU]
  const glow = Skia.Paint()
  glow.setShader(Skia.Shader.MakeRadialGradient({ x: you.x - 10, y: you.y - 12 }, you.size / 2, [Skia.Color('#ffffff'), Skia.Color('#d6e4ff'), Skia.Color('#7ea2ea')], [0, 0.3, 1], TileMode.Clamp))
  canvas.drawCircle(you.x, you.y, you.size / 2, glow)
  const ring = fill('#ffffff')
  ring.setStyle(PaintStyle.Stroke)
  ring.setStrokeWidth(3)
  canvas.drawCircle(you.x, you.y, you.size / 2, ring)
  const person = Skia.Path.MakeFromSVGString(PERSON)
  if (person) {
    const ink = fill('#1e3a8a')
    ink.setStyle(PaintStyle.Stroke)
    ink.setStrokeWidth(2.4)
    ink.setStrokeCap(StrokeCap.Round)
    canvas.save()
    canvas.translate(you.x - 16, you.y - 16)
    canvas.scale(32 / 24, 32 / 24)
    canvas.drawPath(person, ink)
    canvas.restore()
  }
  plate(t('You'), you.x, you.y + you.size / 2 + 6)
  canvas.restore()

  // A few fun facts, and the totals.
  // Without the bots' names, the facts that name bots (or an automation, in its owner's words) are left out too.
  const mine: Record<string, string> = { 'go-to': t('My go-to bot'), friends: t('Best friends'), superpower: t('Favourite superpower'), automation: t('Hardest-working automation') }
  let y = 880
  for (const key of names ? Object.keys(mine) : ['superpower']) {
    const fact = facts.find((f) => f.key === key)
    if (!fact) continue
    canvas.drawText(mine[key], 64, y, fill('#ffffff', 0.7), font(24, '500'))
    const title = fact.title.length > 40 ? `${fact.title.slice(0, 39)}…` : fact.title
    const bold = font(24, '600')
    canvas.drawText(title, WIDTH - 64 - bold.measureText(title).width, y, fill('#ffffff'), bold)
    canvas.drawRect(Skia.XYWHRect(64, y + 18, WIDTH - 128, 1.5), fill('#ffffff', 0.12))
    y += 58
  }
  const totals: [number, string][] = [
    [counted.totals.mine, t('messages from me')],
    [counted.totals.messages, t('between my bots')],
    [counted.totals.runs, t('automation runs')],
  ]
  const boxW = (WIDTH - 128 - 40) / 3
  totals.forEach(([n, label], i) => {
    const x = 64 + i * (boxW + 20)
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x, 1132, boxW, 112), 18, 18), fill('#ffffff', 0.08))
    canvas.drawText(String(n), x + 22, 1186, fill('#ffffff'), font(40, 'bold'))
    canvas.drawText(label, x + 22, 1220, fill('#ffffff', 0.75), font(20, '500'))
  })
  const foot = font(22, '500')
  canvas.drawText(t('Made with OpenKumi'), 64, HEIGHT - 44, fill('#ffffff', 0.75), foot)
  canvas.drawText('openkumi.ai', WIDTH - 64 - foot.measureText('openkumi.ai').width, HEIGHT - 44, fill('#ffffff', 0.75), foot)
  surface.flush()
  return surface.makeImageSnapshot().encodeToBytes(ImageFormat.PNG, 100)
}
