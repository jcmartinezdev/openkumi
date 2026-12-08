// Dresses the window in the colour theme picked in Settings › Appearance. OpenKumi's own colours
// are the stylesheet's (styles.css); another theme's are put on the page over them, worked out for
// light or dark as the window is now (packages/client/src/themes.ts), and again when that changes.
import { useMemo } from 'react'
import type { Bot, CustomTheme } from '@openkumi/shared'
import { BODY_COLORS, UNDECIDED } from '@openkumi/client/mascot'
import { DEFAULT_THEME, type Mode, type Palette, type ThemeColors, botColors, cssName, findPalette, themeColors } from '@openkumi/client/themes'
import { appearance, getPrefs, onPrefs, usePrefs } from './prefs'
import { onState, stateNow, useStore } from './store'

const KEYS: (keyof ThemeColors)[] = ['bg', 'side', 'raised', 'card', 'setPage', 'setCard', 'user', 'text', 'muted', 'faint', 'border', 'borderStrong', 'hover', 'active', 'canvas', 'track', 'segment', 'primary', 'onPrimary', 'accent', 'onAccent', 'switch']

/** The person's own themes: those their environment keeps, and the one this window wears if it does not keep it. */
function ownThemes(kept = stateNow().settings.themes ?? [], worn = getPrefs().ownPalette): CustomTheme[] {
  return worn && !kept.some((theme) => theme.id === worn.id) ? [...kept, worn] : kept
}

/** The theme this window wears. */
export const wornPalette = (): Palette => findPalette(getPrefs().palette, ownThemes())

/** A theme's colours as the stylesheet's tokens, to put on an element. */
export function tokens(colors: Partial<ThemeColors>): Record<string, string> {
  return Object.fromEntries(Object.entries(colors).map(([key, value]) => [cssName(key as keyof ThemeColors), value]))
}

let painted = ''
function paint() {
  const root = document.documentElement
  const palette = wornPalette()
  const mode = appearance()
  const key = palette.id === DEFAULT_THEME ? '' : JSON.stringify([palette, mode])
  if (key === painted) return
  painted = key
  if (!key) return KEYS.forEach((name) => root.style.removeProperty(cssName(name)))
  const colors = themeColors(palette, mode)
  for (const name of KEYS) root.style.setProperty(cssName(name), colors[name])
}

paint()
onPrefs(paint)
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint)
let themes = stateNow().settings.themes
onState((now) => now.settings.themes !== themes && ((themes = now.settings.themes), paint()))

/** The person's own themes, for the Appearance page: the kept ones, and the worn one if it is not kept. */
export function useOwnThemes(): CustomTheme[] {
  const kept = useStore((s) => s.settings.themes)
  const worn = usePrefs().ownPalette
  return useMemo(() => ownThemes(kept ?? [], worn), [kept, worn])
}

/** A bot's conversation in its mascot's colour, when the person has bots in their own colour: tokens for the element around it. */
export function botTokens(bot: Pick<Bot, 'look'> | undefined, mode: Mode, on: boolean): Record<string, string> | undefined {
  if (!on || !bot) return undefined
  return tokens(botColors(BODY_COLORS[(bot.look ?? UNDECIDED).color]?.hex ?? BODY_COLORS.cloud.hex, mode))
}
