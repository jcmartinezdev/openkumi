// What one bot asked another and what came back, put together for the asker's conversation.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ASK_WORDS, askState, asksIn, hasWork, mayBeAnswering } from '../src/asks.ts'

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
  assert.equal(ASK_WORDS.answered, '')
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
