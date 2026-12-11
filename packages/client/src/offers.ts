// A superpower a bot offers its owner in the conversation (activate_superpower,
// deactivate_superpower), as both apps draw its card: what it offers, for which bot, why, and what
// became of it. Only the owner's tap does anything; the card is drawn from the call itself.
import { useEffect, useState } from 'react'
import type { Superpower } from '@openkumi/shared'
import { parse } from './steps'
import { api, useStore } from './store'

/**
 * What a bot offered, and how it stands: `waiting` while the bot waits for the owner, `done` once
 * the superpower was switched as offered, `declined` when the owner said not now, `unanswered` when
 * the wait ended without either, and `none` when no card was shown (it was already so, or the bot
 * asked in a way that could not be shown): that call is a step like any other.
 */
export interface PowerOffer {
  /** The conversation it is in, and the call it is: the server knows a card by both. */
  threadId: string
  callId: string
  /** The superpower as the bot named it: its id, or its name. */
  power: string
  /** The bot it is for: the one that offered it, unless the main assistant offered it for another. */
  botId: string
  /** To activate it, or to deactivate it. */
  on: boolean
  /** What the bot wants it for, in a line. */
  why: string
  state: 'waiting' | 'done' | 'declined' | 'unanswered' | 'none'
}

/** The calls a card is drawn from. */
export const isPowerOffer = (name: string) => name === 'activate_superpower' || name === 'deactivate_superpower'

/** The card a call is: `offeredBy` is the bot whose conversation (`threadId`) it is in. */
export function powerOffer(call: { name?: string; arguments: string; call_id: string }, output: string | undefined, running: boolean, offeredBy: string, threadId: string): PowerOffer {
  const a = parse(call.arguments)
  const on = call.name === 'activate_superpower'
  const state =
    output === undefined ? (running ? 'waiting' : 'unanswered')
    : output.startsWith('Activated') || output.startsWith('Deactivated') ? 'done'
    : output.startsWith('The user said not now') ? 'declined'
    // The bot was stopped while it waited: the card was there, and went unanswered.
    : output === 'Error: stopped by the user.' || output === 'Error: Stopped' ? 'unanswered'
    : output.startsWith('Error:') || / is already active for | is not active for /.test(output.split('\n')[0]) ? 'none'
    : 'unanswered'
  const named = typeof a.bot_id === 'string' && a.bot_id.trim() ? a.bot_id.trim() : offeredBy
  return { threadId, callId: call.call_id, power: String(a.superpower ?? '').trim(), botId: named, on, why: String(a.why ?? '').replace(/\s+/g, ' ').trim(), state }
}

/** The superpower a card is about, from the catalog: by its id, or by its name as the bot gave it. */
export function offeredPower(powers: Superpower[], named: string): Superpower | undefined {
  const lower = named.toLowerCase()
  return powers.find((p) => p.id === named) ?? powers.find((p) => p.id === lower || p.name.toLowerCase() === lower)
}

/** The owner's "Not now". Activating or deactivating is done as it always is, for the bot. */
export const declineOffer = (offer: PowerOffer) => api('POST', `${offerPath(offer)}`, { declined: true })

const offerPath = (offer: PowerOffer) => `/api/threads/${encodeURIComponent(offer.threadId)}/superpower-offers/${encodeURIComponent(offer.callId)}`

/** A bot by the id a card names it by: its id now, or one it had before (a bot's id can change). */
export const offeredBot = <B extends { id: string; formerIds?: string[] }>(bots: B[], id: string): B | undefined => bots.find((b) => b.id === id) ?? bots.find((b) => b.formerIds?.includes(id))

/** What the server took a waiting card as: the bot it is for and the superpower, by their ids. */
export interface AcceptedOffer {
  botId: string
  power: string
  on: boolean
}

/**
 * The card as the server took it, while it waits: null until then, and for one it refused. A call
 * is in the conversation before it is carried out (while the model is still writing the rest of its
 * answer), so the buttons wait for this: a card the server refused never works. Asked again every
 * so often until the server has it, and no more once it has.
 */
export function useAcceptedOffer(offer: PowerOffer): AcceptedOffer | null {
  const waiting = offer.state === 'waiting'
  const path = offerPath(offer)
  const connected = useStore((s) => s.connected)
  const [accepted, setAccepted] = useState<AcceptedOffer | null>(null)
  useEffect(() => {
    if (!waiting || accepted || !connected) return
    let current = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const ask = () =>
      api<AcceptedOffer>('GET', path).then(
        (got) => current && setAccepted(got),
        () => {
          if (current) timer = setTimeout(ask, 1000)
        },
      )
    void ask()
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [path, waiting, accepted, connected])
  return waiting ? accepted : null
}
