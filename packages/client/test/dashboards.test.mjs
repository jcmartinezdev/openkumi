// The same chart coordinates drive both React Native and SVG.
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
const { plot, draftItemOf, useDashboardCard } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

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
