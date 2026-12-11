// Codex as an engine. OpenKumi starts the user's own installed `codex` program for each turn, as
// its app server; it is signed in with the user's own ChatGPT account, runs the model-and-tools
// loop itself, and reaches the bot's tools over MCP. Its command and file tools are switched off
// and its sandbox only reads, so the bot can do exactly what it could do on OpenKumi's own loop,
// and one thing more: it makes pictures, with Codex's own tool, which reads no file but the bot's.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import type { ModelInfo, ProviderInfo, UsageLimit } from '@openkumi/shared'
import type { Shown } from '../attachments.ts'
import { type Exit, type Pipe, capture, cleanEnv, end, findBinary, lastError, lines, start, versionOf } from './cli.ts'
import { VERSION } from '../config.ts'
import { settings } from '../settings.ts'
import { type ModelEvent, type Provider, type TurnRequest, efforts } from './types.ts'

const bin = () => findBinary('codex', 'OPENKUMI_CODEX_BIN', settings().codexPath)
/** Where the Codex program is, or null. */
export const codexProgram = bin
const base = { id: 'codex', name: 'Codex', kind: 'cli' as const }
let info: ProviderInfo = { ...base, connected: false, detail: 'Checking…' }

async function refresh() {
  const program = bin()
  if (!program) {
    const missing = settings().codexPath
    info = missing
      ? { ...base, connected: false, detail: 'Not found', hint: `There is no program at ${missing}. Correct the path, or clear it to have Codex looked up.` }
      : { ...base, connected: false, detail: 'Not installed', hint: 'Install the Codex CLI on this computer, then run “codex login” in a terminal.' }
    return
  }
  const version = await versionOf(program)
  const { code, stdout, stderr } = await capture(program, ['login', 'status'])
  const said = (stdout + stderr).trim().split('\n')[0] ?? ''
  if (code !== 0 || /not logged in/i.test(said)) {
    info = { ...base, connected: false, detail: 'Installed, not signed in', hint: 'Run “codex login” in a terminal on this computer.', path: program, version }
    return
  }
  info = { ...base, connected: true, detail: said.replace(/^Logged in using /i, 'Signed in with ') || 'Signed in', path: program, version }
}

/**
 * Everything in Codex that runs commands, touches files, drives apps or starts its own agents; and
 * its memories, which it keeps once for the computer's account and would carry from one bot's
 * conversations into another's, those of other people's bots on this computer among them.
 */
const SWITCHED_OFF = [
  'shell_tool', 'unified_exec', 'view_image', 'multi_agent', 'plugins', 'apps', 'browser_use', 'computer_use',
  'hooks', 'skill_search', 'sleep_tool', 'goals', 'tool_suggest', 'workspace_dependencies', 'memories',
]

/**
 * Whether a bot on Codex makes pictures here. Codex's tool for them reads the pictures it is to
 * change from the computer's files, by any path the model gives; held to the bot's own workspace by
 * Codex's sandbox (`fence`), it reads none of another bot's, nor anything else of the owner's. That
 * was tried on a Mac only: on Windows the sandbox holds only with a setup of Codex's own, and on
 * Linux it has not been tried, so the tool stays off there.
 */
export const makesPictures = process.platform === 'darwin'

// Config values are TOML; a JSON string is also a valid TOML string.
const toml = (value: string) => JSON.stringify(value)

const codexHome = () => process.env.CODEX_HOME ?? path.join(os.homedir(), '.codex')

/**
 * The servers the user set up for their own Codex, by name. The app server reads the user's
 * config file, where `codex exec` could be told to leave it out, so each is switched off by name:
 * a bot gets OpenKumi's tools and nothing else.
 */
function ownServers(): string[] {
  let config: string
  try {
    config = fs.readFileSync(path.join(codexHome(), 'config.toml'), 'utf8')
  } catch {
    return []
  }
  const names = [...config.matchAll(/^[ \t]*\[mcp_servers\.(?:"((?:[^"\\]|\\.)+)"|'([^']+)'|([A-Za-z0-9_-]+))[ \t]*\]/gm)].map((m) => m[1] ?? m[2] ?? m[3])
  // A setting is named by a path whose parts are divided by dots, so a name with one in it cannot be reached.
  const dotted = names.find((name) => name.includes('.'))
  if (dotted) throw new Error(`Codex has a server named "${dotted}" set up, which OpenKumi cannot keep from a bot. Give it a name without a dot in ${path.join(codexHome(), 'config.toml')}.`)
  return [...new Set(names)].filter((name) => name !== 'openkumi')
}

/**
 * What Codex's own tools may read, as a set of permissions of OpenKumi's: what any program needs,
 * the bot's workspace, by its real path (not the conversation's workspace roots, of which one
 * carried on may bring back more), and the `codex` program, the file itself and no folder: it
 * reads a file by starting itself again in the sandbox, so it is started by its real path
 * (`turn`). Nothing is written. (Installed with npm, `codex` is a script that starts a program of
 * the package's, which cannot then start itself in the sandbox: it makes pictures, and changes the
 * ones in the conversation, but reads none from a file.)
 */
const fence = (program: string, workspace: string): string[] => [
  '-c', `default_permissions=${toml(PERMISSIONS)}`,
  '-c', `permissions.${PERMISSIONS}.filesystem={":minimal"="read",${toml(workspace)}="read",${toml(program)}="read"}`,
]

/**
 * The name of that set of permissions, new each time the server starts: the owner's own Codex setup
 * cannot have one by that name, which Codex would add to it.
 */
const PERMISSIONS = `openkumi-${crypto.randomBytes(8).toString('hex')}`

/** A file's or folder's real path, past any link on the way, where it can be found. */
function real(program: string): string {
  try {
    return fs.realpathSync(program)
  } catch {
    return program
  }
}

/**
 * What Codex's app server is started with so that it is OpenKumi's and nothing else: its own tools
 * and extras switched off, a sandbox that only reads, and the user's own Codex setup left out as
 * far as it would reach a bot (their servers, their skills, what they have run when a turn ends).
 * With `pictures` (where it `makesPictures`, started as `program`), it makes pictures, whatever the
 * owner's own setup says, and reads only the bot's own files (its `workspace`) to change one; the
 * conversation is then opened without a sandbox of its own (see `turn`), which would take the place of that.
 */
export const sealed = (pictures?: { program: string; workspace: string }): string[] => [
  ...SWITCHED_OFF.flatMap((feature) => ['--disable', feature]),
  pictures ? '--enable' : '--disable', 'image_generation',
  ...ownServers().flatMap((name) => ['-c', `mcp_servers.${name}.enabled=false`]),
  '-c', 'notify=[]',
  ...(pictures ? fence(pictures.program, pictures.workspace) : ['-c', 'sandbox_mode="read-only"']),
  '-c', 'approval_policy="never"',
  // OpenKumi passes the bot's AGENTS.md itself, fresh on every turn.
  '-c', 'project_doc_max_bytes=0',
  // Codex has skills of its own (and finds the user's); the bot's superpowers are the ones in its instructions.
  '-c', 'skills.include_instructions=false',
  '-c', 'skills.bundled.enabled=false',
]

const EXTENSIONS: Record<string, string> = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp' }

const GONE = 'Codex stopped.'

/** How long Codex is given to wind a turn down when it is asked to stop, before its program is ended. */
const WIND_DOWN = 1500

/**
 * One turn, through Codex's app server (`codex app-server`): the program its own apps talk to, in
 * JSON-RPC over its input and output, a message a line. Unlike `codex exec` it sends a reply as it
 * is written, and takes one more message while a turn is running (turn/steer). One is started for
 * each turn and ended with it.
 */
async function* turn(req: TurnRequest): AsyncGenerator<ModelEvent> {
  const found = bin()
  if (!found) throw new Error('Codex is not installed on this computer.')
  const draws = makesPictures && !!req.pictures
  // One that makes pictures is started by its real path: its sandbox then lets it read that file, and no folder, to start itself in it.
  const program = draws ? real(found) : found
  const args = [
    'app-server',
    ...sealed(draws ? { program, workspace: real(req.cwd) } : undefined),
    ...(req.toolsUrl
      ? [
          '-c', `mcp_servers.openkumi.url=${toml(req.toolsUrl)}`,
          '-c', 'mcp_servers.openkumi.tool_timeout_sec=1900',
          // Nobody is there to approve a tool call, and OpenKumi's tools are the ones the owner chose.
          '-c', 'mcp_servers.openkumi.default_tools_approval_mode="approve"',
        ]
      : []),
    '-c', `web_search=${toml(req.webSearch ? 'live' : 'disabled')}`,
  ]
  if (req.effort) args.push('-c', `model_reasoning_effort=${toml(req.effort)}`)

  // Pictures go in as files. Each is given a name that says what it really is, in a folder that goes with the turn.
  const pictures = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-codex-'))
  let copied = 0
  const said = (text: string, files: Shown[]) => [
    { type: 'text', text, text_elements: [] },
    ...files.map((file) => {
      const copy = path.join(pictures, `${++copied}${EXTENSIONS[file.type] ?? path.extname(file.path).toLowerCase()}`)
      fs.copyFileSync(file.path, copy)
      return { type: 'localImage', path: copy }
    }),
  ]

  // The program is ended by this, not by the turn's own signal: asked to stop, Codex is first told to wind the turn down.
  const end = new AbortController()
  const exit: Exit = { code: null, stderr: '' }
  let pipe: Pipe | undefined
  let running = () => {}
  /** Settles once the program has been started, which is when its output is first read. */
  const started = new Promise<void>((resolve) => (running = resolve))
  const output = lines(program, args, { cwd: req.cwd, env: cleanEnv(), input: '', signal: end.signal, open: (opened) => ((pipe = opened), running()) }, exit)
  const write = (message: Record<string, unknown>) => !!pipe?.write(JSON.stringify(message) + '\n')

  /** Requests that have not been answered yet. */
  const asked = new Map<number, { resolve: (result: any) => void; reject: (error: Error) => void }>()
  let requests = 0
  const ask = (method: string, params: Record<string, unknown>) =>
    new Promise<any>((resolve, reject) => {
      const id = ++requests
      asked.set(id, { resolve, reject })
      if (!write({ id, method, params })) reject(new Error('Codex is not running.'))
    })

  let thread = ''
  let turnId = ''
  let finished = false
  /** The model Codex says it runs, and its count of tokens for the conversation before this turn and now. */
  const used: { model: string; before?: { input: number; cached: number; output: number }; now?: { input: number; cached: number; output: number } } = { model: '' }
  let failure: Error | undefined
  let winding: NodeJS.Timeout | undefined
  const stop = () => {
    // Told to stop while its turn runs, Codex ends the turn itself and keeps what it had; failing that, it is ended.
    if (thread && turnId && !finished) void ask('turn/interrupt', { threadId: thread, turnId }).catch(() => {})
    winding = setTimeout(() => end.abort(), thread && turnId ? WIND_DOWN : 0)
  }
  if (req.signal.aborted) stop()
  else req.signal.addEventListener('abort', stop, { once: true })

  // The conversation is opened and the turn begun while the answers are read below.
  // The instructions go with the conversation, not on the command line: they can be longer than
  // one may be (on Windows about 32,000 characters, for all of it).
  // A sandbox given here would take the place of the one it was started with (`sealed`), which reads only the bot's files.
  // That one is chosen for the conversation by name instead: one carried on would otherwise keep the permissions it was
  // last opened with, which may be wider ones the owner gave it in Codex's own app.
  const settings = { cwd: req.cwd, approvalPolicy: 'never', ...(draws ? { config: { default_permissions: PERMISSIONS } } : { sandbox: 'read-only' }), developerInstructions: req.instructions, ...(req.model && req.model !== 'default' ? { model: req.model } : {}) }
  const began = (async () => {
    await started
    await ask('initialize', { clientInfo: { name: 'openkumi', title: 'OpenKumi', version: VERSION }, capabilities: { experimentalApi: false, requestAttestation: false } })
    write({ method: 'initialized', params: {} })
    const opened = req.session ? await ask('thread/resume', { threadId: req.session, excludeTurns: true, ...settings }) : await ask('thread/start', settings)
    thread = String(opened?.thread?.id ?? '')
    if (!thread) throw new Error('Codex did not open a conversation.')
    used.model = typeof opened?.model === 'string' ? opened.model : ''
    const begun = await ask('turn/start', { threadId: thread, input: said(req.input, req.files) })
    turnId = String(begun?.turn?.id ?? '')
    // From here on Codex takes one more message into the turn; it says no while it is compacting or reviewing.
    if (req.steering && !req.signal.aborted) {
      req.steering.deliver = (input, files) => (finished ? Promise.resolve(false) : ask('turn/steer', { threadId: thread, expectedTurnId: turnId, input: said(input, files) }).then(() => true, () => false))
    }
  })().catch((e: Error) => {
    failure = e
    end.abort()
  })

  try {
    let announced = false
    for await (const line of output) {
      let message: any
      try {
        message = JSON.parse(line)
      } catch {
        continue
      }
      const { id, method, params } = message
      // The conversation Codex opened is the one to continue next time.
      if (thread && !announced) {
        announced = true
        yield { type: 'session', id: thread }
      }
      if (id !== undefined && !method) {
        // The answer to one of the requests above.
        const waiting = asked.get(id)
        asked.delete(id)
        if (message.error) waiting?.reject(new Error(String(message.error.message ?? 'Codex refused a request').slice(0, 600)))
        else waiting?.resolve(message.result)
      } else if (id !== undefined) {
        // Codex asks for a go-ahead, or for something of the user. Nobody is there, and a bot's tools are OpenKumi's: the answer is no.
        if (method === 'mcpServer/elicitation/request') write({ id, result: { action: 'decline', content: null, _meta: null } })
        else if (/requestApproval$/.test(method)) write({ id, result: { decision: 'decline' } })
        else write({ id, error: { code: -32601, message: 'Not available here.' } })
      } else if (method === 'item/agentMessage/delta' && params?.delta) {
        yield { type: 'text_delta', delta: params.delta }
      } else if ((method === 'item/reasoning/summaryTextDelta' || method === 'item/reasoning/textDelta') && params?.delta) {
        yield { type: 'reasoning_delta', delta: params.delta }
      } else if (method === 'item/completed') {
        const item = params?.item ?? {}
        if (item.type === 'agentMessage' && item.text?.trim()) yield { type: 'item', item: { type: 'message', role: 'assistant', text: item.text } }
        else if (item.type === 'reasoning') {
          const thought = [...(item.summary ?? []), ...(item.summary?.length ? [] : (item.content ?? []))].join('\n\n').trim()
          if (thought) yield { type: 'item', item: { type: 'reasoning', summary: thought } }
        } else if (item.type === 'webSearch') {
          const action = item.action ?? {}
          yield { type: 'item', item: { type: 'web_search_call', action: action.url ? { url: action.url } : { query: action.query ?? action.queries?.[0] ?? item.query } } }
        } else if (item.type === 'imageGeneration') {
          // One that failed (the plan's allowance for pictures is used up) is told to the model, which says so.
          let made: string | null = null
          try {
            made = picture(item, pictures, thread)
          } catch (e) {
            // One that cannot be written down or read is not shown: the user is told, and the turn goes on.
            yield { type: 'item', item: { type: 'notice', level: 'error', text: `A picture that was made could not be shown: ${(e as Error).message}` } }
          }
          if (made) yield { type: 'picture', path: made }
        }
        // Calls to OpenKumi's own tools are recorded where they are carried out (tool-endpoint.ts).
      } else if (method === 'thread/tokenUsage/updated' && params?.tokenUsage?.total) {
        // Codex counts for the whole conversation, and says what the last request to the model added.
        // A conversation carried on begins by saying again where it stood after its last turn: that
        // is where this turn starts from. Without it, that is the count less the turn's first request.
        const { total, last } = params.tokenUsage
        const stands = { input: total.inputTokens ?? 0, cached: total.cachedInputTokens ?? 0, output: total.outputTokens ?? 0 }
        if (!turnId || params.turnId !== turnId) used.before = stands
        else {
          used.before ??= { input: stands.input - (last?.inputTokens ?? 0), cached: stands.cached - (last?.cachedInputTokens ?? 0), output: stands.output - (last?.outputTokens ?? 0) }
          used.now = stands
        }
      } else if (method === 'error' && !params?.willRetry) {
        failure = new Error(String(params?.error?.message ?? 'Codex reported an error').slice(0, 600))
      } else if (method === 'turn/completed') {
        if (used.before && used.now && !finished) {
          const sum = { input: Math.max(0, used.now.input - used.before.input), cached: Math.max(0, used.now.cached - used.before.cached), output: Math.max(0, used.now.output - used.before.output) }
          if (sum.input || sum.output) yield { type: 'usage', model: used.model, ...sum }
        }
        finished = true
        if (req.steering) req.steering.deliver = undefined
        const ended = params?.turn ?? {}
        if (ended.status === 'failed') failure = new Error(String(ended.error?.message ?? failure?.message ?? 'Codex reported an error').slice(0, 600))
        else failure = undefined
        // With its input closed the program ends by itself.
        pipe?.end()
        clearTimeout(winding)
        winding = setTimeout(() => end.abort(), WIND_DOWN)
      }
    }
  } finally {
    clearTimeout(winding)
    req.signal.removeEventListener('abort', stop)
    if (req.steering) req.steering.deliver = undefined
    // The program has ended: what it was still asked gets no answer.
    const unanswered = [...asked.values()]
    asked.clear()
    for (const waiting of unanswered) waiting.reject(new Error(GONE))
    end.abort()
    await began
    fs.rmSync(pictures, { recursive: true, force: true })
  }
  if (req.signal.aborted) return
  if (failure && (finished || failure.message !== GONE)) throw failure
  if (!finished) throw new Error(`Codex stopped unexpectedly: ${lastError(exit, `exit code ${exit.code}`)}`)
}

/**
 * Where on disk a picture Codex made is: written to the turn's own folder (`folder`) from what Codex
 * sent, or, when it sent only the file it saved it as, that file, in the folder where Codex keeps
 * the pictures of this conversation (`thread`) and nowhere else. Null when nothing was made.
 */
function picture(item: Record<string, any>, folder: string, thread: string): string | null {
  if (item.status !== 'completed' || item.failure) return null
  if (typeof item.result === 'string' && item.result) {
    const file = path.join(folder, `made-${String(item.id ?? '').replace(/[^\w-]/g, '') || 'picture'}`)
    fs.writeFileSync(file, Buffer.from(item.result, 'base64'))
    return file
  }
  if (typeof item.savedPath !== 'string' || !item.savedPath || !thread) return null
  const theirs = path.resolve(codexHome(), 'generated_images', thread)
  const inside = (file: string, dir: string) => file.startsWith(dir + path.sep)
  // A path anywhere else is passed over before it is looked at; one in that folder is followed past links, and must stay in it.
  const given = path.resolve(item.savedPath)
  if (!inside(given, theirs) && !inside(given, real(theirs))) return null
  const saved = fs.realpathSync(given)
  return inside(saved, fs.realpathSync(theirs)) && fs.statSync(saved).isFile() ? saved : null
}

/** The models Codex itself offers, from the list it keeps in its own folder. Empty when it has none yet. */
/** One model as Codex keeps it in its own list of models. */
interface Listed {
  slug?: string
  display_name?: string
  description?: string
  visibility?: string
  priority?: number
  default_reasoning_level?: string
  supported_reasoning_levels?: { effort?: string }[]
}

/** The models Codex offers, as its own list has them: named, described, with the reasoning levels each takes. */
function listed(): ModelInfo[] {
  try {
    const file = path.join(codexHome(), 'models_cache.json')
    const models: Listed[] = JSON.parse(fs.readFileSync(file, 'utf8')).models ?? []
    /** The kinds already listed ("sol", "terra"…): a later model of a kind is an earlier generation of it. */
    const kinds = new Set<string>()
    return models
      .filter((m) => m.slug && m.visibility !== 'hide')
      .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0))
      .map((m) => {
        const kind = m.slug!.split('-').pop()!
        const older = kinds.has(kind)
        kinds.add(kind)
        const levels = efforts((m.supported_reasoning_levels ?? []).map((l) => l.effort))
        return {
          id: m.slug!,
          name: m.display_name || m.slug!,
          ...(m.description ? { description: m.description } : {}),
          efforts: levels,
          ...(levels.length ? { defaultEffort: efforts([m.default_reasoning_level])[0] } : {}),
          ...(older ? { older } : {}),
        }
      })
  } catch {
    return []
  }
}

/**
 * Asks Codex's app server how much of the plan is used, as its own apps do. No conversation is
 * opened for it and nothing goes to a model.
 */
function askLimits(program: string): Promise<Record<string, any>> {
  return new Promise((resolve, reject) => {
    const proc = start(program, ['app-server'], { cwd: os.tmpdir(), env: cleanEnv(), errors: 'ignore' })
    let settled = false
    const settle = (said: Record<string, any> | Error) => {
      if (settled) return
      settled = true
      clearTimeout(late)
      end(proc)
      if (said instanceof Error) reject(said)
      else resolve(said)
    }
    const late = setTimeout(() => settle(new Error('Codex did not say how much of its plan is used.')), 20_000)
    proc.on('error', (e) => settle(e))
    proc.on('close', () => settle(new Error('Codex stopped before it said how much of its plan is used.')))
    proc.stdin.on('error', () => {})
    const write = (message: Record<string, unknown>) => proc.stdin.write(JSON.stringify(message) + '\n')
    readline.createInterface({ input: proc.stdout }).on('line', (line) => {
      let message: any
      try {
        message = JSON.parse(line)
      } catch {
        return
      }
      if (message.method || (message.id !== 1 && message.id !== 2)) return
      if (message.error) settle(new Error(String(message.error.message ?? 'Codex refused to say how much of its plan is used.').slice(0, 300)))
      else if (message.id === 1) {
        write({ method: 'initialized', params: {} })
        write({ id: 2, method: 'account/rateLimits/read', params: null })
      } else settle(message.result ?? {})
    })
    write({ id: 1, method: 'initialize', params: { clientInfo: { name: 'openkumi', title: 'OpenKumi', version: VERSION }, capabilities: { experimentalApi: false, requestAttestation: false } } })
  })
}

/** What a window of a plan is called, by how long it is: Codex gives its length in minutes. */
function windowName(minutes: unknown, usual: string): string {
  if (typeof minutes !== 'number' || !(minutes > 0)) return usual
  if (minutes === 300) return '5-hour session'
  if (minutes === 7 * 1440) return 'Week'
  if (minutes >= 28 * 1440 && minutes <= 31 * 1440) return 'Month'
  if (minutes % 1440 === 0) return `${minutes / 1440} days`
  return minutes % 60 === 0 ? `${minutes / 60} hours` : `${minutes} minutes`
}

/**
 * How much of the ChatGPT plan is used: each of its windows (which ones a plan has differs: a
 * 5-hour session, a week, a month) as a share used and the time it starts over.
 */
async function limits(): Promise<{ plan: string; limits: UsageLimit[]; note: string }> {
  const program = bin()
  if (!program) throw new Error('Codex is not installed on this computer.')
  if (info.connected && !/chatgpt/i.test(info.detail)) return { plan: '', limits: [], note: 'Signed in with an API key, which is paid for by the token and has no plan to use up.' }
  const said = await askLimits(program)
  // The plan's own windows are the ones named "codex"; others are for single models or extras.
  const own = said.rateLimitsByLimitId?.codex ?? said.rateLimits ?? {}
  const plan = typeof own.planType === 'string' && own.planType ? `${own.planType.replace(/^./, (c: string) => c.toUpperCase())} plan` : ''
  const one = (window: any, usual: string): UsageLimit[] =>
    typeof window?.usedPercent === 'number'
      ? [{ label: windowName(window.windowDurationMins, usual), used: Math.min(100, Math.max(0, window.usedPercent)), resetsAt: typeof window.resetsAt === 'number' ? window.resetsAt * 1000 : null }]
      : []
  const found = [...one(own.primary, '5-hour session'), ...one(own.secondary, 'Week')]
  return { plan, limits: found, note: found.length ? '' : 'Codex reports no limits for this plan.' }
}

export const codex: Provider = {
  id: base.id,
  info: () => info,
  // It reads pictures only: a PDF is refused as "unsupported image data".
  sees: { pictures: true },
  toolPictures: true,
  pictures: makesPictures,
  // Left to itself, Codex runs the first model of its list: that one leads here, as the default.
  models: async () => {
    const [usual, ...rest] = listed()
    return usual ? [{ ...usual, id: 'default' }, ...rest] : [{ id: 'default', name: 'Default' }]
  },
  turn,
  refresh,
  limits,
}
