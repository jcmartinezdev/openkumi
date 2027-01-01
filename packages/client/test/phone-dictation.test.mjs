// Dictation in the phone's composer (apps/mobile/src/Dictation.tsx): what Send does while it
// listens, and what becomes of the draft when nothing is heard or it fails. And the photo taken in
// a chat, cut to what was seen of it (src/attachments.ts).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, beforeEach, test } from 'node:test'
import { build } from 'esbuild'

const MOBILE = path.resolve(import.meta.dirname, '../../../apps/mobile')
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-phone-dictation-'))

/** What the phone was asked to do and what it showed, and its listener, which the test speaks through. */
const phone = (globalThis.phone = { asked: [], alerts: [], toasts: [], hear: null, away: null, covered: null, os: 'ios' })

// React's hooks for one component at a time, run again whenever something it keeps changes.
const REACT = `
  let cells = [], at = 0, run = () => {}, queued = false, due = []
  const again = () => { if (!queued) { queued = true; queueMicrotask(() => { queued = false; run() }) } }
  const cell = (make) => cells[at++] ?? (cells[at - 1] = make())
  const changed = (had, deps) => !had || !deps || deps.some((d, i) => !Object.is(d, had[i]))
  export const useState = (first) => {
    const own = cell(() => ({ value: typeof first === 'function' ? first() : first }))
    own.set ??= (next) => { const value = typeof next === 'function' ? next(own.value) : next; if (!Object.is(value, own.value)) { own.value = value; again() } }
    return [own.value, own.set]
  }
  export const useRef = (first) => cell(() => ({ current: first }))
  export const useCallback = (fn) => fn, useMemo = (make) => make(), createElement = () => null, Fragment = null
  export const useEffect = (effect, deps) => {
    const own = cell(() => ({}))
    if (changed(own.deps, deps)) due.push(() => { own.undo?.(); own.undo = effect() })
    own.deps = deps ?? null
  }
  export const mount = (use) => {
    const shown = {}
    cells = []
    run = () => { at = 0; due = []; Object.assign(shown, { now: use() }); const todo = due; todo.forEach((fn) => fn()) }
    run()
    return shown
  }
  export const unmount = () => cells.forEach((own) => own.undo?.())
`
const STANDINS = {
  react: REACT,
  'react/jsx-runtime': 'export const jsx = () => null, jsxs = jsx, Fragment = null',
  'react-native': `
    export const Alert = { alert: (...said) => void globalThis.phone.alerts.push(said) }
    export const AppState = { addEventListener: (_, fn) => ((globalThis.phone.away = fn), { remove: () => (globalThis.phone.away = null) }) }
    export const Platform = { get OS() { return globalThis.phone.os } }
    export const Linking = {}, StyleSheet = { create: (styles) => styles }
    export const ActivityIndicator = null, Pressable = null, ScrollView = null, Text = null, View = null, useWindowDimensions = () => ({})`,
  '@shopify/react-native-skia': 'export const Canvas = null, LinearGradient = null, Path = null, Skia = null, vec = null',
  'expo-router': `
    import { useEffect } from 'react'
    export const useFocusEffect = (effect) => useEffect(() => { const left = effect(); globalThis.phone.covered = left; return left }, [])`,
  'expo-haptics': 'export const impactAsync = async () => {}, ImpactFeedbackStyle = {}',
  '@openkumi/dictation': `
    const ask = (what) => async () => void globalThis.phone.asked.push(what)
    export const listener = { onEvent: (fn) => ((globalThis.phone.hear = fn), () => {}), start: ask('start'), stop: ask('stop'), cancel: ask('cancel') }`,
  './icons': 'export const Glyph = null',
  './Toast': 'export const toast = (text) => void globalThis.phone.toasts.push(text)',
  './theme': 'export const useTheme = () => ({})',
}
const standIns = {
  name: 'stand-ins',
  setup(bundling) {
    bundling.onResolve({ filter: /.*/ }, ({ path: wanted }) => (wanted in STANDINS ? { path: wanted, namespace: 'stand-in' } : undefined))
    bundling.onLoad({ filter: /.*/, namespace: 'stand-in' }, ({ path: wanted }) => ({ contents: STANDINS[wanted], loader: 'js' }))
  },
}

let app
before(async () => {
  const bundle = path.join(out, 'dictation.mjs')
  await build({
    stdin: { contents: `export { useSpeaking } from './src/Dictation'; export { mount, unmount } from 'react'`, resolveDir: MOBILE, loader: 'ts' },
    bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning', jsx: 'automatic', plugins: [standIns],
  })
  app = await import(bundle)
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

/** The composer: its draft, what was sent from it, and its dictation. */
let composer
beforeEach(() => {
  Object.assign(phone, { asked: [], alerts: [], toasts: [], os: 'ios' })
  composer = { draft: 'Hi.', sent: [] }
  composer.dictating = app.mount(() => app.useSpeaking({ write: (draft) => (composer.draft = draft), send: (draft) => composer.sent.push(draft) }))
})
const settle = () => new Promise((resolve) => setTimeout(resolve, 5))
const say = async (event) => (phone.hear(event), await settle())
const now = () => composer.dictating.now
/** Speaking into the draft "Hi.", with these words heard so far. */
const speak = async (words) => {
  now().start(composer.draft)
  await say({ type: 'listening' })
  if (words) await say({ type: 'text', settled: '', guess: words })
}

test('Send finishes the dictation, waits for the last words, and sends them with the draft', async () => {
  await speak('Can you')
  assert.equal(composer.draft, 'Hi. Can you')
  now().finishAndSend()
  await settle()
  assert.deepEqual([phone.asked, now().speaking, now().sending, composer.sent], [['start', 'stop'], true, true, []], 'nothing goes while the last words are on their way')
  await say({ type: 'done', text: 'Can you help?' })
  assert.deepEqual([composer.sent, now().speaking, now().sending], [['Hi. Can you help?'], false, false])
  app.unmount()
})

test('with nothing heard, nothing is sent, and the draft stays', async () => {
  await speak('')
  now().finishAndSend()
  await say({ type: 'done', text: ' ' })
  assert.deepEqual([composer.sent, composer.draft, phone.toasts], [[], 'Hi.', ['Nothing was heard, so nothing was sent']])
  app.unmount()
})

test('when it fails, nothing is sent, what was heard stays in the draft, and it says so', async () => {
  await speak('Can you help')
  now().finishAndSend()
  await say({ type: 'failed', code: 'failed', message: 'The microphone went away.' })
  assert.deepEqual([composer.sent, composer.draft, now().speaking], [[], 'Hi. Can you help', false])
  assert.deepEqual(phone.alerts, [['Dictation stopped', 'The microphone went away. Nothing was sent. What was heard is in your draft.']])
  // The next one is not a send: it says only why it stopped.
  await speak('and')
  await say({ type: 'failed', code: 'later', message: '' })
  assert.deepEqual(phone.alerts[1], ['Dictation stopped', 'The speech model for your language is not on the phone yet. Try again in a few minutes.'])
  app.unmount()
})

test('stopping keeps the words without sending, and giving up puts the draft back', async () => {
  await speak('Can you help')
  now().stop()
  await settle()
  assert.equal(now().sending, false)
  await say({ type: 'done', text: 'Can you help?' })
  assert.deepEqual([composer.draft, composer.sent, phone.toasts], ['Hi. Can you help?', [], []])
  await speak('no, wait')
  now().cancel()
  await settle()
  assert.deepEqual([composer.draft, composer.sent, now().speaking, phone.asked.at(-1)], ['Hi. Can you help?', [], false, 'cancel'])
  app.unmount()
})

test('what stopping it was for waits for the last words, and does not come between a message and its going', async () => {
  const done = []
  await speak('Can you')
  now().stop(() => done.push(composer.draft))
  await settle()
  assert.deepEqual(done, [], 'the last words are still on their way')
  await say({ type: 'done', text: 'Can you help?' })
  assert.deepEqual([done, composer.sent], [['Hi. Can you help?'], []])

  await speak('Please')
  now().finishAndSend()
  await settle()
  now().stop(() => done.push('too late'))
  await say({ type: 'done', text: 'Please.' })
  assert.deepEqual([done.length, composer.sent], [1, ['Hi. Can you help? Please.']])
  app.unmount()
})

test('Send after Stop still sends, and going into the background does not undo it', async () => {
  await speak('Can you help')
  now().stop()
  await settle()
  now().finishAndSend()
  await settle()
  phone.away('background')
  await say({ type: 'done', text: 'Can you help?' })
  assert.deepEqual(composer.sent, ['Hi. Can you help?'])
  app.unmount()
})

test('going into the background stops it, with what was said kept', async () => {
  await speak('Can you help')
  phone.away('background')
  await say({ type: 'done', text: 'Can you help?' })
  assert.deepEqual([phone.asked, composer.draft, composer.sent], [['start', 'stop'], 'Hi. Can you help?', []])
  app.unmount()
})

test('on Android, the phone asking for the microphone or a speech model does not stop it; leaving once it listens does', async () => {
  phone.os = 'android'
  now().start(composer.draft)
  await settle()
  phone.away?.('background')
  await say({ type: 'preparing', progress: 0 })
  phone.away?.('background')
  await settle()
  assert.deepEqual([phone.asked, now().phase], [['start'], 'preparing'])
  await say({ type: 'listening' })
  phone.away('background')
  await settle()
  assert.deepEqual([phone.asked, now().phase], [['start', 'stop'], 'finishing'])
  app.unmount()
})

test('on the iPhone, leaving stops it from the start', async () => {
  now().start(composer.draft)
  await settle()
  phone.away('background')
  await settle()
  assert.deepEqual(phone.asked, ['start', 'stop'])
  app.unmount()
})

test('another screen opening over the composer stops it, and a message on its way still goes', async () => {
  await speak('Can you help')
  phone.covered()
  await say({ type: 'done', text: 'Can you help?' })
  assert.deepEqual([phone.asked, composer.draft, composer.sent], [['start', 'stop'], 'Hi. Can you help?', []])

  await speak('Please')
  now().finishAndSend()
  await settle()
  phone.covered()
  await say({ type: 'done', text: 'Please.' })
  assert.deepEqual(composer.sent, ['Hi. Can you help? Please.'])
  app.unmount()
})

test('the time running out while the last words are on their way does not keep the message back', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const turn = () => new Promise((resolve) => setImmediate(resolve))
  now().start(composer.draft)
  phone.hear({ type: 'listening' })
  await turn()
  now().finishAndSend()
  await turn()
  t.mock.timers.tick(11 * 60_000)
  phone.hear({ type: 'done', text: 'Can you help?' })
  await turn()
  assert.deepEqual(composer.sent, ['Hi. Can you help?'])
  app.unmount()
})
