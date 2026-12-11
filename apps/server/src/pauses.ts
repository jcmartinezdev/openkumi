// When something can be said on a call without talking over anyone.
//
// What the bot has to say on a call comes back at no set time: an answer, the result of work in
// the background. Given to the voice, it is said at once, whoever is speaking (found by trying,
// 2026-12, Codex 0.172.0: given while the caller talks, the voice talks over them). So it waits
// for the line. While the voice itself is speaking, it is given to add when it has finished (it
// does: "…Oh, and the drive is about an hour and a half."). Otherwise it waits for a pause: a
// short one for what the caller wants to hear, a longer one for what is only said in passing.
//
// What the caller says comes in as words a moment after they say them (about 1.3 s), word by
// word while they talk, and nothing else tells of it: over the call's connection Codex reports
// neither when someone starts to speak nor the sound itself. So a caller who starts again is seen
// to only that moment later, and a pause is waited for long enough to take that in: one who
// answers the voice a second after it stopped has been heard by then. It is the best that can be
// done from here: a caller who starts again just as the voice is given something may still start
// together with it, as two people on any call sometimes do.

/** How long after a word of the caller's the line is still theirs: they may only be drawing breath, and what they said is answered first. */
export const CALLER_PAUSE = 1000
/** How long the line has to be quiet before something the caller wants to hear is said into it: the time their words take to come in, and a beat. */
export const PAUSE = 3000
/** How long the line has to be quiet before something said only in passing is brought up by itself. */
export const GAP = 5000

/** How things stand on the line, as the server can tell. */
export interface LineNow {
  /** When the caller began what they are saying now, or 0 when they are not speaking. */
  hearing: number
  /** When a word of the caller's last came in. */
  callerAt: number
  /** The voice is saying something. */
  speaking: boolean
  /** When the voice last finished saying something. */
  spokeAt: number
  /** When the voice was last given something to say. */
  toldAt: number
}

/**
 * What to do now with what waits to be said: wait, give it to the voice to add to what it is
 * saying, or have it said. `soon` is whether any of it is wanted at the first pause, rather
 * than only in passing.
 */
export function whenToSay(line: LineNow, soon: boolean, now: number): 'wait' | 'add' | 'say' {
  if (line.hearing || now - line.callerAt < CALLER_PAUSE) return 'wait'
  if (line.speaking) return 'add'
  const quiet = now - Math.max(line.callerAt, line.spokeAt, line.toldAt)
  return quiet >= (soon ? PAUSE : GAP) ? 'say' : 'wait'
}
