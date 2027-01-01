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
    bundling.onLoad({ filter: /.*/, namespace: 'left-out' }, () => ({ contents: 'export const api = () => {}; export const onEnvironmentChange = () => {}; export const useStore = () => {}', loader: 'js' }))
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

test('no model is ready where none was found, and only there', () => {
  const none = (...providers) => models.noModelReady(providers)
  assert.equal(none(gone('codex'), gone('claude-code', 'Installed, not signed in'), gone('local', 'Not running')), true)
  assert.equal(none(on('codex'), gone('claude-code')), false)
  // Another one is ready: the bot can be put on it, or moves there by itself.
  assert.equal(none(gone('codex'), on('claude-code')), false)
})

test('a provider that is switched off is not ready, as the server refuses it', () => {
  assert.equal(models.noModelReady([gone('codex'), { ...on('claude-code'), enabled: false }]), true)
})

test('nothing is said of it until the environment has looked, nor by an older server that does not say what is on', () => {
  assert.equal(models.noModelReady([]), false)
  assert.equal(models.noModelReady([gone('codex', 'Checking…'), gone('claude-code')]), false)
  const { enabled, ...older } = on('claude-code')
  assert.equal(models.noModelReady([gone('codex'), older]), false)
})

const why = (bot, providers, thread) => models.modelGone({ model: '', ...bot }, thread, providers)?.why ?? null

test('a bot whose own model is gone is told apart from one whose model is ready, and from there being none at all', () => {
  const codex = { provider: 'codex' }
  assert.equal(why(codex, [on('codex'), on('claude-code')]), null)
  assert.equal(why(codex, [gone('codex'), on('claude-code')]), 'not installed')
  assert.equal(why(codex, [gone('codex', 'Installed, not signed in'), on('claude-code')]), 'signed out')
  assert.equal(why(codex, [{ ...on('codex'), enabled: false }, on('claude-code')]), 'off')
  // Whatever else the server finds wrong with it, and a provider it does not have.
  assert.equal(why(codex, [gone('codex', 'Not answering'), on('claude-code')]), 'not ready')
  assert.equal(why({ provider: 'retired' }, [on('claude-code')]), 'not ready')
  // With none for any bot, what to install is said instead (noModelReady).
  assert.equal(why(codex, [gone('codex'), gone('claude-code')]), null)
  // Until the environment has looked, and from an older server that does not say what is on, as there.
  assert.equal(why(codex, [gone('codex'), on('claude-code'), gone('grok', 'Checking…')]), null)
  const { enabled, ...older } = on('codex')
  assert.equal(why(codex, [older, on('claude-code')]), null)
})

test('a local model is gone when its server stopped, or when it was deleted from it', () => {
  const local = (more) => ({ id: 'local', name: 'Local models', kind: 'local', connected: true, enabled: true, detail: 'Ollama · 2 models', baseUrl: 'http://127.0.0.1:11434/v1', ...more })
  const stopped = { ...local({ connected: false, enabled: false, detail: 'Not running' }), baseUrl: undefined }
  const qwen = { provider: 'local', model: 'qwen3:8b' }
  const models = ['qwen3:8b', 'gemma:latest']
  assert.equal(why(qwen, [stopped, on('codex')]), 'not running')
  assert.equal(why(qwen, [local({ models }), on('codex')]), null)
  assert.equal(why(qwen, [local({ models: ['gemma:latest'] }), on('codex')]), 'not downloaded')
  assert.equal(why(qwen, [local({ connected: false, enabled: false, detail: 'Ollama is running, with no models' }), on('codex')]), 'not downloaded')
  // Without its tag it is the latest one, and a bot with none named is on the first there is.
  assert.equal(why({ provider: 'local', model: 'gemma' }, [local({ models })]), null)
  assert.equal(why({ provider: 'local' }, [local({ models })]), null)
  // The other ways Ollama takes a name, and those it runs in its cloud without listing them: none of these is missing.
  for (const model of ['library/gemma', 'registry.ollama.ai/library/gemma:latest', 'https://registry.ollama.ai/library/gemma', 'Gemma:Latest', 'library/qwen3:8b', 'qwen3:8b:local', 'glm:cloud', 'gpt-oss:120b-cloud']) {
    assert.equal(why({ provider: 'local', model }, [local({ models }), on('codex')]), null, model)
  }
  // Another size, and the same name from someone else, are other models.
  for (const model of ['qwen3', 'qwen3:14b', 'someone/gemma', 'hf.co/library/gemma', 'localhost:5000/library/gemma', 'my-cloud']) {
    assert.equal(why({ provider: 'local', model }, [local({ models }), on('codex')]), 'not downloaded', model)
  }
  // Another program may take a model it does not list: nothing is held back for that.
  assert.equal(why(qwen, [local({})]), null)
})

test('a thread with a model of its own is judged by that one, as the server runs it', () => {
  const providers = [on('codex'), gone('claude-code')]
  const thread = (more) => ({ provider: null, model: null, ...more })
  const standing = (bot, t) => models.modelGone({ model: '', ...bot }, thread(t), providers)
  assert.equal(standing({ provider: 'codex' }, {}), null)
  const run = standing({ provider: 'codex' }, { provider: 'claude-code' })
  assert.deepEqual([run.why, run.own], ['not installed', true])
  assert.equal(standing({ provider: 'claude-code' }, { provider: 'codex' }), null)
  assert.equal(standing({ provider: 'claude-code' }, {}).own, false)
})

test('what is said names the bot and what it runs on, and how to get that back', () => {
  const words = (bot, providers) => {
    const { title, fix } = models.goneWords(models.modelGone({ model: '', ...bot }, undefined, providers), 'Kumi')
    return [title, fix]
  }
  assert.deepEqual(words({ provider: 'codex' }, [{ ...gone('codex'), name: 'Codex' }, on('claude-code')]), ['Kumi can’t answer: Codex isn’t installed.', 'Install it again on the computer running OpenKumi.'])
  assert.deepEqual(words({ provider: 'codex' }, [{ ...on('codex'), name: 'Codex', enabled: false }, on('claude-code')]), ['Kumi can’t answer: Codex is switched off.', 'Switch it back on in Settings › Providers.'])
  assert.deepEqual(words({ provider: 'local' }, [{ ...gone('local', 'Not running'), kind: 'local' }, on('codex')]), ['Kumi can’t answer: its local model isn’t running.', 'Start the program that runs it, such as Ollama or LM Studio.'])
})
