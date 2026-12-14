import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

const bundle = await build({
  entryPoints: [new URL('../src/artifacts.ts', import.meta.url).pathname],
  bundle: true, write: false, platform: 'node', format: 'esm', jsx: 'automatic',
  plugins: [{
    name: 'offline',
    setup(b) {
      b.onResolve({ filter: /^\.\/store$/ }, () => ({ path: 'store', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: `
        export const api = null, stateNow = null
        export const useStore = select => select({ artifacts: [{ id: 'existing', title: 'Renamed' }] })
      ` }))
    },
  }],
})
const { artifactHtml, botColor, glanceChange, glanceNumber, glancePaths, mixColor, useArtifactCard, useArtifactLabel, frequency, reportState, refreshQuestion } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

test('cards link to the current revision by ID and handle deleted artifacts', () => {
  const card = useArtifactCard({ artifactId: 'existing', revision: 1, title: 'Original' })
  assert.equal(card.id, 'existing')
  assert.equal(card.title, 'Renamed')
  assert.equal(useArtifactLabel('existing'), 'Change “Renamed”')
  assert.equal(useArtifactLabel('new'), 'New artifact')
  assert.equal(useArtifactLabel('deleted'), 'Artifact no longer available')
  assert.equal(useArtifactCard({ artifactId: 'deleted', title: 'Old' }).id, undefined)
  assert.equal(frequency(0), 'Manual refresh')
  assert.equal(frequency(60), 'Hourly')
  assert.equal(frequency(10080), 'Weekly')
  assert.equal(frequency(2880), 'Every 2 days')
  assert.equal(frequency(180), 'Every 3 hours')
})

test('a tile shows its number short, how it moved and whether that is good news', () => {
  const glance = (value, more) => ({ label: 'x', value, chart: 'line', better: 'up', ...more })
  assert.equal(glanceNumber(glance(1205)), '1,205')
  assert.equal(glanceNumber(glance(53980.4)), '53,980')
  assert.equal(glanceNumber(glance(253980)), '254K')
  assert.equal(glanceNumber(glance(10.34, { suffix: '%' })), '10.3%')
  assert.equal(glanceNumber(glance(4.99, { prefix: '$' })), '$4.99')
  assert.deepEqual(glanceChange(glance(1205, { previous: 1043 })), { way: 'up', text: '▲ 16%', tone: 'good', said: 'Up 16% on the period before' })
  // A position that rises is bad news.
  assert.equal(glanceChange(glance(10.3, { previous: 9.4, better: 'down' })).tone, 'bad')
  assert.deepEqual(glanceChange(glance(26, { previous: 32 })), { way: 'down', text: '▼ 19%', tone: 'bad', said: 'Down 19% on the period before' })
  assert.equal(glanceChange(glance(5, { previous: 5 })).text, '0%')
  assert.equal(glanceChange(glance(5, { previous: 0 })), undefined)
  assert.equal(glanceChange(glance(5)), undefined)
})

test('a tile chart fits its box, with the bars of the period counted strong', () => {
  assert.equal(glancePaths([1], 300, 70, false), null)
  const line = glancePaths([1, 3, 2], 300, 70, false)
  assert.match(line.line, /^M0 \d+(\.\d)?L150 3L300 /)
  assert.ok(line.area.startsWith(line.line) && line.area.endsWith('L300 70L0 70Z'))
  const bars = glancePaths([0, 5, 10, 2], 100, 40, true, 2)
  assert.deepEqual(bars.bars.map(b => b.strong), [false, false, true, true])
  for (const bar of bars.bars) assert.match(bar.d, /^M[\d.]+ 40V[\d.]+Q.*V40Z$/)
  // Below zero, bars hang from a zero line higher up, and still differ.
  const [low, lower, high] = glancePaths([-5, -10, 10], 100, 40, true).bars.map(b => b.d)
  const foot = (d) => Number(/V([\d.]+)H/.exec(d)[1])
  assert.ok(foot(lower) > foot(low))
  assert.match(high, /^M[\d.]+ 22V/)
  assert.equal(botColor({ color: 'mint' }), '#4fd6ad')
  assert.equal(botColor(undefined), '#e9e6f2')
  assert.equal(mixColor('#ffffff', '#000000', 0.5), '#808080')
})

test('the design receives only the snapshot and report text stays inside the data block', () => {
  const hostile = '</script><script>bad()</script>'
  const snapshot = {
    data: { visits: 12, apps: [{ name: hostile }] }, history: { visits: [{ at: 1, value: 12 }] }, refreshed: 1,
    reports: { visits: { file: 'weekly.json', modified: 1 } },
  }
  const html = artifactHtml({ ...snapshot, html: '<b>Design</b>', error: 'private error', sources: [{ target: 'private target' }] })
  assert.doesNotMatch(html, /private|<script>bad/)
  assert.deepEqual(JSON.parse(html.split('window.artifact=')[1].split('</script>')[0]), snapshot)
  assert.ok(html.endsWith('<b>Design</b>'))
})

test('the record bridge supplies current rows only and can only request a native editor', async () => {
  const { readPageMessage } = await import('../src/page.ts')
  const rows = [{ id: 'my-id', collection: 'logs', values: { text: '</script><script>attack()</script>' } }]
  const html = artifactHtml({ html: '', records: { rows, changes: ['deleted-secret'] }, collections: [{ name: 'logs' }, { name: 'empty' }] })
  assert.doesNotMatch(html, /deleted-secret|<script>attack/)
  const data = JSON.parse(html.split('window.artifact=')[1].split('</script>')[0])
  assert.deepEqual(data.records.logs, [{ id: 'my-id', values: rows[0].values }])
  assert.deepEqual(data.records.empty, [])
  const request = { openkumi: 'record', collection: 'logs', id: 'my-id', action: 'delete', artifactId: 'other', proposal: 'other' }
  for (const message of [request, JSON.stringify(request)]) {
    assert.deepEqual(readPageMessage(message), { kind: 'record', request: { collection: 'logs', id: 'my-id', values: undefined } })
  }
  for (const values of [[], { x: {} }, { x: null }, { x: 'x'.repeat(2049) }]) assert.equal(readPageMessage({ ...request, values }), null)
  assert.equal(readPageMessage({ openkumi: 'delete', id: 'my-id' }), null)
})

test('a page made from reports says when they were saved and offers to run the automation that writes them', () => {
  const automation = (id, patch) => ({
    id, botId: 'chef', title: id === 'weekly' ? 'Weekly numbers' : 'Backfill', trigger: { kind: 'time' }, enabled: true, nextRunAt: null, lastStatus: 'completed', ...patch,
  })
  const reports = { total: { file: '2026-04-08.json', modified: 2000 }, rows: { file: '2026-04-08.json', modified: 1000 } }
  const page = { botId: 'chef', data: { total: 1, rows: [] }, reports, writers: ['weekly', 'gone', 'backfill', 'watch', 'moved'] }
  const automations = [
    automation('weekly', { nextRunAt: 9000 }), automation('backfill', { enabled: false, nextRunAt: 5000 }), automation('other', { nextRunAt: 1 }),
    // A watch's next time is when it looks, not a run; an automation now another bot's is not offered.
    automation('watch', { trigger: { kind: 'watch' }, nextRunAt: 2000 }), automation('moved', { botId: 'other', nextRunAt: 3000 }),
  ]
  assert.equal(reportState({ data: { total: 1 }, reports: {} }, automations), undefined)
  const state = reportState(page, automations)
  assert.equal(state.saved, 2000)
  assert.deepEqual(state.writers.map(a => a.id), ['weekly', 'backfill', 'watch'])
  assert.equal(state.next, 9000)
  assert.equal(state.working, undefined)
  assert.equal(state.only, true)
  assert.equal(reportState({ ...page, data: { ...page.data, stars: 3 } }, automations).only, false)
  const asked = refreshQuestion(state, 'Chef')
  assert.equal(asked.title, 'Get new data?')
  assert.match(asked.text, /Chef’s model/)
  assert.deepEqual(asked.runs.map(r => [r.id, r.label]), [['weekly', 'Run “Weekly numbers”'], ['backfill', 'Run “Backfill”'], ['watch', 'Run “Backfill”']])
  assert.equal(asked.reread, 'Just refresh')
  const busy = refreshQuestion(reportState(page, [automation('weekly', { lastStatus: 'running' })]), 'Chef')
  assert.deepEqual(busy.runs, [])
  assert.match(busy.text, /“Weekly numbers” is writing a new report/)
  const alone = refreshQuestion(reportState({ ...page, writers: undefined }, automations), 'Chef')
  assert.deepEqual(alone.runs, [])
  assert.match(alone.text, /No automation writes this report, so ask Chef in chat/)
})
