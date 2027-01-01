// What an app kept for its owner until it could reach the server (src/outbox.ts): a message sent
// twice is here once, what comes in one go is read in one turn, and one that was written long
// before it arrived neither answers nor marks as read what its owner had not seen. The model is
// the scripted one.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, before, test } from 'node:test'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-outbox-'))
const keys = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-keys-'))
const freePort = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = s.address()
    s.close(() => resolve(port))
  })
})
const MINUTE = 60_000

let env
let server
let base
let token

async function start() {
  server = spawn(process.execPath, ['src/index.ts'], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  let printed = ''
  server.stderr.on('data', (d) => (printed += d))
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => (printed += d) && /running at/.test(printed) && resolve())
    server.on('exit', (code) => reject(new Error(`server exited with ${code}: ${printed}`)))
  })
  const [{ name }] = JSON.parse(fs.readFileSync(path.join(home, 'people.json'), 'utf8'))
  token = JSON.parse(fs.readFileSync(path.join(home, 'people', name, 'auth.json'), 'utf8')).accessToken
  return name
}
async function stop() {
  const gone = new Promise((resolve) => server.on('exit', resolve))
  server.kill('SIGTERM')
  await gone
}
let person

before(async () => {
  const port = await freePort()
  base = `http://127.0.0.1:${port}`
  env = { ...process.env, OPENKUMI_HOME: home, OPENKUMI_PORT: String(port), OPENKUMI_HOOKS_PORT: String(await freePort()), OPENKUMI_MOCK: '1', OPENKUMI_RUNTIME: '', OPENKUMI_VAULT_KEYS: keys }
  person = await start()
})
after(() => {
  server?.kill('SIGKILL')
  for (const dir of [home, keys]) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
})

async function call(method, url, body, raw) {
  const res = await fetch(base + url, { method, headers: { ...(raw ? {} : { 'Content-Type': 'application/json' }), Authorization: `Bearer ${token}` }, body: raw ?? (body ? JSON.stringify(body) : undefined) })
  return { status: res.status, json: await res.json() }
}
async function api(method, url, body, raw) {
  const { status, json } = await call(method, url, body, raw)
  if (status >= 400) throw new Error(`${method} ${url}: ${status} ${json?.error}`)
  return json
}
async function until(check, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const found = await check()
    if (found) return found
    await new Promise((r) => setTimeout(r, 40))
  }
  throw new Error('It did not happen in time')
}

const named = () => crypto.randomUUID()
const kept = (text, more = {}) => ({ id: named(), text, age: 0, ...more })
const send = async (to, ...messages) => (await api('POST', '/api/outbox', { to, messages })).results.map(({ id, ...r }, at) => (assert.equal(id, messages[at].id), r))
const TAKEN = { state: 'taken' }

let count = 0
/** A bot of its own for each test, and ways to look at its conversation. */
async function newBot() {
  const { id } = await api('POST', '/api/bots', { name: `Chef ${++count}`, provider: 'mock', emoji: '🍲', look: { creature: 'bear', color: 'coral' } })
  const thread = async () => (await api('GET', '/api/state')).threads.find((t) => t.botId === id && !t.parentId && !t.archivedAt)
  const items = async () => {
    await until(async () => (await thread())?.status !== 'running')
    return (await api('GET', `/api/threads/${(await thread()).id}`)).items
  }
  const said = async () => (await items()).filter((i) => i.data.type === 'message').map((i) => i.data.text)
  return { id, to: { kind: 'bot', id }, thread, items, said, queue: async () => (await api('GET', '/api/state')).queue.filter((w) => w.threadId !== undefined) }
}

test('the server says that it takes what an app kept', async () => {
  assert.equal((await api('GET', '/api/state')).about.outbox, true)
})

test('a message sent again after its answer got lost is here once, also after a restart', async () => {
  const chef = await newBot()
  const one = kept('Dinner for six on Friday')
  assert.deepEqual(await send(chef.to, one), [TAKEN])
  assert.deepEqual(await send(chef.to, one), [TAKEN])
  assert.deepEqual(await chef.said(), ['Dinner for six on Friday', 'Echo: Dinner for six on Friday'])
  // The apps know it again by the name it was given.
  assert.equal((await chef.items())[0].data.sentId, one.id)
  await stop()
  await start()
  assert.deepEqual(await send(chef.to, one, kept('And a cake')), [TAKEN, TAKEN])
  assert.deepEqual(await chef.said(), ['Dinner for six on Friday', 'Echo: Dinner for six on Friday', 'And a cake', 'Echo: And a cake'])
})

test('one that was taken back before the bot read it does not come back when it is sent again', async () => {
  const chef = await newBot()
  await send(chef.to, kept('!slow first'))
  const one = kept('never mind')
  await send(chef.to, one)
  const waiting = await until(async () => (await chef.queue()).find((w) => w.message.sentId === one.id))
  await api('DELETE', `/api/queue/${waiting.id}`)
  assert.deepEqual(await send(chef.to, one), [TAKEN])
  assert.ok(!(await chef.queue()).some((w) => w.message.sentId === one.id))
})

test('what comes in one go is read in one turn; what comes later, in a turn of its own', async () => {
  const chef = await newBot()
  assert.deepEqual(await send(chef.to, kept('Dinner for six'), kept('We are eight now'), kept('!sent')), [TAKEN, TAKEN, TAKEN])
  const said = await chef.said()
  assert.equal(said.length, 4, 'three messages, one answer')
  assert.match(said[3], /^user: Dinner for six\nuser: We are eight now\nuser: !sent$/)
  // The conversation is named after the first of them.
  assert.equal((await chef.thread()).title, 'Dinner for six')

  // Also when the bot is at work as they arrive: they wait, and go in together after what waited before them.
  await send(chef.to, kept('!slow now'))
  await send(chef.to, kept('before them'))
  await send(chef.to, kept('first of two'), kept('second of two'))
  assert.equal((await chef.queue()).length, 3)
  assert.deepEqual((await chef.said()).slice(4), ['!slow now', 'Echo: !slow now', 'before them', 'Echo: before them', 'first of two', 'second of two', 'Echo: second of two'])
})

test('a bot with ten messages waiting takes the rest later, in the order they were written', async () => {
  const chef = await newBot()
  await send(chef.to, kept('!slow'))
  const many = Array.from({ length: 12 }, (_, n) => kept(`message ${n + 1}`))
  const results = await send(chef.to, ...many)
  assert.deepEqual(results.map((r) => r.state), [...Array(10).fill('taken'), 'later', 'later'])
  await until(async () => !(await chef.queue()).length)
  assert.deepEqual(await send(chef.to, ...many), many.map(() => TAKEN))
  assert.deepEqual((await chef.said()).filter((s) => s.startsWith('message')), many.map((m) => m.text))
})

test('the bot is told when a late message was written, and only then', async () => {
  const chef = await newBot()
  await send(chef.to, kept('!sent', { age: MINUTE }))
  assert.match((await chef.said()).at(-1), /^user: !sent$/)
  assert.equal((await chef.items())[0].data.late, undefined)
  await send(chef.to, kept('Is the oven free?', { age: 5 * 60 * MINUTE, seen: { item: (await chef.items()).at(-1).id, flag: null } }))
  const [asked] = (await chef.items()).filter((i) => i.data.text === 'Is the oven free?')
  const { written, sent, unseen } = asked.data.late
  assert.equal(sent - written, 5 * 60 * MINUTE)
  assert.equal(unseen, undefined)
  // The bot reads it before the words, and the conversation keeps the words alone.
  await send(chef.to, kept('!sent'))
  assert.match((await chef.said()).at(-1), /\nuser: \[The user wrote this at \w+,? \d+ \w+,? \d\d:\d\d\. Their phone could not reach you then, so it was only sent at [^\]]+\.\] Is the oven free\?\n/)
})

test('a question the bot asked after a message was written still waits, and what it said since is not marked as read', async () => {
  const chef = await newBot()
  await send(chef.to, kept('Plan Friday'))
  const before = (await chef.items()).at(-1).id
  // While the phone is out of reach, something else has the bot ask its owner a question.
  await api('POST', `/api/bots/${chef.id}/messages`, { text: `!tool ask_user ${JSON.stringify({ questions: [{ question: 'Fish or meat?', options: ['Fish', 'Meat'] }] })}` })
  await chef.items()
  const asked = (await chef.thread()).flag
  assert.equal(asked.questions[0].question, 'Fish or meat?')

  await send(chef.to, kept('For eight, not six', { age: 30 * MINUTE, seen: { item: before, flag: null } }))
  const late = (await chef.items()).find((i) => i.data.text === 'For eight, not six').data.late
  assert.equal(late.unseen, 'question')
  const thread = await chef.thread()
  assert.deepEqual(thread.flag, asked, 'it still waits')
  assert.ok(thread.readTo < asked.item, 'not marked as read')

  // Written with the question in view, a message answers it, however long it took to arrive.
  await send(chef.to, kept('Fish', { age: 30 * MINUTE, seen: { item: (await chef.items()).at(-1).id, flag: asked.at } }))
  await chef.items()
  assert.equal((await chef.thread()).flag, null)
  // One from an app that does not say what it had seen counts as any message does.
  await api('POST', `/api/bots/${chef.id}/messages`, { text: `!tool ask_user ${JSON.stringify({ questions: [{ question: 'Red or white?', options: ['Red', 'White'] }] })}` })
  await chef.items()
  await send(chef.to, kept('Red'))
  await chef.items()
  assert.equal((await chef.thread()).flag, null)
})

test('a question asked while a message already waited for the bot is not answered by it', async () => {
  const chef = await newBot()
  const ask = (question) => `!tool ask_user ${JSON.stringify({ questions: [{ question, options: ['Yes', 'No'] }] })}`
  await send(chef.to, kept('!slow'))
  // All of them wait as the first is answered, and the bot asks before it reads the last.
  await send(chef.to, kept(ask('Shall I book it?')))
  await send(chef.to, kept('We are eight now'))
  assert.equal((await chef.said()).at(-1), 'Echo: We are eight now')
  assert.equal((await chef.thread()).flag.questions[0].question, 'Shall I book it?')
  await send(chef.to, kept('Yes'))
  await chef.items()
  assert.equal((await chef.thread()).flag, null)
})

test('an app can ask whether a message is there, which sends nothing', async () => {
  const chef = await newBot()
  await api('POST', '/api/channels', { name: `asked-${chef.id}`, purpose: '', bots: [] })
  for (const to of [chef.to, { kind: 'channel', id: `asked-${chef.id}` }]) {
    const one = kept('Dinner for six')
    const ask = { id: one.id, text: '', age: 0, ask: true }
    assert.deepEqual(await send(to, ask), [{ state: 'files' }])
    assert.equal((await send(to, one))[0].state, 'taken')
    assert.deepEqual(await send(to, ask), [TAKEN])
  }
  assert.deepEqual(await chef.said(), ['Dinner for six', 'Echo: Dinner for six'])
  assert.equal((await api('GET', `/api/channels/asked-${chef.id}/messages`)).messages.length, 1)
})

test('files go with a message, and one whose files were cleared away meanwhile asks for them again', async () => {
  const chef = await newBot()
  const up = async (name) => (await api('POST', `/api/bots/${chef.id}/attachments?name=${name}`, undefined, 'what is in it')).id
  const gone = await up('fridge.txt')
  await api('DELETE', `/api/bots/${chef.id}/attachments/${gone}`)
  const one = kept('In the fridge', { attachments: [gone] })
  const two = kept('What can we cook?')
  // The second waits for the first: they are read in the order they were written.
  assert.deepEqual(await send(chef.to, one, two), [{ state: 'files' }, { state: 'later' }])
  assert.deepEqual(await send(chef.to, { ...one, attachments: [await up('fridge.txt')] }, two), [TAKEN, TAKEN])
  const [first] = await chef.items()
  assert.equal(first.data.attachments[0].name, 'fridge.txt')
  // A photo on its own needs no words.
  assert.deepEqual(await send(chef.to, kept('', { attachments: [await up('shelf.txt')] })), [TAKEN])
})

test('what cannot be taken is refused with the reason, and the rest still goes', async () => {
  const chef = await newBot()
  const [empty, fine] = await send(chef.to, kept('  '), kept('hello'))
  assert.deepEqual([empty.state, empty.why, fine.state], ['refused', 'other', 'taken'])
  await chef.items()
  const { id } = await chef.thread()
  // An earlier conversation can only be read.
  await api('POST', `/api/bots/${chef.id}/fresh`)
  const [old] = await send({ kind: 'thread', id }, kept('still there?'))
  assert.deepEqual([old.state, old.why], ['refused', 'archived'])
  // To the bot, it goes into the conversation that is current now.
  assert.deepEqual(await send(chef.to, kept('a fresh start')), [TAKEN])
  assert.equal((await chef.items())[0].data.text, 'a fresh start')
  await api('DELETE', `/api/bots/${chef.id}`)
  assert.deepEqual(await send(chef.to, kept('anyone?')), [{ state: 'refused', why: 'gone', reason: 'This bot was deleted.' }])
  assert.deepEqual((await send({ kind: 'thread', id: 't_none' }, kept('anyone?')))[0].why, 'gone')
  // A request that makes no sense is refused whole.
  for (const body of [{}, { to: chef.to }, { to: chef.to, messages: [] }, { to: chef.to, messages: [{ id: 'short', text: 'x', age: 0 }] }, { to: { kind: 'person', id: 'x' }, messages: [kept('x')] }]) {
    assert.equal((await call('POST', '/api/outbox', body)).status, 400)
  }
  const twice = kept('x')
  assert.equal((await call('POST', '/api/outbox', { to: chef.to, messages: [twice, twice] })).status, 400)
})

test('a bot that was given another id still gets what was written to it under the old one', async () => {
  const chef = await newBot()
  const moved = await api('POST', `/api/bots/${chef.id}/move`, { id: 'head-chef' }).catch(() => api('PATCH', `/api/bots/${chef.id}`, { id: 'head-chef' }))
  assert.equal(moved.id, 'head-chef')
  assert.deepEqual(await send(chef.to, kept('Are you still there?')), [TAKEN])
  await until(async () => (await api('GET', '/api/state')).threads.some((t) => t.botId === 'head-chef' && t.status === 'idle'))
})

test('in a channel each is posted once, and a bot named in several of them does them in one run', async () => {
  const chef = await newBot()
  await api('POST', '/api/channels', { name: 'kitchen', purpose: '', bots: [chef.id] })
  const to = { kind: 'channel', id: 'kitchen' }
  const mentions = [{ kind: 'bot', owner: person, botId: chef.id }]
  const messages = [kept('@Chef plan dinner', { mentions, age: 20 * MINUTE }), kept('Back at seven'), kept('@Chef !sent', { mentions }), kept('We are eight')]
  // What was posted comes back with the answer, to be shown without waiting for it.
  assert.deepEqual((await send(to, ...messages)).map(({ state, posted }) => [state, posted.text]), messages.map((m) => ['taken', m.text]))
  assert.deepEqual(await send(to, ...messages), messages.map(() => TAKEN))
  const posts = () => api('GET', '/api/channels/kitchen/messages').then((r) => r.messages)
  const run = await until(async () => (await api('GET', '/api/state')).threads.find((t) => t.kind === 'channel' && t.status === 'idle'))
  await until(async () => (await posts()).some((m) => m.author.kind === 'bot'))
  assert.deepEqual((await posts()).filter((m) => m.author.kind === 'person').map((m) => m.text), messages.map((m) => m.text))
  assert.equal((await api('GET', '/api/state')).threads.filter((t) => t.kind === 'channel').length, 1)
  const [{ data }] = (await api('GET', `/api/threads/${run.id}`)).items
  const request = /<request>\n([\s\S]*)\n<\/request>/.exec(data.text)[1].split('\n')
  assert.equal(request.length, 2)
  assert.match(request[0], /\(message 1, written on their phone at .*, which could only send it now\): @Chef plan dinner$/)
  assert.match(request[1], /\(message 3\): @Chef !sent$/)
  // The others come along, also the one after the last that names the bot.
  assert.match(data.text, /<recent_messages>\n.*Back at seven\n.*We are eight\n<\/recent_messages>/)

  // One was posted, and its bot could not be set to work: sent again it is not posted again, and the bot starts.
  const change = (sql) => {
    const db = new DatabaseSync(path.join(home, 'people', person, 'openkumi.db'))
    db.exec(sql)
    db.close()
  }
  const one = kept('@Chef and a cake', { mentions })
  change("CREATE TRIGGER no_work BEFORE INSERT ON threads WHEN NEW.kind = 'channel' BEGIN SELECT RAISE(ABORT, 'No work today'); END")
  assert.deepEqual(await call('POST', '/api/outbox', { to, messages: [one] }), { status: 400, json: { error: 'No work today' } })
  change('DROP TRIGGER no_work')
  const there = (await posts()).filter((m) => m.text === one.text)
  assert.deepEqual((await send(to, one)).map(({ state, posted }) => [state, posted.id]), [['taken', there[0].id]])
  await until(async () => (await api('GET', '/api/state')).threads.filter((t) => t.kind === 'channel').length === 2)
  assert.equal((await posts()).filter((m) => m.text === one.text).length, 1)
  assert.deepEqual(await send(to, one), [TAKEN])

  await api('PATCH', '/api/channels/kitchen', { archived: true })
  const [refused] = await send(to, kept('too late'))
  assert.deepEqual([refused.state, refused.why], ['refused', 'archived'])
  assert.equal((await send({ kind: 'channel', id: 'nowhere' }, kept('hello')))[0].why, 'gone')
})

test('a channel from before messages kept the name their app gave them takes them too', async () => {
  await api('POST', '/api/channels', { name: 'pantry', purpose: '', bots: [] })
  await api('POST', '/api/channels/pantry/messages', { text: 'from before' })
  await stop()
  const db = new DatabaseSync(path.join(home, 'channels', 'pantry', 'channel.db'))
  db.exec('DROP INDEX messages_sent; ALTER TABLE messages DROP COLUMN sent; ALTER TABLE messages DROP COLUMN reply')
  db.close()
  await start()
  const one = kept('We are out of flour')
  for (let n = 0; n < 2; n++) assert.equal((await send({ kind: 'channel', id: 'pantry' }, one))[0].state, 'taken')
  assert.deepEqual((await api('GET', '/api/channels/pantry/messages')).messages.map((m) => m.text), ['from before', 'We are out of flour'])
})
