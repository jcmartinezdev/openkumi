// What both apps' Team View is built on (src/team.ts): adding up who wrote to whom, where everyone
// stands and which lines are drawn, the order a replay plays things in, what moves while nothing new
// happens, and the fun facts. The server's side is tested in its own tests.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'

// Bundled without the store it fetches through, which keeps a connection going (as in usage.test.mjs).
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-team-'))
const noStore = {
  name: 'no-store',
  setup(bundling) {
    bundling.onResolve({ filter: /^\.\/store$/ }, () => ({ path: 'store', namespace: 'left-out' }))
    bundling.onLoad({ filter: /.*/, namespace: 'left-out' }, () => ({ contents: 'export const api = () => {}; export const useStore = () => {}; export class ApiError extends Error {}', loader: 'js' }))
  },
}
let team
before(async () => {
  const bundle = path.join(out, 'team.mjs')
  await build({ entryPoints: [path.join(import.meta.dirname, '../src/team.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning', plugins: [noStore] })
  team = await import(bundle)
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

const DAY = 864e5
// Days are this computer's: the stretch starts at its midnight (no change of the clocks falls in it anywhere near).
const FROM = new Date(2026, 10, 9).getTime()
const look = { creature: 'blob', color: 'sky', hat: 'none', extra: 'none', clothes: 'navy' }
const bot = (id, joined = FROM - DAY, gone) => ({ id, name: id[0].toUpperCase() + id.slice(1), emoji: '🤖', look, joined, ...(gone ? { gone } : {}) })
const at = (day, hour = 12) => FROM + day * DAY + hour * 3600e3
/** Two weeks of a small team: Kumi, Inbox, Chef, Scout (made on day 5) and Old (deleted after day 2). */
const TEAM = {
  from: FROM,
  to: FROM + 14 * DAY,
  bots: [bot('kumi'), bot('inbox'), bot('chef'), bot('scout', at(5, 9)), bot('old', FROM - DAY, true)],
  events: [
    { at: at(0), kind: 'mine', to: 'kumi' },
    { at: at(0, 13), kind: 'mine', to: 'kumi' },
    { at: at(0, 14), kind: 'message', from: 'inbox', to: 'kumi', ask: true },
    { at: at(0, 15), kind: 'message', from: 'kumi', to: 'inbox', ask: false },
    { at: at(1), kind: 'run', bot: 'inbox', title: 'Morning inbox' },
    { at: at(2), kind: 'run', bot: 'inbox', title: 'Morning inbox' },
    { at: at(2, 13), kind: 'message', from: 'kumi', to: 'old', ask: false },
    { at: at(3), kind: 'question', from: 'chef' },
    { at: at(3, 13), kind: 'call', bot: 'kumi' },
    { at: at(4), kind: 'helper', bot: 'chef' },
    { at: at(6), kind: 'message', from: 'scout', to: 'chef', ask: true },
    { at: at(6, 13), kind: 'mine', to: 'scout' },
  ],
  powers: [
    { bot: 'inbox', power: 'gmail', name: 'Gmail', uses: 30 },
    { bot: 'chef', power: 'browser', uses: 12 },
    { bot: 'scout', power: 'web-search', uses: 8 },
    { bot: 'kumi', power: 'gmail', name: 'Gmail', uses: 4 },
  ],
}

test('who wrote to whom is added up by line, by bot and by day', () => {
  const s = team.tally(TEAM.events)
  const Y = team.YOU
  assert.deepEqual(s.totals, { messages: 4, mine: 3, calls: 1, questions: 1, runs: 2, helpers: 1 })
  assert.equal(s.lines[team.pairOf('inbox', 'kumi')], 2, 'one line, whichever way round')
  assert.equal(team.pairOf('kumi', 'inbox'), team.pairOf('inbox', 'kumi'))
  assert.deepEqual(team.onLine(team.pairOf('kumi', Y)), [Y, 'kumi'])
  assert.equal(s.lines[team.pairOf(Y, 'kumi')], 3, 'two messages and a call')
  assert.equal(s.lines[team.pairOf('chef', Y)], 1, 'a question')
  assert.deepEqual([s.asked.inbox, s.asked.scout, s.asked.kumi], [1, 1, undefined])
  assert.deepEqual({ ...s.byAutomation }, { 'inbox\nMorning inbox': 2 })
  assert.equal(team.busyness(s, 'kumi'), 2 + 1 + 2 + 1, 'sent, got, the owner’s messages and the call')
  assert.equal(team.busyness(s, Y), 5)
  assert.deepEqual(team.most({ a: 1, b: 3, c: 3 }), ['b', 3], 'the most, and the first by name among equals')
  // A bot's id is made from its name, and a bot may be called Constructor.
  const odd = team.tally([{ at: 1, kind: 'mine', to: 'constructor' }, { at: 2, kind: 'message', from: 'constructor', to: 'kumi', ask: false }])
  assert.equal(team.busyness(odd, 'constructor'), 2)
  assert.equal(team.most({}), null)
})

test('the main assistant and the owner stand in the middle, the others on a ring, and every line has two ends', () => {
  const s = team.tally(TEAM.events)
  const placed = team.layout(TEAM, s)
  const { spots } = placed
  assert.equal(team.mainOf(TEAM).id, 'kumi')
  assert.ok(spots.kumi.y < spots[team.YOU].y && spots.kumi.x === spots[team.YOU].x, 'the owner under the main assistant')
  assert.deepEqual(placed.order.toSorted(), ['chef', 'inbox', 'old', 'scout'])
  // Neighbours on the ring are bots that write to each other: Scout comes right after Chef, or before it.
  const i = placed.order.indexOf('chef')
  assert.ok([placed.order[i - 1], placed.order[i + 1]].includes('scout'))
  for (const id of placed.order) {
    const { x, y } = spots[id]
    assert.ok(x > 0 && x < team.STAGE.width && y > 0 && y < team.STAGE.height, `${id} is on the picture`)
  }
  assert.deepEqual(Object.keys(placed.lines).toSorted(), Object.keys(s.lines).toSorted())
  // Kept as it was shown, the ring keeps its order; with another bot on it, it is worked out again.
  assert.deepEqual(team.layout(TEAM, s, ['scout', 'old', 'inbox', 'chef']).order, ['scout', 'old', 'inbox', 'chef'])
  assert.notDeepEqual(team.layout(TEAM, s, ['scout', 'inbox', 'chef']).order, ['scout', 'inbox', 'chef'])
  assert.ok(team.thickness(9, false) > team.thickness(1, false) && team.thickness(0, false) === 0)
  assert.ok(team.thickness(9, true) < team.thickness(9, false), 'the owner’s lines a little thinner')
  const mid = team.along({ x: 0, y: 0 }, { x: 50, y: 100 }, { x: 100, y: 0 }, 0.5)
  assert.deepEqual(mid, { x: 50, y: 50 })
})

test('a replay gives every day as long as the others, has bots join and leave, and keeps the order', () => {
  const replay = team.replay(TEAM)
  assert.equal(replay.stretches.length, 14)
  assert.equal(replay.length, replay.stretches.length * replay.each)
  assert.ok(replay.length <= 60_000, 'two weeks in under a minute')
  const plays = replay.moments.map((m) => m.play)
  assert.deepEqual(plays, plays.toSorted((a, b) => a - b))
  // Each moment plays within its own day.
  for (const m of replay.moments) assert.equal(Math.floor(m.play / replay.each), Math.floor((m.at - FROM) / DAY), `${m.kind} on its day`)
  assert.deepEqual(replay.moments.filter((m) => m.kind === 'joined').map((m) => m.bot), ['scout'])
  const left = replay.moments.find((m) => m.kind === 'left')
  assert.equal(left.bot, 'old')
  assert.ok(left.at > at(2, 13), 'a deleted bot leaves after the last thing it took part in')
  const day = (d) => team.presentAt(replay, d * replay.each + 1)
  assert.ok(!day(0).here.has('scout') && day(6).here.has('scout'))
  assert.ok(day(0).here.has('old') && !day(1).left.has('old') && day(3).left.has('old'))
  // A bot that did something before the day it says it was made is there from then on.
  const early = { ...TEAM, bots: TEAM.bots.map((b) => (b.id === 'chef' ? { ...b, joined: at(10) } : b)) }
  assert.ok(team.replay(early).first.has('chef') === false && team.presentAt(team.replay(early), 3 * replay.each + replay.each / 2).here.has('chef'))
  // Over a day, the replay goes by the hour.
  const hours = team.replay({ ...TEAM, from: TEAM.to - DAY })
  assert.equal(hours.stretches.length, 24)
})

test('what moves while nothing new happens leaves out deleted bots and half the automation runs', () => {
  const moving = team.pool(TEAM)
  assert.ok(!moving.some((e) => e.kind === 'message' && e.to === 'old'))
  assert.equal(moving.filter((e) => e.kind === 'run').length, 1)
  assert.equal(moving.filter((e) => e.kind === 'mine').length, 3)
})

test('the fun facts say what stands out, and leave out what there is nothing to say about', () => {
  const facts = team.facts(TEAM, team.tally(TEAM.events))
  const by = Object.fromEntries(facts.map((f) => [f.key, f]))
  assert.deepEqual(Object.keys(by), ['friends', 'go-to', 'asks-you', 'curious', 'browser', 'web', 'superpower', 'automation', 'newest'])
  assert.equal(by.friends.title, 'Inbox & Kumi')
  assert.equal(by.friends.detail, '2 messages to each other')
  assert.deepEqual(by['go-to'].faces, [team.YOU, 'kumi'])
  assert.equal(by['go-to'].detail, '2 messages and 1 call from you')
  assert.equal(by['asks-you'].title, 'Chef')
  assert.equal(by.curious.detail, 'asked other bots 1 question')
  assert.equal(by.browser.title, 'Chef')
  assert.equal(by.web.detail, 'searched the web 8 times')
  assert.equal(by.superpower.title, 'Gmail')
  assert.equal(by.superpower.detail, 'used 34 times, mostly by Inbox')
  assert.equal(by.automation.title, 'Morning inbox')
  assert.equal(by.newest.title, 'Scout', 'the newest of the bots still there')
  // A team that only began has little to say.
  const quiet = team.facts({ ...TEAM, events: [], powers: [] }, team.tally([]))
  assert.deepEqual(quiet.map((f) => f.key), ['newest'])
  assert.equal(team.powerName({ power: 'web-pages' }), 'Web pages')
  assert.equal(team.powerName({ power: 'todoist', name: 'Todoist' }), 'Todoist')
})
