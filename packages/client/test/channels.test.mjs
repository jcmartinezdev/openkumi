// A channel's messages as one conversation (src/channels.ts), as both apps draw it: which posts share
// a name, where the days and what is new are said, and what a message is named by in a line.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'

// Bundled as the apps bundle it, but without the store, which keeps a connection going that nothing here needs.
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-channels-'))
const noStore = {
  name: 'no-store',
  setup(bundling) {
    bundling.onResolve({ filter: /^\.\/store$/ }, () => ({ path: 'store', namespace: 'left-out' }))
    bundling.onLoad({ filter: /.*/, namespace: 'left-out' }, () => ({ contents: ['api', 'dropChannel', 'loadChannelPage', 'putChannel', 'putChannelMessage', 'putPeople', 'request', 'serverFile', 'stateNow', 'useStore'].map((n) => `export const ${n} = () => {}`).join('\n'), loader: 'js' }))
  },
}
let channels
before(async () => {
  const bundle = path.join(out, 'channels.mjs')
  await build({ entryPoints: [path.join(import.meta.dirname, '../src/channels.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning', plugins: [noStore], banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url)" } })
  channels = await import(bundle)
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

const NOON = new Date(2026, 11, 29, 12).getTime()
const MINUTE = 60_000
const kumi = { kind: 'bot', owner: 'juan', botId: 'kumi' }
const juan = { kind: 'person', person: 'juan' }
const said = (id, author, minutes, more = {}) => ({ id, channelId: 'c', at: NOON + minutes * MINUTE, author, text: `m${id}`, files: [], mentions: [], ...more })
/** The rows in short: "day", "new 2", and each message's id, with a + when it follows under the same name. */
const short = (rows) => rows.map((r) => (r.kind === 'message' ? `${r.first ? '' : '+'}${r.message.id}` : `${r.kind}${r.fresh ? ` ${r.fresh}` : ''}`))

test('posts of one author close together share a name; another author, a pause, a day or an answer starts afresh', () => {
  const rows = (list) => short(channels.streamOf(list))
  assert.deepEqual(rows([said(1, kumi, 0), said(2, kumi, 1), said(3, juan, 2), said(4, kumi, 3)]), ['day', '1', '+2', '3', '4'])
  assert.deepEqual(rows([said(1, kumi, 0), said(2, kumi, 30)]), ['day', '1', '2'], 'half an hour apart, the time is said again')
  assert.deepEqual(rows([said(1, kumi, 0), said(2, { ...kumi, owner: 'ana' }, 1)]), ['day', '1', '2'], 'another person’s bot of the same id is another bot')
  assert.deepEqual(rows([said(1, kumi, 0), said(2, kumi, 13 * 60)]), ['day', '1', 'day', '2'])
  const reply = { id: 1, author: juan, text: 'm1' }
  assert.deepEqual(rows([said(1, juan, 0), said(2, kumi, 1), said(3, kumi, 2, { reply }), said(4, kumi, 3, { reply })]), ['day', '1', '2', '3', '+4'])
  assert.deepEqual(rows([said(1, kumi, 0, { asked: { by: 'juan', via: 'automation' } }), said(2, kumi, 1, { asked: { by: 'juan', via: 'chat' } })]), ['day', '1', '2'])
  assert.deepEqual(rows([]), [])
})

test('what is new is marked once, with the day when it starts one, and only where it is known to start', () => {
  const list = [said(1, juan, 0), said(2, kumi, 1), said(3, kumi, 2), said(4, kumi, 13 * 60)]
  const rows = (after, count, older = false) => short(channels.streamOf(list, { newFrom: { after, count }, older }))
  assert.deepEqual(rows(2, 2), ['day', '1', '2', 'new 2', '3', 'day', '4'], 'the first new one has its name, though it follows closely')
  assert.deepEqual(rows(3, 1), ['day', '1', '2', '+3', 'day 1', '4'])
  assert.deepEqual(rows(0, 4), ['day 4', '1', '2', '+3', 'day', '4'])
  assert.deepEqual(rows(0, 9, true), ['day', '1', '2', '+3', 'day', '4'], 'it starts before what is held')
  assert.deepEqual(rows(4, 0), ['day', '1', '2', '+3', 'day', '4'])
})

test('a message is named in a line without Markdown’s marks, and a long one says how long it takes to read', () => {
  assert.equal(channels.inALine('## Plan **now**\n\n> see [the list](a.md) - `soon`'), 'Plan now see the list - soon')
  assert.equal(channels.inALine('- one snake_case'), 'one snake_case')
  assert.equal(channels.readingMinutes('word '.repeat(200)), 0)
  assert.equal(channels.readingMinutes('word '.repeat(900)), 4)
})

test('answering one of the reader’s own bots names it, since only that sets it to work', () => {
  const channel = { bots: [{ ...kumi, id: 'kumi', name: 'Kumi', removedAt: null }, { owner: 'ana', id: 'chef', name: 'Chef', removedAt: null }, { owner: 'juan', id: 'old', name: 'Old', removedAt: 5 }] }
  const from = (author) => channels.replyMention(channel, 'juan', said(1, author, 0))
  assert.deepEqual(from(kumi), { mention: kumi, label: 'Kumi' })
  assert.equal(from({ kind: 'bot', owner: 'ana', botId: 'chef' }), null)
  assert.equal(from({ kind: 'bot', owner: 'juan', botId: 'old' }), null, 'it left the channel')
  assert.equal(from(juan), null)
})
