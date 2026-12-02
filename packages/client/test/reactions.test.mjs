// Emoji on messages (src/reactions.ts): which stand on what, as both apps work it out from a
// conversation's items, where the owner can put one, and what shows while theirs is on its way.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'

// Bundled as the apps bundle it, but without the store, which keeps a connection going that nothing here needs.
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-reactions-'))
const noStore = {
  name: 'no-store',
  setup(bundling) {
    bundling.onResolve({ filter: /^\.\/store$/ }, () => ({ path: 'store', namespace: 'left-out' }))
    bundling.onLoad({ filter: /.*/, namespace: 'left-out' }, () => ({ contents: 'export const api = (...args) => globalThis.reactionsTestApi(...args)', loader: 'js' }))
  },
}
let reactions
before(async () => {
  const bundle = path.join(out, 'reactions.mjs')
  await build({ entryPoints: [path.join(import.meta.dirname, '../src/reactions.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning', plugins: [noStore] })
  reactions = await import(bundle)
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

let id = 0
const item = (data) => ({ id: ++id, threadId: 't_kumi', data, createdAt: id })
const reaction = (on, by, emoji) => item({ type: 'reaction', on, by, emoji })

test('the reaction that stands on a message is the latest of each, until it is taken off', () => {
  const asked = item({ type: 'message', role: 'user', source: 'user', text: 'I got the offer!' })
  const reply = item({ type: 'message', role: 'assistant', text: 'Congratulations!' })
  const items = [asked, reply, reaction(asked.id, 'bot', '🎉'), reaction(reply.id, 'user', '👍'), reaction(reply.id, 'user', '❤️')]
  let on = reactions.reactionsOf(items)
  assert.deepEqual(reactions.reactionsOn(on, asked.id), { bot: '🎉' })
  assert.deepEqual(reactions.reactionsOn(on, reply.id), { user: '❤️' })
  assert.deepEqual(reactions.reactionsOn(on, 999), {})
  // Taken off, nothing stands; the bot's and the owner's on the same message are each their own.
  on = reactions.reactionsOf([...items, reaction(reply.id, 'user', ''), reaction(asked.id, 'user', '👀')])
  assert.equal(on.has(reply.id), false)
  assert.deepEqual(reactions.reactionsOn(on, asked.id), { bot: '🎉', user: '👀' })
})

test('the owner reacts only in a bot’s own conversation that goes on, on a server that keeps reactions', () => {
  const chat = { kind: 'chat', archivedAt: null }
  assert.equal(reactions.canReact(chat, { reactions: true }), true)
  assert.equal(reactions.canReact(chat, {}), false, 'an older server has nowhere to keep one')
  assert.equal(reactions.canReact({ ...chat, archivedAt: 5 }, { reactions: true }), false)
  assert.equal(reactions.canReact({ ...chat, kind: 'subagent' }, { reactions: true }), false)
  assert.equal(reactions.canReact(undefined, { reactions: true }), false)
})

test('what the owner picked shows until the server’s word on that reply changes', async () => {
  const { shownReaction } = reactions
  assert.equal(shownReaction(null, '👍'), '👍')
  // Picked over nothing: it shows at once, and then the server's, once that has come.
  assert.equal(shownReaction({ emoji: '❤️', over: '' }, ''), '❤️')
  assert.equal(shownReaction({ emoji: '❤️', over: '' }, '❤️'), '❤️')
  // Another device changed it meanwhile: what the server says now wins.
  assert.equal(shownReaction({ emoji: '❤️', over: '' }, '😂'), '😂')
  // Taken off: nothing shows, though the server still has it.
  assert.equal(shownReaction({ emoji: '', over: '👍' }, '👍'), '')

  const asked = []
  globalThis.reactionsTestApi = async (...args) => asked.push(args)
  await reactions.sendReaction('t_kumi', 7, '🎉')
  assert.deepEqual(asked, [['POST', '/api/threads/t_kumi/reactions', { on: 7, emoji: '🎉' }]])
  assert.deepEqual(reactions.QUICK_REACTIONS, ['👍', '👎', '❤️', '😂', '🎉', '🙏'])
})

test('picks for one reply reach the server in the order they were made', async () => {
  const calls = []
  const answers = []
  globalThis.reactionsTestApi = (method, url, body) => {
    calls.push(body.emoji)
    return new Promise((resolve, reject) => answers.push({ resolve, reject }))
  }
  const added = reactions.sendReaction('t_order', 3, '❤️')
  const removed = reactions.sendReaction('t_order', 3, '')
  // Another reply's pick does not wait for this one's.
  const other = reactions.sendReaction('t_order', 4, '👍')
  await new Promise((r) => setTimeout(r, 10))
  assert.deepEqual(calls, ['❤️', '👍'], 'the second pick for reply 3 waits for the first')
  // The first failing does not stop the one after it.
  answers[0].reject(new Error('offline'))
  await assert.rejects(added)
  await new Promise((r) => setTimeout(r, 10))
  assert.deepEqual(calls, ['❤️', '👍', ''])
  answers[1].resolve({})
  answers[2].resolve({})
  await Promise.all([removed, other])
})
