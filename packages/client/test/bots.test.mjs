// The order both apps list the bots in (src/bots.ts): as they were made, the one last talked with
// first, or the owner's own order.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'

// Bundled as the apps bundle it, but without the store, which keeps a connection going that
// nothing here needs.
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-bots-'))
const noStore = {
  name: 'no-store',
  setup(bundling) {
    bundling.onResolve({ filter: /^\.\/store$/ }, () => ({ path: 'store', namespace: 'left-out' }))
    bundling.onLoad({ filter: /.*/, namespace: 'left-out' }, () => ({ contents: 'export const saveSettings = () => {}; export const useStore = () => {}', loader: 'js' }))
  },
}
let bots
before(async () => {
  const bundle = path.join(out, 'bots.mjs')
  await build({ entryPoints: [path.join(import.meta.dirname, '../src/bots.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning', plugins: [noStore] })
  bots = await import(bundle)
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

// As the server sends them: in the order they were made.
const made = [
  { id: 'kumi', createdAt: 100 },
  { id: 'cook', createdAt: 200 },
  { id: 'coach', createdAt: 300 },
  { id: 'scout', createdAt: 400 },
]
const chat = (botId, updatedAt, more = {}) => ({ id: `t_${botId}_${updatedAt}`, botId, parentId: null, archivedAt: null, updatedAt, ...more })
const ids = (list) => list.map((bot) => bot.id)

test('a bot is found by an id it had before, and a bot that has the id now comes first', () => {
  const list = [{ id: 'kumi' }, { id: 'scheduler', formerIds: ['assistant', 'planner'] }, { id: 'cook', formerIds: ['kumi'] }]
  assert.equal(bots.botById(list, 'scheduler'), list[1])
  assert.equal(bots.botById(list, 'planner'), list[1])
  assert.equal(bots.botById(list, 'kumi'), list[0])
  assert.equal(bots.botById(list, 'nobody'), undefined)
  assert.equal(bots.botById(list, undefined), undefined)
  // From a server from before ids could change: none had any other.
  assert.equal(bots.botById([{ id: 'kumi' }], 'assistant'), undefined)
})

test('as they were made, which is also what a server from before there was a choice gets', () => {
  assert.equal(bots.sortBots(made, [], 'created'), made)
  assert.equal(bots.sortBots(made, [chat('scout', 900)], undefined), made)
})

test('last message: the conversation something last happened in comes first', () => {
  const threads = [
    chat('kumi', 500),
    chat('coach', 900),
    // Neither a subagent at work nor an earlier conversation counts: the time beside a bot is its conversation's.
    chat('cook', 2000, { parentId: 't_cook_600' }),
    chat('cook', 600),
    chat('kumi', 3000, { archivedAt: 3000 }),
  ]
  assert.deepEqual(ids(bots.sortBots(made, threads, 'recent')), ['coach', 'cook', 'kumi', 'scout'])
  assert.deepEqual(ids(made), ['kumi', 'cook', 'coach', 'scout'], 'the list it was given is left as it was')
})

test('last message: a bot nothing was said to yet goes by when it was made', () => {
  assert.deepEqual(ids(bots.sortBots(made, [chat('kumi', 350)], 'recent')), ['scout', 'kumi', 'coach', 'cook'])
})

test('their own order: bots it does not name come after, as they were made, and bots that are gone are passed over', () => {
  assert.deepEqual(ids(bots.sortBots(made, [], 'manual', ['coach', 'gone', 'kumi'])), ['coach', 'kumi', 'cook', 'scout'])
  assert.deepEqual(ids(bots.sortBots(made, [], 'manual', [])), ids(made))
  assert.deepEqual(ids(bots.sortBots(made, [], 'manual')), ids(made))
})

test('moving a bot puts it at that place of the list as it then is', () => {
  const list = ['a', 'b', 'c', 'd']
  assert.deepEqual(bots.moved(list, 'a', 2), ['b', 'c', 'a', 'd'])
  assert.deepEqual(bots.moved(list, 'd', 0), ['d', 'a', 'b', 'c'])
  assert.deepEqual(bots.moved(list, 'b', 1), list)
  assert.deepEqual(bots.moved(list, 'b', 99), ['a', 'c', 'd', 'b'])
  assert.deepEqual(bots.moved(list, 'c', -1), ['c', 'a', 'b', 'd'])
})

test('hidden bots: the ones there are, never the main assistant, from a server from before or after there were any', () => {
  assert.deepEqual([...bots.hiddenIds(made, ['scout', 'cook'])], ['scout', 'cook'])
  // The first bot as the server sends them is the main assistant: always listed, whatever the setting says.
  assert.deepEqual([...bots.hiddenIds(made, ['kumi', 'coach'])], ['coach'])
  // A bot that is gone is passed over.
  assert.deepEqual([...bots.hiddenIds(made, ['gone', 'coach'])], ['coach'])
  // A server from before bots could be hidden says nothing: none is.
  assert.deepEqual([...bots.hiddenIds(made, undefined)], [])
  assert.deepEqual([...bots.hiddenIds([], ['coach'])], [])
})

test('moving a bot among the ones listed puts it there, and each hidden one stays after the bot it came after', () => {
  const all = ['kumi', 'cook', 'coach', 'scout', 'helper']
  // coach and helper are hidden: the list shows kumi, cook, scout. coach comes after cook, helper after scout.
  const shown = ['kumi', 'cook', 'scout']
  const listed = (order) => order.filter((id) => shown.includes(id))
  for (const [id, to, expected] of [
    ['scout', 0, ['scout', 'kumi', 'cook', 'coach']],
    ['kumi', 1, ['cook', 'coach', 'kumi', 'scout', 'helper']],
    ['scout', 1, ['kumi', 'scout', 'cook', 'coach']],
    // To the end of the list, and past it.
    ['kumi', 2, ['cook', 'coach', 'scout', 'helper', 'kumi']],
    ['kumi', 99, ['cook', 'coach', 'scout', 'helper', 'kumi']],
    // coach came after cook: with cook moved away, it stays after kumi.
    ['cook', -1, ['cook', 'kumi', 'coach', 'scout', 'helper']],
  ]) {
    const now = bots.movedAmong(all, shown, id, to)
    assert.deepEqual(listed(now), bots.moved(shown, id, to), `${id} to ${to}: the list shows it there`)
    assert.deepEqual(now.slice(0, expected.length), expected, `${id} to ${to}`)
    assert.deepEqual([...now].sort(), [...all].sort(), 'every bot once')
  }
  // What was hidden after the bot that moves stays after the one before it.
  assert.deepEqual(bots.movedAmong(['a', 'b', 'h', 'c'], ['a', 'b', 'c'], 'b', 0), ['b', 'a', 'h', 'c'])
  // A hidden bot before the first one listed stays first.
  assert.deepEqual(bots.movedAmong(['h', 'kumi', 'cook'], ['kumi', 'cook'], 'cook', 0), ['h', 'cook', 'kumi'])
  // Put back where it is, nothing changes, whatever is hidden around it.
  assert.deepEqual(bots.movedAmong(all, shown, 'cook', 1), all)
  assert.deepEqual(bots.movedAmong(['a', 'h', 'b', 'c'], ['a', 'b', 'c'], 'b', 1), ['a', 'h', 'b', 'c'])
  // With nothing hidden it is the same as moving in the whole list.
  for (const [id, to] of [['kumi', 2], ['scout', 0], ['cook', 3], ['coach', 1]]) assert.deepEqual(bots.movedAmong(all, all, id, to), bots.moved(all, id, to))
})
