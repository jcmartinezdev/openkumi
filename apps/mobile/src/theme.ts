// Colours, in the app's light and dark dress (the same ones the desktop app uses), and in the colour
// theme picked in Settings › Appearance (packages/client/src/themes.ts). Whether the app is light or
// dark follows the phone unless Settings › Appearance says otherwise (src/prefs.ts).
import { createContext, createElement, useContext, useMemo, type ReactNode } from 'react'
import { useColorScheme } from 'react-native'
import type { Bot, CustomTheme } from '@openkumi/shared'
import { BODY_COLORS, UNDECIDED } from '@openkumi/client/mascot'
import { useStore } from '@openkumi/client/store'
import { DEFAULT_THEME, type Mode, type Palette, type ThemeColors, botColors, findPalette, themeColors } from '@openkumi/client/themes'
import { usePrefs } from './prefs'

const dark = { bg: '#0c0c0d', side: '#111113', card: '#161618', raised: '#1c1c1f', border: 'rgba(255,255,255,0.09)', text: '#ededef', muted: '#9a9aa3', faint: '#74747e', primary: '#f4f4f5', onPrimary: '#111113', bubble: '#232326', segment: '#46464c', ok: '#4ade80', err: '#f87171', run: '#fbbf24', runText: '#fbbf24', runTint: 'rgba(251,191,36,0.16)', fresh: '#6aa9ff', freshText: '#8fbcfb', freshTint: 'rgba(106,169,255,0.17)', group: '#0c0c0d', groupCard: '#1a1a1d', okText: '#4ade80', okTint: 'rgba(74,222,128,0.12)', errTint: 'rgba(248,113,113,0.13)', found: 'rgba(250,204,21,0.3)', accent: '#6aa9ff', onAccent: '#0c0c0d', switch: '#4ade80' }
const light = { bg: '#ffffff', side: '#f7f7f8', card: '#ffffff', raised: '#ffffff', border: 'rgba(0,0,0,0.1)', text: '#18181b', muted: '#63636c', faint: '#8a8a94', primary: '#18181b', onPrimary: '#ffffff', bubble: '#efeff1', segment: '#ffffff', ok: '#16a34a', err: '#dc2626', run: '#d97706', runText: '#a3500b', runTint: 'rgba(217,119,6,0.14)', fresh: '#2563eb', freshText: '#214eb1', freshTint: 'rgba(37,99,235,0.12)', group: '#f2f2f5', groupCard: '#ffffff', okText: '#15803d', okTint: 'rgba(22,163,74,0.1)', errTint: 'rgba(220,38,38,0.08)', found: 'rgba(250,204,21,0.38)', accent: '#2563eb', onAccent: '#ffffff', switch: '#16a34a' }
export type Theme = typeof dark

/** OpenKumi's own colours in both dresses. */
export const THEMES = { light, dark }

/** A theme's colours over OpenKumi's own: the greys, the buttons and the accent; what says how things stand (ok, running, an error) keeps its colour. */
function dress(base: Theme, c: Partial<ThemeColors>): Theme {
  const pick = <K extends keyof ThemeColors>(key: K, fallback: string) => c[key] ?? fallback
  return {
    ...base,
    bg: pick('bg', base.bg),
    side: pick('side', base.side),
    card: pick('card', base.card),
    raised: pick('raised', base.raised),
    border: pick('border', base.border),
    text: pick('text', base.text),
    muted: pick('muted', base.muted),
    faint: pick('faint', base.faint),
    primary: pick('primary', base.primary),
    onPrimary: pick('onPrimary', base.onPrimary),
    bubble: pick('user', base.bubble),
    segment: pick('segment', base.segment),
    group: pick('setPage', base.group),
    groupCard: pick('setCard', base.groupCard),
    accent: pick('accent', base.accent),
    onAccent: pick('onAccent', base.onAccent),
    switch: pick('switch', base.switch),
  }
}

const made = new Map<string, Theme>()
/** A theme's colours in one dress, made once. */
export function themeOf(palette: Palette, mode: Mode): Theme {
  if (palette.id === DEFAULT_THEME) return THEMES[mode]
  const key = JSON.stringify([palette, mode])
  let theme = made.get(key)
  if (!theme) made.set(key, (theme = dress(THEMES[mode], themeColors(palette, mode))))
  return theme
}

/** The person's own themes: those their server keeps, and the one this phone wears if it does not keep it. */
export function useOwnThemes(): CustomTheme[] {
  const kept = useStore((s) => s.settings.themes)
  const worn = usePrefs().ownPalette
  return useMemo(() => (worn && !(kept ?? []).some((theme) => theme.id === worn.id) ? [...(kept ?? []), worn] : (kept ?? [])), [kept, worn])
}

/** The theme this phone wears. */
export function useWornPalette(): Palette {
  const palette = usePrefs().palette
  const own = useOwnThemes()
  return useMemo(() => findPalette(palette, own), [palette, own])
}

/** Colours for a part of the app that wears others than the rest: a bot's conversation in its own colour. */
const Override = createContext<Theme | null>(null)

export function useTheme(): Theme {
  const override = useContext(Override)
  const mode = useAppearance()
  const palette = useWornPalette()
  return override ?? themeOf(palette, mode)
}

/** Light or dark, for what is drawn in a web view (pages, diagrams, formulas). */
export const useAppearance = (): Mode => (useColorScheme() === 'light' ? 'light' : 'dark')

/** A bot's conversation, in its mascot's colour when the person has bots in their own colour. */
export function BotColors({ bot, children }: { bot: Pick<Bot, 'look'> | undefined; children: ReactNode }) {
  const on = usePrefs().botColors
  const mode = useAppearance()
  const palette = useWornPalette()
  const color = bot ? (BODY_COLORS[(bot.look ?? UNDECIDED).color]?.hex ?? BODY_COLORS.cloud.hex) : ''
  const theme = useMemo(() => (on && color ? dress(themeOf(palette, mode), botColors(color, mode)) : null), [on, color, palette, mode])
  return createElement(Override.Provider, { value: theme }, children)
}
