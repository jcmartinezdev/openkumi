// An isolated database, with the offline model that echoes exactly what it was shown.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, mock, test } from 'node:test'
import { setImmediate } from 'node:timers/promises'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-briefing-'))
process.env.OPENKUMI_HOME = home
process.env.OPENKUMI_VAULT_KEYS = path.join(home, 'keys')
process.env.OPENKUMI_TELEMETRY = '0'
process.env.OPENKUMI_MOCK = '1'
const { createBot, deleteBot } = await import('../src/bots.ts')
const { DEFAULTS, settings, updateSettings } = await import('../src/settings.ts')
const { getProvider } = await import('../src/providers/index.ts')
const db = await import('../src/db.ts')
const { currentBriefing, due, inputs, makeBriefing, parseReport, startBriefing, stopBriefing } = await import('../src/briefing.ts')
const morning = new Date(2026, 11, 12, 7).getTime()
mock.timers.enable({ apis: ['Date', 'setInterval'], now: morning - 30_000 })
startBriefing()
after(() => {
  stopBriefing()
  mock.timers.reset()
  db.closeDb()
  fs.rmSync(home, { recursive: true, force: true })
})

test('the default runs at 07:00 local time every day, only once even after waking late', () => {
  const clock = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()
  const initial = settings().briefing
  assert.equal(initial.bots, null)
  assert.equal(initial.schedule, 'daily')
  assert.equal(initial.time, '07:00')
  assert.equal(due(initial, 0, clock(12, 6, 59)), false)
  assert.equal(due(initial, 0, clock(12, 7)), true, 'Saturday')
  assert.equal(due(initial, clock(12, 7), clock(12, 17)), false)
  assert.equal(due(initial, clock(12, 7), clock(13, 12)), true)
  const plan = { ...initial, bots: ['kumi'], schedule: 'weekdays', time: '08:00' }
  assert.equal(due(plan, 0, clock(11, 7)), false)
  assert.equal(due(plan, 0, clock(11, 8)), true)
  assert.equal(due(plan, clock(11, 8), clock(11, 11)), false)
  assert.equal(due({ ...plan, time: '10:00' }, clock(11, 8), clock(11, 11)), false, 'moving the time does not run it twice')
  assert.equal(due(plan, clock(11, 8), clock(12, 12)), false)
  assert.equal(due({ ...plan, schedule: 'daily' }, clock(11, 8), clock(12, 12)), true)
  assert.equal(due(plan, clock(11, 8), clock(14, 12)), true)
  for (const patch of [{ bots: [] }, { time: '24:00' }, { topics: ['automations'] }, { schedule: 'hourly' }]) {
    updateSettings({ briefing: { ...plan, ...patch } })
    assert.deepEqual(settings().briefing, DEFAULTS.briefing)
  }
  const custom = { ...plan, bots: null }
  assert.deepEqual(updateSettings({ briefing: custom }).briefing, custom)
  const disabled = updateSettings({ briefing: { ...custom, schedule: 'off' } }).briefing
  assert.equal(due(disabled, 0, clock(11, 12)), false)
  updateSettings({ briefing: initial })
})

const answer = async function* (request) {
  yield { type: 'item', item: { type: 'message', role: 'assistant', text: JSON.stringify({ lines: [{ kind: 'news', item: JSON.parse(request.input).update.item, text: 'Your train is on time.' }] }) } }
}

test('each visible bot reports through its own light model without tools or other bots’ data', async (t) => {
  const provider = getProvider('codex')
  t.mock.method(provider, 'info', () => ({ id: 'codex', connected: true }))
  t.mock.method(provider, 'models', async () => [
    { id: 'default', name: 'Large' },
    { id: 'older-mini', name: 'Mini', older: true },
    { id: 'current-mini', name: 'Mini' },
  ])
  const turn = t.mock.method(provider, 'turn', answer)
  const add = async (name, text) => {
    const bot = await createBot({ name, provider: 'codex', model: 'large', look: { creature: 'cat', color: 'sky' } })
    const thread = db.createThread({ botId: bot.id })
    const item = db.addItem(thread.id, { type: 'message', role: 'assistant', text })
    db.updateThread(thread.id, { told: item.id })
    return bot
  }
  const main = await add('Assistant', 'Check the itinerary')
  const travel = await add('Travel', 'The train is on time')
  const hidden = await add('Private', 'Hidden note')
  updateSettings({ hiddenBots: [hidden.id] })
  mock.timers.tick(29_999)
  assert.equal(turn.mock.callCount(), 0)
  mock.timers.tick(1)
  await setImmediate()
  assert.equal(currentBriefing().status, 'ready')
  assert.equal(db.readBriefing().scheduled, morning)
  mock.timers.tick(30_000)
  await setImmediate()
  assert.equal(turn.mock.callCount(), 2)
  const [request] = turn.mock.calls[0].arguments
  assert.equal(request.model, 'current-mini')
  assert.equal(request.session, null)
  assert.equal(request.toolsUrl, '')
  assert.equal(request.webSearch, false)
  assert.deepEqual(turn.mock.calls.map(c => JSON.parse(c.arguments[0].input).update.bot).sort(), ['Assistant', 'Travel'])
  assert.ok(turn.mock.calls.every(c => !c.arguments[0].input.includes('Hidden note')))
  assert.ok(!request.input.includes('The train') || !request.input.includes('itinerary'))
  await makeBriefing()
  assert.equal(turn.mock.callCount(), 2, 'unchanged contributions are reused')
  updateSettings({ language: 'en' })
  assert.equal(currentBriefing()?.status, 'ready', 'the first client announcing its language keeps the morning summary')
  const { moveBot } = await import('../src/move.ts')
  const moved = await moveBot(travel.id, 'trains')
  assert.deepEqual(db.readBriefing().summary.sources.map(s => s.botId), [main.id], 'a move drops only the renamed bot')
  deleteBot(hidden.id)
  assert.deepEqual(settings().briefing, DEFAULTS.briefing)
  deleteBot(moved.id)
  deleteBot(main.id)
})

test('a late connection gets two retries, and a manual summary spanning 07:00 counts for the day', async (t) => {
  const provider = getProvider('codex')
  t.mock.method(provider, 'models', async () => [])
  const turn = t.mock.method(provider, 'turn', answer)
  let online = false
  const info = t.mock.method(provider, 'info', () => ({ id: 'codex', connected: online }))
  const bot = await createBot({ name: 'News', provider: 'codex', look: { creature: 'cat', color: 'sky' } })
  const thread = db.createThread({ botId: bot.id })
  const beforeSeven = (day) => {
    mock.timers.setTime(new Date(2026, 11, day, 6, 59, 30).getTime())
    mock.timers.tick(0)
    const item = db.addItem(thread.id, { type: 'message', role: 'assistant', text: 'Ready to review' })
    db.updateThread(thread.id, { told: item.id })
    info.mock.resetCalls()
  }
  beforeSeven(13)
  mock.timers.tick(30_000)
  await setImmediate()
  mock.timers.tick(30_000)
  assert.equal(currentBriefing().status, 'failed')
  assert.equal(db.readBriefing().retry.count, 1)
  assert.equal(info.mock.callCount(), 1)
  mock.timers.tick(30_000)
  await setImmediate()
  assert.equal(info.mock.callCount(), 2)
  mock.timers.tick(600_000)
  await setImmediate()
  assert.equal(info.mock.callCount(), 3, 'stop after the third failure')
  assert.equal(db.readBriefing().retry, undefined)

  beforeSeven(14)
  mock.timers.tick(30_000)
  await setImmediate()
  online = true
  mock.timers.tick(60_000)
  await setImmediate()
  assert.equal(currentBriefing().status, 'ready')
  assert.equal(db.readBriefing().retry, undefined)
  updateSettings({ briefing: { ...DEFAULTS.briefing, time: '08:00' } })
  assert.equal(currentBriefing().status, 'ready', 'changing just the time keeps the summary')
  updateSettings({ briefing: DEFAULTS.briefing })

  beforeSeven(15)
  const manual = makeBriefing()
  mock.timers.tick(30_000)
  await manual
  mock.timers.tick(30_000)
  assert.equal(currentBriefing().status, 'ready')
  assert.equal(turn.mock.callCount(), 2, 'one successful retry and one manual summary')

  updateSettings({ briefing: { ...DEFAULTS.briefing, time: '00:00' } })
  mock.timers.setTime(new Date(2026, 11, 15, 23, 59, 50).getTime())
  const late = makeBriefing()
  mock.timers.setTime(new Date(2026, 11, 16, 0, 0, 5).getTime())
  await late
  assert.equal(due(settings().briefing, db.readBriefing().scheduled, Date.now()), true, 'yesterday cannot use up today’s run')

  const deadline = new AbortController()
  t.mock.method(AbortSignal, 'timeout', () => deadline.signal)
  turn.mock.mockImplementation(async function* () {
    yield { type: 'text_delta', delta: 'Incomplete response' }
    deadline.abort()
  })
  await makeBriefing()
  assert.equal(currentBriefing().status, 'failed')
  assert.equal(db.readBriefing().retry.count, 1)
  updateSettings({ briefing: DEFAULTS.briefing })
  deleteBot(bot.id)
})

test('a summary uses only chosen, visible previews, links to the original and clears on redaction or resolution', async () => {
  mock.timers.setTime(new Date(2026, 11, 17, 7).getTime())
  const bot = (name) => createBot({ name, provider: 'mock', look: { creature: 'cat', color: 'sky' } })
  const main = await bot('Kumi')
  mock.timers.tick(1) // The oldest bot is the main assistant, which cannot be hidden.
  const work = await bot('Scout')
  const quiet = await bot('Hidden')
  const reply = (who, text) => {
    const thread = db.mainThread(who.id) ?? db.createThread({ botId: who.id })
    const item = db.addItem(thread.id, { type: 'message', role: 'assistant', text })
    db.updateThread(thread.id, { told: item.id })
    return item
  }
  reply(main, 'Unselected')
  reply(quiet, 'Invisible')
  const item = reply(work, 'Train at 13:15')
  const plan = { ...DEFAULTS.briefing, focus: 'travel', bots: [work.id, quiet.id], schedule: 'daily', time: '00:00' }
  updateSettings({ hiddenBots: [quiet.id], briefing: plan })
  const now = Date.now()
  assert.equal(db.mainThread(work.id).lastAt, item.createdAt)
  assert.equal(inputs(now + 86_400_001).updates.length, 0)
  const pending = makeBriefing(now)
  assert.equal(currentBriefing().status, 'working')
  await makeBriefing(now + 100)
  await pending
  const summary = currentBriefing()
  assert.equal(summary.at, now)
  assert.equal(summary.status, 'ready')
  assert.match(summary.text, /Train at 13:15/)
  assert.match(summary.text, /travel/)
  assert.doesNotMatch(summary.text, /Invisible|Unselected/)
  assert.equal(summary.sources[0].item, item.id)
  assert.equal(db.readBriefing().scheduled, now)
  assert.equal(db.mainThread(work.id).readTo ?? 0, 0)
  const restored = await import('../src/briefing.ts?matching')
  assert.deepEqual(restored.currentBriefing(), db.readBriefing().summary)
  db.changeItem(item.id, { type: 'message', role: 'assistant', text: 'Redacted' })
  assert.equal(currentBriefing(), null)
  assert.equal(db.readBriefing().summary, null)
  assert.equal(db.readBriefing().retry, undefined)

  db.markThread(item.threadId, { flag: { kind: 'answer', item: item.id, reason: 'Confirm seat?', at: now - 90_000_000 } })
  assert.equal(inputs(now + 86_400_001).updates[0].update.text, 'Confirm seat?')
  await makeBriefing()
  assert.match(currentBriefing().text, /Confirm seat/)
  assert.equal(currentBriefing().sources[0].item, 0, 'go to the live question')
  db.markThread(item.threadId, { flag: null })
  assert.equal(currentBriefing().sources[0].answered, true)
  assert.equal(currentBriefing().text, '')
  const inFlight = makeBriefing()
  updateSettings({ briefing: { ...plan, bots: [quiet.id] } })
  await inFlight
  assert.equal(currentBriefing(), null)
  await makeBriefing()
  assert.equal(currentBriefing().status, 'empty')
  deleteBot(quiet.id)
  assert.equal(settings().briefing.schedule, 'off')
  assert.deepEqual(settings().briefing.bots, [])
})

test('a summary restored after an offline focus edit is discarded without running twice', async () => {
  mock.timers.setTime(new Date(2026, 11, 18, 8).getTime())
  const bot = await createBot({ name: 'Trips', provider: 'mock', look: { creature: 'cat', color: 'sky' } })
  const thread = db.createThread({ botId: bot.id })
  const item = db.addItem(thread.id, { type: 'message', role: 'assistant', text: 'Gate 4' })
  db.updateThread(thread.id, { told: item.id })
  const plan = { ...DEFAULTS.briefing, bots: [bot.id] }
  updateSettings({ briefing: plan })
  await makeBriefing()
  const saved = db.readBriefing()
  assert.equal(saved.summary.status, 'ready')
  updateSettings({ briefing: { ...plan, focus: 'work' } })
  db.saveBriefing(saved) // The old database with the new settings, as on restart.
  const restored = await import('../src/briefing.ts?changed')
  assert.equal(restored.currentBriefing(), null)
  assert.equal(db.readBriefing().scheduled, saved.scheduled)
})

test('a report cannot invent a source, an invalid date or an action', () => {
  const event = { item: 1, kind: 'event', day: '2026-12-09', time: '09:30', text: 'Train' }
  const reply = JSON.stringify({ lines: [
    { ...event, item: 2 }, { ...event, day: '2026-02-30' }, { ...event, time: '25:30' },
    { ...event, kind: 'complete' }, { ...event, ticket: 'pretend' },
  ] })
  assert.deepEqual(parseReport(reply, new Set([1]), true), [event])
  assert.throws(() => parseReport(reply, new Set([1]), false), /No valid/)
})

test('answering a question keeps commitments sourced from notes', async (t) => {
  const provider = getProvider('codex')
  t.mock.method(provider, 'info', () => ({ id: 'codex', connected: true }))
  t.mock.method(provider, 'models', async () => [])
  const task = { item: 0, kind: 'task', day: '2026-12-18', text: 'Return library books' }
  t.mock.method(provider, 'turn', async function* () {
    const lines = [{ item: 0, kind: 'needs', text: 'Confirm lunch?' }, task]
    yield { type: 'item', item: { type: 'message', role: 'assistant', text: JSON.stringify({ lines }) } }
  })
  const bot = await createBot({ name: 'Library', provider: 'codex', look: { creature: 'cat', color: 'sky' } })
  const thread = db.createThread({ botId: bot.id })
  const item = db.addItem(thread.id, { type: 'message', role: 'assistant', text: 'Confirm lunch?' })
  db.markThread(thread.id, { flag: { kind: 'answer', item: item.id, reason: 'Confirm lunch?', at: Date.now() } })
  updateSettings({ briefing: { ...DEFAULTS.briefing, team: true, schedule: 'off', bots: [bot.id] } })
  await makeBriefing()
  assert.equal(currentBriefing().sources[0].lines.length, 2)
  db.markThread(thread.id, { flag: null })
  assert.deepEqual(currentBriefing().sources[0].lines, [task])
})

test('one unavailable bot does not block the rest and the last briefing remains overnight', async (t) => {
  const provider = getProvider('codex')
  t.mock.method(provider, 'info', () => ({ id: 'codex', connected: false }))
  const bots = []
  for (const [name, provider] of [['School', 'mock'], ['Team', 'codex']]) {
    const bot = await createBot({ name, provider, look: { creature: 'cat', color: 'sky' } })
    const thread = db.createThread({ botId: bot.id })
    db.addItem(thread.id, { type: 'message', role: 'user', source: 'user', text: 'Check the plan' })
    const item = db.addItem(thread.id, { type: 'message', role: 'assistant', text: name + ' update' })
    db.updateThread(thread.id, { told: item.id })
    bots.push(bot.id)
  }
  updateSettings({ briefing: { ...DEFAULTS.briefing, team: true, schedule: 'off', bots } })
  await makeBriefing()
  const result = currentBriefing()
  assert.equal(result.status, 'ready')
  assert.match(result.text, /School update/)
  assert.doesNotMatch(result.text, /Team update/)
  assert.equal(result.sources.find(s => s.botId === bots[1]).failed, true)
  mock.timers.setTime(new Date(2026, 11, 19, 0, 0).getTime())
  mock.timers.tick(30_000)
  assert.deepEqual(currentBriefing(), result)
})
