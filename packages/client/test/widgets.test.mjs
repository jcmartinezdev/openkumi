import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { LANGUAGES } from '../../shared/src/i18n.ts'
import { allowed, tapOf, widgetNews } from '../src/widgets.ts'

test('a widget’s link says what was tapped, and no other link is one', () => {
  assert.deepEqual(tapOf('openkumi://widget/artifact?id=a%20b'), { kind: 'artifact', id: 'a b', pass: '' })
  assert.deepEqual(tapOf('openkumi://widget/call?id=kumi&pass=P-1'), { kind: 'call', id: 'kumi', pass: 'P-1' })
  assert.deepEqual(tapOf('openkumi://widget/library'), { kind: 'library', id: '', pass: '' })
  assert.equal(tapOf('openkumi://pair?address=x&code=y'), null)
  assert.equal(tapOf('openkumi://sign-in/callback?code=1'), null)
  assert.equal(tapOf('/chat/bot:kumi'), null)
  // Nothing to go to: the app opens, and stays where it is.
  assert.equal(tapOf('openkumi://widget/call').kind, 'app')
  assert.equal(tapOf('openkumi://widget/erase?id=kumi').kind, 'app')
})

test('only a widget has the microphone listen: a link from elsewhere opens the conversation', () => {
  const tap = (kind) => ({ kind, id: 'kumi', pass: '' })
  assert.equal(allowed(tap('call'), true), 'call')
  assert.equal(allowed(tap('speak'), true), 'speak')
  assert.equal(allowed(tap('call'), false), 'chat')
  assert.equal(allowed(tap('speak'), false), 'type')
  assert.equal(allowed(tap('artifact'), false), 'artifact')
})

test('widgets are drawn anew for what they show, not for what they do not', () => {
  const state = {
    bots: [{ id: 'kumi', name: 'Kumi', emoji: '🐻', look: { color: 'sky' } }],
    settings: { botSort: 'created', botOrder: [], hiddenBots: [] },
    artifacts: [{ id: 'a', botId: 'kumi', title: 'Visits', edited: 1, every: 60, refreshed: 1 }],
    automations: [{ id: 'b', botId: 'kumi', title: 'News', lastRunAt: 1, lastStatus: 'running', nextRunAt: 5 }],
  }
  const before = widgetNews(state)
  assert.equal(widgetNews({ ...state, automations: [{ ...state.automations[0], nextRunAt: 6 }] }), before)
  assert.notEqual(widgetNews({ ...state, automations: [{ ...state.automations[0], lastStatus: 'completed' }] }), before)
  assert.notEqual(widgetNews({ ...state, artifacts: [{ ...state.artifacts[0], refreshed: 2 }] }), before)
  // The number is picked after the page was written, which its times do not say.
  assert.notEqual(widgetNews({ ...state, artifacts: [{ ...state.artifacts[0], glance: { label: 'Visits', value: 5 } }] }), before)
  assert.notEqual(widgetNews({ ...state, bots: [{ ...state.bots[0], name: 'Bear' }] }), before)
})

test('every text of the widgets is in every language the app is in', () => {
  const folder = path.resolve(import.meta.dirname, '../../../apps/mobile/modules/widgets')
  const swift = ['extension', 'control'].flatMap((part) => fs.readdirSync(path.join(folder, part)).filter((file) => file.endsWith('.swift')).map((file) => fs.readFileSync(path.join(folder, part, file), 'utf8'))).join('\n')
  // What the widgets say themselves goes through Words; the rest is what iOS shows of them.
  const said = /(?:words|self|Words\(\)|\$0)\("([^"]+)"|(?:LocalizedStringResource = |TypeDisplayRepresentation = |IntentDescription\(|@Parameter\(title: |(?:configurationDisplayName|\.displayName|\.description)\()"([^"]+)"/g
  const texts = new Set([...swift.matchAll(said)].map((found) => found[1] ?? found[2]))
  assert.ok(texts.size > 50, `only ${texts.size} texts were found`)
  const { strings } = JSON.parse(fs.readFileSync(path.join(folder, 'extension/Localizable.xcstrings'), 'utf8'))
  assert.deepEqual(Object.keys(strings).filter((text) => !texts.has(text)), [], 'texts that are not shown any more')
  const blanks = (text) => [...text.matchAll(/%(?:@|lld|%)/g)].map(([blank]) => blank).sort()
  for (const text of texts) {
    for (const { id: language } of LANGUAGES) {
      const translated = strings[text]?.localizations[language]?.stringUnit.value
      assert.ok(translated, `“${text}” is not translated to ${language}`)
      assert.deepEqual(blanks(translated), blanks(text), `“${text}” in ${language}`)
    }
  }
})

test('every text of Android’s widgets is in every language too, in the words the iPhone’s have', () => {
  const modules = path.resolve(import.meta.dirname, '../../../apps/mobile/modules')
  const main = path.join(modules, 'widgets-android/android/src/main')
  const texts = (language) => new Map([...fs.readFileSync(path.join(main, `res/values${language === 'en' ? '' : `-${language}`}/strings.xml`), 'utf8').matchAll(/<string name="([^"]+)">([^<]*)</g)].map(([, name, text]) => [name, text]))
  const blanks = (text) => [...text.matchAll(/%(?:\d\$[sd]|%)/g)].map(([blank]) => blank).sort()
  // As the iPhone's are written, to compare the two.
  const plain = (text) => text.replace(/%\d\$s/g, '%@').replace(/%\d\$d/g, '%lld').replaceAll("\\'", "'").replaceAll('&amp;', '&')

  const english = texts('en')
  assert.ok(english.size > 50, `only ${english.size} texts were found`)
  const used = fs.readdirSync(main, { recursive: true }).filter((file) => /\.(kt|xml)$/.test(file) && !file.endsWith('strings.xml')).map((file) => fs.readFileSync(path.join(main, file), 'utf8')).join('\n')
  const shown = new Set([...used.matchAll(/(?:R\.|@)string[./](widget_\w+)/g)].map(([, name]) => name))
  assert.deepEqual([...english.keys()].filter((name) => !shown.has(name)), [], 'texts that are not shown any more')
  assert.deepEqual([...shown].filter((name) => !english.has(name)), [], 'texts that are missing')

  const { strings } = JSON.parse(fs.readFileSync(path.join(modules, 'widgets/extension/Localizable.xcstrings'), 'utf8'))
  for (const { id: language } of LANGUAGES) {
    const translated = texts(language)
    assert.deepEqual([...translated.keys()], [...english.keys()], `the texts in ${language}`)
    for (const [name, text] of english) {
      assert.ok(translated.get(name).trim(), `${name} in ${language} is empty`)
      assert.deepEqual(blanks(translated.get(name)), blanks(text), `${name} in ${language}`)
      const iphone = strings[plain(text)]?.localizations[language]?.stringUnit.value
      if (iphone) assert.equal(plain(translated.get(name)), iphone, `${name} in ${language}, which the iPhone says too`)
    }
  }
})
