// Whom a phone's share sheet offers (src/share.ts), and that the sheet's own code agrees with the
// app's on what both have to know: what a message names, how much fits in one, its texts.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'
import { LANGUAGES } from '../../shared/src/i18n.ts'

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-share-'))
const SRC = path.join(import.meta.dirname, '../src')
const MODULE = path.resolve(import.meta.dirname, '../../../apps/mobile/modules/share')
/** The store keeps asking its environment, which there is none of here. */
const noStore = {
  name: 'no-store',
  setup(bundling) {
    bundling.onResolve({ filter: /^\.\/store$/ }, () => ({ path: 'store', namespace: 'no-store' }))
    bundling.onLoad({ filter: /.*/, namespace: 'no-store' }, () => ({ contents: ['api', 'dropChannel', 'loadChannelPage', 'putChannel', 'putChannelMessage', 'putPeople', 'request', 'saveSettings', 'serverFile', 'stateNow', 'useStore'].map((n) => `export const ${n} = () => {}`).join('\n'), loader: 'js' }))
  },
}
let whomOf
before(async () => {
  const bundle = path.join(out, 'share.mjs')
  await build({ stdin: { contents: `export { whomOf } from './share'`, resolveDir: SRC, loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'error', plugins: [noStore], banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url)" } })
  ;({ whomOf } = await import(bundle))
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

const bot = (id, name, more = {}) => ({ id, name, emoji: '🐻', look: {}, createdAt: 1, ...more })
const thread = (botId, updatedAt, more = {}) => ({ id: `t-${botId}-${updatedAt}`, botId, parentId: null, archivedAt: null, updatedAt, ...more })
const channel = (id, more = {}) => ({ id, name: id, archivedAt: null, me: 'joined', people: [{ person: 'ana', state: 'joined' }], bots: [], ...more })
const about = { tag: 'a tag', computer: 'Mac mini' }
const state = (more = {}) => ({
  bots: [bot('kumi', 'Kumi'), bot('chef', 'Chef'), bot('travel', 'Travel', { formerIds: ['trips'] }), bot('home', 'Home'), bot('garden', 'Garden')],
  threads: [],
  settings: { botSort: 'created', botOrder: [], hiddenBots: [], hiddenChannels: [] },
  channels: [],
  people: [{ name: 'ana', display: 'Ana' }, { name: 'ben', display: 'Ben' }],
  about: { person: 'ana' },
  ...more,
})
const ids = (list) => list.map((one) => one.id)

test('the main assistant is first, then the others as the app lists them, without the hidden ones', () => {
  const settings = { botSort: 'manual', botOrder: ['garden', 'kumi', 'travel', 'chef', 'home'], hiddenBots: ['home'], hiddenChannels: [] }
  const whom = whomOf(state({ settings }), about)
  assert.deepEqual(ids(whom.bots), ['kumi', 'garden', 'travel', 'chef'])
  assert.deepEqual(whom.bots[2], { id: 'travel', name: 'Travel', former: ['trips'] })
  assert.equal(whom.tag, 'a tag')
  assert.equal(whom.computer, 'Mac mini')
  // The main assistant cannot be hidden.
  assert.equal(whomOf(state({ settings: { ...settings, hiddenBots: ['kumi'] } }), about).bots[0].id, 'kumi')
})

test('the three talked with last are named, by their conversations and nothing beneath them', () => {
  const threads = [thread('kumi', 90), thread('chef', 50), thread('travel', 70), thread('home', 60), thread('garden', 99, { parentId: 'x' }), thread('garden', 98, { archivedAt: 1 })]
  assert.deepEqual(whomOf(state({ threads }), about).recent, ['travel', 'home', 'chef'])
  // Nobody was talked with: a bot that was only made is not one of them.
  assert.deepEqual(whomOf(state(), about).recent, [])
  assert.deepEqual(whomOf(state({ threads, settings: { botSort: 'recent', hiddenBots: ['travel'] } }), about).recent, ['home', 'chef'])
})

test('of the channels, the open ones they are in, with who can be named there', () => {
  const inside = [{ owner: 'ana', id: 'chef', name: 'Chef', removedAt: null }, { owner: 'ana', id: 'home', name: 'Home', removedAt: 5 }, { owner: 'ben', id: 'dj', name: 'DJ', removedAt: null }]
  const channels = [channel('trip', { bots: inside, people: [{ person: 'ana', state: 'joined' }, { person: 'ben', state: 'joined' }] }), channel('asked', { me: 'invited' }), channel('old', { archivedAt: 3 }), channel('quiet')]
  const whom = whomOf(state({ channels, settings: { hiddenChannels: ['quiet'] } }), about)
  assert.deepEqual(whom.channels, [
    {
      id: 'trip',
      name: 'trip',
      named: [
        { label: 'Chef', mention: { kind: 'bot', owner: 'ana', botId: 'chef' }, wakes: true },
        { label: 'Ben', mention: { kind: 'person', person: 'ben' }, wakes: false },
        { label: 'DJ', mention: { kind: 'bot', owner: 'ben', botId: 'dj' }, wakes: false },
      ],
    },
  ])
  // A server from before channels says nothing of them.
  assert.deepEqual(whomOf(state({ channels: undefined, people: undefined, about: {} }), about).channels, [])
})

test('the sheet lets through as much as the app and the computer do', () => {
  const swift = fs.readFileSync(path.join(MODULE, 'extension/Things.swift'), 'utf8')
  const number = (text, name) => Number(new RegExp(`\\b${name} = ([\\d_]+)`).exec(text)?.[1].replaceAll('_', ''))
  const app = fs.readFileSync(path.join(SRC, 'attachments.ts'), 'utf8')
  const server = fs.readFileSync(path.resolve(SRC, '../../../apps/server/src/attachments.ts'), 'utf8')
  assert.equal(number(swift, 'files'), number(app, 'MAX'))
  assert.equal(number(swift, 'files'), number(server, 'MAX_FILES'))
  assert.equal(number(swift, 'size'), number(server, 'MAX_FILE'))
  assert.equal(number(swift, 'side'), number(app, 'PICTURE_SIDE'))
  const piece = /\bpiece = ([\d_]+)/.exec(fs.readFileSync(path.join(MODULE, 'extension/Parcel.swift'), 'utf8'))[1]
  assert.equal(piece, /\bPIECE = ([\d_]+)/.exec(fs.readFileSync(path.resolve(SRC, '../../../apps/server/src/parcels.ts'), 'utf8'))[1])
})

test('every text of the share sheet is in every language the app is in', () => {
  const folder = path.join(MODULE, 'extension')
  const swift = fs.readdirSync(folder).filter((file) => file.endsWith('.swift')).map((file) => fs.readFileSync(path.join(folder, file), 'utf8')).join('\n')
  const texts = new Set([...swift.matchAll(/\bwords\("([^"]+)"/g)].map(([, text]) => text))
  assert.ok(texts.size > 30, `only ${texts.size} texts were found`)
  const { strings } = JSON.parse(fs.readFileSync(path.join(folder, 'Localizable.xcstrings'), 'utf8'))
  assert.deepEqual(Object.keys(strings).filter((text) => !texts.has(text)), [], 'texts that are not shown any more')
  const blanks = (text) => [...text.matchAll(/%(?:@|lld|%)/g)].map(([blank]) => blank)
  for (const text of texts) {
    for (const { id: language } of LANGUAGES) {
      const translated = strings[text]?.localizations[language]?.stringUnit.value
      assert.ok(translated, `“${text}” is not translated to ${language}`)
      // In the same order: they are filled in one after the other.
      assert.deepEqual(blanks(translated), blanks(text), `“${text}” in ${language}`)
    }
  }
})
