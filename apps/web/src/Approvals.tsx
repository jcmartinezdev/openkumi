import { type CSSProperties, type Ref, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { AnswerSaid, ApprovalAnswer, ApprovalCard, Bot, ServiceQuestion, Thread } from '@openkumi/shared'
import { calendarColour, dayTile, detailKind, eventShown, hueOf, initials, outcomeWord, person, shortWhen, yesLabel } from '@openkumi/client/actionCards'
import { answerApproval, answered, draftedLine, openApprovals, usePowerIcon } from '@openkumi/client/approvals'
import { locale, t } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { Markdown } from './Markdown'
import { type VideoEdit, VideoView, changedFrom, editOf } from './Videos'

/** A service's own choices as buttons, in its order, its refusal first and plainest. `prefer` is the one put forward, when it is offered. */
function ServiceChoices({ question, busy, prefer, answer }: { question: ServiceQuestion; busy: boolean; prefer?: string; answer: (option: string) => void }) {
  const yes = question.options.filter((o) => !o.no)
  const main = yes.find((o) => o.id === prefer) ?? yes[0]
  return (
    <div className="questions-foot service-choices">
      <span className="grow" />
      {question.options.filter((o) => o.no).map((o) => (
        <button key={o.id} className="ghost" disabled={busy} onClick={() => answer(o.id)}>{o.name}</button>
      ))}
      {yes.map((o) => (
        <button key={o.id} className={o === main ? 'primary' : ''} disabled={busy} onClick={() => answer(o.id)}>{o.name}</button>
      ))}
    </div>
  )
}

/**
 * A question a service has for the owner itself, apart from any conversation (when a superpower is
 * being set up): its words, and its choices as it gives them.
 */
export function ServiceQuestionCard({ question, where, busy, prefer, answer }: { question: ServiceQuestion; where: string; busy: boolean; prefer?: string; answer: (option: string) => void }) {
  return (
    <div className="questions approval inline" role="group" aria-label={t('{by} asks: {title}', { by: question.by, title: question.title })}>
      <div className="questions-head">
        <span className="eyebrow grow">{t('{by} asks · {where}', { by: question.by, where })}</span>
      </div>
      <div className="question-text">{question.title}</div>
      {question.message && <div className="service-says"><Markdown text={question.message} /></div>}
      <ServiceChoices question={question} busy={busy} prefer={prefer} answer={answer} />
    </div>
  )
}

/** A superpower's icon on a card, or its first letter while it comes or when it has none. Drawn as a picture, so nothing in it can run. */
function PowerMark({ power, name }: { power?: string; name: string }) {
  const icon = usePowerIcon(power)
  return (
    <span className="action-app" title={name} aria-hidden>
      {icon ? <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(icon)}`} alt="" draggable={false} /> : name.slice(0, 1)}
    </span>
  )
}

/** Someone's round mark: their initials, in a colour of their own. */
const Avatar = ({ who, small }: { who: string; small?: boolean }) => (
  <span className={`action-avatar${small ? ' small' : ''}`} style={{ '--h': hueOf(who) } as CSSProperties} aria-hidden>
    {initials(who)}
  </span>
)

/** A mail being changed before it goes: its subject and its text, as the owner types them. */
export interface MailEdit {
  subject: string
  body: string
  setSubject: (subject: string) => void
  setBody: (body: string) => void
}

/**
 * A mail as it would go, or went: who it is to, the subject, the text. `text` says how much of the
 * text shows: all of it, its first lines, or none (a mail that was not sent, folded).
 */
function MailView({ card, edit, text = 'all', textRef, clipped }: { card: Extract<ApprovalCard, { kind: 'mail' }>; edit?: MailEdit; text?: 'all' | 'start' | 'none'; textRef?: Ref<HTMLDivElement>; clipped?: boolean }) {
  // Everyone it goes to is listed in full: where a mail goes is what the owner checks.
  const people = (label: string, list: string[]) => (
    <div className="action-mail-to">
      <span className="faint">{label}</span>{' '}
      {list.map((who, i) => {
        const { name, address } = person(who)
        return (
          <span key={i}>
            {i > 0 && ', '}
            <b>{name || address}</b>
            {name && <span className="faint"> {address}</span>}
          </span>
        )
      })}
    </div>
  )
  return (
    <div className="action-mail">
      <div className="action-mail-head">
        <Avatar who={card.to[0] ?? '?'} />
        <div className="grow">
          {people(t('To'), card.to)}
          {card.cc.length > 0 && people(t('Cc'), card.cc)}
          {card.bcc.length > 0 && people(t('Bcc'), card.bcc)}
          <div className="action-mail-from">{t('From {from}', { from: card.from })}</div>
        </div>
      </div>
      {edit ? (
        <>
          <input className="action-mail-subject edit" aria-label={t('Subject')} value={edit.subject} onChange={(e) => edit.setSubject(e.target.value)} />
          <textarea className="action-mail-text edit" aria-label={t('The mail')} value={edit.body} rows={Math.min(14, Math.max(5, edit.body.split('\n').length + 1))} onChange={(e) => edit.setBody(e.target.value)} />
        </>
      ) : (
        <>
          <div className="action-mail-subject">{card.subject || t('(no subject)')}</div>
          {text !== 'none' && (
            <div ref={textRef} className={`action-mail-text${text === 'start' ? ' start' : ''}${text === 'start' && clipped ? ' clipped' : ''}`}>
              {card.body}
            </div>
          )}
        </>
      )}
    </div>
  )
}

/** An event: a tile with its day, then its title, when (and when it was, when it moves), where, who is invited, and the rest. */
function EventView({ card, answer }: { card: Extract<ApprovalCard, { kind: 'event' }>; answer?: ApprovalAnswer }) {
  const shown = eventShown(card, answer)
  if (!shown) return null
  const { event, was, gone } = shown
  const tile = dayTile(event.day)
  const colour = { '--cal': calendarColour(card) } as CSSProperties
  const details = (event.details ?? []).map(detailKind)
  return (
    <div className={`action-event${gone ? ' gone' : ''}`} style={colour}>
      <span className="action-tile" aria-hidden>
        {tile ? (
          <>
            <span className="month">{tile.month}</span>
            <span className="date">{tile.date}</span>
            <span className="weekday">{tile.weekday}</span>
          </>
        ) : (
          <span className="date"><Icon name="calendar" size={20} /></span>
        )}
      </span>
      <div className="action-event-main">
        <div className="action-event-title">
          {was.title !== undefined && <Was text={was.title || t('(no title)')} />}
          {event.title}
        </div>
        <div className="action-event-row">
          <Icon name="clock" size={14} />
          <span>
            {was.when && <Was text={was.when} />}
            <span className="now">{event.when}</span>
          </span>
        </div>
        {(event.where || was.where) && (
          <div className="action-event-row">
            <Icon name="pin" size={14} />
            <span>
              {was.where && <Was text={was.where} />}
              {event.where}
            </span>
          </div>
        )}
        {event.people?.length || was.people.length ? (
          <div className="action-event-row">
            <Icon name="people" size={14} />
            <span className="action-people">
              {[...(event.people ?? []), ...was.people].map((who, i) => {
                const { name, address } = person(who)
                const off = i >= (event.people?.length ?? 0)
                return (
                  <span key={i} className={`action-person${off ? ' off' : ''}`} title={off ? t('Taken off') : undefined}>
                    <Avatar who={who} small />
                    {name || address}
                    {name && <small>{address}</small>}
                  </span>
                )
              })}
            </span>
          </div>
        ) : null}
        {was.details.map((line, i) => (
          <div key={`was${i}`} className="action-event-row off">
            <Icon name="x" size={14} />
            <s>{line}</s>
          </div>
        ))}
        {details.map(({ kind, text }, i) =>
          kind === 'notes' ? (
            <div key={i} className="action-notes">{text}</div>
          ) : (
            <div key={i} className="action-event-row">
              <Icon name={kind === 'alerts' ? 'bell' : kind === 'link' ? 'globe' : 'info'} size={14} />
              <span>{kind === 'alerts' ? text.replace(/^(\d+) min\b/, '$1 minutes') : text}</span>
            </div>
          ),
        )}
        <div className="action-event-row">
          <span className="action-cal-dot" />
          <span>{card.calendar}</span>
        </div>
      </div>
    </div>
  )
}

/** What an event had before it changes, struck out, before what it will have. */
const Was = ({ text }: { text: string }) => (
  <>
    <s className="was">{text}</s>
    <Icon name="arrow" size={13} />
  </>
)

/** Mails something is done to, as a mailbox lists them; or, for anything else, what the tool was called with. */
function CallView({ card }: { card: Extract<ApprovalCard, { kind: 'call' }> }) {
  if (card.mails?.length)
    return (
      <div className="action-rows">
        {card.mails.map((mail, i) => {
          const { name, address } = person(mail.from)
          return (
            <div key={i} className="action-row">
              <Avatar who={mail.from} small />
              <span className="grow">
                <b title={address}>{name || address}</b> <span className="faint-text">{mail.subject}</span>
              </span>
              <span className="faint">{mail.when}</span>
            </div>
          )
        })}
        {card.moreMails ? <div className="action-row more">{t('And {count} more', { count: card.moreMails })}</div> : null}
      </div>
    )
  if (!card.lines.length) return null
  return (
    <dl className="action-fields">
      {card.lines.map((line, i) => (
        <div key={i}>
          <dt>{line.label}</dt>
          <dd>{line.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** What a card is about, drawn as itself. A video is shown with what is on its card; `video` is the owner's changes to one, where they can make them. */
function ActionView({ card, answer, edit, botId, video }: { card: ApprovalCard; answer?: ApprovalAnswer; edit?: MailEdit; botId?: string; video?: { edit: VideoEdit | null; set: (edit: VideoEdit | null) => void; busy: boolean } }) {
  if (card.kind === 'mail') return <MailView card={card} edit={edit} />
  if (card.kind === 'event') return <EventView card={card} answer={answer} />
  if (card.video && botId) return <VideoView botId={botId} video={card.video} lines={card.lines} edit={video?.edit} setEdit={video?.set} busy={video?.busy} />
  return <CallView card={card} />
}

/**
 * What a bot waits for its owner's yes to, over the composer, one at a time: the app and who asks,
 * the question, what it would do drawn as itself, why it asks, and the buttons that answer. A mail
 * can be changed before it goes, or kept as a draft instead, and so can a post that would go out.
 */
export function Approvals({ bot, thread, connected, setError }: { bot: Bot; thread: Thread; connected: boolean; setError: (message: string) => void }) {
  const waiting = openApprovals(thread)
  const [at, setAt] = useState(0)
  const index = Math.min(at, Math.max(0, waiting.length - 1))
  const approval = waiting[index]
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  // A video the owner changes on its card: who can see it, picked there, or everything, in its fields.
  const [video, setVideo] = useState<VideoEdit | null>(null)
  useEffect(() => {
    setEditing(false)
    setBusy(false)
    setVideo(null)
  }, [approval?.id])
  if (!approval) return null
  const { card } = approval
  const shownVideo = card.kind === 'call' ? card.video : undefined
  const videoChanged = !!shownVideo && !!video && changedFrom(shownVideo, video)

  const answer = (choice: 'allow' | 'draft' | 'decline', option?: string) => {
    if (busy || !connected) return
    setBusy(true)
    setError('')
    const edit = editing && card.kind === 'mail' ? { subject, body } : shownVideo && video && videoChanged ? { title: video.title, description: video.description, privacy: video.privacy, publishAt: video.publishAt } : undefined
    // Answered, the card goes when the server takes it off the conversation.
    answerApproval(thread, approval, choice, edit, option).catch((e) => (setError(e.message), setBusy(false)))
  }
  // A question of the service's own (Google's): its words and its choices, in place of yes and no.
  const asks = approval.asks
  const plain = card.kind === 'call' && !card.lines.length && !card.mails?.length && !card.video
  const edit = () => {
    if (card.kind !== 'mail') return
    setSubject(card.subject)
    setBody(card.body)
    setEditing(true)
  }
  const settings = `#/settings/bots/${encodeURIComponent(bot.id)}/superpowers/${encodeURIComponent(approval.power)}`

  return (
    <div className="questions approval" role="group" aria-label={t('{bot} asks to {question}', { bot: bot.name, question: card.question })}>
      <div className="questions-head">
        <PowerMark power={approval.power} name={approval.powerName} />
        <span className="approval-who grow">
          <b>{asks ? t('{by} asks', { by: asks.by }) : t('{bot} needs you', { bot: bot.name })}</b> · {approval.powerName}
        </span>
        {waiting.length > 1 && (
          <span className="approval-pager">
            {/* Not while an answer is on its way, nor while a mail is being changed: both belong to the card in front. */}
            <button className="icon back" title={t('The one before')} disabled={index === 0 || busy || editing || videoChanged || !!video?.open} onClick={() => setAt(index - 1)}>
              <Icon name="chevron" size={13} />
            </button>
            <span className="faint">{t('{at} of {count}', { at: index + 1, count: waiting.length })}</span>
            <button className="icon" title={t('The next one')} disabled={index === waiting.length - 1 || busy || editing || videoChanged || !!video?.open} onClick={() => setAt(index + 1)}>
              <Icon name="chevron" size={13} />
            </button>
          </span>
        )}
      </div>
      <div className="question-text">{asks ? asks.title : card.question}</div>
      {/* The service's own account of it, unless what it is about (the mail) is shown below anyway. */}
      {asks?.message && plain && <div className="service-says"><Markdown text={asks.message} /></div>}
      {!plain && (
        <div className={`action-sheet${shownVideo ? ' video' : ''}`}>
          <ActionView card={card} edit={editing && card.kind === 'mail' ? { subject, body, setSubject, setBody } : undefined} botId={bot.id} video={{ edit: video, set: setVideo, busy }} />
        </div>
      )}
      <div className="approval-foot">
        {videoChanged ? (
          <span className="approval-why changed">
            <Icon name="compose" size={12} /> {t('You changed this video.')}{' '}
            <a href="#" onClick={(e) => (e.preventDefault(), setVideo(null))}>{t('Undo')}</a>
          </span>
        ) : (
          <span className="approval-why">
            {card.why}
            {approval.from ? ` ${t('Asked from {from}.', { from: approval.from })}` : ''}
            {!asks && (
              <>
                {' '}
                <a href={settings}>{t('Change')}</a>
              </>
            )}
          </span>
        )}
        {asks && <ServiceChoices question={asks} busy={busy || !connected} answer={(option) => answer(asks.options.find((o) => o.id === option)?.no ? 'decline' : 'allow', option)} />}
        <div className="questions-foot" hidden={!!asks}>
          <button className="ghost" disabled={busy || !connected} onClick={() => answer('decline')}>
            {card.kind === 'mail' ? t('Don’t send') : t('Not now')}
          </button>
          {(card.kind === 'mail' || approval.orDraft) && <button disabled={busy || !connected} onClick={() => answer('draft')}>{t('Save as draft')}</button>}
          {card.kind === 'mail' && !editing && <button disabled={busy || !connected} onClick={edit}>{t('Edit')}</button>}
          {shownVideo?.path && !video?.open && (
            <button disabled={busy || !connected} onClick={() => setVideo({ ...(video ?? editOf(shownVideo, true)), open: true })}>{t('Edit')}</button>
          )}
          {/* Done closes the fields and keeps what was changed in them; Undo puts the video back as it was. */}
          {video?.open && (
            <button disabled={busy} onClick={() => setVideo(videoChanged ? { ...video, open: false } : null)}>{t('Done')}</button>
          )}
          <button className="primary" title={!connected ? t('Offline') : undefined} disabled={busy || !connected || (!!video && !video.title.trim())} onClick={() => answer('allow')}>
            {yesLabel(shownVideo && video ? { ...card, video: { ...shownVideo, publishAt: video.publishAt ?? undefined } } : card)}
          </button>
        </div>
      </div>
    </div>
  )
}

const MARKS: Record<ApprovalAnswer, 'check' | 'x' | 'compose' | 'info'> = { allowed: 'check', declined: 'x', drafted: 'compose', failed: 'info' }

/**
 * The owner's answer to something the bot asked them to allow, in the conversation: the app and
 * how it went, then what was asked, as it was answered. A mail shows its first lines, and folds
 * to its subject when it was not sent. Answers from older servers kept no card: a line.
 */
export function Answered({ id, at, said, botId }: { id: number; at: number; said: AnswerSaid; botId?: string }) {
  const [open, setOpen] = useState(false)
  const [long, setLong] = useState(false)
  const text = useRef<HTMLDivElement>(null)
  const card = said.card
  const mail = card?.kind === 'mail' ? card : undefined
  const folded = !!mail && said.answer === 'declined'
  // Whether the mail has more than its first lines: then it can be opened whole.
  useLayoutEffect(() => {
    const shown = text.current
    if (shown && !open) setLong(shown.scrollHeight > shown.clientHeight + 2)
  }, [mail?.body, open])
  if (!card) return <AnsweredLine id={id} said={said} />
  // An answer about an upload: the upload's own card in the conversation shows it, as it goes.
  if (said.upload) return null

  const foot =
    said.answer === 'failed' ? (
      <div className="action-foot failed"><Icon name="info" size={13} /> {said.outcome || t('It could not be done.')}</div>
    ) : said.answer === 'drafted' ? (
      <div className="action-foot">{draftedLine(said)}</div>
    ) : said.edited ? (
      <div className="action-foot"><Icon name="compose" size={12} /> {t('You changed it before it went.')}</div>
    ) : null

  return (
    <div data-item={id} className={`action-card ${said.answer}`}>
      <div className="action-head">
        <PowerMark power={said.power} name={said.powerName} />
        <b className="grow">{said.powerName}</b>
        <span className={`action-outcome ${said.answer}`}>
          <Icon name={MARKS[said.answer]} size={13} />
          {outcomeWord(said.answer, card)}
        </span>
        <span className="action-time" title={new Date(at).toLocaleString(locale())}>{shortWhen(at)}</span>
      </div>
      {/* What it was, in a line, where the card does not say it all: an answer to an invitation, one time of a series. */}
      {card.kind !== 'mail' && <div className="action-what">{said.what}</div>}
      <div className="action-body">
        {mail ? <MailView card={mail} text={folded && !open ? 'none' : open ? 'all' : 'start'} textRef={text} clipped={long} /> : <ActionView card={card} answer={said.answer} botId={botId} />}
      </div>
      {mail && (folded || open || long) && (
        <button className="action-more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t('Show less') : folded ? t('Show the mail') : t('Show the whole mail')}
          <Icon name="chevron" size={12} />
        </button>
      )}
      {foot}
    </div>
  )
}

/** An answer from a server that kept no card: what it was, and how it went, in a line. */
function AnsweredLine({ id, said }: { id: number; said: AnswerSaid }) {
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
