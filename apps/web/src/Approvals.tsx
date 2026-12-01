import { useEffect, useState } from 'react'
import type { Approval, Bot, EventCard, Said, Thread } from '@openkumi/shared'
import { answerApproval, answered, openApprovals } from '@openkumi/client/approvals'
import { Icon } from './Icon'

/** What the owner presses to say yes, by what the bot wants to do. */
function yesLabel(approval: Approval): string {
  if (approval.card.kind === 'mail') return 'Send'
  const verb = /^(Add|Move|Change|Delete|Mark|Move|Flag)\b/.exec(approval.card.question)?.[1]
  return verb ? `${verb} it` : 'Allow'
}

function EventBox({ event, was }: { event: EventCard; was?: boolean }) {
  return (
    <span className={was ? 'approval-was' : ''}>
      <b>{event.title}</b>
      {event.when}
      {event.where && <small>{event.where}</small>}
      {event.people?.length ? <small>With {event.people.join(', ')}</small> : null}
      {event.details?.map((line) => <small key={line}>{line}</small>)}
    </span>
  )
}

/**
 * What a bot waits for its owner's yes to, over the composer, one in front at a time: what it
 * wants to do, why it asks, and the buttons that answer. A mail can be changed before it goes, or
 * kept as a draft instead.
 */
export function Approvals({ bot, thread, connected, setError }: { bot: Bot; thread: Thread; connected: boolean; setError: (message: string) => void }) {
  const waiting = openApprovals(thread)
  const approval = waiting[0]
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  useEffect(() => {
    setEditing(false)
    setBusy(false)
  }, [approval?.id])
  if (!approval) return null
  const { card } = approval

  const answer = (choice: 'allow' | 'draft' | 'decline') => {
    if (busy || !connected) return
    setBusy(true)
    setError('')
    const edit = editing && card.kind === 'mail' ? { subject, body } : undefined
    // Answered, the card goes when the server takes it off the conversation.
    answerApproval(thread, approval, choice, edit).catch((e) => (setError(e.message), setBusy(false)))
  }
  const edit = () => {
    if (card.kind !== 'mail') return
    setSubject(card.subject)
    setBody(card.body)
    setEditing(true)
  }

  return (
    <div className="questions approval" role="group" aria-label={`${bot.name} asks to ${card.question}`}>
      <div className="questions-head">
        <span className="eyebrow grow">{bot.name} needs you · {approval.powerName}</span>
        {waiting.length > 1 && <span className="faint">1 of {waiting.length}</span>}
      </div>
      <div className="question-text">{card.question}</div>
      {card.kind === 'mail' && (
        <div className="mailbox">
          <div className="mail-fields">
            <span>To</span>
            <span>{card.to.join(', ')}</span>
            {card.cc.length > 0 && (
              <>
                <span>Cc</span>
                <span>{card.cc.join(', ')}</span>
              </>
            )}
            {card.bcc.length > 0 && (
              <>
                <span>Bcc</span>
                <span>{card.bcc.join(', ')}</span>
              </>
            )}
            <span>Subject</span>
            {editing ? <input className="mail-edit-subject" aria-label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} /> : <span>{card.subject}</span>}
            <span>From</span>
            <span>{card.from}</span>
          </div>
          {editing ? (
            <textarea className="mail-edit-body" aria-label="The mail" value={body} rows={Math.min(14, Math.max(5, body.split('\n').length + 1))} onChange={(e) => setBody(e.target.value)} />
          ) : (
            <div className="mail-body">{card.body}</div>
          )}
        </div>
      )}
      {card.kind === 'event' && (
        <div className={`approval-event ${card.before && card.after ? 'two' : ''}`}>
          {card.before && <EventBox event={card.before} was={!!card.after || /^Delete/.test(card.question)} />}
          {card.before && card.after && <Icon name="chevron" size={14} />}
          {card.after && <EventBox event={card.after} />}
        </div>
      )}
      {card.kind === 'call' && card.lines.length > 0 && (
        <div className="mail-fields approval-lines">
          {card.lines.map((line, i) => (
            <span key={i} className="approval-line">
              <span>{line.label}</span>
              <span>{line.value}</span>
            </span>
          ))}
        </div>
      )}
      <div className="approval-why">
        {card.kind === 'event' ? `${card.calendar} · ` : ''}
        {card.why}
        {approval.from ? ` Asked from ${approval.from}.` : ''}
      </div>
      <div className="questions-foot">
        <span className="grow" />
        <button className="ghost" disabled={busy || !connected} onClick={() => answer('decline')}>
          {card.kind === 'mail' ? 'Don’t send' : 'Not now'}
        </button>
        {card.kind === 'mail' && (
          <>
            <button disabled={busy || !connected} onClick={() => answer('draft')}>Save as draft</button>
            {!editing && <button disabled={busy || !connected} onClick={edit}>Edit</button>}
          </>
        )}
        <button className="primary" title={!connected ? 'Offline' : undefined} disabled={busy || !connected} onClick={() => answer('allow')}>
          {yesLabel(approval)}
        </button>
      </div>
    </div>
  )
}

/** The owner's answer to something the bot asked them to allow, in the conversation: what it was, and how it went. */
export function Answered({ id, said }: { id: number; said: NonNullable<Said['approval']> }) {
  const failed = said.answer === 'failed'
  const icon = said.answer === 'declined' ? 'x' : failed ? 'info' : 'check'
  return (
    <div data-item={id} className={`approval-done ${said.answer}`}>
      <Icon name={icon} size={15} />
      <span className="grow">
        <b>{said.what}</b> · {answered(said)}
        {failed && said.outcome ? <small>{said.outcome}</small> : null}
      </span>
      <span className="faint">{said.powerName}</span>
    </div>
  )
}
