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
