// Antigravity as an engine. Google's Antigravity CLI (`agy`) is what a Google account runs Gemini
// on (free, Google AI Pro or Ultra) since Gemini CLI stopped serving those plans. OpenKumi starts
// the user's own installed `agy` for each turn as its Agent Client Protocol server (`agy acp`), the
// way Google lets other apps wrap it; it is signed in with the user's own Google account, runs the
// model-and-tools loop itself, and reaches the bot's tools over MCP. Its own tools cannot be
// switched off from outside, so each of them is refused when it asks to run: only OpenKumi's tools
// (and its web search, when the bot has that) go ahead, and the files it would read or write
// through OpenKumi are refused too. What the owner's own Antigravity settings let run without
// asking is not stopped by this (docs: security/limits).
import fs from 'node:fs'
import path from 'node:path'
import type { ModelInfo, ProviderInfo } from '@openkumi/shared'
import { type Shown, base64 } from '../attachments.ts'
import { VERSION } from '../config.ts'
import { settings } from '../settings.ts'
import { type Exit, type Pipe, capture, cleanEnv, findBinary, lastError, lines, versionOf } from './cli.ts'
import type { ModelEvent, Provider, TurnRequest } from './types.ts'

const bin = () => findBinary('agy', 'OPENKUMI_AGY_BIN', settings().agyPath)
const base = { id: 'antigravity', name: 'Antigravity', kind: 'cli' as const }
let info: ProviderInfo = { ...base, connected: false, detail: 'Checking…' }
let models: ModelInfo[] = [{ id: 'default', name: 'Default' }]
/** The model it runs unless told otherwise, as `agy models` marks it: what a bot on "Default" is set back to. */
let usual = ''

const SIGN_IN = 'Run “agy” in a terminal on this computer and sign in with Google.'
/** The name OpenKumi's tools go by in a turn: agy calls one "mcp_openkumi_<tool>". */
const SERVER = 'openkumi'

async function refresh() {
  const program = bin()
  if (!program) {
    const missing = settings().agyPath
    info = missing
      ? { ...base, connected: false, detail: 'Not found', hint: `There is no program at ${missing}. Correct the path, or clear it to have Antigravity looked up.` }
      : { ...base, connected: false, detail: 'Not installed', hint: `Install the Antigravity CLI on this computer (antigravity.google/download). Then ${SIGN_IN[0].toLowerCase()}${SIGN_IN.slice(1)}` }
    return
  }
  const version = await versionOf(program)
  // "agy models" lists the models the account may use, and refuses when nobody is signed in.
  const { code, stdout, stderr } = await capture(program, ['models'])
  if (code !== 0) {
    info = /sign in/i.test(stderr)
      ? { ...base, connected: false, detail: 'Installed, not signed in', hint: SIGN_IN, path: program, version }
      : { ...base, connected: false, detail: 'Not answering', hint: lastError({ code, stderr }, `“agy models” stopped with exit code ${code}.`), path: program, version }
    return
  }
  ;({ models, usual } = listedModels(stdout))
  info = { ...base, connected: true, detail: 'Signed in with Google', path: program, version }
}

/**
 * The models "agy models" lists, one a line: the id it is chosen by first ("gemini-4-neon"), then
 * what it is called. The one it uses unless told otherwise, marked "(default)", "(current)" or with
 * a star, leads the list as the default; `usual` is its id.
 */
export function listedModels(text: string): { models: ModelInfo[]; usual: string } {
  const found: ModelInfo[] = []
  let usual: ModelInfo | undefined
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\x1b\[[0-9;]*m/g, '').trim()
    // An id has a dash or a dot in it ("gemini-4-neon", "claude-opus-5.5"); words of a heading have neither.
    const m = /^(?:[*•>-]\s+)?([a-z][a-z0-9]*(?:[-.][a-z0-9]+)+)(?=\s|$)(.*)$/i.exec(line)
    if (!m || found.some((model) => model.id === m[1])) continue
    const marked = /^\*|\((?:default|current)\)|\[(?:default|current)\]/i.test(line)
    const name = m[2].replace(/[([](?:default|current)[)\]]/gi, '').replace(/^[\s:|·–—-]+/, '').replace(/\s+[|·]\s+.*$/, '').trim()
    const model: ModelInfo = { id: m[1], name: name || m[1] }
    found.push(model)
    if (marked && !usual) usual = model
  }
  return { models: [usual ? { ...usual, id: 'default' } : { id: 'default', name: 'Default' }, ...found.filter((model) => model !== usual)], usual: usual?.id ?? '' }
}

/** One of OpenKumi's own tools, as agy asks whether it may run it. */
function ours(call: { title?: unknown; rawInput?: unknown }): boolean {
  const title = typeof call.title === 'string' ? call.title.trim() : ''
  const input = (call.rawInput && typeof call.rawInput === 'object' ? call.rawInput : {}) as Record<string, unknown>
  // A command line is never one of ours, whatever it is called.
  if (typeof input.CommandLine === 'string') return false
  if (new RegExp(`^Run mcp_${SERVER}_[A-Za-z0-9_]+\\??$`).test(title)) return true
  // A tool agy reaches through its tool for MCP servers is named, with its server, in what it is given.
  const proxied = /^MCP Tool ([A-Za-z0-9_]+)\??$/.exec(title)?.[1]
  return proxied !== undefined && input.ServerName === SERVER && input.ToolName === proxied
}

/** agy's own web search, as it asks whether it may search: not a tool of an MCP server named like it, nor a command. */
function searching(call: { title?: unknown; kind?: unknown; rawInput?: unknown }): boolean {
  const title = typeof call.title === 'string' ? call.title : ''
  const input = (call.rawInput && typeof call.rawInput === 'object' ? call.rawInput : {}) as Record<string, unknown>
  if (typeof input.CommandLine === 'string' || 'ServerName' in input || /^(MCP Tool |Run mcp_)/.test(title)) return false
  return /\b(search[_ ]web|web[_ ]search|google search)\b/i.test(title)
}

/** What a web search was for, from what agy says of the call. */
function searchedFor(call: { title?: unknown; rawInput?: unknown }): string | undefined {
  const input = (call.rawInput && typeof call.rawInput === 'object' ? call.rawInput : {}) as Record<string, unknown>
  const query = input.query ?? input.Query
  if (typeof query === 'string' && query) return query
  const title = typeof call.title === 'string' ? call.title : ''
  return /:\s*(.+)$/.exec(title)?.[1]?.replace(/^"|"$/g, '')
}

/** The answer to a request to run a tool: the option that lets it run once, or the one that refuses it. */
export function decide(request: { toolCall?: Record<string, unknown>; options?: { optionId?: string; kind?: string }[] }, webSearch: boolean) {
  const call = request.toolCall ?? {}
  const allow = ours(call) || (webSearch && searching(call))
  // Once, not always: an answer for always would be kept in the owner's own Antigravity settings. A
  // refusal is never kept (with no refusal for once, the request is answered as cancelled); a tool
  // that is let run is let run for always only when that is all agy offers, as it would otherwise not run.
  const pick = (kinds: string[]) => kinds.map((kind) => (request.options ?? []).find((option) => option.kind === kind)?.optionId).find(Boolean)
  const chosen = allow ? pick(['allow_once', 'allow_always']) : pick(['reject_once'])
  return { outcome: chosen ? { outcome: 'selected', optionId: chosen } : { outcome: 'cancelled' } }
}

const count = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n) : 0)

/** The tokens a prompt used, as agy says at its end, in whichever of the names it uses. */
function usedBy(result: any): { input: number; cached: number; output: number } | null {
  const u = result?.usage ?? result?._meta?.usage ?? result?._meta?.antigravity?.usage
  if (!u || typeof u !== 'object') return null
  const input = count(u.inputTokens ?? u.input_tokens)
  const output = count(u.outputTokens ?? u.output_tokens) + count(u.thoughtTokens ?? u.thinking_tokens ?? u.thoughts_tokens)
  return { input, cached: Math.min(input, count(u.cachedReadTokens ?? u.cache_read_tokens ?? u.cached_tokens)), output }
}

const GONE = 'Antigravity stopped.'

/** What agy says of a conversation when it is at work on what it was given. */
const WORK = new Set(['agent_message_chunk', 'agent_thought_chunk', 'tool_call', 'tool_call_update'])

/** How long agy is given to wind a turn down when it is asked to stop, before its program is ended. */
const WIND_DOWN = 1500


/** A setting of a conversation agy says can be changed: the model, how hard it thinks. */
interface Choice {
  id: string
  category?: string
  currentValue?: string
  options?: ({ value: string } | { options: { value: string }[] })[]
}
const valuesOf = (choice: Choice) => (choice.options ?? []).flatMap((entry) => ('value' in entry ? [entry.value] : entry.options.map((o) => o.value)))

/**
 * One turn, through agy's Agent Client Protocol server: JSON-RPC over its input and output, a
 * message a line. It is started for each turn and ended with it; the conversation is agy's own,
 * opened again by its id on the next turn. It is not handed a message as it works: nothing says
 * when agy took one, so a message sent now cuts its turn short and is read next (agent.ts).
 */
async function* turn(req: TurnRequest): AsyncGenerator<ModelEvent> {
  const program = bin()
  if (!program) throw new Error('Antigravity is not installed on this computer.')
  // It runs in a folder of the bot's own, kept beside its browser profile where the bot cannot
  // reach: agy puts folders of its own in the one it is started in, and its own tools, should one
  // get past the refusals below, find nothing of the bot's there.
  const folder = path.join(req.cwd, '..', 'private', 'antigravity')
  fs.mkdirSync(folder, { recursive: true })

  const end = new AbortController()
  const exit: Exit = { code: null, stderr: '' }
  let pipe: Pipe | undefined
  let running = () => {}
  const started = new Promise<void>((resolve) => (running = resolve))
  // A server of tools given with the conversation needs a process of its own for each conversation.
  const output = lines(program, ['acp', '--process-per-session'], { cwd: folder, env: cleanEnv(), input: '', signal: end.signal, open: (opened) => ((pipe = opened), running()) }, exit)
  const write = (message: Record<string, unknown>) => !!pipe?.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n')

  const asked = new Map<number, { resolve: (result: any) => void; reject: (error: Error) => void }>()
  let requests = 0
  const ask = (method: string, params: Record<string, unknown>) =>
    new Promise<any>((resolve, reject) => {
      const id = ++requests
      asked.set(id, { resolve, reject })
      if (!write({ id, method, params })) reject(new Error('Antigravity is not running.'))
    })

  let session = ''
  /**
   * Whether what was said was sent, and whether agy took it (it answered it, or began to work on
   * it): only then is its conversation the one to continue, with what was said in it.
   */
  let sent = false
  let taken = false
  let model = ''
  let finished = false
  let failure: Error | undefined
  let winding: NodeJS.Timeout | undefined
  /** What it has written since the last tool call, and its thoughts: each goes in the thread as one item. */
  let text = ''
  let thought = ''
  /** Token counts, as each prompt is finished. They are yielded from the loop below. */
  const counted: Extract<ModelEvent, { type: 'usage' }>[] = []

  const stop = () => {
    // Told to stop while its turn runs, agy ends the turn itself; failing that, it is ended.
    if (session && !finished) write({ method: 'session/cancel', params: { sessionId: session } })
    winding = setTimeout(() => end.abort(), session ? WIND_DOWN : 0)
  }
  if (req.signal.aborted) stop()
  else req.signal.addEventListener('abort', stop, { once: true })

  const blocks = (input: string, files: Shown[]) => [{ type: 'text', text: input }, ...files.map((file) => ({ type: 'image', data: base64(file), mimeType: file.type }))]
  const send = (input: string, files: Shown[]) => {
    sent = true
    void ask('session/prompt', { sessionId: session, prompt: blocks(input, files) }).then(
      (result) => {
        taken = true
        const used = usedBy(result)
        if (used && (used.input || used.output)) counted.push({ type: 'usage', model, ...used })
        if (result?.stopReason === 'refusal') failure = new Error('The model refused to answer.')
      },
      (e: Error) => (failure ??= e),
    ).finally(() => {
      finished = true
      // With its input closed the program ends by itself.
      pipe?.end()
      clearTimeout(winding)
      winding = setTimeout(() => end.abort(), WIND_DOWN)
    })
  }

  // The bot's tools, at the address that works for this turn alone, and its instructions, added to
  // agy's own: they go with the conversation every time it is opened, as both may have changed.
  const mcpServers = req.toolsUrl ? [{ type: 'http', name: SERVER, url: req.toolsUrl, headers: [] }] : []
  const _meta = { antigravity: { systemPrompt: { append: req.instructions } } }
  const began = (async () => {
    await started
    const hello = await ask('initialize', {
      protocolVersion: 1,
      // Files it would read or write through OpenKumi are refused below; it has no terminal here.
      clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, terminal: false },
      clientInfo: { name: 'openkumi', title: 'OpenKumi', version: VERSION },
    })
    if (hello?.agentCapabilities?._meta?.antigravity?.systemPrompt?.append !== true) throw new Error('This version of Antigravity cannot be given a bot’s instructions. Update it with “agy update”.')
    // It goes on the sign-in the terminal's agy keeps. With none it says so, and so does the turn: it never opens a browser.
    const opening = (method: string, params: Record<string, unknown>) =>
      ask(method, params).catch((e: Error) => {
        throw /authentication required/i.test(e.message) ? new Error(`Antigravity is not signed in. ${SIGN_IN}`) : e
      })
    const opened = req.session ? await opening('session/resume', { sessionId: req.session, cwd: folder, mcpServers, _meta }) : await opening('session/new', { cwd: folder, mcpServers, _meta })
    session = req.session ?? String(opened?.sessionId ?? '')
    if (!session) throw new Error('Antigravity did not open a conversation.')
    let choices: Choice[] = Array.isArray(opened?.configOptions) ? opened.configOptions : []
    const set = async (choice: Choice, value: string) => {
      const said = await ask('session/set_config_option', { sessionId: session, configId: choice.id, value })
      if (Array.isArray(said?.configOptions)) choices = said.configOptions
    }
    // A conversation keeps the model it was last set to: one on "Default" is set back to the usual one.
    const modelChoice = choices.find((c) => c.id === 'model' || c.category === 'model')
    const chosen = req.model && req.model !== 'default' ? req.model : modelChoice && valuesOf(modelChoice).includes(usual) ? usual : ''
    if (modelChoice && chosen && modelChoice.currentValue !== chosen) await set(modelChoice, chosen)
    model = chosen || modelChoice?.currentValue || ''
    // How hard it thinks is a setting of the model it runs: one it does not take is left as it is.
    const thinking = choices.find((c) => c.category === 'thought_level')
    if (req.effort && thinking && valuesOf(thinking).includes(req.effort) && thinking.currentValue !== req.effort) await set(thinking, req.effort)
    // In its own "default" mode it asks before each tool of its own runs; the owner's settings may start it in another.
    const modes = opened?.modes
    if (modes?.currentModeId && modes.currentModeId !== 'default' && modes.availableModes?.some((m: { id?: string }) => m.id === 'default')) await ask('session/set_mode', { sessionId: session, modeId: 'default' })
    // Stopped while it was set up, it is not given what was said at all.
    if (!req.signal.aborted) send(req.input, req.files)
  })().catch((e: Error) => {
    failure ??= e
    end.abort()
  })

  const flush = function* (): Generator<ModelEvent> {
    if (thought.trim()) yield { type: 'item', item: { type: 'reasoning', summary: thought.trim() } }
    if (text.trim()) yield { type: 'item', item: { type: 'message', role: 'assistant', text } }
    thought = ''
    text = ''
  }

  let announced = false
  try {
    for await (const line of output) {
      let message: any
      try {
        message = JSON.parse(line)
      } catch {
        continue
      }
      if (session && taken && !announced) {
        // The conversation agy opened, once what was said is in it, is the one to continue next time.
        announced = true
        yield { type: 'session', id: session }
      }
      while (counted.length) yield counted.shift()!
      const { id, method, params } = message
      if (id !== undefined && !method) {
        const waiting = asked.get(id)
        asked.delete(id)
        if (message.error) waiting?.reject(new Error(String(message.error.message ?? 'Antigravity refused a request').slice(0, 600)))
        else waiting?.resolve(message.result)
      } else if (id !== undefined) {
        // agy asks whether one of its tools may run, or for a file through OpenKumi. A bot's tools are OpenKumi's.
        if (method === 'session/request_permission') write({ id, result: decide(params ?? {}, req.webSearch) })
        else write({ id, error: { code: -32000, message: 'Not available here: use the openkumi tools.' } })
      } else if (method === 'session/update' && params?.sessionId === session) {
        if (sent && WORK.has(params.update?.sessionUpdate)) taken = true
        const update = params.update ?? {}
        const kind = update.sessionUpdate
        const said = update.content?.type === 'text' && typeof update.content.text === 'string' ? update.content.text : ''
        if (kind === 'agent_message_chunk' && said) {
          text += said
          yield { type: 'text_delta', delta: said }
        } else if (kind === 'agent_thought_chunk' && said) {
          thought += said
          yield { type: 'reasoning_delta', delta: said }
        } else if (kind === 'tool_call') {
          // What it wrote before a tool call is a message of its own, as it is on OpenKumi's loop.
          yield* flush()
          if (req.webSearch && searching(update)) yield { type: 'item', item: { type: 'web_search_call', action: { query: searchedFor(update) } } }
          // Calls to OpenKumi's own tools are recorded where they are carried out (tool-endpoint.ts).
        }
      }
      if (finished) yield* flush()
    }
  } finally {
    clearTimeout(winding)
    req.signal.removeEventListener('abort', stop)
    const unanswered = [...asked.values()]
    asked.clear()
    for (const waiting of unanswered) waiting.reject(new Error(GONE))
    end.abort()
    // A program that could not be started never let the setup begin: it is let go on, to find that out.
    running()
    await began
  }
  if (session && taken && !announced) yield { type: 'session', id: session }
  while (counted.length) yield counted.shift()!
  // Stopped, what it was writing is kept as it was cut off (agent.ts), not as a finished reply.
  if (req.signal.aborted) return
  yield* flush()
  if (failure && (finished || failure.message !== GONE)) throw failure
  if (!finished) throw new Error(`Antigravity stopped unexpectedly: ${lastError(exit, `exit code ${exit.code}`)}`)
}

export const antigravity: Provider = {
  id: base.id,
  info: () => info,
  sees: { pictures: true },
  models: async () => models,
  turn,
  refresh,
}
