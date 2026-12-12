// Dashboard data uses the apps' actual store selectors and attention rules, without opening a connection.
import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import { build } from 'esbuild'

const bundle = await build({
  stdin: {
    contents: "export * from './briefing.ts'; export { follow, receive, stateNow } from './store.ts'",
    resolveDir: path.join(import.meta.dirname, '../src'),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
  // The store normally keeps the connection alive with two repeating timers.
  banner: { js: 'const setInterval = () => {}' },
})
const { dailyUpdates, dailyRuns, overview, hasBriefingInput, follow, receive, stateNow } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const now = new Date(2026, 11, 9, 8).getTime()
const before = now - 86_400_001
const bots = ['Scout', 'Mint', 'Kumi', 'Work'].map((id) => ({ id, name: id }))
const plan = { bots: null, topics: ['attention', 'replies', 'automations'] }
const thread = (botId, fields) => ({ id: 'chat-' + botId, botId, updatedAt: now, ...fields })

test('leaving a server clears its private summary before another copy can be shown', () => {
  const summary = { status: 'ready', at: now, text: 'Private', sources: [] }
  receive({ type: 'events', epoch: 0, events: [{ type: 'briefing', summary }] })
  assert.equal(stateNow().briefing, summary)
  follow(null)
  assert.equal(stateNow().briefing, null)
})

test('a held message takes priority in the list without hiding an eligible reply from Summarize now', () => {
  const reply = thread('Scout', { held: true, told: 12, lastAt: now, last: 'Board at gate 4.' })
  const standing = { threads: [reply], browsers: {}, queue: [{ threadId: reply.id }] }
  assert.equal(dailyUpdates(bots, standing, plan, now)[0].item, 0)
  const replies = { ...plan, topics: ['replies'] }
  assert.equal(hasBriefingInput(bots, [reply], replies, now), true)
  assert.equal(hasBriefingInput(bots, [reply], { ...plan, bots: ['Mint'] }, now), false)
  assert.equal(hasBriefingInput(bots.slice(1), [reply], plan, now), false)
  assert.equal(hasBriefingInput(bots, [{ ...reply, lastAt: before }], plan, now), false)
  assert.equal(hasBriefingInput(bots, [{ ...reply, flag: { kind: 'answer' } }], replies, now), false)
})

test('what needs a decision comes first, even if it is old, and a newer thread change never revives a stale reply', () => {
  const standing = { browsers: {}, queue: [], threads: [
    thread('Scout', { told: 12, readTo: 10, lastAt: now, last: 'Your flight lands at 15:10.' }),
    thread('Mint', { told: 15, lastAt: before, last: 'Old' }),
    thread('Kumi', { flag: { kind: 'answer', at: before, approval: 'mail', reason: 'Send this message?' } }),
    thread('Work', { flag: { kind: 'read', at: now, item: 19, reason: 'The review moved.' } }),
  ] }
  const rows = dailyUpdates(bots, standing, plan, now)
  assert.deepEqual(rows.map(({ bot, kind, item }) => [bot.id, kind, item]), [['Kumi', 'needs', 0], ['Work', 'read', 19], ['Scout', 'new', 12]])
  assert.equal(overview(rows), 'Kumi needs you. 2 updates from your bots.')
  assert.equal(overview([rows[0], rows[2]]), 'Kumi needs you. Scout has an update.')
  assert.equal(rows[0].action, 'Review request')
  assert.equal(standing.threads[0].readTo, 10)
  assert.deepEqual(dailyUpdates(bots, standing, { ...plan, topics: ['replies'] }, now), [rows[2]])
  assert.deepEqual(dailyUpdates(bots, standing, { ...plan, bots: ['Work'] }, now), [rows[1]])
  assert.deepEqual(dailyUpdates(bots, standing, { ...plan, bots: [] }, now), [])
})

test('today respects each automation’s home setting, sorts trouble first and excludes tomorrow', () => {
  const runs = [
    { botId: 'Scout', id: 'train', enabled: true, nextRunAt: now + 60_000 },
    { botId: 'Kumi', id: 'private', onHome: false, lastStatus: 'failed', updatedAt: now },
    { botId: 'Kumi', id: 'later', enabled: true, nextRunAt: new Date(now).setHours(24, 0, 0, 0) },
    { botId: 'Mint', id: 'missed', lastStatus: 'missed', updatedAt: now },
    { botId: 'Work', id: 'old', lastStatus: 'failed', updatedAt: before },
    { botId: 'Work', id: 'current', lastStatus: 'running' },
  ]
  const ids = (choices) => dailyRuns(bots, runs, choices, now).map(({ automation }) => automation.id)
  assert.deepEqual(ids(plan), ['missed', 'current', 'train'])
  assert.deepEqual(ids({ ...plan, bots: ['Scout'] }), ['train'])
  assert.deepEqual(ids({ ...plan, topics: ['attention'] }), [])
})
