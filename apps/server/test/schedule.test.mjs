// Automations across time: runs that fell due while OpenKumi was not running, and times of day
// across a change of the clocks. Each test has a data folder of its own.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

/** A server keeps its data in the folder of the person it runs for: here the first one, made when it first starts. */
const dataOf = (home) => path.join(home, 'people', JSON.parse(fs.readFileSync(path.join(home, 'people.json'), 'utf8'))[0].name)

// A range of its own: the test files run at the same time, and two that pick the same port cannot both start their server.
const PORT = 5500 + Math.floor(Math.random() * 90)
const fixture = (name) => path.resolve('test/fixtures', name)

async function withServer(home, fn) {
  const server = spawn(process.execPath, ['src/index.ts'], {
    env: {
      ...process.env,
      OPENKUMI_HOME: home,
      OPENKUMI_PORT: String(PORT),
      OPENKUMI_MOCK: '1',
      OPENKUMI_CLAUDE_BIN: fixture('fake-claude.mjs'),
      OPENKUMI_CODEX_BIN: fixture('fake-codex.mjs'),
      OPENKUMI_GROK_BIN: fixture('fake-grok.mjs'),
      OPENKUMI_AGY_BIN: fixture('fake-agy.mjs'),
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => String(d).includes('running at') && resolve())
    server.on('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
  try {
    const token = JSON.parse(fs.readFileSync(path.join(dataOf(home), 'auth.json'), 'utf8')).accessToken
    const api = async (method, url, body) =>
      (await fetch(`http://127.0.0.1:${PORT}${url}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })).json()
    return await fn(api)
  } finally {
    server.kill('SIGTERM')
    await new Promise((r) => server.on('exit', r))
  }
}

async function until(check, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > deadline) throw new Error('Condition was not met in time')
    await new Promise((r) => setTimeout(r, 100))
  }
}

test('runs that fell due while OpenKumi was off: a time of day long past is missed, the others run late, and a run cut off is stopped', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-schedule-'))
  try {
    const botId = await withServer(home, async (api) => {
      const [main] = (await api('GET', '/api/state')).bots
      await api('PATCH', `/api/bots/${main.id}`, { provider: 'mock' })
      return main.id
    })

    // Written while the server is not running, as if the computer had been asleep.
    const now = Date.now()
    const db = new DatabaseSync(path.join(dataOf(home), 'openkumi.db'))
    const add = (id, schedule, nextRunAt, lastStatus = null) =>
      db.prepare(
        `INSERT INTO automations (id, bot_id, title, prompt, starts_on, enabled, created_by, next_run_at, last_run_at, last_status, last_error, last_thread_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, 'user', ?, NULL, ?, NULL, NULL, ?, ?)`,
      ).run(id, botId, id, `do ${id}`, JSON.stringify({ kind: 'time', schedule }), nextRunAt, lastStatus, now, now)
    const at = (minutesAgo) => new Date(now - minutesAgo * 60_000)
    const clock = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    add('long-past', { type: 'daily', time: clock(at(120)), days: [] }, at(120).getTime())
    add('just-past', { type: 'daily', time: clock(at(2)), days: [] }, at(2).getTime())
    add('hourly', { type: 'interval', minutes: 60 }, now - 3 * 3_600_000)
    add('once', { type: 'once', at: now - 3_600_000 }, now - 3_600_000)
    add('cut-off', { type: 'interval', minutes: 60 }, now + 3_600_000, 'running')
    db.close()

    await withServer(home, async (api) => {
      const automations = await until(async () => {
        const all = (await api('GET', '/api/automations')).filter((t) => t.id !== 'cut-off')
        return all.every((t) => t.lastStatus && t.lastStatus !== 'running') && all
      })
      const of = (id) => automations.find((t) => t.id === id)
      assert.equal(of('long-past').lastStatus, 'missed')
      assert.ok(of('long-past').nextRunAt > Date.now() + 20 * 3_600_000, 'the next one is tomorrow')
      assert.equal(of('just-past').lastStatus, 'completed', 'a few minutes late is still on time')
      assert.equal(of('hourly').lastStatus, 'completed')
      assert.ok(Math.abs(of('hourly').nextRunAt - (Date.now() + 3_600_000)) < 60_000, 'it carries on an hour from now')
      assert.deepEqual([of('once').lastStatus, of('once').nextRunAt], ['completed', null])
      assert.equal((await api('GET', '/api/automations')).find((t) => t.id === 'cut-off').lastStatus, 'stopped')

      // Each run that happened reported to the bot's conversation; the missed one did not run at all.
      const { threads } = await api('GET', '/api/state')
      assert.deepEqual(threads.filter((t) => t.kind === 'automation').map((t) => t.automationId).sort(), ['hourly', 'just-past', 'once'])
    })
  } finally {
    fs.rmSync(home, { recursive: true, force: true })
  }
})

test('a time of day stays that time across a change of the clocks', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-schedule-'))
  try {
    const script = `
      const { nextRun } = await import('./src/automations.ts')
      const after = (y, m, d, h) => new Date(y, m, d, h).getTime()
      const show = (t) => { const d = new Date(t); return [d.getDate(), d.getHours(), d.getMinutes()].join(' ') }
      console.log(JSON.stringify([
        show(nextRun({ type: 'daily', time: '08:00', days: [] }, after(2026, 9, 24, 9))),
        show(nextRun({ type: 'daily', time: '08:00', days: [1] }, after(2026, 9, 24, 9))),
        show(nextRun({ type: 'daily', time: '08:00', days: [] }, after(2026, 2, 28, 9))),
      ]))
      process.exit(0)
    `
    const out = spawnSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, TZ: 'Europe/Berlin', OPENKUMI_HOME: home }, encoding: 'utf8' })
    assert.equal(out.status, 0, out.stderr)
    // Summer time ends on 25 October 2026 and begins on 29 March 2026 in Berlin.
    assert.deepEqual(JSON.parse(out.stdout), ['25 8 0', '26 8 0', '29 8 0'])
  } finally {
    fs.rmSync(home, { recursive: true, force: true })
  }
})

/** Runs a script against src/automations.ts in a time zone, and gives what it printed as JSON. */
function inZone(zone, script) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-schedule-'))
  try {
    const out = spawnSync(process.execPath, ['--input-type=module', '-e', `${script}\nprocess.exit(0)`], { env: { ...process.env, TZ: zone, OPENKUMI_HOME: home }, encoding: 'utf8' })
    assert.equal(out.status, 0, out.stderr)
    return JSON.parse(out.stdout)
  } finally {
    fs.rmSync(home, { recursive: true, force: true })
  }
}

// What the scripts share: a local time in, and the runs after it out, each as "Mon 30 07:00".
const helpers = `
  const { nextRun, tooLate, cleanSchedule } = await import('./src/automations.ts')
  const at = (y, m, d, h, min = 0, s = 0) => new Date(y, m - 1, d, h, min, s).getTime()
  const show = (t) => { const d = new Date(t); return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] + ' ' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') }
  const runs = (schedule, after, n) => { const out = []; for (let t = after; out.length < n; ) { t = nextRun(schedule, t); out.push(show(t)) } return out }
  const hours = (minutes, from, until, days = []) => ({ type: 'interval', minutes, between: { from, until, days } })
  const refused = (input) => { try { cleanSchedule(input); return null } catch (e) { return e.message } }
`

test('every so often between two times: runs line up with the start, keep to the days, and take the end time too', () => {
  const out = inZone('Europe/Berlin', `${helpers}
    console.log(JSON.stringify({
      // 30 November 2026 is a Monday. Every 6 hours from 07:00 to 21:00, made in the night.
      sixHours: runs(hours(360, '07:00', '21:00'), at(2026, 11, 30, 3, 36), 5),
      // Turned on at 10:00, it waits for the next time counted from 07:00, not 6 hours from now.
      turnedOn: runs(hours(360, '07:00', '21:00'), at(2026, 11, 30, 10, 0), 1),
      // A run that lands on the end time counts.
      endsOnTime: runs(hours(420, '07:00', '21:00'), at(2026, 11, 30, 6, 0), 4),
      // Weekdays only, from Friday afternoon: the last run is at 18:00, then Monday at 09:00.
      weekdays: runs(hours(30, '09:00', '18:00', [1, 2, 3, 4, 5]), at(2026, 12, 4, 17, 40), 3),
      // Times that do not divide the hours evenly: every 45 minutes from 09:10 to 10:50.
      uneven: runs(hours(45, '09:10', '10:50'), at(2026, 11, 30, 9, 10), 3),
      // Without hours, as before: counted from the moment given.
      plain: show(nextRun({ type: 'interval', minutes: 360 }, at(2026, 11, 30, 3, 36))),
    }))
  `)
  assert.deepEqual(out, {
    sixHours: ['Mon 30 07:00', 'Mon 30 13:00', 'Mon 30 19:00', 'Tue 1 07:00', 'Tue 1 13:00'],
    turnedOn: ['Mon 30 13:00'],
    endsOnTime: ['Mon 30 07:00', 'Mon 30 14:00', 'Mon 30 21:00', 'Tue 1 07:00'],
    weekdays: ['Fri 4 18:00', 'Mon 7 09:00', 'Mon 7 09:30'],
    uneven: ['Mon 30 09:55', 'Mon 30 10:40', 'Tue 1 09:10'],
    plain: 'Mon 30 09:36',
  })
})

test('every so often between two times: a computer that was asleep runs it late within the hours, once, and never outside them', () => {
  const out = inZone('Europe/Berlin', `${helpers}
    const s = hours(360, '07:00', '21:00')
    const weekdays = hours(360, '07:00', '21:00', [1, 2, 3, 4, 5])
    const due = at(2026, 11, 30, 19, 0)
    console.log(JSON.stringify({
      onTime: tooLate(s, due, due + 50),
      lateWithin: tooLate(s, due, at(2026, 11, 30, 20, 30)),
      inTheLastMinute: tooLate(s, at(2026, 11, 30, 21, 0), at(2026, 11, 30, 21, 0, 40)),
      afterTheEnd: tooLate(s, due, at(2026, 11, 30, 21, 1)),
      inTheNight: tooLate(s, due, at(2026, 12, 1, 3, 0)),
      nextMorning: tooLate(s, due, at(2026, 12, 1, 8, 15)),
      // Friday's 19:00 run, and the computer woke on Saturday.
      onADayOff: tooLate(weekdays, at(2026, 12, 4, 19, 0), at(2026, 12, 5, 10, 0)),
      // Once it ran late, it keeps to its times again; when it is missed, it waits for the next start.
      afterLate: show(nextRun(s, at(2026, 12, 1, 8, 15))),
      afterMissed: show(nextRun(s, at(2026, 12, 1, 3, 0))),
      // Without hours it is never too late, as before; a time of day still has ten minutes.
      plain: tooLate({ type: 'interval', minutes: 60 }, due, due + 86_400_000),
      daily: [tooLate({ type: 'daily', time: '19:00', days: [] }, due, due + 9 * 60_000), tooLate({ type: 'daily', time: '19:00', days: [] }, due, due + 11 * 60_000)],
    }))
  `)
  assert.deepEqual(out, {
    onTime: false,
    lateWithin: false,
    inTheLastMinute: false,
    afterTheEnd: true,
    inTheNight: true,
    nextMorning: false,
    onADayOff: true,
    afterLate: 'Tue 1 13:00',
    afterMissed: 'Tue 1 07:00',
    plain: false,
    daily: [false, true],
  })
})

test('every so often between two times: the times stay on the clock across a change of the clocks, in the computer’s own time zone', () => {
  const script = `${helpers}
    console.log(JSON.stringify({
      // Summer time ends on 25 October 2026 in Berlin, on 1 November in New York: the day has 25 hours.
      autumn: runs(hours(360, '07:00', '21:00'), at(2026, 10, 24, 20, 0), 3),
      autumnNY: runs(hours(360, '07:00', '21:00'), at(2026, 10, 31, 20, 0), 3),
      // It begins on 29 March 2026 in Berlin, when 02:00 becomes 03:00: the times in between are not run, and none twice.
      spring: runs(hours(60, '01:00', '05:00'), at(2026, 3, 29, 0, 30), 4),
      springUneven: runs(hours(40, '01:50', '05:00'), at(2026, 3, 29, 1, 0), 3),
      // On Sundays only, between 02:00 and 02:30: that Sunday has none of its times, so the next Sunday is next.
      springGone: runs(hours(15, '02:00', '02:30', [0]), at(2026, 3, 22, 2, 30), 1),
      // 07:00 in the time zone of the computer, whichever that is.
      utc: new Date(nextRun(hours(360, '07:00', '21:00'), at(2026, 11, 30, 3, 0))).toISOString(),
    }))
  `
  const berlin = inZone('Europe/Berlin', script)
  assert.deepEqual(berlin.autumn, ['Sun 25 07:00', 'Sun 25 13:00', 'Sun 25 19:00'])
  assert.deepEqual(berlin.spring, ['Sun 29 01:00', 'Sun 29 03:00', 'Sun 29 04:00', 'Sun 29 05:00'])
  assert.deepEqual(berlin.springUneven, ['Sun 29 01:50', 'Sun 29 03:10', 'Sun 29 03:50'], '02:30 is skipped by the clocks, and 03:10 still comes')
  assert.deepEqual(berlin.springGone, ['Sun 5 02:00'])
  assert.equal(berlin.utc, '2026-11-30T06:00:00.000Z')
  const newYork = inZone('America/New_York', script)
  assert.deepEqual(newYork.autumnNY, ['Sun 1 07:00', 'Sun 1 13:00', 'Sun 1 19:00'])
  assert.equal(newYork.utc, '2026-11-30T12:00:00.000Z')
})

test('every so often between two times: hours across midnight, or too short for two runs, are refused, and all seven days is every day', () => {
  const out = inZone('Europe/Berlin', `${helpers}
    console.log(JSON.stringify({
      midnight: refused(hours(60, '22:00', '06:30')),
      same: refused(hours(60, '07:00', '07:00')),
      tooShort: refused(hours(480, '07:00', '12:00')),
      notATime: refused(hours(60, '7 am', '21:00')),
      tooOften: refused(hours(4, '07:00', '21:00')),
      justFits: refused(hours(300, '07:00', '12:00')),
      cleaned: cleanSchedule({ type: 'interval', minutes: 60, between: { from: '7:00', until: '21:00', days: [6, 0, 1, 2, 3, 4, 5, 5] } }),
      none: cleanSchedule({ type: 'interval', minutes: 60, between: null }),
    }))
  `)
  assert.equal(out.midnight, 'The hours to run between have to end later the same day than they start: 06:30 is not after 22:00. They cannot go past midnight.')
  assert.match(out.same, /07:00 is not after 07:00/)
  assert.equal(out.tooShort, 'Every 8 hours does not fit between 07:00 and 12:00: it would run only at 07:00. Make it more often, or the hours longer, or have it run at a time of day instead.')
  assert.match(out.notATime, /two times of day, written like 07:00 and 21:00/)
  assert.match(out.tooOften, /at most every 5 minutes/)
  assert.equal(out.justFits, null, '07:00 and 12:00')
  assert.deepEqual(out.cleaned, { type: 'interval', minutes: 60, between: { from: '07:00', until: '21:00', days: [] } })
  assert.deepEqual(out.none, { type: 'interval', minutes: 60 })
})

test('every so often between two times, after the computer was off: within the hours it runs late, once; outside them it is missed', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-schedule-'))
  try {
    const botId = await withServer(home, async (api) => {
      const [main] = (await api('GET', '/api/state')).bots
      await api('PATCH', `/api/bots/${main.id}`, { provider: 'mock' })
      return main.id
    })
    // Hours that take in the whole day, so that today is within them or not by its day alone.
    const now = Date.now()
    const today = new Date(now).getDay()
    const tomorrow = (today + 1) % 7
    const db = new DatabaseSync(path.join(dataOf(home), 'openkumi.db'))
    const add = (id, days) =>
      db.prepare(
        `INSERT INTO automations (id, bot_id, title, prompt, starts_on, enabled, created_by, next_run_at, last_run_at, last_status, last_error, last_thread_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, 'user', ?, NULL, NULL, NULL, NULL, ?, ?)`,
      ).run(id, botId, id, `do ${id}`, JSON.stringify({ kind: 'time', schedule: { type: 'interval', minutes: 60, between: { from: '00:00', until: '23:59', days } } }), now - 3 * 3_600_000, now, now)
    add('within', [today])
    add('outside', [tomorrow])
    db.close()

    await withServer(home, async (api) => {
      const automations = await until(async () => {
        const all = await api('GET', '/api/automations')
        return all.every((t) => t.lastStatus && t.lastStatus !== 'running') && all
      })
      const of = (id) => automations.find((t) => t.id === id)
      assert.equal(of('within').lastStatus, 'completed', 'it ran late, once')
      const next = new Date(of('within').nextRunAt)
      assert.equal(next.getMinutes(), 0, 'and keeps to its times again: on the hour')
      assert.ok(of('within').nextRunAt > Date.now())
      assert.equal(of('outside').lastStatus, 'missed')
      assert.equal(of('outside').lastRunAt, now - 3 * 3_600_000)
      const start = new Date(of('outside').nextRunAt)
      assert.deepEqual([start.getDay(), start.getHours(), start.getMinutes()], [tomorrow, 0, 0], 'it waits for the start of its next day')
      const { threads } = await api('GET', '/api/state')
      assert.deepEqual(threads.filter((t) => t.kind === 'automation').map((t) => t.automationId), ['within'])
    })
  } finally {
    fs.rmSync(home, { recursive: true, force: true })
  }
})
