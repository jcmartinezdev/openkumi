// A bot's browser gives each thread a window of its own, against a real (headless) Chrome. Chrome
// is asked for a new window through a page it has open, so a window asked for while another one
// closes (a sign-in's window closes itself once it is done) must still open, as a window of its own.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

process.env.OPENKUMI_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-windows-'))
// Where the vault's key goes in a test, instead of the keychain of whoever runs it.
process.env.OPENKUMI_VAULT_KEYS = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-windows-keys-'))
process.env.OPENKUMI_TELEMETRY = 'off'
const { browserFor, stopAllBrowsers } = await import('../src/browser.ts')

after(() => stopAllBrowsers())

test('a window asked for while another closes opens all the same, as a window of its own', async () => {
  const browser = browserFor('windows')
  // The first time the closing window is the only one there is; after that, the ones opened before stay beside it.
  for (let i = 0; i < 5; i++) {
    const closing = (await browser.pageFor(`done-${i}`, true)).close()
    const page = await browser.pageFor(`next-${i}`, true)
    await closing
    assert.equal(page.isClosed(), false, `the window opened as window ${i} closed is open`)
  }
  const { windows, tabs } = browser.state()
  const next = windows.filter((w) => w.threadId?.startsWith('next-'))
  assert.deepEqual(next.map((w) => w.threadId).sort(), ['next-0', 'next-1', 'next-2', 'next-3', 'next-4'])
  assert.equal(new Set(next.map((w) => w.id)).size, 5, 'each thread has a window of its own')
  for (const w of next) assert.equal(tabs.filter((t) => t.windowId === w.id).length, 1, `${w.threadId} has one tab`)
  assert.ok(!windows.some((w) => w.threadId?.startsWith('done-')), 'the closed ones are gone')
})
