// Emoji on messages (see @openkumi/client/reactions): the bot's on its owner's messages, tucked on
// their corner, and the owner's on the bot's replies, under each with the reply's other actions.
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { QUICK_REACTIONS, useReaction } from '@openkumi/client/reactions'
import { t } from '@openkumi/client/i18n'
import { Icon } from './Icon'

/** What the bot put on a message of its owner's. */
export function BotReaction({ emoji, name }: { emoji: string; name: string }) {
  return (
    <span className="reaction-badge" title={t('{name} reacted', { name })} aria-label={t('{name} reacted with {emoji}', { name, emoji })} role="img">
      {emoji}
    </span>
  )
}

/**
 * The row under a reply: the owner's emoji on it, which stays in view and takes it off when
 * pressed, then `children` (copying it) and the button that opens the emoji to pick from, which
 * show on hover. Read-only where the owner cannot react (an earlier conversation, an older server).
 */
export function YourReaction({ id, threadId, standing, reactable, children, after }: { id: number; threadId: string; standing: string | undefined; reactable: boolean; children: ReactNode; /** What else can be done with the reply, after the emoji. */ after?: ReactNode }) {
  const { emoji, react } = useReaction(threadId, id, standing)
  return (
    <div className={`msg-actions${emoji ? ' has-reaction' : ''}`}>
      {emoji && (
        <button className="reaction-chip" disabled={!reactable} title={reactable ? t('Take your reaction off') : t('Your reaction')} aria-label={reactable ? t('Your reaction: {emoji}. Take it off', { emoji }) : t('Your reaction: {emoji}', { emoji })} onClick={() => react(emoji)}>
          {emoji}
        </button>
      )}
      {children}
      {reactable && <Picker chosen={emoji} react={react} />}
      {after}
    </div>
  )
}

/** A button that opens a strip of emoji beside it; one pressed goes on the reply, or comes off if it was on. */
function Picker({ chosen, react }: { chosen: string; react: (emoji: string) => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    box.current?.querySelector<HTMLButtonElement>('.reaction-strip button')?.focus()
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // Closes the strip only, not whatever else Escape closes.
      e.stopPropagation()
      setOpen(false)
      box.current?.querySelector<HTMLButtonElement>('button')?.focus()
    }
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', away, true)
      document.removeEventListener('keydown', key, true)
    }
  }, [open])
  return (
    <div className="reaction-picker" ref={box}>
      <button className={`icon small${open ? ' on' : ''}`} title={t('React')} aria-label={t('React')} aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="smile" size={14} />
      </button>
      {open && (
        <div className="reaction-strip" role="group" aria-label={t('Pick a reaction')}>
          {QUICK_REACTIONS.map((one) => (
            <button
              key={one}
              className={one === chosen ? 'on' : ''}
              aria-pressed={one === chosen}
              title={one === chosen ? t('Take it off') : undefined}
              onClick={() => {
                react(one)
                setOpen(false)
                // The button pressed goes with the strip: the keyboard stays where it was, on React.
                box.current?.querySelector<HTMLButtonElement>('button')?.focus()
              }}
            >
              {one}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
