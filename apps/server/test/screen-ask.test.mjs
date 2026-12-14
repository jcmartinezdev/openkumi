import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

test('a provider refusing images cannot silently answer a screen question without the selection', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'kumi-screen-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  process.env.OPENKUMI_HOME = home
  await import('../src/providers/index.ts')
  const { chat } = await import('../src/providers/openai-compat.ts')
  const config = { baseUrl: 'https://model.invalid', apiKey: '' }
  const file = { type: 'image/png', path: path.join(home, 'selection.png'), size: 3 }
  fs.writeFileSync(file.path, 'abc')
  const user = { type: 'message', source: 'user', role: 'user', text: 'What is this?', attachments: [file] }
  const ask = (message) => Array.fromAsync(chat(config, { model: 'test', instructions: '', items: [message], tools: [], show: (files) => files }))
  const requests = []
  t.mock.method(globalThis, 'fetch', async (_, { body }) => {
    const { content } = JSON.parse(body).messages.at(-1)
    requests.push(content)
    return Array.isArray(content) ? new Response('Unsupported image input', { status: 400 }) : new Response('data: [DONE]\n\n')
  })
  await assert.rejects(ask({ ...user, screenAskId: crypto.randomUUID() }), /model.*screen selection/)
  assert.equal(requests.length, 1)
  assert.equal(requests[0][1].type, 'image_url')
  // An ordinary attachment still has the usual fallback to its file name.
  await ask(user)
  assert.equal(requests.length, 3)
  assert.match(requests[2], /selection.png/)
})
