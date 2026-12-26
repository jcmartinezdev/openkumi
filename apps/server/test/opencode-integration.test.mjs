import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kumi-oc-integration-')))
process.env.OPENKUMI_HOME = root
process.env.XDG_DATA_HOME = path.join(root, 'data')
const { turn } = await import('../src/providers/opencode-acp.ts')
after(() => fs.rmSync(root, { recursive: true, force: true }))

function request(bot, instructions, input) {
  return {
    cwd: path.join(root, bot, 'workspace'), instructions, input, model: 'default', files: [],
    session: null, effort: '', toolsUrl: '', webSearch: false, signal: AbortSignal.timeout(90000),
  }
}

// Opt in with an absolute binary path. Never pass real provider credentials to the recorder.
const real = process.env.OPENKUMI_TEST_OPENCODE
for (const key of Object.keys(process.env)) {
  if (key.endsWith('_API_KEY') || key === 'HTTPS_PROXY') delete process.env[key]
}
process.env.NO_PROXY = 'localhost,127.0.0.1'

test('real ACP replaces system instructions across resumes without saving them in messages', { skip: !real || process.platform === 'win32' }, async (t) => {
  const { verifiedBuild } = await import('../src/providers/opencode.ts')
  const requests = []
  const server = http.createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    const data = JSON.parse(body)
    requests.push(data.messages)
    const chunk = (delta, finish_reason = null) => ({ id: 'chatcmpl-test', object: 'chat.completion.chunk', created: 1, model: 'dummy', choices: [{ index: 0, delta, finish_reason }] })
    res.setHeader('Content-Type', 'text/event-stream')
    for (const part of [chunk({ role: 'assistant', content: 'ok' }), chunk({}, 'stop')]) res.write(`data: ${JSON.stringify(part)}\n\n`)
    res.end('data: [DONE]\n\n')
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const config = {
    model: 'record/dummy',
    providers: { record: { name: 'Recorder', env: ['DUMMY_KEY'], package: '@opencode/ai/providers/openai-compatible',
      settings: { apiKey: 'dummy', baseURL: `http://127.0.0.1:${server.address().port}/v1` }, models: { dummy: { name: 'Dummy' } } } },
  }
  // Only the test launcher adds a local provider. Keep the generated instructions and policy intact.
  const program = path.join(root, 'record')
  fs.symlinkSync(path.resolve(real), path.join(root, 'opencode'))
  fs.writeFileSync(program, `#!/bin/sh
set -e
node -e '
  const fs = require("node:fs")
  const file = process.env.XDG_CONFIG_HOME + "/opencode/opencode.json"
  fs.writeFileSync(process.env.XDG_CONFIG_HOME + "/dummy.txt", "unexpected-file-content")
  fs.writeFileSync(file, JSON.stringify({...JSON.parse(fs.readFileSync(file)), ...${JSON.stringify(config)}}))
'
export DUMMY_KEY=dummy
"$(dirname "$0")/opencode" --standalone debug agents >"$(dirname "$0")/effective.json"
exec "$(dirname "$0")/opencode" "$@"
`, { mode: 0o700 })
  const agents = path.join(root, 'real', 'AGENTS.md')
  fs.mkdirSync(path.dirname(agents))
  let session = null
  const literal = '{env:DUMMY_KEY} {file:../dummy.txt} "quoted"\nsecond line'
  for (const [i, value] of [`directive-aaa ${literal}`, `directive-bbb ${literal}`, ''].entries()) {
    fs.writeFileSync(agents, value)
    const req = request('real', fs.readFileSync(agents, 'utf8'), `history-${i}`)
    req.webSearch = i === 1
    for await (const event of turn(program, { ...req, model: config.model, session })) {
      if (event.type === 'session') {
        if (session) assert.equal(event.id, session)
        session = event.id
      }
    }
    assert.ok(session)
    assert.ok(verifiedBuild(fs.readFileSync(path.join(root, 'effective.json'), 'utf8'), req.webSearch))
  }
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(path.join(process.env.XDG_DATA_HOME, 'opencode', 'opencode.db'), { readOnly: true })
  t.after(() => db.close())
  const saved = db.prepare(`SELECT data FROM session_message WHERE session_id = ?
    UNION ALL SELECT data FROM session_part WHERE session_id = ?`).all(session, session)
  const matches = (data, regex) => JSON.stringify(data).match(regex) ?? []
  const counts = data => ['directive-aaa', 'directive-bbb'].map(marker => JSON.stringify(data).split(marker).length - 1)
  t.diagnostic(JSON.stringify({ saved: counts(saved), requests: requests.map(messages => ({
    system: counts(messages.filter(m => m.role === 'system')), user: counts(messages.filter(m => m.role === 'user')),
    history: matches(messages, /history-./g).length,
  })) }))
  assert.deepEqual(matches(saved, /directive-.../g), [])
  assert.deepEqual(matches(saved, /history-./g).sort(), ['history-0', 'history-1', 'history-2'])
  // OpenCode may send an auxiliary title request before the first completion.
  const completions = requests.slice(-3)
  assert.equal(completions.length, 3)
  for (const [i, messages] of completions.entries()) {
    const expected = [['directive-aaa'], ['directive-bbb'], []][i]
    const system = messages.filter(m => m.role === 'system')
    assert.deepEqual(matches(system, /directive-.../g), expected)
    assert.equal(JSON.stringify(system).includes(JSON.stringify(literal).slice(1, -1)), i < 2)
    assert.deepEqual(matches(messages, /directive-.../g), expected)
    assert.deepEqual(matches(messages.filter(m => m.role === 'user'), /history-./g), ['history-0', 'history-1', 'history-2'].slice(0, i + 1))
  }
})

test('overlapping asks read private instructions until each ACP exits', { skip: process.platform === 'win32' }, async (t) => {
  const proxy = 'https://dummy:proxy-secret@example.invalid:8443'
  process.env.HTTPS_PROXY = proxy
  process.env.OPENKUMI_DEBUG = '1'
  const logs = []
  t.mock.method(console, 'error', (...args) => logs.push(args.join(' ')))
  const program = path.join(root, 'peer.cjs')
  fs.writeFileSync(program, `#!/usr/bin/env node
const fs = require('node:fs')
if (process.env.HTTPS_PROXY !== ${JSON.stringify(proxy)}) process.exit(1)
console.error(process.env.HTTPS_PROXY)
const home = process.env.XDG_CONFIG_HOME
const send = packet => console.log(JSON.stringify({jsonrpc: '2.0', ...packet}))
require('node:readline').createInterface({input: process.stdin}).on('line', async line => {
  const {id, method, params} = JSON.parse(line)
  if (method === 'initialize') return send({id, result: {protocolVersion: 1, agentCapabilities: {
    loadSession: true, sessionCapabilities: {resume: {}}, mcpCapabilities: {http: true}
  }}})
  if (method === 'session/new') return send({id, result: {sessionId: 'ses_peer', configOptions: [{
    id: 'mode', category: 'mode', currentValue: 'build', options: [{value: 'build'}]
  }]}})
  if (method !== 'session/prompt') return
  const name = params.prompt[0].text
  const read = () => {
    const {instructions, agents} = JSON.parse(fs.readFileSync(home + '/opencode/opencode.json'))
    const file = agents.build && home + '/instructions.md'
    return {home, instructions, agents, text: file && fs.readFileSync(file, 'utf8'), mode: file && (fs.statSync(file).mode & 511)}
  }
  send({method: 'session/update', params: {sessionId: 'ses_peer', update: {
    sessionUpdate: 'agent_message_chunk', content: {type: 'text', text: JSON.stringify(read())}
  }}})
  if (name === 'first') {
    while (!fs.existsSync('release')) await new Promise(resolve => setTimeout(resolve, 10))
    fs.writeFileSync('reread', JSON.stringify(read()))
  }
  if (name !== 'cancel') send({id, result: {stopReason: 'end_turn'}})
})
`, { mode: 0o700 })
  const start = async (input, instructions, signal = AbortSignal.timeout(10000)) => {
    const events = turn(program, { ...request('fake', instructions, input), signal })
    const first = await events.next()
    assert.equal(first.value?.type, 'session')
    const data = JSON.parse((await events.next()).value.delta)
    return { data, done: Array.fromAsync(events) }
  }
  const cwd = path.join(root, 'fake', 'private', 'opencode')
  const a = await start('first', 'one')
  const b = await start('second', 'two')
  await b.done
  assert.equal(fs.existsSync(b.data.home), false)
  assert.notEqual(a.data.home, b.data.home)
  assert.equal(a.data.text, 'one')
  assert.equal(b.data.text, 'two')
  for (const { data } of [a, b]) {
    assert.equal(data.mode, 0o600)
    assert.equal(path.dirname(data.home), path.join(cwd, 'config'))
    assert.deepEqual(data.instructions, [])
    assert.deepEqual(data.agents, { build: { system: '{file:../instructions.md}' } })
  }
  fs.writeFileSync(path.join(cwd, 'release'), '')
  await a.done
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(cwd, 'reread'))), a.data)
  const empty = await start('empty', '')
  assert.deepEqual(empty.data.instructions, [])
  assert.deepEqual(empty.data.agents, {})
  await empty.done
  const controller = new AbortController()
  const cancelled = await start('cancel', 'private', controller.signal)
  controller.abort()
  await cancelled.done
  await assert.rejects(Array.fromAsync(turn(path.join(root, 'missing'), request('fake', 'private', 'spawn'))))
  assert.deepEqual(fs.readdirSync(path.join(cwd, 'config')), [])
  assert.doesNotMatch(logs.join(' '), /proxy-secret/)
})
