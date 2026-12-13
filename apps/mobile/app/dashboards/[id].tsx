// A dashboard: whose it is, its alert and whether it uses a model in one line, each widget with its
// history over the range chosen, and what can be done with it in the ⋯ menu.
import { useEffect, useState } from 'react'
import { Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import {
  alertLine,
  dismissWord,
  frequency,
  incidentState,
  modelUse,
  num,

  sourceLines,
  sourceName,
  useBoard,
  when,
  widgetLabel,
} from '@openkumi/client/dashboards'
import { t } from '@openkumi/client/i18n'
import { useStore } from '@openkumi/client/store'
import { Chip, History, SheetBar, Tile } from '../../src/DashboardParts'
import { PageView } from '../../src/PageView'
import { Glyph } from '../../src/icons'
import { Avatar, Note, Row, Section, Segments, SettingsPage } from '../../src/SettingsUi'
import { toast } from '../../src/Toast'
import { useTheme } from '../../src/theme'

const RANGES = [
  ['1', '24h'],
  ['7', '7d'],
  ['30', '30d'],
] as const

export default function DashboardPage() {
  const { id, saved } = useLocalSearchParams<{ id: string; saved?: string }>()
  const router = useRouter()
  const theme = useTheme()
  const board = useBoard(id)
  const { d, summary, busy } = board
  const bot = useStore((s) => s.bots.find((b) => b.id === (d ?? summary)?.botId))
  const [view, setView] = useState<'custom' | 'widgets'>('custom')
  const [range, setRange] = useState<'1' | '7' | '30'>('1')
  const [sheet, setSheet] = useState<'sources' | 'activity' | 'review'>()
  useEffect(() => {
    if (saved && bot) toast(t('Saved. {bot} checks it from now on.', { bot: bot.name }))
  }, [saved, bot?.name])
  if (!d || !summary) {
    return (
      <SettingsPage title={summary?.title ?? ''}>
        <Note tone={board.error ? 'error' : undefined}>{board.error || t('Loading…')}</Note>
      </SettingsPage>
    )
  }
  const active = d.status === 'active'
  const archived = d.status === 'archived'
  const { incident, canInvestigate } = incidentState(d)
  const lastRead = Math.max(0, ...Object.values(d.readings).map((r) => r.latest?.at ?? 0))
  const archive = () =>
    Alert.alert(t('Archive this dashboard and stop all checks?'), t('Restored dashboards come back paused.'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Archive'), style: 'destructive', onPress: () => void board.archive().then(() => router.back()) },
    ])
  return (
    <SettingsPage title={d.title} subtitle={bot?.name} buttons={1} refresh={active ? { busy, run: board.refresh } : undefined}>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu icon="ellipsis" accessibilityLabel={t('More')}>
          {!archived && <Stack.Toolbar.MenuAction icon="slider.horizontal.3" onPress={() => router.push({ pathname: '/dashboards/edit', params: { id: d.id } })}>{t('Edit')}</Stack.Toolbar.MenuAction>}
          {active && <Stack.Toolbar.MenuAction icon="arrow.clockwise" disabled={busy} onPress={board.refresh}>{t('Refresh now')}</Stack.Toolbar.MenuAction>}
          {!archived && <Stack.Toolbar.MenuAction icon={d.pinned ? 'pin.slash' : 'pin'} onPress={board.pin}>{d.pinned ? t('Unpin') : t('Pin')}</Stack.Toolbar.MenuAction>}
          {!archived && (active ? <Stack.Toolbar.MenuAction icon="pause" onPress={board.pause}>{t('Pause checks')}</Stack.Toolbar.MenuAction> : <Stack.Toolbar.MenuAction icon="play" onPress={board.resume}>{t('Resume')}</Stack.Toolbar.MenuAction>)}
          {archived ? <Stack.Toolbar.MenuAction icon="arrow.uturn.backward" onPress={board.restore}>{t('Restore')}</Stack.Toolbar.MenuAction> : <Stack.Toolbar.MenuAction icon="archivebox" destructive onPress={archive}>{t('Archive')}</Stack.Toolbar.MenuAction>}
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>

      {!!board.error && <Note tone="error">{board.error}</Note>}
      <View style={styles.status}>
        <Avatar bot={bot} size={24} />
        {archived ? <Chip text={t('Archived')} /> : !active ? <Chip text={t('Paused')} /> : null}
        {d.stale && <Chip text={t('Check access')} tone="error" />}
        {!!alertLine(d.spec) && <Chip text={alertLine(d.spec)} tone="alert" />}
        <Chip text={modelUse(d.spec)} tone={modelUse(d.spec) === t('No model') ? 'ok' : 'quiet'} />
        {active && (
          <Pressable accessibilityRole="button" accessibilityLabel={t('Refresh now')} disabled={busy} onPress={board.refresh} hitSlop={8} style={styles.refresh}>
            <Glyph name="reload" size={14} color={busy ? theme.faint : theme.accent} weight={2.2} />
            <Text style={{ color: busy ? theme.faint : theme.accent, fontWeight: '600', fontSize: 14 }}>{busy ? t('Checking…') : when(lastRead)}</Text>
          </Pressable>
        )}
      </View>

      {incident && (
        <View style={[styles.banner, { backgroundColor: theme.runTint }]}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Glyph name="bell" size={19} color={theme.runText} weight={2} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: theme.text, fontSize: 15.5, fontWeight: '600' }}>{incident.body}</Text>
              <Text style={{ color: theme.runText, fontSize: 13 }}>{when(incident.at)}</Text>
            </View>
          </View>
          {!!incident.report && <Text style={{ color: theme.text, fontSize: 14.5, lineHeight: 20 }}>{incident.report}</Text>}
          {!!incident.action && <Text style={{ color: theme.muted, fontSize: 14 }}>{incident.action}</Text>}
          <View style={styles.actions}>
            {canInvestigate && <Small text={t('Investigate with model')} onPress={board.investigate} disabled={busy} />}
            {incident.issueUrl && <Small text={t('Open in Linear')} onPress={() => void Linking.openURL(incident.issueUrl!)} />}
            {incident.draft && <Small text={t('Review issue')} onPress={() => setSheet('review')} />}
            {d.notice && <Small text={dismissWord()} onPress={board.dismiss} disabled={busy} />}
          </View>
        </View>
      )}

      {!!d.tableError && <Note tone="error">{d.tableError}</Note>}
      {board.html && (
        <Segments value={view} options={[['custom', t('Custom view')], ['widgets', t('Widgets & history')]]} onChange={setView} label={t('Dashboard view')} />
      )}
      {board.html && view === 'custom' ? (
        <PageView dashboard title={d.title} html={board.html} height={320} />
      ) : (
        <>
          <Segments label={t('Range')} value={range} options={RANGES.map(([v, label]) => [v, v === '1' ? label : v === '7' ? t('7 days') : t('30 days')] as const)} onChange={setRange} />
          <View style={{ gap: 10 }}>
            {d.spec.widgets.map((w) => {
              const r = d.readings[w.id]
              const points = d.history[w.id]?.filter((p) => p.at >= Date.now() - Number(range) * 86400000)
              return (
                <Tile key={w.id} w={w} sample={r?.latest} error={r?.error ? t('Stale · {reason}', { reason: r.error }) : undefined} wide foot={`${frequency(w.every)} · ${t('read {time}', { time: when(r?.latest?.at) })}`}>
                  {w.chart !== 'number' && w.source !== 'linear' && points && (points.length > 1 ? <History points={points} bars={w.chart === 'bars'} every={w.every} name={w.title} /> : <Text style={{ color: theme.faint, fontSize: 13 }}>{t('History starts with the first reading.')}</Text>)}
                </Tile>
              )
            })}
          </View>
        </>
      )}
      {!!d.comment && (
        <Section title={t('Bot commentary')}>
          <Text style={{ color: theme.text, fontSize: 15.5, lineHeight: 21, padding: 16 }}>{d.comment}</Text>
        </Section>
      )}
      <Section>
        <Row label={t('Sources')} detail={d.stale ? t('One or more could not be read') : t('Read at {time}', { time: when(lastRead) })} opens onPress={() => setSheet('sources')} />
        <Row label={t('Activity & usage')} detail={t('{reads} reads · {runs} model runs · {tokens} tokens', { reads: d.reads, runs: d.modelRuns, tokens: num(d.tokens) })} opens onPress={() => setSheet('activity')} />
      </Section>

      {sheet === 'sources' && (
        <Modal presentationStyle="pageSheet" visible onRequestClose={() => setSheet(undefined)} animationType="slide">
          <SheetBar title={t('Sources')} right={t('Done')} onRight={() => setSheet(undefined)} />
          <ScrollView style={{ backgroundColor: theme.group }} contentContainerStyle={styles.sheet}>
            {d.spec.widgets.map((w) => {
              const lines = sourceLines(d, w)
              return (
                <Section key={w.id} title={`${w.title} · ${sourceName(w.source)}`} footer={lines.error ? undefined : lines.next || undefined}>
                  <Row label={lines.what || widgetLabel(w)} detail={lines.times} />
                  {!!lines.error && <Row label={lines.error} tone="destructive" />}
                  {(w.account || w.source === 'linear' || w.source === 'posthog') && (
                    <Row
                      label={t('Account access')}
                      tone="action"
                      opens
                      onPress={() => {
                        setSheet(undefined)
                        router.push(w.account ? { pathname: '/settings/secrets/[botId]', params: { botId: d.botId } } : { pathname: '/superpowers/[botId]/[id]', params: { botId: d.botId, id: w.source } })
                      }}
                    />
                  )}
                </Section>
              )
            })}
          </ScrollView>
        </Modal>
      )}
      {sheet === 'activity' && (
        <Modal presentationStyle="pageSheet" visible onRequestClose={() => setSheet(undefined)} animationType="slide">
          <SheetBar title={t('Activity & usage')} right={t('Done')} onRight={() => setSheet(undefined)} />
          <ScrollView style={{ backgroundColor: theme.group }} contentContainerStyle={styles.sheet}>
            <Section>
              <Row label={t('Source reads')} value={num(d.reads)} />
              <Row label={t('Model runs')} value={num(d.modelRuns)} />
              <Row label={t('Tokens')} value={num(d.tokens)} />
            </Section>
            <Section title={t('Latest')}>
              {d.activity.map((a, i) => <Row key={i} label={a.text} detail={when(a.at)} />)}
            </Section>
          </ScrollView>
        </Modal>
      )}
      {sheet === 'review' && incident?.draft && <Review d={d} close={() => setSheet(undefined)} board={board} />}
    </SettingsPage>
  )
}

/** A small button in the alert's banner. */
function Small({ text, onPress, disabled }: { text: string; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme()
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.small, { backgroundColor: theme.groupCard }, (pressed || disabled) && { opacity: 0.6 }]}>
      <Text style={{ color: theme.text, fontWeight: '600', fontSize: 14 }}>{text}</Text>
    </Pressable>
  )
}

/** The issue the bot proposes in Linear, to read, change, and create or decline. */
function Review({ d, board, close }: { d: NonNullable<ReturnType<typeof useBoard>['d']>; board: ReturnType<typeof useBoard>; close: () => void }) {
  const theme = useTheme()
  const draft = d.incident!.draft!
  const [issue, setIssue] = useState({ title: draft.title, description: draft.description, draftId: draft.draftId, incident: d.incident!.id, revision: d.revision })
  const { canApprove, linear } = incidentState(d)
  const send = (approve: boolean) => void board.review(issue, approve).then(close)
  return (
    <Modal presentationStyle="pageSheet" visible onRequestClose={close} animationType="slide">
      <SheetBar title={t('Review issue')} left={t('Cancel')} onLeft={close} />
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets style={{ backgroundColor: theme.group }} contentContainerStyle={styles.sheet}>
        <Note>{['Linear', linear?.account, linear?.target].filter(Boolean).join(' · ')}</Note>
        <Section title={t('Title')}>
          <TextInput accessibilityLabel={t('Title')} value={issue.title} onChangeText={(title) => setIssue({ ...issue, title })} style={[styles.input, { color: theme.text }]} />
        </Section>
        <Section title={t('Description')}>
          <TextInput accessibilityLabel={t('Description')} value={issue.description} multiline onChangeText={(description) => setIssue({ ...issue, description })} style={[styles.input, { color: theme.text, minHeight: 140 }]} />
        </Section>
        <Section>
          <Row label={t('Create issue in Linear')} tone="action" disabled={board.busy || !canApprove} onPress={() => send(true)} />
          <Row label={t('Decline')} tone="destructive" disabled={board.busy} onPress={() => send(false)} />
        </Section>
      </ScrollView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  status: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 },
  refresh: { flexDirection: 'row', alignItems: 'center', gap: 5, marginLeft: 'auto' },
  banner: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  small: { height: 34, paddingHorizontal: 13, borderRadius: 17, justifyContent: 'center' },
  sheet: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 48, gap: 18 },
  input: { fontSize: 16, lineHeight: 22, paddingHorizontal: 16, paddingVertical: 13, textAlignVertical: 'top' },
})
