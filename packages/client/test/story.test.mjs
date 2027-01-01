// The phone's story of a month with your bots (src/story.ts): which month it tells, what is cut out
// of what the server sends, and what is left out when it would not be so, or there is too little.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'

// Bundled without the store it fetches through, which keeps a connection going (as in team.test.mjs).
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-story-'))
const noStore = {
  name: 'no-store',
  setup(bundling) {
    bundling.onResolve({ filter: /^\.\/store$/ }, () => ({ path: 'store', namespace: 'left-out' }))
    bundling.onLoad({ filter: /.*/, namespace: 'left-out' }, () => ({ contents: 'export const api = () => {}; export const useStore = () => {}; export class ApiError extends Error {}', loader: 'js' }))
  },
}
let story
before(async () => {
  const bundle = path.join(out, 'story.mjs')
  await build({ entryPoints: [path.join(import.meta.dirname, '../src/story.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning', plugins: [noStore] })
  story = await import(bundle)
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

const HOUR = 3600e3
const look = { creature: 'blob', color: 'sky', hat: 'none', extra: 'none', clothes: 'navy' }
const dec = (day, hour = 12, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()
const LONG_AGO = new Date(2026, 9, 1).getTime()
const bot = (id, joined = LONG_AGO, gone) => ({ id, name: id, emoji: '🤖', look, joined, ...(gone ? { gone } : {}) })
const many = (n, event) => Array.from({ length: n }, (_, i) => event(i))

/** A December with something for every page, in a team of four; Scout joined on the 10th. */
const events = [
  ...many(12, (i) => ({ at: dec(i + 1, 9, 10), kind: 'mine', to: 'kumi' })),
  ...many(3, (i) => ({ at: dec(i + 1, 20), kind: 'mine', to: 'chef' })),
  { at: dec(3, 9, 30), kind: 'call', bot: 'kumi' },
  ...many(4, (i) => ({ at: dec(14, 10 + i), kind: 'message', from: 'kumi', to: 'scout', ask: true })),
  ...many(4, (i) => ({ at: dec(14, 10 + i, 30), kind: 'message', from: 'scout', to: 'kumi', ask: false })),
  { at: dec(15), kind: 'message', from: 'chef', to: 'scout', ask: true },
  ...many(6, (i) => ({ at: dec(20 + i, 6), kind: 'run', bot: 'inbox', title: 'Morning inbox' })),
  { at: dec(21, 7), kind: 'run', bot: 'chef', title: 'Dinner' },
  { at: dec(22), kind: 'helper', bot: 'kumi' },
].sort((a, b) => a.at - b.at)
const bots = [bot('kumi'), bot('inbox'), bot('chef'), bot('scout', dec(10))]
const powers = [{ bot: 'inbox', power: 'gmail', name: 'Gmail', uses: 30 }, { bot: 'kumi', power: 'gmail', name: 'Gmail', uses: 10 }, { bot: 'chef', power: 'notion', name: 'Notion', uses: 12 }, { bot: 'kumi', power: 'browser', uses: 90 }]
const NOW = new Date(2027, 0, 5, 15).getTime()
const since = { from: dec(1, 0), to: NOW, bots, events, powers }
const lately = { from: new Date(2027, 0, 1).getTime(), to: NOW, bots, events: [], powers: [{ bot: 'inbox', power: 'gmail', name: 'Gmail', uses: 7 }] }
const used = (at, model, tokens) => ({ at, botId: 'kumi', provider: 'claude', model, input: tokens - 10, cached: 0, output: 10, cost: 1 })
const usage = { step: 'day', starts: ['2026-12-30', '2026-12-31', '2027-01-01'], rows: [used(0, 'opus', 700), used(1, 'sonnet', 300), used(2, 'sonnet', 9000)], since: LONG_AGO, pricedAt: null }
const told = { since, lately, usage }
const page = (s, kind) => s.pages.find((p) => p.kind === kind)

test('months and days are those of this device’s calendar', () => {
  const december = story.monthAt(NOW, 1)
  assert.deepEqual([december.key, december.start, december.end, december.days], ['2026-12', dec(1, 0), new Date(2027, 0, 1).getTime(), 31])
  assert.equal(story.monthAt(new Date(2027, 2, 31).getTime(), 1).days, 28, 'the month before, from a day it does not have')
  assert.equal(story.daysSince(dec(1, 0), dec(1, 23)), 1)
  assert.equal(story.daysSince(dec(1, 0), NOW), 36)
  // Over both changes of the clocks, wherever this runs.
  assert.equal(story.daysSince(new Date(2026, 0, 1).getTime(), new Date(2026, 11, 31, 1).getTime()), 365)
})

test('the month that is over is told, a page for each thing there is enough of', () => {
  const s = story.storyOf(told, NOW)
  assert.equal(s.month.key, '2026-12')
  assert.equal(s.soFar, false)
  assert.equal(s.began, null)
  assert.deepEqual(s.pages.map((p) => p.kind), ['cover', 'most', 'asked', 'runs', 'hour', 'day', 'power', 'joined', 'model'])
  assert.deepEqual(page(s, 'cover').bots, ['kumi', 'inbox', 'scout', 'chef'], 'the busiest first')
  assert.deepEqual(page(s, 'most').top, { id: 'kumi', count: 17 }, '12 messages, a call and 4 answers')
  const asked = page(s, 'asked')
  assert.deepEqual([asked.from, asked.to, asked.count, asked.all.length], ['kumi', 'scout', 4, 2])
  const runs = page(s, 'runs')
  assert.deepEqual([runs.count, runs.days.length, runs.days[19], runs.days[20], runs.top], [7, 31, 1, 2, { id: 'inbox', count: 6 }])
  const hour = page(s, 'hour')
  assert.deepEqual([hour.hour, hour.count, hour.hours[20]], [9, 13, 3])
  const day = page(s, 'day')
  assert.deepEqual([new Date(day.at).getDate(), day.count, day.days[21]], [14, 8, 1], 'a subagent sent out is not counted as something between you')
  assert.deepEqual(page(s, 'joined').bots, [{ id: 'scout', at: dec(10) }])
  assert.deepEqual(s.totals, { bots: 4, mine: 15, messages: 9, runs: 7 })
})

test('a superpower’s uses are those of the month alone', () => {
  const power = page(story.storyOf(told, NOW), 'power')
  assert.deepEqual([power.id, power.name, power.count, power.atLeast], ['gmail', 'Gmail', 33, false], 'less those since the month ended, and the browser is none')
  assert.deepEqual(power.all.map((p) => p.count), [33, 12])
  // On the 1st the server counts 24 hours back: some of December's are taken off with January's.
  const first = new Date(2027, 0, 1, 15).getTime()
  const day = { ...lately, from: first - 24 * HOUR }
  assert.deepEqual({ ...page(story.storyOf({ ...told, lately: day }, first), 'power'), all: 0 }, { kind: 'power', id: 'gmail', name: 'Gmail', count: 33, atLeast: true, all: 0 })
  // Another may have been used as often, then: nothing is said.
  const close = { ...since, powers: [...powers, { bot: 'kumi', power: 'linear', name: 'Linear', uses: 35 }] }
  assert.equal(page(story.storyOf({ ...told, since: close, lately: day }, first), 'power'), undefined)
  // Days that do not begin with the month (a computer in another time zone) cannot be told apart.
  assert.equal(page(story.storyOf({ ...told, since: { ...since, from: since.from - 24 * HOUR } }, NOW), 'power'), undefined)
  assert.equal(page(story.storyOf({ ...told, lately: { ...lately, from: lately.from + HOUR } }, NOW), 'power'), undefined)
})

test('the models are shares of the month’s tokens, and say nothing when there is one or the counting began later', () => {
  const model = page(story.storyOf(told, NOW), 'model')
  assert.deepEqual([model.top.model, model.share, model.all.map((m) => m.share)], ['opus', 70, [70, 30]])
  assert.equal(page(story.storyOf({ ...told, usage: { ...usage, rows: usage.rows.slice(0, 1) } }, NOW), 'model'), undefined)
  assert.equal(page(story.storyOf({ ...told, usage: { ...usage, since: dec(9) } }, NOW), 'model'), undefined)
  assert.equal(page(story.storyOf({ ...told, usage: null }, NOW), 'model'), undefined)
  assert.equal(page(story.storyOf({ ...told, usage: { ...usage, rows: [used(0, 'default', 700), used(1, 'sonnet', 300)] } }, NOW), 'model'), undefined)
  assert.equal(page(story.storyOf({ ...told, since: { ...since, from: since.from - 6 * HOUR } }, NOW), 'model'), undefined, 'the computer’s month began six hours before the phone’s')
  const most = page(story.storyOf({ ...told, usage: { ...usage, rows: [used(0, 'opus', 99_800), used(1, 'sonnet', 200)] } }, NOW), 'model')
  assert.deepEqual([most.share, most.all[0].share], [99, 99])
})

test('two in the first place, and nobody is said to be first', () => {
  const even = [...events, ...many(6, (i) => ({ at: dec(20 + i, 7), kind: 'run', bot: 'chef', title: 'Dinner' })), ...many(3, (i) => ({ at: dec(16, 9 + i), kind: 'message', from: 'chef', to: 'scout', ask: true }))].sort((a, b) => a.at - b.at)
  const s = story.storyOf({ ...told, since: { ...since, events: even } }, NOW)
  assert.equal(page(s, 'asked'), undefined, 'Kumi and Chef asked Scout as often')
  assert.equal(page(s, 'runs').top.id, 'chef')
})

test('with too little to tell there is no story', () => {
  const alone = { ...since, bots: [bot('kumi')], events: events.filter((e) => e.kind === 'mine' && e.to === 'kumi'), powers: [] }
  assert.equal(story.storyOf({ since: alone, lately, usage: null }, NOW), null, 'a dozen messages to one bot')
  assert.equal(story.storyOf({ since: { ...since, events: [] }, lately, usage }, NOW), null)
})

test('this month is told so far when the last has too little, once it has gone on for a week', () => {
  // All of it happened in the month under way.
  const later = (now) => story.storyOf({ since: { ...since, from: new Date(2026, 10, 1).getTime() }, lately: { ...since }, usage }, now)
  const s = later(dec(28))
  assert.deepEqual([s.month.key, s.soFar, page(s, 'power').count], ['2026-12', true, 40])
  assert.equal(later(dec(6)), null)
})

test('who began partway through a month is told from when', () => {
  const new12 = [bot('kumi', dec(9, 8)), bot('chef', dec(9, 9)), bot('scout', dec(10))]
  const mine = events.filter((e) => e.at >= dec(9, 8))
  const begun = { since: { ...since, bots: new12, events: [...mine, ...many(12, (i) => ({ at: dec(10 + i, 9, 40), kind: 'mine', to: 'kumi' }))].sort((a, b) => a.at - b.at) }, lately, usage: { ...usage, since: dec(9, 9) } }
  const s = story.storyOf(begun, NOW)
  assert.equal(s.began, dec(9, 8))
  assert.deepEqual(page(s, 'joined').bots.map((b) => b.id), ['chef', 'scout'], 'the first bot is who the others joined')
  assert.ok(page(s, 'model'), 'the counting began when it all did')
})

test('a bot made again after it was first at work did not join then', () => {
  const again = { ...since, bots: [bot('kumi'), bot('inbox', dec(28)), bot('chef'), bot('scout', dec(10))] }
  assert.deepEqual(page(story.storyOf({ ...told, since: again }, NOW), 'joined').bots.map((b) => b.id), ['scout'])
})

test('a month is pointed at for the first week of the next', () => {
  const s = story.storyOf(told, NOW)
  assert.equal(story.isNews(s, NOW), true)
  assert.equal(story.isNews(s, new Date(2027, 0, 8, 1).getTime()), false)
})
