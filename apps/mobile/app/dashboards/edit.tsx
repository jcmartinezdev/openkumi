// A dashboard being set up or changed, on one screen that already looks like it: each widget shows
// its real number once it is read (with no model). A widget is added and set up in a sheet, and so
// is the alert. The same screen is Edit for a saved dashboard.
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { Stack, useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router'
import type { DashboardDetail, DashboardSource, DashboardSpec, Widget } from '@openkumi/shared'
import {
  CHARTS,
  EVERY,
  SOURCES,
  type Alert as AlertRule,
  type Builder,
  chartName,
  complete,
  everyShort,
  fromStarter,
  modelUse,
  alertLine,
  needWords,
  num,
  sourceAbout,
  sourceName,
  useBoard,
  useBuilder,
  useDraft,
  useFeed,
  useReadiness,
  widgetLabel,
  widgetOf,
  frequency,
} from '@openkumi/client/dashboards'
import { t } from '@openkumi/client/i18n'
import { useStore } from '@openkumi/client/store'
import { Chip, SheetBar, SourceMark, Tile } from '../../src/DashboardParts'
import { PageView } from '../../src/PageView'
import { Glyph } from '../../src/icons'
import { Field, Note, Row, Section, Segments, SettingsPage, SwitchRow } from '../../src/SettingsUi'
import { useTheme } from '../../src/theme'

export default function DashboardEdit() {
  const { bot, id, starter, prompt, draft: item } = useLocalSearchParams<{ bot?: string; id?: string; starter?: string; prompt?: string; draft?: string }>()
  const router = useRouter()
  const board = useBoard(id)
  // A bot's draft from its chat card: set up and saved like a new one, under the id the card keeps.
  const proposal = useDraft(item ? Number(item) : undefined)
  const saved = proposal.saved?.id
  useEffect(() => {
    if (saved) router.replace({ pathname: '/dashboards/[id]', params: { id: saved } })
  }, [saved, router])
  if (item) {
    if (!proposal.draft || saved) return <SettingsPage title={t('New dashboard')}><Note tone={proposal.error ? 'error' : undefined}>{proposal.error || t('Loading…')}</Note></SettingsPage>
    return <Editor key={proposal.board?.id} bot={proposal.draft.botId} draft={proposal.draft} board={proposal.board} apply={proposal.apply} />
  }
  if (id) {
    if (!board.d) return <SettingsPage title={t('Edit dashboard')}><Note tone={board.error ? 'error' : undefined}>{board.error || t('Loading…')}</Note></SettingsPage>
    return <Editor bot={board.d.botId} board={board.d} />
  }
  if (!bot) return null
  return <Editor bot={bot} starter={starter} prompt={prompt} />
}

type Open = { kind: 'add' } | { kind: 'widget'; w: Widget; fresh: boolean } | { kind: 'alert' } | undefined

function Editor({ bot, board, starter, prompt, draft, apply }: { bot: string; apply?: () => void; board?: DashboardDetail; starter?: string; prompt?: string; draft?: { spec: DashboardSpec; item: number } }) {
  const theme = useTheme()
  const router = useRouter()
  const name = useStore((s) => s.bots.find((b) => b.id === bot)?.name ?? '')
  const connected = useStore((s) => s.connected)
  const readiness = useReadiness(bot)
  const [first] = useState(() => (starter ? fromStarter(starter, readiness.keysFor) : undefined))
  const b = useBuilder({ bot, board, start: { spec: first?.spec ?? draft?.spec }, draftItem: draft?.item })
  const [open, setOpen] = useState<Open>(() => {
    const w = first?.open && first.spec.widgets.find((x) => x.id === first.open)
    return w ? { kind: 'widget', w, fresh: false } : undefined
  })
  const [leaving, setLeaving] = useState(false)
  const asked = useRef(false)
  // What to track, from the start sheet: the bot drafts it as the screen opens.
  useEffect(() => {
    if (prompt && !asked.current && connected) {
      asked.current = true
      void b.draft(prompt)
    }
  }, [prompt, connected, b])
  const dirty = JSON.stringify(b.spec) !== JSON.stringify(draft?.spec ?? board?.spec ?? first?.spec ?? { title: '', widgets: [], mode: 'monitor', commentary: false })
  usePreventRemove(dirty && !leaving, ({ repeat }) =>
    Alert.alert(board ? t('Discard your changes?') : t('Discard this dashboard?'), t('What you set up here is not saved.'), [
      { text: t('Keep editing'), style: 'cancel' },
      { text: t('Discard'), style: 'destructive', onPress: () => (setLeaving(true), setTimeout(repeat, 0)) },
    ]),
  )
  const save = async () => {
    const saved = await b.save()
    if (!saved) return
    setLeaving(true)
    setTimeout(() => (board && !draft ? router.back() : router.replace({ pathname: '/dashboards/[id]', params: { id: saved, saved: '1' } })), 0)
  }
  const unset = b.spec.widgets.filter((w) => !complete(w)).length
  return (
    <SettingsPage title={board ? t('Edit dashboard') : t('New dashboard')} subtitle={name} buttons={1}>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button variant="done" disabled={!b.ready || !!b.busy || !connected} onPress={() => void save()}>
          {b.busy === 'save' ? t('Saving…') : t('Save')}
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      {!connected && <Note tone="error">{t('Reconnecting…')}</Note>}
      {b.busy === 'draft' ? (
        <View style={[styles.tint, { backgroundColor: theme.freshTint }]}>
          <ActivityIndicator color={theme.accent} />
          <Text style={[styles.tintText, { color: theme.text }]}>{t('{bot} is drafting your dashboard…', { bot: name })}</Text>
        </View>
      ) : (
        b.drafted && (
          <View style={[styles.tint, { backgroundColor: theme.freshTint }]}>
            <Glyph name="bolt" size={18} color={theme.accent} weight={2} />
            <Text style={[styles.tintText, { color: theme.text }]}>
              {t('{bot} drafted this from “{prompt}”. Check each source; nothing is read with a model.', { bot: name, prompt: b.drafted.prompt })}{' '}
              <Text accessibilityRole="button" onPress={b.undo} style={{ color: theme.accent, fontWeight: '600' }}>{t('Undo')}</Text>
            </Text>
          </View>
        )
      )}
      {/* Nothing to change while the bot drafts: its draft would take the place of what was changed. */}
      {b.busy !== 'draft' && (<>
      <View style={{ gap: 12 }}>
        <TextInput
          accessibilityLabel={t('Dashboard name')}
          value={b.spec.title}
          onChangeText={b.setTitle}
          placeholder={b.spec.widgets[0]?.title || t('Untitled dashboard')}
          placeholderTextColor={theme.faint}
          maxLength={80}
          style={[styles.title, { color: theme.text }]}
        />
        {apply && b.spec === draft?.spec && (
          <Section><Row tone="action" label={t('Review design on existing dashboard')} onPress={apply} /></Section>
        )}
        {draft && board && <Note>{t('Saving updates this dashboard and keeps its history and alerts.')}</Note>}
        {b.spec.view && (
          <>
            <Section title={t('Custom view')}>
              {b.spec.view.table && <Row label={t('Filter data')} detail={[b.spec.view.table.field, ...b.spec.view.table.columns].join(' · ')} />}
              <Row tone="destructive" label={t('Remove design')} onPress={b.removeDesign} />
            </Section>
            {b.html && <PageView dashboard title={b.spec.title} html={b.html} height={320} />}
          </>
        )}
        <View style={styles.grid}>
          {b.spec.widgets.map((w) => {
            const r = b.readings[w.id]
            return (
              <Tile
                key={w.id}
                w={w}
                unset={!complete(w)}
                reading={r?.reading}
                sample={r?.sample}
                error={r?.error}
                wide={w.source === 'linear' || b.spec.widgets.length === 1}
                foot={complete(w) ? frequency(w.every) : sourceName(w.source)}
                onPress={() => setOpen({ kind: 'widget', w, fresh: false })}
              />
            )
          })}
          {b.spec.widgets.length < 8 && (
            <Pressable accessibilityRole="button" onPress={() => setOpen({ kind: 'add' })} style={({ pressed }) => [styles.add, { borderColor: theme.border }, pressed && { opacity: 0.6 }]}>
              <Glyph name="plus" size={17} color={theme.accent} weight={2.4} />
              <Text style={{ color: theme.accent, fontWeight: '600', fontSize: 15.5 }}>{t('Add widget')}</Text>
            </Pressable>
          )}
        </View>
        {unset > 0 && <Note>{t('{count, plural, one {# widget needs setting up before saving.} other {# widgets need setting up before saving.}}', { count: unset })}</Note>}
      </View>
      {b.spec.widgets.length > 0 && (
        <Section title={t('Alert')}>
          <Row
            icon="bell"
            label={b.alert ? alertLine(b.spec) : t('No alert')}
            detail={b.alert ? (b.alert.investigate ? t('{bot}’s model looks into each crossing', { bot: name }) : t('Tells you once per crossing · no model')) : t('Tell me when a number crosses a line')}
            opens
            disabled={!b.numeric.length}
            onPress={() => setOpen({ kind: 'alert' })}
          />
        </Section>
      )}
      {b.spec.widgets.length > 0 && (
        <Section footer={`${modelUse(b.spec)} · ${t('Saving reads every source once more.')}`}>
          <SwitchRow label={t('{bot} comments after each refresh', { bot: name })} detail={t('Uses {bot}’s model every time', { bot: name })} value={b.spec.commentary} onChange={b.setCommentary} />
        </Section>
      )}
      </>)}
      {!!b.error && <Note tone="error">{b.error}</Note>}

      {open?.kind === 'add' && (
        <AddSheet
          bot={bot}
          name={name}
          b={b}
          close={() => setOpen(undefined)}
          pick={(source) => {
            const w = widgetOf(source, readiness.keysFor(source))
            if (source === 'runs' || source === 'tokens') return (b.add(w), setOpen(undefined))
            setOpen({ kind: 'widget', w, fresh: true })
          }}
          setUp={(source) => {
            setOpen(undefined)
            const keys = source === 'sentry' || (source === 'linear' && readiness.need('linear') === 'key')
            router.push(keys ? { pathname: '/settings/secrets/[botId]', params: { botId: bot } } : { pathname: '/superpowers/[botId]/[id]', params: { botId: bot, id: source } })
          }}
        />
      )}
      {open?.kind === 'widget' && (
        <WidgetSheet
          bot={bot}
          name={name}
          w={open.w}
          fresh={open.fresh}
          unsaved={!board?.spec.widgets.some((x) => x.id === open.w.id)}
          index={b.spec.widgets.findIndex((x) => x.id === open.w.id)}
          count={b.spec.widgets.length}
          close={() => setOpen(undefined)}
          done={(w) => (open.fresh ? b.add(w) : b.update(w), setOpen(undefined))}
          move={(by) => {
            const at = b.spec.widgets.findIndex((x) => x.id === open.w.id)
            b.move(at, at + by)
          }}
          removesDesign={b.spec.view?.ids.includes(open.w.id)}
          remove={() => (b.remove(open.w.id), setOpen(undefined))}
        />
      )}
      {open?.kind === 'alert' && <AlertSheet spec={b.spec} numeric={b.numeric} name={name} rule={b.alert} close={() => setOpen(undefined)} done={(a) => (b.setAlert(a), setOpen(undefined))} />}
    </SettingsPage>
  )
}

/** What can be added: what the bot can read now, then what needs setting up first. */
function AddSheet({ bot, name, b, close, pick, setUp }: { bot: string; name: string; b: Builder; close: () => void; pick: (s: DashboardSource) => void; setUp: (s: DashboardSource) => void }) {
  const theme = useTheme()
  const { need } = useReadiness(bot)
  const has = (s: DashboardSource) => b.spec.widgets.some((w) => w.source === s)
  const ready = SOURCES.filter((s) => need(s) === 'ready' || need(s) === 'link')
  const later = SOURCES.filter((s) => !ready.includes(s))
  return (
    <Modal presentationStyle="pageSheet" visible onRequestClose={close} animationType="slide">
      <SheetBar title={t('Add a widget')} right={t('Cancel')} onRight={close} />
      <ScrollView style={{ backgroundColor: theme.group }} contentContainerStyle={styles.sheet}>
        <Section title={t('Ready for {bot}', { bot: name })} inset={58}>
          {ready.map((s) => {
            const added = (s === 'runs' || s === 'tokens') && has(s)
            return <Row key={s} leading={<SourceMark source={s} />} label={sourceName(s)} detail={sourceAbout(s)} trailing={added ? <Chip text={t('Added')} tone="fresh" /> : undefined} opens={!added && s !== 'runs' && s !== 'tokens'} disabled={added} onPress={() => pick(s)} />
          })}
        </Section>
        {later.length > 0 && (
          <Section title={t('Set up first')} inset={58} footer={t('Keys stay in {bot}’s vault. A dashboard names the key, never its value.', { bot: name })}>
            {later.map((s) => (
              <Row key={s} leading={<SourceMark source={s} />} label={sourceName(s)} detail={sourceAbout(s)} trailing={<Chip text={needWords(need(s), s)} />} onPress={() => setUp(s)} />
            ))}
          </Section>
        )}
      </ScrollView>
    </Modal>
  )
}

/** A widget's settings in one sheet: what it reads, its title, how it looks and how often it is read. */
function WidgetSheet({ bot, name, w: given, fresh, unsaved, index, count, close, done, move, removesDesign, remove }: {
  bot: string
  name: string
  w: Widget
  fresh: boolean
  /** Not on the dashboard as it was saved: a new one, or one of a starter. */
  unsaved: boolean
  index: number
  count: number
  close: () => void
  done: (w: Widget) => void
  move: (by: number) => void
  removesDesign?: boolean
  remove: () => void
}) {
  const theme = useTheme()
  const router = useRouter()
  const [w, set] = useState(given)
  const patch = (p: Partial<Widget>) => set((x) => ({ ...x, ...p }))
  const { keys, keysFor, linearConnected } = useReadiness(bot)
  // A new widget made before the bot's keys came (a starter's) takes the first that fits once they come.
  // A saved widget keeps how it was read, and a key the owner chose stays.
  const offered = keysFor(w.source)[0]
  useEffect(() => {
    if (unsaved && offered && (w.source === 'sentry' || w.source === 'linear')) set((x) => (x.account ? x : { ...x, account: offered }))
  }, [offered, unsaved])
  const feed = useFeed(w.source === 'json' ? w.target : '')
  const [all, setAll] = useState(false)
  // A new Linear widget is read with a key or the superpower: one of them has to be there.
  const fallback = w.source === 'json' || w.source === 'report' ? w.field.replace(/^kpi:/, '') : sourceName(w.source)
  const ok = complete({ ...w, title: w.title || fallback }) && !(unsaved && w.source === 'linear' && !w.account && !linearConnected)
  const finish = () => done({ ...w, title: w.title.trim() || fallback })
  const vault = () => (close(), router.push({ pathname: '/settings/secrets/[botId]', params: { botId: bot } }))
  return (
    <Modal presentationStyle="pageSheet" visible onRequestClose={close} animationType="slide">
      <SheetBar title={sourceName(w.source)} left={t('Cancel')} onLeft={close} right={fresh ? t('Add') : t('Done')} onRight={finish} rightDisabled={!ok} />
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets style={{ backgroundColor: theme.group }} contentContainerStyle={styles.sheet}>
        {(w.source === 'runs' || w.source === 'tokens') && <Note>{widgetLabel(w)}</Note>}
        {w.source === 'report' && (
          <>
            <Section footer={t('Use YYYY-MM-DD.json for the latest dated file. Checks read the file without running the automation.')}>
              <TextInput
                accessibilityLabel={t('Report file')}
                value={w.target}
                onChangeText={(target) => patch({ target: target.trim() })}
                placeholder="files/reports/weekly/YYYY-MM-DD.json"
                placeholderTextColor={theme.faint}
                autoCapitalize="none"
                autoCorrect={false}
                style={[styles.mono, { color: theme.text }]}
              />
            </Section>
            <Section footer={t('Use a field path such as totals.visitors or a KPI label such as kpi:Visitors.')}>
              <Field label={t('Field')} value={w.field} placeholder="totals.visitors" autoCapitalize="none" onChange={(field) => patch({ field: field.trim() })} />
            </Section>
          </>
        )}
        {w.source === 'json' && (
          <>
            <Section footer={t('A public https address with no sign-in, query or # in it. It is read from {bot}’s computer.', { bot: name })}>
              <TextInput
                accessibilityLabel={t('Address')}
                value={w.target}
                onChangeText={(target) => patch({ target: target.trim() })}
                placeholder="https://example.org/data.json"
                placeholderTextColor={theme.faint}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                style={[styles.mono, { color: theme.text }]}
              />
            </Section>
            {feed.loading && <ActivityIndicator color={theme.muted} />}
            {!!feed.error && <Note tone="error">{feed.error}</Note>}
            {!!feed.feed && (
              <Section title={t('Numbers in this feed')} footer={feed.feed.more ? t('Read once, just now. {n} more not listed.', { n: feed.feed.more }) : t('Read once, just now.')}>
                {feed.feed.numbers.length ? (
                  <>
                    {(all ? feed.feed.numbers : feed.feed.numbers.slice(0, 8)).map((n) => (
                      <Row key={n.path} label={n.path} value={num(n.value)} checked={w.field === n.path} onPress={() => patch({ field: n.path, title: !w.title || w.title === w.field ? n.path : w.title })} />
                    ))}
                    {!all && feed.feed.numbers.length > 8 && <Row label={t('Show all {n}', { n: feed.feed.numbers.length })} tone="action" onPress={() => setAll(true)} />}
                  </>
                ) : (
                  <Row label={t('No numbers in this feed')} tone="quiet" />
                )}
              </Section>
            )}
            <Section footer={t('Picked from the numbers above, or written with dots.')}>
              <Field label={t('Field')} value={w.field} placeholder="prices.0.amount" autoCapitalize="none" onChange={(field) => patch({ field: field.trim() })} />
            </Section>
          </>
        )}
        {w.source === 'posthog' && (
          <Section footer={w.account ? t('Read with the key “{key}”.', { key: w.account }) : t('Read through {bot}’s PostHog superpower, in the project PostHog has open for it.', { bot: name })}>
            <Field label={t('Event')} value={w.field} placeholder="signed_up" autoCapitalize="none" onChange={(field) => patch({ field })} />
            {!!w.account && <Field label={t('Project ID')} value={w.target} keyboardType="number-pad" onChange={(target) => patch({ target })} />}
            {!!w.account && <Row label={t('Read through {bot}’s PostHog superpower instead', { bot: name })} tone="action" onPress={() => patch({ account: '', target: '' })} />}
          </Section>
        )}
        {w.source === 'sentry' && (
          <>
            <Section title={t('Key')} footer={t('A token for sentry.io in {bot}’s vault.', { bot: name })}>
              {keys('sentry').map((k) => <Row key={k} icon="key" label={k} checked={w.account === k} onPress={() => patch({ account: k })} />)}
              <Row label={t('Manage keys')} tone="action" opens onPress={vault} />
            </Section>
            <Section>
              <Field label={t('Organization slug')} value={w.field} placeholder="my-company" autoCapitalize="none" onChange={(field) => patch({ field })} />
              <Field label={t('Project ID')} value={w.target} placeholder="4501234" keyboardType="number-pad" onChange={(target) => patch({ target })} />
            </Section>
          </>
        )}
        {w.source === 'linear' && (
          <>
            <Section title={t('Read with')}>
              <Row label={t('{bot}’s Linear superpower', { bot: name })} detail={linearConnected ? t('Recent issues, closed ones too') : t('Not signed in')} checked={!w.account} disabled={!linearConnected} onPress={() => patch({ account: '' })} />
              {keys('linear').map((k) => <Row key={k} icon="key" label={k} detail={t('Open issues only')} checked={w.account === k} onPress={() => patch({ account: k })} />)}
            </Section>
            <Section>
              <Field label={w.account ? t('Team UUID') : t('Team')} value={w.target} autoCapitalize="none" onChange={(target) => patch({ target })} />
            </Section>
          </>
        )}
        <Section>
          <Field label={t('Title')} value={w.title} placeholder={w.source === 'json' ? w.field || t('Title') : sourceName(w.source)} maxLength={64} onChange={(title) => patch({ title })} />
        </Section>
        {w.source !== 'linear' && (
          <Section title={t('Show as')}>
            <Segments label={t('Show as')} value={w.chart} options={CHARTS.map((c) => [c, chartName(c)] as const)} onChange={(chart) => patch({ chart })} />
          </Section>
        )}
        <Section title={t('Check every')} footer={t('Daily checks are at 09:00 on the computer that runs your bots.')}>
          <Segments label={t('Check every')} value={String(w.every)} options={EVERY.map((e) => [String(e), everyShort(e)] as const)} onChange={(every) => patch({ every: Number(every) })} />
        </Section>
        {!fresh && (
          <Section>
            {index > 0 && <Row icon="up" label={t('Move up')} onPress={() => move(-1)} />}
            {index < count - 1 && <Row icon="down" label={t('Move down')} onPress={() => move(1)} />}
            <Row icon="trash" label={removesDesign ? t('Remove widget and design') : t('Remove widget')} tone="destructive" onPress={remove} />
          </Section>
        )}
      </ScrollView>
    </Modal>
  )
}

/** The alert, as one sentence: when which number crosses what, and whether the bot looks into it. */
function AlertSheet({ spec, numeric, name, rule, close, done }: { spec: DashboardSpec; numeric: Widget[]; name: string; rule?: AlertRule; close: () => void; done: (a: AlertRule | undefined) => void }) {
  const theme = useTheme()
  const [a, set] = useState<AlertRule>(rule ?? { widget: numeric[0]?.id ?? '', below: false, threshold: 10, investigate: false })
  const [threshold, setThreshold] = useState(String(rule?.threshold ?? 10))
  const value = Number(threshold.replace(',', '.'))
  const valid = !!numeric.find((w) => w.id === a.widget) && threshold.trim() !== '' && Number.isFinite(value)
  const hasLinear = spec.widgets.some((w) => w.source === 'linear' && w.account)
  return (
    <Modal presentationStyle="pageSheet" visible onRequestClose={close} animationType="slide">
      <SheetBar title={t('Alert')} left={t('Cancel')} onLeft={close} right={t('Done')} onRight={() => done({ ...a, threshold: value })} rightDisabled={!valid} />
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets style={{ backgroundColor: theme.group }} contentContainerStyle={styles.sheet}>
        <Section title={t('Tell me when')}>
          {numeric.map((w) => <Row key={w.id} label={w.title} checked={a.widget === w.id} onPress={() => set({ ...a, widget: w.id })} />)}
        </Section>
        <Section>
          <Segments label={t('Above or below')} value={a.below ? 'below' : 'above'} options={[['above', t('At or above')], ['below', t('Below')]] as const} onChange={(v) => set({ ...a, below: v === 'below' })} />
          <Field label={t('Threshold')} value={threshold} keyboardType="default" onChange={setThreshold} />
        </Section>
        <Section title={t('When it crosses')} footer={t('After telling you, it waits for the number to come back before it can tell you again.')}>
          <Row label={t('Just tell me')} detail={t('A notification, once per crossing. No model.')} checked={!a.investigate} onPress={() => set({ ...a, investigate: false })} />
          <Row
            label={t('Tell me, and ask {bot} why', { bot: name })}
            detail={hasLinear ? t('{bot}’s model reads the numbers each time, and can draft a Linear issue for you to approve.', { bot: name }) : t('{bot}’s model reads the numbers each time.', { bot: name })}
            checked={a.investigate}
            onPress={() => set({ ...a, investigate: true })}
          />
        </Section>
        {rule && (
          <Section>
            <Row label={t('Remove alert')} tone="destructive" onPress={() => done(undefined)} />
          </Section>
        )}
      </ScrollView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  tint: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  tintText: { flex: 1, fontSize: 14.5, lineHeight: 20 },
  title: { fontSize: 26, fontWeight: '700', letterSpacing: -0.5, paddingHorizontal: 4, paddingVertical: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  add: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 16, paddingVertical: 15 },
  sheet: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 48, gap: 18 },
  mono: { fontFamily: 'Menlo', fontSize: 14.5, paddingHorizontal: 16, paddingVertical: 14 },
})
