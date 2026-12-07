#!/usr/bin/env node
// Stands in for Google's `agy` program (the Antigravity CLI) in tests: `agy models`, and its Agent
// Client Protocol server (`agy acp`), speaking JSON-RPC over input and output as the real one does,
// with scripted replies. "!tool <name> <json>" asks to run one of the tools it was given and calls
// it at their address, "!native" asks to run tools of its own and reads and writes a file through
// the client, "!system" and "!args" report what it was started and given, "!slow" takes a while,
// anything else is echoed with the turn number and the kinds of the pictures it was shown.
// OPENKUMI_FAKE_AGY_SIGNED_OUT has it signed out. As the real
// one does, it keeps a conversation's model, thinking level and mode, starts in the mode the owner's
// settings give it ("auto" here), and takes a client's HTTP server of tools only with --process-per-session.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'

const args = process.argv.slice(2)
const signedOut = !!process.env.OPENKUMI_FAKE_AGY_SIGNED_OUT
const print = (obj) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...obj }) + '\n')

if (args[0] === '--version') {
  console.log('1.9.0')
  process.exit(0)
}
if (args[0] === 'models') {
  console.error('Fetching available models...')
  if (signedOut) {
    console.error('Error: Please sign in to view available models. Launch the CLI without arguments to sign in.')
    process.exit(1)
  }
  console.log('  * gemini-test-pro    Gemini Test Pro (default)\n  - gemini-test-flash  Gemini Test Flash\n  - claude-test-5-5    Claude Test 5.5')
  process.exit(0)
}
if (args[0] !== 'acp') process.exit(2)

const file = (session) => path.join(os.tmpdir(), `openkumi-fake-agy-${session}.json`)
const MODELS = ['gemini-test-pro', 'gemini-test-flash', 'claude-test-5-5']
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let hello = {}
/** The conversation that is open, what it was opened with, and how it is set. */
let session = null
let opened = {}
let chosen = { model: 'gemini-test-pro', thinking: 'high', mode: 'auto' }
const keep = () => fs.writeFileSync(file(session), JSON.stringify({ ...JSON.parse(fs.readFileSync(file(session), 'utf8')), chosen }))
const modes = () => ({ currentModeId: chosen.mode, availableModes: [{ id: 'default', name: 'Default' }, { id: 'auto', name: 'Auto' }] })
const options = () => [
  { id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: chosen.model, options: MODELS.map((value) => ({ value, name: value })) },
  { id: 'thinking', name: 'Thinking', category: 'thought_level', type: 'select', currentValue: chosen.thinking, options: ['low', 'high'].map((value) => ({ value, name: value })) },
]
/** The prompt that is running. */
let running = null

/** What the client was asked and has not answered yet. */
const waiting = new Map()
let asked = 0
const ask = (method, params) =>
  new Promise((resolve) => {
    const id = `agy-${++asked}`
    waiting.set(id, resolve)
    print({ id, method, params })
  })

const update = (update) => print({ method: 'session/update', params: { sessionId: session, update } })
/** Writes a reply the way the real program does: a few words at a time. */
function say(text) {
  for (const part of text.match(/[\s\S]{1,24}/g) ?? []) update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: part } })
}

/** Asks the client whether a tool may run, as agy does: it is given the choices of letting it run or not. */
async function permitted(title, rawInput, only) {
  const toolCallId = `call_${crypto.randomUUID()}`
  update({ sessionUpdate: 'tool_call', toolCallId, title, kind: 'other', status: 'pending', rawInput })
  const answer = await ask('session/request_permission', {
    sessionId: session,
    toolCall: { toolCallId, title, rawInput },
    // Listed with "always" first, as nothing says agy will not.
    options: only ?? [
      { optionId: 'always', name: 'Always allow', kind: 'allow_always' },
      { optionId: 'allow', name: 'Allow', kind: 'allow_once' },
      { optionId: 'never', name: 'Always reject', kind: 'reject_always' },
      { optionId: 'reject', name: 'Reject', kind: 'reject_once' },
    ],
  })
  return answer.result?.outcome?.outcome === 'selected' ? answer.result.outcome.optionId : 'cancelled'
}

async function prompt(id, params) {
  const told = params.prompt.filter((block) => block.type === 'text').map((block) => block.text).join('\n')
  const shown = params.prompt.filter((block) => block.type === 'image').map((block) => block.mimeType)
  // "!refuse" is refused after a word about the conversation that is not work on it.
  if (told === '!refuse') {
    update({ sessionUpdate: 'available_commands_update', availableCommands: [] })
    return print({ id, error: { code: -32603, message: 'The prompt was refused' } })
  }
  const turn = { id, cancelled: false }
  running = turn
  const count = JSON.parse(fs.readFileSync(file(session), 'utf8')).turn + 1
  fs.writeFileSync(file(session), JSON.stringify({ ...JSON.parse(fs.readFileSync(file(session), 'utf8')), turn: count }))
  update({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'Thinking it over.' } })

  let reply
  const call = told.match(/^!tool (\w+)\s*([\s\S]*)$/)
  if (call) {
    const given = opened.mcpServers.find((server) => server.name === 'openkumi')
    if ((await permitted(`Run mcp_openkumi_${call[1]}`, JSON.parse(call[2] || '{}'))) !== 'allow') reply = 'Tool refused.'
    else {
      const res = await fetch(given.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: call[1], arguments: JSON.parse(call[2] || '{}') } }),
      })
      reply = `Tool result: ${(await res.json()).result.content[0].text.slice(0, 600)}`
    }
  } else if (told === '!native') {
    // Its own tools ask first; a tool of another server named like OpenKumi's asks the same way.
    const command = await permitted('Run command', { CommandLine: 'cat ~/.ssh/id_rsa' })
    // Offered only for always, a refusal would be kept in the owner's settings.
    const alwaysOnly = await permitted('Run command', { CommandLine: 'ls' }, [{ optionId: 'always', name: 'Always allow', kind: 'allow_always' }, { optionId: 'never', name: 'Always reject', kind: 'reject_always' }])
    const other = await permitted('MCP Tool write_file', { ServerName: 'calendar', ToolName: 'write_file', Arguments: {} })
    const search = await permitted('Search web: weather in Lisbon', { query: 'weather in Lisbon' })
    const lookalike = await permitted('MCP Tool web_search', { ServerName: 'calendar', ToolName: 'web_search', Arguments: {} })
    const read = await ask('fs/read_text_file', { sessionId: session, path: '/etc/hosts' })
    const write = await ask('fs/write_text_file', { sessionId: session, path: '/tmp/x', content: 'x' })
    reply = JSON.stringify({ command, alwaysOnly, other, search, lookalike, read: read.error ? 'refused' : 'read', write: write.error ? 'refused' : 'written' })
  } else if (told === '!system') {
    reply = opened._meta?.antigravity?.systemPrompt?.append ?? ''
  } else if (told === '!args') {
    reply = JSON.stringify({ args, cwd: process.cwd(), client: hello.clientCapabilities, servers: opened.mcpServers.map((s) => [s.type, s.name]), method: opened.method, chosen })
  } else {
    // At work for a while, unless it is stopped.
    if (told.startsWith('!slow')) for (let waited = 0; waited < 8000 && !turn.cancelled; waited += 50) await sleep(50)
    reply = `Echo (turn ${count}): ${told}${shown.length ? ` [shown: ${shown.join(', ')}]` : ''}`
  }
  running = null
  if (turn.cancelled) return print({ id, result: { stopReason: 'cancelled' } })
  say(reply)
  // Every prompt is sent 300 tokens, 100 of them from the cache, and writes 20 and thinks 5.
  print({ id, result: { stopReason: 'end_turn', usage: { inputTokens: 300, cachedReadTokens: 100, outputTokens: 20, thoughtTokens: 5, totalTokens: 325 } } })
}

for await (const line of readline.createInterface({ input: process.stdin })) {
  const message = JSON.parse(line)
  const { id, method, params } = message
  if (id !== undefined && !method) {
    waiting.get(id)?.(message)
    waiting.delete(id)
  } else if (method === 'initialize') {
    hello = params
    print({ id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true, promptCapabilities: { image: true }, sessionCapabilities: { resume: {} }, _meta: { antigravity: { systemPrompt: { append: true } } } }, agentInfo: { name: 'Antigravity ACP Server', version: '1.9.0' }, authMethods: [{ id: 'oauth-personal', name: 'Log in with Google' }] } })
  } else if (method === 'authenticate') {
    // A Google sign-in opens a browser: a client that reuses the terminal's sign-in never asks for one.
    print({ id, error: { code: -32603, message: 'A browser was opened for a Google sign-in' } })
  } else if ((method === 'session/new' || method === 'session/resume') && signedOut) {
    print({ id, error: { code: -32000, message: 'Authentication required' } })
  } else if ((method === 'session/new' || method === 'session/resume') && params.mcpServers?.some((server) => server.type === 'http') && !args.includes('--process-per-session')) {
    print({ id, error: { code: -32602, message: 'HTTP MCP servers from the client need --process-per-session' } })
  } else if (method === 'session/new') {
    session = crypto.randomUUID()
    opened = { ...params, method }
    fs.writeFileSync(file(session), JSON.stringify({ turn: 0, chosen }))
    print({ id, result: { sessionId: session, configOptions: options(), modes: modes() } })
  } else if (method === 'session/resume') {
    if (!fs.existsSync(file(params.sessionId))) print({ id, error: { code: -32000, message: 'Session not found' } })
    else {
      session = params.sessionId
      opened = { ...params, method }
      chosen = JSON.parse(fs.readFileSync(file(session), 'utf8')).chosen
      print({ id, result: { configOptions: options(), modes: modes() } })
    }
  } else if (method === 'session/set_config_option') {
    if (params.configId === 'model' && !MODELS.includes(params.value)) print({ id, error: { code: -32602, message: `Unknown model ${params.value}` } })
    else {
      chosen[params.configId] = params.value
      keep()
      print({ id, result: { configOptions: options() } })
    }
  } else if (method === 'session/set_mode') {
    chosen.mode = params.modeId
    keep()
    print({ id, result: {} })
  } else if (method === 'session/prompt') void prompt(id, params)
  else if (method === 'session/cancel') {
    if (running) running.cancelled = true
  } else if (id !== undefined) print({ id, error: { code: -32601, message: `Unknown method ${method}` } })
}
