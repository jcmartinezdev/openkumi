import { useEffect, useRef, useState } from 'react'
import type { Bot, Question, Thread } from '@openkumi/shared'
import { clearFlag } from '@openkumi/client/attention'
import { type AskedState, type Asking, type Reply, answerWords, replied } from '@openkumi/client/questions'
import { locale, richText, t } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { BotReaction } from './Reactions'

/**
 * What the bot asked with ask_user, as the last thing in the conversation for as long as it waits
 * for the answer: one question in front at a time, the answers so far over it as a line each, and
 * its options to press. "Something else…" has the composer write an answer instead of a message.
 * The answers go to the bot as a message once the last is answered; writing to the bot instead
 * closes the card too.
 */
export function Questions({ bot, thread, asking, connected, setError, writeOwn }: { bot: Bot; thread: Thread; asking: Asking; connected: boolean; setError: (message: string) => void; writeOwn: () => void }) {
  const { questions, answering, sending } = asking
  // Going on to the next question by itself, a moment after one answer was chosen, so that the choice is seen.
  const onward = useRef<ReturnType<typeof setTimeout>>(undefined)
  // Not into other questions that took these ones' place meanwhile.
  useEffect(() => () => clearTimeout(onward.current), [questions])
  if (!answering) return null
  const { at, question, reply, last } = answering
  const several = questions.length > 1

  const pick = (label: string) => {
    clearTimeout(onward.current)
    if (asking.writing && !question.multiple) asking.setWriting(false)
    answering.pick(label)
    if (!question.multiple && !last && !reply.chosen.includes(label)) onward.current = setTimeout(() => asking.go(at + 1), 220)
  }
  const go = (to: number) => (clearTimeout(onward.current), asking.go(to))
  const own = () => {
    clearTimeout(onward.current)
    asking.setWriting(true)
    writeOwn()
  }
  const written = reply.written.trim()

  if (asking.sendDestination) return (
    <div className="questions in-chat dashboard-choice" role="group" aria-label={t('{name} asks', { name: bot.name })}>
      <div className="questions-head">
        <span className="question-text grow">{question.question}</span>
        <button className="icon" aria-label={t('Clear this without answering')} onClick={() => clearFlag(thread.id).catch((e) => setError(e.message))}>
          <Icon name="x" size={14} />
        </button>
      </div>
      {question.options.map((option, i) => (
        <button key={option.label} className="destination" disabled={!connected || sending} onClick={() => asking.sendDestination?.(option.label)}>
          <span className="rc-tile"><Icon name={i ? 'file' : 'table'} size={18} /></span>
          <span className="rc-main">
            <strong>{option.label}{!i && <small>{t('Recommended')}</small>}</strong>
            {option.description && <span className="question-about">{option.description}</span>}
          </span>
          <Icon name="chevron" size={15} />
        </button>
      ))}
    </div>
  )

  return (
    <div className="questions in-chat" role="group" aria-label={t('{name} asks', { name: bot.name })}>
      <div className="questions-head">
        <span className="eyebrow grow">{question.header ? t('{name} asks · {header}', { name: bot.name, header: question.header }) : t('{name} asks', { name: bot.name })}</span>
        {several && <span className="faint" aria-label={t('Question {n} of {total}', { n: at + 1, total: questions.length })}>{t('{n} of {total}', { n: at + 1, total: questions.length })}</span>}
        <button className="icon" title={t('Clear this without answering')} aria-label={t('Clear this without answering')} onClick={() => clearFlag(thread.id).catch((e) => setError(e.message))}>
          <Icon name="x" size={14} />
        </button>
      </div>
      {/* What was answered before this one, a line each, to go back to. */}
      {questions.slice(0, at).map((before, i) => {
        const answer = answering.replies[i]
        const words = replied(answer) ? answerWords(before, answer) : t('Skipped')
        return (
          <div key={i} className={`question-done ${replied(answer) ? '' : 'skipped'}`}>
            <Icon name={replied(answer) ? 'check' : 'minus'} size={12} />
            <span className="grow">{before.header ? richText('<b>{header}:</b> {answer}', { header: before.header, answer: words, b: (s) => <strong>{s}</strong> }) : words}</span>
            <button className="quiet" aria-label={t('Change the answer to “{question}”', { question: before.question })} onClick={() => go(i)}>{t('Change')}</button>
          </div>
        )
      })}
      <div className="question-text">{question.question}</div>
      {question.multiple && <div className="faint question-hint">{t('Choose any that fit.')}</div>}
      <div className="question-options">
        {/* The options as a group of their own; an answer of one's own is not one of them. */}
        {question.options.length > 0 && (
        <div className="question-choices" role={question.multiple ? 'group' : 'radiogroup'} aria-label={question.multiple ? t('Choose any that fit') : t('Choose one')}>
        {question.options.map((option) => {
          const on = reply.chosen.includes(option.label)
          return (
            <button key={option.label} role={question.multiple ? 'checkbox' : 'radio'} aria-checked={on} className={`question-option ${on ? 'on' : ''}`} onClick={() => pick(option.label)}>
              <span className={`question-mark ${question.multiple ? 'box' : ''}`}>{on && <Icon name="check" size={11} />}</span>
              <span className="question-label">{option.label}</span>
              {option.description && <span className="question-about">{option.description}</span>}
            </button>
          )
        })}
        </div>
        )}
        {/* An answer of one's own, written in the composer under the conversation. */}
        <button className={`question-option own ${asking.writing ? 'on' : ''} ${written ? 'written' : ''}`} aria-pressed={asking.writing} onClick={own}>
          <span className="question-mark pen"><Icon name="compose" size={12} /></span>
          <span className="question-label">
            {asking.writing ? t('Writing your answer below') : written ? t('“{words}”', { words: written }) : !question.options.length ? t('Write your answer') : question.multiple ? t('Something else, too…') : t('Something else…')}
          </span>
        </button>
      </div>
      <div className="questions-foot">
        <span className="grow" />
        {at > 0 && <button onClick={() => go(at - 1)}>{t('Back')}</button>}
        {!last && <button className={replied(reply) ? 'primary' : ''} onClick={() => go(at + 1)}>{replied(reply) ? t('Next') : t('Skip')}</button>}
        {last && (
          <button className="primary" title={!connected ? t('Offline') : undefined} disabled={!answering.ready || sending || !connected} onClick={asking.send}>
            {several ? t('Send answers') : t('Send answer')}
          </button>
        )}
      </div>
    </div>
  )
}

/** What the composer says over itself while it writes an answer to the question in front, and how to go back to a message. */
export function WritingAnswer({ asking }: { asking: Asking }) {
  const { answering, questions } = asking
  if (!answering || !asking.writing) return null
  // What it answers, by the question's name, or its words when it has none.
  const header = answering.question.header || answering.question.question
  const n = answering.at + 1
  const total = questions.length
  return (
    <div className="composer-answering">
      <Icon name="compose" size={13} />
      <span className="grow">
        {total > 1 ? t('Your answer · {header}, {n} of {total}', { header, n, total }) : t('Your answer · {header}', { header })}
      </span>
      <button className="icon" title={t('Write a message instead')} aria-label={t('Write a message instead')} onClick={() => asking.setWriting(false)}>
        <Icon name="x" size={13} />
      </button>
    </div>
  )
}

/**
 * Where the bot asked, in the conversation, once the card is gone: with what the owner answered (it
 * stands where their answer is), or saying it was not answered. Folded, each question takes a line;
 * unfolded, the whole question and every option it offered, those chosen checked.
 */
export function AskedRecord({ id, questions, replies, state, at, reaction, name = '' }: { id: number; questions: Question[]; replies?: Reply[]; state?: AskedState; at?: number; /** What the bot put on the answers. */ reaction?: string; name?: string }) {
  const [open, setOpen] = useState(false)
  const answered = !!replies
  const label = answered ? t('You answered') : state === 'unanswered' ? t('Asked you · not answered') : t('Asked you')
  return (
    <div data-item={id} className={`msg asked ${answered ? 'answered' : ''} ${open ? 'open' : ''} ${reaction ? 'reacted' : ''}`}>
      <button className="asked-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={answered ? 'check' : 'message'} size={13} />
        <span className="eyebrow grow">{label}</span>
        {at !== undefined && <span className="faint asked-time">{new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</span>}
        <Icon name="chevron" size={12} />
      </button>
      {questions.map((question, i) => {
        const reply = replies?.[i]
        const written = reply?.written.trim()
        return (
          <div key={i} className="asked-question">
            {question.header && <div className="asked-header">{question.header}</div>}
            <div className="asked-text">{question.question}</div>
            {open && question.options.length > 0 && (
              <ul className="asked-options">
                {question.options.map((option) => {
                  const on = !!reply?.chosen.includes(option.label)
                  return (
                    <li key={option.label} className={on ? 'on' : ''} aria-label={on ? t('{option}, your answer', { option: option.label }) : undefined}>
                      <span className={`question-mark ${question.multiple ? 'box' : ''}`}>{on && <Icon name="check" size={10} />}</span>
                      {option.label}
                    </li>
                  )
                })}
              </ul>
            )}
            {answered && !replied(reply) && <span className="asked-answer skipped">{t('Skipped')}</span>}
            {answered && replied(reply) && (open ? !!written && <span className="asked-answer"><Icon name="compose" size={12} />{t('“{words}”', { words: written })}</span> : <span className="asked-answer">{answerWords(question, reply)}</span>)}
          </div>
        )
      })}
      {reaction && <BotReaction emoji={reaction} name={name} />}
    </div>
  )
}
