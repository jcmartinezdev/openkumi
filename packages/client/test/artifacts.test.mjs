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
const { artifactHtml, useArtifactCard, useArtifactLabel, frequency } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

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
