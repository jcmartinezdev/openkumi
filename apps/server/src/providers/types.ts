import type { Attachment, Effort, ItemData, ModelInfo, ProviderInfo, ProviderLimits } from '@openkumi/shared'
import type { Shown } from '../attachments.ts'
import * as db from '../db.ts'
import { failed } from '../telemetry.ts'

export interface ToolSpec {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export interface ModelRequest {
  model: string
  instructions: string
  /** The conversation so far, already ordered so every function_call is followed by its output. */
  items: ItemData[]
  tools: ToolSpec[]
  effort: Effort
  webSearch: boolean
  sessionId: string
  signal: AbortSignal
  /** The files of a message that the model can be shown, read from the bot's workspace. Missing when nothing is to be shown. */
  show?(attachments: Attachment[]): Shown[]
}

/**
 * One turn for an engine: a program such as Claude Code or Codex that keeps the conversation and
 * runs the model-and-tools loop itself. OpenKumi gives it the bot's instructions, what was said
 * since it last ran, and an address where it finds the bot's tools.
 */
export interface TurnRequest {
  botId: string
  /** "default" leaves the choice to the engine. */
  model: string
  instructions: string
  /** What the user (or a subagent's report) said since the engine last ran. */
  input: string
  /** Files that came with it, for the engine to show its model: only kinds it said it takes (`sees`). */
  files: Shown[]
  /** The engine's own conversation to continue, or null to start a new one. */
  session: string | null
  /** The bot's workspace, used as the working folder. */
  cwd: string
  /** OpenKumi's tools for this turn, served as an MCP server at this address. Empty for a turn with no tools. */
  toolsUrl: string
  effort: Effort
  webSearch: boolean
  signal: AbortSignal
  /** Where the engine says how it can be given one more message as it works. Missing for a turn nobody will add to. */
  steering?: Steering
  /** It may make pictures with a tool of its own, where its engine can (`Provider.pictures`): a bot's turn that does more than pass work on. */
  pictures?: boolean
}

/**
 * A way to hand an engine one more message while its turn is running. An engine that can take one
 * sets `deliver` for as long as it can; it resolves to false when the engine would not take it.
 */
export interface Steering {
  deliver?: (input: string, files: Shown[]) => Promise<boolean>
}

export type ModelEvent =
  | { type: 'text_delta'; delta: string }
  | { type: 'reasoning_delta'; delta: string }
  /** A finished output item, to be stored in the thread. */
  | { type: 'item'; item: ItemData }
  /** Engines only: the id of the engine's conversation, to continue it on the next turn. */
  | { type: 'session'; id: string }
  /**
   * How many tokens a model was sent and wrote, as whatever runs it reports: `input` is all it was
   * sent, of which `cached` was read from a cache. `model` is the name the engine has for the
   * model it used, or '' where the model is the one that was asked for. `cost` is what that would
   * cost at the API's list prices, in dollars, where whatever runs the model says so itself.
   */
  | { type: 'usage'; model: string; input: number; cached: number; output: number; cost?: number }
  /**
   * Engines only: a picture the engine's own tool made, at `path` on disk, for the bot to keep in its
   * workspace and show its owner. The file is the engine's, and may be gone once the event is handled.
   */
  | { type: 'picture'; path: string }

/**
 * Thrown by an engine that confirms its session (`confirmsSession`) when the conversation it was
 * asked to carry on is gone, or is not this bot's: the turn starts a new one from what was said.
 */
export class SessionLost extends Error {}

/** What a provider's models can be shown with a message, besides text. Files of other kinds are only named. */
export interface Sees {
  pictures?: boolean
  pdfs?: boolean
}

/** A provider either answers one model request at a time (`stream`) or runs whole turns itself (`turn`). */
export interface Provider {
  id: string
  info(): ProviderInfo
  /** The models it offers, its default first. */
  models(): Promise<ModelInfo[]>
  /** What it can show its models of the files the user attaches. */
  sees?: Sees
  /** Its engine shows its model the pictures OpenKumi's tools give back (MCP image content): tried with each, where it is set. */
  toolPictures?: boolean
  /** Its engine makes pictures with a tool of its own, which come as `picture` events. */
  pictures?: boolean
  /**
   * Its engine sends the `session` event only once it has taken the turn's message, when carrying a
   * conversation on too. A turn that fails before that leaves the conversation, and what it has been
   * told, as they were; only `SessionLost` starts a new one.
   */
  confirmsSession?: boolean
  stream?(req: ModelRequest): AsyncGenerator<ModelEvent>
  turn?(req: TurnRequest): AsyncGenerator<ModelEvent>
  /** Looks again at whether the provider is usable (for ones that depend on a program being installed). */
  refresh?(): Promise<void>
  /**
   * The limits of the plan it is signed in with, as its program reports them, for a provider that
   * has a way to ask. Nothing goes to a model for it. Rejects when the program could not be asked.
   */
  limits?(): Promise<Pick<ProviderLimits, 'plan' | 'limits' | 'note'>>
}

const count = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n) : 0)

/** Where a model's count stood in an engine's conversation. `cost` is in dollars, for a program that says it. */
interface Counted {
  input: number
  cached: number
  output: number
  cost?: number
}

/**
 * What each model had used in each engine conversation when it was last heard of, to tell what a
 * turn added. Kept in the database too (db.ts), so that a conversation carried on after the
 * server was started again is counted from where it stood.
 */
const heard = new Map<string, Record<string, Counted>>()

/**
 * The token use of a turn of Claude Code, or of a program that reports as it does: `modelUsage`
 * in the result, by model, with what it would cost at the API's prices when the program says so.
 * The program counts for the whole conversation, from before this turn too, so what the turn used
 * is what was added since the conversation was last heard of. One that OpenKumi has never heard a
 * count for (it was begun before counts were kept) has nothing to go by: its first turn back is
 * not counted.
 */
export function usedSince(session: string, resumed: boolean, modelUsage: unknown): Extract<ModelEvent, { type: 'usage' }>[] {
  if (!session || !modelUsage || typeof modelUsage !== 'object') return []
  let before = heard.get(session)
  // A database that cannot be read or written must not fail a turn that is over: the count goes on from memory.
  if (!before) {
    try {
      before = db.getCounted<Record<string, Counted>>(session) ?? undefined
    } catch (e) {
      failed(e, 'background')
    }
  }
  const now: Record<string, Counted> = {}
  for (const [name, u] of Object.entries(modelUsage as Record<string, any>)) {
    const cached = count(u?.cacheReadInputTokens)
    // Named as Anthropic names the model, where the program says: the name it goes by at a cloud provider can hold an account's number.
    const model = typeof u?.canonicalModel === 'string' && u.canonicalModel ? u.canonicalModel : name
    const sum = (now[model] ??= { input: 0, cached: 0, output: 0 })
    sum.input += count(u?.inputTokens) + cached + count(u?.cacheCreationInputTokens)
    sum.cached += cached
    sum.output += count(u?.outputTokens)
    if (typeof u?.costUSD === 'number' && Number.isFinite(u.costUSD) && u.costUSD >= 0) sum.cost = (sum.cost ?? 0) + u.costUSD
  }
  heard.set(session, now)
  if (heard.size > 500) heard.delete(heard.keys().next().value!)
  try {
    db.setCounted(session, now)
  } catch (e) {
    failed(e, 'background')
  }
  if (resumed && !before) return []
  const events: Extract<ModelEvent, { type: 'usage' }>[] = []
  for (const [model, total] of Object.entries(now)) {
    const was = before?.[model] ?? { input: 0, cached: 0, output: 0 }
    // A count that went down is one that started over (an older version of the program counts each turn by itself).
    const fresh = total.input < was.input || total.output < was.output
    const used = fresh ? { input: total.input, cached: total.cached, output: total.output } : { input: total.input - was.input, cached: Math.max(0, total.cached - was.cached), output: total.output - was.output }
    const cost = total.cost === undefined ? undefined : Math.max(0, total.cost - (fresh ? 0 : (was.cost ?? 0)))
    if (used.input || used.output) events.push({ type: 'usage', model, ...used, ...(cost === undefined ? {} : { cost }) })
  }
  return events
}

/** Parses a fetch Response body as server-sent events, yielding each JSON `data:` payload. */
export async function* sse(res: Response): AsyncGenerator<any> {
  const decoder = new TextDecoder()
  let buf = ''
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    buf += decoder.decode(chunk, { stream: true }).replace(/\r\n/g, '\n')
    let end: number
    while ((end = buf.indexOf('\n\n')) !== -1) {
      const block = buf.slice(0, end)
      buf = buf.slice(end + 2)
      const data = block
        .split('\n')
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trimStart())
        .join('\n')
      if (!data || data === '[DONE]') continue
      try {
        yield JSON.parse(data)
      } catch {
        // Ignore keep-alives and malformed frames.
      }
    }
  }
}

export async function errorText(res: Response): Promise<string> {
  const body = await res.text().catch(() => '')
  try {
    const j = JSON.parse(body)
    const msg = j.detail ?? j.error?.message ?? j.message ?? j.error
    if (msg) return typeof msg === 'string' ? msg : JSON.stringify(msg)
  } catch {
    // Not JSON; fall through to the raw body.
  }
  return body.slice(0, 500) || res.statusText
}

const LEVELS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const
/** The reasoning levels among these names that OpenKumi knows, lightest first. */
export function efforts(names: unknown[]): NonNullable<ModelInfo['efforts']> {
  return LEVELS.filter((level) => names.includes(level))
}

/** A model that is known by its id alone. */
export const plainModel = (id: string): ModelInfo => ({ id, name: id })
