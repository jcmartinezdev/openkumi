// Icons drawn with Skia from path data on a 24-unit square: the providers' marks (shared with the
// computer, @openkumi/client/marks) and the few line icons the phone needs, drawn as the computer's are.
// Superpowers bring app icons of their own, as SVG, which Skia draws as they are.
import { useMemo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Canvas, Group, ImageSVG, Path, Skia } from '@shopify/react-native-skia'
import type { ProviderInfo, Superpower } from '@openkumi/shared'
import { markOf } from '@openkumi/client/marks'
import { useTheme } from './theme'

// Circles are written as two arcs, which is all a path can say.
const GLYPHS = {
  check: 'm5 12 5 5 9-10',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  // Android's own way of drawing "more" in a bar, a gear, and a die and sparkles for a look picked by chance or by the bot.
  moreUp: 'M12 5h.01M12 12h.01M12 19h.01',
  expand: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  gear: 'M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0M10.3 3h3.4l.5 2.5 1.6.9 2.4-.8 1.7 2.9-1.9 1.7v1.8l1.9 1.7-1.7 2.9-2.4-.8-1.6.9-.5 2.5h-3.4l-.5-2.5-1.6-.9-2.4.8-1.7-2.9L6 12.9v-1.8L4.100 9.400l1.700-2.900 2.400.8 1.600-.9z',
  dice: 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8.500 8.500h.01M15.500 8.500h.01M12 12h.01M8.500 15.500h.01M15.500 15.500h.01',
  sparkles: 'M10 5l1.700 4.300L16 11l-4.300 1.700L10 17l-1.700-4.300L4 11l4.300-1.700zM18 3v4M16 5h4M18.500 16v4M16.500 18h4',
  archive: 'M6 3h12v18H6zM12 3v2M12 7v2M12 11v2M10.5 15h3v3h-3z',
  saveFiles: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 10v6M9.5 13.5 12 16l2.5-2.5',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM19 11a7 7 0 0 1-14 0M12 18v3',
  chevron: 'm9 6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  up: 'M12 19V5M5 12l7-7 7 7',
  plus: 'M12 5v14M5 12h14',
  search: 'M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm2 9-4-4',
  star: 'm12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.2-4.1 5.8-.8z',
  x: 'M18 6 6 18M6 6l12 12',
  play: 'M8 5.5v13l10-6.5z',
  sun: 'M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  monitor: 'M5 4h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 20h8M12 16v4',
  cpu: 'M7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM10 9h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1zM9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3',
  sliders: 'M4 7h9M19 7h1M4 17h3M13 17h7M13.5 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M7.5 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
  clock: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 7v5l3.5 2',
  key: 'M11 8.5a4.5 4.5 0 1 0 9 0 4.5 4.5 0 1 0-9 0M12.3 11.7 4 20M6.5 17.5l2 2M9 15l2 2',
  lock: 'M5 13a2.5 2.5 0 0 1 2.5-2.5h9A2.5 2.5 0 0 1 19 13v5a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 18zM8 10.5V8a4 4 0 0 1 8 0v2.5',
  hash: 'M5 9h15M4 15h15M10.5 3.5l-2 17M15.5 3.5l-2 17',
  agents: 'M3.5 6a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M15.5 6a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M9.5 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M6 8.5V10a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V8.5M12 13v2.5',
  compass: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M15.5 8.5l-2 5-5 2 2-5z',
  info: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 11v5M12 8h.01',
  globe: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M3 12h18M12 3c2.5 2.5 3.8 5.6 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.6-3.8-9S9.5 5.5 12 3z',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7zM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  eyeOff: 'M3 3l18 18M10.6 5.1A10.3 10.3 0 0 1 12 5c6.4 0 10 7 10 7a17.5 17.5 0 0 1-3.2 4.1M6.6 6.6C3.9 8.3 2 12 2 12s3.6 7 10 7c1.6 0 3-.4 4.3-1M9.9 9.9a3 3 0 0 0 4.2 4.2',
  bolt: 'M13 3 4 14h7l-1 7 9-11h-7l1-7z',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  inbox: 'M3 13h5l1.5 3h5L16 13h5M5.5 5h13L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5z',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5',
  pdf: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M8.5 13h7M8.5 16.5h4.5',
  sound: 'M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2',
  video: 'M5.5 5h13A2.5 2.5 0 0 1 21 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5v-9A2.5 2.5 0 0 1 5.5 5zM10 9.2l5 2.8-5 2.8z',
  book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  imageOff: 'M3 3l18 18M8 4h11a2 2 0 0 1 2 2v10M19 20H5a2 2 0 0 1-2-2V6M21 16l-4-4M13 13l-7 7',
  image: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM7 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0M21 16l-5-5-9 9',
  // A box with an arrow out of it (share) or into it (save), as the iPhone draws them.
  share: 'M12 3v12M8 7l4-4 4 4M8.5 10H7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1.5',
  save: 'M12 3v12M8 11l4 4 4-4M8.5 9H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1.5',
  layers: 'M12 3 22 8 12 13 2 8 12 3ZM2 12l10 5 10-5M2 16l10 5 10-5',
  table: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 10h18M3 15h18M9 4v16',
  steps: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  phone: 'M8 2.5h8a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2zM10.5 18.5h3',
  plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4',
  warn: 'M12 3.5 2.5 20h19zM12 10v4.5M12 17.5h.01',
  turn: 'M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5',
  retry: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5',
  micOff: 'M9 9v3a3 3 0 0 0 5.1 2.1M15 10.5V6a3 3 0 0 0-5.7-1.3M19 11a7 7 0 0 1-.8 3.2M5 11a7 7 0 0 0 11.5 5.4M12 18v3M4 4l16 16',
  handset: 'M6.6 3.5h3l1.5 4-2 1.5a11 11 0 0 0 5.9 5.9l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z',
  hangUp: 'M3.3 14.4c-.5-1.3-.4-2.7.6-3.5a13 13 0 0 1 16.2 0c1 .8 1.1 2.2.6 3.5l-.7 1.5-4.2-1.3-.3-2.6a9 9 0 0 0-7 0l-.3 2.6L4 15.9z',
  speaker: 'M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13',
  chart: 'M4 20h16M7 16v-5M12 16V5M17 16v-8',
  pin: 'M12 21s-6.5-5.6-6.5-10.5a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21zM9.7 10.5a2.3 2.3 0 1 0 4.6 0 2.3 2.3 0 1 0-4.6 0',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0',
  people: 'M5.8 8a3.2 3.2 0 1 0 6.4 0 3.2 3.2 0 1 0-6.4 0M3 19c.6-3.2 3-5 6-5s5.4 1.8 6 5M16 4.8a3.2 3.2 0 0 1 0 6.4M17.5 14c2 .6 3.2 2.3 3.5 5',
  calendar: 'M6.5 5h11A2.5 2.5 0 0 1 20 7.5v10a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-10A2.5 2.5 0 0 1 6.5 5zM4 10h16M9 3v4M15 3v4',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  pause: 'M8 5v14M16 5v14',
  // Round and back to the start: what repeats, as the computer draws it.
  reload: 'M21 12a9 9 0 1 1-9-9c2.5 0 4.9 1 6.7 2.7L21 8M21 3v5h-5',
  trash: 'M4 7h16M9 7V4h6v3M18 7l-1 13H7L6 7',
  pencil: 'M4 20l.9-4L15.8 5.1a2.2 2.2 0 0 1 3.1 3.1L8 19.1zM13.6 7.3l3.1 3.1',
  compose: 'M12 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-6M17.5 3.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z',
  // Who can see a video (globe, lock, and a link for unlisted), and what opens it elsewhere or copies its address.
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  external: 'M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4',
  copy: 'M11 9h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM5 15V6a2 2 0 0 1 2-2h9',
}

export type GlyphName = keyof typeof GLYPHS

/** A path, filled or drawn as a line (or both, which keeps a filled shape's corners round). */
function Drawn({ d, size, color, fill, stroke }: { d: string; size: number; color: string; fill?: boolean; stroke?: number }) {
  return (
    <Canvas style={{ width: size, height: size }}>
      <Group transform={[{ scale: size / 24 }]}>
        {fill && <Path path={d} color={color} />}
        {!!stroke && <Path path={d} color={color} style="stroke" strokeWidth={stroke} strokeCap="round" strokeJoin="round" />}
      </Group>
    </Canvas>
  )
}

export function Glyph({ name, size = 16, color, weight = 1.8, filled = false }: { name: keyof typeof GLYPHS; size?: number; color: string; weight?: number; filled?: boolean }) {
  return <Drawn d={GLYPHS[name]} size={size} color={color} fill={filled} stroke={weight} />
}

/** A line icon from path data of its own, on the same 24-unit square: a clock face set to a time. */
export function PathGlyph({ d, size = 16, color, weight = 1.8 }: { d: string; size?: number; color: string; weight?: number }) {
  return <Drawn d={d} size={size} color={color} stroke={weight} />
}

/** A provider's mark. Claude's keeps its own colour; the others take `color`, which is the text's. */
export function ProviderIcon({ provider, size = 16, color }: { provider: Pick<ProviderInfo, 'id' | 'detail'>; size?: number; color: string }) {
  const mark = markOf(provider)
  return <Drawn d={mark.d} size={size} color={mark.color ?? color} fill={!mark.stroke} stroke={mark.stroke} />
}

/** A superpower's app icon with rounded corners, or its first letter when it has none. */
export function SuperpowerIcon({ power, size = 28 }: { power: Pick<Superpower, 'icon' | 'name'>; size?: number }) {
  const theme = useTheme()
  const svg = useMemo(() => (power.icon ? Skia.SVG.MakeFromString(power.icon) : null), [power.icon])
  return (
    // A hairline edge, so a white app icon still reads as a tile on a white card.
    <View style={{ width: size, height: size, borderRadius: size * 0.24, overflow: 'hidden', backgroundColor: theme.side, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border }}>
      {svg ? (
        <Canvas style={{ width: size, height: size }}><ImageSVG svg={svg} x={0} y={0} width={size} height={size} /></Canvas>
      ) : (
        <Text style={{ color: theme.muted, fontWeight: '600', fontSize: size * 0.45 }}>{power.name.slice(0, 1)}</Text>
      )}
    </View>
  )
}
