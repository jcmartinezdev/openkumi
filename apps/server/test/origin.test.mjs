// What a message between bots says began it (basisOf in agent.ts), after the owner answered a card.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-origin-'))
process.env.OPENKUMI_HOME = home
process.env.OPENKUMI_VAULT_KEYS = path.join(home, 'keys')
process.env.OPENKUMI_TELEMETRY = '0'
process.env.OPENKUMI_MOCK = '1'
const { basisOf, conversation } = await import('../src/agent.ts')
const { createBot } = await import('../src/bots.ts')
const db = await import('../src/db.ts')
after(() => {
  db.closeDb()
  fs.rmSync(home, { recursive: true, force: true })
})

test('a yes on a card goes on with what an automation of another bot began: that still began it, not the owner', async () => {
  const bot = await createBot({ name: 'Property', provider: 'mock' })
  const thread = conversation(bot.id)
  const began = { kind: 'automation', bot: { id: 'kumi', name: 'Kumi' }, title: 'Inbox', threadId: 't_run' }
  db.addItem(thread.id, { type: 'message', role: 'user', source: 'bot', bot: { id: 'kumi', name: 'Kumi' }, text: 'Pay the invoice.', key: 'k', origin: began })
  db.addItem(thread.id, { type: 'message', role: 'user', source: 'user', text: '[The user said yes to what you asked to do.]', approval: { id: 'a', answer: 'allowed' } })
  assert.deepEqual(basisOf(thread).origin('chef'), began)
  // What they write themselves is theirs.
  const own = db.addItem(thread.id, { type: 'message', role: 'user', source: 'user', text: 'Tell Chef.' })
  assert.deepEqual(basisOf(thread).origin('chef'), { kind: 'user', bot: { id: bot.id, name: 'Property' }, threadId: thread.id, itemId: own.id })
})
