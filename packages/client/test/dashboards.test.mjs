// What both apps share of dashboards: the chart coordinates that drive React Native and SVG alike,
// when a widget can be read, and what each starter makes.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

const bundle = await build({
  entryPoints: [new URL('../src/dashboards.tsx', import.meta.url).pathname],
  bundle: true, write: false, platform: 'node', format: 'esm', jsx: 'automatic',
  plugins: [{
    name: 'offline',
    setup(b) {
      b.onResolve({ filter: /^\.\/store$/ }, () => ({ path: 'store', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: `
        export const api = null, stateNow = null
        export const useStore = select => select({ dashboards: [{ id: 'existing', title: 'Renamed', mode: 'monitor' }] })
      ` }))
    },
  }],
})
const { dashboardHtml, withDesign, plot, draftItemOf, useDashboardCard, complete, fromStarter, widgetOf, spark, alertLine, modelUse } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

test('a chat card reviews its draft until that specific board is saved, then opens the saved board', () => {
  const spec = { title: 'Renamed', widgets: [{ title: 'Visitors' }, { title: 'Sales' }] }
  const card = useDashboardCard(37, { dashboardId: 'pending', spec })
  assert.equal(card.action, 'Review dashboard')
  assert.equal(card.detail, 'Visitors · Sales')
  assert.equal(draftItemOf(card.id), 37)
  const saved = useDashboardCard(37, { dashboardId: 'existing', spec: { ...spec, title: 'Original' } })
  assert.equal(saved.id, 'existing')
  assert.equal(saved.title, 'Renamed')
  assert.equal(saved.action, 'Open dashboard')
  assert.equal(draftItemOf(saved.id), undefined)
})

test('a draft from reports says which report and shows its numbers as the report wrote them', () => {
  const report = (field) => ({ title: field, source: 'report', target: 'files/weekly/YYYY-MM-DD.json', field: 'kpi:' + field, every: 60 })
  const spec = { title: 'Weekly', widgets: [report('Visitors'), report('Impressions')] }
  const at = 1, file = '2026-03-02.json', modified = 2
  const card = useDashboardCard(5, { dashboardId: 'pending', spec, readings: { [spec.widgets[0].id]: { at, value: 1234, report: { file, modified } } } })
  assert.equal(card.detail, 'Bot report · 2026-03-02.json · Hourly')
  const kilo = useDashboardCard(5, { dashboardId: 'pending', spec: { ...spec, widgets: [{ ...spec.widgets[1], id: 'k' }] }, readings: { k: { at, value: 15300, report: { file, modified, unit: 'k' } } } })
  assert.deepEqual(kilo.metrics.map((m) => m.value), ['15.3k'])
  assert.equal(complete({ ...widgetOf('report'), title: 'T', target: 'files/weekly/YYYY-MM-DD.json', field: 'kpi:Visitors' }), true)
  assert.equal(complete({ ...widgetOf('report'), title: 'T', target: 'weekly.json', field: 'x' }), false)
})

test('gaps for failed checks and for sleep, no fabricated zeroes', () => {
  const values = [1, null, 2, 0, 8]
  const points = values.map((value, i) => ({ at: (i === 4 ? 10 : i) * 60000, value }))
  const dots = plot(points, false, 1)
  assert.deepEqual(dots.map(d => d.gap), [true, true, false, true])
  assert.deepEqual(dots.map(d => d.point.value), [1, 2, 0, 8])
  assert.equal(plot([{at:0,value:null}], true, 1).length, 0)
})

test('chart size is bounded for flat history and a single spike is visible', () => {
  const points = Array.from({ length: 3000 }, (_, at) => ({at,value: at===1777?190:3}))
  const dots = plot(points, false, 15)
  assert.ok(dots.length <= 360)
  assert.ok(dots.some(d => d.point.value === 190))
  assert.ok(dots.every(d => Number.isFinite(d.x) && Number.isFinite(d.y)))
})

test('a widget is read only once it has all its source needs', () => {
  const titled = (source, more = {}) => ({ ...widgetOf(source), title: 'T', ...more })
  assert.equal(complete(titled('runs')), true)
  assert.equal(complete(titled('runs', { title: ' ' })), false)
  assert.equal(complete(titled('json', { target: 'https://api.example.org/feed' })), false)
  assert.equal(complete(titled('json', { target: 'http://api.example.org/feed', field: 'a.b' })), false)
  assert.equal(complete(titled('json', { target: 'https://api.example.org/feed', field: 'a.b' })), true)
  // PostHog through the bot's superpower needs only the event; with a key, a numeric project too.
  assert.equal(complete(titled('posthog', { field: 'signed_up' })), true)
  assert.equal(complete(titled('posthog', { field: 'signed_up', account: 'key' })), false)
  assert.equal(complete(titled('posthog', { field: 'signed_up', account: 'key', target: '42' })), true)
  assert.equal(complete(titled('sentry', { target: '42', field: 'org' })), false)
  assert.equal(complete(titled('sentry', { account: 'sentry', target: '42', field: 'org' })), true)
  assert.equal(complete(titled('linear', { target: 'ENG' })), true)
})

test('each starter makes widgets the server accepts, and opens the one still to set up', () => {
  const keys = (source) => (source === 'sentry' ? ['sentry-key'] : [])
  const activity = fromStarter('activity', keys)
  assert.deepEqual(activity.spec.widgets.map((w) => [w.source, w.chart]), [['runs', 'bars'], ['tokens', 'line']])
  assert.equal(activity.open, undefined)
  assert.ok(activity.spec.widgets.every(complete))
  const sentry = fromStarter('sentry', keys)
  assert.equal(sentry.spec.widgets[0].account, 'sentry-key')
  assert.equal(sentry.open, sentry.spec.widgets[0].id)
  const ids = ['activity', 'web', 'posthog', 'sentry', 'linear'].flatMap((id) => fromStarter(id, keys).spec.widgets.map((w) => w.id))
  assert.equal(new Set(ids).size, ids.length)
  assert.ok(ids.every((id) => /^[a-zA-Z0-9-]{1,48}$/.test(id)))
  assert.equal(fromStarter('linear', keys).spec.widgets[0].chart, 'list')
  assert.equal(fromStarter('nothing', keys).spec.widgets.length, 0)
})

test('a list says what an alert watches and whether a model is asked', () => {
  const spec = { title: 'D', mode: 'alert', commentary: false, rule: { widget: 'a', below: true, threshold: 0.83 }, widgets: [{ ...widgetOf('json'), id: 'a', title: 'Pound' }] }
  assert.equal(alertLine(spec), 'Pound below 0.83')
  assert.equal(alertLine({ ...spec, mode: 'monitor' }), '')
  assert.equal(modelUse(spec), 'No model')
  assert.equal(modelUse({ ...spec, mode: 'investigate' }), 'Model on each crossing')
  assert.equal(modelUse({ ...spec, commentary: true }), 'Model after each refresh')
  assert.deepEqual(spark([2, 4, 6]), [0, 0.5, 1])
  assert.deepEqual(spark([3, 3]), [0.5, 0.5])
})

test('a redesigned board binds by source, survives reordering and keeps report strings inside the data block', () => {
  const first = { id: 'a', title: 'Visits', source: 'report', target: 'files/data.json', field: 'visits' }
  const second = { ...first, id: 'b', title: 'Clicks', field: 'clicks' }
  const board = { title: 'Traffic', spec: { widgets: [second, first], rule: { widget: 'b', threshold: 10 } } }
  const view = { ids: ['w1', 'w2'], html: '<b>Design</b>', table: { widget: 'w1', field: 'rows', columns: ['app'] } }
  const draft = { title: 'Traffic', widgets: [{ ...first, id: 'w1' }, { ...second, id: 'w2' }], view }
  const spec = withDesign(board, draft)
  assert.deepEqual(spec.view.ids, ['a', 'b'])
  assert.equal(spec.view.table.widget, 'a')
  assert.deepEqual(spec.rule, board.spec.rule)
  assert.equal(withDesign({ ...board, status: 'archived' }, draft), undefined)
  assert.equal(withDesign(board, { ...draft, title: 'Something else' }), undefined)
  assert.equal(withDesign(board, { ...draft, widgets: [{ ...first, field: 'different' }] }), undefined)
  const hostile = '</script><script>bad()</script>'
  const html = dashboardHtml(spec, {
    b: { latest: { value: 5, at: 123 }, error: 'private error' }, a: { latest: { value: 12, at: 122 } },
  }, { ...board, history: { a: [{ at: 122, value: 12 }] } }, [{ app: hostile }])
  assert.doesNotMatch(html, /private error|files\/data|<script>bad/)
  const data = JSON.parse(html.split('window.dashboard=')[1].split('</script>')[0])
  assert.deepEqual(data.widgets.map(w => w.value), [12, 5])
  assert.equal(data.widgets[0].history.length, 1)
  assert.equal(data.widgets[1].stale, true)
  assert.equal(data.rows[0].app, hostile)
  const edited = { ...spec, widgets: [second, { ...first, field: 'clicks' }] }
  const previous = { ...board, history: { a: [{ at: 122, value: 12 }] } }
  assert.doesNotMatch(dashboardHtml(edited, {}, previous), /"value":12/)
  assert.doesNotMatch(dashboardHtml(spec, { a: { binding: 'replacement' } }, previous), /"value":12|replacement/)
})
