import { useState } from 'react'
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Stack, useRouter } from 'expo-router'
import * as SecureStore from 'expo-secure-store'
import * as Speech from 'expo-speech'
import DateTimePicker from '@react-native-community/datetimepicker'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { momentFromToday } from '@openkumi/client/automations'
import { type Briefing, type Reader, repeats, topics, useBriefing, useBriefingForm, useReading, words } from '@openkumi/client/briefing'
import { locale, t } from '@openkumi/client/i18n'
import { useStore } from '@openkumi/client/store'
import { Morning } from '../src/BriefingLink'
import { Glyph } from '../src/icons'
import { FaceHead } from '../src/Mascot'
import { ScreenTitle } from '../src/ScreenTitle'
import { Avatar, Field, Note, Row, Section, Segments, SwitchRow } from '../src/SettingsUi'
import { useAppearance, useTheme } from '../src/theme'
import { useInFront } from '../src/useInFront'

const reader: Reader = {
  get: (key) => SecureStore.getItemAsync(key),
  put: (key, value) => SecureStore.setItemAsync(key, value),
  speak(text, end) {
    Speech.speak(text, { language: locale('en-US'), onDone: () => end(), onStopped: () => end(), onError: () => end(true) })
    return () => { void Speech.stop() }
  },
}

export default function Today() {
  const database = useStore((s) => s.database)
  return <BriefingScreen key={database} />
}

function BriefingScreen() {
  const router = useRouter()
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const view = useBriefing()
  const { main, date, hello, lead, summary, rows, runs, now, note, supported, canGenerate } = view
  const [editing, setEditing] = useState(false)
  const visible = useInFront()
  const reading = useReading(reader, view.speech, visible && !editing)
  const open = (botId: string, item = 0) => router.push({ pathname: '/chat/[id]', params: { id: 'bot:' + botId, ...(item ? { item: String(item) } : {}) } })
  const summarize = () => main && Alert.alert(words.schedule, words.disclose(main.name), [
    { text: t('Cancel'), style: 'cancel' },
    { text: words.generate, onPress: () => void view.generate() },
  ])
  return (
    <>
      <ScreenTitle title={t('Today')} subtitle={words.title} buttons={1} />
      {supported && main && <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button icon="slider.horizontal.3" accessibilityLabel={words.customize} onPress={() => setEditing(true)}>{words.customize}</Stack.Toolbar.Button>
      </Stack.Toolbar>}
      <ScrollView style={{ backgroundColor: theme.bg }} contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + 30 }]}>
        <Morning bot={main}>{(color) => (
          <>
            <Text style={{ color, fontSize: 13, fontWeight: '500' }}>{date}</Text>
            <Text accessibilityRole="header" style={[styles.greeting, { color }]}>{hello}</Text>
            <Pressable accessibilityRole="button" disabled={!reading.ready} onPress={reading.toggle} hitSlop={5}
              style={({ pressed }) => [styles.listen, { borderColor: color + '44', opacity: pressed || !reading.ready ? 0.5 : 1 }]}>
              <Glyph name={reading.playing ? 'x' : 'play'} color={color} size={15} />
              <Text style={{ color, fontWeight: '600', flexShrink: 1 }}>{reading.playing ? words.stop : words.listen}</Text>
            </Pressable>
          </>
        )}</Morning>
        {reading.error && <Note tone="error">{words.speechError}</Note>}
        <Text selectable style={[styles.lead, { color: theme.text }]}>{lead}</Text>
        {summary?.text ? <View style={styles.sources}>
          <Text style={{ color: theme.muted }}>{words.schedule} · {momentFromToday(summary.at, now)}</Text>
          {summary.sources.map(({ botId, threadId, item }) => (
            <Pressable accessibilityRole="link" key={threadId} onPress={() => open(botId, item)} style={styles.source}>
              <Text style={{ color: theme.accent, fontWeight: '500' }}>{view.listed.find((b) => b.id === botId)?.name} ↗</Text>
            </Pressable>
          ))}
        </View> : null}
        {!!note && <Note>{note}</Note>}
        {!!rows.length && <Text accessibilityRole="header" style={[styles.label, { color: theme.muted }]}>{words.live}</Text>}
        {rows.map(({ threadId, item, bot, text, kind, at, action }) => (
          <Pressable key={threadId} accessibilityRole="button" onPress={() => open(bot.id, item)}
            style={({ pressed }) => [styles.update, { borderColor: theme.border, opacity: pressed ? 0.55 : 1 }]}>
            <FaceHead bot={bot} size={33} />
            <View style={{ flex: 1, gap: 6 }}>
              <View style={styles.by}>
                <Text style={[styles.name, { color: theme.text }]}>{bot.name}</Text>
                {kind === 'new' && <View style={[styles.dot, { backgroundColor: theme.fresh }]} />}
                <Text style={{ color: theme.muted, fontSize: 13 }}>{momentFromToday(at, now)}</Text>
              </View>
              <Text numberOfLines={4} style={[styles.preview, { color: theme.text }]}>{text}</Text>
              <View style={[styles.by, kind === 'needs' && [styles.primary, { backgroundColor: theme.primary }]]}>
                <Text style={{ color: kind === 'needs' ? theme.onPrimary : theme.accent, fontWeight: '600', fontSize: 15, flexShrink: 1 }}>{action}</Text>
                <Glyph name="arrow" color={kind === 'needs' ? theme.onPrimary : theme.accent} size={15} />
              </View>
            </View>
          </Pressable>
        ))}
        {!!runs.length && <Section title={t('Automations')}>
          {runs.map(({ bot, automation, trouble, when }) => (
            <Row key={automation.id} icon="clock" label={automation.title} detail={bot.name}
              trailing={<Text style={{ color: trouble ? theme.err : theme.muted }}>{when}</Text>}
              opens onPress={() => router.push({ pathname: '/automations/[id]', params: { id: automation.id } })} />
          ))}
        </Section>}
        {main && <Section>
          {canGenerate && <Row icon="sun" label={words.generate} onPress={summarize} tone="action" />}
          <Row leading={<Avatar bot={main} />} label={t('Message {name}', { name: main.name })} onPress={() => open(main.id)} opens />
        </Section>}
      </ScrollView>
      {editing && <Customize view={view} reading={reading} close={() => setEditing(false)} />}
    </>
  )
}

function Customize({ view, reading, close }: { view: Briefing; reading: ReturnType<typeof useReading>; close: () => void }) {
  const theme = useTheme()
  const appearance = useAppearance()
  const zone = useStore((s) => s.about.timeZone)
  const { draft, picked, bot, topic, change, error, busy, valid, save } = useBriefingForm(view.plan, view.listed)
  const [spoken, setSpoken] = useState<boolean>()
  const [hour, minute] = draft.time.split(':').map(Number)
  const clock = new Date()
  clock.setHours(hour, minute, 0, 0)
  const disabled = !valid || busy || !view.connected
  const submit = () => void save(() => {
    if (spoken !== undefined && spoken !== reading.auto) reading.automatic(spoken)
    close()
  })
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
        <Section title={words.sources}>
          {view.listed.map((b) => <Row key={b.id} leading={<Avatar bot={b} />} label={b.name} checked={picked.includes(b.id)} onPress={() => bot(b.id)} />)}
        </Section>
        <Section title={words.topics}>
          {(Object.keys(topics) as (keyof typeof topics)[]).map((id) => <Row key={id} label={topics[id]} checked={draft.topics.includes(id)} onPress={() => topic(id)} />)}
        </Section>
        <Section title={words.schedule} footer={view.main && words.disclose(view.main.name)}>
          <Segments label={words.schedule} value={draft.schedule} options={repeats} onChange={(schedule) => change({ schedule })} />
          {draft.schedule !== 'off' && <Row label={words.time} detail={zone}>
            <DateTimePicker accessibilityLabel={words.time} value={clock} mode="time" display="compact"
              locale={locale()} themeVariant={appearance} onValueChange={(_, d) => change({ time: [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':') })} />
          </Row>}
          <Field label={words.focus} placeholder={words.example} value={draft.focus} maxLength={300} onChange={(focus) => change({ focus })} multiline />
        </Section>
        {!!view.summary?.text && <Note>{words.clears}</Note>}
        <Section><SwitchRow label={words.spoken} detail={words.automatic} value={spoken ?? !!reading.auto} disabled={reading.auto === undefined} onChange={setSpoken} /></Section>
      </ScrollView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 16, gap: 10 },
  greeting: { marginTop: 4, marginBottom: 12, fontWeight: '700', fontSize: 22, letterSpacing: -0.5 },
  listen: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 7, gap: 5, borderWidth: 1, borderRadius: 22 },
  lead: { marginTop: 5, fontSize: 17, lineHeight: 25 },
  sources: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 12 },
  source: { minHeight: 36, justifyContent: 'center' },
  label: { fontWeight: '600', fontSize: 15, marginTop: 10 },
  update: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingTop: 16, paddingBottom: 8, borderTopWidth: StyleSheet.hairlineWidth },
  by: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  name: { fontWeight: '600', fontSize: 16, flexShrink: 1 },
  dot: { height: 7, width: 7, borderRadius: 4 },
  preview: { fontSize: 16, lineHeight: 22 },
  primary: { alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 11, marginTop: 4 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 18, gap: 10 },
})
