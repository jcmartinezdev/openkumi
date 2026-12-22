// The line that ends the mail bots write: one setting for every bot and mailbox, in the language
// the person reads OpenKumi in, the same words the apps show; off for someone who had emptied the
// line a mailbox of a bot used to have of its own.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

// The server's modules keep their data in OPENKUMI_HOME, so it is set before they are loaded.
process.env.OPENKUMI_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-mail-line-'))
const { settings, updateSettings } = await import('../src/settings.ts')
const { emptiedLine, mailLine, settleMailSignature } = await import('../src/mail/line.ts')
const { HOME, botDir } = await import('../src/config.ts')
const { LANGUAGES } = await import('../../../packages/shared/src/i18n.ts')
after(() => fs.rmSync(process.env.OPENKUMI_HOME, { recursive: true, force: true }))
fs.mkdirSync(path.join(HOME, 'bots'), { recursive: true })

/** A bot as an older version left it: superpowers on, each with the line it kept for it. */
function olderBot(id, lines) {
  fs.mkdirSync(botDir(id), { recursive: true })
  fs.writeFileSync(path.join(botDir(id), 'bot.md'), `---\nname: ${id}\n---\n`)
  const settings = Object.fromEntries(Object.entries(lines).map(([power, signature]) => [power, { actions: {}, signature }]))
  fs.writeFileSync(path.join(botDir(id), 'superpowers.json'), JSON.stringify({ on: Object.keys(lines), settings }))
}

test('the line is on until the person switches it, and off from a start that finds they had emptied it for any mailbox before', () => {
  assert.equal(settings().mailSignature, null, 'never switched')
  // A line of their own, or as OpenKumi wrote it, is a line they kept; YouTube's empty line is not about mail.
  olderBot('kumi', { 'icloud-mail': 'Sent by Kumi, Jordan’s assistant', youtube: '' })
  olderBot('travel', { email: 'Sent by Travel, an assistant' })
  assert.equal(emptiedLine(), false)
  settleMailSignature()
  assert.equal(settings().mailSignature, null, 'nothing to carry over: on, and nothing written')
  assert.equal(fs.existsSync(path.join(HOME, 'settings.json')), false)
  assert.equal(mailLine(), 'Sent with OpenKumi, my AI assistant')

  olderBot('inbox', { gmail: '' })
  assert.equal(emptiedLine(), true, 'one mailbox of one bot is enough')
  settleMailSignature()
  assert.equal(settings().mailSignature, false)
  assert.equal(mailLine(), '')
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(HOME, 'settings.json'), 'utf8')), { mailSignature: false })
  // Switched on by the person, it stays on, though the old empty line is still there.
  updateSettings({ mailSignature: true })
  settleMailSignature()
  assert.equal(settings().mailSignature, true)
  updateSettings({ mailSignature: null })
  assert.equal(settings().mailSignature, true, 'nothing but on or off is taken: there is no going back to never switched')
})

test('the line is in the language the person reads OpenKumi in, in the words the apps show, and gone when it is switched off', async () => {
  updateSettings({ mailSignature: true })
  assert.equal(mailLine(), 'Sent with OpenKumi, my AI assistant', 'in English until an app says the language')
  for (const { id } of LANGUAGES) {
    updateSettings({ language: id })
    if (id === 'en') assert.equal(mailLine(), 'Sent with OpenKumi, my AI assistant')
    else {
      const mod = await import(`../../../packages/client/src/${id}.ts`)
      const words = mod[id] ?? mod.default?.[id] ?? mod.TRANSLATIONS?.[id]
      assert.equal(mailLine(), words['Sent with OpenKumi, my AI assistant'], `the apps show the same line in ${id}`)
    }
  }
  updateSettings({ mailSignature: false })
  assert.equal(mailLine(), '')
})
