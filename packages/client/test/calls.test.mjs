// A call from an app's side (src/calls.ts): one that does not come about is given up on, and
// hanging up ends it at whatever stage it is.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, beforeEach, mock, test } from 'node:test'
import { build } from 'esbuild'

// Bundled as the apps bundle it, with a store that asks the test instead of a server.
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-calls-'))
const askTheTest = {
  name: 'ask-the-test',
  setup(bundling) {
    bundling.onResolve({ filter: /^\.\/store$/ }, () => ({ path: 'store', namespace: 'stand-in' }))
    bundling.onLoad({ filter: /.*/, namespace: 'stand-in' }, () => ({
      contents: `
        export class ApiError extends Error { constructor(status) { super('refused'); this.status = status } }
        export const api = (method, path, body) => globalThis.server(method, path, body)
        export const onEnvironmentChange = () => {}
        export const onState = () => {}
        export const useStore = () => {}`,
      loader: 'js',
    }))
  },
}
let calls
before(async () => {
  await build({ entryPoints: { calls: path.join(import.meta.dirname, '../src/calls.ts') }, bundle: true, platform: 'node', format: 'esm', outdir: out, outExtension: { '.js': '.mjs' }, logLevel: 'warning', plugins: [askTheTest] })
  calls = await import(path.join(out, 'calls.mjs'))
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

/** What the server was asked, and how it answers the request for a call: by default not at all, as when it cannot be reached. */
let asked
let answer
/** What became of the microphone and the connection. */
let phone
beforeEach(() => {
  asked = []
  answer = () => new Promise(() => {})
  globalThis.server = (method, where) => {
    asked.push(`${method} ${where}`)
    return method === 'POST' && where.endsWith('/call') ? answer() : Promise.resolve({})
  }
  phone = { stopped: 0, closed: 0 }
  calls.usePhone({
    microphone: async () => ({ getTracks: () => [{ enabled: true, stop: () => phone.stopped++ }] }),
    line: () => ({
      addTrack() {},
      createDataChannel() {},
      createOffer: async () => ({ sdp: 'offer' }),
      setLocalDescription: async () => {},
      setRemoteDescription: async () => {},
      close: () => phone.closed++,
      connectionState: 'new',
      addEventListener() {},
    }),
    play: () => () => {},
  })
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
})

/** Lets what was begun get as far as it can without the clock. */
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((done) => setImmediate(done))
}

test('a call the server does not answer is given up on after thirty-five seconds, with why', async () => {
  let answered
  answer = () => new Promise((resolve) => (answered = resolve))
  void calls.call('kumi')
  await settle()
  assert.equal(calls.callingNow().phase, 'connecting')
  assert.deepEqual(asked, ['POST /api/bots/kumi/call'])

  mock.timers.tick(34_000)
  await settle()
  assert.equal(calls.callingNow().phase, 'connecting', 'not before its time')

  mock.timers.tick(1_000)
  await settle()
  assert.equal(calls.callingNow().phase, 'off')
  assert.equal(calls.callingNow().error, 'The call did not connect in time.')
  assert.deepEqual(phone, { stopped: 1, closed: 1 }, 'the microphone and the connection are let go of')

  // The server answers after all: the call it made is ended there, and nothing comes back here.
  answered({ call: { id: 'late' }, sdp: 'answer' })
  await settle()
  assert.equal(calls.callingNow().phase, 'off')
  assert.deepEqual(asked, ['POST /api/bots/kumi/call', 'DELETE /api/calls/late'])
  calls.dismissCallError()
  mock.timers.reset()
})

test('a call the server answers late, but within its own twenty-five seconds, is made and left alone', async () => {
  let answered
  answer = () => new Promise((resolve) => (answered = resolve))
  void calls.call('kumi')
  await settle()
  mock.timers.tick(24_000)
  await settle()
  assert.equal(calls.callingNow().phase, 'connecting')
  answered({ call: { id: 'made' }, sdp: 'answer' })
  await settle()
  assert.equal(calls.callingNow().phase, 'live')

  // Past where it would have been given up on, had it not come about.
  mock.timers.tick(25_000)
  await settle()
  assert.equal(calls.callingNow().phase, 'live')
  assert.equal(calls.callingNow().error, '')
  // And the server hears that the app is still there.
  assert.deepEqual(asked, ['POST /api/bots/kumi/call', 'POST /api/calls/made/alive', 'POST /api/calls/made/alive'])

  await calls.hangUp()
  assert.equal(calls.callingNow().phase, 'off')
  mock.timers.reset()
})

test('hanging up ends a call at once while it is still being made, and it is not given up on later', async () => {
  void calls.call('kumi')
  await settle()
  assert.equal(calls.callingNow().phase, 'connecting')

  void calls.hangUp()
  // Over on this side before anything is waited for: the car's screen is told from this.
  assert.equal(calls.callingNow().phase, 'off')
  assert.deepEqual(phone, { stopped: 1, closed: 1 })

  mock.timers.tick(40_000)
  await settle()
  assert.equal(calls.callingNow().error, '', 'no word of a call that was hung up')
  mock.timers.reset()
})
