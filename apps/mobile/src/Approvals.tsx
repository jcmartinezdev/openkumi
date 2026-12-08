import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, type TextInputInstance, View } from 'react-native'
import { useRouter } from 'expo-router'
import type { AnswerSaid, ApprovalAnswer, ApprovalCard, Bot, Thread, VideoPrivacy } from '@openkumi/shared'
import { MAIL_LINES, calendarColour, dayTile, detailKind, eventShown, hueOf, initials, outcomeWord, person, shortWhen, yesLabel } from '@openkumi/client/actionCards'
import { answerApproval, answered, draftedLine, openApprovals, usePowerIcon } from '@openkumi/client/approvals'
import { Glyph, SuperpowerIcon } from './icons'
import { Sheet } from './PageView'
import { useTextScale } from './prefs'
import { type Theme, useAppearance, useTheme } from './theme'
import { type VideoEdit, VideoEditor, VideoLine, VideoView, changedFrom, editOf, withEdit } from './Videos'
import { richText, t } from '@openkumi/client/i18n'

/** A superpower's icon on a card, or its first letter while it comes or when it has none. */
function PowerMark({ power, name, size = 20 }: { power?: string; name: string; size?: number }) {
  const icon = usePowerIcon(power)
  return <SuperpowerIcon power={{ icon, name }} size={size} />
}

/** Someone's round mark: their initials, in a colour of their own that reads on a light or a dark card. */
function Avatar({ who, size = 32 }: { who: string; size?: number; theme: Theme }) {
  const hue = hueOf(who)
  const dark = useAppearance() === 'dark'
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: `hsla(${hue}, 70%, 55%, ${dark ? 0.28 : 0.2})` }}>
      <Text style={{ color: dark ? `hsl(${hue}, 70%, 82%)` : `hsl(${hue}, 45%, 32%)`, fontSize: size * 0.38, fontWeight: '600' }}>{initials(who)}</Text>
    </View>
  )
}

/**
 * Whether a mail's text may run past the lines an answered card shows of it. A guess, made for the
 * widest letters on the narrowest iPhone, so a mail cut off can always be opened: a button too many
 * only opens the same mail. Larger text fits fewer letters on a line.
 */
const runsLong = (body: string, scale: number) => body.split('\n').reduce((lines, paragraph) => lines + Math.max(1, Math.ceil((paragraph.length * scale) / 24)), 0) > MAIL_LINES

type MailCard = Extract<ApprovalCard, { kind: 'mail' }>

/** Everyone a mail goes to on one line of its head, in full: where a mail goes is what the owner checks. */
function People({ label, list, theme, scale, size = 14 }: { label: string; list: string[]; theme: Theme; scale: number; size?: number }) {
  return (
    <Text selectable style={{ flexShrink: 1, color: theme.text, fontSize: size * scale, lineHeight: (size + 5) * scale }}>
      <Text style={{ color: theme.faint }}>{label} </Text>
      {list.map((who, i) => {
        const { name, address } = person(who)
        return (
          <Text key={i}>
            {i > 0 && ', '}
            <Text style={{ fontWeight: '600' }}>{name || address}</Text>
            {!!name && <Text style={{ color: theme.faint, fontSize: (size - 1.5) * scale }}> {address}</Text>}
          </Text>
        )
      })}
    </Text>
  )
}

/** A mail as it would go, or went: who it is to, the subject, and as much of the text as `text` says. `action` stands at the end of its head. */
function MailView({ card, text = 'all', action, theme, scale }: { card: MailCard; text?: 'all' | 'start' | 'none'; action?: ReactNode; theme: Theme; scale: number }) {
  return (
    <View>
      <View style={styles.mailHead}>
        <Avatar who={card.to[0] ?? '?'} theme={theme} />
        <View style={{ flex: 1, gap: 1 }}>
          <People label={t('To')} list={card.to} theme={theme} scale={scale} />
          {card.cc.length > 0 && <People label={t('Cc')} list={card.cc} theme={theme} scale={scale} />}
          {card.bcc.length > 0 && <People label={t('Bcc')} list={card.bcc} theme={theme} scale={scale} />}
          <Text style={{ color: theme.faint, fontSize: 12.5 * scale }}>{t('From {address}', { address: card.from })}</Text>
        </View>
        {action}
      </View>
      <Text selectable style={[styles.subject, { color: theme.text, fontSize: 15 * scale, lineHeight: 20 * scale, paddingBottom: text === 'none' ? 12 : 0 }]}>{card.subject || t('(no subject)')}</Text>
      {text !== 'none' && (
        <Text selectable numberOfLines={text === 'start' ? MAIL_LINES : undefined} style={[styles.mailText, { color: theme.text, fontSize: 14 * scale, lineHeight: 20 * scale }]}>
          {card.body}
        </Text>
      )}
    </View>
  )
}

/**
 * A mail as its owner changes it before it goes, full screen: who it goes to and who it is from, as
 * the bot wrote them, then its subject and its text, to change.
 */
function MailEditor({ card, subject, body, setSubject, setBody, theme, scale }: { card: MailCard; subject: string; body: string; setSubject: (subject: string) => void; setBody: (body: string) => void; theme: Theme; scale: number }) {
  const text = useRef<TextInputInstance>(null)
  const row = [styles.editRow, { borderBottomColor: theme.border }]
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 48 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets>
      <View style={row}><People label={t('To')} list={card.to} theme={theme} scale={scale} size={15} /></View>
      {card.cc.length > 0 && <View style={row}><People label={t('Cc')} list={card.cc} theme={theme} scale={scale} size={15} /></View>}
      {card.bcc.length > 0 && <View style={row}><People label={t('Bcc')} list={card.bcc} theme={theme} scale={scale} size={15} /></View>}
      <View style={row}>
        <Text style={{ flexShrink: 1, color: theme.muted, fontSize: 15 * scale, lineHeight: 20 * scale }}>
          {richText('<faint>From </faint>{address}', { faint: (inside) => <Text style={{ color: theme.faint }}>{inside}</Text>, address: card.from })}
        </Text>
      </View>
      <View style={[row, { alignItems: 'center' }]}>
        <Text style={{ color: theme.faint, fontSize: 15 * scale }}>{t('Subject')}</Text>
        <TextInput
          accessibilityLabel={t('Subject')}
          value={subject}
          onChangeText={setSubject}
          placeholder={t('Subject')}
          placeholderTextColor={theme.faint}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => text.current?.focus()}
          style={{ flex: 1, padding: 0, color: theme.text, fontSize: 15 * scale, fontWeight: '600' }}
        />
      </View>
      <TextInput
        ref={text}
        accessibilityLabel={t('The mail')}
        value={body}
        onChangeText={setBody}
        multiline
        scrollEnabled={false}
        placeholder={t('The mail')}
        placeholderTextColor={theme.faint}
        autoCapitalize="sentences"
        style={[styles.editText, { color: theme.text, fontSize: 16 * scale, lineHeight: 22 * scale }]}
      />
    </ScrollView>
  )
}

/** One line of an event: a small glyph, then what it says. */
function EventRow({ glyph, theme, scale, children }: { glyph: Parameters<typeof Glyph>[0]['name']; theme: Theme; scale: number; children: ReactNode }) {
  return (
    <View style={styles.eventRow}>
      <View style={{ paddingTop: 2 * scale }}><Glyph name={glyph} size={14} color={theme.faint} /></View>
      <View style={{ flex: 1 }}>{typeof children === 'string' ? <Text style={{ color: theme.muted, fontSize: 13.5 * scale, lineHeight: 19 * scale }}>{children}</Text> : children}</View>
    </View>
  )
}

/** An event: a tile with its day, then its title, when (and when it was, when it moves), where, who is invited, and the rest. */
function EventView({ card, answer, theme, scale }: { card: Extract<ApprovalCard, { kind: 'event' }>; answer?: ApprovalAnswer; theme: Theme; scale: number }) {
  const shown = eventShown(card, answer)
  if (!shown) return null
  const { event, was, gone } = shown
  const tile = dayTile(event.day)
  const colour = calendarColour(card)
  const details = (event.details ?? []).map(detailKind)
  const plain = { color: theme.muted, fontSize: 13.5 * scale, lineHeight: 19 * scale }
  // What it had before it changes: struck out, above what it will have.
  const struck = { color: theme.faint, textDecorationLine: 'line-through' as const }
  return (
    <View style={styles.event}>
      <View style={[styles.tile, { borderColor: theme.border, backgroundColor: theme.bg, opacity: gone ? 0.55 : 1 }]}>
        {tile ? (
          <>
            <Text style={[styles.tileMonth, { backgroundColor: gone ? theme.faint : colour }]}>{tile.month}</Text>
            <Text style={{ color: theme.text, fontSize: 22, fontWeight: '600', paddingTop: 5, textAlign: 'center' }}>{tile.date}</Text>
            <Text style={{ color: theme.muted, fontSize: 11, paddingBottom: 6, textAlign: 'center' }}>{tile.weekday}</Text>
          </>
        ) : (
          <View style={{ paddingVertical: 14, alignItems: 'center' }}><Glyph name="calendar" size={20} color={gone ? theme.faint : colour} /></View>
        )}
      </View>
      <View style={{ flex: 1, gap: 5 }}>
        {was.title !== undefined && <Text style={[plain, struck]}>{was.title || t('(no title)')}</Text>}
        <Text selectable style={{ color: theme.text, fontSize: 15 * scale, lineHeight: 20 * scale, fontWeight: '600', textDecorationLine: gone ? 'line-through' : 'none' }}>{event.title}</Text>
        <EventRow glyph="clock" theme={theme} scale={scale}>
          {!!was.when && <Text style={[plain, struck]}>{was.when}</Text>}
          <Text style={[plain, { color: theme.text, fontWeight: '500' }]}>{event.when}</Text>
        </EventRow>
        {!!(event.where || was.where) && (
          <EventRow glyph="pin" theme={theme} scale={scale}>
            {!!was.where && <Text style={[plain, struck]}>{was.where}</Text>}
            {!!event.where && <Text style={plain}>{event.where}</Text>}
          </EventRow>
        )}
        {!!(event.people?.length || was.people.length) && (
          <EventRow glyph="people" theme={theme} scale={scale}>
            <View style={styles.people}>
              {[...(event.people ?? []), ...was.people].map((who, i) => {
                const { name, address } = person(who)
                const off = i >= (event.people?.length ?? 0)
                return (
                  <View key={i} accessibilityLabel={off ? t('{name}, taken off', { name: name || address }) : undefined} style={[styles.chip, { backgroundColor: theme.bubble, opacity: off ? 0.6 : 1 }]}>
                    <Avatar who={who} size={20} theme={theme} />
                    {/* By address too: where an invitation goes is what the owner checks. */}
                    <Text style={{ color: off ? theme.faint : theme.text, fontSize: 13 * scale, flexShrink: 1, textDecorationLine: off ? 'line-through' : 'none' }}>
                      {name || address}
                      {!!name && <Text style={{ color: theme.faint, fontSize: 12 * scale }}> {address}</Text>}
                    </Text>
                  </View>
                )
              })}
            </View>
          </EventRow>
        )}
        {was.details.map((line, i) => (
          <EventRow key={`was${i}`} glyph="x" theme={theme} scale={scale}>
            <Text style={[plain, struck]}>{line}</Text>
          </EventRow>
        ))}
        {details.map(({ kind, text }, i) =>
          kind === 'notes' ? (
            <Text key={i} selectable style={[styles.notes, { backgroundColor: theme.bubble, color: theme.muted, fontSize: 13 * scale, lineHeight: 18 * scale }]}>{text}</Text>
          ) : (
            <EventRow key={i} glyph={kind === 'alerts' ? 'bell' : kind === 'link' ? 'globe' : 'info'} theme={theme} scale={scale}>
              {kind === 'alerts' ? text.replace(/^(\d+) min\b/, '$1 minutes') : text}
            </EventRow>
          ),
        )}
        <View style={[styles.eventRow, { alignItems: 'center' }]}>
          <View style={{ width: 14, alignItems: 'center' }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colour }} /></View>
          <Text style={plain}>{card.calendar}</Text>
        </View>
      </View>
    </View>
  )
}

/** Mails something is done to, as a mailbox lists them; or, for anything else, what the tool was called with. */
function CallView({ card, theme, scale }: { card: Extract<ApprovalCard, { kind: 'call' }>; theme: Theme; scale: number }) {
  if (card.mails?.length)
    return (
      <View>
        {card.mails.map((mail, i) => (
          <View key={i} style={[styles.mailRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }]}>
            <Avatar who={mail.from} size={22} theme={theme} />
            <Text style={{ flex: 1, color: theme.muted, fontSize: 13.5 * scale }} numberOfLines={1}>
              <Text style={{ color: theme.text, fontWeight: '600' }}>{person(mail.from).name || person(mail.from).address}</Text>  {mail.subject}
            </Text>
            <Text style={{ color: theme.faint, fontSize: 12 * scale }}>{mail.when}</Text>
          </View>
        ))}
        {!!card.moreMails && (
          <Text style={[styles.mailRow, { color: theme.muted, fontSize: 13 * scale, backgroundColor: theme.bubble }]}>{t('And {count} more', { count: card.moreMails })}</Text>
        )}
      </View>
    )
  if (!card.lines.length) return null
  return (
    <View style={styles.fields}>
      {card.lines.map((line, i) => (
        <View key={i} style={styles.field}>
          <Text style={{ width: 92, color: theme.muted, fontSize: 13 * scale }}>{line.label}</Text>
          <Text selectable style={{ flex: 1, color: theme.text, fontSize: 13 * scale }}>{line.value}</Text>
        </View>
      ))}
    </View>
  )
}

/**
 * What a card is about, drawn as itself. A video is a line with its picture, from the files of the
 * bot `botId`; one already on YouTube says what changes of it under that.
 */
function ActionView({ card, answer, botId, theme, scale }: { card: ApprovalCard; answer?: ApprovalAnswer; botId?: string; theme: Theme; scale: number }) {
  if (card.kind === 'mail') return <MailView card={card} theme={theme} scale={scale} />
  if (card.kind === 'event') return <EventView card={card} answer={answer} theme={theme} scale={scale} />
  if (card.video)
    return (
      <View style={{ paddingBottom: card.video.path || !card.lines.length ? 12 : 0 }}>
        <VideoLine botId={botId ?? ''} video={card.video} theme={theme} scale={scale} />
        {/* A video going up has its lines in the line already. */}
        {!card.video.path && <CallView card={card} theme={theme} scale={scale} />}
      </View>
    )
  return <CallView card={card} theme={theme} scale={scale} />
}

/** A full-width button of the card: the quiet refusal, a plain choice, or the yes. */
function CardButton({ label, kind, ready, theme, onPress }: { label: string; kind: 'quiet' | 'plain' | 'main'; ready: boolean; theme: Theme; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !ready }}
      disabled={!ready}
      hitSlop={4}
      style={[styles.button, kind === 'main' ? { backgroundColor: theme.primary } : kind === 'plain' ? { borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, backgroundColor: theme.raised } : null, { opacity: ready ? 1 : 0.35 }]}
      onPress={onPress}
    >
      <Text style={{ color: kind === 'main' ? theme.onPrimary : kind === 'quiet' ? theme.muted : theme.text, fontSize: 15, fontWeight: kind === 'main' ? '600' : '500' }} numberOfLines={1}>{label}</Text>
    </Pressable>
  )
}

/** A mail's subject and text as the owner changed them on its card. */
interface MailChange {
  subject: string
  body: string
}

/** What of a mail the owner changed, for the server: only what differs from the card, so a mail opened and left as it was goes as the bot wrote it. */
const changesOf = (card: MailCard, change: MailChange | undefined) =>
  change && (change.subject !== card.subject || change.body !== card.body)
    ? { ...(change.subject !== card.subject ? { subject: change.subject } : {}), ...(change.body !== card.body ? { body: change.body } : {}) }
    : undefined

/**
 * What a bot waits for its owner's yes to, over the composer, one at a time: the app and who asks,
 * the question, what it would do drawn as itself, why it asks, and the buttons that answer. A mail
 * can be changed before it goes (its subject and text, full screen), or kept as a draft instead. A
 * video going up to YouTube can be played first, and changed too: who can see it right on the card,
 * or its title, description and when it goes public, full screen.
 */
export function Approvals({ bot, thread, connected, keyboard, onError }: { bot: Bot; thread: Thread; connected: boolean; keyboard: boolean; onError: (message: string) => void }) {
  const theme = useTheme()
  const scale = useTextScale()
  const router = useRouter()
  const waiting = openApprovals(thread)
  const [at, setAt] = useState(0)
  const index = Math.min(at, Math.max(0, waiting.length - 1))
  const approval = waiting[index]
  const [busy, setBusy] = useState(false)
  // The mails the owner changed, by approval, so a change is kept while they look at the next card; and the one being changed.
  const [changes, setChanges] = useState<Record<string, MailChange>>({})
  const [editing, setEditing] = useState<(MailChange & { id: string }) | null>(null)
  // The same for videos: what the owner changed of each, and the one in its editor.
  const [videos, setVideos] = useState<Record<string, VideoEdit>>({})
  const [editingVideo, setEditingVideo] = useState<(VideoEdit & { id: string }) | null>(null)
  useEffect(() => setBusy(false), [approval?.id])
  if (!approval) return null
  const { card } = approval
  const ready = !busy && connected
  const changed = card.kind === 'mail' ? changesOf(card, changes[approval.id]) : undefined
  // The card shows the mail as it would go now: with the owner's changes in it.
  const shown: ApprovalCard = card.kind === 'mail' && changed ? { ...card, ...changes[approval.id] } : card
  const video = card.kind === 'call' ? card.video : undefined
  const videoEdit = video && videos[approval.id]
  // Sent only when it differs from the card: a video picked or opened and left as it was goes up as the bot gave it.
  const videoChanged = !!video && !!videoEdit && changedFrom(video, videoEdit)
  const shownVideo = video && withEdit(video, videoEdit)

  const answer = (choice: 'allow' | 'draft' | 'decline', option?: string) => {
    if (!ready) return
    setBusy(true)
    onError('')
    // A video's changes go as a mail's do, and only when there are any.
    const videoChanges = videoChanged && videoEdit ? { title: videoEdit.title, description: videoEdit.description, privacy: videoEdit.privacy, publishAt: videoEdit.publishAt } : undefined
    const edit = choice === 'decline' ? undefined : (changed ?? videoChanges)
    answerApproval(thread, approval, choice, edit, option).catch((e) => (onError((e as Error).message), setBusy(false)))
  }
  const edit = () => card.kind === 'mail' && setEditing({ ...(changes[approval.id] ?? { subject: card.subject, body: card.body }), id: approval.id })
  // The mail being changed is the one in front: one answered meanwhile on another device takes its editor with it.
  const open = editing?.id === approval.id ? editing : null
  // A mail needs a subject and some text: without either, the server keeps the bot's.
  const whole = !!open?.subject.trim() && !!open.body.trim()
  /**
   * Done, or a swipe down: the change is kept on the card, as the server will read it (a subject on
   * one line without spaces around it, no space at the end of the text); what reads the same as the
   * card stays exactly as the card has it. A mail left without a subject or text stays open, to be
   * finished or cancelled.
   */
  const keep = () => {
    if (!open || !whole || card.kind !== 'mail') return
    const subject = open.subject.trim() === card.subject.trim() ? card.subject : open.subject.trim()
    const body = open.body.trimEnd() === card.body.trimEnd() ? card.body : open.body.trimEnd()
    setChanges((all) => ({ ...all, [open.id]: { subject, body } }))
    setEditing(null)
  }
  const undo = () => {
    const without = <T,>(all: Record<string, T>) => {
      const { [approval.id]: _gone, ...rest } = all
      return rest
    }
    setChanges(without)
    setVideos(without)
  }
  // Who can see a video, picked on its card: anything but Public takes away a time it was to go public at.
  const pick = (privacy: VideoPrivacy) =>
    video && setVideos((all) => ({ ...all, [approval.id]: { ...(all[approval.id] ?? editOf(video)), privacy, ...(privacy !== 'public' ? { publishAt: null } : {}) } }))
  const editVideo = () => video && setEditingVideo({ ...(videos[approval.id] ?? editOf(video)), id: approval.id })
  const openVideo = editingVideo?.id === approval.id ? editingVideo : null
  /**
   * Done, or a swipe down: the change is kept on the card, as the server will read it (a title
   * without spaces around it, no space at the end of the description); what reads the same as the
   * card stays exactly as the card has it. A video left without a title stays open.
   */
  const keepVideo = () => {
    if (!openVideo || !video || !openVideo.title.trim()) return
    const { id, ...edit } = openVideo
    const title = edit.title.trim() === video.title.trim() ? video.title : edit.title.trim()
    const description = edit.description.trimEnd() === video.description.trimEnd() ? video.description : edit.description.trimEnd()
    setVideos((all) => ({ ...all, [id]: { ...edit, title, description } }))
    setEditingVideo(null)
  }
  // A question of the service's own (Google's): its words and its choices, in place of yes and no.
  const asks = approval.asks
  const plain = card.kind === 'call' && !card.lines.length && !card.mails?.length && !card.video
  /** The service writes what it is about with **bold** marks, which are left out here. */
  const said = asks?.message.replace(/\*\*/g, '').replace(/[ \t]+\n/g, '\n').trim()
  const change = () => router.push({ pathname: '/superpowers/[botId]/[id]', params: { botId: bot.id, id: approval.power } })

  return (
    <View accessibilityLabel={t('{name} asks to {question}', { name: bot.name, question: card.question })} style={[styles.card, { backgroundColor: theme.runTint, borderColor: theme.border }]}>
      <View style={styles.head}>
        <PowerMark power={approval.power} name={approval.powerName} />
        <Text style={{ flex: 1, color: theme.muted, fontSize: 13 * scale }} numberOfLines={1}>
          <Text style={{ color: theme.runText, fontWeight: '600' }}>{asks ? t('{name} asks', { name: asks.by }) : t('{name} needs you', { name: bot.name })}</Text> · {approval.powerName}
        </Text>
        {waiting.length > 1 && (
          <View style={styles.pager}>
            {/* Not while an answer is on its way: it belongs to the card in front. */}
            <Pressable accessibilityRole="button" accessibilityLabel={t('The one before')} disabled={index === 0 || busy} hitSlop={8} onPress={() => setAt(index - 1)} style={{ opacity: index === 0 || busy ? 0.3 : 1, transform: [{ rotate: '180deg' }] }}>
              <Glyph name="chevron" size={15} color={theme.muted} />
            </Pressable>
            <Text style={{ color: theme.muted, fontSize: 12.5, fontVariant: ['tabular-nums'] }}>{t('{at} of {count}', { at: index + 1, count: waiting.length })}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('The next one')} disabled={index === waiting.length - 1 || busy} hitSlop={8} onPress={() => setAt(index + 1)} style={{ opacity: index === waiting.length - 1 || busy ? 0.3 : 1 }}>
              <Glyph name="chevron" size={15} color={theme.muted} />
            </Pressable>
          </View>
        )}
      </View>
      <Text style={{ color: theme.text, fontSize: 16 * scale, lineHeight: 22 * scale, fontWeight: '600' }}>{asks ? asks.title : card.question}</Text>
      {/* A video's card is a little taller, for an upright video beside its words. */}
      <ScrollView style={{ maxHeight: keyboard ? 120 : video ? 300 : 280, flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
        {!!said && plain && (
          <View style={[styles.sheet, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text selectable style={{ padding: 12, color: theme.muted, fontSize: 13.5 * scale, lineHeight: 19 * scale }}>{said}</Text>
          </View>
        )}
        {!plain && (
          <View style={[styles.sheet, { backgroundColor: theme.card, borderColor: theme.border }]}>
            {shown.kind === 'mail' ? (
              <MailView
                card={shown}
                theme={theme}
                scale={scale}
                action={
                  !asks && (
                    <Pressable accessibilityRole="button" accessibilityLabel={t('Edit the mail')} accessibilityState={{ disabled: !ready }} disabled={!ready} hitSlop={8} onPress={edit} style={[styles.editButton, { borderColor: theme.border, backgroundColor: theme.raised, opacity: ready ? 1 : 0.35 }]}>
                      <Glyph name="compose" size={13} color={theme.text} />
                      <Text style={{ color: theme.text, fontSize: 13.5, fontWeight: '500' }}>{t('Edit')}</Text>
                    </Pressable>
                  )
                }
              />
            ) : shownVideo ? (
              <VideoView
                botId={bot.id}
                video={shownVideo}
                lines={shownVideo.path || card.kind !== 'call' ? undefined : card.lines}
                pick={shownVideo.path && !asks ? pick : undefined}
                busy={!ready}
                theme={theme}
                scale={scale}
              />
            ) : (
              <ActionView card={card} theme={theme} scale={scale} />
            )}
          </View>
        )}
      </ScrollView>
      {(!!changed || videoChanged) && (
        <View style={styles.changed}>
          <Glyph name="compose" size={13} color={theme.muted} />
          <Text style={{ flex: 1, color: theme.muted, fontSize: 12.5 * scale }}>{t('{kind, select, video {You changed this video.} other {You changed this mail.}}', { kind: video ? 'video' : 'mail' })}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Undo your changes')} disabled={busy} hitSlop={8} onPress={undo}>
            <Text style={{ color: theme.muted, fontSize: 12.5 * scale, fontWeight: '600', textDecorationLine: 'underline', opacity: busy ? 0.35 : 1 }}>{t('Undo')}</Text>
          </Pressable>
        </View>
      )}
      <Text style={{ color: theme.faint, fontSize: 12 * scale, lineHeight: 16 * scale }}>
        {card.why}
        {approval.from ? ` ${t('Asked from {from}.', { from: approval.from })}` : ''}
        {!asks && (
          <>
            {' '}
            <Text accessibilityRole="link" onPress={change} style={{ color: theme.muted, textDecorationLine: 'underline' }}>{t('Change')}</Text>
          </>
        )}
      </Text>
      {asks && (
        <View style={[styles.foot, { flexWrap: 'wrap', justifyContent: 'flex-end' }]}>
          {[...asks.options.filter((o) => o.no), ...asks.options.filter((o) => !o.no)].map((o, i, all) => {
            const main = !o.no && i === all.findIndex((other) => !other.no)
            return (
              <Pressable
                key={o.id}
                accessibilityRole="button"
                accessibilityState={{ disabled: !ready }}
                disabled={!ready}
                hitSlop={4}
                style={[styles.serviceButton, main ? { backgroundColor: theme.primary } : o.no ? null : { borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth }, { opacity: ready ? 1 : 0.35 }]}
                onPress={() => answer(o.no ? 'decline' : 'allow', o.id)}
              >
                <Text style={{ color: main ? theme.onPrimary : o.no ? theme.muted : theme.text, fontSize: 14, fontWeight: main ? '600' : '500' }}>{o.name}</Text>
              </Pressable>
            )
          })}
        </View>
      )}
      <View style={[styles.foot, asks ? { display: 'none' } : null]}>
        <CardButton label={card.kind === 'mail' ? t('Don’t send') : t('Not now')} kind="quiet" ready={ready} theme={theme} onPress={() => answer('decline')} />
        {(card.kind === 'mail' || approval.orDraft) && <CardButton label={t('Save as draft')} kind="plain" ready={ready} theme={theme} onPress={() => answer('draft')} />}
        {!!video?.path && <CardButton label={t('Edit')} kind="plain" ready={ready} theme={theme} onPress={editVideo} />}
        {/* Upload, or Schedule once it goes public later. */}
        <CardButton label={yesLabel(shownVideo ? { ...card, video: shownVideo } : card)} kind="main" ready={ready} theme={theme} onPress={() => answer('allow')} />
      </View>
      {card.kind === 'mail' && (
        <Sheet title={t('Edit mail')} visible={!!open} close={keep} cancel={() => setEditing(null)} ready={whole}>
          {open && (
            <MailEditor
              card={card}
              subject={open.subject}
              body={open.body}
              setSubject={(subject) => setEditing((e) => e && { ...e, subject })}
              setBody={(body) => setEditing((e) => e && { ...e, body })}
              theme={theme}
              scale={scale}
            />
          )}
        </Sheet>
      )}
      {!!video?.path && (
        <Sheet title={t('Edit video')} visible={!!openVideo} close={keepVideo} cancel={() => setEditingVideo(null)} ready={!!openVideo?.title.trim()}>
          {openVideo && <VideoEditor edit={openVideo} set={(edit) => setEditingVideo((e) => e && { ...edit, id: e.id })} theme={theme} scale={scale} />}
        </Sheet>
      )}
    </View>
  )
}

const MARKS: Record<ApprovalAnswer, 'check' | 'x' | 'compose' | 'warn'> = { allowed: 'check', declined: 'x', drafted: 'compose', failed: 'warn' }

/**
 * The owner's answer to something the bot asked them to allow, in the conversation: the app and
 * how it went, then what was asked, as it was answered. A mail shows its first lines, and folds to
 * its subject when it was not sent; the whole of it opens in a sheet. A video shows its picture,
 * from the files of the bot `botId`. Answers from older servers kept no card: a line.
 */
export function Answered({ said, at, botId, theme, scale }: { said: AnswerSaid; at: number; botId?: string; theme: Theme; scale: number }) {
  const [reading, setReading] = useState(false)
  const card = said.card
  // An answer that started an upload, or says how one ended: the upload's own card in the conversation shows it, as it goes.
  if (said.upload) return null
  if (!card) return <AnsweredLine said={said} theme={theme} scale={scale} />
  const mail = card.kind === 'mail' ? card : undefined
  const folded = !!mail && said.answer === 'declined'
  const tone = {
    allowed: { color: theme.okText, backgroundColor: theme.okTint },
    declined: { color: theme.muted, backgroundColor: theme.bubble },
    drafted: { color: theme.freshText, backgroundColor: theme.freshTint },
    failed: { color: theme.err, backgroundColor: theme.errTint },
  }[said.answer]
  const foot =
    said.answer === 'failed' ? { text: said.outcome || t('It could not be done.'), color: theme.err, backgroundColor: theme.errTint }
    : said.answer === 'drafted' ? { text: draftedLine(said), color: theme.faint }
    : said.edited ? { text: t('You changed it before it went.'), color: theme.faint }
    : null

  return (
    <View style={[styles.answer, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <View style={[styles.answerHead, { backgroundColor: theme.side, borderBottomColor: theme.border }]}>
        <PowerMark power={said.power} name={said.powerName} />
        <Text style={{ flex: 1, color: theme.text, fontSize: 13.5 * scale, fontWeight: '600' }} numberOfLines={1}>{said.powerName}</Text>
        <View style={[styles.pill, { backgroundColor: tone.backgroundColor }]}>
          <Glyph name={MARKS[said.answer]} size={12} color={tone.color} weight={2.2} />
          <Text style={{ color: tone.color, fontSize: 12.5, fontWeight: '600' }}>{outcomeWord(said.answer, card)}</Text>
        </View>
        <Text style={{ color: theme.faint, fontSize: 12, fontVariant: ['tabular-nums'] }}>{shortWhen(at)}</Text>
      </View>
      {/* What it was, in a line, where the card does not say it all: an answer to an invitation, one time of a series. */}
      {card.kind !== 'mail' && <Text style={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: card.kind === 'call' && !card.lines.length && !card.mails?.length ? 12 : 0, color: theme.text, fontSize: 14 * scale, fontWeight: '600' }}>{said.what}</Text>}
      <View style={{ opacity: said.answer === 'declined' ? 0.62 : 1 }}>
        {mail ? <MailView card={mail} text={folded ? 'none' : 'start'} theme={theme} scale={scale} /> : <ActionView card={card} answer={said.answer} botId={botId} theme={theme} scale={scale} />}
      </View>
      {mail && (folded || runsLong(mail.body, scale)) && (
        <Pressable accessibilityRole="button" hitSlop={6} style={styles.more} onPress={() => setReading(true)}>
          <Text style={{ color: theme.muted, fontSize: 13.5 * scale, fontWeight: '500' }}>{folded ? t('Show the mail') : t('Show the whole mail')}</Text>
          <Glyph name="chevron" size={12} color={theme.muted} />
        </Pressable>
      )}
      {foot && (
        <View style={[styles.answerFoot, { borderTopColor: theme.border, backgroundColor: foot.backgroundColor }]}>
          {said.answer === 'failed' && <Glyph name="warn" size={13} color={foot.color} />}
          {said.edited && said.answer === 'allowed' && <Glyph name="compose" size={13} color={foot.color} />}
          <Text style={{ flex: 1, color: foot.color, fontSize: 12.5 * scale, lineHeight: 17 * scale }}>{foot.text}</Text>
        </View>
      )}
      {mail && (
        <Sheet title={mail.subject || t('The mail')} visible={reading} close={() => setReading(false)}>
          <ScrollView contentContainerStyle={{ padding: 16 }}>
            <View style={[styles.sheet, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <MailView card={mail} theme={theme} scale={scale} />
            </View>
            <Text style={{ color: theme.faint, fontSize: 12.5 * scale, marginTop: 10 }}>
              {said.powerName} · {outcomeWord(said.answer, card)} · {shortWhen(at)}
            </Text>
          </ScrollView>
        </Sheet>
      )}
    </View>
  )
}

/** An answer from a server that kept no card: what it was, and how it went, in a line. */
function AnsweredLine({ said, theme, scale }: { said: AnswerSaid; theme: Theme; scale: number }) {
  const failed = said.answer === 'failed'
  const icon = said.answer === 'declined' ? 'x' : failed ? 'warn' : 'check'
  const color = said.answer === 'declined' ? theme.faint : failed ? theme.err : theme.ok
  return (
    <View style={[styles.answered, { borderColor: theme.border }]}>
      <Glyph name={icon} size={15} color={color} weight={2.2} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: theme.muted, fontSize: 13.5 * scale, lineHeight: 19 * scale }}>
          <Text style={{ color: theme.text, fontWeight: '500' }}>{said.what}</Text> · {answered(said)}
        </Text>
        {failed && !!said.outcome && <Text style={{ color: theme.muted, fontSize: 12.5 * scale }}>{said.outcome}</Text>}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { gap: 10, marginBottom: 8, padding: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 22 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 22 },
  pager: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sheet: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, overflow: 'hidden' },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  button: { flex: 1, height: 42, paddingHorizontal: 10, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  serviceButton: { height: 36, paddingHorizontal: 14, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  mailHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingTop: 12 },
  subject: { fontWeight: '600', paddingHorizontal: 14, paddingTop: 10 },
  mailText: { paddingHorizontal: 14, paddingTop: 6, paddingBottom: 12 },
  event: { flexDirection: 'row', gap: 14, padding: 14 },
  tile: { width: 52, alignSelf: 'flex-start', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, overflow: 'hidden' },
  tileMonth: { color: '#ffffff', fontSize: 10.5, fontWeight: '700', letterSpacing: 0.7, textAlign: 'center', paddingTop: 4, paddingBottom: 3, overflow: 'hidden' },
  eventRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 28, paddingVertical: 4, paddingLeft: 4, paddingRight: 10, borderRadius: 14, maxWidth: '100%' },
  notes: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, overflow: 'hidden' },
  mailRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  fields: { gap: 5, paddingHorizontal: 14, paddingVertical: 12 },
  editButton: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', height: 30, paddingHorizontal: 11, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth },
  changed: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  editRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 18, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  editText: { minHeight: 320, paddingHorizontal: 18, paddingTop: 14, textAlignVertical: 'top' },
  field: { flexDirection: 'row', gap: 12 },
  answer: { marginVertical: 4, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, overflow: 'hidden' },
  answerHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12, paddingRight: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 24, paddingLeft: 7, paddingRight: 9, borderRadius: 12 },
  more: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginHorizontal: 14, marginBottom: 12, marginTop: 2 },
  answerFoot: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderTopWidth: StyleSheet.hairlineWidth },
  answered: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginVertical: 4, paddingHorizontal: 12, paddingVertical: 8, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14 },
})
