// Signing in to OpenKumi Connect on the phone (apps/mobile/src/connect.ts), and what the phone
// keeps of the computer it got into (src/session.ts): the phone's own code, with a keychain that
// refuses or takes its time when the test says so, and a service and a computer that answer what
// the test gives them. What a device and a computer say to each other is tested with the server
// (apps/server/test/connect.test.mjs); here it is what the phone does around that: what it says
// when the keychain did not take something, and that nothing it has is lost or replaced when a
// Forget, a pairing with a code or a slow start falls together with getting in.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const MOBILE = path.resolve(import.meta.dirname, '../../../apps/mobile')
const SHARED = path.resolve(import.meta.dirname, '../src/connect.ts')
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-phone-connect-'))
const SERVICE = 'https://connect.example'
process.env.EXPO_PUBLIC_OPENKUMI_CONNECT_URL = SERVICE
// The app looks for a computer that waits every so often: that is asked for here by hand, and must not keep this file from ending.
const every = globalThis.setInterval
globalThis.setInterval = (...args) => every(...args).unref()

/** The phone around the app: its keychain, its sign-in sheet, the service and the computers, and what the app did to what it keeps. */
const phone = (globalThis.phone = {})

const STANDINS = {
  react: 'export const useSyncExternalStore = (subscribe, get) => get()',
  'react-native': `export const AppState = { currentState: 'active', addEventListener: () => ({ remove() {} }) }`,
  'expo-constants': `export default { deviceName: 'Ana’s iPhone', expoConfig: { version: '1' } }`,
  'expo-crypto': `import crypto from 'node:crypto'; export const getRandomBytes = (bytes) => new Uint8Array(crypto.randomBytes(bytes))`,
  // A keychain the test can have refuse something, or hold it back until it says.
  'expo-secure-store': `
    const keychain = () => globalThis.phone.keychain
    export const AFTER_FIRST_UNLOCK = 'after-first-unlock'
    export const getItemAsync = async (name) => (await keychain().first('get', name), keychain().items.get(name) ?? null)
    export const setItemAsync = async (name, value) => (await keychain().first('set', name), void keychain().items.set(name, value))
    export const deleteItemAsync = async (name) => (await keychain().first('delete', name), void keychain().items.delete(name))`,
  'expo-web-browser': 'export const openAuthSessionAsync = (...asked) => globalThis.phone.sheet(...asked)',
  // What is asked of the service and of a computer is answered by the test; the rest is the apps' own code.
  '@openkumi/client/connect': `
    export { SignInOver, goodUntil, placeId, placeName } from ${JSON.stringify(SHARED)}
    const ask = (what) => (...asked) => (globalThis.phone.asked.push(what), globalThis.phone.connect[what](...asked))
    export const findService = ask('findService'), found = ask('found'), getIn = ask('getIn'), renewed = ask('renewed'), signInRequest = ask('signInRequest'), signedIn = ask('signedIn'), whereBotsAre = ask('whereBotsAre')`,
  '@openkumi/client/i18n': `export const t = (text, values = {}) => text.replace(/\\{(\\w+)\\}/g, (_, name) => values[name] ?? ''); export const locale = () => 'en'`,
  '@openkumi/client/addresses': 'export const ordered = (all) => all.map((one) => one.url), withFound = (all) => all, refusal = () => "", checkNew = async () => ({ checked: true }), useRandom = () => {}',
  '@openkumi/client/connection': 'export const createConnection = () => ({})',
  '@openkumi/client/copies': `
    export const keepCopies = () => {}, saveCopyNow = async () => {}
    export const forgetCopy = async () => (await globalThis.phone.first('copy'), void globalThis.phone.did.push('copy forgotten'))`,
  '@openkumi/client/pair': 'export const parseAddress = (address) => address; export const pair = (...asked) => globalThis.phone.pair(...asked)',
  '@openkumi/client/unsent': `export const saveUnsentNow = () => {}; export const forgetUnsent = () => void globalThis.phone.did.push('unsent forgotten')`,
  '@openkumi/client/store': `
    export const follow = (server) => void globalThis.phone.did.push(server ? 'shows ' + server.name : 'shows nothing')
    export const onLearn = () => {}, onState = () => () => {}, receive = () => {}, recheck = () => {}, send = () => {}, stateNow = () => ({}), useApp = () => {}, useStore = () => undefined, useTransport = () => {}`,
  './platform': 'export const ANDROID = false',
  './shelf': 'export const shelf = {}',
  './unsent': 'export const startUnsent = () => {}, removeAllKept = () => {}',
}
// The screen, with the app's part behind it as the test says it stands.
const SCREEN = {
  react: null,
  'react-native': `
    import { createElement } from 'react'
    const tag = (name) => ({ children }) => createElement(name, null, children)
    export const View = tag('div'), Text = tag('p'), Pressable = tag('button'), ScrollView = tag('div'), ActivityIndicator = () => null
    export const StyleSheet = { create: (styles) => styles, hairlineWidth: 1 }`,
  'expo-router': 'export const Redirect = ({ href }) => (globalThis.phone.went.push(href), null)',
  '../src/connect': `
    export const CONNECT = globalThis.phone.built
    export const useSigningIn = () => ({ phase: { at: 'idle' }, error: '' }), watching = () => () => {}
    export const choose = () => {}, forgetWaiting = () => {}, look = () => {}, start = () => {}, startOver = () => {}`,
  '../src/icons': 'export const Glyph = () => null',
  '../src/ScreenTitle': `import { createElement } from 'react'; export const ScreenTitle = ({ title }) => createElement('h1', null, title)`,
  '../src/theme': 'export const useTheme = () => ({})',
  '@openkumi/client/i18n': STANDINS['@openkumi/client/i18n'],
}
const standIns = (all) => ({
  name: 'stand-ins',
  setup(bundling) {
    bundling.onResolve({ filter: /.*/ }, ({ path: wanted }) => (all[wanted] ? { path: wanted, namespace: 'stand-in' } : undefined))
    bundling.onLoad({ filter: /.*/, namespace: 'stand-in' }, ({ path: wanted }) => ({ contents: all[wanted], loader: 'js', resolveDir: import.meta.dirname }))
  },
})

const bundles = { app: path.join(out, 'phone.mjs'), screen: path.join(out, 'screen.mjs') }
before(async () => {
  const common = { bundle: true, platform: 'node', format: 'esm', logLevel: 'warning', jsx: 'automatic', banner: { js: `import { createRequire } from 'node:module'; const require = createRequire(import.meta.url)` } }
  await build({ ...common, stdin: { contents: `export * as connect from './src/connect'\nexport * as session from './src/session'\nexport { SignInOver } from '@openkumi/client/connect'`, resolveDir: MOBILE, loader: 'ts' }, outfile: bundles.app, plugins: [standIns(STANDINS)] })
  await build({ ...common, stdin: { contents: `export { default as SignIn } from './app/sign-in'\nexport { createElement } from 'react'\nexport { renderToStaticMarkup } from 'react-dom/server'`, resolveDir: MOBILE, loader: 'tsx' }, outfile: bundles.screen, plugins: [standIns(SCREEN)] })
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

const WAIT = 'openkumi.connect'
const SERVER = 'openkumi.server'
const UNSAVED = 'This phone could not save the sign-in just now. It goes on waiting while this app is open, and tries to save it again.'
const UNTHROWN = 'This phone could not throw the sign-in away just now. It tries again while this app is open.'
const place = { computer: { id: 'cmp_1', name: 'Mac mini', key: 'the-computers-key' }, group: { id: 'grp_1', name: 'Casa Martinez' }, person: { name: 'ana-garcia', display: 'Ana García', port: 4327 }, addresses: ['192.168.1.5'] }
const key = { public: 'the-phones-key', private: 'and-its-other-half' }
const signIn = () => ({ id: 'the-id-token', access: 'for-the-service', refresh: 'renews-1', key, expires: Date.now() + 10 * 60 * 60_000, email: 'ana@example.com' })
/** A sign-in that waits, as the app keeps it. */
const waiting = () => JSON.stringify({ service: SERVICE, refresh: 'renews-1', at: Date.now(), waiting: place, id: 'the-id-token', key, expires: Date.now() + 10 * 60 * 60_000, email: 'ana@example.com' })
/** What the computer hands a phone it let in. */
const gotIn = { url: 'http://192.168.1.5:4327', key: 'a-key-from-the-mac-mini', serverId: 's_mini', called: 'Ana García on Mac mini' }
/** A pairing made with a code, with another computer. */
const paired = { name: 'Juan on Studio', addresses: [{ url: 'http://192.168.1.9:4317' }], key: 'a-key-from-the-studio', serverId: 's_studio', open: true }

/** Lets everything that is not held back run its course. */
const settle = async () => {
  for (let turns = 0; turns < 30; turns++) await new Promise((resolve) => setImmediate(resolve))
}
/** Something held back until `go` is called. `reached` resolves when it got that far. */
function gate() {
  let go, arrive
  const open = new Promise((resolve) => (go = resolve))
  const reached = new Promise((resolve) => (arrive = resolve))
  return { reached, go, hold: () => (arrive(), open) }
}

let runs = 0
/** The app, started afresh on a phone whose keychain holds `kept`. `restored: false` leaves what it is paired with unread, as while a phone is locked. */
async function start(kept = {}, { restored = true } = {}) {
  Object.assign(phone, {
    keychain: { items: new Map(Object.entries(kept)), refuses: () => false, holds: () => null, first: async (what, name) => {
      await phone.keychain.holds(what, name)
      if (phone.keychain.refuses(what, name)) throw new Error('The keychain did not take it.')
    } },
    first: async () => {},
    did: [],
    asked: [],
    sheet: async () => ({ type: 'success', url: 'openkumi://connect/callback?code=the-code&state=the-state' }),
    pair: async () => ({ key: paired.key, serverId: paired.serverId, called: paired.name }),
    connect: {
      findService: async () => ({ web: SERVICE }),
      signInRequest: () => ({ url: 'https://id.example/authorize', state: 'the-state', verifier: 'the-verifier', key }),
      signedIn: async () => signIn(),
      whereBotsAre: async () => [place],
      // Nothing answers at the computer's address until a test says it does.
      found: async () => null,
      getIn: async () => null,
      renewed: async (service, sign) => ({ ...sign, access: 'for-the-service' }),
    },
  })
  const app = await import(`${pathToFileURL(bundles.app).href}?run=${++runs}`)
  if (restored) await app.session.restore()
  await settle()
  return app
}
const shown = (app) => app.connect.useSigningIn()
const keptWait = () => JSON.parse(phone.keychain.items.get(WAIT) ?? 'null')
const keptServer = () => JSON.parse(phone.keychain.items.get(SERVER) ?? 'null')
/** The computer answers from here, and lets the phone in. */
const reachable = () => Object.assign(phone.connect, { found: async () => ({ url: gotIn.url, server: gotIn.serverId, value: 'a-value' }), getIn: async () => gotIn })

test('a keychain that does not take the sign-in is said, and it is written again: when it is first kept, when what renews it is new, and when it is thrown away', async () => {
  // ---- kept to wait with, on a keychain that refuses
  let app = await start()
  phone.keychain.refuses = (what, name) => name === WAIT
  await app.connect.start()
  assert.deepEqual([shown(app).phase.at, shown(app).error], ['waiting', UNSAVED])
  assert.equal(keptWait(), null)
  // It goes on waiting, and the next look writes it.
  phone.keychain.refuses = () => false
  await app.connect.look()
  assert.deepEqual([shown(app).phase.at, shown(app).error, keptWait().refresh], ['waiting', '', 'renews-1'], 'said no longer once the keychain has it')

  // ---- what renews it is new each time it is used: the keychain has the one before, which may no longer be taken after a restart
  app = await start({ [WAIT]: waiting() })
  assert.deepEqual([shown(app).phase.at, shown(app).error], ['waiting', ''])
  phone.connect.found = async () => ({ url: gotIn.url, server: gotIn.serverId, value: 'a-value' })
  phone.connect.renewed = async (service, sign) => ({ ...sign, refresh: 'renews-2', access: 'for-the-service' })
  phone.keychain.refuses = (what, name) => name === WAIT
  await app.connect.look()
  assert.deepEqual([shown(app).phase.at, shown(app).error, keptWait().refresh], ['waiting', UNSAVED, 'renews-1'], 'the person is told what the keychain does not have')
  phone.keychain.refuses = () => false
  phone.connect.found = async () => null
  await app.connect.look()
  assert.deepEqual([shown(app).error, keptWait().refresh], ['', 'renews-2'], 'written at the next look, with nothing asked of the service for it')

  // ---- asked to look again, and the computer does not answer: that is said, and what the keychain does not have is said after it
  app = await start({ [WAIT]: waiting() })
  phone.connect.renewed = async (service, sign) => ({ ...sign, refresh: 'renews-2', access: 'for-the-service' })
  phone.keychain.refuses = (what, name) => name === WAIT
  await app.connect.look(true)
  const away = 'Mac mini does not answer from the network this phone is on.'
  assert.deepEqual([shown(app).phase.at, shown(app).error, keptWait().refresh], ['waiting', `${away} ${UNSAVED}`, 'renews-1'])
  phone.keychain.refuses = () => false
  await app.connect.look()
  assert.deepEqual([shown(app).error, keptWait().refresh], [away, 'renews-2'], 'only what the keychain was behind with is taken back')

  // ---- thrown away, on a keychain that refuses: not said to be gone, and taken out at the next look
  app = await start({ [WAIT]: waiting() })
  phone.keychain.refuses = (what, name) => name === WAIT
  await app.connect.forgetWaiting()
  assert.deepEqual([shown(app).phase.at, shown(app).error], ['idle', UNTHROWN])
  assert.ok(keptWait())
  phone.keychain.refuses = () => false
  await app.connect.look()
  assert.deepEqual([keptWait(), shown(app).error], [null, ''], 'said no longer once it is gone')
})

test('from the key being kept to its bots being shown nothing comes between; a Forget before that leaves the phone with nothing', async () => {
  // ---- the computer answers and lets the phone in, while the keychain is slow to take the wait out
  let app = await start({ [WAIT]: waiting() })
  reachable()
  const slow = gate()
  phone.keychain.holds = (what, name) => (what === 'delete' && name === WAIT ? slow.hold() : null)
  const looking = app.connect.look()
  await slow.reached
  // Already in: there is no moment in which a Forget could still be pressed, and then not be heeded.
  assert.equal(app.session.sessionNow().server?.key, gotIn.key)
  assert.equal(shown(app).phase.at, 'idle')
  assert.equal(keptServer().key, gotIn.key)
  slow.go()
  await looking
  await settle()
  assert.equal(keptWait(), null)
  assert.deepEqual(phone.did.filter((what) => what.startsWith('shows')), ['shows nothing', `shows ${gotIn.called}`])

  // ---- Forget pressed while the key is being written: it is taken out again, and the phone is paired with nothing
  app = await start({ [WAIT]: waiting() })
  reachable()
  const writing = gate()
  phone.keychain.holds = (what, name) => (what === 'set' && name === SERVER ? writing.hold() : null)
  const second = app.connect.look()
  await writing.reached
  const forgetting = app.connect.forgetWaiting()
  writing.go()
  await Promise.all([second, forgetting])
  await settle()
  assert.deepEqual([app.session.sessionNow().server, keptServer(), keptWait(), shown(app).phase.at], [null, null, null, 'idle'])
  assert.ok(!phone.did.includes(`shows ${gotIn.called}`))
})

test('a pairing with a code stands, whatever a sign-in that gets in at the same moment does', async () => {
  // ---- the sign-in's key is being taken out again (it was forgotten) when the phone is paired with a code: the pairing is what the keychain keeps
  let app = await start({ [WAIT]: waiting() })
  reachable()
  const writing = gate()
  const takingOut = gate()
  phone.keychain.holds = (what, name) => (name !== SERVER ? null : what === 'set' && !writing.done ? ((writing.done = true), writing.hold()) : what === 'delete' ? takingOut.hold() : null)
  const looking = app.connect.look()
  await writing.reached
  const forgetting = app.connect.forgetWaiting()
  writing.go()
  await takingOut.reached
  // Paired with a code while that is under way.
  const pairing = app.session.pairWith(paired.addresses[0].url, '1234-5678', 'Ana’s iPhone')
  await settle()
  takingOut.go()
  await Promise.all([looking, forgetting, pairing])
  await settle()
  assert.equal(app.session.sessionNow().server.key, paired.key)
  assert.equal(keptServer()?.key, paired.key, 'what was written last is the pairing, not the taking out')

  // ---- a pairing with a code is being kept when the computer lets the sign-in in: the sign-in changes nothing
  app = await start({ [WAIT]: waiting() })
  reachable()
  const clearing = gate()
  phone.first = () => clearing.hold()
  const pairingNow = app.session.pairWith(paired.addresses[0].url, '1234-5678', 'Ana’s iPhone')
  await clearing.reached
  await app.connect.look()
  assert.ok(phone.asked.includes('getIn'), 'the computer was asked, and let it in')
  assert.deepEqual([app.session.sessionNow().server, keptServer()], [null, null], 'and nothing of that was kept')
  clearing.go()
  await pairingNow
  await settle()
  assert.deepEqual([app.session.sessionNow().server.key, keptServer().key], [paired.key, paired.key])
  assert.deepEqual(phone.did.filter((what) => what === 'copy forgotten').length, 1, 'only the pairing cleared what was there before')
  // The phone shows one computer, and has it: what waited is given up at the next look.
  await app.connect.look()
  await settle()
  assert.deepEqual([keptWait(), shown(app).phase.at], [null, 'idle'])
})

test('a sign-in’s key that was given up and that the keychain will not take out again is said, and taken out at a later look', async () => {
  // Forget is pressed while the key is being written, and the keychain then refuses to take the key out again.
  const app = await start({ [WAIT]: waiting() })
  reachable()
  const writing = gate()
  phone.keychain.holds = (what, name) => (what === 'set' && name === SERVER ? writing.hold() : null)
  phone.keychain.refuses = (what, name) => what === 'delete' && name === SERVER
  const looking = app.connect.look()
  await writing.reached
  const forgetting = app.connect.forgetWaiting()
  writing.go()
  await Promise.all([looking, forgetting])
  await settle()
  // The phone goes by nothing, and says what its keychain still has: unsaid, it would find itself paired with that computer the next time the app is opened.
  assert.deepEqual([app.session.sessionNow().server, keptWait(), shown(app).phase.at, shown(app).error], [null, null, 'idle', UNTHROWN])
  assert.equal(keptServer().key, gotIn.key)
  assert.ok(!phone.did.includes(`shows ${gotIn.called}`))
  // Tried again at every look, and said until the keychain has taken it.
  await app.connect.look()
  assert.deepEqual([keptServer().key, shown(app).error], [gotIn.key, UNTHROWN])
  phone.keychain.refuses = () => false
  await app.connect.look()
  assert.deepEqual([keptServer(), shown(app).error], [null, ''])
  // Opened again, the app is paired with nothing.
  const again = await start(Object.fromEntries(phone.keychain.items))
  assert.equal(again.session.sessionNow().server, null)
})

test('a sign-in made while a key that was given up is still owed keeps its own key: what is owed is the other key, and is gone with it', async () => {
  /** A phone whose keychain still has the key of a sign-in that was given up while it was written, and refuses to take it out. */
  const owing = async () => {
    const app = await start({ [WAIT]: waiting() })
    reachable()
    const writing = gate()
    phone.keychain.holds = (what, name) => (what === 'set' && name === SERVER ? writing.hold() : null)
    phone.keychain.refuses = (what, name) => what === 'delete' && name === SERVER
    const looking = app.connect.look()
    await writing.reached
    const forgetting = app.connect.forgetWaiting()
    writing.go()
    await Promise.all([looking, forgetting])
    await settle()
    phone.keychain.holds = () => null
    assert.deepEqual([app.session.sessionNow().server, keptServer().key, shown(app).phase.at, shown(app).error], [null, gotIn.key, 'idle', UNTHROWN])
    return app
  }
  const newer = { ...gotIn, key: 'a-newer-key-from-the-mac-mini' }

  // ---- signed in again, with the screen that says so open: the key is kept, and its bots are not shown yet
  let app = await owing()
  phone.connect.getIn = async () => newer
  let leave = app.connect.watching()
  await app.connect.start()
  assert.deepEqual([shown(app).phase.at, app.session.sessionNow().server, keptServer().key], ['in', null, newer.key])
  // A look in that while, on a keychain that takes everything by now: the key it has is not the one that was owed, and stays.
  phone.keychain.refuses = () => false
  await app.connect.look()
  await settle()
  assert.equal(keptServer()?.key, newer.key, 'the newer sign-in’s key is still in the keychain')
  shown(app).phase.open()
  leave()
  assert.deepEqual([app.session.sessionNow().server.key, shown(app).phase.at, shown(app).error], [newer.key, 'idle', ''])
  // Opened again, the app is paired with that computer.
  let again = await start(Object.fromEntries(phone.keychain.items))
  assert.equal(again.session.sessionNow().server?.key, newer.key)

  // ---- a look while the newer key is being written: taking the other out waits its turn behind it, and then has nothing to take out
  app = await owing()
  phone.connect.getIn = async () => newer
  leave = app.connect.watching()
  const writing = gate()
  phone.keychain.holds = (what, name) => (what === 'set' && name === SERVER ? writing.hold() : null)
  const signing = app.connect.start()
  await writing.reached
  const looking = app.connect.look()
  phone.keychain.refuses = () => false
  writing.go()
  await Promise.all([signing, looking])
  await settle()
  assert.deepEqual([shown(app).phase.at, app.session.sessionNow().server, keptServer()?.key], ['in', null, newer.key])
  leave()
  assert.equal(app.session.sessionNow().server.key, newer.key, 'left with the key in hand, its bots are shown')
  again = await start(Object.fromEntries(phone.keychain.items))
  assert.equal(again.session.sessionNow().server?.key, newer.key)
})

test('a sign-in that a pairing with a code got ahead of leaves signing in ready to be started again', async () => {
  // ---- the computer lets the sign-in in while a pairing with a code is being kept
  let app = await start()
  const asking = gate()
  phone.connect.getIn = async () => (await asking.hold(), gotIn)
  const signing = app.connect.start()
  await asking.reached
  assert.equal(shown(app).phase.at, 'working')
  const clearing = gate()
  phone.first = () => clearing.hold()
  const pairing = app.session.pairWith(paired.addresses[0].url, '1234-5678', 'Ana’s iPhone')
  await clearing.reached
  asking.go()
  await signing
  assert.deepEqual([shown(app).phase.at, shown(app).error, app.session.sessionNow().server, keptServer()], ['idle', '', null, null], 'nothing of the sign-in is kept, and nothing is left under way')
  clearing.go()
  await pairing
  await settle()
  assert.equal(app.session.sessionNow().server.key, paired.key)
  // Unpaired later: signing in can be started again, and asks the service anew.
  await app.session.forget()
  phone.asked.length = 0
  phone.connect.getIn = async () => null
  await app.connect.start()
  assert.ok(phone.asked.includes('signedIn'))
  assert.equal(shown(app).phase.at, 'waiting')

  // ---- paired with a code, start to end, while the computer is asked
  app = await start()
  const askingAgain = gate()
  phone.connect.getIn = async () => (await askingAgain.hold(), gotIn)
  const signingAgain = app.connect.start()
  await askingAgain.reached
  await app.session.pairWith(paired.addresses[0].url, '1234-5678', 'Ana’s iPhone')
  askingAgain.go()
  await signingAgain
  assert.deepEqual([shown(app).phase.at, app.session.sessionNow().server.key, keptServer().key], ['idle', paired.key, paired.key])
})

test('a Forget the keychain answers late does not write over a sign-in started since', async () => {
  const app = await start({ [WAIT]: waiting() })
  // Forget pressed twice, on a keychain that takes its time over each.
  const slow = [gate(), gate()]
  let asked = 0
  phone.keychain.holds = (what, name) => (what === 'delete' && name === WAIT ? slow[asked++]?.hold() : null)
  const forgetting = [app.connect.forgetWaiting(), app.connect.forgetWaiting()]
  await slow[0].reached
  slow[0].go()
  await slow[1].reached
  // Signed in afresh meanwhile, with bots on two computers: the list to pick from is shown.
  phone.connect.whereBotsAre = async () => [place, { ...place, computer: { id: 'cmp_2', name: 'Studio', key: 'the-studios-key' } }]
  await app.connect.start()
  assert.equal(shown(app).phase.at, 'choosing')
  slow[1].go()
  await Promise.all(forgetting)
  await settle()
  assert.equal(shown(app).phase.at, 'choosing', 'the Forget from before does not take the list away')
  assert.equal(keptWait(), null)
})

test('until the phone knows what it is paired with, nothing is looked for and nothing it has is cleared', async () => {
  // Paired with a code, with a sign-in for another computer still in the keychain; and what it is paired with not read yet.
  const app = await start({ [WAIT]: waiting(), [SERVER]: JSON.stringify(paired) }, { restored: false })
  reachable()
  assert.equal(app.session.sessionNow().ready, false)
  await app.connect.look()
  assert.deepEqual(phone.asked, [], 'no computer and no service is asked')
  assert.ok(keptWait(), 'what waits stays')
  // Nor does a sign-in that got in take the place of what is not read yet.
  assert.equal(await app.session.keepSignedIn(gotIn, 'Ana García on Mac mini'), null)
  assert.deepEqual(phone.did, [], 'no copy and nothing unsent is thrown away')
  assert.equal(keptServer().key, paired.key)
  // Read: the phone has its computer, so what waited is given up, and the pairing is as it was.
  await app.session.restore()
  await app.connect.look()
  await settle()
  assert.deepEqual([app.session.sessionNow().server.key, keptServer().key, keptWait()], [paired.key, paired.key, null])
  assert.ok(!phone.did.includes('copy forgotten') && !phone.did.includes('unsent forgotten'))
})

test('the sign-in screen is there only in an app built with the service’s address', async () => {
  const words = async (built) => {
    Object.assign(phone, { built, went: [] })
    const screen = await import(`${pathToFileURL(bundles.screen).href}?run=${++runs}`)
    return screen.renderToStaticMarkup(screen.createElement(screen.SignIn)).replace(/<[^>]+>/g, ' ').trim()
  }
  assert.equal(await words(''), '', 'nothing of it is drawn')
  assert.deepEqual(phone.went, ['/'], 'a link to it goes to the app’s start')
  assert.match(await words(SERVICE), /Sign in with your OpenKumi Connect account/)
  assert.deepEqual(phone.went, [])
})
