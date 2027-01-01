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
    bundling.onLoad({ filter: /.*/, namespace: 'left-out' }, () => ({ contents: ['api', 'dropChannel', 'loadChannelPage', 'putChannel', 'putChannelMessage', 'putPeople', 'request', 'saveSettings', 'serverFile', 'stateNow', 'useStore'].map((n) => `export const ${n} = () => {}`).join('\n'), loader: 'js' }))
  },
}
// React's hooks for one component, called by `drawn` below: enough for a hook that only keeps where something starts.
const slots = []
let slot = 0
let effects = []
globalThis.channelsTestHooks = {
  useState: (first) => {
    const at = slot++
    slots[at] ??= { value: typeof first === 'function' ? first() : first }
    return [slots[at].value, (value) => (slots[at].value = value)]
  },
  useRef: (current) => (slots[slot++] ??= { current }),
  useMemo: (work) => work(),
  useEffect: (run, on) => {
    const at = slot++
    if (!slots[at] || on.some((v, i) => v !== slots[at].on[i])) effects.push(run)
    slots[at] = { on }
  },
}
function drawn(hook) {
  const draw = () => ((slot = 0), hook())
  draw()
  for (const run of effects.splice(0)) run()
  return draw()
}
const ownReact = {
  name: 'own-react',
  setup(bundling) {
    bundling.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'own-react' }))
    bundling.onLoad({ filter: /.*/, namespace: 'own-react' }, () => ({ contents: 'export const { useState, useRef, useEffect, useMemo } = globalThis.channelsTestHooks', loader: 'js' }))
  },
}
let channels
before(async () => {
  const bundle = path.join(out, 'channels.mjs')
  await build({ entryPoints: [path.join(import.meta.dirname, '../src/channels.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning', plugins: [noStore, ownReact], banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url)" } })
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

test('a hidden channel leaves the list for Hidden, uncounted unless it names its reader; an invitation and an archived one stay in their places', () => {
  const channel = (id, more = {}) => ({ id, me: 'joined', archivedAt: null, unread: 0, mentioned: false, ...more })
  const all = [channel('talk', { unread: 2 }), channel('brief', { unread: 3 }), channel('trip', { me: 'invited' }), channel('done', { archivedAt: 5 })]
  const lists = (hidden) => Object.fromEntries(Object.entries(channels.channelLists(all, hidden)).map(([list, of]) => [list, of.map((c) => c.id)]))
  assert.deepEqual(lists(['brief', 'trip', 'done', 'gone']), { listed: ['talk', 'trip'], hidden: ['brief'], archived: ['done'] })
  assert.deepEqual(lists(undefined), { listed: ['talk', 'brief', 'trip'], hidden: [], archived: ['done'] }, 'an older server hides none')
  assert.deepEqual(channels.rowMark(all[1]), { kind: 'count', count: 3 })
  assert.deepEqual(channels.rowMark(all[1], true), { kind: null, count: 0 })
  assert.deepEqual(channels.rowMark({ ...all[1], mentioned: true }, true), { kind: 'mention', count: 3 })
})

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
  const channel = { people: [], bots: [{ ...kumi, id: 'kumi', name: 'Kumi', removedAt: null }, { owner: 'ana', id: 'chef', name: 'Chef', removedAt: null }, { owner: 'juan', id: 'old', name: 'Old', removedAt: 5 }] }
  const from = (author) => channels.replyMention(channel, 'juan', [], said(1, author, 0))
  assert.deepEqual(from(kumi).mention, kumi)
  assert.equal(from({ kind: 'bot', owner: 'ana', botId: 'chef' }), null)
  assert.equal(from({ kind: 'bot', owner: 'juan', botId: 'old' }), null, 'it left the channel')
  assert.equal(from(juan), null)
})

test('what came while the reader was away, or cut off, is new to them, and what comes in front of them is not', () => {
  const at = (unread, looking, readTo = 4) => drawn(() => channels.useNewFrom({ me: 'joined', unread, readTo }, looking))[0]
  assert.equal(at(0, true), null)
  assert.equal(at(1, true), null, 'posted while they look')
  assert.equal(at(0, true, 5), null)
  // An iPhone back from a pocket: the connection and what came meanwhile are known in one step.
  assert.equal(at(0, false, 5), null)
  assert.deepEqual(at(2, true, 5), { after: 5, count: 2 })
  assert.deepEqual(at(0, true, 7), { after: 5, count: 2 }, 'read by now, and still marked')
  assert.deepEqual(at(1, false, 7), { after: 7, count: 1 })
})

test('what a bot was asked in a channel is read without who wrote it and when, for every message that asked', () => {
  const given = (...request) => `<channel_request channel="#kitchen">\n<recent_messages>\n[Fri, 1 Jan, 14:01] the user ("Juan") (message 3): hello\n</recent_messages>\n<request>\n${request.join('\n')}\n</request>\n</channel_request>`
  const asked = (...request) => channels.channelRequest(given(...request)).request
  assert.deepEqual(channels.channelRequest(given('[Fri, 1 Jan, 14:05] the user ("Juan") (message 4): @Chef plan dinner\nfor six')), { channel: 'kitchen', request: '@Chef plan dinner\nfor six', before: '[Fri, 1 Jan, 14:01] the user ("Juan") (message 3): hello' })
  assert.equal(asked('[Fri, 1 Jan, 14:05] the user ("Juan (home)") (message 4, answering message 2): @Chef this one'), '@Chef this one')
  assert.equal(
    asked('[Fri, 1 Jan, 19:32] the user ("Juan") (message 4, answering message 2, written on their phone at Fri, 1 Jan, 14:05, which could only send it now): @Chef plan dinner', '[Fri, 1 Jan, 19:32] the user ("Juan") (message 6): @Chef and a cake: chocolate'),
    '@Chef plan dinner\n@Chef and a cake: chocolate',
  )
  assert.equal(channels.channelRequest('Dinner for six'), null)
})
