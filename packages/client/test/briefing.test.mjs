// Briefing data uses the apps' actual store selectors and attention rules, without opening a connection.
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
const { assemble, dailyUpdates, dailyRuns, runMarks, hasBriefingInput, follow, receive, stateNow } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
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

test('the computer’s line has the runs of the day it shows, and keeps the others Today lists beside it', () => {
  const at = (h, m = 0, d = 9) => new Date(2026, 11, d, h, m).getTime()
  const automations = [
    { botId: 'Kumi', id: 'brief', enabled: true, lastRunAt: at(7), lastStatus: 'completed', nextRunAt: at(7, 0, 10), updatedAt: at(7) },
    { botId: 'Scout', id: 'sweep', enabled: true, lastRunAt: null, lastStatus: null, nextRunAt: at(13), updatedAt: before },
    { botId: 'Mint', id: 'bank', enabled: true, lastRunAt: at(23, 0, 8), lastStatus: 'failed', nextRunAt: at(23), updatedAt: at(23, 0, 8) },
    { botId: 'Work', id: 'busy', enabled: true, lastRunAt: at(7, 55), lastStatus: 'running', nextRunAt: at(7, 55, 10), updatedAt: at(7, 55) },
    { botId: 'Kumi', id: 'private', onHome: false, enabled: true, lastRunAt: at(7), lastStatus: 'completed', nextRunAt: at(12), updatedAt: at(7) },
    { botId: 'Scout', id: 'halted', enabled: false, lastRunAt: at(6, 30), lastStatus: 'stopped', nextRunAt: null, updatedAt: at(6, 31) },
    { botId: 'Work', id: 'broken', enabled: true, lastRunAt: null, lastStatus: 'failed', nextRunAt: null, updatedAt: at(7, 40) },
  ]
  const today = '2026-12-09', tomorrow = '2026-12-10'
  const ids = (marks) => marks.map(({ automation, state, time }) => [automation.id, state, time])
  const day = runMarks(bots, automations, plan, now, { wanted: today, today })
  assert.deepEqual(ids(day.on), [['halted', 'stopped', '06:30'], ['brief', 'done', '07:00'], ['busy', 'running', '07:55'], ['sweep', 'next', '13:00'], ['bank', 'next', '23:00']])
  assert.equal(day.on[0].when, 'Stopped')
  // Yesterday's failure is not on today's line, but still listed beside it, and so is one that never started.
  assert.deepEqual(ids(day.off), [['bank', 'failed', '23:00'], ['broken', 'failed', '07:40']])
  assert.deepEqual(day.off.map((m) => m.when), ['Failed', 'Failed'])
  // In the evening the line is tomorrow's: tonight's runs, and the one still going, are kept beside it.
  const evening = runMarks(bots, automations, plan, at(21), { wanted: tomorrow, today })
  assert.deepEqual(ids(evening.on), [['brief', 'next', '07:00'], ['busy', 'next', '07:55']])
  assert.deepEqual(ids(evening.off), [['bank', 'failed', '23:00'], ['broken', 'failed', '07:40'], ['busy', 'running', '07:55'], ['bank', 'next', '23:00']])
  // Tonight's says so, so it is not taken for one of tomorrow's, in the time of the computer the bots run on.
  assert.equal(evening.off.at(-1).when, 'today 23:00')
  const utc = [{ botId: 'Kumi', id: 'late', enabled: true, lastRunAt: null, lastStatus: null, nextRunAt: Date.UTC(2026, 11, 9, 23), updatedAt: before }]
  const there = runMarks(bots, utc, plan, Date.UTC(2026, 11, 9, 20), { wanted: tomorrow, today, zone: 'UTC' })
  assert.deepEqual(there.off.map(({ time, when }) => [time, when]), [['23:00', 'today 23:00']])
  assert.deepEqual(runMarks(bots, automations, { ...plan, topics: ['attention'] }, now, { wanted: today, today }), { on: [], off: [] })
})

test('Today previews two remaining events and two priority tasks, keeping distinct records and filtering copies from chats', () => {
  const day = '2026-12-09', tomorrow = '2026-12-10'
  const sources = [
    { key: 'cal', service: 'apple-calendar', botId: 'Scout', name: 'Work' },
    { key: 'list', service: 'todoist', botId: 'Mint' },
  ]
  const events = ['08:00', '10:00', '12:00', '13:00', '15:00', '17:00'].map(time => ({ time, day, title: 'Call', source: 'cal' }))
  const tasks = Array.from({ length: 12 }, (_, i) => ({ day, identity: String(i), title: 'Call Sam', source: 'list', priority: i === 9 ? 1 : 4 }))
  const agenda = { sources, items: [...events, ...tasks, tasks[0], { ...events[0], day: tomorrow }] }
  const summary = { at: now, sources: [{ botId: 'Scout', item: 1, threadId: 'scout', lines: [
    { kind: 'event', text: 'Call', item: 1, day, time: '10:00' },
    { kind: 'task', text: 'Call Sam!', item: 1, day },
    { kind: 'task', text: 'Print tickets', item: 1, day: tomorrow },
  ] }] }
  const view = assemble(bots, [], summary, plan, agenda, day, tomorrow, '09:00')
  assert.equal(view.counts, '5 events · 12 to-dos')
  assert.equal(view.events.length, 6)
  assert.equal(view.nowLine, true)
  assert.deepEqual(view.preview.map(e => e.time ?? e.identity), ['10:00', '12:00', '9', '0'])
  const evening = assemble(bots, [], summary, plan, agenda, day, tomorrow, '18:00')
  assert.equal(evening.carry.length, 12)
  assert.deepEqual(evening.preview.map(e => e.title), ['Call', 'Print tickets'])
  const limited = assemble(bots, [], summary, { ...plan, tomorrow: false, excluded: ['cal'], chatTasks: false }, agenda, day, tomorrow, '18:00')
  assert.equal(limited.events.length, 0)
  assert.equal(limited.tasks.length, 12)
})

test('overlapping busy times and previews from a server without structured replies stay visible', () => {
  const day = '2026-12-09'
  const agenda = {
    sources: [{ key: 'cal', service: 'google-calendar', botId: 'Scout', name: 'Work' }],
    items: ['10:00', '11:30'].map(end => ({ source: 'cal', title: '', time: '09:00', end, day })),
  }
  const row = { bot: bots[0], kind: 'new', item: 3, at: now, threadId: 'scout', text: 'Coach 2' }
  const previous = { at: now, text: 'Coach 2', sources: [{ botId: 'Scout', item: 3, threadId: 'scout' }] }
  const view = assemble(bots, [row], previous, plan, agenda, day, '2026-12-10', '10:15')
  assert.equal(view.events.length, 2)
  assert.deepEqual(view.preview.map(e => e.end), ['11:30'])
  assert.deepEqual(view.news.map(p => p.text), ['Coach 2'])
})

test('new replies sit above older bullets and live requests replace stale questions', () => {
  const summary = { at: now, sources: [
    { botId: 'Scout', item: 1, threadId: 'scout', lines: [{ kind: 'news', item: 1, text: 'Train on time' }] },
    { botId: 'Mint', item: 0, threadId: 'mint', flagAt: now, lines: [{ kind: 'needs', item: 0, text: 'Old request' }] },
    { botId: 'Work', item: 0, threadId: 'work', answered: true, lines: [] },
  ] }
  const rows = [
    { bot: bots[0], kind: 'new', item: 3, at: now + 1, threadId: 'scout', text: 'Coach 2' },
    { bot: bots[1], kind: 'needs', item: 0, at: now + 2, threadId: 'mint', text: 'New request' },
  ]
  const { news, since, needs } = assemble(bots, rows, summary, plan, undefined, '2026-12-09', '2026-12-10', '13:00')
  assert.deepEqual(news.map(p => p.text), ['Train on time'])
  assert.deepEqual(since.map(p => p.text), ['Coach 2'])
  assert.deepEqual(needs.map(p => p.text), ['New request', 'Answered'])
})
