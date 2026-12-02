// The tray of subagents at the foot of a conversation: what is in it, what it says, and the line a
// turn's subagents leave behind once they are out of it.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { elapsed, hideable, foldsByItself, inTray, lineWords, spawnedBy, stateOf, trayOf, trayWords, waitingFor } from '../src/subagents.ts'

const NOW = 1_800_000_000_000
const MIN = 60_000
let n = 0
const thread = (over = {}) => ({ id: `t_${++n}`, botId: 'b', parentId: null, title: 'T', kind: 'subagent', automationId: null, archivedAt: null, status: 'idle', provider: null, model: null, effort: null, reported: false, held: false, stopped: false, settled: false, createdAt: NOW - 10 * MIN + n, updatedAt: NOW - MIN, ...over })

test('how one went: at work, done, failed or stopped', () => {
  assert.equal(stateOf({ status: 'running' }), 'running')
  assert.equal(stateOf({ status: 'idle' }), 'done')
  assert.equal(stateOf({ status: 'idle', stopped: true }), 'stopped')
  assert.equal(stateOf({ status: 'error', stopped: false }), 'failed')
})

test('one at work is in the tray, however long ago it started', () => {
  assert.equal(inTray(thread({ status: 'running', updatedAt: NOW - 5 * 60 * MIN }), thread({ kind: 'chat' }), NOW), true)
})

test('one that is done stays until what it came to is taken in', () => {
  const idle = thread({ kind: 'chat' })
  const busy = thread({ kind: 'chat', status: 'running' })
  assert.equal(inTray(thread(), idle, NOW), true, 'the conversation has not finished a turn since')
  assert.equal(inTray(thread({ settled: true }), busy, NOW), false, 'taken in')
  // The bot may still be reading it, however long that takes.
  assert.equal(inTray(thread({ updatedAt: NOW - 2 * 60 * MIN }), busy, NOW), true)
  // Nobody answers it (a run that found nothing, or a stopped one): it goes after an hour.
  assert.equal(inTray(thread({ updatedAt: NOW - 2 * 60 * MIN }), idle, NOW), false)
})

test('from an older server, which does not say what was taken in, one stays an hour, as it always did', () => {
  const busy = thread({ kind: 'chat', status: 'running' })
  assert.equal(inTray(thread({ settled: undefined, updatedAt: NOW - 59 * MIN }), busy, NOW), true)
  assert.equal(inTray(thread({ settled: undefined, updatedAt: NOW - 61 * MIN }), busy, NOW), false, 'not every old one while the bot works')
})

test('the tray holds what is beneath the conversation at any depth, oldest first, and nothing of other conversations', () => {
  const root = thread({ kind: 'chat', status: 'running' })
  const other = thread({ kind: 'chat' })
  const late = thread({ parentId: root.id, status: 'running', createdAt: NOW - MIN })
  const early = thread({ parentId: root.id, createdAt: NOW - 9 * MIN })
  const taken = thread({ parentId: root.id, settled: true })
  const nested = thread({ parentId: late.id, status: 'running', createdAt: NOW - 30_000 })
  const elsewhere = thread({ parentId: other.id, status: 'running' })
  const list = trayOf([root, other, late, early, taken, nested, elsewhere], root, NOW)
  assert.deepEqual(list.map((t) => t.id), [early.id, late.id, nested.id])
})

test('a nested one that is done leaves once the subagent above it is done with it', () => {
  const root = thread({ kind: 'chat', status: 'running' })
  const above = thread({ parentId: root.id, status: 'idle', settled: false })
  const nested = thread({ parentId: above.id, settled: true })
  assert.deepEqual(trayOf([root, above, nested], root, NOW).map((t) => t.id), [above.id])
})

test('what the head of the tray says', () => {
  const at = thread({ status: 'running' })
  const done = thread()
  const failed = thread({ status: 'error' })
  const stopped = thread({ stopped: true })
  assert.deepEqual(trayWords([at, thread({ status: 'running' })]), { title: '2 subagents', detail: [{ text: 'at work', tone: 'run' }] })
  assert.deepEqual(trayWords([done, at]), { title: '2 subagents', detail: [{ text: '1 at work', tone: 'run' }, { text: '1 done', tone: 'plain' }] })
  assert.deepEqual(trayWords([done, thread()]), { title: '2 subagents done', detail: [] })
  assert.deepEqual(trayWords([done]), { title: '1 subagent done', detail: [] })
  assert.deepEqual(trayWords([done, failed, stopped]), { title: '3 subagents', detail: [{ text: '1 done', tone: 'plain' }, { text: '1 failed', tone: 'bad' }, { text: '1 stopped', tone: 'plain' }] })
  assert.equal(trayWords([thread({ kind: 'automation' })]).title, '1 automation run done')
  assert.equal(trayWords([done, thread({ kind: 'automation' })]).title, '2 subagents and runs done')
})

test('the tray folds by itself once there is nothing to watch, and only what is over can be hidden', () => {
  assert.equal(foldsByItself([thread(), thread({ stopped: true })]), true)
  assert.equal(foldsByItself([thread(), thread({ status: 'error' })]), false, 'a failure stays in sight')
  assert.equal(foldsByItself([thread(), thread({ status: 'running' })]), false)
  assert.equal(hideable([thread(), thread({ status: 'error' })]), true)
  assert.equal(hideable([thread(), thread({ status: 'running' })]), false)
  assert.equal(hideable([]), false)
  assert.equal(hideable([thread({ settled: undefined })]), false, 'an older server has no way to hide them')
})

test('what the line in the conversation says', () => {
  const words = (states) => lineWords(states).map((p) => p.text).join(' · ')
  assert.equal(words(['done']), 'done')
  assert.equal(words(['done', 'done']), 'both done')
  assert.equal(words(['done', 'done', 'done']), 'all done')
  assert.equal(words(['failed']), 'failed')
  assert.equal(words(['done', 'failed', 'done']), '2 done · 1 failed')
  assert.equal(words(['done', undefined]), '', 'how an old one went is not known')
  assert.deepEqual(lineWords(['done', 'failed']).map((p) => p.tone), ['plain', 'bad'])
})

test('the subagent a spawn_subagent call started', () => {
  const call = (args) => ({ type: 'function_call', call_id: 'c', name: 'spawn_subagent', arguments: JSON.stringify(args) })
  assert.deepEqual(spawnedBy(call({ name: 'Board 2' }), JSON.stringify({ id: 't_x', name: 'Board 2', status: 'running' })), { id: 't_x', title: 'Board 2' })
  assert.deepEqual(spawnedBy(call({ name: 'From the call' }), JSON.stringify({ id: 't_y' })), { id: 't_y', title: 'From the call' })
  assert.equal(spawnedBy(call({ name: 'x' }), 'Error: Subagents at this depth cannot spawn further subagents.'), null)
  assert.equal(spawnedBy(call({ name: 'x' }), undefined), null, 'not back yet')
  assert.equal(spawnedBy({ ...call({}), name: 'read_file' }, '{"id":"t_z"}'), null)
})

test('while the bot waits for its subagents, it says for how many', () => {
  const me = thread({ kind: 'chat', status: 'running' })
  const a = thread({ parentId: me.id, status: 'running' })
  const b = thread({ parentId: me.id, status: 'running' })
  const c = thread({ parentId: me.id })
  const run = thread({ parentId: me.id, kind: 'automation', status: 'running' })
  const all = [me, a, b, c, run]
  const item = (id, data) => ({ id, threadId: me.id, createdAt: NOW, data })
  const waits = (args) => [item(1, { type: 'function_call', call_id: 'w', name: 'wait_subagents', arguments: JSON.stringify(args) })]
  assert.equal(waitingFor(waits({}), all, me), 'Waiting for 2 subagents', 'its own that are at work, not runs')
  assert.equal(waitingFor(waits({ ids: [a.id, c.id] }), all, me), 'Waiting for 1 subagent', 'only the ones it named that are at work')
  assert.equal(waitingFor([...waits({}), item(2, { type: 'function_call_output', call_id: 'w', output: '…' })], all, me), null, 'the wait is over')
  assert.equal(waitingFor(waits({}), all, { ...me, status: 'idle' }), null)
  assert.equal(waitingFor(waits({ ids: [c.id] }), all, me), null, 'none of them is still at work')
  assert.equal(waitingFor([], all, me), null)
  // Two waits at once, as the bot's calls run side by side: what both wait for.
  const two = [item(1, { type: 'function_call', call_id: 'w1', name: 'wait_subagents', arguments: JSON.stringify({ ids: [a.id] }) }), item(2, { type: 'function_call', call_id: 'w2', name: 'wait_subagents', arguments: JSON.stringify({ ids: [b.id, c.id] }) })]
  assert.equal(waitingFor(two, all, me), 'Waiting for 2 subagents')
  assert.equal(waitingFor([...two, item(3, { type: 'function_call_output', call_id: 'w2', output: '…' })], all, me), 'Waiting for 1 subagent', 'the first wait is still open')
})

test('how long one has been at work', () => {
  assert.equal(elapsed({ updatedAt: NOW - 48_000 }, NOW), '0:48')
  assert.equal(elapsed({ updatedAt: NOW - (12 * 60 + 5) * 1000 }, NOW), '12:05')
  assert.equal(elapsed({ updatedAt: NOW - (3600 + 2 * 60 + 5) * 1000 }, NOW), '1:02:05')
  assert.equal(elapsed({ updatedAt: NOW + 5000 }, NOW), '0:00', 'a clock a little ahead of this one')
})
