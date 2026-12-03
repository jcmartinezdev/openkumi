// What an owner's yes to a card is bound to: what the bot would do (the plan's key) and the card
// as it was shown. Fields that only help the apps draw a card (an event's day and calendar colour,
// mails listed as rows) say nothing the rest of the card does not, and are left out: a card asked
// before they existed still matches once OpenKumi is updated, and mails listed as "23:30" match
// after midnight, when the same mails would be listed by their day.
import crypto from 'node:crypto'

/** A card without what only helps to draw it. */
function asShown(card: unknown): unknown {
  if (!card || typeof card !== 'object') return card
  const { color: _color, mails: _mails, moreMails: _more, before, after, ...rest } = card as Record<string, unknown>
  const event = (e: unknown) => {
    if (!e || typeof e !== 'object') return e
    const { day: _day, ...kept } = e as Record<string, unknown>
    return kept
  }
  return { ...rest, ...(before !== undefined ? { before: event(before) } : {}), ...(after !== undefined ? { after: event(after) } : {}) }
}

/** The digest an approval is answered against: the same for the same plan and the same card, however it is drawn. */
export const fingerprint = (key: string, card: unknown) => crypto.createHash('sha256').update(key).update('\n').update(JSON.stringify(asShown(card))).digest('base64url')
