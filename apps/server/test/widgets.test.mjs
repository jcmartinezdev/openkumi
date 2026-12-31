// What a phone's widgets ask for: little, in the owner's order, and nothing of a bot that is gone.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'kumi-widgets-'))
Object.assign(process.env, { OPENKUMI_HOME: home, OPENKUMI_MOCK: '1', OPENKUMI_VAULT_KEYS: path.join(home, 'keys') })
const db = await import('../src/db.ts')
const { createBot } = await import('../src/bots.ts')
const { updateSettings } = await import('../src/settings.ts')
const automations = await import('../src/automations.ts')
const { widgetState } = await import('../src/widgets.ts')
after(async () => {
  await (await import('../src/mcp.ts')).closeAll()
  db.closeDb()
  fs.rmSync(home, { recursive: true, force: true })
})

/** An artifact as it is kept, with more to it than a widget is told. */
const put = (id, botId, edited, more = {}) => db.saveArtifact({ id, botId, title: id, description: 'About it', revision: 1, edited, every: 60, refreshed: 5, attempted: 5, html: '<p>secret</p>', sources: [], data: {}, history: {}, reports: {}, ...more })

test('the widgets are told of the artifacts, bots and automations, and no more', async () => {
  const main = (await createBot({ name: 'Kumi', provider: 'mock' })).id
  const scout = (await createBot({ name: 'Scout', provider: 'mock' })).id
  const chef = (await createBot({ name: 'Chef', provider: 'mock' })).id
  assert.equal(widgetState().main, main)
  assert.deepEqual(widgetState().bots.map((bot) => bot.id), [main, scout, chef])
  // The owner's order is the widgets' too; "last talked with first" is not, since they would never stand still.
  updateSettings({ botSort: 'manual', botOrder: [chef, main, scout], hiddenBots: [scout, main] })
  const { bots } = widgetState()
  assert.deepEqual(bots.map((bot) => bot.id), [chef, main, scout])
  assert.deepEqual(bots.map((bot) => !!bot.hidden), [false, false, true], 'the main assistant is never hidden')
  assert.deepEqual(Object.keys(bots[0]).sort(), ['emoji', 'id', 'name'])
  updateSettings({ botSort: 'recent' })
  assert.deepEqual(widgetState().bots.map((bot) => bot.id), [main, scout, chef])

  const glance = { label: 'Visits', value: 12, previous: 10, series: [1, 2, 3], chart: 'line', better: 'up' }
  put('older', scout, 1, { glance })
  put('newer', chef, 2, { error: 'Could not read it: /private/path' })
  put('orphan', 'gone', 3)
  const { artifacts } = widgetState()
  assert.deepEqual(artifacts.map((one) => one.id), ['newer', 'older'])
  assert.deepEqual(artifacts[1], { id: 'older', botId: scout, title: 'older', every: 60, refreshed: 5, glance })
  assert.equal(artifacts[0].failed, true)
  assert.ok(!JSON.stringify(artifacts).includes('/private/path'))

  const made = await automations.createAutomation({ botId: scout, title: 'News', prompt: 'Read the news', trigger: { kind: 'time', schedule: { type: 'daily', time: '07:00', days: [] } } }, 'user')
  assert.deepEqual(widgetState().automations, [{ id: made.id, botId: scout, title: 'News', lastRunAt: null, lastStatus: null }])
})
