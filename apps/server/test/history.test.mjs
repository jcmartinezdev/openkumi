// What of a long conversation is handed to the model, and where it is cut when its older part is
// summarised (history.ts).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-history-'))
process.env.OPENKUMI_HOME = home
after(() => fs.rmSync(home, { recursive: true, force: true }))
const { cut } = await import('../src/history.ts')

const conversation = (...said) => said.map((data, n) => ({ id: n + 1, threadId: 't', createdAt: n, data: { type: 'message', ...data } }))
const user = (text, together) => ({ role: 'user', source: 'user', text, ...(together && { together }) })
const bot = (text) => ({ role: 'assistant', text })
const LONG = 'x'.repeat(4000)

test('a long conversation is cut before something its owner said, never between messages that are answered together', () => {
  const apart = conversation(user('one'), bot(LONG), user('two'), user('three'), bot(LONG))
  assert.deepEqual(cut(apart, 1500).older.map((i) => i.id), [1, 2, 3], 'the newest that was said stays with its answer')
  const together = conversation(user('one'), bot(LONG), user('two', 'a'), user('three', 'a'), bot(LONG))
  assert.deepEqual(cut(together, 1500).older.map((i) => i.id), [1, 2])
  // Two that arrived apart from each other are two turns, also when each came with others.
  const twice = conversation(user('one'), bot(LONG), user('two', 'a'), user('three', 'a'), user('four', 'b'), user('five', 'b'), bot(LONG))
  assert.deepEqual(cut(twice, 1500).older.map((i) => i.id), [1, 2, 3, 4])
})
