// A bot as a picture, for a place that shows pictures rather than what the app draws: a car's screen
// (src/car.ts) and the widgets (src/widgets.ts).
import { ImageFormat, Skia } from '@shopify/react-native-skia'
import type { Look } from '@openkumi/shared'
import { type EmojiSpot, UNDECIDED, mascotPicture } from '@openkumi/client/mascot'

/**
 * Its head, or the whole bot, `side` pixels a side, as PNG in base64. Without the bot's emoji, since
 * Skia's SVG draws none: `emoji` is where it goes. Null when it cannot be drawn.
 */
export function botPicture(kind: 'head' | 'whole', look: Look | undefined, side: number): { png: string; emoji: EmojiSpot } | null {
  try {
    const { svg: markup, emoji } = mascotPicture(look ?? UNDECIDED, kind)
    const svg = Skia.SVG.MakeFromString(markup)
    const surface = Skia.Surface.Make(side, side)
    if (!svg || !surface) return null
    surface.getCanvas().drawSvg(svg, side, side)
    surface.flush()
    return { png: surface.makeImageSnapshot().encodeToBase64(ImageFormat.PNG, 100), emoji }
  } catch {
    return null
  }
}
