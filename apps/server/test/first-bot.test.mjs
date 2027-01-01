// The main assistant, Kumi, is made when OpenKumi first starts, before it has looked at which
// providers are installed and signed in (bots.ts, settleEngines). Once they are known it must
// run on one that is ready: someone with only Claude Code signed in can talk to it at once, someone
// with Codex keeps Codex, and a Kumi that has answered on its engine keeps it. Each test runs its own
// server with no scripted mock provider, on the tests' stand-ins for the engines; an engine that is
// "not installed" is given a path where there is no program.
import { opencodeBin } from './fixtures/opencode-bin.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

/** A server keeps its data in the folder of the person it runs for: here the first one, made when it first starts. */
const dataOf = (home) => path.join(home, 'people', JSON.parse(fs.readFileSync(path.join(home, 'people.json'), 'utf8'))[0].name)

const PORT = 6800 + Math.floor(Math.random() * 90)
const running = new Set()
after(() => Promise.all([...running].map((server) => new Promise((resolve) => (server.once('exit', resolve), server.kill('SIGKILL'))))))

const fixture = (name) => path.resolve('test/fixtures', name)

/** Starts a server for `home` with these engines ready; the others are not installed. Antigravity and Codex can be installed and signed out; Codex can be at a path of the test's own, for it to remove. */
async function start(home, { codex = false, claude = false, agy = '', opencode = false } = {}) {
  const missing = path.join(home, 'no-such-program')
  const server = spawn(process.execPath, ['src/index.ts'], {
    env: {
      ...process.env,
      OPENKUMI_HOME: home,
      OPENKUMI_PORT: String(PORT),
      OPENKUMI_MOCK: '',
      OPENKUMI_TELEMETRY: '0',
      OPENKUMI_CODEX_BIN: path.isAbsolute(String(codex)) ? codex : codex ? fixture('fake-codex.mjs') : missing,
      OPENKUMI_FAKE_CODEX_SIGNED_OUT: codex === 'signed out' ? '1' : '',
      OPENKUMI_CLAUDE_BIN: claude ? fixture('fake-claude.mjs') : missing,
      OPENKUMI_GROK_BIN: missing,
      OPENKUMI_AGY_BIN: agy ? fixture('fake-agy.mjs') : missing,
      OPENKUMI_FAKE_AGY_SIGNED_OUT: agy === 'signed out' ? '1' : '',
      OPENKUMI_OPENCODE_BIN: opencode ? opencodeBin() : missing,
    },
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
  /** The server's state once it has looked at the engines: none of them says "Checking…" any more. */
  const looked = () => until(async () => {
    const state = await api('GET', '/api/state')
    const engines = state.providers.filter((p) => ['codex', 'claude-code', 'grok', 'antigravity', 'opencode'].includes(p.id))
    return engines.every((p) => p.detail !== 'Checking…') && state
  })
  const stop = async () => {
    server.kill('SIGTERM')
    const late = setTimeout(() => server.kill('SIGKILL'), 20_000)
    await exited
    clearTimeout(late)
  }
  return { api, looked, stop }
}

async function until(check, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > deadline) throw new Error('Condition was not met in time')
    await new Promise((r) => setTimeout(r, 50))
  }
}

async function withHome(fn) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-first-bot-'))
  try {
    await fn(home)
  } finally {
    await Promise.all([...running].map((server) => new Promise((resolve) => (server.once('exit', resolve), server.kill('SIGKILL')))))
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
}

const kumiOf = (state) => state.bots.find((b) => b.name === 'Kumi')
const engineOf = (bot) => [bot.provider, bot.model, bot.effort]
/** What Kumi's own file says it runs on, as it is on disk. */
const written = (home, bot) => fs.readFileSync(path.join(dataOf(home), 'bots', bot.id, 'bot.md'), 'utf8').match(/^provider: (.*)$/m)?.[1]

test('on a fresh install with only Claude Code signed in, Kumi runs on Claude Code and can answer', () =>
  withHome(async (home) => {
    const server = await start(home, { claude: true })
    const state = await server.looked()
    assert.deepEqual(state.providers.filter((p) => p.connected).map((p) => p.id).filter((id) => id !== 'local'), ['claude-code'])
    // It is the only one that is on: the others were not found, and are off until they are.
    assert.deepEqual(state.providers.filter((p) => p.enabled).map((p) => p.id).filter((id) => id !== 'local'), ['claude-code'])
    const openCode = state.providers.find((p) => p.id === 'opencode')
    assert.deepEqual([openCode.connected, openCode.enabled, openCode.detail], [false, false, 'Not found'])
    // The look at the engines is announced first, and Kumi's move right after it.
    const kumi = await until(async () => {
      const bot = kumiOf(await server.api('GET', '/api/state'))
      return bot.provider === 'claude-code' && bot
    })
    assert.deepEqual(engineOf(kumi), ['claude-code', '', ''])
    assert.equal(written(home, kumi), 'claude-code')
    // And it answers, where before it said to connect a model.
    const thread = await server.api('POST', `/api/bots/${kumi.id}/messages`, { text: 'hello' })
    const said = await until(async () => {
      const { thread: now, items } = await server.api('GET', `/api/threads/${thread.id}`)
      return now.status === 'idle' && items.find((i) => i.data.type === 'message' && i.data.role === 'assistant')
    })
    assert.match(said.data.text, /hello/)
    await server.stop()
  }))

test('Kumi stays on Codex where Codex is signed in, and one left on Codex with nothing to run it moves to an engine that is ready', () =>
  withHome(async (home) => {
    let server = await start(home, { codex: true, claude: true })
    const state = await server.looked()
    assert.ok(['codex', 'claude-code'].every((id) => state.providers.find((p) => p.id === id).connected))
    // Settles once the server has looked again, and so once it has done whatever it does after a look.
    await server.api('POST', '/api/providers/check')
    // Codex comes first among the engines, as it always has.
    assert.deepEqual(engineOf(kumiOf(await server.api('GET', '/api/state'))), ['codex', '', ''])
    await server.stop()

    // Codex is gone, and Kumi has never answered anything: it moves, as on an install made before this was fixed.
    server = await start(home, { claude: true })
    const kumi = await until(async () => {
      const bot = kumiOf(await server.api('GET', '/api/state'))
      return bot.provider === 'claude-code' && bot
    })
    assert.deepEqual(engineOf(kumi), ['claude-code', '', ''])
    assert.equal(written(home, kumi), 'claude-code')
    await server.stop()
  }))

test('a Kumi that has answered on its engine keeps it when it is not ready', () =>
  withHome(async (home) => {
    let server = await start(home, { codex: true, claude: true })
    const kumi = kumiOf(await server.looked())
    assert.equal(kumi.provider, 'codex')
    const thread = await server.api('POST', `/api/bots/${kumi.id}/messages`, { text: 'hello' })
    await until(async () => (await server.api('GET', `/api/threads/${thread.id}`)).thread.status === 'idle')
    await server.stop()

    server = await start(home, { claude: true })
    await server.looked()
    await server.api('POST', '/api/providers/check')
    const state = await server.api('GET', '/api/state')
    assert.equal(state.providers.find((p) => p.id === 'claude-code').connected, true)
    assert.equal(state.providers.find((p) => p.id === 'codex').connected, false)
    assert.deepEqual(engineOf(kumiOf(state)), ['codex', '', ''])
    await server.stop()
  }))

test('a Kumi whose model was chosen keeps its engine when it is not ready, though it never answered', () =>
  withHome(async (home) => {
    let server = await start(home, { codex: true, claude: true })
    const kumi = kumiOf(await server.looked())
    await server.api('PATCH', `/api/bots/${kumi.id}`, { model: 'gpt-test' })
    await server.stop()

    server = await start(home, { claude: true })
    await server.looked()
    await server.api('POST', '/api/providers/check')
    assert.deepEqual(engineOf(kumiOf(await server.api('GET', '/api/state'))), ['codex', 'gpt-test', ''])
    await server.stop()
  }))

test('bots made while there was no model at all move to the first one that is installed, and one put on an engine of its own stays there', () =>
  withHome(async (home) => {
    let server = await start(home)
    const state = await server.looked()
    assert.deepEqual(state.providers.filter((p) => p.connected).map((p) => p.id).filter((id) => id !== 'local'), [])
    const kumi = kumiOf(state)
    const travel = await server.api('POST', '/api/bots', { name: 'Travel' })
    const chosen = await server.api('POST', '/api/bots', { name: 'Chosen', provider: 'grok' })
    const named = await server.api('POST', '/api/bots', { name: 'Named', provider: 'codex', model: 'gpt-test' })
    assert.deepEqual([kumi, travel].map(engineOf), [['codex', '', ''], ['codex', '', '']])
    // Written to before there was anything to answer, as an app from before this could.
    const thread = await server.api('POST', `/api/bots/${kumi.id}/messages`, { text: 'hello' })
    await until(async () => (await server.api('GET', `/api/threads/${thread.id}`)).thread.status === 'error')
    await server.stop()

    server = await start(home, { claude: true })
    await server.looked()
    await server.api('POST', '/api/providers/check')
    const { bots } = await server.api('GET', '/api/state')
    const now = (bot) => engineOf(bots.find((b) => b.id === bot.id))
    assert.deepEqual([kumi, travel].map(now), [['claude-code', '', ''], ['claude-code', '', '']])
    assert.equal(written(home, travel), 'claude-code')
    assert.deepEqual([chosen, named].map(now), [['grok', '', ''], ['codex', 'gpt-test', '']])
    await server.stop()
  }))

test('a bot on a Codex that is installed but signed out stays on it', () =>
  withHome(async (home) => {
    const server = await start(home, { claude: true, codex: 'signed out' })
    const codex = (await server.looked()).providers.find((p) => p.id === 'codex')
    assert.deepEqual([codex.connected, codex.detail], [false, 'Installed, not signed in'])
    const bot = await server.api('POST', '/api/bots', { name: 'On ChatGPT', provider: 'codex' })
    await server.api('POST', '/api/providers/check')
    const { bots } = await server.api('GET', '/api/state')
    assert.deepEqual(engineOf(bots.find((b) => b.id === bot.id)), ['codex', '', ''])
    await server.stop()
  }))

test('a bot that has answered stays on its engine when that is removed, and the apps are told once a message to it has failed', () =>
  withHome(async (home) => {
    const programs = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-first-bot-programs-'))
    try {
      const codex = path.join(programs, 'codex')
      fs.symlinkSync(fixture('fake-codex.mjs'), codex)
      const server = await start(home, { codex, claude: true })
      const kumi = kumiOf(await server.looked())
      const ask = async (text, ends) => {
        const { id } = await server.api('POST', `/api/bots/${kumi.id}/messages`, { text })
        await until(async () => (await server.api('GET', `/api/threads/${id}`)).thread.status === ends)
      }
      const standing = async () => {
        const state = await server.api('GET', '/api/state')
        const { connected, detail } = state.providers.find((p) => p.id === 'codex')
        return [engineOf(kumiOf(state)), connected, detail]
      }
      await ask('hello', 'idle')
      fs.rmSync(codex)
      // Nothing has looked since: what the apps know is from before.
      assert.deepEqual(await standing(), [['codex', '', ''], true, 'Signed in with ChatGPT'])
      await ask('hello?', 'error')
      await until(async () => (await standing())[1] === false)
      assert.deepEqual(await standing(), [['codex', '', ''], false, 'Not installed'])
      // Installed again, a look at it alone finds it, and the bot goes on where it was.
      fs.symlinkSync(fixture('fake-codex.mjs'), codex)
      await server.api('POST', '/api/providers/check', { provider: 'codex' })
      assert.deepEqual(await standing(), [['codex', '', ''], true, 'Signed in with ChatGPT'])
      await ask('hello again', 'idle')
      await server.stop()
    } finally {
      fs.rmSync(programs, { recursive: true, force: true })
    }
  }))

test('a turn that fails has the engine it ran on looked at, also when the bot was given another meanwhile', () =>
  withHome(async (home) => {
    const programs = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-first-bot-programs-'))
    try {
      // Notes down each process of it, for the test to end the one that is answering.
      const codex = path.join(programs, 'codex')
      const started = path.join(programs, 'started')
      fs.writeFileSync(codex, `#!/bin/sh\necho "$$ $*" >> '${started}'\nexec '${process.execPath}' '${fixture('fake-codex.mjs')}' "$@"\n`, { mode: 0o755 })
      const server = await start(home, { codex, claude: true })
      const kumi = kumiOf(await server.looked())
      const codexNow = async () => (await server.api('GET', '/api/state')).providers.find((p) => p.id === 'codex').detail
      assert.equal(await codexNow(), 'Signed in with ChatGPT')
      const known = fs.readFileSync(started, 'utf8').length
      const { id } = await server.api('POST', `/api/bots/${kumi.id}/messages`, { text: '!slow' })
      const answering = () => fs.readFileSync(started, 'utf8').slice(known).split('\n').filter((line) => line.includes('app-server')).map((line) => parseInt(line))
      await until(() => answering().length)
      await server.api('PATCH', `/api/bots/${kumi.id}`, { provider: 'claude-code', model: '' })
      fs.rmSync(codex)
      for (const pid of answering()) process.kill(pid, 'SIGKILL')
      await until(async () => (await server.api('GET', `/api/threads/${id}`)).thread.status === 'error')
      assert.equal(engineOf(kumiOf(await server.api('GET', '/api/state')))[0], 'claude-code')
      await until(async () => (await codexNow()) === 'Not installed')
      await server.stop()
    } finally {
      fs.rmSync(programs, { recursive: true, force: true })
    }
  }))

test('a look at the local models alone tells the apps when their server stopped, and when it is back', () =>
  withHome(async (home) => {
    const model = http.createServer((req, res) => {
      if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'tiny-local' }] }))
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Here.' } }] })}\n\ndata: [DONE]\n\n`)
    })
    const listen = (port) => new Promise((resolve) => model.listen(port, '127.0.0.1', resolve))
    await listen(0)
    const { port } = model.address()
    try {
      const server = await start(home, { claude: true })
      await server.looked()
      await server.api('PATCH', '/api/settings', { localUrl: `http://127.0.0.1:${port}/v1` })
      const local = async () => (await server.api('GET', '/api/state')).providers.find((p) => p.id === 'local')
      await until(async () => (await local()).connected)
      const bot = await server.api('POST', '/api/bots', { name: 'Private', provider: 'local', model: 'tiny-local' })
      // Only what Ollama has is all there is: another program may take a model it does not list.
      assert.equal((await local()).models, undefined)

      model.closeAllConnections()
      await new Promise((resolve) => model.close(resolve))
      assert.equal((await local()).connected, true)
      await server.api('POST', '/api/providers/check', { provider: 'local' })
      assert.deepEqual([(await local()).connected, (await local()).detail], [false, 'Not answering'])
      const { bots } = await server.api('GET', '/api/state')
      assert.deepEqual(engineOf(bots.find((b) => b.id === bot.id)), ['local', 'tiny-local', ''])

      await listen(port)
      await server.api('POST', '/api/providers/check', { provider: 'local' })
      assert.equal((await local()).connected, true)
      await server.stop()
    } finally {
      model.closeAllConnections()
      model.close()
    }
  }))

test('with only Antigravity signed in, Kumi runs on the Google plan and answers', () =>
  withHome(async (home) => {
    const server = await start(home, { agy: 'signed in' })
    const state = await server.looked()
    assert.deepEqual(state.providers.filter((p) => p.enabled).map((p) => p.id).filter((id) => id !== 'local'), ['antigravity'])
    const kumi = await until(async () => {
      const bot = kumiOf(await server.api('GET', '/api/state'))
      return bot.provider === 'antigravity' && bot
    })
    const thread = await server.api('POST', `/api/bots/${kumi.id}/messages`, { text: 'hello' })
    const said = await until(async () => {
      const { thread: now, items } = await server.api('GET', `/api/threads/${thread.id}`)
      return now.status === 'idle' && items.find((i) => i.data.type === 'message' && i.data.role === 'assistant')
    })
    assert.equal(said.data.text, 'Echo (turn 1): hello')
    await server.stop()
  }))

test('with only OpenCode signed in, Kumi runs on OpenCode and answers', () =>
  withHome(async (home) => {
    const server = await start(home, { opencode: true })
    const state = await server.looked()
    assert.deepEqual(state.providers.filter((p) => p.connected).map((p) => p.id).filter((id) => id !== 'local'), ['opencode'])
    assert.deepEqual(state.providers.filter((p) => p.enabled).map((p) => p.id).filter((id) => id !== 'local'), ['opencode'])
    const kumi = await until(async () => {
      const bot = kumiOf(await server.api('GET', '/api/state'))
      return bot.provider === 'opencode' && bot
    })
    assert.deepEqual(engineOf(kumi), ['opencode', '', ''])
    assert.equal(written(home, kumi), 'opencode')
    const thread = await server.api('POST', `/api/bots/${kumi.id}/messages`, { text: 'hello' })
    const said = await until(async () => {
      const { thread: now, items } = await server.api('GET', `/api/threads/${thread.id}`)
      return now.status === 'idle' && items.find((i) => i.data.type === 'message' && i.data.role === 'assistant')
    })
    assert.equal(said.data.text, 'pong')
    await server.stop()
  }))

test('with Antigravity and OpenCode signed in, Kumi stays on Antigravity and OpenCode comes after it', () =>
  withHome(async (home) => {
    const server = await start(home, { agy: 'signed in', opencode: true })
    const state = await server.looked()
    assert.deepEqual(state.providers.filter((p) => p.enabled).map((p) => p.id).filter((id) => id !== 'local'), ['antigravity', 'opencode'])
    const kumi = kumiOf(state)
    assert.deepEqual(engineOf(kumi), ['antigravity', '', ''])
    assert.equal(written(home, kumi), 'antigravity')
    await server.stop()
  }))

test('Antigravity installed but signed out is off, and a bot on it is told to sign in, with no browser opened for it', () =>
  withHome(async (home) => {
    const server = await start(home, { claude: true, agy: 'signed out' })
    const state = await server.looked()
    const agy = state.providers.find((p) => p.id === 'antigravity')
    assert.deepEqual([agy.connected, agy.enabled, agy.detail, agy.version], [false, false, 'Installed, not signed in', '1.9.0'])
    assert.match(agy.hint, /Run “agy” in a terminal/)
    // A bot left on it (its sign-in ran out since) finds out why it cannot answer.
    const bot = await server.api('POST', '/api/bots', { name: 'On Google', provider: 'antigravity' })
    const thread = await server.api('POST', `/api/bots/${bot.id}/messages`, { text: 'hello' })
    const notice = await until(async () => {
      const { thread: now, items } = await server.api('GET', `/api/threads/${thread.id}`)
      return now.status === 'error' && items.find((i) => i.data.type === 'notice')
    })
    assert.match(notice.data.text, /Antigravity is not signed in\. Run “agy” in a terminal on this computer and sign in with Google\./)
    await server.stop()
  }))
