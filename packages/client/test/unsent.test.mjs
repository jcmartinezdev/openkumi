// What is written on a device and not sent (src/unsent.ts, drafts.ts and attachments.ts): it is there
// again after the app was closed, belongs to the environment it was written in, follows a bot whose
// id changes, and its files go up again when the server no longer has them. Each start of the app is
// the code loaded afresh, with the same shelf and the same folder of files.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, beforeEach, mock, test } from 'node:test'
import { build } from 'esbuild'

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-unsent-'))
const SRC = path.join(import.meta.dirname, '../src')
/** What the test gives the store that stands in, and what was asked of it. */
const store = (globalThis.unsentTestStore = {})
const STANDINS = {
  './store': `
    const store = globalThis.unsentTestStore
    export class ApiError extends Error { constructor(status, message) { super(message); this.status = status } }
    store.ApiError = ApiError
    export const passing = (e) => !(e instanceof ApiError) || e.status >= 500 || e.status === 401
    export const request = (...args) => store.request(...args)
    export const api = (...args) => (store.asked.push(args.slice(0, 2).join(' ')), Promise.resolve({}))
    export const currentLink = () => store.link
    export const stateNow = () => store.state
    export const onState = (fn) => void store.onState.push(fn)
    export const onEnvironmentChange = (fn) => void store.leaving.push(fn)
    export const useStore = (select) => select(store.state)
    export const saveSettings = () => Promise.resolve()`,
  // Hooks for a view drawn once: what they give then. An effect is run at once.
  react: `
    export const useSyncExternalStore = (_, get) => get()
    export const useMemo = (make) => make()
    export const useEffect = (run) => void run()
    export const Fragment = null
    export const createElement = () => null
    export const useState = (first) => [typeof first === 'function' ? first() : first, () => {}]`,
}
const standIns = {
  name: 'stand-ins',
  setup(bundling) {
    bundling.onResolve({ filter: /.*/ }, ({ path: wanted }) => (wanted in STANDINS ? { path: wanted, namespace: 'stand-in' } : undefined))
    bundling.onLoad({ filter: /.*/, namespace: 'stand-in' }, ({ path: wanted }) => ({ contents: STANDINS[wanted], loader: 'js' }))
  },
}
const bundle = path.join(out, 'unsent.mjs')
before(() =>
  build({
    stdin: { contents: [...['unsent', 'drafts', 'attachments', 'tags'].map((file) => `export * from './${file}'`), `export { useAsking } from './questions'`].join('\n'), resolveDir: SRC, loader: 'ts' },
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: bundle,
    logLevel: 'warning',
    plugins: [standIns],
  }),
)
after(() => fs.rmSync(out, { recursive: true, force: true }))

/** What the device holds: entries by environment and key, and the files it keeps, by name. */
let entries, files
const shelf = {
  all: (environment) => [...entries].filter(([at]) => at.startsWith(`${environment} `)).map(([at, value]) => [at.slice(environment.length + 1), value]),
  set: (environment, key, value) => void (value === null ? entries.delete(`${environment} ${key}`) : entries.set(`${environment} ${key}`, value)),
  clear: (environment) => shelf.all(environment).forEach(([key]) => entries.delete(`${environment} ${key}`)),
  environments: () => [...new Set([...entries.keys()].map((at) => at.split(' ')[0]))],
}
const copies = { keep: (uri, name) => void files.set(name, uri), uri: (name) => (files.has(name) ? `data:image/jpeg,${name}` : null), remove: (name) => void files.delete(name) }

const bot = (id, more = {}) => ({ id, name: id, ...more })
/** The state as it is once the server told of these, for whoever listens. */
function tell(change) {
  store.state = { ...store.state, ...change }
  store.onState.forEach((fn) => fn(store.state))
}
/** The app, started: nothing of what ran before is left but what the device keeps. `keeps`: whether it keeps files too, as the phone does. `before` is run before the first bots are known. */
let starts = 0
async function start({ keeps = true, bots = store.state.bots, before } = {}) {
  const run = ++starts
  // An app that was closed writes no more. Here its timers still run, and would write into the next test.
  const whileOpen = (place) => Object.fromEntries(Object.entries(place).map(([name, fn]) => [name, (...args) => (run === starts ? fn(...args) : undefined)]))
  store.onState = []
  store.leaving = []
  store.state = { loaded: false, connected: false, bots: [], database: store.state.database }
  const app = await import(`${bundle}?${run}`)
  app.keepUnsent(whileOpen(shelf))
  if (keeps) app.keepFiles(whileOpen(copies))
  before?.(app)
  tell({ loaded: true, connected: true, bots })
  return app
}
/** Shows another environment, as the store does. */
function follow(link, database = '') {
  store.leaving.forEach((fn) => fn())
  store.link = link
  store.state = { loaded: false, connected: false, bots: [], database: '' }
  tell({ loaded: true, connected: true, bots: [bot('chef')], database })
}
const settled = () => new Promise((done) => setTimeout(done, 20))

let uploads
beforeEach(() => {
  starts++
  entries = new Map()
  files = new Map()
  uploads = []
  store.link = { id: 'paired', local: false }
  store.state = { loaded: false, connected: false, bots: [bot('kumi'), bot('chef')], database: 'd1' }
  store.asked = []
  store.request = async (_method, at, body) => {
    uploads.push(decodeURIComponent(at))
    const named = new URL(at, 'http://x').searchParams
    return new Response(JSON.stringify(at.startsWith('/api/channels/') ? { path: named.get('path'), size: 3, version: 'v1' } : { id: `staged${uploads.length}`, type: 'image/jpeg' }))
  }
})

const photo = (name) => ({ name, type: 'image/jpeg', preview: `file:///caches/${name}`, read: async () => ({ body: new Blob(['abc']), name, uri: `file:///caches/small-${name}` }) })

test('what was typed is there after the app was closed, in the chat it was typed in', async () => {
  let app = await start()
  app.write(app.botPlace('chef'), { text: 'Can you plan' })
  app.write(app.botPlace('chef'), { text: 'Can you plan the week?' })
  app.write('t_sub', { text: 'Only vegetarian' })
  app.saveUnsentNow()
  app = await start()
  assert.equal(app.writingAt('bot:chef').text, 'Can you plan the week?')
  assert.equal(app.writingAt('t_sub').text, 'Only vegetarian')
  assert.equal(app.writingAt('bot:kumi').text, '')
  // Sent, or taken out: nothing of it stays behind.
  app.write('bot:chef', { text: '' })
  app.write('t_sub', { text: '' })
  app.saveUnsentNow()
  assert.equal(entries.size, 0)
})

test('it is written soon after it was typed, without being asked, and not with every letter', async () => {
  const app = await start()
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    for (const text of ['D', 'Do', 'Do we']) app.write('bot:chef', { text })
    assert.equal(entries.size, 0)
    mock.timers.tick(300)
    assert.deepEqual(JSON.parse(entries.get('paired draft/bot:chef')), { text: 'Do we' })
  } finally {
    mock.timers.reset()
  }
})

test('without a place to keep it, or one that fails, a draft lasts as long as the app runs', async () => {
  const app = await start()
  const broken = () => {
    throw new Error('disk full')
  }
  app.keepUnsent({ all: broken, set: broken, clear: broken, environments: () => [] })
  app.write('bot:chef', { text: 'Still here' })
  app.saveUnsentNow()
  app.forgetUnsent('elsewhere')
  assert.equal(app.writingAt('bot:chef').text, 'Still here')
})

test('each environment has its own, one on this computer by its database, and one removed takes its own along', async () => {
  const app = await start({ keeps: false })
  app.write('bot:chef', { text: 'For the mini' })
  // On this computer a person's server can move to another port, and the person be called something else.
  follow({ id: 'local', local: true, person: 'ana' }, 'd-ana')
  assert.equal(app.writingAt('bot:chef').text, '', 'another environment’s bot of the same name')
  app.write('bot:chef', { text: 'For here' })
  follow({ id: 'local', local: true, person: 'ana maria' }, 'd-ana')
  assert.equal(app.writingAt('bot:chef').text, 'For here')
  follow({ id: 'paired', local: false })
  assert.equal(app.writingAt('bot:chef').text, 'For the mini')
  app.write('bot:chef', { text: 'For the mini, more' })
  app.keepOnlyUnsent([])
  assert.equal(app.writingAt('bot:chef').text, '', 'with the environment removed')
  app.saveUnsentNow()
  assert.deepEqual([...entries.keys()], ['db:d-ana draft/bot:chef'], 'those on this computer stay')
})

test('a draft follows a bot whose id changes, and goes with a bot that is deleted', async () => {
  let app = await start()
  app.write('bot:chef', { text: 'Dinner?' })
  app.write('bot:kumi', { text: 'And you?' })
  tell({ bots: [bot('kumi'), bot('cook', { formerIds: ['chef'] })] })
  assert.equal(app.writingAt('bot:cook').text, 'Dinner?')
  assert.equal(app.writingAt('bot:chef').text, '')
  // Changed on another device while this one was off.
  app.saveUnsentNow()
  app = await start({ bots: [bot('kumi'), bot('baker', { formerIds: ['chef', 'cook'] })] })
  assert.equal(app.writingAt('bot:baker').text, 'Dinner?')
  app.saveUnsentNow()
  assert.deepEqual([...entries.keys()].sort(), ['paired draft/bot:baker', 'paired draft/bot:kumi'])
  // Nothing is shown for a moment (reconnecting to a server that started over): no bot is gone by that.
  tell({ loaded: false, bots: [] })
  tell({ loaded: true, bots: [bot('kumi'), bot('baker')] })
  assert.equal(app.writingAt('bot:baker').text, 'Dinner?')
  tell({ bots: [bot('kumi')] })
  app.saveUnsentNow()
  assert.deepEqual([...entries.keys()], ['paired draft/bot:kumi'])
})

test('a message that could not be sent goes back in front of what was written there since', async () => {
  const app = await start({ keeps: false })
  const sends = (place, text) => {
    const there = app.whereWritten(place)
    app.write(place, { text: '' })
    return () => there((now) => app.putBack({ text, tags: [] }, now))
  }
  let failed = sends('bot:chef', 'A')
  app.write('bot:chef', { text: 'B' })
  failed()
  assert.equal(app.writingAt('bot:chef').text, 'A\n\nB')
  failed = sends('bot:kumi', 'Alone')
  failed()
  app.saveUnsentNow()
  assert.deepEqual([...entries].sort(), [['paired draft/bot:chef', '{"text":"A\\n\\nB"}'], ['paired draft/bot:kumi', '{"text":"Alone"}']])
  // The bot goes by another id by then, and another has taken the one it had.
  failed = sends('bot:chef', 'For Chef')
  app.write('bot:chef', { text: 'And this' })
  tell({ bots: [bot('kumi'), bot('cook', { formerIds: ['chef'] })] })
  tell({ bots: [bot('kumi'), bot('cook', { formerIds: ['chef'] }), bot('chef')] })
  failed()
  assert.deepEqual([app.writingAt('bot:cook').text, app.writingAt('bot:chef').text], ['For Chef\n\nAnd this', ''])
  // Deleted by then, there is nowhere to go: another bot made with its id does not get it.
  failed = sends('bot:cook', 'Too late')
  tell({ bots: [bot('kumi')] })
  tell({ bots: [bot('kumi'), bot('cook')] })
  failed()
  assert.equal(app.writingAt('bot:cook').text, '')
})

test('it goes back to the environment it was written in, when another is being shown by the time it fails', async () => {
  const named = (label, botId) => ({ mention: { kind: 'bot', owner: 'juan', botId }, label, wakes: true, off: false })
  const sam = { id: 7, channelId: 'trip', author: { kind: 'person', person: 'sam' }, text: 'Who books?', files: [], mentions: [], at: 1 }
  const app = await start({ keeps: false })
  follow({ id: 'other', local: false })
  app.write('bot:chef', { text: 'B’s own' })
  app.write('channel:trip', { text: 'B in the channel' })
  follow({ id: 'paired', local: false })
  const [chat, channel] = [app.whereWritten('bot:chef'), app.whereWritten('channel:trip')]
  // Written on in the channel before the switch.
  app.write('channel:trip', { text: 'And bring maps' })
  follow({ id: 'other', local: false })
  chat((now) => app.putBack({ text: 'Private for A', tags: [] }, now))
  channel((now) => ({ ...app.putBack({ text: '@Chef books', tags: [{ from: 0, to: 5, named: named('Chef', 'chef') }] }, now), reply: now.reply ?? sam, led: '@Chef ' }))
  const ofB = () => [app.writingAt('bot:chef').text, app.writingAt('channel:trip').text, app.writingAt('channel:trip').reply, app.writingAt('channel:trip').tags]
  assert.deepEqual(ofB(), ['B’s own', 'B in the channel', null, []])
  app.saveUnsentNow()
  assert.deepEqual([entries.get('other draft/bot:chef'), entries.get('other draft/channel:trip')], ['{"text":"B’s own"}', '{"text":"B in the channel"}'])
  follow({ id: 'paired', local: false })
  assert.equal(app.writingAt('bot:chef').text, 'Private for A')
  const back = app.writingAt('channel:trip')
  assert.deepEqual([back.text, back.reply, back.led, back.tags.map((t) => back.text.slice(t.from, t.to))], ['@Chef books\n\nAnd bring maps', sam, '@Chef ', ['@Chef']])
  follow({ id: 'other', local: false })
  assert.deepEqual(ofB(), ['B’s own', 'B in the channel', null, []])

  // Nor while it is not known yet which environment is next (one on this computer, before it answered), which would take it for its own.
  follow({ id: 'paired', local: false })
  app.write('bot:chef', { text: '' })
  const there = app.whereWritten('bot:chef')
  tell({ bots: [bot('cook', { formerIds: ['chef'] })] })
  store.leaving.forEach((fn) => fn())
  store.link = { id: 'local', local: true, person: 'ana' }
  store.state = { loaded: false, connected: false, bots: [], database: '' }
  there((now) => app.putBack({ text: 'Private for A', tags: [] }, now))
  tell({ loaded: true, connected: true, bots: [bot('chef')], database: 'd-ana' })
  assert.equal(app.writingAt('bot:chef').text, '')
  store.leaving.forEach((fn) => fn())
  store.link = { id: 'paired', local: false }
  store.state = { loaded: false, connected: false, bots: [], database: '' }
  tell({ loaded: true, connected: true, bots: [bot('cook', { formerIds: ['chef'] })] })
  assert.equal(app.writingAt('bot:cook').text, 'Private for A', 'under the id the bot had got before the switch')
})

test('a draft finds its bot also when it was read before the bots were known; one whose bot is gone goes once the environment says so', async () => {
  const read = (app) => app.useUnsentPlaces()
  entries.set('paired draft/bot:chef', '{"text":"Dinner?"}').set('paired draft/bot:old', '{"text":"Anyone?"}').set('paired draft/t_sub', '{"text":"Only vegetarian"}')
  const cook = bot('cook', { formerIds: ['chef'] })
  let app = await start({ bots: [cook], before: read })
  assert.deepEqual([app.writingAt('bot:cook').text, app.writingAt('t_sub').text], ['Dinner?', 'Only vegetarian'])
  app.saveUnsentNow()
  assert.deepEqual([...entries.keys()].sort(), ['paired draft/bot:cook', 'paired draft/t_sub'])

  // The copy of what the environment sent last may not have a bot yet that was made since.
  entries.set('paired draft/bot:new', '{"text":"Welcome"}')
  app = await start({ before: (app) => (read(app), tell({ loaded: true, bots: [cook] })), bots: [cook, bot('new')] })
  assert.equal(app.writingAt('bot:new').text, 'Welcome')

  // Something is kept under both ids, as an earlier version could leave it: neither is lost, nor written over the other.
  entries = new Map([['paired draft/bot:chef', '{"text":"Older"}'], ['paired draft/bot:cook', '{"text":"Newer"}']])
  for (const before of [read, undefined]) {
    app = await start({ bots: [cook], before })
    assert.equal(app.writingAt('bot:cook').text, 'Newer')
    app.saveUnsentNow()
    assert.deepEqual([...entries.values()].sort(), ['{"text":"Newer"}', '{"text":"Older"}'])
  }
})

test('a channel’s draft keeps who it names and the message it answers; who left since is plain words', async () => {
  const named = (label, botId) => ({ mention: { kind: 'bot', owner: 'juan', botId }, label, wakes: true, off: false, bot: { id: botId, look: {} } })
  const [chef, travel, scout] = [named('Chef', 'chef'), named('Travel', 'travel'), named('Scout', 'scout')]
  let app = await start()
  const place = app.channelPlace('trip')
  const reply = { id: 7, channelId: 'trip', author: { kind: 'person', person: 'sam' }, text: 'Who books?', files: [], mentions: [], at: 1 }
  const text = '@Chef and @Travel, and @Scout: Friday?'
  app.write(place, { text, tags: [{ from: 0, to: 5, named: chef }, { from: 10, to: 17, named: travel }, { from: 23, to: 29, named: scout }], reply })
  app.saveUnsentNow()
  assert.ok(!entries.get('paired draft/channel:trip').includes('look'), 'who it names, not what they look like')
  app = await start()
  const kept = app.writingAt(place)
  assert.deepEqual(kept.reply, reply)
  // Travel left the channel, and Chef goes by a longer name.
  const now = app.brought(kept, [named('Head Chef', 'chef'), scout], (id) => id)
  assert.equal(now.text, '@Head Chef and @Travel, and @Scout: Friday?')
  assert.deepEqual(now.tags.map((t) => [now.text.slice(t.from, t.to), t.named.label]), [['@Head Chef', 'Head Chef'], ['@Scout', 'Scout']])
  assert.deepEqual(app.brought(kept, [chef, travel, scout], (id) => id).text, text)
  // Chef has another id by now, and there is a second Chef: the one that was named is meant.
  const second = named('Chef', 'chef-2')
  const moved = app.brought(kept, [second, named('Chef', 'cook'), travel, scout], (id) => (id === 'chef' ? 'cook' : id))
  assert.deepEqual(moved.tags.map((t) => t.named.mention.botId), ['cook', 'travel', 'scout'])
})

test('the lists mark what somebody wrote, not the name that answering put there, and say how it begins', async () => {
  const app = await start()
  app.write('bot:kumi', { text: '  \n' })
  app.write('channel:trip', { text: '@Chef ', led: '@Chef ', reply: { id: 7, text: 'Hi' } })
  assert.deepEqual([...app.useUnsentPlaces()], [])
  app.write('channel:trip', { text: '@Chef go on' })
  app.write('bot:chef', { text: 'Could you look at what is left in the fridge and say what I can still cook this week?' })
  const marked = app.useUnsentPlaces()
  assert.deepEqual([...marked].sort(), ['bot:chef', 'channel:trip'])
  app.write('bot:chef', { text: 'Could you look at\nwhat is left in the fridge and say what I can still cook this week, please?' })
  assert.equal(app.useUnsentPlaces(), marked, 'the same while the same chats have something')
  assert.equal(app.draftWords('bot:chef'), '“Could you look at what is left in the fridge and say what I can still…”')
  app.addFiles('bot:kumi', 'kumi', [photo('a.jpg'), photo('b.jpg'), { ...photo('plan.pdf'), type: 'application/pdf' }])
  app.write('bot:kumi', { text: '' })
  assert.equal(app.draftWords('bot:kumi'), '2 photos · 1 file')
  await settled()
})

test('photos are kept on the phone until they are sent, and not sent up again while the server has them', async () => {
  let app = await start()
  app.addFiles('bot:chef', 'chef', [photo('dish.jpg')])
  await settled()
  const [one] = app.writingAt('bot:chef').files
  assert.equal(one.staged, 'staged1')
  assert.equal(files.get(one.copy), 'file:///caches/small-dish.jpg', 'the one that was made smaller')
  app.saveUnsentNow()
  app = await start()
  const [again] = app.usePending('bot:chef')
  assert.deepEqual([again.staged, again.preview], ['staged1', `data:image/jpeg,${one.copy}`])
  await settled()
  assert.equal(uploads.length, 1)
  app.sent('bot:chef', [again.id])
  app.saveUnsentNow()
  assert.deepEqual([files.size, entries.size], [0, 0])
})

test('a photo the server no longer has goes up again by itself; one the phone lost is picked again', async () => {
  let app = await start()
  app.addFiles('bot:chef', 'chef', [photo('dish.jpg'), photo('soup.jpg')])
  await settled()
  app.saveUnsentNow()
  // Two days later. The server throws away what was not sent after one.
  const now = Date.now()
  mock.timers.enable({ apis: ['Date'], now: now + 48 * 60 * 60_000 })
  try {
    files.delete(app.writingAt('bot:chef').files[1].copy)
    app = await start()
    const [dish, soup] = app.writingAt('bot:chef').files
    assert.equal(dish.staged, undefined)
    assert.equal(soup.lost, true)
    assert.equal(app.ready([dish]), false, 'the message waits for it')
    assert.equal(app.ready([soup]), true, 'and not for this one')
    app.usePending('bot:chef')
    await settled()
    assert.equal(app.writingAt('bot:chef').files[0].staged, 'staged3')
    assert.equal(uploads.length, 3)
    assert.equal(app.writingAt('bot:chef').files[1].lost, true)
  } finally {
    mock.timers.reset()
  }
})

test('a photo the server refuses says so and can be tried again; out of reach, it only waits', async () => {
  const app = await start()
  const works = store.request
  store.request = async () => Promise.reject(new store.ApiError(413, 'Too large'))
  app.addFiles('bot:chef', 'chef', [photo('dish.jpg')])
  await settled()
  assert.equal(app.writingAt('bot:chef').files[0].error, 'Too large')
  app.usePending('bot:chef')
  await settled()
  assert.equal(app.writingAt('bot:chef').files[0].error, 'Too large', 'not tried again by itself')
  store.request = works
  app.tryAgain('bot:chef')
  await settled()
  assert.equal(app.writingAt('bot:chef').files[0].staged, 'staged1')

  // Offline: nothing is wrong with the photo, and it goes once the connection is back.
  tell({ connected: false })
  store.request = async () => Promise.reject(new Error('The network connection was lost.'))
  app.addFiles('bot:kumi', 'kumi', [photo('a.jpg')])
  await settled()
  const [waits] = app.writingAt('bot:kumi').files
  assert.deepEqual([waits.error, waits.staged, files.has(waits.copy)], [undefined, undefined, true])
  store.request = works
  tell({ connected: true })
  app.usePending('bot:kumi')
  await settled()
  assert.equal(app.writingAt('bot:kumi').files[0].staged, 'staged2')
})

test('a file is never sent to another environment than the one it was picked in', async () => {
  const app = await start({ keeps: false })
  const works = store.request
  // The window moves on while the picture is being made smaller.
  let made
  app.addFiles('bot:chef', 'chef', [{ ...photo('dish.jpg'), read: () => new Promise((resolve) => (made = () => resolve({ body: new Blob(['abc']), name: 'dish.jpg' }))) }])
  follow({ id: 'other', local: false })
  made()
  await settled()
  assert.deepEqual(uploads, [])
  // While it is on its way, and the connection it went over is lost: it is not tried again on the next one.
  let lost
  store.request = (...asked) => (void works(...asked), new Promise((_, reject) => (lost = () => reject(new Error('The network connection was lost.')))))
  app.addFiles('bot:chef', 'chef', [photo('soup.jpg')])
  await settled()
  store.request = works
  follow({ id: 'paired', local: false })
  lost()
  await settled()
  assert.deepEqual(uploads, ['/api/bots/chef/attachments?name=soup.jpg'])
  // And as it arrives: the one shown by then is not asked to throw it away.
  let arrives
  store.request = async (...asked) => (await new Promise((resolve) => (arrives = resolve)), works(...asked))
  app.addFiles('bot:chef', 'chef', [photo('cake.jpg')])
  await settled()
  follow({ id: 'other', local: false })
  arrives()
  await settled()
  assert.deepEqual(store.asked, [])
  assert.deepEqual(app.writingAt('bot:chef').files, [])
})

test('the files of a message that was sent leave its draft also when the bot goes by another id by then', async () => {
  const app = await start({ keeps: false })
  app.addFiles('bot:chef', 'chef', [photo('dish.jpg')])
  await settled()
  const [{ id }] = app.writingAt('bot:chef').files
  tell({ bots: [bot('cook', { formerIds: ['chef'] })] })
  app.sent('bot:chef', [id])
  assert.deepEqual(app.writingAt('bot:cook').files, [])
})

test('the phone’s copies of a draft’s photos go with the bot they were picked for', async () => {
  const app = await start()
  app.addFiles('bot:chef', 'chef', [photo('dish.jpg')])
  app.addFiles('bot:kumi', 'kumi', [photo('soup.jpg')])
  await settled()
  assert.equal(files.size, 2)
  tell({ bots: [bot('kumi')] })
  app.saveUnsentNow()
  assert.deepEqual([...files.values()], ['file:///caches/small-soup.jpg'])
  assert.deepEqual([...entries.keys()], ['paired draft/bot:kumi'])
})

test('a file written in a channel goes into the channel’s files, and is named by what it is there', async () => {
  let app = await start()
  app.addFiles('channel:trip', '', [photo('map.jpg')])
  await settled()
  assert.deepEqual(uploads, ['/api/channels/trip/files?path=map.jpg'])
  app.saveUnsentNow()
  app = await start()
  const [one] = app.usePending('channel:trip')
  assert.deepEqual(one.shared, { path: 'map.jpg', size: 3, version: 'v1' })
  app.deleteDraft('channel:trip')
  assert.deepEqual([files.size, store.asked], [0, []], 'the channel keeps what it was given')
})

test('deleting a draft takes its files off the phone and the server', async () => {
  const app = await start()
  app.write('bot:chef', { text: 'These two' })
  app.addFiles('bot:chef', 'chef', [photo('dish.jpg'), photo('soup.jpg')])
  await settled()
  app.deleteDraft('bot:chef')
  app.saveUnsentNow()
  assert.deepEqual([files.size, entries.size, [...app.useUnsentPlaces()]], [0, 0, []])
  assert.deepEqual(store.asked, ['DELETE /api/bots/chef/attachments/staged1', 'DELETE /api/bots/chef/attachments/staged2'])
})

test('a window keeps the words of a draft, and its files only as long as it is open', async () => {
  let app = await start({ keeps: false })
  const released = []
  app.onRelease((preview) => released.push(preview))
  app.write('bot:chef', { text: 'With this' })
  app.addFiles('bot:chef', 'chef', [photo('dish.jpg')])
  await settled()
  app.saveUnsentNow()
  assert.deepEqual(JSON.parse(entries.get('paired draft/bot:chef')), { text: 'With this' })
  follow({ id: 'other', local: false })
  assert.deepEqual(released, ['file:///caches/dish.jpg'])
  store.link = { id: 'paired', local: false }
  app = await start({ keeps: false })
  assert.deepEqual([app.writingAt('bot:chef').text, app.writingAt('bot:chef').files], ['With this', []])
})

test('the answers chosen on a bot’s card are there too, until it asks something else', async () => {
  const flight = { header: 'Flight', question: 'Which flight?', options: [{ label: '9:40', description: '' }, { label: '11:15', description: '' }], multiple: false }
  const seat = { header: 'Seat', question: 'Which seat?', options: [], multiple: false }
  const thread = (at, questions = [flight, seat]) => ({ id: 't_1', parentId: null, archivedAt: null, flag: at ? { kind: 'answer', at, questions } : null })
  let app = await start()
  const asking = (at, questions) => app.useAsking(thread(at, questions), true, () => {})
  asking(5).answering.pick('11:15')
  asking(5).answering.go(1)
  asking(5).answering.write('By the window')
  app.saveUnsentNow()
  app = await start()
  const { answering } = asking(5)
  assert.deepEqual([answering.at, answering.replies], [1, [{ chosen: ['11:15'], written: '' }, { chosen: [], written: 'By the window' }]])
  assert.equal(asking(6).answering.at, 0, 'asked afresh')
  asking(0)
  app.saveUnsentNow()
  assert.equal(entries.size, 0, 'answered, here or elsewhere')
})
