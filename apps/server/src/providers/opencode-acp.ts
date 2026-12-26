import { spawn, type ChildProcess } from 'node:child_process'
import readline from 'node:readline'
import { base64 } from '../attachments.ts'
import { VERSION } from '../config.ts'
import { settings } from '../settings.ts'
import { end, launcher } from './cli.ts'
import { prepare } from './opencode-env.ts'
import { SessionLost, type ModelEvent, type TurnRequest } from './types.ts'

/** The one server whose tools OpenKumi lends the turn. */
const SERVER = 'openkumi'
/** The login command a signed-out OpenCode needs, shown without any credential material. */
const SIGN_IN = 'Sign in with `opencode auth login` in a terminal on this computer.'
/** How long a cancelled OpenCode turn is given to answer before its process is ended. */
const WIND_DOWN = 3000
/** How long OpenCode is given to exit after its input is closed. */
const EXIT_WAIT = 2000
/** How long a killed process is given to exit before it is killed outright. */
const KILL_WAIT = 500

/**
 * What OpenCode says one of a session's settings can be. The values may be flat or grouped.
 */
interface Choice {
  id?: string
  category?: string
  currentValue?: string
  options?: ({ value?: string; options?: { value?: string }[] })[]
}

const valuesOf = (choice: Choice): string[] =>
  Array.isArray(choice.options)
    ? choice.options.flatMap((entry) =>
        entry && typeof entry === 'object'
          ? Array.isArray(entry.options)
            ? entry.options.map((o) => o?.value).filter((v): v is string => typeof v === 'string')
            : typeof entry.value === 'string'
              ? [entry.value]
              : []
          : [],
      )
    : []

const findChoice = (choices: Choice[], id: string, category: string) =>
  choices.find((c) => c.id === id) ?? choices.find((c) => c.category === category)

const choicesFrom = (result: unknown, fallback: Choice[]): Choice[] => {
  if (Array.isArray(result)) return result as Choice[]
  if (result && typeof result === 'object' && Array.isArray((result as { configOptions?: unknown }).configOptions)) {
    return (result as { configOptions: Choice[] }).configOptions
  }
  return fallback
}

const tokens = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0

/** Debug logging describes failures without tool input, metadata, paths or provider messages. */
const debugOn = () => Boolean(process.env.OPENKUMI_DEBUG || settings().debugEngines)
function debug(message: string) {
  if (debugOn()) console.error(`[opencode-acp] ${message}`)
}

/** Keeps a protocol/tool identifier safe for a diagnostic line. */
function safeName(value: unknown): string {
  return typeof value === 'string' && /^(?:fs\/(?:read|write)_text_file|terminal\/create|websearch|shell|bash|task|-?\d{1,8})$/.test(value) ? value : '<invalid>'
}

function providerMessage(text: string): string {
  // Drop the rest at the first sign of a credential, header dump or stack trace.
  return text.slice(0, 1024).replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .split(/https?:\/\/\S+@|\b(?:bearer|basic|authorization|cookie|headers?|stack)\b|\bsk-|\bat (?:\S+ \(|file:|\/)|[{}]/i, 1)[0]
    .split(/\b[\w-]*(?:api[_ -]?key|token|password|secret)\s*[:=]|\b(?:x-[\w-]+|[\w-]+-[\w-]+):|\b[\w-]+:\s*\S{16}/i, 1)[0]
    .trim().slice(0, 500)
}

function rpcError(error: unknown, method: string): Error {
  const { message, data, code } = (error ?? {}) as { message?: unknown; data?: { errorName?: unknown; status?: unknown }; code?: unknown }
  const text = typeof message === 'string' ? message : ''
  const name = typeof data?.errorName === 'string' ? data.errorName : ''
  const status = typeof data?.status === 'number' ? data.status : code
  const quota = name === 'provider.free-limit' || status === 429
  const auth = status === 401 || status === 403
  if (quota || auth || /^provider\.[\w-]+$/.test(name)) {
    // OpenCode wraps what the model provider said: "Internal error: Free usage limit reached. …".
    const detail = providerMessage(text).replace(/^internal error:\s*/i, '')
    const hint = quota ? 'Check your usage limit, switch models or try again later.'
      : auth ? `Check your provider access. ${SIGN_IN}` : 'OpenCode provider failed.'
    return new Error(detail && !/^internal error\.?$/i.test(detail) ? `${detail} ${hint}` : hint)
  }
  // Signed out of every provider since it was last checked: OpenKumi leaves OpenCode's free models off, so none is left.
  if (name === 'CatalogNotReady' || /no models are available/i.test(text)) return new Error(`OpenCode has no models to run on. ${SIGN_IN}`)
  if (/auth(?:entication)? required|not authenticated|not signed in|unauthori[sz]ed|\b401\b/i.test(text)) {
    return new Error(`OpenCode requires authentication. ${SIGN_IN}`)
  }
  // OpenCode refuses a session it no longer has ("Invalid params: session not found: ses_…"), one made in
  // another folder ("… does not belong to cwd: …") and an id it cannot read, all as invalid params.
  if (method === 'session/resume' && code === -32602) return new SessionLost('OpenCode could not find this conversation.')
  if (/rate limit|quota|\b429\b/i.test(text)) return new Error('The OpenCode provider reached its usage limit.')
  return new Error('OpenCode refused the request.')
}

/** Walk the parsed JSON iteratively so deeply nested child markers cannot escape filtering. */
function childMarked(payload: unknown): boolean {
  const pending = [{ value: payload, metadata: false }]
  while (pending.length) {
    const { value, metadata } = pending.pop()!
    if (!value || typeof value !== 'object') continue
    for (const [key, entry] of Object.entries(value)) {
      if (metadata && /child|subagent/i.test(key)) return true
      if (entry && typeof entry === 'object') pending.push({ value: entry, metadata: metadata || key === '_meta' })
    }
  }
  return false
}

interface PermissionOption {
  optionId: string
  kind: string
}

const OPTION_KINDS = new Set(['allow_once', 'allow_always', 'reject_once', 'reject_always'])

/** Parses options strictly so a malformed or duplicate entry can never make a grant ambiguous. */
function permissionOptions(raw: unknown): PermissionOption[] | null {
  if (!Array.isArray(raw)) return null
  const seen = new Set<string>()
  const options: PermissionOption[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null
    const { optionId, kind } = entry as Record<string, unknown>
    if (typeof optionId !== 'string' || !optionId || typeof kind !== 'string' || !OPTION_KINDS.has(kind)) return null
    if (seen.has(optionId)) return null
    seen.add(optionId)
    options.push({ optionId, kind })
  }
  return options
}

export interface PermissionRequest {
  sessionId?: unknown
  toolCall?: { name?: unknown; title?: unknown; _meta?: unknown } | null
  options?: unknown
  _meta?: unknown
}

export interface PermissionDecision {
  outcome: { outcome: 'selected'; optionId: string } | { outcome: 'cancelled' }
}

/**
 * The only approval OpenCode is ever given: one run of a tool the turn's own endpoint lists, in
 * the current parent session, or its web search when that bot may search. Everything else is
 * rejected (or cancelled when no refusal option was offered), including child sessions and any
 * request whose answer would persist beyond this turn.
 */
export function decidePermission(
  request: PermissionRequest | null | undefined,
  parentSession: string,
  allowedTools: ReadonlySet<string>,
  webSearch: boolean,
  aborted: boolean | AbortSignal = false,
): PermissionDecision {
  const tool = request?.toolCall
  const name = typeof tool?.name === 'string' ? tool.name : ''
  const stopped = typeof aborted === 'boolean' ? aborted : !!aborted?.aborted
  const refuse = (reason: string, options: PermissionOption[] | null): PermissionDecision => {
    debug(`permission refused (${reason}); tool=${safeName(name)}`)
    if (!options) return { outcome: { outcome: 'cancelled' } }
    const rejectOnce = options.filter((entry) => entry.kind === 'reject_once')
    // OpenCode maps optionId `once`/`always` back to a grant, whatever kind the request claimed.
    const safeReject = rejectOnce.filter((entry) => entry.optionId !== 'once' && entry.optionId !== 'always')
    const rejected = safeReject.find((entry) => entry.optionId === 'reject') ?? (safeReject.length === 1 ? safeReject[0] : undefined)
    return rejected
      ? { outcome: { outcome: 'selected', optionId: rejected.optionId } }
      : { outcome: { outcome: 'cancelled' } }
  }
  if (stopped) {
    debug(`permission refused (aborted); tool=${safeName(name)}`)
    return { outcome: { outcome: 'cancelled' } }
  }

  const options = permissionOptions(request?.options)
  if (!options) return refuse('malformed-options', null)
  const parent = typeof parentSession === 'string' && !!parentSession && request?.sessionId === parentSession
  const child = childMarked(request)
  const toolAllowed =
    name === 'websearch' ? webSearch : name.startsWith(`${SERVER}_`) && name.length > SERVER.length + 1 && allowedTools.has(name)
  const allowOnce = options.filter((entry) => entry.kind === 'allow_once')
  const once = allowOnce.length === 1 && allowOnce[0].optionId === 'once' ? allowOnce[0].optionId : undefined
  if (!parent) return refuse('session-mismatch', options)
  if (child) return refuse('child-session', options)
  if (!name) return refuse('missing-tool', options)
  if (!toolAllowed) return refuse('tool-not-allowed', options)
  if (!once) return refuse('one-time-option-unavailable', options)
  debug(`permission allowed (one-time); tool=${name === 'websearch' ? name : 'openkumi'}`)
  return { outcome: { outcome: 'selected', optionId: once } }
}

/** Reads the names of the tools the turn's OpenKumi endpoint currently offers. */
async function allowedTools(toolsUrl: string, signal: AbortSignal): Promise<Set<string>> {
  const allowed = new Set<string>()
  if (!toolsUrl) return allowed
  const timeout = AbortSignal.timeout(10_000)
  const response = await fetch(toolsUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    signal: AbortSignal.any([signal, timeout]),
  })
  if (!response.ok) throw new Error(`OpenKumi tools are unavailable (HTTP ${response.status}).`)
  const text = await response.text()
  let payload: any
  try {
    payload = JSON.parse(text)
  } catch {
    const data = text
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter(Boolean)
      .join('\n')
    try {
      payload = data ? JSON.parse(data) : undefined
    } catch {
      payload = undefined
    }
  }
  if (!payload || typeof payload !== 'object') throw new Error('OpenKumi tools returned an unreadable list.')
  if (payload.error) throw new Error('OpenKumi tools refused the list request.')
  const tools = Array.isArray(payload.result?.tools) ? payload.result.tools : Array.isArray(payload.tools) ? payload.tools : null
  if (!tools) throw new Error('OpenKumi tools returned an unreadable list.')
  for (const tool of tools) {
    const raw = tool && typeof tool === 'object' && typeof tool.name === 'string' ? tool.name : ''
    if (!raw) continue
    const name = raw.startsWith(`${SERVER}_`) ? raw : `${SERVER}_${raw}`
    if (name.length > SERVER.length + 1) allowed.add(name)
  }
  return allowed
}

function promptBlocks(req: TurnRequest): Record<string, unknown>[] {
  const blocks: Record<string, unknown>[] = []
  blocks.push({ type: 'text', text: req.input })
  for (const file of req.files) {
    if (file.type.startsWith('image/')) {
      blocks.push({ type: 'image', data: base64(file), mimeType: file.type })
    }
  }
  return blocks
}

function searchQuery(update: any): string {
  const input = update?.rawInput
  if (input && typeof input === 'object' && typeof input.query === 'string') return input.query
  if (typeof input === 'string') {
    try {
      const parsed = JSON.parse(input)
      if (parsed && typeof parsed.query === 'string') return parsed.query
    } catch {
      // Not JSON: the title below is the best remaining description.
    }
    if (input.trim()) return input
  }
  return typeof update?.title === 'string' ? update.title : ''
}

/**
 * One turn through OpenCode's Agent Client Protocol server, started plain as
 * `opencode acp` in the bot's private directory and ended with the turn.
 */
export async function* turn(program: string, req: TurnRequest, sessionCwd?: string): AsyncGenerator<ModelEvent> {
  if (!program) throw new Error('OpenCode is not installed on this computer.')
  if (req.signal.aborted) return

  let allowed: Set<string>
  try {
    allowed = await allowedTools(req.toolsUrl, req.signal)
  } catch (error) {
    if (req.signal.aborted) return
    throw error
  }

  const prepared = await prepare(req)
  try {
    yield* runPrepared(program, req, allowed, prepared, sessionCwd ?? prepared.cwd)
  } finally {
    prepared.cleanup()
  }
}

async function* runPrepared(program: string, req: TurnRequest, allowed: Set<string>, { cwd, env }: Awaited<ReturnType<typeof prepare>>, sessionCwd: string): AsyncGenerator<ModelEvent> {
  if (req.signal.aborted) return

  const argv = [...launcher(program), 'acp']
  const child: ChildProcess = spawn(argv[0], argv.slice(1), {
    cwd,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    detached: process.platform !== 'win32',
  })
  // stderr may carry paths or values from a provider; it is drained, never reported.
  child.stderr?.resume()

  let started = false
  let exited = false
  let ended = false
  let streamEnded = false
  let unexpectedStop = false
  let inputEnded = false
  let stopping = false
  let session = ''
  let selectedModel = ''
  let prompting = false
  let finished = false
  let hardStopped = false
  let failure: Error | undefined
  let winding: NodeJS.Timeout | undefined
  let killTimer: NodeJS.Timeout | undefined
  let exitTimer: NodeJS.Timeout | undefined
  const asked = new Map<number, { method: string; resolve: (value: any) => void; reject: (error: Error) => void }>()
  const queue: ModelEvent[] = []
  let nextId = 0
  let text = ''
  let thought = ''
  const calls = new Map<string, string>()
  const searches = new Set<string>()
  let anonymousSearch = false

  const push = (event: ModelEvent) => queue.push(event)

  const write = (message: Record<string, unknown>): boolean => {
    if (inputEnded || !child.stdin || child.stdin.destroyed || child.stdin.writableEnded) return false
    try {
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n')
      return true
    } catch {
      return false
    }
  }
  child.stdin?.on('error', () => {
    // A closed pipe is reported by the process ending; it must not escape as an uncaught error.
  })

  const ask = (method: string, params: Record<string, unknown>) =>
    new Promise<any>((resolve, reject) => {
      const id = ++nextId
      asked.set(id, { method, resolve, reject })
      if (!write({ id, method, params })) {
        asked.delete(id)
        reject(new Error('OpenCode is not running.'))
      }
    })

  const endInput = () => {
    if (inputEnded) return
    inputEnded = true
    try {
      child.stdin?.end()
    } catch {
      // The process is already gone.
    }
  }

  const killGroup = (signal: NodeJS.Signals) => {
    if (process.platform === 'win32') {
      if (!exited) end(child)
      return
    }
    if (!child.pid) return
    try {
      process.kill(-child.pid, signal)
      return
    } catch {
      // The group may not exist; try the process itself.
    }
    if (exited) return
    try {
      child.kill(signal)
    } catch {
      // Already gone.
    }
  }

  const waitExit = (ms: number): Promise<boolean> => {
    if (exited) return Promise.resolve(true)
    return new Promise((resolve) => {
      const onExit = () => {
        clearTimeout(timer)
        resolve(true)
      }
      const timer = setTimeout(() => {
        child.off('exit', onExit)
        resolve(false)
      }, ms)
      child.once('exit', onExit)
    })
  }

  const hardStop = () => {
    hardStopped = true
    endInput()
    killGroup('SIGTERM')
    if (!killTimer) {
      killTimer = setTimeout(() => {
        killGroup('SIGKILL')
      }, KILL_WAIT)
      killTimer.unref?.()
    }
  }

  const beginGracefulExit = () => {
    endInput()
    if (exitTimer) return
    exitTimer = setTimeout(() => {
      hardStop()
    }, EXIT_WAIT)
    exitTimer.unref?.()
  }

  const stop = () => {
    if (stopping) return
    stopping = true
    const active = Boolean(session && prompting && !finished)
    if (active) write({ method: 'session/cancel', params: { sessionId: session } })
    winding = setTimeout(() => {
      hardStop()
    }, active ? WIND_DOWN : 0)
    winding.unref?.()
  }

  const spawned = new Promise<void>((resolve, reject) => {
    child.once('spawn', () => {
      started = true
      resolve()
    })
    child.on('error', (error: NodeJS.ErrnoException) => {
      if (!started) {
        started = true
        ended = true
        reject(new Error(error.code === 'ENOENT' ? 'OpenCode is not installed on this computer.' : 'OpenCode could not be started.'))
        return
      }
      if (!req.signal.aborted) {
        failure ??= new Error('OpenCode stopped unexpectedly.')
        hardStop()
      }
    })
  })

  child.once('exit', () => {
    exited = true
    ended = true
  })

  req.signal.addEventListener('abort', stop, { once: true })
  if (req.signal.aborted) stop()

  /** Turns what OpenCode wrote before a boundary into the item events OpenKumi keeps. */
  const flush = () => {
    if (thought.trim()) {
      push({ type: 'item', item: { type: 'reasoning', summary: thought.trim() } })
    }
    if (text.trim()) {
      push({ type: 'item', item: { type: 'message', role: 'assistant', text } })
    }
    thought = ''
    text = ''
  }

  const emitSearch = (update: any, callId: string) => {
    if (!req.webSearch) return
    if (callId) {
      if (searches.has(callId)) return
      searches.add(callId)
    } else {
      if (anonymousSearch) return
      anonymousSearch = true
    }
    push({ type: 'item', item: { type: 'web_search_call', action: { query: searchQuery(update) } } })
  }

  let accepted = false
  const accept = () => {
    if (accepted) return
    accepted = true
    push({ type: 'session', id: session })
  }

  const handleUpdate = (params: any) => {
    if (!prompting || finished || req.signal.aborted) return
    if (!params || typeof params !== 'object') return
    if (!session || params.sessionId !== session) return
    if (childMarked(params)) return
    const update = params.update
    if (!update || typeof update !== 'object') return
    const kind = update.sessionUpdate

    if (kind === 'agent_message_chunk') {
      const said = update.content?.type === 'text' && typeof update.content.text === 'string' ? update.content.text : ''
      if (!said) return
      accept()
      text += said
      push({ type: 'text_delta', delta: said })
      return
    }
    if (kind === 'agent_thought_chunk') {
      const said = update.content?.type === 'text' && typeof update.content.text === 'string' ? update.content.text : ''
      if (!said) return
      accept()
      thought += said
      push({ type: 'reasoning_delta', delta: said })
      return
    }
    if (kind !== 'tool_call' && kind !== 'tool_call_update') return
    accept()

    flush()
    const callId =
      typeof update.toolCallId === 'string'
        ? update.toolCallId
        : typeof update.toolCallID === 'string'
          ? update.toolCallID
          : ''
    const name =
      typeof update.name === 'string'
        ? update.name
        : callId
          ? (calls.get(callId) ?? '')
          : ''
    if (callId && name) calls.set(callId, name)
    if (name === 'websearch') emitSearch(update, callId)
  }

  const handleMessage = (message: any) => {
    if (!message || typeof message !== 'object') return
    const { id, method, params, result, error } = message
    if (typeof method === 'string' && id !== undefined && id !== null) {
      if (method === 'session/request_permission') {
        const decision = decidePermission(params, session, allowed, req.webSearch, req.signal)
        write({ id, result: decision })
      } else {
        debug(`refused client request method=${safeName(method)}`)
        write({ id, error: { code: -32601, message: 'Not available here: use the openkumi tools.' } })
      }
      return
    }
    if (typeof method === 'string') {
      if (method === 'session/update') handleUpdate(params)
      return
    }
    if (id === undefined || id === null) return
    const waiting = asked.get(id)
    if (!waiting) return
    asked.delete(id)
    if (error) {
      const code = error && typeof error === 'object' && typeof error.code === 'number' ? error.code : 'unknown'
      debug(`ACP error response code=${safeName(String(code))}`)
      waiting.reject(rpcError(error, waiting.method))
    } else waiting.resolve(result)
  }

  const openingTimeout = setTimeout(() => {
    failure ??= new Error('OpenCode timed out opening the conversation.')
    hardStop()
  }, 60_000)
  const run = (async () => {
    await spawned
    if (req.signal.aborted) return
    const hello = await ask('initialize', {
      protocolVersion: 1,
      clientCapabilities: {
        fs: { readTextFile: false, writeTextFile: false },
        terminal: false,
      },
      clientInfo: { name: 'openkumi', title: 'OpenKumi', version: VERSION },
    })
    if (!hello || typeof hello !== 'object') throw new Error('OpenCode did not answer initialization.')
    if (hello.protocolVersion !== 1) {
      throw new Error(`OpenCode speaks ACP version ${String(hello.protocolVersion)}; this needs version 1. Update OpenCode and try again.`)
    }
    const caps = hello.agentCapabilities
    if (req.files.some(file => file.type.startsWith('image/')) && !caps?.promptCapabilities?.image) {
      throw new Error('This OpenCode session does not support pictures.')
    }
    if (!caps?.loadSession || !caps?.sessionCapabilities?.resume) {
      throw new Error('This version of OpenCode cannot resume conversations. Update OpenCode and try again.')
    }
    if (!caps?.mcpCapabilities?.http) {
      throw new Error('This version of OpenCode cannot use OpenKumi tools over HTTP MCP. Update OpenCode and try again.')
    }
    if (req.signal.aborted) return

    const mcpServers = req.toolsUrl ? [{ type: 'http', name: SERVER, url: req.toolsUrl, headers: [] }] : []
    const opening = req.session
      ? ask('session/resume', { sessionId: req.session, cwd: sessionCwd, mcpServers })
      : ask('session/new', { cwd: sessionCwd, mcpServers })
    const opened = await opening
    session = req.session ?? (typeof opened?.sessionId === 'string' ? opened.sessionId : '')
    if (!session) throw new Error('OpenCode did not return a session id.')
    let configs: Choice[] = Array.isArray(opened?.configOptions) ? opened.configOptions : []
    if (req.signal.aborted) return

    const setChoice = async (choice: Choice, value: string) => {
      if (!choice.id) throw new Error('OpenCode offered a setting without an id.')
      const updated = await ask('session/set_config_option', { sessionId: session, configId: choice.id, value })
      configs = choicesFrom(updated, configs)
    }

    const modelChoice = findChoice(configs, 'model', 'model')
    selectedModel = typeof modelChoice?.currentValue === 'string' ? modelChoice.currentValue : ''
    if (req.model && req.model !== 'default') {
      if (!modelChoice || !valuesOf(modelChoice).includes(req.model)) {
        throw new Error(`The model "${req.model}" is not offered by OpenCode.`)
      }
      if (modelChoice.currentValue !== req.model) {
        await setChoice(modelChoice, req.model)
        selectedModel = req.model
      }
    }
    if (req.signal.aborted) return

    const effortChoice = findChoice(configs, 'effort', 'thought_level')
    if (req.effort && effortChoice && valuesOf(effortChoice).includes(req.effort)) {
      if (effortChoice.currentValue !== req.effort) await setChoice(effortChoice, req.effort)
    }
    if (req.signal.aborted) return

    const modeChoice = findChoice(configs, 'mode', 'mode')
    if (modeChoice && modeChoice.currentValue !== 'build' && valuesOf(modeChoice).includes('build')) {
      await setChoice(modeChoice, 'build')
    }
    const modes = configs.filter(choice => choice.id === 'mode' || choice.category === 'mode')
    if (modes.length !== 1 || modes[0].currentValue !== 'build') {
      throw new Error('OpenCode did not confirm the verified build mode. Update OpenCode and try again.')
    }
    if (req.signal.aborted) return

    clearTimeout(openingTimeout)
    prompting = true
    const result = await ask('session/prompt', { sessionId: session, prompt: promptBlocks(req) })
    finished = true
    const stopReason = typeof result?.stopReason === 'string' ? result.stopReason : 'unknown'
    if (req.signal.aborted) {
      beginGracefulExit()
      return
    }
    if (stopReason === 'cancelled') {
      flush()
      beginGracefulExit()
      return
    }
    if (stopReason === 'refusal') {
      throw new Error('The model refused to answer.')
    }
    if (stopReason !== 'end_turn') {
      throw new Error(`OpenCode ended the turn with: ${stopReason}.`)
    }
    const childResult = childMarked(result)
    if (!childResult) accept()
    flush()
    const usage = result?.usage
    if (usage && typeof usage === 'object' && !childResult) {
      const cached = tokens(usage.cachedReadTokens)
      const input = tokens(usage.inputTokens) + cached + tokens(usage.cachedWriteTokens)
      const output = tokens(usage.outputTokens) + tokens(usage.thoughtTokens)
      if (input || output) {
        const model = selectedModel && selectedModel !== req.model ? selectedModel : ''
        push({ type: 'usage', model, input, cached, output })
      }
    }
    beginGracefulExit()
  })().catch((error: Error) => {
    if (req.signal.aborted) return
    const endedEarly = exited || ended || streamEnded
    const stopped = error.message === 'OpenCode stopped.' || error.message === 'OpenCode is not running.'
    if (endedEarly && stopped) {
      unexpectedStop = true
      failure ??= new Error('OpenCode stopped unexpectedly.')
    } else {
      failure ??= error
    }
    hardStop()
  })

  try {
    if (!child.stdout) throw new Error('OpenCode did not provide an output stream.')
    for await (const line of readline.createInterface({ input: child.stdout })) {
      let message: any
      try {
        message = JSON.parse(line)
      } catch {
        debug('ignored malformed ACP line')
        continue
      }
      handleMessage(message)
      while (queue.length) yield queue.shift()!
    }
    streamEnded = true
  } finally {
    req.signal.removeEventListener('abort', stop)
    clearTimeout(openingTimeout)
    clearTimeout(winding)
    clearTimeout(exitTimer)
    clearTimeout(killTimer)
    const unanswered = [...asked.values()]
    asked.clear()
    for (const waiting of unanswered) waiting.reject(new Error('OpenCode stopped.'))
    if (!ended && !exited) {
      endInput()
      if (hardStopped || !(await waitExit(EXIT_WAIT))) {
        if (!hardStopped) killGroup('SIGTERM')
        if (!(await waitExit(KILL_WAIT))) {
          killGroup('SIGKILL')
          await waitExit(KILL_WAIT)
        }
      }
    }
    // Descendants can outlive the ACP leader in its POSIX process group.
    if (process.platform !== 'win32') killGroup('SIGKILL')
    await run
  }

  while (queue.length) yield queue.shift()!
  if (req.signal.aborted) return
  if (failure) {
    if (unexpectedStop && child.exitCode !== null) {
      throw new Error(`OpenCode stopped unexpectedly (exit code ${child.exitCode}).`)
    }
    throw failure
  }
  if (!finished) throw new Error('OpenCode stopped before the turn finished.')
}
