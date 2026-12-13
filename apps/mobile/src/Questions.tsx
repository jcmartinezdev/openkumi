import { useEffect, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { Bot, Question, Thread } from '@openkumi/shared'
import { clearFlag } from '@openkumi/client/attention'
import { type AskedState, type Asking, type Reply, answerWords, replied } from '@openkumi/client/questions'
import { locale, richText, t } from '@openkumi/client/i18n'
import { Glyph } from './icons'
import { useTextScale } from './prefs'
import { type Theme, useTheme } from './theme'

/**
 * What the bot asked with ask_user, as the last thing in the conversation for as long as it waits
 * for the answer: one question in front at a time, the answers so far over it as a line each, and
 * its options to tap. It scrolls with the chat, so what led to it can be read above it.
 * "Something else…" has the composer write an answer instead of a message, so there is only ever
 * one place to type and the keyboard pushes only that.
 */
export function Questions({ bot, thread, asking, connected, onError, writeOwn }: { bot: Bot; thread: Thread; asking: Asking; connected: boolean; onError: (message: string) => void; writeOwn: () => void }) {
  const theme = useTheme()
  const scale = useTextScale()
  const { questions, answering, sending } = asking
  // Going on to the next question by itself, a moment after one answer was chosen, so that the choice is seen.
  const onward = useRef<ReturnType<typeof setTimeout>>(undefined)
  // Not into other questions that took these ones' place meanwhile.
  useEffect(() => () => clearTimeout(onward.current), [questions])
  if (!answering) return null
  const { at, question, reply, last } = answering
  const several = questions.length > 1
  const sendable = answering.ready && !sending && connected
  const written = reply.written.trim()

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
  const accent = theme.runText

  if (asking.sendDestination) return (
    <View accessibilityLabel={t('{name} asks', { name: bot.name })} style={{ gap: 10 }}>
      <View style={styles.head}>
        <Text style={{ flex: 1, color: theme.text, fontSize: 16 * scale, fontWeight: '600' }}>{question.question}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Clear this without answering')} hitSlop={10} style={styles.clear} onPress={() => clearFlag(thread.id).catch((e) => onError((e as Error).message))}>
          <Glyph name="x" size={15} color={theme.muted} />
        </Pressable>
      </View>
      {question.options.map((option, i) => (
        <Pressable key={option.label} accessibilityRole="button" disabled={!connected || sending} onPress={() => asking.sendDestination?.(option.label)}
          style={({ pressed }) => [styles.option, { backgroundColor: i ? theme.raised : theme.freshTint, borderColor: i ? theme.border : theme.accent, opacity: pressed || !connected || sending ? 0.6 : 1 }]}>
          <Glyph name={i ? 'file' : 'table'} size={19} color={i ? theme.muted : theme.accent} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ color: theme.text, fontWeight: '600', fontSize: 15 * scale }}>{option.label}</Text>
            {!i && <Text style={{ color: theme.accent, fontSize: 12 * scale }}>{t('Recommended')}</Text>}
            {!!option.description && <Text style={{ color: theme.muted, fontSize: 13.5 * scale }}>{option.description}</Text>}
          </View>
          <Glyph name="chevron" size={14} color={theme.muted} />
        </Pressable>
      ))}
    </View>
  )

  return (
    <View accessibilityLabel={t('{name} asks', { name: bot.name })} style={[styles.card, { backgroundColor: theme.runTint, borderColor: theme.border }]}>
      <View style={styles.head}>
        <Text style={[styles.eyebrow, { flex: 1, color: accent }]} numberOfLines={1}>{question.header ? t('{name} asks · {header}', { name: bot.name, header: question.header }) : t('{name} asks', { name: bot.name })}</Text>
        {several && <Text accessibilityLabel={t('Question {number} of {total}', { number: at + 1, total: questions.length })} style={{ color: theme.muted, fontSize: 12.5, fontVariant: ['tabular-nums'] }}>{t('{number} of {total}', { number: at + 1, total: questions.length })}</Text>}
        <Pressable accessibilityRole="button" accessibilityLabel={t('Clear this without answering')} hitSlop={10} style={styles.clear} onPress={() => clearFlag(thread.id).catch((e) => onError((e as Error).message))}>
          <Glyph name="x" size={15} color={theme.muted} weight={2} />
        </Pressable>
      </View>
      {/* What was answered before this one, a line each, to go back to. */}
      {questions.slice(0, at).map((before, i) => {
        const answer = answering.replies[i]
        const words = replied(answer) ? answerWords(before, answer) : t('Skipped')
        return (
          <View key={i} style={[styles.done, { backgroundColor: theme.bubble }]}>
            {replied(answer) ? <Glyph name="check" size={13} color={theme.ok} weight={2.4} /> : <View style={[styles.dash, { backgroundColor: theme.faint }]} />}
            <Text style={{ flex: 1, color: replied(answer) ? theme.text : theme.faint, fontSize: 13.5 * scale }} numberOfLines={1}>
              {before.header ? richText('<b>{header}:</b> {answer}', { header: before.header, answer: words, b: (s) => <Text style={{ fontWeight: '600' }}>{s}</Text> }) : words}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Change the answer to “{question}”', { question: before.question })} hitSlop={8} onPress={() => go(i)}>
              <Text style={{ color: accent, fontSize: 13.5, fontWeight: '600' }}>{t('Change')}</Text>
            </Pressable>
          </View>
        )
      })}
      <Text style={{ color: theme.text, fontSize: 16 * scale, lineHeight: 22 * scale, fontWeight: '600' }}>{question.question}</Text>
      {question.multiple && <Text style={{ color: theme.muted, fontSize: 13, marginTop: -2 }}>{t('Choose any that fit.')}</Text>}
      <View style={styles.options}>
        {/* The options as a group of their own; an answer of one's own is not one of them. */}
        {question.options.length > 0 && (
          <View style={styles.options} accessibilityRole={question.multiple ? undefined : 'radiogroup'}>
            {question.options.map((option) => (
              <Option key={option.label} label={option.label} about={option.description} on={reply.chosen.includes(option.label)} box={question.multiple} theme={theme} scale={scale} onPress={() => pick(option.label)} />
            ))}
          </View>
        )}
        {/* An answer of one's own, written in the composer under the chat. */}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: asking.writing }}
          style={({ pressed }) => [styles.option, styles.own, { borderColor: asking.writing ? accent : theme.border, borderStyle: asking.writing ? 'solid' : 'dashed' }, pressed && { opacity: 0.7 }]}
          onPress={own}
        >
          <View style={styles.pen}><Glyph name="compose" size={16} color={asking.writing ? accent : theme.muted} /></View>
          <Text style={{ flex: 1, color: written && !asking.writing ? theme.text : theme.muted, fontSize: 15.5 * scale, lineHeight: 21 * scale }}>
            {asking.writing ? t('Writing your answer below') : written ? t('“{words}”', { words: written }) : !question.options.length ? t('Write your answer') : question.multiple ? t('Something else, too…') : t('Something else…')}
          </Text>
        </Pressable>
      </View>
      <View style={styles.foot}>
        <View style={{ flex: 1 }} />
        {at > 0 && (
          <Pressable accessibilityRole="button" hitSlop={4} style={[styles.button, { borderColor: theme.border }]} onPress={() => go(at - 1)}>
            <Text style={{ color: theme.text, fontSize: 14, fontWeight: '500' }}>{t('Back')}</Text>
          </Pressable>
        )}
        {!last && (
          <Pressable accessibilityRole="button" hitSlop={4} style={[styles.button, replied(reply) ? { backgroundColor: theme.primary, borderColor: 'transparent' } : { borderColor: theme.border }]} onPress={() => go(at + 1)}>
            <Text style={{ color: replied(reply) ? theme.onPrimary : theme.text, fontSize: 14, fontWeight: '600' }}>{replied(reply) ? t('Next') : t('Skip')}</Text>
          </Pressable>
        )}
        {last && (
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !sendable }} disabled={!sendable} hitSlop={4} style={[styles.button, { backgroundColor: theme.primary, borderColor: 'transparent', opacity: sendable ? 1 : 0.35 }]} onPress={asking.send}>
            <Text style={{ color: theme.onPrimary, fontSize: 14, fontWeight: '600' }}>{several ? t('Send answers') : t('Send answer')}</Text>
          </Pressable>
        )}
      </View>
    </View>
  )
}

function Option({ label, about, on, box, theme, scale, onPress }: { label: string; about: string; on: boolean; box: boolean; theme: Theme; scale: number; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole={box ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: on }}
      accessibilityLabel={about ? `${label}, ${about}` : label}
      style={({ pressed }) => [styles.option, { backgroundColor: theme.raised, borderColor: on ? theme.runText : theme.border }, pressed && { opacity: 0.7 }]}
      onPress={onPress}
    >
      <View style={[styles.mark, { borderRadius: box ? 6 : 11 }, on ? { backgroundColor: theme.primary, borderColor: 'transparent' } : { borderColor: theme.faint }]}>
        {on && <Glyph name="check" size={13} color={theme.onPrimary} weight={2.6} />}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.text, fontSize: 15.5 * scale, lineHeight: 21 * scale, fontWeight: on ? '600' : '400' }}>{label}</Text>
        {!!about && <Text style={{ color: theme.muted, fontSize: 13.5 * scale, lineHeight: 18 * scale }}>{about}</Text>}
      </View>
    </Pressable>
  )
}

/** What the composer says over its words while it writes an answer to the card's question, and how to go back to a message. */
export function WritingAnswer({ asking, theme }: { asking: Asking; theme: Theme }) {
  const { answering, questions } = asking
  if (!answering || !asking.writing) return null
  // What it answers, by the question's name, or its words when it has none.
  const header = answering.question.header || answering.question.question
  const number = answering.at + 1
  const total = questions.length
  return (
    <View style={[styles.writing, { borderBottomColor: theme.border }]}>
      <Glyph name="compose" size={13} color={theme.runText} />
      <Text style={{ flex: 1, color: theme.runText, fontSize: 13, fontWeight: '600' }} numberOfLines={1}>
        {total > 1 ? t('Your answer · {header}, {number} of {total}', { header, number, total }) : t('Your answer · {header}', { header })}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Write a message instead')} hitSlop={10} onPress={() => asking.setWriting(false)}>
        <Glyph name="x" size={13} color={theme.muted} weight={2} />
      </Pressable>
    </View>
  )
}

/**
 * Where the bot asked, in the conversation, once the card is gone: with what the owner answered (it
 * stands where their answer is), or saying it was not answered. Folded, each question takes a line;
 * unfolded, the whole question and every option it offered, those chosen checked.
 */
export function AskedRecord({ questions, replies, state, at, theme, scale }: { questions: Question[]; replies?: Reply[]; state?: AskedState; at?: number; theme: Theme; scale: number }) {
  const [open, setOpen] = useState(false)
  const answered = !!replies
  const label = answered ? t('You answered') : state === 'unanswered' ? t('Asked you · not answered') : t('Asked you')
  // Read out as a whole, with each answer in words, folded or not: the checks drawn when unfolded say nothing to VoiceOver.
  // Unfolded, the options it offered are read too.
  const spoken = [
    label,
    ...questions.map((question, i) =>
      [question.question, open && question.options.map((option) => option.label).join(', '), !answered ? '' : replied(replies?.[i]) ? t('{option}, your answer', { option: answerWords(question, replies?.[i]) }) : t('Skipped')].filter(Boolean).join('. '),
    ),
  ].join('. ')
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={spoken} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={[styles.asked, { borderColor: theme.border }]}>
      <View style={styles.askedHead}>
        {answered && <Glyph name="check" size={12} color={theme.ok} weight={2.4} />}
        <Text style={[styles.eyebrow, { flex: 1, color: answered ? theme.ok : theme.faint }]} numberOfLines={1}>{label}</Text>
        {at !== undefined && <Text style={{ color: theme.faint, fontSize: 12.5 }}>{new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</Text>}
        <View style={open && { transform: [{ rotate: '180deg' }] }}><Glyph name="down" size={13} color={theme.faint} weight={2.2} /></View>
      </View>
      {questions.map((question, i) => {
        const reply = replies?.[i]
        const written = reply?.written.trim()
        return (
          <View key={i} style={[styles.askedQuestion, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border, paddingTop: 8 }]}>
            {!!question.header && <Text style={[styles.eyebrow, { color: theme.faint, fontSize: 10.5 }]}>{question.header}</Text>}
            <Text style={{ color: answered ? theme.muted : theme.faint, fontSize: 14.5 * scale, lineHeight: 20 * scale }} numberOfLines={open ? undefined : 1}>{question.question}</Text>
            {open && question.options.length > 0 && (
              <View style={styles.askedOptions}>
                {question.options.map((option) => {
                  const on = !!reply?.chosen.includes(option.label)
                  return (
                    <View key={option.label} style={styles.askedOption}>
                      <View style={[styles.mark, { width: 17, height: 17, borderRadius: question.multiple ? 5 : 9, borderWidth: 1.3 }, on ? { backgroundColor: theme.ok, borderColor: 'transparent' } : { borderColor: theme.faint }]}>
                        {on && <Glyph name="check" size={10} color={theme.bg} weight={3} />}
                      </View>
                      <Text style={{ flex: 1, color: on ? theme.text : theme.faint, fontSize: 14.5 * scale, fontWeight: on ? '600' : '400' }}>{option.label}</Text>
                    </View>
                  )
                })}
              </View>
            )}
            {answered && !replied(reply) && (
              <View style={[styles.answer, styles.skipped, { borderColor: theme.border }]}>
                <Text style={{ color: theme.faint, fontSize: 14.5 * scale, fontStyle: 'italic' }}>{t('Skipped')}</Text>
              </View>
            )}
            {answered && replied(reply) && (!open || !!written) && (
              <View style={[styles.answer, { backgroundColor: theme.bubble }]}>
                {open && <Glyph name="compose" size={12} color={theme.faint} />}
                <Text style={{ flexShrink: 1, color: theme.text, fontSize: 15 * scale, lineHeight: 20 * scale }}>{open ? t('“{words}”', { words: written! }) : answerWords(question, reply)}</Text>
              </View>
            )}
          </View>
        )
      })}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: { gap: 8, marginTop: 6, marginBottom: 10, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 20 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 22 },
  eyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 0.5, textTransform: 'uppercase' },
  clear: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  done: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32, paddingHorizontal: 10, borderRadius: 11 },
  dash: { width: 9, height: 1.5, marginHorizontal: 2, borderRadius: 1 },
  options: { gap: 6 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 44, paddingVertical: 8, paddingLeft: 11, paddingRight: 12, borderWidth: 1, borderRadius: 14 },
  own: { backgroundColor: 'transparent' },
  pen: { width: 22, alignItems: 'center' },
  mark: { width: 22, height: 22, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  button: { height: 36, paddingHorizontal: 16, borderWidth: StyleSheet.hairlineWidth, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  writing: { flexDirection: 'row', alignItems: 'center', gap: 7, marginHorizontal: 16, marginTop: 10, paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  asked: { marginVertical: 6, paddingHorizontal: 14, paddingTop: 9, paddingBottom: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 18 },
  askedHead: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 20 },
  askedQuestion: { marginTop: 8, gap: 1 },
  askedOptions: { gap: 6, marginTop: 8 },
  askedOption: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  answer: { alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '88%', marginTop: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 },
  skipped: { borderWidth: 1, borderStyle: 'dashed' },
})
