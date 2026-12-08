// The person's own colour themes, kept with their settings for every device, and a theme picked
// from a few words by a model (src/themes.ts).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

// The server's modules keep their data in OPENKUMI_HOME, so it is set before they are loaded.
process.env.OPENKUMI_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-themes-'))
const { settings, updateSettings } = await import('../src/settings.ts')
const { readThemeChoice } = await import('../src/themes.ts')
const { HOME } = await import('../src/config.ts')
after(() => fs.rmSync(process.env.OPENKUMI_HOME, { recursive: true, force: true }))

test('own themes are kept with the settings, cleaned, each once', () => {
  assert.deepEqual(settings().themes, [])
  updateSettings({
    themes: [
      { id: 'mine-1', name: '  Forest  ', color: '#3F9A5F', background: 'more', buttons: 'plain' },
      { id: 'mine-1', name: 'The same id again', color: '#000000' },
      { id: 'mine-2', name: 'No background said', color: '#ff7eb6', background: 'loud', buttons: 'neon' },
      { id: 'Not An Id!', name: 'x', color: '#ffffff' },
      { id: 'mine-3', name: '', color: '#ffffff' },
      { id: 'mine-4', name: 'Not a colour', color: 'red' },
      'nonsense',
    ],
  })
  assert.deepEqual(settings().themes, [
    { id: 'mine-1', name: 'Forest', color: '#3f9a5f', background: 'more', buttons: 'plain' },
    { id: 'mine-2', name: 'No background said', color: '#ff7eb6', background: 'touch', buttons: 'accent' },
  ])
  updateSettings({ themes: 'not a list' })
  assert.equal(settings().themes.length, 2, 'what does not fit is ignored')
  const saved = JSON.parse(fs.readFileSync(path.join(HOME, 'settings.json'), 'utf8'))
  assert.equal(saved.themes.length, 2, 'written to settings.json')
  updateSettings({ themes: [] })
  assert.equal(JSON.parse(fs.readFileSync(path.join(HOME, 'settings.json'), 'utf8')).themes, undefined, 'none is the default, left out')
})

test('a model’s answer gives a theme only when it has a name and a colour', () => {
  assert.deepEqual(readThemeChoice('Here you go: {"name":"Forest at dusk","color":"#3F9A5F","background":"more"}'), { name: 'Forest at dusk', color: '#3f9a5f', background: 'more' })
  assert.deepEqual(readThemeChoice('{"name":"Calm","color":"#2f86c9"}'), { name: 'Calm', color: '#2f86c9', background: 'touch' })
  assert.equal(readThemeChoice('{"name":"Calm","color":"blue"}'), null)
  assert.equal(readThemeChoice('{"color":"#2f86c9"}'), null)
  assert.equal(readThemeChoice('I would pick a green.'), null)
  assert.equal(readThemeChoice('{not json}'), null)
})
