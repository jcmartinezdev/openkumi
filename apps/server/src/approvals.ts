// What a bot may do with its superpowers, and asking its owner first. The owner decides, for each
// action a superpower has (sending a mail, deleting an event, a task…), whether the bot does it on
// its own, only once they said yes, or never (superpowers.ts keeps the choices). That is held here,
// in the tools themselves, not left to the bot: a tool set to Never is not given to the bot at all,
// and one set to Ask me first does nothing when called but put a card in front of the owner.
//
// The card waits on the bot's conversation (Thread.approvals), with its "Needs you" mark, whether
// the call came from the conversation, a run of an automation or a subagent. Nothing waits on the
// tool: when the owner answers, OpenKumi does what was asked itself, with what the bot gave, and
// tells the bot how it went in a message, which it answers in a turn of its own.
import crypto from 'node:crypto'
import type { Allowance, Approval, ApprovalAnswer, ApprovalCard, Flag, Thread } from '@openkumi/shared'
import * as agent from './agent.ts'
import { getBot } from './bots.ts'
import * as db from './db.ts'
import { actionsOf, allowanceOf, enabledSuperpowers, powerSettings, superpowerName } from './superpowers.ts'
import { track } from './telemetry.ts'
import type { Tool, ToolContext } from './tools.ts'

/** How many things can wait for the owner's yes on one conversation. */
export const MAX_WAITING = 20

/**
 * What a call of one of a superpower's tools would do, worked out before anything is done: which
 * of the superpower's actions it is, what the owner is shown if it has to wait for them, and how
 * to do it. Worked out again when the owner says yes, so what is done is checked as it is then.
 */
export interface Plan {
  /** The actions it is, by id: more than one when it is several at once (an event with people invited to it). */
  actions: string[]
  /** How far the bot may go, when the tool decides that itself (iCloud Mail's sending); otherwise the strictest of its actions'. */
  allowance?: Allowance
  /** Why it waits for the owner, when the tool knows better than its actions' names. */
  why?: string
  /** What it is, in a line, for the bot and the conversation once answered ("Move “Physio” to Fri 4 Dec, 09:00"). */
  what: string
  /** Everything it would do, exactly (the mail as it would go, the calendar by id): what is done once the owner says yes has to be this. */
  key: string
  /** What the owner is shown while it waits. */
  card(): Promise<Omit<ApprovalCard, 'why'>> | Omit<ApprovalCard, 'why'>
  /** Does it, and gives what the bot is told. `approved` when the owner said yes to it. */
  run(how: { approved: boolean }): Promise<string> | string
  /** A mail kept as a draft instead of sent, when the owner chooses that. */
  draft?(): Promise<string>
  /** Puts in what the owner changed before saying yes (a mail's subject and text). */
  edited?(edit: { subject?: string; body?: string }): Record<string, unknown>
}

/** A tool of a superpower whose calls can be actions the owner decides about. */
export interface PlannedTool extends Tool {
  /** The superpower it is of. */
  power: string
  /** Works out what a call would do. Throws, in words the bot can act on, when it cannot be done. */
  plan(args: Record<string, any>, ctx: ToolContext): Promise<Plan>
}

const STRICT: Allowance[] = ['own', 'ask', 'never']
/** The strictest of a few choices: one action that may never be done makes the whole call one. */
export const strictest = (all: Allowance[]): Allowance => all.reduce((a, b) => (STRICT.indexOf(b) > STRICT.indexOf(a) ? b : a), 'own' as Allowance)

/** The names of a superpower's actions, as the owner reads them, in lower case for a sentence. */
const named = (power: string, ids: string[]) => {
  const all = actionsOf(power)
  return ids.map((id) => all.find((a) => a.id === id)?.name.toLowerCase() ?? id).join(' and ')
}

/** Why the owner is asked: what they set, in their words. */
const whyOf = (power: string, ids: string[], bot: string) => `${bot} asks because you set ${named(power, ids)} to “Ask me first” in ${superpowerName(power)}.`

/**
 * A call of a superpower's tool, with the owner's settings held to: done on its own, refused, or
 * put in front of the owner to say yes to.
 */
async function carryOut(tool: PlannedTool, args: Record<string, any>, ctx: ToolContext): Promise<string> {
  const before = JSON.stringify(powerSettings(ctx.bot.id, tool.power))
  const plan = await tool.plan(args, ctx)
  // Worked out while the owner changed the settings: it is not done on how they were.
  if (JSON.stringify(powerSettings(ctx.bot.id, tool.power)) !== before) throw new Error('the user changed how you may use this while you asked. Call it again.')
  const allowance = plan.allowance ?? strictest(plan.actions.map((id) => allowanceOf(ctx.bot.id, tool.power, id)))
  if (allowance === 'never') throw new Error(`the user does not let you ${named(tool.power, plan.actions)} with ${superpowerName(tool.power)}. Do not try another way; tell them if it matters.`)
  if (allowance === 'own') return plan.run({ approved: false })
  const card = await plan.card()
  const approval = request(ctx.thread, {
    power: tool.power,
    powerName: superpowerName(tool.power),
    tool: tool.name,
    args,
    what: plan.what,
    key: fingerprint(plan.key),
    card: { ...card, why: plan.why ?? whyOf(tool.power, plan.actions.filter((id) => allowanceOf(ctx.bot.id, tool.power, id) === 'ask'), ctx.bot.name) } as ApprovalCard,
  })
  const where =
    ctx.thread.kind === 'chat'
      ? 'They see it over the box they write in'
      : 'They see it in your conversation with them; this run does not wait for it, so say in your report that it waits for their OK'
  return (
    `Nothing was done yet: this waits for the user's OK. ${where}, as a card asking “${approval.card.question}”. ` +
    'What they decide, and how it went, comes to you later as a message. Do not ask again, and do not do it another way meanwhile.'
  )
}

/** A superpower's tool as the bot gets it: its calls go through the owner's settings. */
export function guarded(tool: PlannedTool): PlannedTool {
  return { ...tool, run: (args, ctx) => carryOut(tool, args, ctx) }
}

// ---- waiting for the owner

const newId = () => `ap_${crypto.randomBytes(6).toString('base64url')}`
/** A plan's key, kept short. */
const fingerprint = (key: string) => crypto.createHash('sha256').update(key).digest('base64url')

/** As much of a text as is shown beside a bot's name. */
const inALine = (text: string) => (text.length > 80 ? text.slice(0, 79) + '…' : text)

/** Where a call came from, when it was not the conversation itself, in a few words. */
function fromWhere(thread: Thread): string | undefined {
  if (thread.kind === 'chat') return undefined
  if (thread.kind === 'automation') return `the automation “${thread.title}”`
  return `a subagent (“${thread.title}”)`
}

/** Puts something the bot wants to do in front of its owner, on its conversation. */
export function request(from: Thread, wanted: Omit<Approval, 'id' | 'at' | 'from'>): Approval {
  const chat = agent.conversation(from.botId)
  const waiting = chat.approvals ?? []
  if (waiting.length >= MAX_WAITING) throw new Error(`${MAX_WAITING} things already wait for the user's OK. Wait for them to answer those before you ask for more.`)
  const approval: Approval = { ...wanted, id: newId(), at: Date.now(), ...(fromWhere(from) ? { from: fromWhere(from) } : {}) }
  db.markThread(chat.id, { approvals: [...waiting, approval] })
  reflag(chat.id)
  track('approval asked', { superpower: wanted.power })
  return approval
}

/**
 * Keeps the conversation's "Needs you" mark in step with what waits for the owner's yes: the first
 * of it stands beside the bot until nothing waits. What the bot asked with ask_user comes first, and
 * stays; a mark that only says there is something to read gives way to it.
 */
export function reflag(threadId: string) {
  const thread = db.getThread(threadId)
  if (!thread) return
  const first = thread.approvals?.[0]
  const flag = thread.flag
  if (!first) {
    if (flag?.approval) db.markThread(threadId, { flag: null })
    return
  }
  if (flag?.questions?.length || flag?.approval === first.id) return
  const next: Flag = { kind: 'answer', reason: inALine(first.card.question), approval: first.id, item: db.lastTold(threadId), at: Date.now() }
  db.markThread(threadId, { flag: next })
}

/**
 * The conversation is set aside or another one continued (agent.startFresh, resume): what waits for
 * the owner's yes goes along to the one that is current now.
 */
export function carry(fromId: string, toId: string) {
  const from = db.getThread(fromId)
  const to = db.getThread(toId)
  if (!from?.approvals?.length || !to || from.id === to.id) return
  // Taken off first: were the server to stop in between, they would be gone rather than in two places.
  db.markThread(fromId, { approvals: [] })
  db.markThread(toId, { approvals: [...(to.approvals ?? []), ...from.approvals] })
  reflag(toId)
}

/** What the bot is told of the owner's answer. */
function told(answer: ApprovalAnswer, what: string, outcome: string): string {
  if (answer === 'declined') return `[The user said no to what you asked to do: ${what}. Nothing was done. Do not do it another way.]`
  if (answer === 'drafted') return `[The user did not have the mail sent: ${what}. ${outcome}]`
  if (answer === 'failed') return `[The user said yes to what you asked to do: ${what}. But it could not be done: ${outcome}]`
  return `[The user said yes to what you asked to do: ${what}. It was done: ${outcome}]`
}

/** The tools of a bot's superpowers as the bot has them now, to find the one an approval was for. */
let findTool: (botId: string, name: string) => Promise<PlannedTool | undefined> = async () => undefined
/** Set by mcp.ts, which has them. */
export const lookUpWith = (find: typeof findTool) => void (findTool = find)

/** Mails as the owner changed them before saying yes: their text is theirs, so the line saying the bot wrote it is not added again. Only the server makes these. */
export const editedByOwner = new WeakSet<object>()

/**
 * The owner answers something that waits for their yes: does it, keeps a mail as a draft instead,
 * or says no. It stops waiting at once, before anything is done, so it is never done twice, nor
 * carried to another conversation meanwhile. It is worked out again as things are now, and done
 * only if that is still what the card said. Whatever comes of it reaches the bot as a message.
 * `edit` is what they changed in a mail before sending it.
 */
export async function answer(threadId: string, id: string, given: { answer?: unknown; edit?: unknown }): Promise<{ answer: ApprovalAnswer; outcome: string }> {
  const choice = given.answer
  if (choice !== 'allow' && choice !== 'draft' && choice !== 'decline') throw new Error('answer is "allow", "draft" or "decline".')
  const thread = db.getThread(threadId)
  const approval = thread?.approvals?.find((a) => a.id === id)
  if (!thread || !approval) throw new Error('This no longer waits for an answer.')
  const bot = getBot(thread.botId)
  if (!bot) throw new Error('No such bot')
  db.markThread(threadId, { approvals: (thread.approvals ?? []).filter((a) => a.id !== id) })
  reflag(threadId)
  let answer: ApprovalAnswer = 'declined'
  let outcome = ''
  let what = approval.what ?? approval.card.question.replace(/\?$/, '')
  if (choice !== 'decline') {
    // Settings the owner changes while this is worked out (a mail is read again to answer it) stop it.
    const settings = JSON.stringify(powerSettings(bot.id, approval.power))
    try {
      const tool = await findTool(bot.id, approval.tool)
      if (!tool) throw new Error(`${approval.powerName} is not active for ${bot.name} any more, or does not let it do this now.`)
      const signal = AbortSignal.timeout(120_000)
      const ctx: ToolContext = { thread: agent.conversation(bot.id), bot, signal, hurry: new AbortController().signal }
      let plan = await tool.plan(approval.args, ctx)
      // What was asked about is what is done: a change of settings or of the calendar since makes it something else, to be asked about anew.
      if (fingerprint(plan.key) !== approval.key) throw new Error(`It is not the same any more: now it would be “${plan.what}”, or not quite as the card showed. ${bot.name} can ask again.`)
      if (strictest(plan.actions.map((action) => allowanceOf(bot.id, approval.power, action))) === 'never') throw new Error(`You no longer let ${bot.name} do this, in ${approval.powerName}.`)
      if (given.edit && typeof given.edit === 'object' && plan.edited) {
        const edit = given.edit as { subject?: unknown; body?: unknown }
        if (typeof edit.body === 'string' && !edit.body.trim()) throw new Error('The mail you changed has no text.')
        const args = plan.edited({ ...(typeof edit.subject === 'string' ? { subject: edit.subject } : {}), ...(typeof edit.body === 'string' ? { body: edit.body } : {}) })
        // Only a text the owner wrote is theirs: changing the subject alone leaves the bot's text, with its line at the end.
        if (typeof edit.body === 'string') editedByOwner.add(args)
        plan = await tool.plan(args, ctx)
      }
      what = plan.what
      if (JSON.stringify(powerSettings(bot.id, approval.power)) !== settings) throw new Error(`You changed ${approval.powerName}’s settings while this was being done. ${bot.name} can ask again.`)
      // Nor is it done for a superpower switched off meanwhile, its account on its way out.
      if (!enabledSuperpowers(bot.id).includes(approval.power)) throw new Error(`${approval.powerName} was switched off for ${bot.name} meanwhile.`)
      if (choice === 'draft') {
        if (!plan.draft) throw new Error('Only a mail can be kept as a draft.')
        outcome = await plan.draft()
        answer = 'drafted'
      } else {
        outcome = await plan.run({ approved: true })
        answer = 'allowed'
      }
    } catch (e: any) {
      answer = 'failed'
      outcome = String(e?.message ?? e).split('\n')[0].slice(0, 400)
    }
  }
  track('approval answered', { superpower: approval.power, answer })
  agent.postMessage(
    agent.conversation(bot.id).id,
    { source: 'user', text: told(answer, what, outcome), approval: { answer, what, powerName: approval.powerName, ...(outcome ? { outcome: outcome.slice(0, 300) } : {}) } },
    { always: true },
  )
  return { answer, outcome }
}
