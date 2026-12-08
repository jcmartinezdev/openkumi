// The crew on the website: the bots of the screenshots, dressed the same, and three more.
import type { Look } from '@openkumi/shared'
import { msg } from '../i18n'

export interface CrewBot {
  name: string
  emoji: string
  /** Left out for Kumi, who is drawn as OpenKumi's own mascot (lib/brand.ts). */
  look?: Look
  /** What it says of itself when poked, put through `t` where it is shown. */
  says: string
}

export const CREW = {
  kumi: { name: 'Kumi', emoji: '🤖', says: msg('I’m your first stop: everyday questions, and anything new.') },
  researcher: { name: 'Researcher', emoji: '🔬', look: { creature: 'cat', color: 'periwinkle', hat: 'grad', extra: 'glasses', clothes: 'navy' }, says: msg('I read widely and answer with sources.') },
  inbox: { name: 'Inbox', emoji: '📬', look: { creature: 'bunny', color: 'lemon', hat: 'cap', extra: 'none', clothes: 'teal' }, says: msg('I sort your mail and draft the replies.') },
  chef: { name: 'Chef', emoji: '🍳', look: { creature: 'blob', color: 'tangerine', hat: 'chef', extra: 'bowtie', clothes: 'red' }, says: msg('I plan the week’s meals and the shopping.') },
  travel: { name: 'Travel', emoji: '✈️', look: { creature: 'bug', color: 'mint', hat: 'beanie', extra: 'scarf', clothes: 'purple' }, says: msg('I find the flights and keep the itinerary.') },
  money: { name: 'Money', emoji: '💰', look: { creature: 'bug', color: 'lemon', hat: 'top', extra: 'bowtie', clothes: 'charcoal' }, says: msg('I watch the bills and the subscriptions.') },
  coach: { name: 'Coach', emoji: '🏃', look: { creature: 'bunny', color: 'berry', hat: 'headband', extra: 'none', clothes: 'teal' }, says: msg('I keep your training plan honest.') },
  ideas: { name: 'Ideas', emoji: '🧠', look: { creature: 'blob', color: 'periwinkle', hat: 'wizard', extra: 'none', clothes: 'purple' }, says: msg('I brainstorm, then hand off the work.') },
} satisfies Record<string, CrewBot>

export type CrewName = keyof typeof CREW

let drawn = 0
/** A number no other mascot on the site has, for the name of its gradient. */
export const nextMascot = () => drawn++
