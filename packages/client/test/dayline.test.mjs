// The computer's line of the day: what it covers, and that nothing on it is drawn over something else.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BLOCK, layLine, lineRange, minutes } from '../src/dayline.ts'

test('the line covers 07:00 to 23:00, and whole hours more for anything outside them', () => {
  assert.deepEqual(lineRange([]), { from: 420, to: 1380 })
  assert.deepEqual(lineRange([minutes('06:30'), minutes('23:20')]), { from: 360, to: 1440 })
  assert.deepEqual(lineRange([minutes('00:10')]), { from: 0, to: 1380 })
  assert.equal(minutes('19:05'), 1145)
})

test('events that overlap, or whose blocks would, take lanes of their own, and every block can be read', () => {
  const line = layLine(960, [
    { item: 'sync', start: minutes('15:00'), end: minutes('15:45') },
    { item: 'call', start: minutes('15:15'), end: minutes('16:00') },
    { item: 'yoga', start: minutes('19:00'), end: minutes('20:00') },
    { item: 'late', start: minutes('22:15') },
  ], [])
  const at = Object.fromEntries(line.blocks.map((b) => [b.item, b]))
  assert.deepEqual([at.sync.lane, at.call.lane, at.yoga.lane], [0, 1, 0])
  assert.equal(line.eventLanes, 2)
  assert.ok(line.blocks.every((b) => b.width >= BLOCK && b.left >= 0 && b.left + b.width <= 960))
  // 60 pixels an hour: 15:00 is eight hours in.
  assert.equal(at.sync.left, 480)
  // One with no end is half an hour long, and kept on the line.
  assert.equal(at.late.end, minutes('22:45'))
  assert.equal(at.late.left + at.late.width, 960)
})

test('a block grows to fit its title, so a short event next to it moves to another lane', () => {
  const line = layLine(960, [
    { item: 'market', start: minutes('16:00'), end: minutes('17:00'), label: 'Christmas market with Sam' },
    { item: 'call', start: minutes('17:30'), end: minutes('18:00'), label: 'Call Mum' },
  ], [])
  const at = Object.fromEntries(line.blocks.map((b) => [b.item, b]))
  assert.ok(at.market.width > 60 && at.market.width <= 240)
  assert.ok(at.market.width >= 'Christmas market with Sam'.length * 7)
  assert.deepEqual([at.market.lane, at.call.lane], [0, 1])
})

test('runs close together go in different lanes, and words that would run off the end go before the face', () => {
  const line = layLine(960, [], [
    { item: 'sweep', at: minutes('13:00'), label: '13:00 Inbox sweep' },
    { item: 'post', at: minutes('13:10'), label: '13:10 Post to X and LinkedIn' },
    { item: 'bank', at: minutes('22:30'), label: '22:30 Check new bank transactions' },
    { item: 'brief', at: minutes('07:00'), label: '07:00 Morning summary' },
  ], minutes('12:12'))
  const at = Object.fromEntries(line.pins.map((p) => [p.item, p]))
  assert.notEqual(at.sweep.lane, at.post.lane)
  assert.equal(at.brief.lane, 0)
  assert.equal(at.bank.flip, true)
  assert.ok(at.bank.left + at.bank.width <= 960)
  assert.equal(at.sweep.flip, false)
  assert.equal(line.now, (minutes('12:12') - 420) * 960 / 960)
  assert.equal(layLine(960, [], [], minutes('05:00')).now, undefined)
})

test('a run whose words go before its face does not share a lane with one whose face starts just after it', () => {
  const line = layLine(960, [], [
    { item: 'bank', at: minutes('21:00'), label: '21:00 Check new bank transactions' },
    { item: 'pay', at: minutes('21:12'), label: '21:12 Pay' },
  ])
  const at = Object.fromEntries(line.pins.map((p) => [p.item, p]))
  assert.equal(at.bank.flip, true)
  assert.notEqual(at.bank.lane, at.pay.lane)
  // Each takes the room it is drawn in: the face centred on its time.
  assert.equal(at.pay.left, at.pay.x - 12)
  assert.equal(at.bank.left + at.bank.width, at.bank.x + 12)
})

test('hour marks thin out to every other hour on a short line', () => {
  assert.equal(layLine(960, [], []).hours.length, 17)
  assert.deepEqual(layLine(400, [], []).hours.map((h) => h.minute / 60), [7, 9, 11, 13, 15, 17, 19, 21, 23])
})
