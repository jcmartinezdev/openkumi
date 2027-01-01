// What both apps know of the models there are to run on (src/models.ts).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'

// Bundled without the store it fetches through, which keeps a connection going (as in usage.test.mjs).
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-models-'))
const noStore = {
  name: 'no-store',
  setup(bundling) {
    bundling.onResolve({ filter: /^\.\/store$/ }, () => ({ path: 'store', namespace: 'left-out' }))
    bundling.onLoad({ filter: /.*/, namespace: 'left-out' }, () => ({ contents: 'export const api = () => {}; export const onEnvironmentChange = () => {}', loader: 'js' }))
  },
}
let models
before(async () => {
  const bundle = path.join(out, 'models.mjs')
  await build({ entryPoints: [path.join(import.meta.dirname, '../src/models.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning', plugins: [noStore], external: ['react'] })
  // React is found from here, and not from the folder the bundle is in.
  fs.symlinkSync(path.resolve(import.meta.dirname, '../../../node_modules'), path.join(out, 'node_modules'))
  models = await import(bundle)
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

const on = (id) => ({ id, name: id, kind: 'cli', connected: true, detail: 'Signed in', enabled: true })
const gone = (id, detail = 'Not installed') => ({ id, name: id, kind: 'cli', connected: false, detail, enabled: false })
const kumi = { provider: 'codex' }

test('no model is ready where none was found, and only there', () => {
  const none = (...providers) => models.noModelReady(kumi, providers)
  assert.equal(none(gone('codex'), gone('claude-code', 'Installed, not signed in'), gone('local', 'Not running')), true)
  assert.equal(none(on('codex'), gone('claude-code')), false)
  // Another one is ready: the bot can be put on it, or moves there by itself.
  assert.equal(none(gone('codex'), on('claude-code')), false)
})

test('a provider that is switched off is no help to a bot, except to one already on it', () => {
  const off = (id) => ({ ...on(id), enabled: false })
  assert.equal(models.noModelReady(kumi, [gone('codex'), off('claude-code')]), true)
  assert.equal(models.noModelReady({ provider: 'claude-code' }, [gone('codex'), off('claude-code')]), false)
})

test('nothing is said of it until the environment has looked, nor by an older server that does not say what is on', () => {
  assert.equal(models.noModelReady(kumi, []), false)
  assert.equal(models.noModelReady(kumi, [gone('codex', 'Checking…'), gone('claude-code')]), false)
  const { enabled, ...older } = on('claude-code')
  assert.equal(models.noModelReady(kumi, [gone('codex'), older]), false)
})
