// What a conversation shows of a bot's turn: one line for how it got there, over its answer.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LONG_WORDS, duration, holds, inTurns, lineMark, lineParts, liveParts } from '../src/turns.ts'

const travel = { id: 'travel', name: 'Travel' }
const research = { id: 'research', name: 'Research' }

/** Pieces a second apart, their ids counted from 1; each is drawn as its own words. */
const made = (...list) => list.map((p, i) => ({ id: i + 1, at: i * 1000, node: p.text ?? p.label ?? p.is, ...p }))
const you = (text) => ({ is: 'start', text })
const words = (text, over = {}) => ({ is: 'words', text, ...over })
const step = (label) => ({ is: 'step', label })
const sent = (to, text) => ({ is: 'sent', to, text })
const cause = (cause, text) => ({ is: 'cause', cause, text })
const from = (bot, how, text) => cause({ kind: 'bot', bot, how }, text)

/** The words of a line's parts, names and all. */
const flat = (node) => (Array.isArray(node) ? node.map(flat).join('') : node?.props ? flat(node.props.children) : (node ?? ''))
const said = (line) => lineParts(line, (inside) => inside).map(flat).join(' · ')
/** What is shown, in order: a line as [what it says, …what is behind it]. */
const shown = (pieces, running = false) => inTurns(pieces, running).map((e) => ('line' in e ? [said(e.line), ...e.line.pieces.map((p) => p.node)] : e.piece.node))

test('what the bot did and said on the way is one line, over its answer', () => {
  const pieces = made(you('Trains to Bern?'), words('Let me look.'), step('Search the web'), step('Read sbb.ch'), words('Now the prices:'), step('Read a page'), words('The 9:04, for CHF 52.'))
  assert.deepEqual(shown(pieces), ['Trains to Bern?', ['3 steps · 6s', 'Let me look.', 'Search the web', 'Read sbb.ch', 'Now the prices:', 'Read a page'], 'The 9:04, for CHF 52.'])
})

test('each answer has a line of its own, and one that took nothing has none', () => {
  const pieces = made(you('Hi'), words('Hello.'), you('And now?'), step('Read notes.md'), words('Now this.'))
  assert.deepEqual(shown(pieces), ['Hi', 'Hello.', 'And now?', ['1 step · 2s', 'Read notes.md'], 'Now this.'])
  assert.deepEqual(shown(made(you('Hi'), words('Hello.'), words('How are you?'))), ['Hi', 'Hello.', 'How are you?'], 'two messages with no work between them both stand')
})

test('steps after the answer are behind the line too', () => {
  assert.deepEqual(shown(made(you('Note it'), words('Noted.'), step('Write notes.md'))), ['Note it', ['1 step · 2s', 'Write notes.md'], 'Noted.'])
})

test('long words, what its owner reacted to, and what was made for them stay', () => {
  const long = 'x'.repeat(LONG_WORDS + 1)
  const pieces = made(you('Go'), words(long), words('Liked.', { kept: true }), { is: 'stays', text: 'a page' }, words('x'.repeat(LONG_WORDS)), step('Think'), words('Which one?'))
  assert.deepEqual(shown(pieces), ['Go', ['1 step · 6s', 'x'.repeat(LONG_WORDS), 'Think'], long, 'Liked.', 'a page', 'Which one?'])
})

test('what set the turn off is behind the line once the bot has answered, and stands when it has not', () => {
  const answer = from(travel, 'answered', 'The 9:04.')
  assert.deepEqual(shown(made(answer, step('Read the plan'), words('Take the 9:04.'))), [['Travel answered · 1 step', 'The 9:04.', 'Read the plan'], 'Take the 9:04.'])
  assert.deepEqual(shown(made(answer, step('Read the plan'))), ['The 9:04.', ['1 step · 1s', 'Read the plan']])
  assert.deepEqual(shown(made(answer)), ['The 9:04.'])
  assert.deepEqual(shown(made(answer), true), [['Travel answered', 'The 9:04.']], 'while the bot is reading it, it is behind the line')
})

test('messages that come together are taken in by one turn, whose line names them all', () => {
  const pieces = made(from(travel, 'answered', 'A'), from(research, 'wrote', 'B'), sent(travel, 'C'), sent({ id: 'chef', name: 'Chef' }, 'D'), words('Both are in.'))
  assert.deepEqual(shown(pieces), [['Travel answered · Research wrote · Wrote to Chef', 'A', 'B', 'C', 'D'], 'Both are in.'])
})

test('what a bot waited for without a word goes on with its turn: one answer, one line', () => {
  const back = (title) => cause({ kind: 'subagent', title }, title)
  const pieces = made(you('Compare them'), step('Start both'), { is: 'work', text: '2 subagents' }, back('Lisbon'), back('Porto'), step('Read notes.md'), words('Lisbon.'))
  assert.deepEqual(shown(pieces), ['Compare them', ['Lisbon reported back · Porto reported back · 2 steps', 'Start both', '2 subagents', 'Lisbon', 'Porto', 'Read notes.md'], 'Lisbon.'])
  // Under way, its time is counted from what came back last, and its line is the one from before.
  const live = inTurns(pieces.slice(0, 6), true)[1].line
  assert.deepEqual([live.began, live.key], [4000, 'turn-1'])
  assert.deepEqual(shown(made(you('Ask'), sent(travel, 'Q'), from(travel, 'answered', 'A'), words('The 9:04.'))), ['Ask', ['Travel answered', 'Q', 'A'], 'The 9:04.'])
})

test('a report the bot had nothing to say about stays in view when another is answered', () => {
  const ran = (title) => cause({ kind: 'run', title }, title)
  assert.deepEqual(shown(made(ran('Monday'), step('Read it'), ran('Tuesday'), words('Rain at 3.'))), ['Monday', ['1 step · 1s', 'Read it'], ['Tuesday ran', 'Tuesday'], 'Rain at 3.'])
})

test('a line says which bots were written to, a run or a subagent that reported, and work it follows', () => {
  const [, line] = inTurns(made(you('Ask them'), sent(travel, 'Q'), sent(research, 'Q'), sent(travel, 'Q2'), words('Asked.')), false)
  assert.equal(said(line.line), 'Wrote to Travel, Research · 4s')
  assert.deepEqual(lineMark(line.line), { bot: travel })
  const only = (piece) => inTurns(made(piece, words('Done.')), false)[0].line
  assert.equal(said(only(cause({ kind: 'run', title: 'Morning brief' }, 'r'))), 'Morning brief ran')
  assert.deepEqual(lineMark(only(cause({ kind: 'run', title: 'Morning brief' }, 'r'))), { icon: 'clock' })
  assert.equal(said(only(cause({ kind: 'subagent', title: 'Prices' }, 'r'))), 'Prices reported back')
  assert.deepEqual(lineMark(only(cause({ kind: 'subagent', title: 'Prices' }, 'r'))), { icon: 'agents' })
  assert.equal(said(only(cause({ kind: 'follow', words: 'Fix the tests: done' }, 'r'))), 'Fix the tests: done')
  assert.equal(said(only(from(travel, 'asked', 'r'))), 'Travel asked')
})

test('what is not shown still begins a turn', () => {
  const pieces = made(you('Connect it'), step('Offer it'), words('Activate it below.'), { is: 'start', node: null }, step('Read the calendar'), words('You are free at 9.'))
  assert.deepEqual(shown(pieces), ['Connect it', ['1 step · 2s', 'Offer it'], 'Activate it below.', ['1 step · 2s', 'Read the calendar'], 'You are free at 9.'])
})

test('while the bot is at it, the line says what it said last, what it is doing, and for how long', () => {
  const pieces = made(you('Trains to Bern?'), words('Let me look.'), step('Search the web'), words('Now the\nprices:'), step('Read sbb.ch'))
  const [first, entry, ...rest] = inTurns(pieces, true)
  assert.equal(first.piece.node, 'Trains to Bern?')
  assert.deepEqual(rest, [], 'nothing of the work stands beside the line')
  assert.deepEqual(entry.line.pieces.map((p) => p.node), ['Let me look.', 'Search the web', 'Now the\nprices:', 'Read sbb.ch'])
  const b = (inside) => inside
  assert.deepEqual(liveParts(entry.line, '', 65_000, b), { now: 'Now the prices:', then: ['Read sbb.ch', '2 steps', '1m 05s'] })
  assert.deepEqual(liveParts(entry.line, 'Waiting for 2 subagents', 5000, b).then, ['Waiting for 2 subagents', '2 steps', '5s'])
})

test('what the bot says last stands until it goes on to something else', () => {
  const pieces = made(you('Go'), step('Search the web'), words('The 9:04.'))
  assert.deepEqual(shown(pieces, true).at(-1), 'The 9:04.')
  assert.deepEqual(shown([...pieces, { id: 9, at: 9000, node: 'Read it', ...step('Read it') }], true), ['Go', ['2 steps · 9s', 'Search the web', 'The 9:04.', 'Read it']])
})

test('a live line with nothing said says what the bot is doing, once', () => {
  const live = (...list) => inTurns(made(...list), true).at(-1).line
  const b = (inside) => inside
  assert.deepEqual(liveParts(live(you('Go'), step('Search the web')), '', 3000, b), { now: 'Search the web', then: ['1 step', '3s'] })
  assert.deepEqual(liveParts(live(you('Go'), sent(travel, 'Q')), '', 3000, b), { now: 'Write to Travel', then: ['3s'] })
  const { now, then } = liveParts(live(from(travel, 'answered', 'A')), '', 3000, b)
  assert.deepEqual([flat(now), then], ['Travel answered', ['3s']])
})

test('a live line says nothing that is over: not what was done before what set the bot off last, nor words older than the last', () => {
  const live = (...list) => liveParts(inTurns(made(...list), true).find((e) => 'line' in e).line, '', 9000, (inside) => inside)
  const back = live(you('Ask'), sent(travel, 'Q'), from(travel, 'answered', 'A'))
  assert.deepEqual([flat(back.now), back.then], ['Travel answered', ['7s']])
  const report = (title) => cause({ kind: 'subagent', title }, title)
  const second = live(you('Go'), { is: 'work', node: '2 subagents' }, report('Lisbon'), step('Write the notes'), report('Porto'))
  assert.deepEqual([flat(second.now), second.then], ['Porto reported back', ['1 step', '5s']])
  const long = live(you('Go'), words('Let me look.'), step('Search the web'), words('x'.repeat(LONG_WORDS + 1)), step('Read sbb.ch'))
  assert.deepEqual(long, { now: 'Read sbb.ch', then: ['2 steps', '9s'] })
})

test('only the last turn is under way: one written to as it works begins another', () => {
  const pieces = made(you('Go'), step('Search the web'), you('Only trains'), step('Read sbb.ch'))
  const entries = inTurns(pieces, true)
  assert.deepEqual(entries.map((e) => ('line' in e ? !!e.line.live : e.piece.node)), ['Go', false, 'Only trains', true])
})

test('a line keeps its key as the turn goes on, and knows the messages behind it', () => {
  const pieces = made(you('Go'), step('A'), words('Asked.'), { ...from(travel, 'answered', 'x'), also: 77 }, step('B'), words('Done.'))
  const lines = (list, running) => inTurns(list, running).flatMap((e) => ('line' in e ? [e.line] : []))
  assert.equal(lines(pieces.slice(0, 2), true)[0].key, lines(pieces, false)[0].key)
  const [, second] = lines(pieces, false)
  assert.deepEqual([4, 5, 77, 6, 1].map((id) => holds(second, id)), [true, true, true, false, false])
})

test('how long it took is in seconds, then minutes', () => {
  assert.deepEqual([0, 59_400, 60_000, 87_000, -5].map(duration), ['0s', '59s', '1m 00s', '1m 27s', '0s'])
})
