// What the phone's first screen says (src/today.ts): the greeting, the bots that wait for their
// owner, the automations coming up, and the line beside each bot.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'

// Bundled as the apps bundle it, but without the store, which keeps a connection going that nothing here needs.
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-today-'))
const noStore = {
  name: 'no-store',
  setup(bundling) {
    bundling.onResolve({ filter: /^\.\/store$/ }, () => ({ path: 'store', namespace: 'left-out' }))
    bundling.onLoad({ filter: /.*/, namespace: 'left-out' }, () => ({
      contents: 'export class ApiError extends Error {}; export const api = () => Promise.resolve(); export const useStore = () => {}; export const assume = () => {}; export const onState = () => {}; export const onEnvironmentChange = () => {}',
      loader: 'js',
    }))
  },
}
let today
before(async () => {
  const bundle = path.join(out, 'today.mjs')
  await build({ entryPoints: [path.join(import.meta.dirname, '../src/today.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning', plugins: [noStore] })
  today = await import(bundle)
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

const bot = (id) => ({ id, name: id })
const chat = (botId, more = {}) => ({ id: `t_${botId}`, botId, parentId: null, archivedAt: null, kind: 'chat', status: 'idle', held: false, told: 0, readTo: 0, flag: null, approvals: [], ...more })
const flag = (kind, reason, more = {}) => ({ kind, reason, item: 1, at: 1, ...more })
const standing = (threads, more = {}) => ({ threads, browsers: {}, queue: [], ...more })
const at = (hour) => new Date(2026, 11, 9, hour, 30)

test('the greeting follows the clock, and uses a name only when it is one', () => {
  assert.equal(today.greeting('Juan', at(9)), 'Good morning, Juan')
  assert.equal(today.greeting('Juan', at(13)), 'Good afternoon, Juan')
  assert.equal(today.greeting('Juan', at(21)), 'Good evening, Juan')
  assert.equal(today.greeting('Juan', at(2)), 'Good evening, Juan', 'the small hours are still the evening')
  assert.equal(today.greeting('', at(9)), 'Good morning')

  // The first word of the name they chose; the name of their account alone is not one.
  assert.equal(today.greetingName('Juan Cruz', 'jcmartinezdev'), 'Juan')
  assert.equal(today.greetingName('jcmartinezdev', 'jcmartinezdev'), '')
  assert.equal(today.greetingName('Juan Cruz', 'juan-cruz'), '', 'the account’s name written as a name is still the account’s')
  assert.equal(today.greetingName('  ', 'diana'), '')
})

test('the bots that wait: the ones that need their owner first, then what there is to read, each in the order given', () => {
  const approval = { id: 'ap_1', card: { kind: 'mail', question: 'Send the reply to the Kita?' } }
  const threads = [
    chat('kumi', { told: 5, readTo: 2 }),
    chat('company', { flag: flag('read', 'The VAT return is due tomorrow') }),
    chat('family', { flag: flag('answer', 'Send the reply to the Kita?', { approval: 'ap_1' }), approvals: [approval] }),
    chat('property', { status: 'running' }),
    chat('finance', { flag: flag('answer', 'Which account?') }),
    // Set aside: what was raised there went along to the current one.
    chat('social', { id: 't_old', archivedAt: 1, flag: flag('answer', 'Old') }),
    chat('social'),
  ]
  const waiting = today.waitingBots(['kumi', 'company', 'family', 'property', 'finance', 'social'].map(bot), standing(threads))
  assert.deepEqual(waiting.map((w) => [w.bot.id, w.attention.mark, w.attention.reason]), [
    ['family', 'needs', 'Send the reply to the Kita?'],
    ['finance', 'needs', 'Which account?'],
    ['company', 'read', 'The VAT return is due tomorrow'],
  ])
  // Only what it waits for a yes to can be answered where it is shown.
  assert.deepEqual(waiting.map((w) => w.approval?.id), ['ap_1', undefined, undefined])
  assert.equal(waiting[0].thread.id, 't_family')
})

test('a yes is offered only for what the mark is about, and not for a question of the service’s own', () => {
  const approval = { id: 'ap_1', card: { kind: 'call', question: 'Delete 3 mails?' } }
  const waits = (thread, more) => today.waitingBots([bot('mail')], standing([thread], more))[0]
  const thread = chat('mail', { flag: flag('answer', 'Delete 3 mails?', { approval: 'ap_1' }), approvals: [approval] })
  assert.equal(waits(thread).approval.id, 'ap_1')
  // Waiting in its browser comes first: the card is then about that.
  const inBrowser = waits(thread, { browsers: { mail: { windows: [{ threadId: 't_mail', request: 'Sign in for me' }] } } })
  assert.deepEqual([inBrowser.attention.reason, inBrowser.approval], ['Sign in for me', undefined])
  // The service asks, with answers of its own.
  assert.equal(waits({ ...thread, approvals: [{ ...approval, asks: { question: 'Trust this sender?', options: [] } }] }).approval, undefined)
  // Answered on another device meanwhile.
  assert.equal(waits({ ...thread, approvals: [] }).approval, undefined)
})

test('up next: what is running first, then the soonest, and only what is switched on', () => {
  const now = new Date(2026, 11, 9, 9, 16).getTime()
  const time = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()
  const automation = (id, more) => ({ id, botId: 'kumi', title: id, enabled: true, nextRunAt: null, lastStatus: 'completed', ...more })
  const list = [
    automation('tomorrow', { nextRunAt: time(10, 7) }),
    automation('paused', { enabled: false, nextRunAt: time(9, 9, 30) }),
    automation('noon', { nextRunAt: time(9, 12) }),
    automation('running', { lastStatus: 'running', nextRunAt: time(9, 15) }),
    automation('on a webhook'),
    automation('soon', { nextRunAt: time(9, 9, 22) }),
  ]
  assert.deepEqual(today.upNext(list, now).map((c) => [c.automation.id, c.when, c.running]), [
    ['running', 'Now', true],
    ['soon', '09:22', false],
    ['noon', '12:00', false],
    ['tomorrow', 'Tomorrow 07:00', false],
  ])
  assert.deepEqual(today.upNext([], now), [])
})

test('up next leaves out what the screen does not name, and counts what of that is still at work', () => {
  const now = new Date(2026, 11, 10, 11, 7).getTime()
  const time = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()
  const watch = { kind: 'watch', watch: { on: 'tool', tool: 'mcp__mail__search', arguments: {}, track: ['id'], every: 15 } }
  const daily = { kind: 'time', schedule: { type: 'daily', time: '15:00', days: [] } }
  const automation = (id, more) => ({ id, botId: 'kumi', title: id, enabled: true, nextRunAt: null, lastStatus: 'completed', onHome: null, trigger: daily, ...more })
  const list = [
    automation('inbox triage', { trigger: watch, nextRunAt: time(10, 11, 22) }),
    automation('company inbox', { trigger: watch, lastStatus: 'running', nextRunAt: time(10, 11, 22) }),
    automation('every ten minutes', { trigger: { kind: 'time', schedule: { type: 'interval', minutes: 10 } }, nextRunAt: time(10, 11, 10) }),
    automation('school check', { nextRunAt: time(10, 15) }),
    automation('hidden by hand', { onHome: false, nextRunAt: time(10, 12) }),
    automation('a watch shown by hand', { trigger: watch, onHome: true, nextRunAt: time(10, 11, 30) }),
    automation('on a webhook', { trigger: { kind: 'hook', hook: { power: 'linear', app: 'Linear', events: [] } } }),
    automation('paused watch', { trigger: watch, enabled: false }),
    automation('done', { onHome: false, trigger: { kind: 'time', schedule: { type: 'once', at: time(9, 8) } } }),
  ]
  assert.deepEqual(today.upNext(list, now).map((c) => [c.automation.id, c.when, c.running]), [
    ['a watch shown by hand', '11:30', false],
    ['school check', '15:00', false],
  ])
  // Two watches, the one every ten minutes, the one hidden by hand and the webhook; not the paused one, nor the one that will not run again.
  assert.equal(today.offHome(list), 5)
  assert.equal(today.offHome([]), 0)
})

test('the line beside a bot: why it waits, how it stands, or the first line of what it last said, without its Markdown', () => {
  const line = (attention, thread) => today.rowLine({ reason: '', ...attention }, thread)
  const said = chat('kumi', { last: '## Done\n\nThe **dentist** is moved to [Thursday](https://example.com).' })
  assert.deepEqual(line({ mark: null }, said), { text: 'Done', tone: 'plain' })
  assert.deepEqual(line({ mark: 'new' }, chat('kumi', { last: 'The **dentist** is moved to `Thursday`.' })), { text: 'The dentist is moved to Thursday.', tone: 'new' })
  assert.deepEqual(line({ mark: 'needs', reason: 'Which flight?' }, said), { text: 'Which flight?', tone: 'new' })
  assert.deepEqual(line({ mark: 'read', reason: 'The review moved' }, said), { text: 'The review moved', tone: 'new' })
  assert.deepEqual(line({ mark: 'working' }, said), { text: 'Working…', tone: 'working' })
  assert.deepEqual(line({ mark: 'failed' }, said), { text: 'Stopped with an error', tone: 'failed' })
  // Nothing said yet, or a server from before conversations said how they left off.
  assert.deepEqual(line({ mark: null }, chat('kumi')), { text: '', tone: 'plain' })
  assert.deepEqual(line({ mark: null }, undefined), { text: '', tone: 'plain' })
})
