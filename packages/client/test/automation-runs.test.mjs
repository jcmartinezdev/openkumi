// How a run of an automation is said to have gone, in both apps' lists of runs (src/automations.ts):
// "Done" is a run that was passed on to the conversation, "Nothing new" one that found nothing and
// stayed among the runs.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'

// Bundled as the apps bundle it, but without the store, which keeps a connection going that nothing here needs.
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-automation-runs-'))
const noStore = {
  name: 'no-store',
  setup(bundling) {
    bundling.onResolve({ filter: /^\.\/store$/ }, () => ({ path: 'store', namespace: 'left-out' }))
    bundling.onLoad({ filter: /.*/, namespace: 'left-out' }, () => ({ contents: 'export const api = () => Promise.resolve(); export const useStore = () => undefined', loader: 'js' }))
  },
}
let automations
before(async () => {
  const bundle = path.join(out, 'automations.mjs')
  await build({ entryPoints: [path.join(import.meta.dirname, '../src/automations.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning', plugins: [noStore] })
  automations = await import(bundle)
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

const run = (id, more = {}) => ({ id, botId: 'kumi', parentId: 't_chat', kind: 'automation', automationId: 'auto_1', status: 'idle', reported: true, nothingNew: false, createdAt: 1, ...more })
const automation = (more = {}) => ({ id: 'auto_1', botId: 'kumi', onlyNews: true, lastStatus: 'completed', lastThreadId: 't_last', ...more })

test('a run that was passed on is done, and one that found nothing says so', () => {
  assert.equal(automations.runStatus(run('t_last'), automation()), 'Done')
  assert.equal(automations.runStatus(run('t_last', { nothingNew: true }), automation()), 'Nothing new')
  // An earlier run says it of itself, and so does one that ended with "Nothing to report." while the setting was off.
  assert.equal(automations.runStatus(run('t_before', { nothingNew: true }), automation({ onlyNews: false })), 'Nothing new')
  assert.equal(automations.runStatus(run('t_before'), automation()), 'Done')
})

test('running, failed and stopped come first, and a server from before says done', () => {
  assert.equal(automations.runStatus(run('t_last', { status: 'running', nothingNew: true }), automation({ lastStatus: 'running' })), 'Running')
  assert.equal(automations.runStatus(run('t_last', { status: 'error' }), automation({ lastStatus: 'failed' })), 'Failed')
  // A run that found nothing, written to by the owner afterwards and stopped there, is stopped.
  assert.equal(automations.runStatus(run('t_last', { nothingNew: true }), automation({ lastStatus: 'stopped' })), 'Stopped')
  // A time missed afterwards, or a run that could not start, has no run of its own: the one before keeps how it went.
  assert.equal(automations.runStatus(run('t_last', { nothingNew: true }), automation({ lastStatus: 'missed' })), 'Nothing new')
  assert.equal(automations.runStatus(run('t_last'), automation({ lastStatus: 'failed', lastError: 'No such bot' })), 'Done')
  assert.equal(automations.runStatus(run('t_last', { reported: false }), automation({ lastStatus: 'missed' })), 'Stopped')
  // An earlier run that was stopped was never passed on, so it is not done.
  assert.equal(automations.runStatus(run('t_before', { reported: false }), automation()), 'Stopped')
  // The latest run has ended and is about to be passed on.
  assert.equal(automations.runStatus(run('t_last', { reported: false }), automation()), 'Done')
  const { nothingNew, ...older } = run('t_last')
  assert.equal(automations.runStatus(older, automation({ onlyNews: undefined })), 'Done')
})

test('the latest run, as the phone shows it beside the automation', () => {
  assert.equal(automations.lastRunStatus(automation(), [run('t_last', { nothingNew: true }), run('t_before')]), 'Nothing new')
  assert.equal(automations.lastRunStatus(automation(), [run('t_last')]), 'Done')
  // Before its runs are fetched, all that is known is how it ended.
  assert.equal(automations.lastRunStatus(automation(), []), 'Done')
  assert.equal(automations.lastRunStatus(automation({ lastStatus: 'failed' }), [run('t_last', { status: 'error' })]), 'Failed')
  assert.equal(automations.lastRunStatus(automation({ lastStatus: 'missed', lastThreadId: 't_before' }), [run('t_before', { nothingNew: true })]), 'Missed')
  assert.equal(automations.lastRunStatus(automation({ lastStatus: null }), []), null)
})
