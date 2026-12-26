import { opencodeBin } from './fixtures/opencode-bin.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kumi-openacp-test-')))
const originalEnv = { ...process.env }
process.env.OPENKUMI_HOME = path.join(root, 'kumi-home')
process.env.XDG_DATA_HOME = path.join(root, 'shared-data')
fs.mkdirSync(process.env.XDG_DATA_HOME, { recursive: true, mode: 0o700 })
const { decidePermission, turn } = await import('../src/providers/opencode-acp.ts')
const { SessionLost } = await import('../src/providers/types.ts')
after(() => {
  for (const key of Object.keys(process.env)) {
    if (!Object.hasOwn(originalEnv, key)) delete process.env[key]
  }
  for (const [key, value] of Object.entries(originalEnv)) process.env[key] = value
  fs.rmSync(root, { recursive: true, force: true })
})

const init = {
  protocolVersion: 1,
  authMethods: [],
  agentCapabilities: {
    loadSession: true,
    mcpCapabilities: { http: true },
    promptCapabilities: { image: true, embeddedContext: true },
    sessionCapabilities: { resume: {} },
  },
}

const CHOICE_OPTIONS = [
  { optionId: 'once', kind: 'allow_once', name: 'Allow once' },
  { optionId: 'always', kind: 'allow_always', name: 'Always allow' },
  { optionId: 'reject', kind: 'reject_once', name: 'Reject' },
]

const notification = (sessionId, update, meta) => ({
  sessionId,
  ...(meta ? { _meta: meta } : {}),
  update,
})
const textUpdate = (text) => ({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } })
const thoughtUpdate = (text) => ({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text } })
const toolUpdate = (sessionUpdate, toolCallId, name, rawInput, extra = {}) => ({
  sessionUpdate,
  toolCallId,
  name,
  title: extra.title ?? name,
  kind: extra.kind ?? 'other',
  rawInput,
  ...(extra._meta ? { _meta: extra._meta } : {}),
})

function permissionParams(overrides = {}) {
  return {
    sessionId: overrides.sessionId ?? 'ses_parent',
    toolCall: {
      toolCallId: 'call-' + (overrides.label ?? 'one'),
      name: overrides.name ?? 'openkumi_echo',
      title: 'Echo',
      kind: 'other',
      rawInput: { text: 'hello' },
      ...(overrides.toolMeta ? { _meta: overrides.toolMeta } : {}),
    },
    options: overrides.options ?? CHOICE_OPTIONS,
    ...(overrides.meta ? { _meta: overrides.meta } : {}),
  }
}

function setup(name, scenario) {
  const dir = fs.mkdtempSync(path.join(root, name + ' with space '))
  const program = opencodeBin(dir)
  fs.writeFileSync(
    path.join(dir, 'fake-opencode.json'),
    JSON.stringify({
      log: path.join(dir, 'log.jsonl'),
      acp: { initializeResult: init, sessionId: 'ses_parent', reply: null, usage: null, ...scenario },
    }),
  )
  const workspace = path.join(dir, 'bots', 'one', 'workspace')
  fs.mkdirSync(workspace, { recursive: true })
  const readLog = () =>
    fs
      .readFileSync(path.join(dir, 'log.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
  const requests = (method) => readLog().filter((entry) => entry.event === 'request' && entry.method === method)
  const pid = () => readLog().find((entry) => entry.event === 'started')?.pid ?? 0
  const alive = () => {
    const id = pid()
    if (!id) return false
    try {
      process.kill(id, 0)
      return true
    } catch (error) {
      return error.code === 'EPERM'
    }
  }
  return { dir, program, workspace, expectedCwd: path.resolve(workspace, '..', 'private', 'opencode'), readLog, requests, pid, alive }
}

async function toolsEndpoint(tools = [{ name: 'echo', description: 'Echo', inputSchema: { type: 'object' } }]) {
  const requests = []
  const server = http.createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => {
      requests.push({ method: request.method, body: JSON.parse(body) })
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { tools } }))
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  return { url: `http://127.0.0.1:${port}/mcp/token`, requests, close: () => new Promise((resolve) => server.close(resolve)) }
}

function request(workspace, toolsUrl, extra = {}) {
  return {
    model: 'default',
    instructions: '',
    input: 'hello',
    files: [],
    session: null,
    cwd: workspace,
    toolsUrl,
    effort: '',
    webSearch: false,
    signal: new AbortController().signal,
    ...extra,
  }
}

async function collect(generator) {
  const events = []
  for await (const event of generator) events.push(event)
  return events
}

test('decidePermission approves only one run of a current parent allowed tool', () => {
  const allowed = new Set(['openkumi_echo'])
  const once = { outcome: { outcome: 'selected', optionId: 'once' } }
  const reject = { outcome: { outcome: 'selected', optionId: 'reject' } }
  const cancel = { outcome: { outcome: 'cancelled' } }

  const check = (overrides, expected, tools = allowed) =>
    assert.deepEqual(decidePermission(permissionParams(overrides), 'ses_parent', tools, false), expected, JSON.stringify(overrides))
  check({}, once)
  for (const name of ['websearch', 'bash', 'fs/read_text_file', 'terminal/create']) check({ name }, reject)
  for (const name of ['echo', 'openkumi_']) check({ name }, reject, new Set([name]))
  check({ toolMeta: { parentSessionId: 'ses_parent', child: true } }, reject)
  check({ toolMeta: { nested: { 'opencode/child-session': 'ses_child' } } }, reject)
  assert.deepEqual(decidePermission(null, 'ses_parent', allowed, false), cancel)
  assert.deepEqual(decidePermission(permissionParams(), '', allowed, false), reject)
  assert.deepEqual(decidePermission(permissionParams(), 'ses_parent', allowed, false, AbortSignal.abort()), cancel)

  // A duplicate ID, ambiguous refusal or malformed choice must never authorize a tool.
  const [grant, always, deny] = CHOICE_OPTIONS
  for (const options of [
    [], [always], [grant, grant, deny], [grant, { ...deny, optionId: 'once' }, deny],
    [grant, null, deny], [{ ...deny, optionId: 'once' }], [{ ...grant, kind: 'future_kind' }, deny],
  ]) check({ options }, cancel)
  check({ name: 'bash', options: [{ ...deny, optionId: 'always' }] }, cancel)
  check({ options: [{ ...grant, optionId: 'always' }, deny] }, reject)
  check({ name: 'bash', options: [{ ...deny, optionId: 'no' }, grant] }, { outcome: { outcome: 'selected', optionId: 'no' } })
})

test('turn starts a plain private session, configures it, streams updates and cleans up', async () => {
  const tools = await toolsEndpoint()
  try {
    const fake = setup('full', {
      sessionId: 'ses_new',
      configOptions: [
        { id: 'model', category: 'model', currentValue: 'mock/one', options: [{ value: 'mock/one' }, { value: 'mock/two' }] },
        { id: 'effort', category: 'thought_level', currentValue: 'low', options: [{ value: 'low' }] },
        { id: 'mode', category: 'mode', currentValue: 'plan', options: [{ value: 'build' }, { value: 'plan' }] },
      ],
      modelConfigOptions: [
        { id: 'model', category: 'model', currentValue: 'mock/two', options: [{ value: 'mock/one' }, { value: 'mock/two' }] },
        { id: 'effort', category: 'thought_level', currentValue: 'low', options: [{ value: 'low' }, { value: 'high' }] },
        { id: 'mode', category: 'mode', currentValue: 'plan', options: [{ value: 'build' }, { value: 'plan' }] },
      ],
      permissions: [
        { label: 'allowed echo', params: permissionParams({ sessionId: 'ses_new' }) },
        { label: 'websearch on', params: permissionParams({ sessionId: 'ses_new', name: 'websearch' }) },
        { label: 'unknown shell', params: permissionParams({ sessionId: 'ses_new', name: 'shell' }) },
        {
          label: 'child session',
          params: permissionParams({ sessionId: 'ses_new', meta: { 'opencode/child-session': 'ses_child' } }),
        },
        { label: 'past session', params: permissionParams({ sessionId: 'ses_old' }) },
        {
          label: 'persistent only',
          params: permissionParams({
            sessionId: 'ses_new',
            options: [{ optionId: 'always', kind: 'allow_always', name: 'Always' }],
          }),
        },
      ],
      updates: [
        notification('ses_new', thoughtUpdate('think ')),
        notification('ses_new', thoughtUpdate('more')),
        notification('ses_new', textUpdate('Hel')),
        notification('ses_new', textUpdate('lo')),
        notification('ses_new', toolUpdate('tool_call', 'call-echo', 'openkumi_echo', { text: 'hello' })),
        notification('ses_new', textUpdate('after')),
        notification('ses_new', toolUpdate('tool_call', 'call-search', 'websearch', { query: 'cats' })),
        notification('ses_new', toolUpdate('tool_call_update', 'call-search', 'websearch', { query: 'cats' })),
        notification('ses_new', textUpdate('done')),
        notification('ses_child', textUpdate('child text')),
        notification('ses_new', textUpdate('child meta text'), { 'opencode/child-session': 'ses_child' }),
        notification('ses_new', { ...textUpdate('child update meta'), _meta: { child: true } }),
      ],
      promptResult: {
        stopReason: 'end_turn',
        usage: { inputTokens: 60, cachedReadTokens: 40, outputTokens: 20, totalTokens: 120 },
      },
    })

    const picture = path.join(fake.dir, 'picture.png')
    const pictureBytes = Buffer.from('not really a png')
    fs.writeFileSync(picture, pictureBytes)
    const notes = path.join(fake.dir, 'notes.txt')
    fs.writeFileSync(notes, 'text only')

    const events = await collect(
      turn(
        fake.program,
        request(fake.workspace, tools.url, {
          model: 'mock/two',
          effort: 'high',
          instructions: 'SYS',
          input: 'Hi',
          webSearch: true,
          files: [
            { path: picture, type: 'image/png' },
            { path: notes, type: 'text/plain' },
          ],
        }),
      ),
    )

    assert.equal(fake.alive(), false)
    assert.deepEqual(fs.readFileSync(picture), pictureBytes)
    assert.deepEqual(tools.requests[0].body, { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
    assert.equal(tools.requests[0].method, 'POST')

    const initialized = fake.requests('initialize')[0].params
    assert.equal(initialized.protocolVersion, 1)
    assert.deepEqual(initialized.clientCapabilities, {
      fs: { readTextFile: false, writeTextFile: false },
      terminal: false,
    })
    assert.equal(initialized.clientInfo.name, 'openkumi')

    const opened = fake.requests('session/new')[0].params
    assert.equal(opened.cwd, fake.expectedCwd)
    assert.deepEqual(opened.mcpServers, [{ type: 'http', name: 'openkumi', url: tools.url, headers: [] }])
    assert.equal(fake.readLog().find((entry) => entry.event === 'started').cwd, fake.expectedCwd)

    const sets = fake.requests('session/set_config_option').map((entry) => entry.params)
    assert.deepEqual(sets, [
      { sessionId: 'ses_new', configId: 'model', value: 'mock/two' },
      { sessionId: 'ses_new', configId: 'effort', value: 'high' },
      { sessionId: 'ses_new', configId: 'mode', value: 'build' },
    ])

    const prompt = fake.requests('session/prompt')[0].params
    assert.deepEqual(prompt, {
      sessionId: 'ses_new',
      prompt: [
        { type: 'text', text: 'Hi' },
        { type: 'image', data: pictureBytes.toString('base64'), mimeType: 'image/png' },
      ],
    })

    const answered = Object.fromEntries(
      fake
        .readLog()
        .filter((entry) => entry.event === 'permission-answered')
        .map((entry) => [entry.label, entry.result]),
    )
    assert.deepEqual(answered['allowed echo'], { outcome: { outcome: 'selected', optionId: 'once' } })
    assert.deepEqual(answered['websearch on'], { outcome: { outcome: 'selected', optionId: 'once' } })
    assert.deepEqual(answered['unknown shell'], { outcome: { outcome: 'selected', optionId: 'reject' } })
    assert.deepEqual(answered['child session'], { outcome: { outcome: 'selected', optionId: 'reject' } })
    assert.deepEqual(answered['past session'], { outcome: { outcome: 'selected', optionId: 'reject' } })
    assert.deepEqual(answered['persistent only'], { outcome: { outcome: 'cancelled' } })

    assert.deepEqual(events, [
      { type: 'session', id: 'ses_new' },
      { type: 'reasoning_delta', delta: 'think ' },
      { type: 'reasoning_delta', delta: 'more' },
      { type: 'text_delta', delta: 'Hel' },
      { type: 'text_delta', delta: 'lo' },
      { type: 'item', item: { type: 'reasoning', summary: 'think more' } },
      { type: 'item', item: { type: 'message', role: 'assistant', text: 'Hello' } },
      { type: 'text_delta', delta: 'after' },
      { type: 'item', item: { type: 'message', role: 'assistant', text: 'after' } },
      { type: 'item', item: { type: 'web_search_call', action: { query: 'cats' } } },
      { type: 'text_delta', delta: 'done' },
      { type: 'item', item: { type: 'message', role: 'assistant', text: 'done' } },
      { type: 'usage', model: '', input: 100, cached: 40, output: 20 },
    ])
  } finally {
    await tools.close()
  }
})

test('resume sends only the supplied prompt and ignores unavailable effort and disabled search', async () => {
  const fake = setup('resume', {
    sessionId: 'ses_existing',
    configOptions: [
      { id: 'model', category: 'model', currentValue: 'mock/default', options: [{ value: 'mock/default' }, { value: 'mock/other' }] },
      { id: 'effort', category: 'thought_level', currentValue: 'low', options: [{ value: 'low' }] },
      { id: 'mode', category: 'mode', currentValue: 'build', options: [{ value: 'build' }] },
    ],
    updates: [
      notification('ses_existing', textUpdate('resumed')),
      notification('ses_existing', toolUpdate('tool_call', 'search-off', 'websearch', { query: 'hidden' })),
    ],
    promptResult: { stopReason: 'end_turn', usage: { inputTokens: 5, outputTokens: 2 } },
  })

  const events = await collect(
    turn(
      fake.program,
      request(fake.workspace, '', {
        session: 'ses_existing',
        model: 'default',
        effort: 'high',
        instructions: 'SYS',
        input: 'again',
      }),
    ),
  )

  assert.equal(fake.alive(), false)
  assert.equal(fake.requests('session/new').length, 0)
  assert.deepEqual(fake.requests('session/resume').map((r) => r.params), [
    { sessionId: 'ses_existing', cwd: fake.expectedCwd, mcpServers: [] },
  ])
  assert.equal(fake.requests('session/set_config_option').length, 0)
  assert.deepEqual(fake.requests('session/prompt')[0].params, {
    sessionId: 'ses_existing',
    prompt: [
      { type: 'text', text: 'again' },
    ],
  })
  assert.deepEqual(events, [
    { type: 'session', id: 'ses_existing' },
    { type: 'text_delta', delta: 'resumed' },
    { type: 'item', item: { type: 'message', role: 'assistant', text: 'resumed' } },
    { type: 'usage', model: 'mock/default', input: 5, cached: 0, output: 2 },
  ])
})

test('only parent work accepts a prompt before a later error', async () => {
  for (const update of [null, textUpdate('hello'), thoughtUpdate('thinking'), toolUpdate('tool_call', 'id', 'openkumi_echo')]) {
    const fake = setup('work', {
      preUpdates: [
        notification('ses_parent', { sessionUpdate: 'session_info_update' }),
        notification('other', textUpdate('other')),
        notification('ses_parent', textUpdate('child'), { child: true }),
        ...(update ? [notification('ses_parent', update)] : []),
      ],
      promptError: { code: -32603, message: 'internal error' },
    })
    const events = []
    await assert.rejects(async () => {
      for await (const event of turn(fake.program, request(fake.workspace, ''))) events.push(event)
    }, /refused the request/)
    if (!update) assert.deepEqual(events, [])
    else {
      assert.deepEqual(events[0], { type: 'session', id: 'ses_parent' })
      assert.equal(events.filter(e => e.type === 'session').length, 1)
    }
  }
})

test('silent completion accepts once and counts independently reported usage', async () => {
  for (const [usage, input, cached, output] of [
    [{ inputTokens: 10, cachedReadTokens: 2, cachedWriteTokens: 3, outputTokens: 4, thoughtTokens: 5 }, 15, 2, 9],
    [{ cachedWriteTokens: 3, inputTokens: -4 }, 3, 0, 0],
    [{ thoughtTokens: 5, outputTokens: '4' }, 0, 0, 5],
    [{}, 0, 0, 0],
  ]) {
    const fake = setup('usage', { promptResult: { stopReason: 'end_turn', usage } })
    const events = await collect(turn(fake.program, request(fake.workspace, '')))
    assert.deepEqual(events, [
      { type: 'session', id: 'ses_parent' },
      ...(input || output ? [{ type: 'usage', model: 'demo/sample', input, cached, output }] : []),
    ])
  }
})

test('structured provider errors keep bounded remedies without exposing diagnostics', async () => {
  for (const [data, message, expected] of [
    [{ errorName: 'provider.free-limit', status: 429 }, ' Free usage limit reached.\nSwitch models or add credits. Authorization: Bearer sensitive', /Free usage limit reached. Switch models or add credits/],
    [{ errorName: 'provider.free-limit' }, undefined, /usage limit/],
    [{ status: 429 }, 'quota api_key=sensitive', /usage limit/],
    [{ status: 401 }, 'denied\n    at fn (sensitive)', /Sign in/],
    [{ status: 403 }, 'no access sk-sensitive', /access/],
    [{ errorName: 'provider.failed' }, 'try again ' + 'x'.repeat(900) + 'sensitive', /try again/],
    [{ errorName: 5 }, 'sensitive', /^OpenCode refused the request\.$/],
  ]) {
    const fake = setup('provider', { promptError: { code: -32603, message, data: { ...data, headers: 'sensitive' } } })
    await assert.rejects(collect(turn(fake.program, request(fake.workspace, ''))), error => {
      assert.match(error.message, expected)
      assert.doesNotMatch(error.message, /sensitive|\p{Cc}/u)
      assert.ok(error.message.length < 650)
      return true
    })
  }
})

test('turn says to sign in when OpenCode has no models left', async () => {
  // What OpenCode 2.6.6 answers with nobody signed in and its free models off.
  const fake = setup('no-models', { newError: { code: -32603, message: 'Internal error: No models are available', data: { errorName: 'CatalogNotReady' } } })
  await assert.rejects(collect(turn(fake.program, request(fake.workspace, ''))), /OpenCode has no models to run on\. Sign in with `opencode auth login`/)
  assert.equal(fake.requests('session/prompt').length, 0)
})

test('turn reports a session OpenCode no longer has as lost, and never silently starts another', async () => {
  const fake = setup('missing', { missingSession: true })
  await assert.rejects(
    collect(turn(fake.program, request(fake.workspace, '', { session: 'ses_gone' }))),
    (error) => error instanceof SessionLost && /OpenCode could not find this conversation/.test(error.message),
  )
  assert.equal(fake.requests('session/new').length, 0)
  assert.equal(fake.requests('session/prompt').length, 0)
  assert.equal(fake.alive(), false)
})

test('turn rejects unoffered models before prompting and cleans up', async () => {
  const fake = setup('bad-model', {
    configOptions: [
      { id: 'model', category: 'model', currentValue: 'mock/one', options: [{ value: 'mock/one' }] },
      { id: 'mode', category: 'mode', currentValue: 'build', options: [{ value: 'build' }] },
    ],
  })
  await assert.rejects(
    collect(turn(fake.program, request(fake.workspace, '', { model: 'mock/missing' }))),
    /The model "mock\/missing" is not offered by OpenCode\./,
  )
  assert.equal(fake.requests('session/set_config_option').length, 0)
  assert.equal(fake.requests('session/prompt').length, 0)
  assert.equal(fake.alive(), false)
})

test('turn fails clearly when ACP lacks HTTP MCP or resume support', async () => {
  const noMcp = setup('no-mcp', {
    initializeResult: {
      ...init,
      agentCapabilities: { ...init.agentCapabilities, mcpCapabilities: { http: false } },
    },
  })
  await assert.rejects(
    collect(turn(noMcp.program, request(noMcp.workspace, ''))),
    /cannot use OpenKumi tools over HTTP MCP/,
  )
  assert.equal(noMcp.requests('session/new').length, 0)
  assert.equal(noMcp.alive(), false)

  const noResume = setup('no-resume', {
    initializeResult: {
      ...init,
      agentCapabilities: { ...init.agentCapabilities, sessionCapabilities: {} },
    },
  })
  await assert.rejects(collect(turn(noResume.program, request(noResume.workspace, ''))), /cannot resume conversations/)
  assert.equal(noResume.requests('session/new').length, 0)
  assert.equal(noResume.alive(), false)
})

test('incompatible protocol and unsupported images fail before opening a session', async () => {
  for (const [initializeResult, error] of [
    [{ ...init, protocolVersion: 2 }, /speaks ACP version 2/],
    [{ ...init, agentCapabilities: { ...init.agentCapabilities, promptCapabilities: {} } }, /does not support pictures/],
  ]) {
    const fake = setup('capabilities', { initializeResult })
    const picture = path.join(fake.workspace, 'file.png')
    fs.writeFileSync(picture, 'test')
    await assert.rejects(collect(turn(fake.program, request(fake.workspace, '', { files: [{ path: picture, type: 'image/png' }] }))), error)
    assert.equal(fake.requests('session/new').length, 0)
    assert.equal(fake.alive(), false)
  }
})

test('a cancelled prompt keeps partial text; refusal and unknown stops report errors', async () => {
  for (const [stopReason, error] of [['cancelled', null], ['refusal', /refused to answer/], ['unknown', /ended the turn with: unknown/]]) {
    const fake = setup(stopReason, { updates: [notification('ses_parent', textUpdate('partial'))], promptResult: { stopReason } })
    const events = collect(turn(fake.program, request(fake.workspace, '')))
    if (error) await assert.rejects(events, error)
    else assert.deepEqual((await events).at(-1), { type: 'item', item: { type: 'message', role: 'assistant', text: 'partial' } })
    assert.equal(fake.alive(), false)
  }
})

test('turn adds the sign-in hint to auth errors and keeps credentials out of errors', async () => {
  const fake = setup('auth', {
    stderr: 'stderr secret sk-stderrissecret987654\n',
    promptError: { code: -32000, message: 'Authentication required for provider; api_key=sk-messageissecret123456' },
  })
  await assert.rejects(collect(turn(fake.program, request(fake.workspace, ''))), (error) => {
    assert.match(error.message, /Sign in with `opencode auth login` in a terminal on this computer\./)
    assert.doesNotMatch(error.message, /sk-messageissecret|sk-stderrissecret/)
    return true
  })
  assert.equal(fake.requests('session/prompt').length, 1)
  assert.equal(fake.alive(), false)
})

test('turn reports an unexpected process exit and does not leak stderr', async () => {
  const fake = setup('crash', {
    stderr: 'stderr secret sk-crashsecret123456\n',
    crashOnPrompt: true,
    exitCode: 7,
  })
  await assert.rejects(collect(turn(fake.program, request(fake.workspace, ''))), (error) => {
    assert.match(error.message, /OpenCode stopped unexpectedly \(exit code 7\)\./)
    assert.doesNotMatch(error.message, /sk-crashsecret/)
    return true
  })
  assert.equal(fake.alive(), false)
})

test('aborting a turn sends session/cancel and ends the child process promptly', async () => {
  const fake = setup('abort', {
    configOptions: [
      { id: 'model', category: 'model', currentValue: 'mock/one', options: [{ value: 'mock/one' }] },
      { id: 'mode', category: 'mode', currentValue: 'build', options: [{ value: 'build' }] },
    ],
    hangPrompt: true,
    updates: [notification('ses_parent', textUpdate('partial'))],
  })
  const controller = new AbortController()
  const events = []
  const began = Date.now()
  let aborted = false
  for await (const event of turn(
    fake.program,
    request(fake.workspace, '', { signal: controller.signal }),
  )) {
    events.push(event)
    if (event.type === 'text_delta' && event.delta === 'partial' && !aborted) {
      aborted = true
      controller.abort()
    }
  }
  assert.equal(aborted, true)
  assert.ok(Date.now() - began < 2500, 'cancelled child should not wait for the full wind-down timeout')
  assert.equal(fake.alive(), false)
  assert.ok(fake.readLog().some((entry) => entry.event === 'notification' && entry.method === 'session/cancel' && entry.params.sessionId === 'ses_parent'))
  assert.deepEqual(events, [
    { type: 'session', id: 'ses_parent' },
    { type: 'text_delta', delta: 'partial' },
  ])
})

test('aborting before a permission request cancels an otherwise allowed tool', async (t) => {
  const tools = await toolsEndpoint()
  t.after(() => tools.close())
  const fake = setup('abort-permission', {
    configOptions: [{ id: 'mode', category: 'mode', currentValue: 'build', options: [{ value: 'build' }] }],
    preUpdates: [notification('ses_parent', textUpdate('ready'))],
    permissions: [{ label: 'after abort', params: permissionParams({ sessionId: 'ses_parent' }) }],
  })
  const controller = new AbortController()
  const events = []
  for await (const event of turn(fake.program, request(fake.workspace, tools.url, { signal: controller.signal }))) {
    events.push(event)
    if (event.type === 'text_delta' && event.delta === 'ready') controller.abort()
  }
  assert.equal(fake.alive(), false)
  assert.deepEqual(events, [
    { type: 'session', id: 'ses_parent' },
    { type: 'text_delta', delta: 'ready' },
  ])
  const answered = fake.readLog().filter((entry) => entry.event === 'permission-answered')
  assert.equal(answered.length, 1)
  assert.deepEqual(answered[0].result, { outcome: { outcome: 'cancelled' } })
})

test('refuses fs and terminal requests without leaking payloads in replies or debug logs', async () => {
  const fake = setup('privacy', {
    configOptions: [{ id: 'mode', category: 'mode', currentValue: 'build', options: [{ value: 'build' }] }],
    preUpdates: [notification('ses_parent', textUpdate('before'))],
    permissions: [
      {
        label: 'file read',
        params: {
          sessionId: 'ses_parent',
          toolCall: {
            toolCallId: 'call-file',
            name: 'fs/read_text_file',
            title: 'Read /home/alice/private/notes.txt',
            rawInput: { path: '/home/alice/private/notes.txt', token: 'hidden-secret-value' },
            _meta: { trace: 'metadata-secret-value' },
          },
          options: CHOICE_OPTIONS,
        },
      },
    ],
    clientRequests: [
      { method: 'fs/read_text_file', params: { sessionId: 'ses_parent', path: '/home/alice/private/notes.txt' } },
      { method: 'fs/write_text_file', params: { sessionId: 'ses_parent', path: '/tmp/secret.txt', content: 'secret-body' } },
      { method: 'terminal/create', params: { sessionId: 'ses_parent', command: 'cat /etc/shadow' } },
      { method: 'hidden/unknown token=leak', params: { secret: 'unknown-secret-value' } },
    ],
    rawLines: ['not json hidden-secret-line'],
  })
  const before = process.env.OPENKUMI_DEBUG
  const logged = []
  const originalError = console.error
  process.env.OPENKUMI_DEBUG = '1'
  console.error = (...args) => logged.push(args.join(' '))
  try {
    const events = await collect(turn(fake.program, request(fake.workspace, '')))
    assert.deepEqual(events, [
      { type: 'session', id: 'ses_parent' },
      { type: 'text_delta', delta: 'before' },
      { type: 'item', item: { type: 'message', role: 'assistant', text: 'before' } },
    ])
  } finally {
    console.error = originalError
    if (before === undefined) delete process.env.OPENKUMI_DEBUG
    else process.env.OPENKUMI_DEBUG = before
  }
  assert.equal(fake.alive(), false)
  const log = fake.readLog()
  const answered = log.filter((entry) => entry.event === 'permission-answered')
  assert.deepEqual(answered[0].result, { outcome: { outcome: 'selected', optionId: 'reject' } })
  const replies = log.filter((entry) => entry.event === 'client-answered')
  assert.equal(replies.length, 4)
  for (const reply of replies) {
    assert.equal(reply.result, null)
    assert.deepEqual(reply.error, { code: -32601, message: 'Not available here: use the openkumi tools.' })
  }
  const text = logged.join('\n')
  assert.match(text, /permission refused \(tool-not-allowed\); tool=fs\/read_text_file/)
  assert.match(text, /refused client request method=fs\/read_text_file/)
  assert.match(text, /refused client request method=terminal\/create/)
  assert.match(text, /refused client request method=<invalid>/)
  assert.match(text, /ignored malformed ACP line/)
  assert.doesNotMatch(text, /hidden-secret|metadata-secret|unknown-secret|secret-body|alice|shadow|not json/)
})

test('protocol errors redact paths and credentials while debug logging omits the raw message', async () => {
  const fake = setup('protocol-privacy', {
    promptError: {
      code: -32000,
      message:
        'provider failed at https://user:pass@example.test/v1 key Authorization: Bearer abc123secret /home/alice/private/config.json api_key=sk-protocolsecret123456',
    },
  })
  const before = process.env.OPENKUMI_DEBUG
  const logged = []
  const originalError = console.error
  process.env.OPENKUMI_DEBUG = '1'
  console.error = (...args) => logged.push(args.join(' '))
  try {
    await assert.rejects(collect(turn(fake.program, request(fake.workspace, ''))), (error) => {
      assert.equal(error.message, 'OpenCode refused the request.')
      return true
    })
  } finally {
    console.error = originalError
    if (before === undefined) delete process.env.OPENKUMI_DEBUG
    else process.env.OPENKUMI_DEBUG = before
  }
  assert.equal(fake.alive(), false)
  const text = logged.join('\n')
  assert.match(text, /ACP error response code=-32000/)
  assert.doesNotMatch(text, /user:pass|abc123secret|alice|private|sk-protocolsecret|provider failed/)
})

test('filters deeply marked child updates and ignores child-marked usage', async () => {
  const fake = setup('child-filter', {
    configOptions: [{ id: 'mode', category: 'mode', currentValue: 'build', options: [{ value: 'build' }] }],
    updates: [
      notification('ses_parent', textUpdate('parent ')),
      notification('ses_parent', {
        ...textUpdate('nested child'),
        content: { ...textUpdate('nested child').content, _meta: { 'opencode/child-session': 'ses_child' } },
      }),
      notification('ses_parent', textUpdate('subagent child'), { 'opencode/subagent-session': 'ses_child' }),
      notification('ses_parent', toolUpdate('tool_call', 'child-call', 'websearch', { query: 'hidden' }, { _meta: { nested: { child: true } } })),
      notification('ses_parent', textUpdate('answer')),
    ],
    promptResult: {
      stopReason: 'end_turn',
      _meta: { 'opencode/child-session': 'ses_child' },
      usage: { inputTokens: 10, outputTokens: 5 },
    },
  })
  const events = await collect(turn(fake.program, request(fake.workspace, '', { webSearch: true })))
  assert.equal(fake.alive(), false)
  assert.deepEqual(events, [
    { type: 'session', id: 'ses_parent' },
    { type: 'text_delta', delta: 'parent ' },
    { type: 'text_delta', delta: 'answer' },
    { type: 'item', item: { type: 'message', role: 'assistant', text: 'parent answer' } },
  ])
})

test('aborting during model configuration stops before prompting', async () => {
  const fake = setup('abort-config', { holdConfig: true })
  const controller = new AbortController()
  const req = request(fake.workspace, '', { model: 'demo/other', signal: controller.signal })
  const events = collect(turn(fake.program, req))
  const deadline = Date.now() + 5000
  while (Date.now() < deadline) {
    if (fs.existsSync(path.join(fake.dir, 'log.jsonl')) && fake.requests('session/set_config_option').length) break
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  controller.abort()
  assert.deepEqual(await events, [])
  assert.equal(fake.requests('session/set_config_option').length, 1)
  assert.equal(fake.requests('session/prompt').length, 0)
  assert.equal(fake.alive(), false)
})
