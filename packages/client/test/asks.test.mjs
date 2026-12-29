// What one bot asked another and what came back, put together for the asker's conversation.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ASK_CARD, CARD_WORDS, askState, asksIn, cardTime, cardWhat, hasWork, mayBeAnswering, receivedState, runSentWords, sentByRuns, sentState } from '../src/asks.ts'

let n = 0
const item = (data) => ({ id: ++n, threadId: 't_me', data, createdAt: n })
const sent = (key, over = {}) => item({ type: 'sent', to: { id: 'travel', name: 'Travel' }, threadId: 't_travel', text: `question ${key}`, replyWanted: true, key, ...over })
const reply = (answers, over = {}) => item({ type: 'message', role: 'user', source: 'bot', text: `answer to ${answers}`, bot: { id: 'travel', name: 'Travel' }, key: `r_${answers}`, answers, ...over })
const said = (text) => item({ type: 'message', role: 'assistant', text })

test('a question and its answer are one block, where the answer is', () => {
  const q = sent('a', { userSaid: true })
  const between = said('I have asked Travel.')
  const a = reply('a')
  const { asks, within } = asksIn([q, between, a])
  assert.deepEqual([...asks.keys()], [a.id])
  assert.deepEqual([...within], [q.id])
  const ask = asks.get(a.id)
  assert.deepEqual([ask.bot.name, ask.key, ask.question.text, ask.question.withWords, ask.answer.text, ask.answer.key], ['Travel', 'a', 'question a', true, 'answer to a', 'r_a'])
  assert.equal(askState(ask, [], []), 'answered')
})

test('a question with no answer yet stands where it was asked, and says how it stands', () => {
  const q = sent('b')
  const { asks, within } = asksIn([q])
  const ask = asks.get(q.id)
  assert.equal(within.size, 0)
  const atWork = [{ id: 't_travel', status: 'running', held: false }]
  assert.equal(mayBeAnswering(ask, atWork), true)
  assert.equal(askState(ask, atWork, []), 'silent', 'at work, but nothing says on this')
  assert.equal(askState(ask, atWork, [], true), 'working', 'the server says its turn answers this')
  assert.equal(askState(ask, atWork, [{ threadId: 't_travel', message: { key: 'b' } }], true), 'waiting', 'at work on something else')
  assert.equal(askState(ask, [{ id: 't_travel', status: 'idle', held: true }], [{ threadId: 't_travel', message: { key: 'b' } }]), 'held')
  assert.equal(askState(ask, [{ id: 't_travel', status: 'error', held: false }], [], true), 'silent', 'what the server said of a turn that is over no longer counts')
  assert.equal(mayBeAnswering(ask, [{ id: 't_travel', status: 'idle', held: false }]), false)
  assert.equal(askState(ask, [], [], true), 'silent', 'its conversation is not among the ones held')
  assert.equal(hasWork('waiting'), false)
  assert.equal(hasWork('working'), true)
  assert.equal(CARD_WORDS[ASK_CARD.waiting], 'Not read yet')
  assert.equal(CARD_WORDS[ASK_CARD.silent], 'No answer')
})

test('that bot being at work says nothing about a question that something was sent after', () => {
  const old = sent('c')
  const newer = sent('d')
  const { asks } = asksIn([old, newer])
  const threads = [{ id: 't_travel', status: 'running', held: false }]
  assert.equal(mayBeAnswering(asks.get(old.id), threads), false)
  assert.equal(askState(asks.get(old.id), threads, [], true), 'silent')
  assert.equal(askState(asks.get(newer.id), threads, [], true), 'working')
  // So also after a message that asked for no reply.
  const first = sent('e')
  const told = sent('f', { replyWanted: false })
  const both = asksIn([first, told])
  assert.deepEqual([...both.asks.keys()], [first.id], 'one that asks for no reply is no question')
  assert.equal(askState(both.asks.get(first.id), threads, [], true), 'silent')
})

test('an answer whose question is not held stands by itself, as does a second answer', () => {
  const lone = reply('long-ago')
  const q = sent('g')
  const a = reply('g')
  const again = reply('g')
  const { asks, within } = asksIn([lone, q, a, again])
  assert.deepEqual([...asks.keys()], [lone.id, a.id, again.id])
  assert.deepEqual([...within], [q.id])
  assert.equal(asks.get(lone.id).question, undefined)
  assert.equal(asks.get(lone.id).bot.name, 'Travel')
  assert.equal(asks.get(again.id).question, undefined)
})

test('a message a bot sends unasked is not part of any block', () => {
  const came = item({ type: 'message', role: 'user', source: 'bot', text: 'by the way', bot: { id: 'travel', name: 'Travel' }, key: 'x', replyWanted: true })
  const { asks, within } = asksIn([came])
  assert.equal(asks.size, 0)
  assert.equal(within.size, 0)
})

test('a card says what it is beside the other bot’s name: what this bot sent it, or what came from it', () => {
  assert.equal(cardWhat({ sent: true, me: 'Kumi' }), 'Message from Kumi')
  assert.equal(cardWhat({ sent: true, me: 'Kumi', question: true }), 'Question from Kumi')
  assert.equal(cardWhat({ sent: true, me: 'Travel', reply: true }), 'Reply from Travel')
  assert.equal(cardWhat({ sent: false, me: 'Family Manager' }), 'Message to Family Manager')
  assert.equal(cardWhat({ sent: false, me: 'Family Manager', question: true }), 'Question for Family Manager')
  assert.equal(cardWhat({ sent: false, me: 'Kumi', reply: true }), 'Reply to Kumi')
})

test('a message sent is read once it has left the other bot’s queue; one that came is answered once this bot wrote back', () => {
  const waiting = [{ threadId: 't_travel', message: { key: 'm1' } }]
  assert.equal(sentState('m1', 't_travel', [{ id: 't_travel', held: false }], waiting), 'unread')
  assert.equal(sentState('m1', 't_travel', [{ id: 't_travel', held: true }], waiting), 'held')
  assert.equal(sentState('m2', 't_travel', [], waiting), 'read')
  assert.equal(CARD_WORDS[sentState(undefined, 't_travel', [], waiting)], 'Read')
  // The bot's own record of its reply says which message it answers.
  const asked = item({ type: 'message', role: 'user', source: 'bot', text: 'when?', bot: { id: 'kumi', name: 'Kumi' }, key: 'q1', replyWanted: true })
  const back = item({ type: 'sent', to: { id: 'kumi', name: 'Kumi' }, threadId: 't_kumi', text: 'Friday', replyWanted: false, key: 'r1', answers: 'q1' })
  const { replied, asks } = asksIn([asked, back])
  assert.deepEqual([...replied], ['q1'])
  assert.equal(asks.size, 0, 'a reply sent is no question of this bot’s')
  assert.equal(receivedState(true, 'q1', replied), 'answered')
  assert.equal(receivedState(true, 'q2', replied), 'asks')
  assert.equal(receivedState(false, 'q1', replied), 'oneway')
})

test('a card’s time: the time on the day itself, then Yesterday, then the date', () => {
  const now = new Date(2026, 11, 3, 15, 0).getTime()
  assert.equal(cardTime(new Date(2026, 11, 3, 9, 5).getTime(), now), '09:05')
  assert.equal(cardTime(new Date(2026, 11, 2, 23, 59).getTime(), now), 'Yesterday')
  assert.equal(cardTime(new Date(2026, 10, 28, 8, 0).getTime(), now), '28 Nov')
  assert.equal(cardTime(new Date(2025, 11, 31, 8, 0).getTime(), now), '31 Dec 2025')
})

test('what a run sent without asking for a reply is one line, however many bots it wrote to; a question it asked is a card', () => {
  const run = { id: 't_run', title: 'Inbox' }
  const one = sent('x1', { replyWanted: false, run })
  const chat = sent('x2', { replyWanted: false })
  const two = sent('x3', { replyWanted: false, run, to: { id: 'chef', name: 'Chef' } })
  const again = sent('x4', { replyWanted: false, run })
  const asks = sent('x5', { run, origin: { kind: 'automation', bot: { id: 'me', name: 'Me' }, title: 'Inbox', threadId: 't_run' } })
  const items = [one, chat, two, again, asks]
  const { lines, within } = sentByRuns(items)
  assert.deepEqual([...lines], [[one.id, { run, to: [one.data.to, two.data.to], ids: [one.id, two.id, again.id] }]])
  assert.deepEqual([...within], [two.id, again.id])
  // The iPhone's engine (Hermes) has no Intl.ListFormat: the line is worded without it.
  const { ListFormat } = Intl
  delete Intl.ListFormat
  try {
    assert.ok(runSentWords(lines.get(one.id), (name) => name))
  } finally {
    Intl.ListFormat = ListFormat
  }
  assert.deepEqual([...asksIn(items).asks].map(([id, ask]) => [id, ask.origin.title]), [[asks.id, 'Inbox']])
})
