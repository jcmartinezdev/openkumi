// What the iPhone app does while no model is ready to answer (apps/mobile/src/NoModel.tsx and
// sending.ts): nothing is sent, it says what to install, and a model is looked for meanwhile. When
// no model counts as ready is the same for both apps, and is tested in models.test.mjs.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, beforeEach, mock, test } from 'node:test'
import { build } from 'esbuild'
import { LANGUAGES } from '../../shared/src/i18n.ts'

const MOBILE = path.resolve(import.meta.dirname, '../../../apps/mobile')
const OTHERS = LANGUAGES.map(({ id }) => id).filter((id) => id !== 'en')
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-phone-no-model-'))

/** What the app did: the links it opened, the screens it went to, what it asked the server, and what there is to press. */
const did = (globalThis.did = { opened: [], went: [], asked: [], buttons: [], answer: () => Promise.resolve() })

// React Native's views as tags, so that a screen's words can be read, and nothing that needs a phone or a server.
const STANDINS = {
  'react-native': `
    import { createElement } from 'react'
    export const View = ({ children }) => createElement('div', null, children)
    export const Text = ({ children }) => createElement('p', null, children)
    export const Pressable = ({ children, accessibilityRole, onPress }) => (globalThis.did.buttons.push({ role: accessibilityRole, onPress }), createElement('button', null, children))
    export const Linking = { openURL: async (url) => void globalThis.did.opened.push(url) }
    export const StyleSheet = { create: (styles) => styles, hairlineWidth: 1 }`,
  'expo-router': 'export const useRouter = () => ({ push: (to) => globalThis.did.went.push(to) })',
  '@openkumi/client/store': 'export const api = (...asked) => (globalThis.did.asked.push(asked), globalThis.did.answer())',
  './prefs': 'export const useTextScale = () => 1',
  './theme': 'export const useTheme = () => ({})',
}
const standIns = {
  name: 'stand-ins',
  setup(bundling) {
    bundling.onResolve({ filter: /.*/ }, ({ path: wanted }) => (wanted in STANDINS ? { path: wanted, namespace: 'stand-in' } : undefined))
    bundling.onLoad({ filter: /.*/, namespace: 'stand-in' }, ({ path: wanted }) => ({ contents: STANDINS[wanted], loader: 'js', resolveDir: import.meta.dirname }))
  },
}

let app
before(async () => {
  const bundle = path.join(out, 'phone.mjs')
  const contents = [
    `export { NoModel, lookForModel } from './src/NoModel'`,
    `export { sendLabel, waitsFor } from './src/sending'`,
    `export { startLanguage } from '@openkumi/shared/i18n'`,
    `export { createElement } from 'react'`,
    `export { renderToStaticMarkup } from 'react-dom/server'`,
    ...OTHERS.map((id) => `export { TRANSLATIONS as ${id} } from './src/${id}'`),
  ].join('\n')
  await build({
    stdin: { contents, resolveDir: MOBILE, loader: 'ts' },
    bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning', jsx: 'automatic', plugins: [standIns],
    // React's own files ask for Node's modules the older way.
    banner: { js: `import { createRequire } from 'node:module'; const require = createRequire(import.meta.url)` },
  })
  app = await import(bundle)
})
after(() => fs.rmSync(out, { recursive: true, force: true }))
beforeEach(() => {
  Object.assign(did, { opened: [], went: [], asked: [], buttons: [], answer: () => Promise.resolve() })
  app.startLanguage('en', [])
})

/** The words the note shows, a line for each text. */
const words = (props) => app.renderToStaticMarkup(app.createElement(app.NoModel, props)).replace(/<\/p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").trim().split('\n')

test('a message waits while no model is ready, and the send button says for what', () => {
  const ready = { connected: true, noModel: false, uploading: false }
  const label = (now) => app.sendLabel(app.waitsFor({ ...ready, ...now }))
  assert.equal(app.waitsFor(ready), null)
  assert.equal(label({}), 'Send')
  assert.equal(app.waitsFor({ ...ready, noModel: true }), 'model')
  assert.equal(label({ noModel: true }), 'Send, once a model is connected')
  // As before, it waits for its files too; and offline, whether there is a model is not known.
  assert.equal(label({ uploading: true }), 'Send, once the files are added')
  assert.equal(app.waitsFor({ ...ready, noModel: true, uploading: true }), 'model')
  assert.equal(label({ connected: false, noModel: true }), 'Send, once the connection is back')
})

test('it says what to install, and leads to the providers and to the page that explains it', () => {
  for (const middle of [true, false]) {
    did.buttons = []
    const [title, how, providers, guide] = words({ middle })
    assert.equal(title, 'Connect a model to start chatting.')
    assert.match(how, /^On the computer running OpenKumi, install one of these and sign in to it: Claude Code, Codex, Grok, Antigravity or OpenCode\./)
    assert.deepEqual([providers, guide], ['Providers', 'How to set one up'])
    assert.deepEqual(did.buttons.map((b) => b.role), ['button', 'link'])
    did.buttons.forEach((b) => b.onPress())
  }
  assert.deepEqual(did.went, ['/settings/providers', '/settings/providers'])
  // The phone's own browser opens it, not a page within the app.
  assert.deepEqual(did.opened, ['https://docs.openkumi.ai/setup/providers/', 'https://docs.openkumi.ai/setup/providers/'])
})

test('over the message box it is short while the keyboard is up, and keeps both ways on', () => {
  assert.deepEqual(words({ keyboard: true }), ['Connect a model to start chatting.', 'Providers', 'How to set one up'])
  assert.equal(words({ middle: true, keyboard: true }).length, 4)
})

test('every language names everything that can be installed', () => {
  const english = words({ middle: true })
  for (const lang of OTHERS) {
    app.startLanguage(lang, [app[lang]])
    const said = words({ middle: true })
    assert.equal(said.length, english.length, lang)
    said.forEach((line, i) => assert.notEqual(line, english[i], `${lang}: “${line}” is in English`))
    for (const name of ['OpenKumi', 'Claude Code', 'Codex', 'Grok', 'Antigravity', 'OpenCode', 'Ollama', 'LM Studio']) assert.ok(said[1].includes(name), `${name} in ${lang}`)
    assert.notEqual(app.sendLabel('model'), 'Send, once a model is connected', lang)
  }
})

test('a model is looked for at once and every so often, one look at a time, until told to stop', async () => {
  mock.timers.enable({ apis: ['setInterval'] })
  try {
    const settled = () => new Promise((resolve) => setImmediate(resolve))
    let answered
    did.answer = () => new Promise((resolve) => (answered = resolve))
    const stop = app.lookForModel()
    assert.deepEqual(did.asked, [['POST', '/api/providers/check']])
    // The server is still at the first look: no other is asked for.
    mock.timers.tick(15_000)
    assert.equal(did.asked.length, 1)
    answered()
    await settled()
    // One that fails does not end it.
    did.answer = () => Promise.reject(new Error('offline'))
    mock.timers.tick(15_000)
    await settled()
    mock.timers.tick(15_000)
    await settled()
    assert.equal(did.asked.length, 3)
    stop()
    mock.timers.tick(60_000)
    assert.equal(did.asked.length, 3)
  } finally {
    mock.timers.reset()
  }
})
