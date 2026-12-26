#!/usr/bin/env node
// The provider strips test variables. Configurable tests copy this executable
// next to a private fake-opencode.json; other tests use the defaults directly.
import fs from 'node:fs'
import readline from 'node:readline'

const file = new URL('./fake-opencode.json', import.meta.url)
const config = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
function log(event, data = {}) {
  if (config.log) fs.appendFileSync(config.log, JSON.stringify({ event, pid: process.pid, ...data }) + '\n')
}

const args = process.argv.slice(2)
const cwd = process.cwd()
const models = ['demo/sample', 'demo/other']
const scenario = config.acp ?? {}
if (args[0] === '--standalone') {
  const { HOME, XDG_CONFIG_HOME, XDG_STATE_HOME, XDG_CACHE_HOME, OPENCODE_CONFIG_PROJECT_DISABLE: PROJECT_DISABLE,
    OPENCODE_DISABLE_AUTOUPDATE: AUTOUPDATE, OPENCODE_CONFIG_CONTENT: CONFIG_CONTENT } = process.env
  log('cli', { args, cwd, env: { HOME, XDG_CONFIG_HOME, XDG_STATE_HOME, XDG_CACHE_HOME, PROJECT_DISABLE, AUTOUPDATE, CONFIG_CONTENT } })
  if (args[1] === '--version') {
    // Let the test finish a second discovery before releasing this one.
    while (config.waitFor && !fs.existsSync(config.waitFor)) await new Promise((resolve) => setTimeout(resolve, 10))
    console.log(config.version ?? 'opencode v2.6.6')
  } else if (args[1] === 'auth') {
    if (config.authExit) process.exit(config.authExit)
    console.log(JSON.stringify(config.auth ?? [{ id: 'opencode', name: 'OpenCode', connections: [{ type: 'credential', id: 'cred_demo', method: 'oauth' }] }]))
  } else if (args[1] === 'debug' && args[2] === 'agents') {
    if (config.debugExit) process.exit(config.debugExit)
    const { permissions } = JSON.parse(fs.readFileSync(`${XDG_CONFIG_HOME}/opencode/opencode.json`, 'utf8'))
    const search = permissions.some(rule => rule.action === 'websearch')
    const build = { id: 'build', mode: 'primary', permissions: [...permissions, ...(config.extraRules ?? [])] }
    console.log(config.debugText ?? JSON.stringify((search && config.searchAgents) || config.agents || [build]))
  } else if (args[1] === 'models') {
    if (config.modelsExit) process.exit(config.modelsExit)
    console.log(config.models ?? models.join('\n'))
  } else process.exit(2)
} else if (args.includes('acp')) {
  log('started', { cwd })
  if (scenario.stderr) console.error(scenario.stderr)
  const input = readline.createInterface({ input: process.stdin })
  input.on('line', (line) => receive(JSON.parse(line)))
} else process.exit(2)

let sessionId = scenario.sessionId ?? (config.uniqueSessions ? `ses_fake_${process.pid}` : 'ses_fake')
let choices = scenario.configOptions ?? [
  { id: 'model', currentValue: models[0], options: models.map((value) => ({ value })) },
  { id: 'effort', currentValue: 'default', options: [{ value: 'high' }] },
  { id: 'mode', category: 'mode', currentValue: 'build', options: [{ value: 'build' }] },
]
let nextId = 0
let pendingPrompt
const waiting = new Map()
const send = (message) => console.log(JSON.stringify({ jsonrpc: '2.0', ...message }))
const update = (params) => send({ method: 'session/update', params })

async function prompt(id) {
  if (scenario.crashOnPrompt) process.exit(scenario.exitCode)
  for (const line of scenario.rawLines ?? []) console.log(line)
  for (const entry of scenario.preUpdates ?? []) update(entry)
  if (scenario.promptError) return send({ id, error: scenario.promptError })
  for (const request of [...(scenario.permissions ?? []), ...(scenario.clientRequests ?? [])]) {
    const method = request.method ?? 'session/request_permission'
    const requestId = `srv-${++nextId}`
    const answer = new Promise((resolve) => waiting.set(requestId, resolve))
    send({ id: requestId, method, params: request.params })
    const { result = null, error } = await answer
    log(request.method ? 'client-answered' : 'permission-answered', { label: request.label, result, error })
  }
  for (const entry of scenario.updates ?? []) update(entry)
  if (scenario.reply !== null) update({ sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'pong' } } })
  if (scenario.hangPrompt) {
    pendingPrompt = id
    return
  }
  const usage = scenario.usage === null ? undefined : { inputTokens: 12, outputTokens: 1 }
  send({ id, result: scenario.promptResult ?? { stopReason: 'end_turn', usage } })
}

function receive(message) {
  const { id, method, params } = message
  if (!method) {
    waiting.get(id)(message)
    waiting.delete(id)
    return
  }
  log(id == null ? 'notification' : 'request', { method, params })
  const respond = (result) => send({ id, result })
  switch (method) {
    case 'initialize':
      return respond(scenario.initializeResult ?? {
        protocolVersion: 1,
        agentCapabilities: { loadSession: true, mcpCapabilities: { http: true }, sessionCapabilities: { resume: {} } },
      })
    case 'session/new':
      if (scenario.newError) return send({ id, error: scenario.newError })
      if (config.conversationsOnly && !params.mcpServers.length) return send({ id, error: { code: -32603 } })
      return respond({ sessionId, configOptions: choices })
    case 'session/resume':
      if (scenario.missingSession) return send({ id, error: { code: -32602, message: `Invalid params: session not found: ${params.sessionId}`, data: { sessionId: params.sessionId } } })
      sessionId = params.sessionId
      return respond({ configOptions: choices })
    case 'session/set_config_option':
      if (scenario.holdConfig) return
      if (params.configId === 'model' && scenario.modelConfigOptions) choices = scenario.modelConfigOptions
      if (params.configId === 'mode' && !scenario.ignoreMode) choices = choices.map(c => c.id === 'mode' ? { ...c, currentValue: params.value } : c)
      return respond({ configOptions: choices })
    case 'session/prompt':
      return prompt(id)
    case 'session/cancel':
      if (pendingPrompt != null) send({ id: pendingPrompt, result: { stopReason: 'cancelled' } })
      return
    default:
      throw new Error(`Unexpected method: ${method}`)
  }
}
