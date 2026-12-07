// What the server keeps when it stops and starts again: each test runs its own server on a data
// folder of its own, and stops and starts it.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

/** A server keeps its data in the folder of the person it runs for: here the first one, made when it first starts. */
const dataOf = (home) => path.join(home, 'people', JSON.parse(fs.readFileSync(path.join(home, 'people.json'), 'utf8'))[0].name)

// Below 5060 and 5061, which fetch refuses to connect to (they are SIP's).
const PORT = 5000 + Math.floor(Math.random() * 60)

/** The servers that are running. A test that fails part-way leaves one behind, and the tests would then never end. */
const running = new Set()

/** Starts the server on the data in `home`, with `env` besides. `stop` shuts it down the way the desktop app does; `kill` as a crash would. */
async function start(home, env = {}) {
  const server = spawn(process.execPath, ['src/index.ts'], {
    env: { ...process.env, OPENKUMI_HOME: home, OPENKUMI_PORT: String(PORT), OPENKUMI_MOCK: '1', ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const exited = new Promise((resolve) => server.on('exit', resolve))
  running.add(server)
  void exited.then(() => running.delete(server))
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => String(d).includes('running at') && resolve())
    exited.then((code) => reject(new Error(`server exited with ${code}`)))
  })
  const token = JSON.parse(fs.readFileSync(path.join(dataOf(home), 'auth.json'), 'utf8')).accessToken
  async function api(method, url, body) {
    const res = await fetch(`http://127.0.0.1:${PORT}${url}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body ? JSON.stringify(body) : undefined,
    })
    const json = await res.json()
    if (!res.ok) throw new Error(`${method} ${url}: ${json.error}`)
    return json
  }
  /** Asked to stop, a server has its bots wind down first. One that is still there after that long is ended, and the test told. */
  const stop = async () => {
    server.kill('SIGTERM')
    const late = setTimeout(() => server.kill('SIGKILL'), 20_000)
    const code = await exited
    clearTimeout(late)
    if (server.signalCode === 'SIGKILL') throw new Error('The server was asked to stop and was still running 20 seconds later.')
    return code
  }
  return { api, stop, kill: () => (server.kill('SIGKILL'), exited) }
}

async function until(check, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > deadline) throw new Error('Condition was not met in time')
    await new Promise((r) => setTimeout(r, 50))
  }
}

async function withHome(fn) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-restart-'))
  try {
    await fn(home)
  } finally {
    // Whatever the test left running holds the port the next one needs, and the folder this one used.
    await Promise.all([...running].map((server) => new Promise((resolve) => (server.once('exit', resolve), server.kill('SIGKILL')))))
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
}

test('a reply being written when the server shuts down is kept as it stood', () =>
  withHome(async (home) => {
    let server = await start(home)
    const bot = await server.api('POST', '/api/bots', { name: 'Writer', provider: 'mock' })
    const thread = await server.api('POST', `/api/bots/${bot.id}/messages`, { text: '!drip one two three four five six seven eight nine ten' })
    await until(async () => (await server.api('GET', `/api/threads/${thread.id}`)).partial.text.includes('two'))
    await server.stop()

    server = await start(home)
    try {
      const { thread: after, items } = await server.api('GET', `/api/threads/${thread.id}`)
      assert.equal(after.status, 'idle')
      const cut = items.at(-2).data
      assert.deepEqual([cut.role, cut.stopped], ['assistant', true])
      assert.match(cut.text, /^one two/)
      assert.deepEqual(items.at(-1).data, { type: 'notice', level: 'info', text: 'Stopped.' })
    } finally {
      await server.stop()
    }
  }))

test('what was waiting for a bot when the server stopped is read once it starts again, unless it was held back', () =>
  withHome(async (home) => {
    let server = await start(home)
    const bot = await server.api('POST', '/api/bots', { name: 'Waiter', provider: 'mock' })
    const other = await server.api('POST', '/api/bots', { name: 'Held', provider: 'mock' })
    const said = async (id) => (await server.api('GET', `/api/threads/${id}`)).items.map((i) => i.data).filter((d) => d.type === 'message').map((d) => d.text)
    const working = (id) => until(async () => (await server.api('GET', `/api/threads/${id}`)).partial.text.includes('two'))

    // One bot is at work with a message waiting; the other was stopped, so what waited for it is held back.
    const thread = await server.api('POST', `/api/bots/${bot.id}/messages`, { text: '!drip one two three four five six seven eight nine ten' })
    await server.api('POST', `/api/bots/${bot.id}/messages`, { text: 'after the restart' })
    const stopped = await server.api('POST', `/api/bots/${other.id}/messages`, { text: '!drip one two three four five six seven eight nine ten' })
    await server.api('POST', `/api/bots/${other.id}/messages`, { text: 'only when let go' })
    await working(stopped.id)
    await server.api('POST', `/api/threads/${stopped.id}/stop`)
    await working(thread.id)
    await server.stop()

    server = await start(home)
    try {
      // The reply that was being written is lost with the turn; the message that waited is read.
      await until(async () => (await said(thread.id)).includes('Echo: after the restart'))
      const { queue, threads } = await server.api('GET', '/api/state')
      assert.deepEqual(queue.map((w) => [w.threadId, w.message.text]), [[stopped.id, 'only when let go']])
      assert.equal(threads.find((t) => t.id === stopped.id).held, true)
      assert.ok(!(await said(stopped.id)).includes('only when let go'))
      await server.api('POST', `/api/threads/${stopped.id}/queue/go`)
      await until(async () => (await said(stopped.id)).includes('Echo: only when let go'))
    } finally {
      await server.stop()
    }
  }))

test('an app that has seen up to a change is sent only what changed after it, and what was removed', () =>
  withHome(async (home) => {
    const server = await start(home)
    try {
      const bot = await server.api('POST', '/api/bots', { name: 'Talker', provider: 'mock' })
      const before = await server.api('GET', '/api/state')
      assert.ok(before.database.startsWith('db_'))
      assert.equal(before.removed, undefined, 'without a change number, the whole list')

      const thread = await server.api('POST', `/api/bots/${bot.id}/messages`, { text: 'hello' })
      await until(async () => (await server.api('GET', `/api/threads/${thread.id}`)).thread.status === 'idle')
      const since = await server.api('GET', `/api/state?since=${before.seq}&db=${before.database}`)
      assert.deepEqual(since.threads.map((t) => t.id), [thread.id])
      assert.deepEqual(since.removed, [])
      assert.ok(since.seq > before.seq)
      const unchanged = await server.api('GET', `/api/state?since=${since.seq}&db=${before.database}`)
      assert.deepEqual([unchanged.threads, unchanged.removed, unchanged.seq], [[], [], since.seq])

      await server.api('DELETE', `/api/threads/${thread.id}`)
      const after = await server.api('GET', `/api/state?since=${since.seq}&db=${before.database}`)
      assert.deepEqual([after.threads, after.removed], [[], [thread.id]])
      // A change number from another database means nothing here.
      const other = await server.api('GET', `/api/state?since=${since.seq}&db=db_elsewhere`)
      assert.equal(other.removed, undefined)
    } finally {
      await server.stop()
    }
  }))

test('a thread left running by a crash is idle when the server starts again, and an app is told so', () =>
  withHome(async (home) => {
    let server = await start(home)
    const bot = await server.api('POST', '/api/bots', { name: 'Crasher', provider: 'mock' })
    const thread = await server.api('POST', `/api/bots/${bot.id}/messages`, { text: '!drip a b c d e f g h i j k l m n o p' })
    await until(async () => (await server.api('GET', `/api/threads/${thread.id}`)).partial.text.includes('b'))
    const { seq, database } = await server.api('GET', '/api/state')
    await server.kill()

    server = await start(home)
    try {
      const since = await server.api('GET', `/api/state?since=${seq}&db=${database}`)
      assert.equal(since.database, database, 'the same database, so the app keeps what it has')
      assert.deepEqual(since.threads.map((t) => [t.id, t.status, t.stopped]), [[thread.id, 'idle', true]], 'and says it was stopped, not done')
    } finally {
      await server.stop()
    }
  }))

test('a subagent cut off by a crash, at work for over an hour, is sent to an app that held it as at work, and says it was stopped', () =>
  withHome(async (home) => {
    let server = await start(home)
    const bot = await server.api('POST', '/api/bots', { name: 'Crasher', provider: 'mock' })
    const thread = await server.api('POST', `/api/bots/${bot.id}/messages`, { text: `!tool spawn_subagent ${JSON.stringify({ name: 'Long one', task: `!drip ${'w '.repeat(200)}` })}` })
    const child = await until(async () => (await server.api('GET', '/api/state')).threads.find((t) => t.parentId === thread.id && t.status === 'running'))
    const { seq, database } = await server.api('GET', '/api/state')
    await server.kill()
    // It started over an hour ago.
    const data = new DatabaseSync(path.join(dataOf(home), 'openkumi.db'))
    data.prepare('UPDATE threads SET updated_at = ? WHERE id = ?').run(Date.now() - 2 * 60 * 60_000, child.id)
    data.close()

    server = await start(home)
    try {
      const since = await server.api('GET', `/api/state?since=${seq}&db=${database}`)
      const back = since.threads.find((t) => t.id === child.id)
      assert.deepEqual([back?.status, back?.stopped], ['idle', true])
      // And the bot is told so, too.
      await server.api('POST', `/api/threads/${thread.id}/messages`, { text: `!tool read_subagent ${JSON.stringify({ id: child.id })}` })
      const read = await until(async () => (await server.api('GET', `/api/threads/${thread.id}`)).items.find((i) => i.data.type === 'function_call_output' && i.data.output.startsWith('Status:'))?.data.output)
      assert.match(read, /^Status: stopped/)
    } finally {
      await server.stop()
    }
  }))

test('a subagent that finished while an app was away for over an hour is sent to it, and not left at work there', () =>
  withHome(async (home) => {
    let server = await start(home)
    const bot = await server.api('POST', '/api/bots', { name: 'Away', provider: 'mock' })
    const thread = await server.api('POST', `/api/bots/${bot.id}/messages`, { text: `!tool spawn_subagent ${JSON.stringify({ name: 'While away', task: '!slow' })}` })
    const child = await until(async () => (await server.api('GET', '/api/state')).threads.find((t) => t.parentId === thread.id && t.status === 'running'))
    // What the app last saw: the subagent at work.
    const { seq, database } = await server.api('GET', '/api/state')
    await until(async () => (await server.api('GET', `/api/threads/${child.id}`)).thread.status === 'idle', 20_000)
    await server.stop()
    // It finished over an hour ago.
    const data = new DatabaseSync(path.join(dataOf(home), 'openkumi.db'))
    data.prepare('UPDATE threads SET updated_at = ? WHERE id = ?').run(Date.now() - 2 * 60 * 60_000, child.id)
    data.close()

    server = await start(home)
    try {
      const since = await server.api('GET', `/api/state?since=${seq}&db=${database}`)
      assert.equal(since.threads.find((t) => t.id === child.id)?.status, 'idle')
      assert.ok(since.removed, 'only what changed')
    } finally {
      await server.stop()
    }
  }))

test('a thread is caught up from its last item, or sent its newest page when too much came', () =>
  withHome(async (home) => {
    const server = await start(home)
    try {
      await server.api('PATCH', '/api/settings', { maxSteps: 300 })
      const bot = await server.api('POST', '/api/bots', { name: 'Busy', provider: 'mock' })
      const thread = await server.api('POST', `/api/bots/${bot.id}/messages`, { text: 'first' })
      const idle = () => until(async () => (await server.api('GET', `/api/threads/${thread.id}`)).thread.status === 'idle', 60_000)
      await idle()
      const held = (await server.api('GET', `/api/threads/${thread.id}`)).items
      await server.api('POST', `/api/threads/${thread.id}/messages`, { text: 'second' })
      await idle()
      const caught = await server.api('GET', `/api/threads/${thread.id}?after=${held.at(-1).id}`)
      assert.deepEqual([caught.gap, caught.items.map((i) => i.data.text)], [false, ['second', 'Echo: second']])

      // 1 + 210 calls + 210 results + 1 reply: more than a page holds.
      await server.api('POST', `/api/threads/${thread.id}/messages`, { text: '!steps 210' })
      await idle()
      const behind = await server.api('GET', `/api/threads/${thread.id}?after=${held.at(-1).id}`)
      assert.equal(behind.gap, true)
      assert.equal(behind.items.at(-1).data.text, 'Done in 210 steps.')
      assert.equal(behind.items.length, 400, 'one turn longer than a page is cut where the page is full')
      assert.equal(behind.more, true)
    } finally {
      await server.stop()
    }
  }))

test('work in an app a bot follows is followed again once the server starts again, and the bot told how it ended meanwhile', () =>
  withHome(async (home) => {
    // One superpower, whose app runs threads as T3 Code does (fixtures/mcp-follow.mjs), followed with T3 Code's own recipe.
    // Kept outside the data folder, whose contents the server moves into the person's folder when it first starts.
    const powers = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-restart-superpowers-'))
    const file = path.join(powers, 'threads.json')
    const log = path.join(powers, 'threads.log')
    const { follow } = JSON.parse(fs.readFileSync(path.resolve('superpowers/t3-code/superpower.json'), 'utf8'))
    fs.mkdirSync(path.join(powers, 'fake-t3'), { recursive: true })
    fs.writeFileSync(
      path.join(powers, 'fake-t3', 'superpower.json'),
      JSON.stringify({ name: 'Fake T3', tagline: 'For tests.', summary: 'Threads for tests.', can: [], mcp: { command: process.execPath, args: [path.resolve('test/fixtures/mcp-follow.mjs'), file, log] }, follow }),
    )
    const put = (status) => fs.writeFileSync(file, JSON.stringify({ threads: { th_1: { title: 'Make the video', status } } }))
    put('running')
    const env = { OPENKUMI_SUPERPOWERS: powers }
    let server = await start(home, env)
    const bot = await server.api('POST', '/api/bots', { name: 'Follower', provider: 'mock' })
    await server.api('PUT', `/api/bots/${bot.id}/superpowers/fake-t3`, { on: true })
    const thread = await server.api('POST', `/api/bots/${bot.id}/messages`, { text: '!tool follow {"id":"th_1"}' })
    const notes = async () => (await server.api('GET', `/api/threads/${thread.id}`)).items.map((i) => i.data).filter((d) => d.type === 'message' && d.source === 'follow')
    await until(async () => (await server.api('GET', `/api/threads/${thread.id}`)).items.some((i) => i.data.type === 'follow' && i.data.state === 'following'))
    await server.stop()

    // It ended while the server was stopped.
    put('completed')
    server = await start(home, env)
    try {
      const [done] = await until(async () => {
        const said = await notes()
        return said.length && said
      })
      assert.deepEqual([done.follow.title, done.follow.state], ['Make the video', 'done'])
      assert.match(done.text, /^<follow_update>\nFake T3 thread “Make the video” \(threadId: th_1\) has ended \(completed\)\./)
      const card = (await server.api('GET', `/api/threads/${thread.id}`)).items.map((i) => i.data).find((d) => d.type === 'follow')
      assert.equal(card.state, 'done')
    } finally {
      await server.stop()
      fs.rmSync(powers, { recursive: true, force: true })
    }
  }))
