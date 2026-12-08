// The colour themes both apps wear (src/themes.ts): every theme gives every colour in light and
// dark, text reads on what it is written on, a theme made from any colour comes out readable too,
// and OpenKumi's own colours are the desktop app's stylesheet's.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { BODY_COLORS } from '../src/mascot.ts'
import { DEFAULT_THEME, PALETTES, botColors, contrast, cssName, findPalette, paletteFrom, themeColors } from '../src/themes.ts'

const MODES = ['light', 'dark']
const COLOUR = /^(#[0-9a-f]{6}|rgba\(\d{1,3}, \d{1,3}, \d{1,3}, (0|1|0?\.\d+)\))$/
const KEYS = Object.keys(themeColors(PALETTES[0], 'light'))

test('every theme gives every colour, in light and dark, as a colour both apps can use', () => {
  const custom = ['#ff7eb6', '#ffd65c', '#7a8499', '#000000', '#ffffff', '#00ff00', '#2f86c9'].flatMap((color) =>
    ['plain', 'touch', 'more'].flatMap((background) => ['accent', 'plain'].map((buttons) => paletteFrom({ color, background, buttons }))),
  )
  for (const palette of [...PALETTES, ...custom]) {
    for (const mode of MODES) {
      const colors = themeColors(palette, mode)
      assert.deepEqual(Object.keys(colors).sort(), [...KEYS].sort())
      for (const [key, value] of Object.entries(colors)) assert.match(value, COLOUR, `${palette.id} ${mode} ${key}`)
    }
  }
})

test('text reads on the theme, and on its buttons, whichever theme and colour', () => {
  const themes = [...PALETTES, ...['#ffff00', '#00ff00', '#0000ff', '#ff0000', '#808080', '#ffffff', '#000000'].map((color) => paletteFrom({ color, background: 'more', buttons: 'accent' }))]
  for (const palette of themes) {
    for (const mode of MODES) {
      const c = themeColors(palette, mode)
      const where = `${palette.id} ${palette.color} ${mode}`
      for (const behind of ['bg', 'setCard', 'user']) assert.ok(contrast(c.text, c[behind]) >= 7, `${where}: text on ${behind}`)
      assert.ok(contrast(c.muted, c.setCard) >= 4.5, `${where}: muted text on a card`)
      assert.ok(contrast(c.onPrimary, c.primary) >= 4.5, `${where}: a button's words`)
      assert.ok(contrast(c.onAccent, c.accent) >= 4.5, `${where}: words on the accent`)
    }
  }
  for (const [name, { hex }] of Object.entries(BODY_COLORS)) {
    for (const mode of MODES) {
      const c = botColors(hex, mode)
      assert.ok(contrast(c.onPrimary, c.primary) >= 4.5, `${name} ${mode}: a button's words in the bot's colour`)
      assert.ok(contrast(themeColors(PALETTES[0], mode).text, c.user) >= 7, `${name} ${mode}: the owner's words in the bot's colour`)
    }
  }
})

test('OpenKumi’s own colours are the desktop app’s stylesheet’s, light and dark, set nowhere else', () => {
  const css = fs.readFileSync(path.resolve(import.meta.dirname, '../../../apps/web/src/styles.css'), 'utf8')
  // Each is set three times, in this order: dark on :root, then light when the system asks for it, then light when Settings does.
  // One set again further down would win over all of them, and a theme's colours would not be the ones worn.
  for (const key of KEYS) {
    const name = cssName(key)
    const found = [...css.matchAll(new RegExp(`(?<![\\w-])${name}:\\s*([^;]+);`, 'g'))].map((m) => m[1].trim())
    const { light, dark } = { light: themeColors(PALETTES[0], 'light')[key], dark: themeColors(PALETTES[0], 'dark')[key] }
    assert.deepEqual(found, [dark, light, light], name)
  }
})

test('a theme made from one colour keeps its hue, and its background and buttons are as asked', () => {
  const plain = themeColors(paletteFrom({ color: '#3f9a5f', background: 'plain', buttons: 'accent' }), 'light')
  const more = themeColors(paletteFrom({ color: '#3f9a5f', background: 'more', buttons: 'accent' }), 'light')
  assert.match(plain.bg, /^#(..)\1\1$/, 'plain greys lean nowhere')
  assert.notEqual(more.bg, plain.bg, 'more colour tints the background')
  assert.equal(more.primary, more.accent, 'buttons in the colour')
  const bw = themeColors(paletteFrom({ color: '#3f9a5f', background: 'more', buttons: 'plain' }), 'light')
  assert.equal(bw.primary, '#18181b', 'black and white buttons')
  assert.notEqual(bw.accent, bw.primary, 'what is picked keeps the colour')
  assert.equal(paletteFrom({ color: '#ffd65c', background: 'touch', buttons: 'accent' }).darkText, true, 'yellow is written on in dark ink')
})

test('a theme is found by its id among the built-in ones and the person’s own, else it is OpenKumi’s', () => {
  const mine = { id: 'mine-abc', name: 'Forest', color: '#3f9a5f', background: 'more', buttons: 'accent' }
  assert.equal(findPalette('grape', []).id, 'grape')
  assert.equal(findPalette('mine-abc', [mine]).name, 'Forest')
  assert.equal(findPalette('mine-abc', []).id, DEFAULT_THEME, 'one deleted, or made on a newer app')
  assert.equal(findPalette('nonsense', undefined).id, DEFAULT_THEME)
})
