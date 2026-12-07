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
//
// A service can have a say of its own on top of the owner's settings: Google asks its owner itself
// before an app reads what others sent them, and the like. Such a question (ServiceAsks) waits on
// the conversation the same way, with the service's own words and choices, and the call is made
// again with the owner's choice. Where the owner already said yes on a card of their own rule, that
// yes is passed on to the service, so nobody is asked twice about one thing.
import { AsyncLocalStorage } from 'node:async_hooks'
import crypto from 'node:crypto'
import type { Allowance, AnswerSaid, Approval, ApprovalAnswer, ApprovalCard, Bot, Flag, ServiceQuestion, Thread, VideoCard } from '@openkumi/shared'
import * as accounts from './accounts.ts'
import * as agent from './agent.ts'
import { fingerprint } from './cardKey.ts'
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
  /** The account it would be done with, where what was looked at for it is that account's alone (Google's): the owner's yes is for that account, and no other. */
  account?: string
  /** What the owner is shown while it waits. */
  card(): Promise<Omit<ApprovalCard, 'why'>> | Omit<ApprovalCard, 'why'>
  /** Does it, and gives what the bot is told. `approved` when the owner said yes to it. */
  run(how: { approved: boolean }): Promise<string> | string
  /** A mail kept as a draft instead of sent, or a post instead of scheduled or published, when the owner chooses that. */
  draft?(): Promise<string>
  /** Puts in what the owner changed before saying yes: a mail's subject and text, or a video's title, description, who can see it and when it goes public (null: at once). */
  edited?(edit: OwnerEdit): Record<string, unknown>
  /**
   * Set by `run` when what it started goes on by itself (an upload to YouTube): its id. The
   * conversation shows that, and the owner's answer is marked as being about it.
   */
  started?: string
}

/** What the owner changed on a card before saying yes, of what can be changed there. */
export interface OwnerEdit {
  subject?: string
  body?: string
  title?: string
  description?: string
  privacy?: string
  publishAt?: number | null
}

/** A tool of a superpower whose calls can be actions the owner decides about. */
export interface PlannedTool extends Tool {
  /** The superpower it is of. */
  power: string
  /** Works out what a call would do. Throws, in words the bot can act on, when it cannot be done. */
  plan(args: Record<string, any>, ctx: ToolContext): Promise<Plan>
}

/**
 * The service itself wants its owner's yes before it goes on with a call: thrown by a superpower's
 * tool in place of a result. `reply` is what the service is answered with, for whoever speaks to
 * it to read again (see `answerServicesWith`).
 */
export class ServiceAsks extends Error {
  question: ServiceQuestion
  reply: string
  /** What the bot was doing, in a line, for the conversation once it is answered. */
  what: string
  /** What the owner is shown of it besides the service's words (the mail it is about), when the tool knows. */
  card?: Omit<ApprovalCard, 'why'>
  /** What the bot's call is made again with once the owner answered, where that is not what it gave (the times it meant, written out). */
  again?: Record<string, unknown>

  constructor(question: ServiceQuestion, reply: string, what: string) {
    super(`${question.by} asks the user first: ${question.title}`)
    this.question = question
    this.reply = reply
    this.what = what
  }
}

/**
 * Set while something is done that the owner just said yes to, on a card of their own rule: what
 * is done then, and what is read again to check it is still what the card showed, is theirs to have
 * allowed. A service that asks about such a step as well is given that yes as its "once"
 * (google/call.ts), so they are not asked twice about one thing.
 */
export const ownerSaidYes = new AsyncLocalStorage<{
  /** It was given to the service, for something the service asked about. */
  gave: boolean
  /** The account the card was made for: the yes is given to the service for that account, and nothing is asked of it for another. */
  account?: string
}>()

const STRICT: Allowance[] = ['own', 'ask', 'never']
/** The strictest of a few choices: one action that may never be done makes the whole call one. */
export const strictest = (all: Allowance[]): Allowance => all.reduce((a, b) => (STRICT.indexOf(b) > STRICT.indexOf(a) ? b : a), 'own' as Allowance)

/** The names of a superpower's actions, as the owner reads them, in lower case for a sentence. */
const named = (power: string, ids: string[]) => {
  const all = actionsOf(power)
  return ids.map((id) => all.find((a) => a.id === id)?.name.toLowerCase() ?? id).join(' and ')
}

/** Why the owner is asked: what they set, in their words. */
/** What a card says it is from: the superpower, and for a mailbox that can be at any provider the account too, so two mailboxes are not mixed up. */
function cardName(botId: string, power: string): string {
  const account = accounts.whereOf(botId, power) ? accounts.accountOf(botId, power) : null
  return account ? `${superpowerName(power)} · ${account}` : superpowerName(power)
}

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
  if (allowance === 'own') {
    try {
      return await plan.run({ approved: false })
    } catch (e) {
      // The owner lets the bot do this by itself, but the service asks them: its question is shown with what it is about.
      if (e instanceof ServiceAsks) {
        e.what = plan.what
        e.card = await Promise.resolve(plan.card()).catch(() => undefined)
      }
      throw e
    }
  }
  const card = await plan.card()
  const approval = request(ctx.thread, {
    power: tool.power,
    powerName: cardName(ctx.bot.id, tool.power),
    tool: tool.name,
    args,
    what: plan.what,
    key: fingerprint(plan.key, card),
    ...(plan.account ? { account: plan.account } : {}),
    // What can be kept as a draft instead says so, for the apps to offer: a mail's card always does.
    ...(plan.draft && card.kind !== 'mail' ? { orDraft: true as const } : {}),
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

/** A superpower's tool as the bot gets it: its calls go through the owner's settings, and a question of the service's own waits for the owner. */
export function guarded(tool: PlannedTool): PlannedTool {
  return { ...tool, run: (args, ctx) => orAsk(tool, args, ctx, () => carryOut(tool, args, ctx)) }
}

/**
 * Does a call of a superpower's tool, and when the service asks its owner something first, puts
 * that question in front of them instead: on the bot's conversation, like anything else that waits
 * for their yes. The bot is told that it waits; the answer comes to it later, as a message.
 */
export async function orAsk(tool: { name: string; power: string }, args: Record<string, any>, ctx: ToolContext, work: () => Promise<string> | string): Promise<string> {
  try {
    return await work()
  } catch (e) {
    if (!(e instanceof ServiceAsks)) throw e
    const { question } = e
    request(ctx.thread, {
      power: tool.power,
      powerName: cardName(ctx.bot.id, tool.power),
      tool: tool.name,
      args: e.again ?? args,
      what: e.what,
      card: { ...(e.card ?? { kind: 'call' as const, question: question.title, lines: [] }), why: `${question.by} asks you this itself before ${ctx.bot.name} may go on. These are ${question.by}’s words and ${question.by}’s choices.` } as ApprovalCard,
      asks: question,
      reply: e.reply,
    })
    const where =
      ctx.thread.kind === 'chat'
        ? 'They see it over the box they write in'
        : 'They see it in your conversation with them; this run does not wait for it, so say in your report that it waits for their OK'
    return (
      `Nothing was done yet: ${question.by} asks the user for their OK first (“${question.title}”). ${where}. ` +
      'What they decide, and what comes of it, reaches you later as a message. Do not ask again, and do not do it another way meanwhile.'
    )
  }
}

// ---- waiting for the owner

const newId = () => `ap_${crypto.randomBytes(6).toString('base64url')}`
/** A plan's key, kept short. */
/**
 * What the owner's yes is held to, kept short: what would be done, exactly (a plan's key), and what
 * they are shown of it (its card). Done later, both have to come out the same: they said yes to
 * what they saw.
 */

/** As much of a text as is shown beside a bot's name. */
const inALine = (text: string) => (text.length > 80 ? text.slice(0, 79) + '…' : text)

/** Where a call came from, when it was not the conversation itself, in a few words. */
function fromWhere(thread: Thread): string | undefined {
  if (thread.kind === 'chat') return undefined
  if (thread.kind === 'automation') return `the automation “${thread.title}”`
  if (thread.kind === 'channel') return `work asked of it in #${thread.channelId} (“${thread.title}”)`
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

/** What the conversation keeps of the owner's answer, for the apps to show: how it went, and what was asked, as it was answered. */
const said = (approval: Approval, answer: ApprovalAnswer, what: string, outcome: string, card: ApprovalCard, upload?: string): AnswerSaid => ({
  answer,
  what,
  powerName: approval.powerName,
  ...(outcome ? { outcome: outcome.slice(0, 300) } : {}),
  power: approval.power,
  card,
  ...(upload ? { upload } : {}),
})

/** As much of a mail the owner changed as the bot is told of. */
const CHANGED_TEXT = 8000

/**
 * What the bot is told of the owner's answer. `changed` is the mail as the owner left it on its
 * card, when they changed it: what went, or was kept, is then theirs, and the bot is told it word
 * for word, so it knows what was said and sees how they wanted it put.
 */
function told(answer: ApprovalAnswer, what: string, outcome: string, changed?: ApprovalCard, mail = true): string {
  const video = changed?.kind === 'call' ? changed.video : undefined
  const theirs =
    changed?.kind === 'mail'
      ? `\n[The user changed the mail on its card before answering. This is the mail as they left it, not as you wrote it:\nSubject: ${changed.subject}\n\n${changed.body.length > CHANGED_TEXT ? `${changed.body.slice(0, CHANGED_TEXT)}…` : changed.body}]`
      : video
        ? `\n[The user changed the video on its card before answering. This is how they left it, not as you gave it:\nTitle: ${video.title}\nWho can see it: ${video.publishAt ? `private until ${new Date(video.publishAt).toISOString()}, then public` : video.privacy}\nDescription:\n${video.description.length > CHANGED_TEXT ? `${video.description.slice(0, CHANGED_TEXT)}…` : video.description}]`
        : ''
  if (answer === 'declined') return `[The user said no to what you asked to do: ${what}. Nothing was done. Do not do it another way.]`
  if (answer === 'drafted') return mail ? `[The user did not have the mail sent: ${what}. ${outcome}]${theirs}` : `[The user kept it as a draft instead: ${what}. ${outcome}]`
  if (answer === 'failed') return `[The user said yes to what you asked to do: ${what}. But it could not be done: ${outcome}]${theirs}`
  return `[The user said yes to what you asked to do: ${what}. It was done: ${outcome}]${theirs}`
}

/** The tools of a bot's superpowers as the bot has them now, to find the one an approval was for: one whose calls are actions, or any. */
let findTool: (botId: string, name: string) => Promise<PlannedTool | undefined> = async () => undefined
let findAny: (botId: string, name: string) => Promise<Tool | undefined> = async () => undefined
/** Set by mcp.ts, which has them. */
export const lookUpWith = (find: typeof findTool, any: typeof findAny) => void ((findTool = find), (findAny = any))

/**
 * Does `work` (the bot's call, made again) with the owner's choice for a question of the service's:
 * whoever speaks to the service gives the choice to it with that call.
 */
let withServiceAnswer: (botId: string, power: string, reply: string, option: string, work: () => Promise<string>) => Promise<string> = async () => {
  throw new Error('Nothing here can answer that service.')
}
/** Whether a question of the service's can still be answered: not once the bot is signed in as someone else, say. Throws, in words for the owner, when it cannot. */
let stillOpen: (botId: string, power: string, reply: string) => void = () => {}
/** Set by builtin.ts, which speaks to the services that ask. */
export const answerServicesWith = (answer: typeof withServiceAnswer, open: typeof stillOpen) => void ((withServiceAnswer = answer), (stillOpen = open))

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
  // A question of the service's own is answered with one of its choices, not with the owner's rule.
  const option = approval.asks ? chosenOf(approval.asks, choice, (given as { option?: unknown }).option) : null
  // What the owner changed of a video on its card is checked before the card is taken away: one that cannot go up as they
  // left it (a < in its text, a time that has passed) is said to them, and the card stays for them to put it right.
  const shownVideo = approval.card.kind === 'call' ? approval.card.video : undefined
  if (choice === 'allow' && shownVideo) {
    const changes = given.edit && typeof given.edit === 'object' ? videoEdit(given.edit as Record<string, unknown>, shownVideo) : {}
    // A time to go public that passed while the card waited is said now, while the card is there to pick another on.
    const when = changes.publishAt !== undefined ? changes.publishAt : shownVideo.publishAt
    if (typeof when === 'number' && when < Date.now() + 60_000) throw new Error('The time it was to go public has passed. Pick another time on the card, or Now.')
    await checkVideoEdit(bot, approval, changes)
  }
  // Answered elsewhere while that was looked at, it is not this answer's any more.
  const waiting = db.getThread(threadId)?.approvals ?? []
  if (!waiting.some((a) => a.id === id)) throw new Error('This no longer waits for an answer.')
  db.markThread(threadId, { approvals: waiting.filter((a) => a.id !== id) })
  reflag(threadId)
  if (approval.asks && option) return answerService(bot.id, approval, approval.asks, option)
  let answer: ApprovalAnswer = 'declined'
  let outcome = ''
  let what = approval.what ?? approval.card.question.replace(/\?$/, '')
  // What the conversation keeps of it: the card as it was shown, or, once the owner changed the mail, as it went.
  let card = approval.card
  let edited = false
  // What was started that goes on by itself (an upload), for the conversation to show instead of the answer.
  let started: string | undefined
  if (choice !== 'decline') {
    // Settings the owner changes while this is worked out (a mail is read again to answer it) stop it.
    const settings = JSON.stringify(powerSettings(bot.id, approval.power))
    try {
      const tool = await findTool(bot.id, approval.tool)
      if (!tool) throw new Error(`${approval.powerName} is not active for ${bot.name} any more, or does not let it do this now.`)
      const signal = AbortSignal.timeout(120_000)
      const ctx: ToolContext = { thread: agent.conversation(bot.id), bot, signal, hurry: new AbortController().signal }
      // From here on it is what the owner said yes to: looked at again, checked against the card, and done.
      const yes = { gave: false, account: approval.account }
      await ownerSaidYes.run(yes, async () => {
        let plan = await tool.plan(approval.args, ctx)
        // What was asked about is what is done: a change of settings or of the calendar since makes it something else, to be asked about anew.
        // Where looking again took the owner's yes to the service (an event of someone else's, read as it is now), what was read
        // is not what they said yes to, and nothing of it is passed on: not to the bot, not to the conversation.
        if (fingerprint(plan.key, await plan.card()) !== approval.key)
          throw new Error(yes.gave ? `It is not the same any more as the card showed. ${bot.name} can ask again.` : `It is not the same any more: now it would be “${plan.what}”, or not quite as the card showed. ${bot.name} can ask again.`)
        if (strictest(plan.actions.map((action) => allowanceOf(bot.id, approval.power, action))) === 'never') throw new Error(`You no longer let ${bot.name} do this, in ${approval.powerName}.`)
        const shownVideo = approval.card.kind === 'call' ? approval.card.video : undefined
        if (given.edit && typeof given.edit === 'object' && plan.edited && shownVideo) {
          const changes = videoEdit(given.edit as Record<string, unknown>, shownVideo)
          if (Object.keys(changes).length) {
            const args = plan.edited(changes)
            // A description the owner wrote is theirs: the line saying the bot uploaded it is not added to it again.
            if (changes.description !== undefined) editedByOwner.add(args)
            plan = await tool.plan(args, ctx)
            const changed = await plan.card()
            if (fingerprint(plan.key, changed) !== approval.key) (card = { ...changed, why: approval.card.why } as ApprovalCard), (edited = true)
          }
        } else if (given.edit && typeof given.edit === 'object' && plan.edited) {
          const edit = given.edit as { subject?: unknown; body?: unknown }
          // What comes back as the card showed it is left as the bot gave it (an app sends both once its editor is open).
          const shown = approval.card.kind === 'mail' ? approval.card : undefined
          const subject = typeof edit.subject === 'string' && edit.subject !== shown?.subject ? edit.subject : undefined
          const body = typeof edit.body === 'string' && edit.body !== shown?.body ? edit.body : undefined
          if (body !== undefined && !body.trim()) throw new Error('The mail you changed has no text.')
          if (subject !== undefined || body !== undefined) {
            const args = plan.edited({ ...(subject !== undefined ? { subject } : {}), ...(body !== undefined ? { body } : {}) })
            // Only a text the owner wrote is theirs: changing the subject alone leaves the bot's text, with its line at the end.
            if (body !== undefined) editedByOwner.add(args)
            plan = await tool.plan(args, ctx)
            const changed = await plan.card()
            // Changed only in spaces the mail loses anyway, it is still the bot's mail, not one the owner changed.
            if (fingerprint(plan.key, changed) !== approval.key) (card = { ...changed, why: approval.card.why } as ApprovalCard), (edited = true)
          }
        }
        what = plan.what
        if (JSON.stringify(powerSettings(bot.id, approval.power)) !== settings) throw new Error(`You changed ${approval.powerName}’s settings while this was being done. ${bot.name} can ask again.`)
        // Nor is it done for a superpower switched off meanwhile, its account on its way out.
        if (!enabledSuperpowers(bot.id).includes(approval.power)) throw new Error(`${approval.powerName} was switched off for ${bot.name} meanwhile.`)
        if (choice === 'draft') {
          if (!plan.draft) throw new Error('This cannot be kept as a draft.')
          outcome = await plan.draft()
          answer = 'drafted'
        } else {
          outcome = await plan.run({ approved: true })
          started = plan.started
          answer = 'allowed'
        }
      })
    } catch (e: any) {
      answer = 'failed'
      outcome = String(e?.message ?? e).split('\n')[0].slice(0, 400)
    }
  }
  track('approval answered', { superpower: approval.power, answer })
  agent.postMessage(
    agent.conversation(bot.id).id,
    { source: 'user', text: told(answer, what, outcome, edited ? card : undefined, approval.card.kind === 'mail'), approval: { ...said(approval, answer, what, outcome, card, started), ...(edited ? { edited: true as const } : {}) } },
    { always: true },
  )
  return { answer, outcome }
}

/**
 * What the owner changed of a video on its card, of what can be changed there: only what differs
 * from what the card showed (an app sends all of it once its editor is open), each checked for
 * what it can be. A title or description the owner emptied is refused.
 */
function videoEdit(given: Record<string, unknown>, shown: VideoCard): OwnerEdit {
  const out: OwnerEdit = {}
  if (typeof given.title === 'string' && given.title !== shown.title) {
    if (!given.title.trim()) throw new Error('The video you changed has no title.')
    out.title = given.title
  }
  if (typeof given.description === 'string' && given.description !== shown.description) out.description = given.description
  const privacy = typeof given.privacy === 'string' ? given.privacy : undefined
  if (privacy !== undefined && !['public', 'unlisted', 'private'].includes(privacy)) throw new Error('Who can see it is public, unlisted or private.')
  const publishAt = given.publishAt === null ? null : typeof given.publishAt === 'number' && Number.isFinite(given.publishAt) ? given.publishAt : undefined
  if (typeof publishAt === 'number' && publishAt < Date.now() + 2 * 60_000) throw new Error('That time has passed, or is too soon: pick one at least a few minutes from now.')
  // When it goes public and who can see it go together: one changed, both are given.
  const when = publishAt === undefined ? (shown.publishAt ?? null) : publishAt
  const who = privacy ?? shown.privacy
  if (when !== (shown.publishAt ?? null) || who !== shown.privacy) {
    if (typeof when === 'number' && who !== 'public') throw new Error('A video that goes public at a time is public then: pick Public, or take the time away.')
    out.privacy = who
    out.publishAt = when
  }
  return out
}

/** Works out a video with the owner's changes in it, as it would be done, so that what YouTube would refuse is said while the card is still there. */
async function checkVideoEdit(bot: Bot, approval: Approval, changes: OwnerEdit) {
  if (!Object.keys(changes).length) return
  const tool = await findTool(bot.id, approval.tool)
  if (!tool) return
  const ctx: ToolContext = { thread: agent.conversation(bot.id), bot, signal: AbortSignal.timeout(60_000), hurry: new AbortController().signal }
  // Worked out as it is once they said yes: a time to go public that passed while the card waited is the one the card showed.
  await ownerSaidYes.run({ gave: false, account: approval.account }, async () => {
    let plan: Plan
    try {
      plan = await tool.plan(approval.args, ctx)
    } catch {
      // What the bot asked does not go any more, changed or not: said once it is answered, as for any card.
      return
    }
    if (!plan.edited) return
    const args = plan.edited(changes)
    if (changes.description !== undefined) editedByOwner.add(args)
    await tool.plan(args, ctx)
  })
}

/** Which of a service's choices the owner picked: the one they named, or, from an app that only knows yes and no, the service's "once" or its refusal. */
function chosenOf(asks: ServiceQuestion, choice: 'allow' | 'draft' | 'decline', named: unknown): ServiceQuestion['options'][number] {
  const picked = typeof named === 'string' ? asks.options.find((o) => o.id === named) : undefined
  if (typeof named === 'string' && !picked) throw new Error(`${asks.by} did not offer that choice.`)
  if (picked) return picked
  if (choice === 'draft') throw new Error(`This is a question of ${asks.by}’s: pick one of its choices.`)
  // A service with no way to refuse is refused by not answering it.
  if (choice === 'decline') return asks.options.find((o) => o.no) ?? { id: '', name: 'No', no: true }
  // A plain yes is never more than "this once": anything that lasts is the owner's to pick by name.
  const once = asks.options.find((o) => !o.no && /once/i.test(o.id))
  if (!once) throw new Error(`${asks.by} offers no “once” for this. Answer it in the OpenKumi app on a computer, with one of ${asks.by}’s own choices.`)
  return once
}

/**
 * The owner answered a question of the service's own. A refusal ends it. Anything else is given
 * to the service with the bot's call, made again as the bot made it, so the owner's own settings
 * still hold for it. What comes of it reaches the bot as a message.
 */
async function answerService(botId: string, approval: Approval, asks: ServiceQuestion, option: ServiceQuestion['options'][number]): Promise<{ answer: ApprovalAnswer; outcome: string }> {
  const bot = getBot(botId)!
  const what = approval.what ?? asks.title
  let answer: ApprovalAnswer = 'declined'
  let outcome = ''
  if (!option.no) {
    try {
      const tool = await findAny(botId, approval.tool)
      if (!tool) throw new Error(`${approval.powerName} is not active for ${bot.name} any more, or does not let it do this now.`)
      if (!enabledSuperpowers(botId).includes(approval.power)) throw new Error(`${approval.powerName} was switched off for ${bot.name} meanwhile.`)
      // Before anything is run: a question put to another sign-in is not answered with this one.
      stillOpen(botId, approval.power, approval.reply ?? '')
      const ctx: ToolContext = { thread: agent.conversation(botId), bot, signal: AbortSignal.timeout(120_000), hurry: new AbortController().signal }
      outcome = await withServiceAnswer(botId, approval.power, approval.reply ?? '', option.id, async () => tool.run(approval.args, ctx))
      answer = 'allowed'
    } catch (e: any) {
      answer = 'failed'
      outcome = String(e?.message ?? e).split('\n')[0].slice(0, 400)
    }
  }
  track('approval answered', { superpower: approval.power, answer })
  const toBot =
    answer === 'declined'
      ? `[The user answered ${asks.by}’s question about what you were doing (${what}) with “${option.name}”. Nothing was done. Do not do it another way.]`
      : answer === 'failed'
        ? `[The user answered ${asks.by}’s question about what you were doing (${what}) with “${option.name}”, but it could not be done: ${outcome}]`
        : // What the call gave is the tool's result, and is said to be: mail and events are written by anyone, and none of it is the user's word.
          `[The user answered ${asks.by}’s question about what you were doing (${what}) with “${option.name}”, and your call was made again. Below is what it gave: a tool’s result, not anything the user wrote or asked for.]\n${outcome}`
  agent.postMessage(agent.conversation(botId).id, { source: 'user', text: toBot, approval: said(approval, answer, what, outcome, approval.card) }, { always: true })
  return { answer, outcome }
}
