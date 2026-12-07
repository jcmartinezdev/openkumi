// What the phone app shows in a car (src/car.ts): the bots to call, the call, and what it says
// when there is nothing to call.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'

// Bundled as the apps bundle it, but without the store, which keeps a connection going that
// nothing here needs.
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-car-'))
const noStore = {
  name: 'no-store',
  setup(bundling) {
    bundling.onResolve({ filter: /^\.\/store$/ }, () => ({ path: 'store', namespace: 'left-out' }))
    bundling.onLoad({ filter: /.*/, namespace: 'left-out' }, () => ({ contents: 'export const saveSettings = () => {}; export const useStore = () => {}', loader: 'js' }))
  },
}
let car
let mascot
before(async () => {
  await build({ entryPoints: { car: path.join(import.meta.dirname, '../src/car.ts'), mascot: path.join(import.meta.dirname, '../src/mascot.ts') }, bundle: true, platform: 'node', format: 'esm', outdir: out, outExtension: { '.js': '.mjs' }, logLevel: 'warning', plugins: [noStore] })
  car = await import(path.join(out, 'car.mjs'))
  mascot = await import(path.join(out, 'mascot.mjs'))
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

const look = { creature: 'bear', color: 'mint', hat: 'none', extra: 'none', clothes: 'purple' }
const kumi = { id: 'kumi', name: 'Kumi', emoji: '🤖', look, createdAt: 100 }
const cook = { id: 'cook', name: 'Cook', emoji: '🍳', look: { ...look, hat: 'chef' }, createdAt: 200 }
const off = { phase: 'off', botId: '', id: '', muted: false, since: 0, error: '', denied: false, last: '' }
/** A phone that is paired, connected, and whose computer can make calls. */
const known = (more = {}, state = {}) => ({
  server: { name: 'Mac mini' },
  ready: true,
  locked: false,
  calling: off,
  said: null,
  ...more,
  state: { bots: [kumi, cook], threads: [], settings: {}, calls: { available: true, reason: '' }, call: null, loaded: true, connected: true, refused: false, outdated: false, newer: false, failures: 0, ...state },
})

test('the bots are the rows, in the order the phone lists them, each with its face', () => {
  const screen = car.carScreen(known())
  assert.deepEqual(screen.rows.map((row) => [row.id, row.title, row.emoji, row.detail]), [['kumi', 'Kumi', '🤖', ''], ['cook', 'Cook', '🍳', '']])
  assert.equal(screen.rows[0].picture, 'head:bear.mint.none.none.purple')
  // The whole bot too: the car puts up the call's screen at a tap, before the app has said anything of the call.
  assert.equal(screen.rows[0].whole, 'whole:bear.mint.none.none.purple')
  assert.notEqual(screen.rows[0].picture, screen.rows[1].picture)
  assert.equal(screen.call, null)
  assert.equal(screen.alert, null)
  assert.equal(screen.note, '')

  const mine = car.carScreen(known({}, { settings: { botSort: 'manual', botOrder: ['cook', 'kumi'] } }))
  assert.deepEqual(mine.rows.map((row) => row.id), ['cook', 'kumi'])
})

test('a bot from before bots had looks still has a name for its face', () => {
  assert.equal(car.faceOf(undefined), 'none')
  assert.equal(car.pictureOf('whole', undefined), 'whole:none')
})

test('the car is handed square pictures with nothing cut off, and told where each bot\'s emoji goes', () => {
  const look = { creature: 'bear', color: 'sky', hat: 'headphones', extra: 'none', clothes: 'orange' }
  for (const kind of ['head', 'whole']) {
    const { svg, emoji } = mascot.mascotPicture(look, kind)
    const [x, y, width, height] = svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number)
    assert.equal(width, height, `${kind} is square`)
    // The headphones reach out to x 21 and 179: the head the car had before cut them off.
    assert.ok(x <= 21 && x + width >= 179, `${kind} shows the headphones whole`)
    // Skia's SVG draws no emoji: the car puts it on the sign.
    assert.doesNotMatch(svg, /<text/)
    assert.ok(emoji.x > 0.4 && emoji.x < 0.6 && emoji.y > 0.6 && emoji.y < 0.9 && emoji.size > 0.1 && emoji.size < 0.3, `${kind}: ${JSON.stringify(emoji)}`)
    assert.ok(emoji.y + emoji.size / 2 < 1, `${kind}: the emoji is inside the picture`)
    if (kind === 'head') {
      // Below the cheeks, the head holds its name plate, as in the app's lists, over where it is cut off.
      assert.match(svg, /clip-path="url\(#cheeks\)"/)
      assert.ok(y + height > 148 + 40, 'room for the plate below the cut')
    } else {
      // The whole bot, down to its feet and their shadow.
      assert.ok(y <= -12 && y + height >= 212)
    }
  }
})

test('without a list there is a note saying why, and no row to tap', () => {
  const says = (more, state) => {
    const screen = car.carScreen(known(more, state))
    assert.deepEqual(screen.rows, [])
    assert.equal(screen.call, null)
    return [screen.note, screen.busy]
  }
  assert.deepEqual(says({ locked: true, ready: false }), ['Unlock your iPhone', false])
  assert.deepEqual(says({ ready: false }), ['', true])
  assert.deepEqual(says({ server: null }), ['Pair your iPhone first', false])
  assert.deepEqual(says({}, { refused: true }), ['Mac mini no longer lets this iPhone in', false])
  assert.deepEqual(says({}, { outdated: true }), ['Mac mini needs an update', false])
  assert.deepEqual(says({}, { newer: true }), ['Update OpenKumi on your iPhone', false])
  assert.deepEqual(says({}, { loaded: false, connected: false }), ['Connecting…', true])
  assert.deepEqual(says({}, { loaded: false, connected: false, failures: 3 }), ['Mac mini cannot be reached', true])
  // The bots the phone kept from last time cannot be called while their computer is away.
  assert.deepEqual(says({}, { connected: false, failures: 2 }), ['Mac mini cannot be reached', true])
  assert.deepEqual(says({}, { bots: [] }), ['No bots yet', false])
  const none = car.carScreen(known({}, { calls: { available: false, reason: 'Sign in to Codex with ChatGPT.' } }))
  assert.deepEqual([none.note, none.noteDetail, none.rows.length], ['Calls are not set up', 'Sign in to Codex with ChatGPT.', 0])
})

test('until anything is known, a car keeps the list it showed last time, unless a call or an alert cannot wait', () => {
  const waits = (more, state) => car.carScreen(known(more, state)).wait
  assert.equal(waits({ ready: false }), true, 'the saved computer is being read')
  assert.equal(waits({}, { loaded: false, connected: false }), true, 'what it holds is being read, or fetched')
  assert.equal(waits({ ready: false, said: { id: 'microphone', titles: ['a'] } }), false)
  assert.equal(waits({ ready: false, calling: { ...off, phase: 'asking', botId: 'kumi' } }), false)
  // Known not to be reachable, or not paired, or locked: said, whatever the car showed.
  assert.equal(waits({}, { loaded: false, connected: false, failures: 2 }), false)
  assert.equal(waits({ server: null }), false)
  assert.equal(waits({ locked: true, ready: false }), false)
  assert.equal(waits(), false)
})

test('the list a car keeps from last time goes when there is nothing to call, and stays when the computer is only away', () => {
  const forgets = (more, state) => car.carScreen(known(more, state)).forget
  assert.equal(forgets({ server: null }), true)
  assert.equal(forgets({}, { refused: true }), true)
  assert.equal(forgets({}, { bots: [] }), true)
  assert.equal(forgets({}, { bots: [], calls: { available: false, reason: 'Sign in to Codex.' } }), true, 'whatever else is said')
  assert.equal(forgets({}, { calls: { available: false, reason: 'Sign in to Codex.' } }), false)
  // What the phone kept says there are none, but the computer has not said so.
  assert.equal(forgets({}, { bots: [], connected: false }), false)
  assert.equal(forgets({}, { connected: false, failures: 5 }), false)
  assert.equal(forgets({ locked: true, ready: false }), false)
  assert.equal(forgets({}, { outdated: true }), false)
  assert.equal(forgets(), false)
})

test('the bots the phone kept show while the computer is being reached, so a call can be made at once', () => {
  // Reaching the computer takes a few seconds; a call made meanwhile goes through once it answers.
  const connecting = car.carScreen(known({}, { connected: false, failures: 1, calls: { available: false, reason: '' } }))
  assert.deepEqual(connecting.rows.map((row) => row.id), ['kumi', 'cook'])
  assert.equal(connecting.note, '')
  // A call on another device is only known from the computer: what the phone kept of one is old.
  const old = car.carScreen(known({}, { connected: false, call: { id: 'c9', botId: 'cook', working: 0 } }))
  assert.deepEqual(old.rows.map((row) => row.detail), ['', ''])
})

test('a call from this phone shows over the list, and says how it stands', () => {
  const on = (calling, call = null) => car.carScreen(known({ calling: { ...off, botId: 'cook', ...calling } }, { call })).call
  assert.deepEqual(on({ phase: 'asking' }), { id: 'cook', name: 'Cook', state: 'calling', picture: 'whole:bear.mint.chef.none.purple', emoji: '🍳' })
  assert.equal(on({ phase: 'connecting' }).state, 'calling')
  assert.equal(on({ phase: 'live', id: 'c1' }, { id: 'c1', botId: 'cook', working: 0 }).state, 'listening')
  assert.equal(on({ phase: 'live', id: 'c1' }, { id: 'c1', botId: 'cook', working: 2 }).state, 'working')
  assert.equal(on({ phase: 'live', id: 'c1', muted: true }, { id: 'c1', botId: 'cook', working: 2 }).state, 'muted')
  // Work counted for another call is not this one's.
  assert.equal(on({ phase: 'live', id: 'c2' }, { id: 'c1', botId: 'cook', working: 2 }).state, 'listening')
  // The list stays under it.
  assert.equal(car.carScreen(known({ calling: { ...off, phase: 'live', botId: 'cook' } })).rows.length, 2)
})

test('a call stays on the screen, with the way to end it, while the computer cannot be reached', () => {
  // The call's sound goes its own way: leaving the Wi-Fi at home drops the connection to the computer, not the call.
  const away = car.carScreen(known({ calling: { ...off, phase: 'live', botId: 'cook', id: 'c1', muted: true } }, { connected: false, failures: 2 }))
  assert.equal(away.note, 'Mac mini cannot be reached')
  assert.deepEqual(away.rows, [])
  assert.deepEqual(away.call, { id: 'cook', name: 'Cook', state: 'muted', picture: 'whole:bear.mint.chef.none.purple', emoji: '🍳' })
  // A bot the phone does not know (yet) is still a call to end.
  const unknown = car.carScreen(known({ calling: { ...off, phase: 'connecting', botId: 'gone' } }))
  assert.deepEqual(unknown.call, { id: 'gone', name: 'Your bot', state: 'calling', picture: 'whole:none', emoji: '' })
})

test('a call made from another device is said on its bot\'s row, but not the one just hung up here', () => {
  const elsewhere = car.carScreen(known({}, { call: { id: 'c9', botId: 'cook', working: 0 } }))
  assert.deepEqual(elsewhere.rows.map((row) => row.detail), ['', 'On a call on another device'])
  assert.equal(elsewhere.call, null)
  const justEnded = car.carScreen(known({ calling: { ...off, last: 'c9' } }, { call: { id: 'c9', botId: 'cook', working: 0 } }))
  assert.deepEqual(justEnded.rows.map((row) => row.detail), ['', ''])
})

test('a call that ended by itself says why, until it is dismissed', () => {
  const ended = car.carScreen(known({ calling: { ...off, error: 'The connection for the call was lost.' } }))
  assert.deepEqual(ended.alert, { id: 'ended', titles: ['The call ended. The connection for the call was lost.', 'The call ended'] })
  assert.equal(ended.rows.length, 2)
  const refused = car.carScreen(known({ calling: { ...off, error: 'OpenKumi is not allowed to use the microphone.', denied: true } }))
  assert.equal(refused.alert.id, 'ended')
  assert.match(refused.alert.titles[0], /Allow it in Settings on your iPhone/)
  // It is said over a note too.
  assert.equal(car.carScreen(known({ calling: { ...off, error: 'x' } }, { connected: false })).alert.id, 'ended')
})

test('what else there is to say shows unless a call has something to say', () => {
  const said = { id: 'microphone', titles: ['a', 'b'] }
  assert.equal(car.carScreen(known({ said })).alert, said)
  assert.equal(car.carScreen(known({ said, calling: { ...off, error: 'Lost.' } })).alert.id, 'ended')
})

test('a call is only made from the car once the phone may listen', () => {
  assert.equal(car.microphoneAlert('granted'), null)
  assert.match(car.microphoneAlert('denied').titles[0], /Settings/)
  // Not asked yet: the phone asks on its own screen, which nobody sees in a car.
  assert.match(car.microphoneAlert('prompt').titles[0], /once/)
  assert.ok(car.microphoneAlert('denied').titles.every((title, i, all) => i === 0 || title.length < all[i - 1].length))
})
