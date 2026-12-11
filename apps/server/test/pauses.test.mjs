// When something can be said on a call (src/pauses.ts): never while the caller speaks or has only just
// stopped; added to what the voice is saying while it speaks; otherwise once the line has been quiet,
// for a short while for what the caller wants to hear, for longer for what is only said in passing.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CALLER_PAUSE, GAP, PAUSE, whenToSay } from '../src/pauses.ts'

test('what waits to be said is never said over the caller, is added to what the voice is saying, and otherwise waits for a pause', () => {
  const now = 100_000
  const line = (changes) => ({ hearing: 0, callerAt: now - 10_000, speaking: false, spokeAt: now - 10_000, toldAt: 0, ...changes })
  // The caller is speaking, or has only just stopped: whatever it is waits, even with the voice speaking too.
  assert.equal(whenToSay(line({ hearing: now - 3000, callerAt: now - 100 }), true, now), 'wait')
  assert.equal(whenToSay(line({ hearing: now - 3000, callerAt: now - 100, speaking: true }), true, now), 'wait')
  assert.equal(whenToSay(line({ callerAt: now - CALLER_PAUSE + 1 }), true, now), 'wait')
  assert.equal(whenToSay(line({ callerAt: now - CALLER_PAUSE + 1, speaking: true }), false, now), 'wait')
  // The voice is speaking, and the caller is not: it is added to what the voice says, whether wanted soon or not.
  assert.equal(whenToSay(line({ callerAt: now - CALLER_PAUSE, speaking: true }), true, now), 'add')
  assert.equal(whenToSay(line({ speaking: true }), false, now), 'add')
  // Nobody is speaking: what the caller wants to hear is said after a short pause, what is only said in passing after a longer one.
  assert.equal(whenToSay(line({ callerAt: now - PAUSE + 1 }), true, now), 'wait')
  assert.equal(whenToSay(line({ callerAt: now - PAUSE }), true, now), 'say')
  assert.equal(whenToSay(line({ callerAt: now - PAUSE }), false, now), 'wait')
  assert.equal(whenToSay(line({ callerAt: now - GAP }), false, now), 'say')
  // The pause is counted from whoever spoke last, and from when the voice was last given something to say.
  assert.equal(whenToSay(line({ spokeAt: now - 500 }), true, now), 'wait')
  assert.equal(whenToSay(line({ toldAt: now - 500 }), true, now), 'wait')
  assert.equal(whenToSay(line({ spokeAt: now - GAP, toldAt: now - GAP }), false, now), 'say')
})
