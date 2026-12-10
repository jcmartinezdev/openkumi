// Claude Code as an engine. OpenKumi starts the user's own installed `claude` program for each
// turn, and can send it one more message while the turn runs; it is signed in with the user's own
// account, runs the model-and-tools loop itself, and reaches the bot's tools over MCP. All of its
// built-in tools are switched off, so the bot can do exactly what it could do on OpenKumi's own
// loop and nothing more.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import type { ModelInfo, ProviderInfo, UsageLimit } from '@openkumi/shared'
import { type Shown, base64 } from '../attachments.ts'
import { type Exit, type Pipe, capture, cleanEnv, end, findBinary, lastError, lines, start, versionOf } from './cli.ts'
import { settings } from '../settings.ts'
import { type ModelEvent, type Provider, type TurnRequest, efforts, usedSince } from './types.ts'

const bin = () => findBinary('claude', 'OPENKUMI_CLAUDE_BIN', settings().claudePath)
const base = { id: 'claude-code', name: 'Claude Code', kind: 'cli' as const }
let info: ProviderInfo = { ...base, connected: false, detail: 'Checking…' }

/** What is offered when the program cannot be asked: the names that always point at the current model of each kind. */
const USUAL: ModelInfo[] = [
  { id: 'default', name: 'Default' },
  { id: 'opus', name: 'Claude Opus' },
  { id: 'sonnet', name: 'Claude Sonnet' },
  { id: 'haiku', name: 'Claude Haiku' },
]
let models = USUAL
let askedAt = 0
/** The question to the program that is under way, if one is. */
let asking: Promise<void> | null = null

/** One model as Claude Code describes it to its own apps. */
interface Offered {
  value: string
  resolvedModel?: string
  displayName?: string
  description?: string
  supportedEffortLevels?: string[]
}

/**
 * Asks the program something about itself, the way its own apps do: it is started as for a
 * conversation and sent a question in place of a message. Nothing goes to a model. Gives what it
 * answered, or null when it did not answer, or does not know the question (an older version).
 */
function askItself(program: string, question: string): Promise<Record<string, any> | null> {
  return new Promise((resolve) => {
    let proc: ReturnType<typeof start>
    try {
      proc = start(program, ['--print', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--setting-sources', ''], { cwd: os.tmpdir(), env: cleanEnv({ DISABLE_AUTOUPDATER: '1' }), errors: 'ignore' })
    } catch {
      return resolve(null)
    }
    let answered = false
    const answer = (said: Record<string, any> | null) => {
      if (answered) return
      answered = true
      clearTimeout(late)
      end(proc)
      resolve(said)
    }
    const late = setTimeout(() => answer(null), 20_000)
    proc.on('error', () => answer(null))
    proc.on('close', () => answer(null))
    proc.stdin.on('error', () => {})
    readline.createInterface({ input: proc.stdout }).on('line', (line) => {
      try {
        const event = JSON.parse(line)
        if (event.type === 'control_response') answer(event.response?.subtype === 'error' ? null : (event.response?.response ?? null))
      } catch {
        // Not a line of its protocol.
      }
    })
    proc.stdin.write(JSON.stringify({ type: 'control_request', request_id: question, request: { subtype: question } }) + '\n')
  })
}

/** The models the program offers, or null when it could not be asked. */
const askModels = (program: string) => askItself(program, 'initialize').then((said) => named(said?.models))

/**
 * How much of the plan is used, as the program's own usage screen has it: the allowance of the
 * 5-hour session and of the week, and of the week for a model that has one of its own, each as a
 * share used and the time it starts over.
 */
async function limits(): Promise<{ plan: string; limits: UsageLimit[]; note: string }> {
  const program = bin()
  if (!program) throw new Error('Claude Code is not installed on this computer.')
  const said = await askItself(program, 'get_usage')
  if (!said) throw new Error('Claude Code did not say how much of its plan is used. An older version cannot: update it.')
  const kind = typeof said.subscription_type === 'string' ? said.subscription_type : ''
  const plan = kind ? `${kind.replace(/^./, (c: string) => c.toUpperCase())} plan` : ''
  const windows = said.rate_limits
  if (!said.rate_limits_available || !windows) return { plan, limits: [], note: plan ? 'Claude Code reports no limits for this plan.' : 'Signed in with an API key, which is paid for by the token and has no plan to use up.' }
  const one = (label: string, window: any): UsageLimit[] =>
    typeof window?.utilization === 'number' ? [{ label, used: Math.min(100, Math.max(0, window.utilization)), resetsAt: Date.parse(window.resets_at) || null }] : []
  const scoped: any[] = Array.isArray(windows.model_scoped) ? windows.model_scoped : []
  const found = [...one('5-hour session', windows.five_hour), ...one('Week', windows.seven_day), ...scoped.flatMap((m) => (typeof m?.display_name === 'string' ? one(`Week, ${m.display_name} only`, m) : []))]
  return { plan, limits: found, note: found.length ? '' : 'Claude Code reports nothing used of this plan yet.' }
}

/** Turns the program's own list into OpenKumi's: one entry per model, the default first, earlier models marked. */
function named(offered: unknown): ModelInfo[] | null {
  if (!Array.isArray(offered) || !offered.length) return null
  const list = offered as Offered[]
  const one = (m: Offered, id = m.value): ModelInfo => {
    const levels = efforts(m.supportedEffortLevels ?? [])
    return { id, name: `Claude ${m.displayName ?? m.value}`, ...(m.description ? { description: m.description } : {}), efforts: levels }
  }
  // "default" is a role, not a model: it is shown as the model it stands for.
  const usual = list.find((m) => m.value === 'default')
  const stands = usual && list.find((m) => m !== usual && m.resolvedModel === usual.resolvedModel)
  const out: ModelInfo[] = [usual ? (stands ? one(stands, 'default') : { ...one(usual), name: 'Default' }) : { id: 'default', name: 'Default' }]
  const seen = new Set([usual?.resolvedModel])
  /** Opus, Sonnet, Haiku…: a second model of a kind is an earlier one. */
  const kinds = new Set([stands?.displayName?.split(' ')[0]])
  for (const m of list) {
    if (m === usual || seen.has(m.resolvedModel ?? m.value)) continue
    seen.add(m.resolvedModel ?? m.value)
    const kind = (m.displayName ?? m.value).split(' ')[0]
    out.push({ ...one(m), ...(kinds.has(kind) ? { older: true } : {}) })
    kinds.add(kind)
  }
  return out
}

async function refresh() {
  const program = bin()
  if (!program) {
    const missing = settings().claudePath
    info = missing
      ? { ...base, connected: false, detail: 'Not found', hint: `There is no program at ${missing}. Correct the path, or clear it to have Claude Code looked up.` }
      : { ...base, connected: false, detail: 'Not installed', hint: 'Install Claude Code on this computer, then run “claude” in a terminal and sign in.' }
    return
  }
  const version = await versionOf(program)
  const { stdout } = await capture(program, ['auth', 'status'])
  let status: Record<string, any> = {}
  try {
    status = JSON.parse(stdout)
  } catch {}
  if (!status.loggedIn) {
    info = { ...base, connected: false, detail: 'Installed, not signed in', hint: 'Run “claude” in a terminal on this computer and sign in.', path: program, version }
    return
  }
  const plan = status.subscriptionType ? `${String(status.subscriptionType).replace(/^./, (c) => c.toUpperCase())} plan` : 'API key'
  // Asking for the models starts the program, so it is not done on every look: the list changes rarely.
  if (Date.now() - askedAt > 10 * 60_000) {
    askedAt = Date.now()
    asking = askModels(program)
      .then((found) => void (models = found ?? models))
      .finally(() => (asking = null))
  }
  info = { ...base, connected: true, detail: [status.email, plan].filter(Boolean).join(' · '), path: program, version }
}

/** What was said, as the one line of its stream-json input: the text, then the pictures and PDFs that came with it. */
/**
 * What is said to the program, as one line of its input: the text, then any pictures and PDFs.
 * One sent while it is at work is marked to be read next (`uuid`): it then takes it in after the
 * tool call under way, in the turn that is running, and says when it has (see `turn`).
 */
function message(input: string, files: Shown[], uuid?: string): string {
  const block = (file: Shown) => {
    const source = { type: 'base64', media_type: file.type, data: base64(file) }
    return file.type === 'application/pdf' ? { type: 'document', source } : { type: 'image', source }
  }
  const said = { type: 'user', message: { role: 'user', content: [{ type: 'text', text: input }, ...files.map(block)] }, parent_tool_use_id: null }
  return JSON.stringify(uuid ? { ...said, priority: 'next', uuid } : said) + '\n'
}

/** How long the program is given to take up a message it was sent as its turn ended, before it is taken not to have. */
const TAKE_UP = 5000

async function* turn(req: TurnRequest): AsyncGenerator<ModelEvent> {
  const program = bin()
  if (!program) throw new Error('Claude Code is not installed on this computer.')
  // The instructions go in a file of their own: they can be longer than a command line may be
  // (on Windows about 32,000 characters, for all of it).
  const told = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-claude-'))
  const instructions = path.join(told, 'instructions.md')
  fs.writeFileSync(instructions, req.instructions, { mode: 0o600 })
  const args = [
    '--print',
    // The message goes in as JSON, which can carry pictures and PDFs beside the text.
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--system-prompt-file', instructions,
    // The instructions are rebuilt every turn (the bot edits them), so they must not be frozen at the first one.
    '--system-prompt-snapshot', 'off',
    // No built-in tools: no commands, no files, no fetching. Web search runs on Anthropic's side.
    '--tools', req.webSearch ? 'WebSearch' : '',
    '--mcp-config', JSON.stringify({ mcpServers: req.toolsUrl ? { openkumi: { type: 'http', url: req.toolsUrl } } : {} }),
    '--strict-mcp-config',
    '--allowedTools', req.webSearch ? 'mcp__openkumi,WebSearch' : 'mcp__openkumi',
    // Nobody is there to answer a permission prompt; anything not allowed above is refused.
    '--permission-prompts', 'none',
    // Leave out everything from the user's own Claude Code setup: settings, CLAUDE.md, skills, plugins.
    '--restricted',
    '--setting-sources', '',
    '--disable-slash-commands',
  ]
  if (req.session) args.push('--resume', req.session)
  if (req.model && req.model !== 'default') args.push('--model', req.model)
  if (req.effort) args.push('--effort', req.effort)

  // Tool calls such as wait_subagents can take a long time; the tool list is small enough to send whole.
  const env = cleanEnv({ MCP_TOOL_TIMEOUT: '1900000', MCP_TIMEOUT: '30000', ENABLE_TOOL_SEARCH: 'false', DISABLE_AUTOUPDATER: '1' })
  const exit: Exit = { code: null, stderr: '' }
  const emitted = new Set<string>()
  let finished = false

  // The program's input stays open while it works, so that it can be sent one more message. Each
  // such message is named, and the program says when it takes one up ("started") and when it is
  // done with it ("completed"): in the turn that is running, or as a turn of its own if that one
  // was just ending.
  let pipe: Pipe | undefined
  /** Messages sent and not yet taken up, each with the answer to whoever sent it. */
  const sent = new Map<string, (taken: boolean) => void>()
  /** Messages taken up that the program is still at work on. */
  const working = new Set<string>()
  /** At work on a turn: from a message going in until its result. */
  let busy = true
  let closed = false
  let giveUp: NodeJS.Timeout | undefined
  const close = () => {
    closed = true
    clearTimeout(giveUp)
    if (req.steering) req.steering.deliver = undefined
    for (const answer of sent.values()) answer(false)
    sent.clear()
    pipe?.end()
  }
  /** With its turn over and nothing more to read, the program is let go: closing its input ends it. */
  const settle = () => {
    clearTimeout(giveUp)
    if (closed || busy || working.size) return
    if (!sent.size) return close()
    // A message that went in as the turn ended is taken up next, at once; if it is not, it was not read.
    giveUp = setTimeout(close, TAKE_UP)
  }
  if (req.steering) {
    req.steering.deliver = (input, files) =>
      new Promise<boolean>((resolve) => {
        const uuid = crypto.randomUUID()
        if (closed || !pipe?.write(message(input, files, uuid))) return resolve(false)
        sent.set(uuid, resolve)
      })
  }

  try {
    for await (const line of lines(program, args, { cwd: req.cwd, env, input: message(req.input, req.files), signal: req.signal, open: (opened) => (pipe = opened) }, exit)) {
      let ev: any
      try {
        ev = JSON.parse(line)
      } catch {
        continue
      }
      if (ev.type === 'system' && ev.subtype === 'init' && ev.session_id) {
        yield { type: 'session', id: ev.session_id }
      } else if (ev.type === 'stream_event' && ev.event?.type === 'content_block_delta' && !ev.parent_tool_use_id) {
        const delta = ev.event.delta
        if (delta?.type === 'text_delta' && delta.text) yield { type: 'text_delta', delta: delta.text }
        else if (delta?.type === 'thinking_delta' && delta.thinking) yield { type: 'reasoning_delta', delta: delta.thinking }
      } else if (ev.type === 'assistant' && !ev.parent_tool_use_id && !ev.error) {
        // Each part of a reply (a thought, some text, a tool call) arrives as its own event.
        if (ev.uuid && emitted.has(ev.uuid)) continue
        emitted.add(ev.uuid)
        for (const block of ev.message?.content ?? []) {
          if (block.type === 'text' && block.text?.trim()) yield { type: 'item', item: { type: 'message', role: 'assistant', text: block.text } }
          else if (block.type === 'thinking' && block.thinking?.trim()) yield { type: 'item', item: { type: 'reasoning', summary: block.thinking } }
          else if (block.type === 'tool_use' && block.name === 'WebSearch') yield { type: 'item', item: { type: 'web_search_call', action: { query: block.input?.query } } }
          // Calls to OpenKumi's own tools are recorded where they are carried out (tool-endpoint.ts).
        }
      } else if (ev.type === 'command_lifecycle' && ev.command_uuid) {
        if (ev.state === 'started') {
          busy = true
          working.add(ev.command_uuid)
          sent.get(ev.command_uuid)?.(true)
          sent.delete(ev.command_uuid)
        } else if (ev.state === 'completed') working.delete(ev.command_uuid)
        settle()
      } else if (ev.type === 'result') {
        finished = true
        busy = false
        // What the turn used, said whether it went well or not.
        yield* usedSince(String(ev.session_id ?? ''), !!req.session, ev.modelUsage)
        if (ev.is_error) throw new Error(String(ev.result || ev.errors?.join?.('; ') || ev.subtype || 'Claude Code reported an error').slice(0, 600))
        settle()
      }
    }
  } finally {
    close()
    fs.rmSync(told, { recursive: true, force: true })
  }
  if (req.signal.aborted) return
  if (!finished) throw new Error(`Claude Code stopped unexpectedly: ${lastError(exit, `exit code ${exit.code}`)}`)
}

export const claudeCode: Provider = {
  id: base.id,
  info: () => info,
  sees: { pictures: true, pdfs: true },
  toolPictures: true,
  // Whoever asks while the program is being asked waits for its answer rather than getting the stand-in list.
  models: async () => (await asking, models),
  turn,
  refresh,
  limits,
}
