// What a bot asked its owner with ask_user (src/questions.ts): which questions wait in a
// conversation, how choosing and writing make up a reply, and the message the answers go as.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'

// Bundled as the apps bundle it, but without the store, which keeps a connection going that
// nothing here needs. What stands in for it does as `store` says.
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-questions-'))
const noStore = {
  name: 'no-store',
  setup(bundling) {
    bundling.onResolve({ filter: /^\.\/store$/ }, () => ({ path: 'store', namespace: 'left-out' }))
    bundling.onLoad({ filter: /.*/, namespace: 'left-out' }, () => ({
      contents: `
        const store = globalThis.questionsTestStore
        export const api = (...args) => store.api(...args)
        // For where answers are kept until they are sent: nowhere, here.
        export const currentLink = () => null
        export const stateNow = () => ({ bots: [] })
        export const onState = () => {}
        export const onEnvironmentChange = () => {}
        export const saveSettings = () => {}
        export const useStore = () => {}
        export const assume = () => {}`,
      loader: 'js',
    }))
  },
}
const store = (globalThis.questionsTestStore = { api: () => Promise.resolve() })
let questions
before(async () => {
  const bundle = path.join(out, 'questions.mjs')
  await build({ entryPoints: [path.join(import.meta.dirname, '../src/questions.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning', plugins: [noStore] })
  questions = await import(bundle)
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

const option = (label, description = '') => ({ label, description })
const flight = { header: 'Flight', question: 'Which flight should I book?', options: [option('Lufthansa, 9:40', 'Direct'), option('Iberia, 11:15')], multiple: false }
const extras = { header: '', question: 'Which extras?', options: [option('Checked bag'), option('Window seat'), option('Meal')], multiple: true }
const company = { header: '', question: 'Who travels with you?', options: [], multiple: false }
const chat = (flag, more = {}) => ({ id: 't_kumi', botId: 'kumi', parentId: null, archivedAt: null, kind: 'chat', status: 'idle', held: false, told: 9, readTo: 9, flag, ...more })
const asking = { kind: 'answer', reason: flight.question, item: 9, at: 1, questions: [flight, extras] }

test('the questions that wait are the ones on the mark of a bot’s own conversation', () => {
  assert.deepEqual(questions.openQuestions(chat(asking)), [flight, extras])
  assert.deepEqual(questions.openQuestions(chat({ kind: 'answer', reason: 'Go ahead?', item: 9, at: 1 })), [], 'a bot that only said it needs its owner asked nothing to choose from')
  assert.deepEqual(questions.openQuestions(chat(null)), [])
  assert.deepEqual(questions.openQuestions(undefined), [])
  assert.deepEqual(questions.openQuestions(chat(asking, { archivedAt: 5 })), [], 'a conversation that was set aside is only read')
  assert.deepEqual(questions.openQuestions(chat(asking, { parentId: 't_above' })), [])
})

test('a reply: one option is the answer, several add up, and words of one’s own count too', () => {
  const { choose, write, replied } = questions
  // One of them: pressing another takes its place, pressing it again takes it back, and writing replaces it.
  let reply = choose(flight, undefined, 'Lufthansa, 9:40')
  reply = choose(flight, reply, 'Iberia, 11:15')
  assert.deepEqual(reply, { chosen: ['Iberia, 11:15'], written: '' })
  assert.deepEqual(choose(flight, reply, 'Iberia, 11:15'), { chosen: [], written: '' })
  reply = write(flight, reply, 'The cheapest')
  assert.deepEqual(reply, { chosen: [], written: 'The cheapest' })
  assert.deepEqual(choose(flight, reply, 'Lufthansa, 9:40'), { chosen: ['Lufthansa, 9:40'], written: '' })
  // Emptying the field again takes nothing away.
  assert.deepEqual(write(flight, { chosen: ['Iberia, 11:15'], written: '' }, ' '), { chosen: ['Iberia, 11:15'], written: ' ' })

  // Any that fit: each goes on or off by itself, and what is written is one more.
  let several = choose(extras, undefined, 'Meal')
  several = choose(extras, several, 'Checked bag')
  several = write(extras, several, 'A vegetarian one')
  assert.deepEqual(several, { chosen: ['Meal', 'Checked bag'], written: 'A vegetarian one' })
  assert.deepEqual(choose(extras, several, 'Meal').chosen, ['Checked bag'])

  assert.equal(replied(undefined), false)
  assert.equal(replied({ chosen: [], written: '  ' }), false)
  assert.equal(replied({ chosen: [], written: 'x' }), true)
  assert.equal(replied({ chosen: ['Meal'], written: '' }), true)
})

test('the answers go as a message that reads as questions and answers, in the order the bot offered them', async () => {
  const replies = [{ chosen: ['Iberia, 11:15'], written: '' }, { chosen: ['Meal', 'Checked bag'], written: ' A vegetarian one ' }]
  const text = 'Which flight should I book?\n→ Iberia, 11:15\n\nWhich extras?\n→ Checked bag\n→ Meal\n→ A vegetarian one\n\nWho travels with you?\n→ (no answer)'
  assert.equal(questions.answerText([flight, extras, company], replies), text)
  assert.equal(questions.answerText([company], [{ chosen: [], written: 'Ana' }]), 'Who travels with you?\n→ Ana')

  // Sent to the conversation that asked, as a message from its owner.
  const calls = []
  store.api = (...args) => (calls.push(args), Promise.resolve())
  const thread = chat({ ...asking, questions: [flight, extras, company] })
  await questions.sendAnswers(thread, thread.flag.questions, replies)
  assert.deepEqual(calls, [['POST', '/api/threads/t_kumi/messages', { text }]])
  thread.flag.artifactId = 'weekly'
  await questions.sendAnswers(thread, thread.flag.questions, replies)
  assert.deepEqual(calls[1][2], { text, artifactId: 'weekly' })
  store.api = () => Promise.reject(new Error('Offline'))
  await assert.rejects(questions.sendAnswers(thread, thread.flag.questions, replies), /Offline/)
})

const asked = (args) => questions.askedIn({ arguments: typeof args === 'string' ? args : JSON.stringify(args) })

test('what a call asked is read back from it, tidied as the server tidies it for the card', () => {
  assert.deepEqual(asked({ questions: [{ question: ' Which flight\n should I book? ', header: 'Flight', options: ['Lufthansa, 9:40', { label: ' Iberia,  11:15 ', description: 'Via Madrid' }, { label: ' ' }] }, { question: 'Which extras?', multiple: true }, { question: ' ' }, 'x'] }), [
    { header: 'Flight', question: 'Which flight should I book?', options: [option('Lufthansa, 9:40'), option('Iberia, 11:15', 'Via Madrid')], multiple: false },
    // Several of none is none: it is answered in writing.
    { header: '', question: 'Which extras?', options: [], multiple: false },
  ])
  assert.deepEqual(asked({ questions: 'Which?' }), [])
  assert.deepEqual(asked('{not json'), [])
})

test('the answers are read back from the message they went as, and nothing else is', () => {
  const { answerText, readAnswers } = questions
  const replies = [{ chosen: ['Iberia, 11:15'], written: '' }, { chosen: ['Checked bag', 'Meal'], written: 'A vegetarian one' }, { chosen: [], written: '' }]
  assert.deepEqual(readAnswers(answerText([flight, extras, company], replies), [flight, extras, company]), replies)
  // Words of one's own, also over several lines, and also when they look like an option after another answer was written.
  const own = [{ chosen: [], written: 'The cheapest\nany day' }, { chosen: ['Meal'], written: 'Window seat' }]
  assert.deepEqual(readAnswers(answerText([flight, extras], [own[0], { chosen: ['Meal'], written: 'Window seat' }]), [flight, extras]), own)
  assert.deepEqual(readAnswers(answerText([company], [{ chosen: [], written: 'Ana' }]), [company]), [{ chosen: [], written: 'Ana' }])
  // The last answer may take blank lines and arrows of its own; one of a single choice is an option or words, never both.
  const loose = [{ chosen: [], written: 'Morning: direct\n\nAfternoon:\n→ via Madrid' }]
  assert.deepEqual(readAnswers(answerText([flight], loose), [flight]), loose)
  const lookalike = [{ chosen: [], written: 'Lufthansa, 9:40\n→ Iberia, 11:15' }]
  assert.deepEqual(readAnswers(answerText([flight], lookalike), [flight]), lookalike)
  // One question alone is never sent unanswered: "(no answer)" there is what was written.
  assert.deepEqual(readAnswers(answerText([company], [{ chosen: [], written: '(no answer)' }]), [company]), [{ chosen: [], written: '(no answer)' }])

  assert.equal(readAnswers('Lufthansa please', [flight]), null, 'what the owner wrote themselves')
  assert.equal(readAnswers(answerText([flight], [replies[0]]), [flight, extras]), null, 'the answers to other questions')
  assert.equal(readAnswers('anything', []), null)
})

test('the conversation pairs what was asked with its answer, and knows what was left unanswered', () => {
  const { questionsIn, answerText } = questions
  let n = 0
  const item = (data) => ({ id: ++n, threadId: 't_kumi', createdAt: n, data })
  const ask = (call, ...qs) => [
    item({ type: 'function_call', name: 'ask_user', call_id: call, arguments: JSON.stringify({ questions: qs.map((q) => ({ ...q, options: q.options.map((o) => ({ ...o })) })) }) }),
    item({ type: 'function_call_output', call_id: call, output: 'Asked.' }),
  ]
  const says = (text) => item({ type: 'message', role: 'assistant', text })
  const writes = (text, more = {}) => item({ type: 'message', role: 'user', source: 'user', text, ...more })
  const ids = (list) => [...list].sort((a, b) => a - b)

  // Asked twice in one turn, answered once: one answer to both, where the answer is.
  n = 0
  const both = [writes('Book me a flight'), ...ask('c1', flight), ...ask('c2', extras), says('I wait for your answers.')]
  const answer = writes(answerText([flight, extras], [{ chosen: ['Iberia, 11:15'], written: '' }, { chosen: ['Meal'], written: '' }]))
  let found = questionsIn([...both, answer], [])
  assert.deepEqual([...found.answers.keys()], [answer.id])
  assert.deepEqual(found.answers.get(answer.id), { questions: [flight, extras], replies: [{ chosen: ['Iberia, 11:15'], written: '' }, { chosen: ['Meal'], written: '' }] })
  assert.deepEqual(ids(found.hidden), [2, 4], 'the calls are drawn with the answer')
  assert.equal(found.unanswered.size, 0)

  // Still waiting: the card stands for them, in the conversation's end.
  found = questionsIn(both, [flight, extras])
  assert.deepEqual(ids(found.hidden), [2, 4])
  assert.equal(found.answers.size, 0)
  // Cleared without an answer, or the conversation set aside: drawn where it was asked, as not answered.
  assert.deepEqual([...questionsIn(both, []).unanswered.entries()], [[2, { questions: [flight], state: 'unanswered' }], [4, { questions: [extras], state: 'unanswered' }]])
  // The bot at work in the turn that asks: the card comes when the turn is over.
  assert.equal(questionsIn(both.slice(0, 3), [], true).unanswered.get(2).state, 'asking')

  // Written to instead: the owner's words are their own message, and the questions say so.
  n = 0
  const wrote = [...ask('c1', flight), says('Which one?'), writes('Whichever is cheaper')]
  found = questionsIn(wrote, [])
  assert.equal(found.answers.size, 0)
  assert.deepEqual(found.unanswered.get(1), { questions: [flight], state: 'unanswered' })

  // Asked again later, in place of what was not answered: the answer is to the later one.
  n = 0
  const again = [...ask('c1', flight), says('Which?'), item({ type: 'message', role: 'user', source: 'automation', text: 'Prices changed' }), ...ask('c2', company), says('And who?')]
  const later = writes(answerText([company], [{ chosen: [], written: 'Ana' }]))
  found = questionsIn([...again, later], [])
  assert.deepEqual([...found.answers.keys()], [later.id])
  assert.deepEqual(ids(found.hidden), [5])
  assert.equal(found.unanswered.get(1).state, 'unanswered')

  // A call that failed asked nothing; an answer to something the bot asked to allow is not one to its questions.
  n = 0
  const failed = [item({ type: 'function_call', name: 'ask_user', call_id: 'c1', arguments: '{}' }), item({ type: 'function_call_output', call_id: 'c1', output: 'Error: Give questions' }), writes('Allowed', { approval: { id: 'a1', answer: 'yes' } })]
  found = questionsIn(failed, [])
  assert.equal(found.answers.size + found.hidden.size + found.unanswered.size, 0)

  // Files went with it: a message of the owner's own, though its words look like answers.
  n = 0
  const withFiles = [...ask('c1', flight), writes(answerText([flight], [{ chosen: ['Iberia, 11:15'], written: '' }]), { attachments: [{ id: 'f1', name: 'ticket.pdf' }] })]
  found = questionsIn(withFiles, [])
  assert.equal(found.answers.size, 0)
  assert.equal(found.unanswered.get(1).state, 'unanswered')
})
