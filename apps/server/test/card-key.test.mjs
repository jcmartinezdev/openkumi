// What an owner's yes to a card is bound to (src/cardKey.ts): the plan and the card as shown, not
// the fields that only help to draw it.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fingerprint } from '../src/cardKey.ts'

test('a card matches the same card asked before its drawing fields existed, and nothing else', () => {
  const key = '{"href":"/1/calendars/personal/physio.ics"}'
  // As a server before this change made it, and as one now makes it.
  const before = { kind: 'event', question: 'Move “Physio” to Fri 5 Dec · 09:00–10:00?', calendar: 'Personal', before: { title: 'Physio', when: 'Thu 4 Dec · 17:00–18:00' }, after: { title: 'Physio', when: 'Fri 5 Dec · 09:00–10:00' } }
  const now = { kind: 'event', question: before.question, calendar: 'Personal', color: '#ff2968', before: { title: 'Physio', when: before.before.when, day: '2026-12-04' }, after: { title: 'Physio', when: before.after.when, day: '2026-12-05' } }
  assert.equal(fingerprint(key, now), fingerprint(key, before))
  assert.notEqual(fingerprint(key, { ...now, after: { ...now.after, when: 'Fri 5 Dec · 10:00–11:00' } }), fingerprint(key, before), 'another time is another yes')
  assert.notEqual(fingerprint('{"href":"/1/calendars/personal/other.ics"}', now), fingerprint(key, before), 'and another event')

  // Mails listed by the time they came today, and by their day once it is tomorrow.
  const lines = [{ label: 'Bauhaus <news@bauhaus.example>', value: 'Werkzeugwochen · Thu 3 Dec 2026, 23:30' }]
  const tonight = { kind: 'call', question: 'Delete 1 mail in Inbox?', lines, mails: [{ from: 'Bauhaus <news@bauhaus.example>', subject: 'Werkzeugwochen', when: '23:30' }] }
  const tomorrow = { ...tonight, mails: [{ ...tonight.mails[0], when: '3 Dec' }] }
  assert.equal(fingerprint('{"delete":"INBOX"}', tomorrow), fingerprint('{"delete":"INBOX"}', tonight))
  assert.notEqual(fingerprint('{"delete":"INBOX"}', { ...tonight, lines: [{ ...lines[0], value: 'Another mail' }] }), fingerprint('{"delete":"INBOX"}', tonight))
})
