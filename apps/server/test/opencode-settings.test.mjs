import { opencodeBin } from './fixtures/opencode-bin.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-opencode-settings-'))
process.env.OPENKUMI_HOME = home
after(() => fs.rmSync(home, { recursive: true, force: true }))
const { settings, updateSettings } = await import('../src/settings.ts')
const { cleanEnv, findBinary } = await import('../src/providers/cli.ts')

test('OpenCode path defaults to discovery and the environment override wins', () => {
  assert.equal(settings().opencodePath, '')
  const configured = path.join(home, 'missing program')
  updateSettings({ opencodePath: configured })
  assert.equal(settings().opencodePath, configured)
  process.env.OPENKUMI_OPENCODE_BIN = process.execPath
  assert.equal(findBinary('opencode', 'OPENKUMI_OPENCODE_BIN', settings().opencodePath), process.execPath)
  delete process.env.OPENKUMI_OPENCODE_BIN
})

test('other CLI providers do not inherit an OpenCode session or config', () => {
  process.env.OPENCODE_SESSION_ID = 'parent'
  process.env.OPENCODE_CONFIG_CONTENT = '{}'
  const env = cleanEnv()
  assert.equal(env.OPENCODE_SESSION_ID, undefined)
  assert.equal(env.OPENCODE_CONFIG_CONTENT, undefined)
})

test('changing the configured OpenCode path refreshes the registered provider', async () => {
  const missing = path.join(home, 'no-such-program')
  for (const engine of ['CLAUDE', 'CODEX', 'GROK', 'AGY']) process.env[`OPENKUMI_${engine}_BIN`] = missing
  delete process.env.OPENKUMI_OPENCODE_BIN
  const { getProvider, providersLooked } = await import('../src/providers/index.ts')
  const provider = getProvider('opencode')
  updateSettings({ opencodePath: opencodeBin() })
  await providersLooked()
  assert.equal(provider.info().connected, true)
  updateSettings({ opencodePath: missing })
  await providersLooked()
  assert.equal(provider.info().connected, false)
  assert.equal(provider.info().detail, 'Not found')
})
