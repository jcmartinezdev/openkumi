// Proactive updates in words (src/proactive.ts): what a bot keeps an eye on, grouped and said as
// its rows and its own page say it, and its looks by the day they were taken. When the server looks
// and what it keeps is tested in its own tests.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'

// Bundled as the apps bundle it, but without the store, which keeps a connection going that nothing here needs.
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-proactive-'))
const noStore = {
  name: 'no-store',
  setup(bundling) {
    bundling.onResolve({ filter: /^\.\/store$/ }, () => ({ path: 'store', namespace: 'left-out' }))
    bundling.onLoad({ filter: /.*/, namespace: 'left-out' }, () => ({ contents: 'export const api = () => {}; export const useStore = () => {}', loader: 'js' }))
  },
}
let proactive
before(async () => {
  const bundle = path.join(out, 'proactive.mjs')
  await build({ entryPoints: [path.join(import.meta.dirname, '../src/proactive.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning', plugins: [noStore] })
  proactive = await import(bundle)
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

// Friday 4 December 2026, 20:53, in the time zone the tests run in.
const now = new Date(2026, 11, 4, 20, 53).getTime()
const at = (day, hour, minute = 0, month = 11, year = 2026) => new Date(year, month, day, hour, minute).getTime()
const thing = (id, rest) => ({ id, title: id, note: '', due: '', lookAt: null, because: [], since: null, raisedAt: null, createdAt: at(1, 9), ...rest })

const sali = thing('sali', { due: '2026-12-07T17:00', lookAt: at(6, 9), because: [12], since: at(3, 10), threadId: 't1' })
const gardeon = thing('gardeon', { due: '2026-12-09T10:00', lookAt: at(7, 9) })
const tapas = thing('tapas', { lookAt: at(12, 9), because: [30], since: at(2, 19) })
const far = thing('far', { due: '2027-01-05' })

test('what a bot keeps an eye on comes up within a week or later, each soonest first, and an empty group is left out', () => {
  const groups = proactive.thingGroups([far, tapas, gardeon, sali], now)
  assert.deepEqual(groups.map((g) => [g.title, g.things.map((t) => t.id)]), [['Coming up', ['sali', 'gardeon']], ['Later', ['tapas', 'far']]])
  assert.deepEqual(proactive.thingGroups([far], now).map((g) => g.title), ['Later'])
  assert.deepEqual(proactive.thingGroups([], now), [])
  // Already due is coming up too.
  assert.deepEqual(proactive.thingGroups([thing('late', { due: '2026-12-01' })], now).map((g) => g.title), ['Coming up'])
})

test('a row says when a thing is due, or else when the bot looks again, and where it comes from', () => {
  assert.deepEqual(proactive.thingLine(sali, now), { when: 'Due Monday 17:00', soon: false, from: 'from yesterday' })
  assert.deepEqual(proactive.thingLine(tapas, now), { when: 'Looks again Sat 12 Dec, 09:00', soon: false, from: 'from Wednesday' })
  assert.deepEqual(proactive.thingLine(far, now), { when: 'Due 5 Jan 2027', soon: false, from: 'from its notes' })
  assert.deepEqual(proactive.thingLine(thing('tomorrow', { due: '2026-12-05' }), now), { when: 'Due tomorrow', soon: true, from: 'from its notes' })
})

test('a thing’s own page says the whole date it is due, when the bot looks again, and where it was noted', () => {
  assert.deepEqual(proactive.thingFacts(sali, now), { due: 'Monday 7 Dec, 17:00', soon: false, again: 'Sun 6 Dec, 09:00', noted: 'Yesterday' })
  assert.deepEqual(proactive.thingFacts(far, now), { due: 'Tuesday 5 Jan 2027', soon: false, again: '', noted: 'In its notes' })
  assert.deepEqual(proactive.thingFacts(thing('soon', { lookAt: at(5, 9), because: [4] }), now), { due: '', soon: false, again: 'Tomorrow 09:00', noted: 'In your conversation' })
})

test('looks are grouped by the day they were taken, newest first as they come', () => {
  const look = (id, time) => ({ id, at: time, kind: 'routine', outcome: 'nothing', searches: 0 })
  const days = proactive.looksByDay([look(5, at(4, 19, 16)), look(4, at(4, 12, 48)), look(3, at(3, 18, 30)), look(2, at(2, 19, 5)), look(1, at(20, 9, 0, 10))], now)
  assert.deepEqual(days.map((d) => [d.day, d.looks.map((l) => l.id)]), [['Today', [5, 4]], ['Yesterday', [3]], ['Wednesday', [2]], ['20 Nov', [1]]])
})
