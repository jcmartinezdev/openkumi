import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import type { Approval, Bot, EventCard, Said, Thread } from '@openkumi/shared'
import { answerApproval, answered, openApprovals } from '@openkumi/client/approvals'
import { Glyph } from './icons'
import { useTextScale } from './prefs'
import { type Theme, useTheme } from './theme'

/** What the owner taps to say yes, by what the bot wants to do. */
function yesLabel(approval: Approval): string {
  if (approval.card.kind === 'mail') return 'Send'
  const verb = /^(Add|Move|Change|Delete|Mark|Flag)\b/.exec(approval.card.question)?.[1]
  return verb ? `${verb} it` : 'Allow'
}

function EventBox({ event, was, theme, scale }: { event: EventCard; was?: boolean; theme: Theme; scale: number }) {
  return (
    <View style={{ gap: 1 }}>
      <Text style={{ color: was ? theme.muted : theme.text, fontWeight: '600', fontSize: 14 * scale, textDecorationLine: was ? 'line-through' : 'none' }}>{event.title}</Text>
      <Text style={{ color: was ? theme.muted : theme.text, fontSize: 13.5 * scale }}>{event.when}</Text>
      {!!event.where && <Text style={{ color: theme.muted, fontSize: 12.5 * scale }}>{event.where}</Text>}
      {!!event.people?.length && <Text style={{ color: theme.muted, fontSize: 12.5 * scale }}>With {event.people.join(', ')}</Text>}
      {event.details?.map((line) => <Text key={line} style={{ color: theme.muted, fontSize: 12.5 * scale }}>{line}</Text>)}
    </View>
  )
}

/**
 * What a bot waits for its owner's yes to, over the composer, one in front at a time: what it wants
 * to do, why it asks, and the buttons that answer. A mail can be kept as a draft instead of sent;
 * changing it before it goes is done in the desktop app.
 */
export function Approvals({ bot, thread, connected, keyboard, onError }: { bot: Bot; thread: Thread; connected: boolean; keyboard: boolean; onError: (message: string) => void }) {
  const theme = useTheme()
  const scale = useTextScale()
  const waiting = openApprovals(thread)
  const approval = waiting[0]
  const [busy, setBusy] = useState(false)
  useEffect(() => setBusy(false), [approval?.id])
  if (!approval) return null
  const { card } = approval
  const ready = !busy && connected

  const answer = (choice: 'allow' | 'draft' | 'decline', option?: string) => {
    if (!ready) return
    setBusy(true)
    onError('')
    answerApproval(thread, approval, choice, undefined, option).catch((e) => (onError((e as Error).message), setBusy(false)))
  }
  // A question of the service's own (Google's): its words and its choices, in place of yes and no.
  const asks = approval.asks
  const plain = card.kind === 'call' && card.lines.length === 0
  /** The service writes what it is about with **bold** marks, which are left out here. */
  const said = asks?.message.replace(/\*\*/g, '').replace(/[ \t]+\n/g, '\n').trim()
  const field = (label: string, value: string, key: string | number = label) => (
    <View style={styles.field} key={key}>
      <Text style={{ width: 54, color: theme.muted, fontSize: 12.5 * scale }}>{label}</Text>
      <Text style={{ flex: 1, color: theme.text, fontSize: 12.5 * scale }} numberOfLines={2}>{value}</Text>
    </View>
  )

  return (
    <View accessibilityLabel={`${bot.name} asks to ${card.question}`} style={[styles.card, { backgroundColor: theme.runTint, borderColor: theme.border }]}>
      <View style={styles.head}>
        <Text style={[styles.eyebrow, { flex: 1, color: theme.runText }]} numberOfLines={1}>{asks ? `${asks.by} asks` : `${bot.name} needs you`} · {approval.powerName}</Text>
        {waiting.length > 1 && <Text style={{ color: theme.muted, fontSize: 12.5, fontVariant: ['tabular-nums'] }}>1 of {waiting.length}</Text>}
      </View>
      <Text style={{ color: theme.text, fontSize: 16 * scale, lineHeight: 22 * scale, fontWeight: '600' }}>{asks ? asks.title : card.question}</Text>
      <ScrollView style={{ maxHeight: keyboard ? 120 : 260, flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
        {!!said && plain && (
          <View style={[styles.box, { backgroundColor: theme.raised, borderColor: theme.border }]}>
            <Text selectable style={{ padding: 10, color: theme.muted, fontSize: 13.5 * scale, lineHeight: 19 * scale }}>{said}</Text>
          </View>
        )}
        {card.kind === 'mail' && (
          <View style={[styles.box, { backgroundColor: theme.raised, borderColor: theme.border }]}>
            <View style={[styles.fields, { borderBottomColor: theme.border }]}>
              {field('To', card.to.join(', '))}
              {card.cc.length > 0 && field('Cc', card.cc.join(', '))}
              {card.bcc.length > 0 && field('Bcc', card.bcc.join(', '))}
              {field('Subject', card.subject)}
            </View>
            <Text selectable style={{ padding: 10, color: theme.text, fontSize: 13.5 * scale, lineHeight: 19 * scale }}>{card.body}</Text>
          </View>
        )}
        {card.kind === 'event' && (
          <View style={[styles.box, styles.event, { backgroundColor: theme.raised, borderColor: theme.border }]}>
            {card.before && <EventBox event={card.before} was={!!card.after || /^Delete/.test(card.question)} theme={theme} scale={scale} />}
            {card.before && card.after && <Glyph name="down" size={14} color={theme.faint} />}
            {card.after && <EventBox event={card.after} theme={theme} scale={scale} />}
          </View>
        )}
        {card.kind === 'call' && card.lines.length > 0 && (
          <View style={[styles.box, styles.fields, { backgroundColor: theme.raised, borderColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>{card.lines.map((line, i) => field(line.label, line.value, i))}</View>
        )}
      </ScrollView>
      <Text style={{ color: theme.faint, fontSize: 12 * scale, lineHeight: 16 * scale }}>
        {card.kind === 'event' ? `${card.calendar} · ` : ''}
        {card.why}
        {approval.from ? ` Asked from ${approval.from}.` : ''}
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
                style={[styles.button, main ? { backgroundColor: theme.primary } : o.no ? null : { borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth }, { opacity: ready ? 1 : 0.35 }]}
                onPress={() => answer(o.no ? 'decline' : 'allow', o.id)}
              >
                <Text style={{ color: main ? theme.onPrimary : o.no ? theme.muted : theme.text, fontSize: 14, fontWeight: main ? '600' : '500' }}>{o.name}</Text>
              </Pressable>
            )
          })}
        </View>
      )}
      <View style={[styles.foot, asks ? { display: 'none' } : null]}>
        <View style={{ flex: 1 }} />
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready }} disabled={!ready} hitSlop={4} style={[styles.button, { opacity: ready ? 1 : 0.35 }]} onPress={() => answer('decline')}>
          <Text style={{ color: theme.muted, fontSize: 14, fontWeight: '500' }}>{card.kind === 'mail' ? 'Don’t send' : 'Not now'}</Text>
        </Pressable>
        {card.kind === 'mail' && (
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready }} disabled={!ready} hitSlop={4} style={[styles.button, { borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, opacity: ready ? 1 : 0.35 }]} onPress={() => answer('draft')}>
            <Text style={{ color: theme.text, fontSize: 14, fontWeight: '500' }}>Save as draft</Text>
          </Pressable>
        )}
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready }} disabled={!ready} hitSlop={4} style={[styles.button, { backgroundColor: theme.primary, opacity: ready ? 1 : 0.35 }]} onPress={() => answer('allow')}>
          <Text style={{ color: theme.onPrimary, fontSize: 14, fontWeight: '600' }}>{yesLabel(approval)}</Text>
        </Pressable>
      </View>
    </View>
  )
}

/** The owner's answer to something the bot asked them to allow, in the conversation, in a line. */
export function Answered({ said, theme, scale }: { said: NonNullable<Said['approval']>; theme: Theme; scale: number }) {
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
  card: { gap: 8, marginBottom: 8, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 20 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 22 },
  eyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 0.5, textTransform: 'uppercase' },
  box: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, overflow: 'hidden' },
  fields: { gap: 3, paddingHorizontal: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  field: { flexDirection: 'row', gap: 8 },
  event: { gap: 8, padding: 10 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  button: { height: 36, paddingHorizontal: 14, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  answered: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginVertical: 4, paddingHorizontal: 12, paddingVertical: 8, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14 },
})
