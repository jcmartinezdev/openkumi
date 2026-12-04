// Reading what a subagent or a run of an automation reports back out of the tags the server wraps it
// in, as the server writes them (apps/server/src/automations.ts, agent.ts).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'

// Bundled as the apps bundle it, but without the store (which src/automations.ts brings), which keeps a connection going that nothing here needs.
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-reports-'))
const noStore = {
  name: 'no-store',
  setup(bundling) {
    bundling.onResolve({ filter: /^\.\/store$/ }, () => ({ path: 'store', namespace: 'left-out' }))
    bundling.onLoad({ filter: /.*/, namespace: 'left-out' }, () => ({ contents: 'export const api = () => {}; export const useStore = () => {}', loader: 'js' }))
  },
}
let clockFace, parseReport, reportLine, reportPreview, reportState, reportTile, reportTrouble, reportWord
before(async () => {
  const bundle = path.join(out, 'reports.mjs')
  await build({ entryPoints: [path.join(import.meta.dirname, '../src/reports.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning', plugins: [noStore] })
  ;({ clockFace, parseReport, reportLine, reportPreview, reportState, reportTile, reportTrouble, reportWord } = await import(bundle))
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

test('a run of an automation: its name, its run, how it went and what it said, Markdown and all', () => {
  const body = 'I renamed 1 new file:\n\n- `peter.txt` → `2026-11-14 Story.txt`'
  assert.deepEqual(parseReport(`<automation_result>\nAutomation "Desktop folder: rename new files" (automation: auto_nE2BY8wP, run: t_T3RH0pLt) — completed\n${body}\n</automation_result>`), {
    kind: 'automation',
    name: 'Desktop folder: rename new files',
    automation: 'auto_nE2BY8wP',
    run: 't_T3RH0pLt',
    status: 'completed',
    body,
  })
})

test('a watch that was paused ran nothing, so there is no run to open', () => {
  const report = parseReport('<automation_result>\nAutomation "Shelf" (automation: auto_1) — paused\nIt was paused because what it watches could not be looked at: the shelf fell over\nNothing ran.\n</automation_result>')
  assert.equal(report?.run, undefined)
  assert.equal(report?.automation, 'auto_1')
  assert.equal(report?.status, 'paused')
  assert.equal(report?.body, 'It was paused because what it watches could not be looked at: the shelf fell over\nNothing ran.')
})

test('a subagent opens its own thread', () => {
  assert.deepEqual(parseReport('<subagent_notification>\nSubagent "Research flights" (id: t_abc) — failed\nError: the site was down\n</subagent_notification>'), {
    kind: 'subagent',
    name: 'Research flights',
    run: 't_abc',
    status: 'failed',
    body: 'Error: the site was down',
  })
})

test('a report that says nothing, and text that is not a report', () => {
  assert.equal(parseReport('<automation_result>\nAutomation "Ping" (automation: auto_1, run: t_1) — completed\n\n</automation_result>')?.body, '')
  assert.equal(parseReport('Automation "Ping" (automation: auto_1) — completed\nhi'), null)
  assert.equal(parseReport('<automation_result>\nsomething else\n</automation_result>'), null)
})

test('how it went, in words', () => {
  assert.deepEqual(['completed', 'failed', 'paused', 'stopped'].map(reportWord), ['ran', 'failed', 'was paused', 'was stopped'])
})

test('how it went, beside its name: nothing when it simply finished, and trouble when it failed or was paused', () => {
  assert.deepEqual(['completed', 'failed', 'paused', 'stopped'].map(reportState), ['', 'Failed', 'Paused', 'Stopped'])
  assert.deepEqual(['completed', 'failed', 'paused', 'stopped'].map(reportTrouble), [false, true, true, false])
})

const report = { kind: 'automation', name: 'Inbox triage', automation: 'auto_1', run: 't_1', status: 'completed', body: '' }
const automation = (trigger) => ({ id: 'auto_1', botId: 'b', title: 'Inbox triage', prompt: '', trigger, runsOn: null, enabled: true, createdBy: 'user', nextRunAt: null, lastRunAt: null, lastStatus: null, lastError: null, lastThreadId: null, lastCheck: null, createdAt: 0, updatedAt: 0 })
const watchTool = { kind: 'watch', watch: { on: 'tool', tool: 'mcp__gmail__search_mail', arguments: {}, app: 'Gmail', every: 15, track: ['id'], only: 'new' } }
const watchPage = { kind: 'watch', watch: { on: 'page', url: 'https://www.python.org/downloads/', every: 60, track: [] } }
const hook = { kind: 'hook', hook: { power: 'linear', app: 'Linear', events: [] } }
const daily = { kind: 'time', schedule: { type: 'daily', time: '07:00', days: [1, 2, 3, 4, 5] } }
const interval = { kind: 'time', schedule: { type: 'interval', minutes: 120, between: { from: '08:00', until: '20:00', days: [] } } }
const once = { kind: 'time', schedule: { type: 'once', at: new Date(2026, 11, 4, 15, 0).getTime() } }

test('its tile follows what starts it: the app it watches or that calls it, a page, the clock', () => {
  assert.deepEqual(reportTile(report, automation(watchTool)), { kind: 'app', power: 'gmail', name: 'Gmail' })
  assert.deepEqual(reportTile(report, automation(hook)), { kind: 'app', power: 'linear', name: 'Linear' })
  assert.deepEqual(reportTile(report, automation(watchPage)), { kind: 'page' })
  assert.deepEqual(reportTile(report, automation(daily)), { kind: 'face', time: '07:00' })
  assert.deepEqual(reportTile(report, automation(interval)), { kind: 'loop' })
  assert.deepEqual(reportTile(report, automation(once)), { kind: 'day', month: 'Dec', day: 4 })
  // A tool that does not say its app is drawn with the app's first letter.
  assert.deepEqual(reportTile(report, automation({ ...watchTool, watch: { ...watchTool.watch, tool: 'search_mail' } })), { kind: 'app', power: '', name: 'Gmail' })
  assert.deepEqual(reportTile(report, undefined), { kind: 'clock' }, 'an automation no longer there')
  assert.deepEqual(reportTile({ ...report, kind: 'subagent' }, undefined), { kind: 'subagent' })
})

test('its grey line says what started it and when, unless the schedule says when already', () => {
  const line = (...args) => {
    const { what, when } = reportLine(...args)
    return when ? `${what} · ${when}` : what
  }
  const now = new Date(2026, 11, 4, 18, 0).getTime()
  const at = new Date(2026, 11, 4, 11, 42).getTime()
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  assert.equal(line(report, automation(watchTool), at, zone, now), 'When Gmail changes · 11:42')
  assert.equal(line(report, automation(watchPage), at, zone, now), 'When python.org changes · 11:42')
  assert.equal(line(report, automation(hook), at, zone, now), 'When Linear calls · 11:42')
  assert.equal(line(report, automation(interval), at, zone, now), 'Every 2 hours, 08:00–20:00 · 11:42')
  // Soon after its time the schedule says when; run by hand, late, or on another day, it says when it reported.
  const seven = new Date(2026, 11, 4, 7, 4).getTime()
  assert.equal(line(report, automation(daily), seven, zone, now), 'Weekdays at 07:00')
  assert.equal(line(report, automation(daily), at, zone, now), 'Weekdays at 07:00 · 11:42')
  assert.equal(line(report, automation(daily), seven - 86_400_000, zone, now), 'Weekdays at 07:00 · Yesterday')
  // Run by hand on a day it does not run on: when it did, though it is soon after its time.
  const saturday = new Date(2026, 11, 5, 7, 4).getTime()
  assert.equal(line(report, automation(daily), saturday, zone, saturday), 'Weekdays at 07:00 · 07:04')
  // The time is apart from what started it, so a long line is cut short before the time is.
  assert.deepEqual(reportLine(report, automation(watchTool), at, zone, now), { what: 'When Gmail changes', when: '11:42' })
  const other = zone === 'Asia/Tokyo' ? 'Europe/Berlin' : 'Asia/Tokyo'
  assert.equal(line(report, automation(daily), seven, other, now), `Weekdays at 07:00 (${other}) · 07:04`, 'a time of day elsewhere is not the time here')
  assert.match(line(report, automation(once), at, zone, now), /^Once, /)
  assert.equal(line(report, undefined, at, zone, now), 'Automation · 11:42')
  assert.equal(line({ ...report, kind: 'subagent' }, undefined, at, zone, now), 'Subagent · 11:42')
})

test('a clock face points at the time it runs, and a time it cannot read is a plain clock', () => {
  // At three the short hand points right and the long one up.
  assert.match(clockFace('03:00'), /M12 12L16\.60 12\.00M12 12L12\.00 5\.60$/)
  assert.match(clockFace('nonsense'), /M12 7v5l3\.5 2$/)
})

test('folded, a card shows the report’s first line in plain words', () => {
  assert.equal(reportPreview('One new mail came in. Nothing is urgent.\n\n**Left in your inbox:**\n- a'), 'One new mail came in. Nothing is urgent.')
  assert.equal(reportPreview("\n**Tomorrow's plan (Sat 5 Dec)**\n\n| Time | Platforms |\n|---|---|"), "Tomorrow's plan (Sat 5 Dec)")
  assert.equal(reportPreview('## Done\nmore'), 'Done')
  assert.equal(reportPreview('- **Lena Ortiz** asks to [move](https://x.example) the `review`'), 'Lena Ortiz asks to move the review')
  assert.equal(reportPreview('---\n\n_quiet_ day, keep file_name as is'), 'quiet day, keep file_name as is')
  assert.equal(reportPreview('| Time | Platforms |\n|---|---|'), 'Time · Platforms')
  assert.equal(reportPreview('   \n\n'), '')
  // A link whose address has brackets, code as it is written, and marks around code.
  assert.equal(reportPreview('Wrote [the report](files/Report_(draft).md) for you'), 'Wrote the report for you')
  assert.equal(reportPreview('Use `left || right` and `**not bold**`'), 'Use left || right and **not bold**')
  assert.equal(reportPreview('**see `x_y`**'), 'see x_y')
  assert.equal(reportPreview('Run ``a `tick` b`` and `x  y`'), 'Run a `tick` b and x  y')
  assert.equal(reportPreview('Run `a``b` now'), 'Run a``b now')
})
