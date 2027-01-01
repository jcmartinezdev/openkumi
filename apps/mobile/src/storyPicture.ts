// The picture of a month with your bots, to share at the end of its story (app/story.tsx): who was
// there and how much you did together. Names and numbers only, never what anyone wrote and never
// what it cost, and without the bots' names if wanted. It is drawn off the screen with Skia into a
// file, and that file is both what the page shows and what is shared: what is seen is what goes.
import { Skia, ImageFormat, TextAlign, type SkCanvas } from '@shopify/react-native-skia'
import { Directory, File, Paths } from 'expo-file-system'
import type { TeamBot } from '@openkumi/shared'
import { BODY_COLORS, SIGN, VIEWS, mascotSvg } from '@openkumi/client/mascot'
import type { Page, Story } from '@openkumi/client/story'
import { t } from '@openkumi/client/i18n'
import { saving } from '../modules/save'
import { sharing } from '../modules/share-android'
import { ANDROID } from './platform'
import { INK, beganOn, hourOf, monthName } from './storyWords'

const WIDTH = 1080
const HEIGHT = 1350
const EDGE = 72
/** As many bots as there is room for, the busiest first. */
const MOST = 10

const fill = (colour: string, alpha = 1) => {
  const paint = Skia.Paint()
  paint.setColor(Skia.Color(colour))
  paint.setAlphaf(alpha)
  paint.setAntiAlias(true)
  return paint
}

interface Type {
  size: number
  weight?: number
  alpha?: number
  align?: 'left' | 'center' | 'right'
  lines?: number
}

/** Writes words into a width, over as many lines as they may have. Emoji and any alphabet come out as the phone has them. Gives how high they came out. */
function write(canvas: SkCanvas, text: string, x: number, y: number, width: number, { size, weight = 500, alpha = 1, align = 'left', lines = 1 }: Type): number {
  const colour = Skia.Color(INK)
  const words = Skia.ParagraphBuilder.Make({
    maxLines: lines,
    ellipsis: '…',
    textAlign: { left: TextAlign.Left, center: TextAlign.Center, right: TextAlign.Right }[align],
  })
    .pushStyle({ color: Float32Array.of(colour[0], colour[1], colour[2], alpha), fontSize: size, fontFamilies: ANDROID ? ['sans-serif'] : ['Helvetica Neue'], fontStyle: { weight }, heightMultiplier: 1.12 })
    .addText(text)
    .pop()
    .build()
  words.layout(width)
  words.paint(canvas, x, y)
  return words.getHeight()
}

/** A bot with its sign, its feet at `foot`. Skia's SVG draws no emoji: the sign's is written over it. */
function stand(canvas: SkCanvas, bot: TeamBot, x: number, foot: number, width: number) {
  const scale = width / VIEWS.full.width
  const height = VIEWS.full.height * scale
  const svg = Skia.SVG.MakeFromString(mascotSvg(bot.look, bot.emoji, { crop: 'full', bare: true }))
  canvas.save()
  canvas.translate(x - width / 2, foot - height)
  if (svg) canvas.drawSvg(svg, width, height)
  canvas.translate((SIGN.x - VIEWS.full.x) * scale, (SIGN.y - VIEWS.full.y) * scale)
  canvas.rotate(SIGN.angle, 0, 0)
  const size = SIGN.size * scale * 0.82
  write(canvas, bot.emoji, -size * 1.5, -size * 0.62, size * 3, { size, align: 'center' })
  canvas.restore()
}

function draw(story: Story, names: boolean): Uint8Array {
  const surface = Skia.Surface.Make(WIDTH, HEIGHT)
  if (!surface) throw new Error(t('The picture could not be drawn.'))
  const canvas = surface.getCanvas()
  const room = WIDTH - 2 * EDGE
  canvas.drawRect(Skia.XYWHRect(0, 0, WIDTH, HEIGHT), fill(BODY_COLORS.lemon.hex))
  /** Where the front row stands. */
  const FLOOR = 1196

  let y = 76
  y += write(canvas, monthName(story), EDGE, y, room, { size: 104, weight: 700, lines: 2 })
  y += write(canvas, t('with my bots'), EDGE, y, room, { size: 58, weight: 700 })
  const { totals } = story
  const team = [t('{count, plural, one {# bot} other {# bots}}', { count: totals.bots }), story.began && beganOn(story.began)].filter(Boolean).join(' · ')
  y += 14 + write(canvas, team, EDGE, y + 14, room, { size: 30, alpha: 0.75 })

  // The totals, and what stood out.
  y += 34
  const box = (room - 2 * 20) / 3
  const counted: [number, string][] = [[totals.mine, t('messages from me')], [totals.messages, t('between my bots')], [totals.runs, t('automation runs')]]
  counted.forEach(([n, label], i) => {
    const x = EDGE + i * (box + 20)
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x, y, box, 190), 30, 30), fill('#ffffff', 0.5))
    write(canvas, String(n), x + 26, y + 22, box - 40, { size: 76, weight: 700 })
    write(canvas, label, x + 26, y + 118, box - 40, { size: 26, weight: 600, alpha: 0.8, lines: 2 })
  })
  y += 190 + 30
  const found = <K extends Page['kind']>(kind: K) => story.pages.find((page): page is Extract<Page, { kind: K }> => page.kind === kind)
  const nameOf = (id: string) => story.bots.find((bot) => bot.id === id)?.name ?? id
  const most = found('most')
  const hour = found('hour')
  const power = found('power')
  const facts: [string, string][] = [
    ...(names && most ? [[t('Had the most to do'), nameOf(most.top.id)] as [string, string]] : []),
    ...(hour ? [[t('Busiest hour'), hourOf(hour.hour)] as [string, string]] : []),
    ...(power ? [[t('Favourite superpower'), power.name] as [string, string]] : []),
  ]
  for (const [label, said] of facts) {
    write(canvas, label, EDGE, y, room * 0.55, { size: 36, weight: 500, alpha: 0.75 })
    write(canvas, said, EDGE + room * 0.55, y, room * 0.45, { size: 36, weight: 700, align: 'right' })
    y += 58
  }

  // Everyone, the busiest in the middle of the front row.
  const cover = found('cover')?.bots.slice(0, MOST) ?? []
  const back = cover.length > 4 ? cover.slice(Math.ceil(cover.length / 2)) : []
  const front = cover.slice(0, cover.length - back.length)
  const middleOut = (ids: string[]) => ids.reduce<string[]>((row, id, i) => (i % 2 ? [...row, id] : [id, ...row]), [])
  const line = (ids: string[], foot: number, most: number) => {
    const step = room / Math.max(ids.length, 2)
    const width = Math.min(most, step * 1.06)
    middleOut(ids).forEach((id, i) => {
      const bot = story.bots.find((b) => b.id === id)
      if (!bot) return
      const x = WIDTH / 2 + (i - (ids.length - 1) / 2) * Math.min(step, most * 1.45)
      stand(canvas, bot, x, foot, width)
      if (names) write(canvas, bot.name, x - step / 2 + 4, foot + 6, step - 8, { size: 24, weight: 700, align: 'center' })
    })
  }
  // With two rows each name stays under its own bot, so the row behind stands a whole bot higher.
  const space = FLOOR - y - 20
  const tall = (width: number) => (width * VIEWS.full.height) / VIEWS.full.width
  const width = Math.min(back.length ? 200 : 300, (back.length ? space / 2 - 36 : space) * (VIEWS.full.width / VIEWS.full.height))
  const behind = FLOOR - tall(width) - 36
  const floor = (back.length ? behind : FLOOR) - 60
  canvas.drawRect(Skia.XYWHRect(0, floor, WIDTH, HEIGHT - floor), fill(BODY_COLORS.tangerine.hex))
  line(back, behind, width)
  line(front, FLOOR, width)

  write(canvas, t('Made with OpenKumi'), EDGE, HEIGHT - 74, room, { size: 28, weight: 700 })
  write(canvas, 'openkumi.ai', EDGE, HEIGHT - 74, room, { size: 28, weight: 700, align: 'right' })
  surface.flush()
  return surface.makeImageSnapshot().encodeToBytes(ImageFormat.PNG, 100)
}

/**
 * Draws the picture into a file of the app's caches, and gives its address. Those drawn before are
 * thrown away then, and not once shared: an Android app that was given one may still be reading it.
 */
export function drawCard(story: Story, names: boolean): string {
  const bytes = draw(story, names)
  const folder = new Directory(Paths.cache, 'story')
  const own = new Directory(folder, String(Date.now()))
  if (folder.exists) folder.delete()
  own.create({ intermediates: true })
  const file = new File(own, `OpenKumi ${story.month.key}.png`)
  file.create()
  file.write(bytes)
  return file.uri
}

/** Whether this build of the app can share the picture, and can keep it in the phone's photos. */
export const canShareCard = !!saving || !!sharing
export const canKeepCard = !!saving || !!sharing?.keeps()

export async function shareCard(uri: string): Promise<void> {
  if (saving) await saving.share([uri])
  else await sharing?.share(new File(uri).contentUri)
}

/** Puts it in the phone's photos. The iPhone asks first whether OpenKumi may add to them, and refuses with code ERR_DENIED if it may not. */
export async function keepCard(uri: string): Promise<void> {
  if (!saving) return sharing?.keep(new File(uri).contentUri, new File(uri).name)
  const refused = await saving.saveToPhotos([uri])
  if (refused.length) throw new Error(t('Photos did not take it.'))
}
