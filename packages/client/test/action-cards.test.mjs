// How both apps draw what a bot asked to do (src/actionCards.ts): the word for how it went, the
// yes button, an event's tile and what moved, someone's mark, and when it was answered.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-action-cards-'))
let cards
before(async () => {
  const bundle = path.join(out, 'action-cards.mjs')
  await build({ entryPoints: [path.join(import.meta.dirname, '../src/actionCards.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning' })
  cards = await import(bundle)
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

test('how it went is said in the words of what was asked', () => {
  const mail = { kind: 'mail', question: 'Send this mail to Lena?' }
  assert.deepEqual(['allowed', 'declined', 'drafted', 'failed'].map((a) => cards.outcomeWord(a, mail)), ['Sent', 'Not sent', 'Kept as draft', 'Failed'])
  const move = { kind: 'event', question: 'Move “Physio” to Fri 5 Dec, 09:00?' }
  assert.deepEqual([cards.outcomeWord('allowed', move), cards.outcomeWord('declined', move)], ['Moved', 'Not moved'])
  const remove = { kind: 'call', question: 'Delete 3 conversations?' }
  assert.deepEqual([cards.outcomeWord('allowed', remove), cards.outcomeWord('declined', remove)], ['Deleted', 'Kept'], 'what was not deleted was kept')
  const other = { kind: 'call', question: 'Comment on designs in Canva?' }
  assert.deepEqual([cards.outcomeWord('allowed', other), cards.outcomeWord('declined', other)], ['Done', 'Not done'])
  assert.equal(cards.outcomeWord('allowed'), 'Done', 'an answer without its card')
})

test('the yes button says what it does', () => {
  assert.equal(cards.yesLabel({ kind: 'mail', question: 'Send this mail to Lena?' }), 'Send')
  assert.equal(cards.yesLabel({ kind: 'event', question: 'Add “Elektriker” on Thu 11 Dec?' }), 'Add it')
  assert.equal(cards.yesLabel({ kind: 'event', question: 'Answer “Maybe” to “Elternabend”?' }), 'Answer it')
  assert.equal(cards.yesLabel({ kind: 'call', question: 'Comment on designs in Canva?' }), 'Allow')
})

test('an event shows its day on a tile, and what it was only when that changes', () => {
  assert.deepEqual(cards.dayTile('2026-12-05'), { month: 'DEC', date: '5', weekday: 'Sat' })
  assert.equal(cards.dayTile('Fri 5 Dec'), null)
  assert.equal(cards.dayTile(undefined), null)
  const before = { title: 'Physio', when: 'Thu 4 Dec · 17:30–18:15' }
  const after = { title: 'Physio', when: 'Fri 5 Dec · 09:00–09:45' }
  const none = { people: [], details: [] }
  assert.deepEqual(cards.eventShown({ kind: 'event', calendar: 'Home', before, after }), { event: after, was: { ...none, when: before.when }, gone: false })
  assert.deepEqual(cards.eventShown({ kind: 'event', calendar: 'Home', before, after: { ...before, title: 'Physio (new room)' } }).was, { ...none, title: 'Physio' }, 'a change that keeps the time shows the old title, and no time struck out')
  const invited = { ...before, where: 'Am Markt 1', people: ['Anna <anna@example.com>', 'Ben <ben@example.com>'], details: ['Notes: Bring the plan', 'Alerts: 15 min before'] }
  const fewer = { ...invited, where: 'Am Markt 2', people: ['ANNA <Anna@example.com>'], details: ['Alerts: 15 min before'] }
  assert.deepEqual(cards.eventShown({ kind: 'event', calendar: 'Home', before: invited, after: fewer }).was, { people: ['Ben <ben@example.com>'], details: ['Notes: Bring the plan'], where: 'Am Markt 1' }, 'who is taken off, and what goes, is shown')
  assert.deepEqual(cards.eventShown({ kind: 'event', calendar: 'Home', after }).was, none, 'a new event changes nothing')
  for (const answer of ['declined', 'failed']) assert.deepEqual(cards.eventShown({ kind: 'event', calendar: 'Home', before, after }, answer), { event: before, was: none, gone: false }, `a move ${answer}: the event as it stands`)
  assert.deepEqual(cards.eventShown({ kind: 'event', calendar: 'Home', before, after }, 'allowed').was, { ...none, when: before.when }, 'a move done: what it was, struck out')
  assert.equal(cards.eventShown({ kind: 'event', calendar: 'Home', before }).gone, true, 'a delete, waiting')
  assert.equal(cards.eventShown({ kind: 'event', calendar: 'Home', before }, 'allowed').gone, true, 'a delete, done')
  assert.equal(cards.eventShown({ kind: 'event', calendar: 'Home', before }, 'declined').gone, false, 'a delete said no to left it as it was')
  assert.equal(cards.eventShown({ kind: 'event', calendar: 'Home' }), null)
  assert.equal(cards.calendarColour({ calendar: 'Home', color: '#ff9500' }), '#ff9500', 'the calendar’s own colour')
  assert.match(cards.calendarColour({ calendar: 'Home', color: 'red;background:url(x)' }), /^hsl\(\d+, 68%, 48%\)$/, 'nothing but a colour is drawn')
  assert.equal(cards.calendarColour({ calendar: 'Home' }), cards.calendarColour({ calendar: 'Home' }), 'without one, the same for the same calendar')
  assert.deepEqual(cards.detailKind('Notes: Bring the key\nand the plan'), { kind: 'notes', text: 'Bring the key\nand the plan' })
  assert.deepEqual(cards.detailKind('Alerts: 15 min before'), { kind: 'alerts', text: '15 min before' })
  assert.deepEqual(cards.detailKind('From Anna'), { kind: 'other', text: 'From Anna' })
})

test('people are shown by name, with their address', () => {
  assert.deepEqual(cards.person('Lena Brandt <lena@example.com>'), { name: 'Lena Brandt', address: 'lena@example.com' })
  assert.deepEqual(cards.person('"Office, School" <office@school.example>'), { name: 'Office, School', address: 'office@school.example' })
  assert.deepEqual(cards.person('<only@example.com>'), { name: '', address: 'only@example.com' })
  assert.deepEqual(cards.person('plain@example.com'), { name: '', address: 'plain@example.com' })
  assert.equal(cards.initials('Lena Brandt <lena@example.com>'), 'LB')
  assert.equal(cards.initials('Marco Gärten von Hof <m@example.com>'), 'MG')
  assert.equal(cards.initials('info@marco-gaerten.de'), 'I')
  assert.equal(cards.initials('Ölbaum'), 'Ö')
  assert.equal(cards.hueOf('Lena <lena@example.com>'), cards.hueOf('LENA@example.com'), 'the same person, the same colour')
  assert.ok(cards.hueOf('a@example.com') >= 0 && cards.hueOf('a@example.com') < 360)
})

test('when it was answered is said shortly', () => {
  const now = new Date(2026, 11, 3, 15, 0).getTime()
  assert.equal(cards.shortWhen(new Date(2026, 11, 3, 10, 6).getTime(), now), '10:06')
  assert.equal(cards.shortWhen(new Date(2026, 11, 1, 9, 5).getTime(), now), 'Tue 09:05')
  assert.equal(cards.shortWhen(new Date(2026, 10, 20, 9, 5).getTime(), now), '20 Nov')
  assert.equal(cards.shortWhen(new Date(2025, 10, 20, 9, 5).getTime(), now), '20 Nov 2025')
})
