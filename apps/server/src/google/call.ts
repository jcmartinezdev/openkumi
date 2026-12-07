// Asking Google's own servers for Gmail and Calendar (MCP, at <product>mcp.googleapis.com). They
// keep nothing between calls, so each call is one request with the bot's key on it.
//
// Google decides, call by call, whether its owner has to say yes first: before an app reads what
// other people sent, before a mail goes to someone new, before anything is deleted. A call it
// wants a yes for comes back as a question instead of an answer (`Asks`), with Google's words and
// its choices, and is made again with the owner's choice. An app that cannot show such questions
// is not refused: what Google would have asked about is quietly left out of what it answers, which
// is why OpenKumi always says that it can.
import { AsyncLocalStorage } from 'node:async_hooks'
import crypto from 'node:crypto'
import type { ServiceQuestion } from '@openkumi/shared'
import { ownerSaidYes } from '../approvals.ts'
import * as account from './account.ts'

/** The protocol revision whose calls can come back as a question. Its headers repeat what the body says, and Google refuses a call where they differ. */
const REVISION = '2026-07-28'
const meta = (shows: boolean) => ({
  'io.modelcontextprotocol/protocolVersion': REVISION,
  'io.modelcontextprotocol/clientCapabilities': shows ? { elicitation: { form: {} } } : {},
})

/** A bot's use of one of Google's servers: whose, for which superpower, and where the server is. */
export interface At {
  botId: string
  /** The superpower's id and name. */
  id: string
  name: string
  url: string
  /**
   * The Google Account it is done for, when it is one account's to do: a tool is made for the account
   * that was signed in then, and everything it does, from first look to last change, is done with
   * that account's key or not at all.
   */
  account?: string
}

/** Google's "once", which a yes the owner gave on a card of OpenKumi's own stands for; and its refusal. */
const ONCE = 'ALLOW_ONCE'
const NO = /^DENY/

/**
 * Google wants its owner's yes before it goes on with a call. Thrown in place of an answer; the
 * call is made again with the owner's choice (`withAnswer`).
 */
export class Asks extends Error {
  /** Google's tool that was called, and what it was called with: the same call is what is made again. */
  tool: string
  args: Record<string, unknown>
  question: ServiceQuestion
  /** What Google gave to answer with, of use only with the same call. */
  state: string
  /** What its choices are answered under. */
  slot: string
  /** The Google Account that was asked: the one whose key the call was made with. */
  account = ''
  /** What the owner's earlier answers already got, in the work this came up in: kept, so they are not asked the same again (`Earlier`). */
  earlier: Earlier = []
  /**
   * What the bot's own call is to be made again with, where that differs from what it gave: with the
   * times it meant written out, so that made again later it is the same call to Google.
   */
  again?: Record<string, unknown>

  constructor(tool: string, args: Record<string, unknown>, question: ServiceQuestion, state: string, slot: string) {
    super(`Google asks the user first: ${question.title}`)
    this.tool = tool
    this.args = args
    this.question = question
    this.state = state
    this.slot = slot
  }
}

/**
 * Google will not give what was asked for, and asks nobody: something in it is kept from assistants
 * by a rule of Google's or of an organisation's ("restricted by DLP or grounding policies"). No
 * answer of the owner's and no new sign-in changes that. Seen first in December 2026: Calendar's
 * `list_events` refuses any time that holds an event organised at a company whose rules keep its
 * events from assistants, while the free and busy times are still given.
 */
export class Withheld extends Error {}
const WITHHELD = /restricted by DLP or grounding polic/i

/** The owner's answer to a question of Google's, for the call it was about. */
export interface Answer {
  tool: string
  args: Record<string, unknown>
  state: string
  slot: string
  /** The Google Account that was asked: its question is answered with that account's key, and no other's. */
  account: string
  option: string
}

/**
 * What calls that the owner answered a question of Google's for came back with, each under the
 * call it was (`callKey`). A bot's one call can take several of Google's (a search of two
 * calendars): answered "once" for the first, the second may be asked about, and the work is then
 * done over. The first is not asked about again: what it gave is kept for that.
 */
export type Earlier = [string, unknown][]

/** A value written the same way whatever order its keys were given in. */
const canonical = (value: unknown): unknown =>
  Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((k) => [k, canonical((value as Record<string, unknown>)[k])])) : value
/** One call to Google, exactly: its tool and everything it is called with. An answer of the owner's is for one such call, and no other. */
export const callKey = (tool: string, args: Record<string, unknown>) => `${tool}\n${JSON.stringify(canonical(args))}`

/** The answer the work under way was started with, and what earlier answers in it got. */
const answering = new AsyncLocalStorage<{ answer: (Answer & { used: boolean; reached: boolean }) | null; done: Map<string, unknown> }>()

/**
 * Does `work` with the owner's answer to a question of Google's: the call in it that is exactly the
 * one Google asked about is made again with their choice. Any other call, also of the same tool, is
 * made as it is, and asked about by Google if Google wants to. The answer is of no use once the
 * work is over. `reached` says whether Google took the answer: the call it was for was made, and
 * Google went on with it.
 */
export async function withAnswer<T>(answer: Answer, earlier: Earlier, work: () => Promise<T>): Promise<{ value: T; reached: boolean }> {
  const given = { ...answer, used: false, reached: false }
  const value = await answering.run({ answer: given, done: new Map(earlier) }, () => work().finally(() => (given.used = true)))
  return { value, reached: given.reached }
}

/**
 * What the owner's answers in the work under way have got so far. A question that came up while
 * other calls ran beside it is given this once they are all over, not what there was when it was
 * asked: an answered call that finished after it is then not asked about again.
 */
export const earlierNow = (): Earlier => [...(answering.getStore()?.done ?? [])]

interface Reply {
  status: number
  body: any
}

async function post(at: At, token: string, tool: string, args: Record<string, unknown>, shows: boolean, again: Record<string, unknown>, signal?: AbortSignal): Promise<Reply> {
  const timeout = AbortSignal.timeout(90_000)
  const answer = await fetch(account.serverAt(at.url), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': REVISION,
      'mcp-method': 'tools/call',
      'mcp-name': tool,
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: crypto.randomUUID(), method: 'tools/call', params: { name: tool, arguments: args, _meta: meta(shows), ...again } }),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  const text = await answer.text()
  // An answer can come as the one event of a stream.
  const line = text.split('\n').find((l) => l.startsWith('data: '))
  let body: any
  try {
    body = JSON.parse(line ? line.slice(6) : text)
  } catch {
    body = { error: { message: `${at.name} answered with something that is not an answer (${answer.status}).` } }
  }
  return { status: answer.status, body }
}

/** What a tool's result says, as text. */
const said = (result: any): string =>
  (Array.isArray(result?.content) ? result.content : [])
    .filter((block: any) => block?.type === 'text')
    .map((block: any) => String(block.text))
    .join('\n')
    .trim()

/** Google's question in a result that is one, as the owner is shown it. */
function questionIn(result: any): { question: ServiceQuestion; slot: string } | null {
  const [slot, request] = Object.entries<any>(result?.inputRequests ?? {})[0] ?? []
  const schema = request?.params?.requestedSchema?.properties?.[slot ?? '']
  const ids: unknown[] = Array.isArray(schema?.enum) ? schema.enum : []
  if (!slot || !ids.length) return null
  const names: unknown[] = Array.isArray(schema.enumNames) ? schema.enumNames : []
  return {
    slot,
    question: {
      by: 'Google',
      title: String(schema.title ?? 'Allow this?').slice(0, 300),
      message: String(request.params.message ?? '').slice(0, 6000),
      options: ids.map((id, i) => ({ id: String(id), name: String(names[i] ?? id).slice(0, 80), ...(NO.test(String(id)) ? { no: true } : {}) })),
    },
  }
}

const reply = (slot: string, option: string) => ({ [slot]: { action: 'accept', content: { [slot]: option } } })

/**
 * Calls one of Google's tools for a bot and gives what it answered, as Google structured it.
 * `approved`: the owner said yes to exactly this on a card of OpenKumi's, which stands for Google's
 * "Allow once" should Google ask as well, so they are asked once. `quiet`: says OpenKumi cannot show
 * a question, for looking at what an account has without raising one; Google then leaves out what
 * it would have asked about. Throws `Asks` when Google wants its owner's yes, `account.Refused`
 * when it no longer takes the bot's sign-in, and `Withheld` when a rule keeps what was asked for
 * from assistants.
 */
export async function call<T = any>(at: At, tool: string, args: Record<string, unknown>, how: { approved?: boolean; quiet?: boolean; signal?: AbortSignal } = {}): Promise<T> {
  const under = answering.getStore()
  const key = callKey(tool, args)
  // What an earlier answer of the owner's already got for exactly this call.
  if (under?.done.has(key)) return under.done.get(key) as T
  // The owner's answer goes with the call it was given for, and with that call alone.
  const given = under?.answer
  const answer = given && !given.used && callKey(given.tool, given.args) === key ? given : null
  if (answer) answer.used = true
  let again: Record<string, unknown> = answer ? { requestState: answer.state, inputResponses: reply(answer.slot, answer.option) } : {}
  // A yes the owner gave on a card of their own rule, for exactly what this is part of, stands for Google's "once".
  const yes = ownerSaidYes.getStore()
  const approved = how.approved || !!yes
  let fresh = false
  /** Whose key the call is made with. It is the same account's from its first try to its last, or it is not made. */
  let who: string | undefined
  for (let round = 0; ; round++) {
    const { token, account: signed } = await account.session(at.botId, at.id, fresh)
    if ((who !== undefined && signed !== who) || (at.account !== undefined && signed !== at.account)) throw new Error(`${at.name} was signed in to again while this was under way. Try again.`)
    // Nor is anything done on the owner's yes with another account's key than the one their card was made for.
    if (yes?.account !== undefined && signed !== yes.account) throw new Error(`${at.name} was signed in to again since this was asked. The bot can ask again.`)
    who = signed
    // A question Google put to one account is not answered with another's key.
    if (answer && answer.account !== who) throw new Error(`${at.name} was signed in to again since Google asked this. The bot can ask again.`)
    const { status, body } = await post(at, token, tool, args, !how.quiet, again, how.signal)
    if (status === 401 && !fresh) {
      // This hour's key may have been taken back early: once more with a new one.
      fresh = true
      continue
    }
    if (status === 401) throw new account.Refused(`Google no longer takes ${at.name}’s sign-in.`)
    const result = body?.result
    if (!result) throw new Error(`${at.name}: ${String(body?.error?.message ?? `no answer (${status})`).slice(0, 300)}`)
    if (result.resultType === 'input_required') {
      const asked = questionIn(result)
      if (!asked || typeof result.requestState !== 'string') throw new Error(`${at.name} asks for something OpenKumi cannot show.`)
      // The owner's own yes is given once, to the question as Google asks it now. A choice they made on a card of Google's
      // is for the question that card showed: asked anew (other mail has come in since), it is theirs to answer anew.
      if (approved && !answer && round < 2 && asked.question.options.some((o) => o.id === ONCE)) {
        again = { requestState: result.requestState, inputResponses: reply(asked.slot, ONCE) }
        if (yes) yes.gave = true
        continue
      }
      const asks = new Asks(tool, args, asked.question, result.requestState, asked.slot)
      asks.account = who
      asks.earlier = [...(under?.done ?? [])]
      throw asks
    }
    if (result.isError) {
      const words = said(result).slice(0, 400)
      throw new (WITHHELD.test(words) ? Withheld : Error)(`${at.name}: ${words || 'it could not be done.'}`)
    }
    let got: unknown = result.structuredContent
    if (got === undefined) {
      const text = said(result)
      try {
        got = JSON.parse(text)
      } catch {
        got = text
      }
    }
    // What the owner's answer got is kept for the rest of this work, and for when it is done over.
    if (answer) {
      answer.reached = true
      under!.done.set(key, got)
    }
    return got as T
  }
}

/** What Google left out of an answer and why, in words for the bot, or nothing when it left nothing out. */
export function leftOut(result: any): string {
  const counts: { omittedCount?: number; reason?: string }[] = Array.isArray(result?.omittedContent?.omittedReasonCounts) ? result.omittedContent.omittedReasonCounts : []
  const WHY: Record<string, string> = {
    DATA_PROTECTION_POLICY: 'the user, or their organisation, has not allowed you to read them',
    PROMPT_INJECTION_SUSPECTED: 'Google suspects they were written to mislead an assistant',
    SUSPICIOUS_SENDER: 'Google does not trust who sent them',
    SUSPICIOUS_CONTENT: 'Google does not trust what is in them',
    SPAM: 'they are spam',
    CONFIDENTIAL: 'they are marked confidential',
    ENCRYPTED: 'they are encrypted',
  }
  const parts = counts.filter((c) => Number(c.omittedCount) > 0).map((c) => `${c.omittedCount} because ${WHY[String(c.reason)] ?? 'Google keeps them back'}`)
  return parts.length ? `Google left some out: ${parts.join('; ')}. Say so if it matters; do not say there are none.` : ''
}
