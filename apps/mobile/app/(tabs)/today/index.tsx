// Today, the first screen's second tab (app/(tabs)): the bots that wait for their owner first, then
// the day (events and to-dos), the summary of what the bots said, and the automations that run
// today. Its tab counts the bots that wait. Holding one of today's automations offers to leave it
// out of Today (it keeps running), its settings, or all of them.
import { useRef, useState } from 'react'
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View, type ViewInstance } from 'react-native'
import { Stack, useRouter } from 'expo-router'
import * as Haptics from 'expo-haptics'
import DateTimePicker from '@react-native-community/datetimepicker'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { type Briefing, type Entry, type Filter, filters, sourceLabel, repeats, topics, useBriefing, useBriefingForm, words } from '@openkumi/client/briefing'
import { locale, t, tx } from '@openkumi/client/i18n'
import type { Automation } from '@openkumi/shared'
import { MARK_WORDS } from '@openkumi/client/attention'
import { api, useStore } from '@openkumi/client/store'
import type { Waiting } from '@openkumi/client/today'
import { Morning } from '../../../src/BriefingLink'
import { Glyph } from '../../../src/icons'
import { FaceHead } from '../../../src/Mascot'
import { HELD_INSET, type HeldFrame, type HeldItem, HeldMenu } from '../../../src/HeldMenu'
import { Avatar, Field, Note, Row, Section, Segments, SwitchRow } from '../../../src/SettingsUi'
import { TabTitle, WaitingBots } from '../../../src/Today'
import { useAppearance, useTheme } from '../../../src/theme'
import { useInFront } from '../../../src/useInFront'

/** How far the frame given to the menu reaches past a row of today's automations: the menu draws its box HELD_INSET inside that. */
const LIFT = 2 * HELD_INSET

export default function Today() {
  const database = useStore((s) => s.database)
  return <BriefingScreen key={database} />
}

function BriefingScreen() {
  const router = useRouter()
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const view = useBriefing(useInFront())
  const { main, date, hello, model, sections, runs, note, supported, canGenerate } = view
  const [editing, setEditing] = useState(false)
  const [filter, setFilter] = useState<Filter>()
  // The bots that wait for their owner come first, as cards (useBriefing leaves them out of Needs you).
  const { waiting } = view
  const connected = useStore((s) => s.connected)
  const waitingLabel = ({ bot, attention }: Waiting) => [bot.name, MARK_WORDS[attention.mark!].toLowerCase(), attention.reason].filter(Boolean).join(', ')
  // The automation whose menu is open, and where its row is; each row's view, to find where it is.
  const [held, setHeld] = useState<{ id: string; frame: HeldFrame } | null>(null)
  const runRows = useRef(new Map<string, ViewInstance>()).current
  const open = (botId: string, item = 0) => {
    setFilter(undefined)
    router.push({ pathname: '/chat/[id]', params: { id: 'bot:' + botId, ...(item ? { item: String(item) } : {}) } })
  }
  const summarize = () => {
    if (!view.needsConsent) return void view.generate()
    Alert.alert(words.schedule, view.disclosure, [
      { text: t('Cancel'), style: 'cancel' },
      ...(view.hasPreview ? [{ text: words.generate, onPress: () => void view.generate() }] : []),
      ...(view.offerContext ? [{ text: words.context, onPress: () => void view.generate(true) }] : []),
    ])
  }
  const label = (text: string) => <Text accessibilityRole="header" style={[styles.label, { color: theme.muted }]}>{text}</Text>
  const link = (text: string, action: () => void, refresh = false) => (
    <Pressable hitSlop={6} accessibilityRole="button" onPress={action} style={styles.link}>
      {refresh && <Glyph name="reload" size={16} color={theme.accent} />}
      <Text style={{ color: theme.accent, fontWeight: '600', fontSize: 14 }}>{text}</Text>
    </Pressable>
  )
  const entry = (item: Entry, index: number) => {
    const { ticket, time, end, bot, detail, title, event } = item
    const action = () => {
      if (bot) return open(bot.id, item.item)
      if (!ticket) return Alert.alert(title, [item.day, time, end, detail].filter(Boolean).join(' · '))
      if (!item.ask) return void view.complete(item)
      Alert.alert(words.complete, title, [
        { text: t('Cancel'), style: 'cancel' },
        { text: words.complete, onPress: () => void view.complete(item) },
      ])
    }
    return <Pressable key={index} accessibilityRole="button" onPress={action}
      accessibilityLabel={[ticket ? words.complete : '', time, title, detail].filter(Boolean).join(' · ')}
      disabled={!!ticket && (!view.connected || !!view.completing)}
      style={({ pressed }) => [styles.row, { opacity: pressed || item.past || (ticket && view.completing === ticket) ? .55 : 1 }]}>
      {event ? <View style={[styles.time, { borderColor: item.color || theme.accent }]}>
        <Text style={{ color: theme.text, fontSize: 14, fontVariant: ['tabular-nums'], fontWeight: '600' }}>{time || words.allDay}</Text>
        {!!end && <Text style={{ color: theme.muted, fontSize: 12.5 }}>{end}</Text>}
      </View> : bot ? <FaceHead bot={bot} size={26} /> : <View style={{ width: 26, alignItems: 'center' }}>
        {ticket ? <View style={[styles.check, { borderColor: theme.faint }]} /> : <Text style={{ color: theme.muted }}>–</Text>}
      </View>}
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={{ color: theme.text, fontWeight: '600', fontSize: 15.5 }}>{title}</Text>
        <Text style={{ color: item.late ? theme.err : theme.muted, fontSize: 13 }}>{detail}</Text>
      </View>
      {event && bot && <FaceHead bot={bot} size={25} />}
      {!ticket && <Glyph name="chevron" size={15} color={theme.faint} />}
    </Pressable>
  }
  /** One of today's automations, in its row: when, whose, which. */
  const runBody = ({ bot, automation, trouble, when }: (typeof runs)[number]) => <>
    <Text style={{ color: trouble ? theme.err : theme.muted, maxWidth: '35%' }}>{when}</Text>
    <FaceHead bot={bot} size={26} />
    <Text style={{ flex: 1, color: theme.text, fontSize: 15.5 }}>{automation.title}</Text>
    <Glyph name="chevron" size={16} color={theme.faint} />
  </>
  const openAutomation = (automation: Automation) => router.push({ pathname: '/automations/[id]', params: { id: automation.id } })
  const openAutomations = () => router.push('/automations')
  // A server from before the switch cannot leave an automation out.
  const hideable = (automation: Automation) => automation.onHome !== undefined
  const hideFromToday = (automation: Automation) => void api('PATCH', `/api/automations/${automation.id}`, { onHome: false })
    .catch((e) => Alert.alert(t('Not saved'), (e as Error).message))
  /**
   * Opens an automation's menu over its row. The row has no box of its own in the page, so it is
   * lifted in one a little wider than it (by HELD_INSET each side, so its corners show), with what
   * is in it kept where it was.
   */
  const hold = (id: string) => runRows.get(id)?.measureInWindow((x, y, width, height) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    setHeld({ id, frame: { x: x - LIFT, y, width: width + 2 * LIFT, height } })
  })
  /** What an automation's menu offers. Left out of Today, it still runs: it is only not listed here. */
  const runMenu = (automation: Automation): HeldItem[] => [
    ...(hideable(automation) ? [{ label: t('Hide from Today'), detail: t('It keeps running. It just isn’t listed here.'), icon: 'eyeOff' as const, onPress: () => hideFromToday(automation) }] : []),
    { label: t('Automation settings'), icon: 'sliders', onPress: () => openAutomation(automation) },
    { label: t('All automations'), icon: 'clock', onPress: openAutomations },
  ]
  // No longer listed while its menu is open (it ran, or was deleted): the menu goes with it.
  const heldRun = held ? runs.find((r) => r.automation.id === held.id) : undefined
  if (held && !heldRun) setHeld(null)
  const carry = !!model.carry.length && <View>{label(words.today)}{model.carry.map(entry)}</View>
  const status = <>
    {!!note && <Note>{note}</Note>}
    {view.unavailable && <View style={styles.by}><Text style={[styles.meta, { color: theme.muted }]}>{words.unavailable}</Text>{link(words.update, view.reload)}</View>}
  </>
  return <>
    <TabTitle title={t('Today')} />
    {supported && main && <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button icon="slider.horizontal.3" accessibilityLabel={words.customize} onPress={() => setEditing(true)}>{words.customize}</Stack.Toolbar.Button>
    </Stack.Toolbar>}
    <ScrollView style={{ backgroundColor: theme.bg }} contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + 30 }]}>
      <Morning bot={main} art={view.art}>{color => <>
        <Text style={{ color, fontSize: 13, fontWeight: '500' }}>{date}</Text>
        <Text accessibilityRole="header" style={[styles.greeting, { color }]}>{hello}</Text>
      </>}</Morning>
      <WaitingBots waiting={waiting} connected={connected} label={waitingLabel} open={(w) => open(w.bot.id, w.item)} />
      {model.hasDay && <View style={[styles.day, { backgroundColor: theme.bubble }]}>
        <Pressable accessibilityRole="button" onPress={() => setFilter('all')} style={[styles.by, { minHeight: 36 }]}>
          <Text style={[styles.name, { color: theme.text, flex: 1 }]}>{model.title}</Text>
          <Text style={{ fontSize: 13.5, color: theme.accent }}>{model.counts}</Text>
          <Glyph name="chevron" color={theme.accent} />
        </Pressable>
        {model.nowLine && <View style={styles.by}><Text style={{ color: theme.err, fontSize: 12 }}>{model.clock}</Text><View style={{ flex: 1, height: 1, backgroundColor: theme.err }} /></View>}
        {model.preview.map((item, index) => <View key={index}>
          {!item.event && model.preview[index-1]?.event && <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.border, marginVertical: 5 }} />}
          {entry(item, index)}
        </View>)}
      </View>}
      {carry}
      <View style={styles.by}>
        <Text style={[styles.meta, { color: theme.muted }]}>{view.stamped && words.schedule + ' · ' + view.stamped}</Text>
        {canGenerate && link(view.stamped ? words.update : words.generate, summarize, true)}
      </View>
      {status}
      {!waiting.length && !sections.length && !model.hasDay && !runs.length && !note && !view.unavailable && <Note>{words.empty}</Note>}
      {sections.map(({ title, points, more }) => <View key={title}>
        <View style={styles.by}>{label(title)}{!!more && link(more, () => view.setExpanded(!view.expanded))}</View>
        {points.map(({ bot, threadId, item, text, action, answered }, i) => <Pressable key={threadId + ':' + i}
          accessibilityLabel={[bot.name, text, action].filter(Boolean).join(' · ')} accessibilityRole="button" onPress={() => open(bot.id, item)}
          style={({ pressed }) => [styles.row, { opacity: pressed || answered ? .55 : 1 }]}>
          <FaceHead bot={bot} size={32} />
          <Text style={{ flex: 1, fontSize: 16, lineHeight: 22, color: theme.text }} numberOfLines={4}>{answered && '✓ '}{text}</Text>
          {!!action && <Text style={{ fontSize: 14, fontWeight: '600', color: theme.accent, maxWidth: '34%' }}>{action} →</Text>}
        </Pressable>)}
      </View>)}
      {!!runs.length && <View>
        <View style={styles.by}>{label(words.automate)}{link(tx('every automation', 'All'), openAutomations)}</View>
        {runs.map((run) => <Pressable key={run.automation.id} accessibilityRole="button" style={styles.row}
          ref={(row) => void (row ? runRows.set(run.automation.id, row) : runRows.delete(run.automation.id))}
          accessibilityLabel={`${run.when}, ${run.automation.title}, ${run.bot.name}`}
          accessibilityHint={t('Hold for its menu')}
          accessibilityActions={hideable(run.automation) ? [{ name: 'hide', label: t('Hide from Today') }] : undefined}
          onAccessibilityAction={(e) => e.nativeEvent.actionName === 'hide' && hideFromToday(run.automation)}
          onPress={() => openAutomation(run.automation)} delayLongPress={300} onLongPress={() => hold(run.automation.id)}>
          {runBody(run)}
        </Pressable>)}
      </View>}
    </ScrollView>
    {heldRun && <HeldMenu frame={held!.frame} label={heldRun.automation.title}
      row={<View style={[styles.row, { paddingHorizontal: LIFT }]}>{runBody(heldRun)}</View>}
      items={runMenu(heldRun.automation)} close={() => setHeld(null)} />}
    {editing && <Customize view={view} close={() => setEditing(false)} />}
    {filter && <Modal presentationStyle="pageSheet" visible onRequestClose={() => setFilter(undefined)} animationType="slide">
      <View style={[styles.bar, { backgroundColor: theme.bg }]}>
        <Text style={[styles.name, { color: theme.text }]}>{model.title} · {model.wanted}</Text>
        {link(t('Done'), () => setFilter(undefined))}
      </View>
      <ScrollView key={filter} style={{ backgroundColor: theme.bg }} contentContainerStyle={[styles.page, { paddingTop: 0, paddingBottom: 52 }]}>
        <Segments label={words.day} value={filter} options={filters} onChange={setFilter} />
        {status}
        {filter !== 'tasks' && <View>{label(words.events + ' · ' + model.events.length)}{model.events.map(entry)}</View>}
        {filter !== 'events' && <View>{label(words.tasks + ' · ' + model.tasks.length)}{model.tasks.map(entry)}{carry}</View>}
      </ScrollView>
    </Modal>}
  </>
}

function Customize({ view, close }: { view: Briefing; close: () => void }) {
  const theme = useTheme()
  const appearance = useAppearance()
  const zone = useStore((s) => s.about.timeZone)
  const { draft, picked, bot, topic, exclude, change, error, busy, valid, save } = useBriefingForm(view.plan, view.listed)
  const [hour, minute] = draft.time.split(':').map(Number)
  const clock = new Date()
  clock.setHours(hour, minute, 0, 0)
  const disabled = !valid || busy || !view.connected
  const submit = () => void save(close)
  return (
    <Modal presentationStyle="pageSheet" visible onRequestClose={close} animationType="slide">
      <View style={[styles.bar, { backgroundColor: theme.group }]}>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={close}><Text style={{ color: theme.accent, fontSize: 16 }}>{t('Cancel')}</Text></Pressable>
        <Text accessibilityRole="header" style={[styles.name, { color: theme.text, textAlign: 'center' }]}>{words.title}</Text>
        <Pressable accessibilityRole="button" hitSlop={8} disabled={disabled} onPress={submit}><Text style={[styles.name, { color: disabled ? theme.faint : theme.accent }]}>{t('Save')}</Text></Pressable>
      </View>
      <ScrollView keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
        style={{ backgroundColor: theme.group }} contentContainerStyle={[styles.page, { paddingBottom: 52, gap: 18 }]}>
        {!!(error || !valid) && <Note tone="error">{error || words.select}</Note>}
        {view.team && <Section title={words.day}>
          {view.sources.filter(s => picked.includes(s.botId)).map(s => <Row key={s.key} label={sourceLabel(s, view.listed)} checked={!draft.excluded?.includes(s.key)} onPress={() => exclude(s.key)} />)}
          <SwitchRow label={words.tomorrowSetting} value={draft.tomorrow !== false} onChange={tomorrow => change({ tomorrow })} />
          <SwitchRow label={words.context} value={!!draft.team} onChange={team => change({ team })} />
          {!!draft.team && <SwitchRow label={words.fromChats} value={draft.chatTasks !== false} onChange={chatTasks => change({ chatTasks })} />}
        </Section>}
        <Section title={words.sources}>
          {view.listed.map((b) => <Row key={b.id} leading={<Avatar bot={b} />} label={b.name} checked={picked.includes(b.id)} onPress={() => bot(b.id)} />)}
        </Section>
        <Section title={words.topics}>
          {(Object.keys(topics) as (keyof typeof topics)[]).map((id) => <Row key={id} label={topics[id]} checked={draft.topics.includes(id)} onPress={() => topic(id)} />)}
        </Section>
        <Section title={words.schedule} footer={view.disclosure}>
          <Segments label={words.schedule} value={draft.schedule} options={repeats} onChange={(schedule) => change({ schedule })} />
          {draft.schedule !== 'off' && <Row label={words.time} detail={zone}>
            <DateTimePicker accessibilityLabel={words.time} value={clock} mode="time" display="compact"
              locale={locale()} themeVariant={appearance} onValueChange={(_, d) => change({ time: [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':') })} />
          </Row>}
          <Field label={words.focus} placeholder={words.example} value={draft.focus} maxLength={300} onChange={(focus) => change({ focus })} multiline />
        </Section>
        {!!view.stamped && <Note>{words.clears}</Note>}
      </ScrollView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 10, gap: 12 },
  greeting: { marginTop: 4, fontWeight: '700', fontSize: 22, letterSpacing: -0.5 },
  day: { borderRadius: 17, paddingHorizontal: 14, paddingVertical: 9 },
  time: { borderRightWidth: 3, minWidth: 56, maxWidth: '26%', paddingRight: 7 },
  check: { width: 21, height: 21, borderRadius: 11, borderWidth: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 6, minHeight: 44 },
  meta: { flex: 1, fontSize: 13.5 },
  by: { flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'space-between', minHeight: 24 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 30 },
  label: { fontWeight: '600', fontSize: 12.5, letterSpacing: .7, textTransform: 'uppercase', paddingVertical: 5 },
  name: { fontWeight: '600', fontSize: 16, flexShrink: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 18, gap: 10 },
})
