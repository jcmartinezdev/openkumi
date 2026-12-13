// A bot offering its owner a superpower, in its conversation with them: "Activate Gmail" on a card,
// for itself or (the main assistant) for another of their bots, or "Deactivate" one. Only the
// owner's tap does anything. The card opens the same sign-in the app's Superpowers page does, and
// the superpower is active once the bot is signed in, as it is from there. A bot never switches a
// superpower on or off itself.
//
// The card is the bot's call: it waits for the owner, as a card asking for a secret does, and is
// settled by the superpower being switched, wherever the owner did that (on the card, or in
// settings while it waited). A bot is given its tools when a turn begins, so one that activated a
// superpower for itself is woken in a turn of its own as soon as the one that offered it ends (a
// message from 'superpower'), and carries on there with the superpower's tools.
import type { Bot } from '@openkumi/shared'
import * as agent from './agent.ts'
import * as automations from './automations.ts'
import { findBot } from './bots.ts'
import * as db from './db.ts'
import { cannotActivate, enabledSuperpowers, isSuperpower, needsSignIn, onSwitched, superpowerBriefs, superpowerName } from './superpowers.ts'
import { track } from './telemetry.ts'
import type { Tool, ToolContext } from './tools.ts'

/** How long a card waits for the owner: less than the half hour Claude Code, Codex and Grok wait for a tool, as for a secret. */
const OFFER_TIMEOUT = 25 * 60_000

export type OfferOutcome = 'done' | 'declined' | 'timeout' | 'hurried' | 'stopped'

interface Offer {
  /** The conversation the card is in. */
  threadId: string
  /** The bot it is for, which may be another than the one offering it. */
  botId: string
  power: string
  /** To activate it, or to deactivate it. */
  on: boolean
  settle: (outcome: OfferOutcome) => void
}

/**
 * The cards waiting for their owner, each by its conversation and the call that offered it: the card
 * answers to that call. The call id here is OpenKumi's own.
 */
const offers = new Map<string, Offer>()
const keyOf = (threadId: string, callId: string) => `${threadId}\n${callId}`

/**
 * Waits for the owner to answer a card: until the superpower is switched as it offers, they say
 * not now, `timeoutMs` passes, the bot is stopped, or they want it to read a message now.
 */
export function offer(callId: string, wanted: Omit<Offer, 'settle'>, signal: AbortSignal, hurry: AbortSignal, timeoutMs = OFFER_TIMEOUT): Promise<OfferOutcome> {
  signal.throwIfAborted()
  listen()
  const key = keyOf(wanted.threadId, callId)
  // Replacing a pending offer would leave the first one unreachable, even by Stop or its timer.
  if (offers.has(key)) throw new Error('A superpower offer is already waiting for this tool call.')
  return new Promise<OfferOutcome>((done) => {
    const settle = (outcome: OfferOutcome) => {
      if (offers.get(key)?.settle !== settle) return
      offers.delete(key)
      clearTimeout(timer)
      signal.removeEventListener('abort', stopped)
      hurry.removeEventListener('abort', hurried)
      done(outcome)
    }
    const timer = setTimeout(() => settle('timeout'), timeoutMs)
    const stopped = () => settle('stopped')
    const hurried = () => settle('hurried')
    signal.addEventListener('abort', stopped, { once: true })
    hurry.addEventListener('abort', hurried, { once: true })
    offers.set(key, { ...wanted, settle })
    if (hurry.aborted) hurried()
  })
}

/**
 * A card that waits for its owner, as the server took it: the bot it is for and the superpower, by
 * their ids. The apps make a card's buttons work only once it is here, so a call the server refuses
 * (made in a turn the owner did not ask for, or for a bot this one may not offer for) never shows
 * one that works, however long the model takes to finish its answer first.
 */
export function pending(threadId: string, callId: string): { botId: string; power: string; on: boolean } | null {
  const offered = offers.get(keyOf(threadId, callId))
  return offered ? { botId: findBot(offered.botId)?.id ?? offered.botId, power: offered.power, on: offered.on } : null
}

/** The owner's "Not now" on a card. Doing what it offers is done where it always is: activating or deactivating the superpower for the bot. */
export function decline(threadId: string, callId: string) {
  const offered = offers.get(keyOf(threadId, callId))
  if (!offered) throw new Error('The bot is no longer waiting for this. Activate or deactivate it under Superpowers in the bot’s settings.')
  offered.settle('declined')
}

/**
 * However it was switched, a card that offered just that is done. Listened for from the first card
 * on, not as this file loads: superpowers.ts may still be loading then, since it reaches this file
 * through the tools.
 */
let listening = false
function listen() {
  if (listening) return
  listening = true
  onSwitched((botId, power, on) => {
    // By the bot's id now: the owner can give a bot another while its card waits (move.ts).
    for (const offered of [...offers.values()]) if (offered.power === power && offered.on === on && (findBot(offered.botId)?.id ?? offered.botId) === botId) offered.settle('done')
  })
}

// ---- the bot's tools

const str = (description: string) => ({ type: 'string', description })

/** The superpower a bot names: by its id, or by its name as the catalog has it. */
function powerNamed(given: unknown): string {
  const said = typeof given === 'string' ? given.trim() : ''
  if (!said) throw new Error('Say which superpower, by its id: find it with find_superpowers.')
  if (isSuperpower(said)) return said
  const byName = superpowerBriefs().find((p) => p.name.toLowerCase() === said.toLowerCase() || p.id === said.toLowerCase())
  if (byName) return byName.id
  throw new Error(`There is no superpower "${said}". Look for one with find_superpowers; if none fits, tell the user that OpenKumi has none for it.`)
}

/** The bot a card is for: the one offering it, or with the main assistant, any bot it names. */
function botFor(a: Record<string, any>, ctx: ToolContext): Bot {
  const named = typeof a.bot_id === 'string' ? a.bot_id.trim() : ''
  if (!named || named === ctx.bot.id) return ctx.bot
  if (!automations.isMain(ctx.bot)) throw new Error('You can offer a superpower only for yourself.')
  const bot = findBot(named)
  if (!bot) throw new Error(`No bot with id ${named}. Use list_bots to see the bots that exist.`)
  return bot
}

/** What a card says the bot wants it for, in a line. */
function whyOf(given: unknown): string {
  const why = (typeof given === 'string' ? given : '').replace(/\s+/g, ' ').trim()
  if (!why) throw new Error('Say in why, in a line, what it is for: the card shows it to the user.')
  return why.slice(0, 200)
}

/** The bot's conversation with its owner, in a turn that answers something they wrote: where a card may be put in front of them. */
function mayOffer(ctx: ToolContext) {
  if (!ctx.callId) throw new Error('This cannot be offered from here.')
  if (!agent.basisOf(ctx.thread).owner) {
    throw new Error('A superpower can be offered only in a turn that answers something the user wrote. Tell them what you would need, and why, instead.')
  }
}

const BOT_ID = (main: boolean) =>
  main ? { bot_id: str('The bot it is for, from the list of the other bots or list_bots. Leave it out for yourself') } : {}

export function findSuperpowersTool(main: boolean): Tool {
  return {
    name: 'find_superpowers',
    description:
      'Look through the superpowers OpenKumi has: the apps and know-how a bot can be given, such as Gmail, Notion, Linear or Weather. Gives each one that matches, ' +
      'with what it can do, how the user activates it, and the bots it is active for. With no query, lists them all by name. ' +
      'To have one, offer it to the user with activate_superpower.',
    parameters: { type: 'object', properties: { query: str('Words to look for in a name, what it is for or what it can do, e.g. "calendar" or "notion"; leave it out to list them all') }, required: [], additionalProperties: false },
    run: (a, ctx) => {
      const all = superpowerBriefs()
      const words = (typeof a.query === 'string' ? a.query : '').toLowerCase().split(/\s+/).filter(Boolean)
      const yours = (onFor: string[]) => (onFor.includes(ctx.bot.id) ? 'active for you' : 'not active for you')
      const others = (onFor: string[]) => (main ? onFor.filter((id) => id !== ctx.bot.id) : [])
      if (!words.length) {
        return all.map((p) => `${p.id}: ${p.name} — ${p.tagline} (${yours(p.onFor)}${others(p.onFor).length ? `; active for ${others(p.onFor).join(', ')}` : ''})`).join('\n')
      }
      const found = all.filter((p) => {
        const text = [p.id, p.name, p.tagline, ...p.categories, ...p.can].join(' ').toLowerCase()
        return words.every((w) => text.includes(w))
      })
      if (!found.length) return `No superpower matches “${a.query}”. Try other words, or none to list them all.`
      return JSON.stringify(
        found.slice(0, 15).map((p) => ({
          id: p.id,
          name: p.name,
          for: p.tagline,
          can: p.can,
          activated_with: p.activated,
          active_for_you: p.onFor.includes(ctx.bot.id),
          ...(main ? { active_for_bots: others(p.onFor) } : {}),
        })),
        null,
        1,
      )
    },
  }
}

export function activateSuperpowerTool(main: boolean): Tool {
  return {
    name: 'activate_superpower',
    description:
      'Offer the user a superpower you need, for yourself' + (main ? ' or another of their bots' : '') + ', when they ask for one ("install Gmail") or when a task they gave you needs one that is not active. ' +
      'It puts a card in the conversation with an Activate button. You cannot activate anything yourself: the user does, by tapping it and, ' +
      'for an app, signing in to it. It waits until they did, said not now, or did nothing for a while. Find its id with find_superpowers first.',
    parameters: {
      type: 'object',
      properties: {
        superpower: str('The superpower, by its id from find_superpowers, e.g. "gmail"'),
        ...BOT_ID(main),
        why: str('What it is for, in a line the card shows: "To find the invoice in your mail"'),
      },
      required: ['superpower', 'why'],
      additionalProperties: false,
    },
    run: (a, ctx) => offered(a, ctx, true, main),
  }
}

export function deactivateSuperpowerTool(main: boolean): Tool {
  return {
    name: 'deactivate_superpower',
    description:
      'Offer the user to deactivate one of your superpowers' + (main ? ', or one of another of their bots' : '') + ', when they ask for that. It puts a card in the conversation with a ' +
      'Deactivate button, which only the user taps: its sign-in is then forgotten. It waits until they did, said not now, or did nothing for a while.',
    parameters: {
      type: 'object',
      properties: {
        superpower: str('The superpower, by its id, e.g. "gmail"'),
        ...BOT_ID(main),
        why: str('Why, in a line the card shows: "You asked me to stop reading your mail"'),
      },
      required: ['superpower', 'why'],
      additionalProperties: false,
    },
    run: (a, ctx) => offered(a, ctx, false, main),
  }
}

/** Puts a card in front of the owner and waits for it, then tells the bot what came of it. */
async function offered(a: Record<string, any>, ctx: ToolContext, on: boolean, main: boolean): Promise<string> {
  mayOffer(ctx)
  const power = powerNamed(a.superpower)
  const bot = botFor(a, ctx)
  whyOf(a.why)
  const self = bot.id === ctx.bot.id
  const name = superpowerName(power)
  const forWhom = self ? 'you' : bot.name
  const active = enabledSuperpowers(bot.id).includes(power)
  if (on && active) return `${name} is already active for ${forWhom}.${self ? ' Its tools are yours.' : ''} If it fails because it is not signed in any more, the user signs in again under Superpowers in ${self ? 'your' : `${bot.name}’s`} settings.`
  if (!on && !active) return `${name} is not active for ${forWhom}: there is nothing to deactivate.`
  const unfit = on ? cannotActivate(power) : null
  if (unfit) throw new Error(`${unfit} Tell the user.`)
  const promptId = agent.ownerPrompt(ctx.thread)?.id
  const outcome = await offer(ctx.callId!, { threadId: ctx.thread.id, botId: bot.id, power, on }, ctx.signal, ctx.hurry)
  track('superpower offered', { superpower: power, on, outcome, for_other_bot: !self })
  switch (outcome) {
    case 'done':
      if (!on) return `Deactivated: ${name} is no longer active for ${forWhom}${needsSignIn(power) ? ', and its sign-in is forgotten' : ''}.`
      if (!self) {
        return `Activated: ${name} is active for ${bot.name} now.` + (agent.canMessage(ctx.thread) ? ' Hand it the work that needs it with message_bot, if there is any.' : ' Tell the user to ask it there.')
      }
      wake(ctx, power, whyOf(a.why), promptId)
      return (
        `Activated: ${name} is active for you now. A turn begins with the tools you have, so its tools reach you in a new turn, which OpenKumi starts as soon as this one ends. ` +
        'End this turn now, without a word to the user: you carry on there, and say what there is to say then.'
      )
    case 'declined':
      return 'The user said not now. Do not offer it again now: go on without it, or tell them what you needed it for.'
    case 'hurried':
      return 'Not answered: the user sent a message for you to read now instead. Read it, and offer it again only if it is still needed.'
    case 'timeout':
      return `The card waited ${OFFER_TIMEOUT / 60_000} minutes without an answer. End your turn and tell the user what you needed it for; they can activate it under Superpowers in ${self ? 'your' : `${bot.name}’s`} settings, or you can offer it again when they are back.`
    case 'stopped':
      throw new Error('Stopped')
  }
}

/**
 * Wakes the bot, once the turn that offered it ends, to carry on with the superpower's tools: with
 * what it offered it for, since the owner may have written something else meanwhile, which the bot
 * answers first. Once, however many cards offered the same superpower.
 */
function wake(ctx: ToolContext, power: string, why: string, promptId?: number) {
  const name = superpowerName(power)
  if (db.queueOf(ctx.thread.id).some((w) => w.message.source === 'superpower' && w.message.power?.id === power)) return
  try {
    agent.postMessage(ctx.thread.id, {
      source: 'superpower',
      text:
        `<superpower_update>\nThe user activated ${name} for you, which you offered them for this: “${why}”. Its tools are yours now. ` +
        'Carry on with that, if it is not done yet. If they asked for nothing more than the superpower, tell them in a line that it is ready.\n</superpower_update>',
      power: { id: power, name, promptId },
    })
  } catch {
    // The conversation can only be read now: the card says it all.
  }
}
