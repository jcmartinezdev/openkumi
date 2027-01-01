// What is known of the models on this computer (src/providers/local.ts), with Ollama and LM Studio
// stood in for at the addresses they use: whoever runs the tests may have either of them running.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-local-models-'))
process.env.OPENKUMI_HOME = home
/** What answers, by its port, with the models it has. */
let answering = {}
/** Waited for before an answer, when a test sets it. */
let hold
const real = globalThis.fetch
globalThis.fetch = async (url) => {
  await hold
  const models = answering[new URL(url).port]
  if (!models) throw new TypeError('fetch failed')
  return Response.json({ data: models.map((id) => ({ id })) })
}
after(() => {
  globalThis.fetch = real
  fs.rmSync(home, { recursive: true, force: true })
})
const { getProvider } = await import('../src/providers/index.ts')
const localModels = getProvider('local')
const look = async (now) => {
  answering = now
  await localModels.refresh()
  return localModels.info()
}

test('Ollama says which models it has, since a bot on any other one cannot answer', async () => {
  const info = await look({ 11434: ['qwen3:8b', 'gemma:latest'] })
  assert.deepEqual([info.connected, info.detail, info.models], [true, 'Ollama · 2 models', ['qwen3:8b', 'gemma:latest']])
  // One was deleted from it.
  assert.deepEqual((await look({ 11434: ['gemma:latest'] })).models, ['gemma:latest'])
  const none = await look({ 11434: [] })
  assert.deepEqual([none.connected, none.detail, none.models], [false, 'Ollama is running, with no models', undefined])
  assert.ok(none.baseUrl, 'it is running: what is missing is a model')
})

test('LM Studio does not, as it may answer with the model it has loaded', async () => {
  const info = await look({ 1234: ['qwen3-8b'] })
  assert.deepEqual([info.connected, info.detail, info.models], [true, 'LM Studio · 1 model', undefined])
})

test('what was found stands while it is looked at again, so that a bot starting meanwhile is not refused', async () => {
  await look({ 11434: ['qwen3:8b'] })
  let go
  hold = new Promise((resolve) => (go = resolve))
  const looking = localModels.refresh()
  const request = { model: 'qwen3:8b', instructions: '', items: [], tools: [], effort: '', webSearch: false, sessionId: 'test', signal: AbortSignal.timeout(5000) }
  assert.doesNotThrow(() => localModels.stream(request))
  go()
  await looking
  hold = undefined
  const gone = await look({})
  assert.deepEqual([gone.connected, gone.detail], [false, 'Not running'])
  assert.throws(() => localModels.stream(request), /No local model server is running/)
})
