// The colours the apps can wear (Settings › Appearance › Theme): OpenKumi's own greys, themes in
// the mascots' colours, and themes the person makes. A theme is a hue the greys lean towards, how
// far they lean, and an accent for buttons, switches and what is picked; each comes light and dark.
// The colours are worked out in OKLCH, so every theme is as light or as dark as OpenKumi's own, and
// written as hex or rgba so both apps can use them (the iPhone's styles take no oklch()).
import type { CustomTheme } from '@openkumi/shared'
import { t } from '@openkumi/shared/i18n'

export type Mode = 'light' | 'dark'
type Oklch = [lightness: number, chroma: number, hue: number]

/** What a theme gives the app in one mode. The desktop app's tokens by the same names, in camel case (styles.css). */
export interface ThemeColors {
  bg: string
  side: string
  raised: string
  card: string
  setPage: string
  setCard: string
  /** Behind the owner's own messages. */
  user: string
  text: string
  muted: string
  faint: string
  border: string
  borderStrong: string
  hover: string
  active: string
  canvas: string
  track: string
  segment: string
  primary: string
  onPrimary: string
  /** What is picked, and the theme's own colour where it shows on its own (a swatch, a link). */
  accent: string
  onAccent: string
  /** A switch that is on. */
  switch: string
}

export interface Palette {
  id: string
  name: string
  /** The colour it was made from, as "#rrggbb": a custom theme's own, or the mascot colour a built-in one is named after. */
  color: string
  /** The hue (OKLCH degrees) the greys lean towards, and how far (its chroma; 0 for plain greys). */
  hue: number
  tint: number
  /** The accent in light and dark. */
  light: Oklch
  dark: Oklch
  /** Writing on the accent is dark, for a pale one such as yellow. */
  darkText?: boolean
  /** Buttons stay near black and near white, as OpenKumi's own, rather than in the accent. */
  plainButtons?: boolean
}

export const DEFAULT_THEME = 'openkumi'

/** The built-in themes, OpenKumi's own first: each named after the mascot colour it is in. */
export const PALETTES: Palette[] = [
  { id: DEFAULT_THEME, name: 'OpenKumi', color: '#7a8499', hue: 280, tint: 0, light: [0.546, 0.215, 262.9], dark: [0.716, 0.142, 254.6], plainButtons: true },
  { id: 'berry', name: t('Berry'), color: '#ff7eb6', hue: 355, tint: 0.016, light: [0.6, 0.19, 357], dark: [0.77, 0.14, 357] },
  { id: 'tangerine', name: t('Tangerine'), color: '#ffa552', hue: 55, tint: 0.017, light: [0.65, 0.17, 48], dark: [0.79, 0.14, 60] },
  { id: 'lemon', name: t('Lemon'), color: '#ffd65c', hue: 95, tint: 0.02, light: [0.82, 0.16, 92], dark: [0.87, 0.15, 95], darkText: true },
  { id: 'mint', name: t('Mint'), color: '#4fd6ad', hue: 172, tint: 0.016, light: [0.62, 0.12, 172], dark: [0.8, 0.12, 172] },
  { id: 'sky', name: t('Sky'), color: '#5ab8ff', hue: 240, tint: 0.018, light: [0.6, 0.15, 245], dark: [0.77, 0.12, 240] },
  { id: 'grape', name: t('Grape'), color: '#b48cff', hue: 300, tint: 0.021, light: [0.56, 0.19, 295], dark: [0.76, 0.14, 295] },
  { id: 'cocoa', name: t('Cocoa'), color: '#b88a6a', hue: 62, tint: 0.026, light: [0.52, 0.08, 50], dark: [0.77, 0.07, 62] },
  { id: 'slate', name: t('Slate'), color: '#7a8499', hue: 255, tint: 0.03, light: [0.46, 0.05, 255], dark: [0.8, 0.04, 255] },
]

/** How far the greys lean towards a custom theme's colour, for each choice in the editor. */
export const TINTS: Record<CustomTheme['background'], number> = { plain: 0, touch: 0.016, more: 0.034 }

/** A theme made from one colour: the accent keeps its hue and as much of its colour as reads well in each mode. */
export function paletteFrom(theme: Pick<CustomTheme, 'color' | 'background' | 'buttons'> & { id?: string; name?: string }): Palette {
  const [, chroma, hue] = toOklch(theme.color)
  const grey = chroma < 0.04
  const yellow = !grey && hue > 75 && hue < 115
  return {
    id: theme.id ?? 'custom',
    name: theme.name ?? '',
    color: theme.color,
    hue,
    tint: TINTS[theme.background] ?? TINTS.touch,
    light: grey ? [0.45, chroma, hue] : yellow ? [0.82, Math.min(chroma, 0.16), hue] : [0.6, Math.min(chroma, 0.19), hue],
    dark: grey ? [0.82, chroma, hue] : [0.78, Math.min(chroma, 0.14), hue],
    darkText: yellow,
    plainButtons: theme.buttons === 'plain',
  }
}

/** The theme with this id among the built-in ones and the person's own; OpenKumi's when there is none (it was deleted, or made on a newer app). */
export function findPalette(id: string, own: CustomTheme[] | undefined): Palette {
  const mine = own?.find((theme) => theme.id === id)
  return mine ? paletteFrom(mine) : (PALETTES.find((p) => p.id === id) ?? PALETTES[0])
}

/** OpenKumi's own colours, as the desktop app's stylesheet has them. */
const OPENKUMI: Record<Mode, ThemeColors> = {
  light: {
    bg: '#ffffff', side: '#f7f7f8', raised: '#ffffff', card: '#ffffff', setPage: '#f5f5f7', setCard: '#ffffff', user: '#f1f1f3', text: '#18181b', muted: '#63636c', faint: '#7d7d87',
    border: 'rgba(0, 0, 0, 0.09)', borderStrong: 'rgba(0, 0, 0, 0.2)', hover: 'rgba(0, 0, 0, 0.045)', active: 'rgba(0, 0, 0, 0.075)', canvas: '#e9e9ec', track: '#d4d4da', segment: '#ffffff',
    primary: '#18181b', onPrimary: '#ffffff', accent: '#2563eb', onAccent: '#ffffff', switch: '#16a34a',
  },
  dark: {
    bg: '#0c0c0d', side: '#111113', raised: '#17171a', card: '#121214', setPage: '#0c0c0d', setCard: '#19191c', user: '#1d1d21', text: '#ededef', muted: '#9a9aa3', faint: '#74747e',
    border: 'rgba(255, 255, 255, 0.08)', borderStrong: 'rgba(255, 255, 255, 0.16)', hover: 'rgba(255, 255, 255, 0.055)', active: 'rgba(255, 255, 255, 0.09)', canvas: '#070708', track: 'rgba(255, 255, 255, 0.16)', segment: '#36363c',
    primary: '#f4f4f5', onPrimary: '#111113', accent: '#6aa9ff', onAccent: '#0c0c0d', switch: '#4ade80',
  },
}

/** A theme's colours in one mode. */
export function themeColors(p: Palette, mode: Mode): ThemeColors {
  if (p.id === DEFAULT_THEME) return OPENKUMI[mode]
  const { hue: h, tint: c } = p
  const grey = (l: number, k: number) => hex([l, c * k, h])
  const veil = (l: number, a: number) => rgba([l, c * 2, h], a)
  const onAccent = mode === 'light' && !p.darkText ? '#ffffff' : hex([mode === 'light' ? 0.24 : 0.2, 0.045, p[mode][2]])
  const accent = hex(legible(p[mode], onAccent))
  const plain = OPENKUMI[mode]
  const buttons = p.plainButtons ? { primary: plain.primary, onPrimary: plain.onPrimary } : { primary: accent, onPrimary: onAccent }
  if (mode === 'light') {
    const card = grey(0.999, 0.3)
    return {
      bg: grey(0.995, 0.35), side: grey(0.975, 1), raised: card, card, setPage: grey(0.967, 1.15), setCard: card, user: grey(0.945, 2.4),
      text: grey(0.22, 1.4), muted: grey(0.49, 1.7), faint: grey(0.61, 1.5),
      border: veil(0.25, 0.1), borderStrong: veil(0.25, 0.2), hover: veil(0.25, 0.045), active: veil(0.25, 0.08),
      canvas: grey(0.93, 1.2), track: grey(0.86, 1.5), segment: '#ffffff', ...buttons, accent, onAccent, switch: accent,
    }
  }
  return {
    bg: grey(0.15, 0.9), side: grey(0.172, 1), raised: grey(0.225, 1.1), card: grey(0.175, 1), setPage: grey(0.15, 0.9), setCard: grey(0.212, 1.1), user: grey(0.27, 2),
    text: grey(0.94, 0.5), muted: grey(0.7, 1.2), faint: grey(0.58, 1),
    border: veil(0.95, 0.085), borderStrong: veil(0.95, 0.17), hover: veil(0.95, 0.055), active: veil(0.95, 0.09),
    canvas: grey(0.1, 0.8), track: grey(0.36, 1), segment: grey(0.36, 1), ...buttons, accent, onAccent, switch: accent,
  }
}

/**
 * The colours a bot's conversation takes from its mascot's colour, over the theme, when the person
 * has bots in their own colour: buttons, what is picked and the owner's own messages.
 */
export function botColors(color: string, mode: Mode): Pick<ThemeColors, 'primary' | 'onPrimary' | 'accent' | 'onAccent' | 'user' | 'switch'> {
  // A grey body (cloud, slate) tints the owner's messages only as far as it has colour itself.
  const p = { ...paletteFrom({ color, background: 'more', buttons: 'accent' }), tint: Math.min(0.035, toOklch(color)[1]) }
  const all = themeColors(p, mode)
  return { primary: all.primary, onPrimary: all.onPrimary, accent: all.accent, onAccent: all.onAccent, user: all.user, switch: all.switch }
}

/** The colour a theme's swatch is in: its accent, or for OpenKumi's own, its near-black and near-white buttons. */
export const swatchColor = (p: Palette, mode: Mode) => (p.id === DEFAULT_THEME ? OPENKUMI[mode].primary : themeColors(p, mode).accent)

/** The desktop app's token for each colour: `setPage` is `--set-page`. */
export const cssName = (key: keyof ThemeColors) => `--${key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)}`

/** A new id for a theme the person makes. */
export const newThemeId = () => `mine-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

// ---- OKLCH, to and from sRGB

/** A "#rrggbb" colour in OKLCH. */
export function toOklch(color: string): Oklch {
  const n = parseInt(color.slice(1, 7), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const x = v / 255
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
  })
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [L, Math.hypot(A, B), Math.round(((Math.atan2(B, A) * 180) / Math.PI + 360) % 360)]
}

/** sRGB channels (0–1) of an OKLCH colour, or null when it falls outside what a screen shows. */
function channels([L, C, H]: Oklch): number[] | null {
  const a = C * Math.cos((H * Math.PI) / 180)
  const b = C * Math.sin((H * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const linear = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
  if (linear.some((v) => v < -0.0005 || v > 1.0005)) return null
  return linear.map((v) => {
    const x = Math.min(1, Math.max(0, v))
    return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055
  })
}

/** The colour's sRGB channels, 0–255, with as much of its chroma as a screen can show at its lightness and hue. */
function rgb(color: Oklch): number[] {
  let found = channels(color)
  if (!found) {
    let [low, high] = [0, color[1]]
    for (let i = 0; i < 20; i++) {
      const mid = (low + high) / 2
      if (channels([color[0], mid, color[2]])) low = mid
      else high = mid
    }
    found = channels([color[0], low, color[2]]) ?? [0, 0, 0]
  }
  return found.map((v) => Math.round(v * 255))
}

/** The colour made lighter or darker, as far as it takes for `ink` on it to read well (4.5 to 1, as WCAG asks of text). */
function legible(color: Oklch, ink: string): Oklch {
  const lighten = luminance(ink) < 0.5
  let [l] = color
  for (let i = 0; i < 50 && contrast(hex([l, color[1], color[2]]), ink) < 4.5; i++) l += lighten ? 0.01 : -0.01
  return [l, color[1], color[2]]
}

/** A "#rrggbb" colour's relative luminance, as WCAG works it out. */
export function luminance(color: string): number {
  const n = parseInt(color.slice(1, 7), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    .map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
}

/** How far apart two "#rrggbb" colours are in lightness, from 1 to 21 (WCAG). */
export function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (high + 0.05) / (low + 0.05)
}

const hex = (color: Oklch) => '#' + rgb(color).map((v) => v.toString(16).padStart(2, '0')).join('')
const rgba = (color: Oklch, alpha: number) => `rgba(${rgb(color).join(', ')}, ${alpha})`
