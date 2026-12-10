// Automations in words (src/automations.ts): what starts one, and for one that repeats only between
// two times, when it runs and what is wrong with hours the server would refuse. When the server
// runs them is tested in its own tests.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'

// Bundled as the apps bundle it, but without the store, which keeps a connection going that nothing here needs.
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-automations-'))
const noStore = {
  name: 'no-store',
  setup(bundling) {
    bundling.onResolve({ filter: /^\.\/store$/ }, () => ({ path: 'store', namespace: 'left-out' }))
    bundling.onLoad({ filter: /.*/, namespace: 'left-out' }, () => ({ contents: 'export const api = () => {}; export const useStore = () => {}', loader: 'js' }))
  },
}
let automations
before(async () => {
  const bundle = path.join(out, 'automations.mjs')
  await build({ entryPoints: [path.join(import.meta.dirname, '../src/automations.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning', plugins: [noStore] })
  automations = await import(bundle)
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

const hours = (minutes, from, until, days = []) => ({ type: 'interval', minutes, between: { from, until, days } })

test('every so often between two times is said with how often first, and the days before it in the style of a time of day', () => {
  const { scheduleLabel, triggerLabel, localZone } = automations
  assert.equal(scheduleLabel(hours(360, '07:00', '21:00')), 'Every 6 hours, 07:00–21:00')
  assert.equal(scheduleLabel(hours(30, '09:00', '18:00', [1, 2, 3, 4, 5])), 'Weekdays, every 30 minutes, 09:00–18:00')
  assert.equal(scheduleLabel(hours(60, '10:00', '20:00', [0, 6])), 'Weekends, every hour, 10:00–20:00')
  // Monday first, as the daily label lists them.
  assert.equal(scheduleLabel(hours(90, '08:00', '17:00', [0, 1, 3])), 'Mon, Wed, Sun, every 90 minutes, 08:00–17:00')
  assert.equal(scheduleLabel({ type: 'daily', time: '08:00', days: [0, 1, 3] }), 'Mon, Wed, Sun at 08:00')
  // Without hours, as before.
  assert.equal(scheduleLabel({ type: 'interval', minutes: 360 }), 'Every 6 hours')
  assert.equal(scheduleLabel({ type: 'interval', minutes: 45 }), 'Every 45 minutes')
  // The time zone of the computer running OpenKumi is named when it is not this device's, as for a time of day.
  const other = localZone() === 'Asia/Tokyo' ? 'Europe/Berlin' : 'Asia/Tokyo'
  assert.equal(scheduleLabel(hours(360, '07:00', '21:00'), other), `Every 6 hours, 07:00–21:00 (${other})`)
  assert.equal(scheduleLabel(hours(360, '07:00', '21:00'), localZone()), 'Every 6 hours, 07:00–21:00')
  assert.equal(scheduleLabel({ type: 'interval', minutes: 360 }, other), 'Every 6 hours', 'without hours there is no time of day to place')
  assert.equal(triggerLabel({ kind: 'time', schedule: hours(360, '07:00', '21:00', [1, 2, 3, 4, 5]) }), 'Weekdays, every 6 hours, 07:00–21:00')
})

test('the times it runs at are the first hour, then every so often up to the second, that one too', () => {
  const { timesBetween, hoursLabel, hoursDays } = automations
  assert.deepEqual(timesBetween(360, { from: '07:00', until: '21:00', days: [] }), ['07:00', '13:00', '19:00'])
  assert.deepEqual(timesBetween(420, { from: '07:00', until: '21:00', days: [] }), ['07:00', '14:00', '21:00'])
  assert.deepEqual(timesBetween(45, { from: '09:10', until: '10:50', days: [] }), ['09:10', '09:55', '10:40'])
  assert.deepEqual(timesBetween(0, { from: '07:00', until: '21:00', days: [] }), [], 'nothing while how often is still being typed')
  assert.deepEqual(timesBetween(1e-20, { from: '07:00', until: '21:00', days: [] }), [], 'nor for a number too small to count with')
  assert.deepEqual(timesBetween(359.6, { from: '07:00', until: '21:00', days: [] }), ['07:00', '13:00', '19:00'], 'whole minutes, as the server keeps them')

  // What the forms say: the desktop adds "then waits until …", the phone the days.
  assert.equal(hoursLabel(360, { from: '07:00', until: '21:00', days: [] }), 'Runs at 07:00, 13:00 and 19:00')
  assert.equal(hoursLabel(300, { from: '07:00', until: '12:00', days: [] }), 'Runs at 07:00 and 12:00')
  assert.equal(hoursLabel(60, { from: '09:00', until: '16:00', days: [] }), 'Runs at 09:00, 10:00, 11:00, 12:00, 13:00, 14:00, 15:00 and 16:00')
  // Too many to list: how many, and from when to when.
  assert.equal(hoursLabel(30, { from: '09:00', until: '18:00', days: [] }), 'Runs 19 times, from 09:00 to 18:00')
  assert.equal(hoursLabel(25, { from: '09:00', until: '18:00', days: [] }), 'Runs 22 times, from 09:00 to 17:45')
  assert.equal(hoursDays([]), 'every day')
  assert.equal(hoursDays([1, 2, 3, 4, 5]), 'on weekdays')
  assert.equal(hoursDays([0, 6]), 'at weekends')
  assert.equal(hoursDays([0, 1, 5]), 'on Mon, Fri and Sun')
})

test('hours the server would refuse are caught in the form, with the reason', () => {
  const { hoursTrouble } = automations
  assert.equal(hoursTrouble(360, { from: '07:00', until: '21:00', days: [] }), null)
  assert.equal(hoursTrouble(300, { from: '07:00', until: '12:00', days: [] }), null, 'two runs fit')
  assert.equal(hoursTrouble(60, { from: '22:00', until: '06:00', days: [] }), 'It has to end after it starts, on the same day: 06:00 is not after 22:00.')
  assert.match(hoursTrouble(60, { from: '07:00', until: '07:00', days: [] }), /07:00 is not after 07:00/)
  assert.equal(hoursTrouble(480, { from: '07:00', until: '12:00', days: [] }), 'Every 8 hours does not fit between 07:00 and 12:00: it would run only at 07:00. For one run a day, run it at a time of day instead.')
  assert.equal(hoursTrouble(3, { from: '07:00', until: '21:00', days: [] }), 'It can repeat at most every 5 minutes.')
  assert.equal(hoursTrouble(1e-20, { from: '07:00', until: '21:00', days: [] }), 'It can repeat at most every 5 minutes.')
  // A time field that was emptied.
  assert.equal(hoursTrouble(60, { from: '', until: '21:00', days: [] }), 'Give both times.')
})

// An automation as the server sends one, with only what a test names changed.
const automation = (fields) => ({
  id: fields.title, botId: 'helper', title: 'Brief', prompt: 'Say hello', trigger: { kind: 'time', schedule: { type: 'daily', time: '08:00', days: [] } }, runsOn: null, onlyNews: false,
  enabled: true, createdBy: 'user', nextRunAt: null, lastRunAt: null, lastStatus: null, lastError: null, lastThreadId: null, lastCheck: null, createdAt: 0, updatedAt: 0, ...fields,
})
const time = (schedule) => ({ kind: 'time', schedule })
/** Today, or a number of days from it, at a time of day, as an automation's times are kept. */
const at = (days, hours, minutes = 0) => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d.setHours(hours, minutes, 0, 0)
}

test('how many times a week an automation runs is counted from its schedule, and is none for what does not go by the clock', () => {
  const { runsPerWeek } = automations
  assert.equal(runsPerWeek(time({ type: 'daily', time: '08:00', days: [] })), 7, 'every day')
  assert.equal(runsPerWeek(time({ type: 'daily', time: '08:00', days: [1, 2, 3, 4, 5, 6] })), 6)
  assert.equal(runsPerWeek(time({ type: 'interval', minutes: 240, between: { from: '07:00', until: '21:00', days: [1, 2, 3, 4, 5] } })), 20, '07, 11, 15 and 19 on five days')
  assert.equal(runsPerWeek(time({ type: 'interval', minutes: 360, between: { from: '07:00', until: '21:00', days: [] } })), 21)
  assert.equal(runsPerWeek(time({ type: 'interval', minutes: 360 })), 28, 'at all hours, as if it ran all week')
  assert.equal(runsPerWeek(time({ type: 'interval', minutes: 0 })), 2016, 'no more often than the server allows, while how often is still being typed')
  assert.equal(runsPerWeek(time({ type: 'once', at: at(1, 8) })), 0)
  assert.equal(runsPerWeek({ kind: 'watch', watch: { on: 'page', url: 'https://example.com', track: [], every: 15 } }), 0, 'a look starts nothing by itself')
  assert.equal(runsPerWeek({ kind: 'hook', hook: { power: 'linear', app: 'Linear', events: [] } }), 0)
})

test('the phone’s first screen names an automation unless it is a watch, starts when an app calls, or runs more often than once an hour', () => {
  const { onHomeByRule, onHome, homeToSend } = automations
  const watch = { kind: 'watch', watch: { on: 'page', url: 'https://example.com', track: [], every: 15 } }
  assert.equal(onHomeByRule(time({ type: 'daily', time: '08:00', days: [] })), true)
  assert.equal(onHomeByRule(time({ type: 'once', at: at(1, 8) })), true)
  assert.equal(onHomeByRule(time({ type: 'interval', minutes: 60 })), true, 'once an hour is not more often')
  assert.equal(onHomeByRule(time(hours(240, '07:00', '21:00', [1, 2, 3, 4, 5]))), true)
  assert.equal(onHomeByRule(time({ type: 'interval', minutes: 15 })), false)
  assert.equal(onHomeByRule(watch), false)
  assert.equal(onHomeByRule({ kind: 'hook', hook: { power: 'linear', app: 'Linear', events: [] } }), false)
  assert.equal(onHomeByRule(undefined), true, 'without a trigger to go by, it is named')
  // As its owner or a bot set it, else by the rule; a server from before the switch sends nothing.
  assert.equal(onHome({ trigger: watch, onHome: true }), true)
  assert.equal(onHome({ trigger: time({ type: 'daily', time: '08:00', days: [] }), onHome: false }), false)
  assert.equal(onHome({ trigger: watch, onHome: null }), false)
  assert.equal(onHome({ trigger: watch }), false)
  // A form sends null while the switch says what the rule does, so it keeps following the rule.
  assert.equal(homeToSend(true, { kind: 'time', schedule: { type: 'daily' } }), null)
  assert.equal(homeToSend(false, { kind: 'time', schedule: { type: 'daily' } }), false)
  assert.equal(homeToSend(false, { kind: 'watch' }), null)
  assert.equal(homeToSend(true, { kind: 'time', schedule: { type: 'interval', minutes: 10 } }), true)
})

test('the list puts each automation under its bot, the bots in the order given, soonest first within each', () => {
  const { groupByBot, botCount } = automations
  const bots = [{ id: 'kumi', name: 'Kumi' }, { id: 'family', name: 'Family' }, { id: 'scheduler', name: 'Scheduler' }]
  const list = [
    automation({ title: 'Sunday brief', botId: 'scheduler', nextRunAt: at(5, 8), trigger: time({ type: 'daily', time: '08:00', days: [0] }) }),
    automation({ title: 'School check', botId: 'family', nextRunAt: at(1, 7) }),
    automation({ title: 'Paused one', botId: 'scheduler', nextRunAt: null, enabled: false }),
    automation({ title: 'Daily brief', botId: 'scheduler', nextRunAt: at(1, 8), trigger: time({ type: 'daily', time: '08:00', days: [1, 2, 3, 4, 5, 6] }) }),
    automation({ title: 'Orphan', botId: 'gone', nextRunAt: at(1, 6) }),
  ]
  const groups = groupByBot(list, bots)
  assert.deepEqual(groups.map((g) => [g.botId, g.bot?.name, g.automations.map((a) => a.title)]), [
    ['family', 'Family', ['School check']],
    ['scheduler', 'Scheduler', ['Daily brief', 'Sunday brief', 'Paused one']],
    // A bot without automations is left out; one the app does not know comes last.
    ['gone', undefined, ['Orphan']],
  ])
  // What a paused one would run is not counted.
  assert.equal(botCount(groups[1].automations), '3 automations · 7 runs a week')
  assert.equal(botCount([automation({ trigger: time({ type: 'daily', time: '08:00', days: [1] }) })]), '1 automation · 1 run a week')
  assert.equal(botCount([automation({ trigger: time({ type: 'once', at: at(1, 8) }) })]), '1 automation')
})

test('the whole list in a line: how many, from how many bots, runs a week, and what runs next by the clock', () => {
  const { overview } = automations
  assert.deepEqual(overview([
    automation({ title: 'Daily brief', botId: 'scheduler', nextRunAt: at(1, 8) }),
    automation({ title: 'Health check', botId: 'site', nextRunAt: at(1, 4), enabled: false }),
    // A watch's next time is when it looks, which may start nothing.
    automation({ title: 'Prices', botId: 'site', nextRunAt: at(0, 23, 59), trigger: { kind: 'watch', watch: { on: 'page', url: 'https://example.com', track: [], every: 15 } } }),
  ]), ['3 automations from 2 bots', 'about 7 runs a week', 'next: Daily brief, tomorrow 08:00'])
  assert.deepEqual(overview([automation({ title: 'Once', trigger: time({ type: 'once', at: at(-1, 8) }) })]), ['1 automation from 1 bot'])
})

test('what needs a look: a failed or missed run while it is on, or a watch that could not look', () => {
  const { needsLook, problem } = automations
  assert.equal(needsLook(automation({ lastStatus: 'completed', lastRunAt: at(0, 8) })), false)
  const failed = automation({ lastStatus: 'failed', lastRunAt: at(0, 8), lastThreadId: 'run' })
  assert.equal(needsLook(failed), true)
  assert.equal(problem(failed), 'The last run failed, today 08:00')
  assert.equal(problem(automation({ lastStatus: 'failed', lastError: 'No model', lastRunAt: at(0, 8) })), 'Could not start: No model')
  const missed = automation({ lastStatus: 'missed', lastRunAt: at(-1, 8) })
  assert.equal(needsLook(missed), true)
  assert.equal(problem(missed), 'Missed yesterday 08:00, when the computer was off or asleep')
  // Paused by its owner, it waits for them; a watch that was paused for failing to look still needs one.
  assert.equal(needsLook({ ...failed, enabled: false }), false)
  const blind = automation({ enabled: false, lastCheck: { at: at(0, 9), outcome: 'failed', detail: 'The page answered 404' }, trigger: { kind: 'watch', watch: { on: 'page', url: 'https://example.com', track: [], every: 15 } } })
  assert.equal(needsLook(blind), true)
  assert.equal(problem(blind), 'Could not look today 09:00: The page answered 404')
  assert.equal(problem(automation({})), null)
})

test('beside each automation: when it runs next, and how its last run went', () => {
  const { upcoming, lastRun } = automations
  assert.equal(upcoming(automation({ nextRunAt: at(1, 7) })), 'Tomorrow 07:00')
  assert.equal(upcoming(automation({ nextRunAt: at(1, 7), trigger: { kind: 'watch', watch: { on: 'page', url: 'https://example.com', track: [], every: 15 } } })), 'Looks tomorrow 07:00')
  assert.equal(upcoming(automation({ enabled: false, nextRunAt: null })), 'Paused')
  assert.equal(upcoming(automation({ trigger: { kind: 'hook', hook: { power: 'linear', app: 'Linear', events: [] } } })), 'When Linear calls')

  assert.deepEqual(lastRun(automation({}), []), { text: 'No runs yet', tone: 'none' })
  assert.deepEqual(lastRun(automation({ lastStatus: 'running', lastRunAt: at(0, 8), lastThreadId: 'run' }), []), { text: 'Running now', tone: 'running' })
  const done = automation({ lastStatus: 'completed', lastRunAt: at(0, 8), lastThreadId: 'run' })
  assert.deepEqual(lastRun(done, [{ id: 'run', status: 'idle' }]), { text: 'Done, today 08:00', tone: 'done' })
  // Whether it found nothing only its thread says.
  assert.deepEqual(lastRun(done, [{ id: 'run', status: 'idle', nothingNew: true }]), { text: 'Nothing new, today 08:00', tone: 'quiet' })
  assert.deepEqual(lastRun(automation({ lastStatus: 'failed', lastRunAt: at(0, 8) }), []), { text: 'Failed, today 08:00', tone: 'bad' })
  assert.deepEqual(lastRun(automation({ lastStatus: 'missed', lastRunAt: at(-1, 8) }), []), { text: 'Missed, yesterday 08:00', tone: 'bad' })
  assert.deepEqual(lastRun(automation({ lastStatus: 'stopped', lastRunAt: at(0, 8) }), []), { text: 'Stopped, today 08:00', tone: 'none' })
})
