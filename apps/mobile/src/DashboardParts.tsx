// What the phone's dashboard screens are made of (apps/mobile/app/dashboards/): small charts, the
// mark of each source, a dashboard's card in the list, a widget's tile, and the start of a new one.
import { useMemo, useState, type ReactNode } from 'react'
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { Canvas, Path } from '@shopify/react-native-skia'
import type { DashboardSource, DashboardSummary, Sample, Widget } from '@openkumi/shared'
import {
  STARTERS,
  mark,
  needWords,
  num,
  plot,
  short,
  shown,
  sourceName,
  spark,
  starterAbout,
  starterTitle,
  useReadiness,
  when,
  type Need,
  type Points,
} from '@openkumi/client/dashboards'
import { locale, t } from '@openkumi/client/i18n'
import { useStore, useSuperpowers } from '@openkumi/client/store'
import { Glyph, SuperpowerIcon, type GlyphName } from './icons'
import { Avatar, Row, Section } from './SettingsUi'
import { useTheme } from './theme'

// ---- charts

/** A small chart of the last few readings: a line with its last point marked, or bars from zero. */
export function Spark({ values, bars, height = 36 }: { values: number[]; bars?: boolean; height?: number }) {
  const theme = useTheme()
  const [width, setWidth] = useState(0)
  const d = useMemo(() => {
    if (!width || values.length < 2) return null
    if (bars) {
      const hi = Math.max(...values, 0) || 1
      const gap = 2
      const w = Math.max(1, (width - gap * (values.length - 1)) / values.length)
      return {
        bars: values.map((v, i) => {
          const h = v > 0 ? Math.max(3, ((height - 1) * v) / hi) : 1
          const x = i * (w + gap)
          return `M${x} ${height}V${height - h}H${x + w}V${height}Z`
        }),
      }
    }
    const ys = spark(values)
    const pts = ys.map((y, i) => [3 + ((width - 6) * i) / (values.length - 1), 3 + (height - 6) * (1 - y)] as const)
    return { line: 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L'), end: pts[pts.length - 1] }
  }, [values, bars, width, height])
  return (
    <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {d && (
        <Canvas style={{ width, height }}>
          <Path path={`M0 ${height - 0.5}H${width}`} style="stroke" strokeWidth={StyleSheet.hairlineWidth} color={theme.border} />
          {d.bars?.map((p, i) => <Path key={i} path={p} color={values[i] > 0 ? theme.accent : theme.border} />)}
          {d.line && <Path path={d.line} style="stroke" strokeWidth={2} strokeJoin="round" strokeCap="round" color={theme.accent} />}
          {d.end && <Path path={`M${d.end[0] - 3.2} ${d.end[1]}a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0 -6.4 0`} color={theme.accent} />}
        </Canvas>
      )}
    </View>
  )
}

/** A widget's history over the range chosen, with gaps where nothing was read, and when it starts and ends. */
export function History({ points, bars, every, name }: { points: Points; bars: boolean; every: number; name: string }) {
  const theme = useTheme()
  const [width, setWidth] = useState(0)
  const dots = plot(points, bars, every)
  const stamp = (at: number) => new Date(at).toLocaleString(locale(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  const paths = useMemo(() => {
    if (!width) return null
    const x = (v: number) => (v * width) / 320
    if (bars) return { bars: dots.map((p) => `M${x(p.x) - 2} ${p.base}V${p.y}H${x(p.x) + 2}V${p.base}Z`) }
    let line = ''
    for (const p of dots) line += `${p.gap ? 'M' : 'L'}${x(p.x).toFixed(1)} ${p.y.toFixed(1)}`
    return { line, end: dots.length ? [x(dots[dots.length - 1].x), dots[dots.length - 1].y] : null }
  }, [dots, width, bars])
  if (!dots.length) return null
  const values = dots.map((p) => p.point.value!)
  return (
    <View accessible accessibilityLabel={`${name} · ${Math.min(...values)} – ${Math.max(...values)}`} style={{ gap: 4 }}>
      <View style={{ height: 100 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {paths && (
          <Canvas style={{ width, height: 100 }}>
            {[6, 50, 94].map((y) => <Path key={y} path={`M0 ${y}H${width}`} style="stroke" strokeWidth={StyleSheet.hairlineWidth} color={theme.border} />)}
            {paths.bars?.map((p, i) => <Path key={i} path={p} color={theme.accent} />)}
            {paths.line && <Path path={paths.line} style="stroke" strokeWidth={2} strokeJoin="round" strokeCap="round" color={theme.accent} />}
            {paths.end && <Path path={`M${paths.end[0] - 3} ${paths.end[1]}a3 3 0 1 0 6 0a3 3 0 1 0 -6 0`} color={theme.accent} />}
          </Canvas>
        )}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: theme.faint, fontSize: 12 }}>{stamp(points[0].at)}</Text>
        <Text style={{ color: theme.faint, fontSize: 12 }}>{stamp(points[points.length - 1].at)}</Text>
      </View>
    </View>
  )
}

// ---- sources

const OWN: Partial<Record<DashboardSource, GlyphName>> = { runs: 'clock', tokens: 'bolt', json: 'globe' }
/** A source's mark: the app's own icon, or one of OpenKumi's in a tile of its own. */
export function SourceMark({ source, size = 30 }: { source: DashboardSource; size?: number }) {
  const theme = useTheme()
  const power = useSuperpowers().superpowers.find((p) => p.id === source)
  const glyph = OWN[source]
  if (!glyph && power) return <SuperpowerIcon power={power} size={size} />
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.24, alignItems: 'center', justifyContent: 'center', backgroundColor: source === 'json' ? '#8e8e93' : theme.primary }}>
      <Glyph name={glyph ?? 'chart'} size={size * 0.6} color={source === 'json' ? '#ffffff' : theme.onPrimary} weight={2} />
    </View>
  )
}

/** A word or two in a capsule: green when ready, amber for an alert, red for a problem, grey otherwise. */
export function Chip({ text, tone = 'quiet' }: { text: string; tone?: 'ok' | 'alert' | 'error' | 'quiet' | 'fresh' }) {
  const theme = useTheme()
  const [bg, fg] =
    tone === 'ok' ? [theme.okTint, theme.okText] : tone === 'alert' ? [theme.runTint, theme.runText] : tone === 'error' ? [theme.errTint, theme.err] : tone === 'fresh' ? [theme.freshTint, theme.freshText] : [theme.bubble, theme.muted]
  return (
    <View style={[styles.chip, { backgroundColor: bg }]}>
      <Text style={[styles.chipText, { color: fg }]} numberOfLines={1}>{text}</Text>
    </View>
  )
}
export const NeedChip = ({ need, source }: { need: Need; source: DashboardSource }) => <Chip text={needWords(need, source)} tone={need === 'ready' ? 'ok' : 'quiet'} />

// ---- the list

/** A dashboard in the list: its first number and the last few readings, whose bot, and what is worth saying. */
export function BoardCard({ d, wide, onPress }: { d: DashboardSummary; wide?: boolean; onPress: () => void }) {
  const theme = useTheme()
  const bot = useStore((s) => s.bots.find((b) => b.id === d.botId))
  const h = d.headline
  const m = mark(d)
  const stale = d.stale || h?.error
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[d.title, h && h.value !== undefined ? `${h.title} ${h.value}` : '', m?.text, bot?.name].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.card, { backgroundColor: theme.groupCard }, wide ? styles.wide : styles.half, pressed && { opacity: 0.7 }]}
    >
      <View style={styles.cardTop}>
        {wide && <Avatar bot={bot} size={24} />}
        <Text style={[wide ? styles.cardName : styles.cardTitle, { color: wide ? theme.text : theme.muted }]} numberOfLines={1}>{d.title}</Text>
        {m && (wide || m.tone !== 'quiet') && <Chip text={m.text} tone={m.tone} />}
      </View>
      <View style={styles.valueRow}>
        <Text style={[styles.value, { color: stale ? theme.faint : theme.text }]} numberOfLines={1}>{h?.value === undefined ? '—' : wide ? num(h.value) : short(h.value)}</Text>
        {wide && h && <Text style={[styles.unit, { color: theme.muted }]} numberOfLines={1}>{h.title}</Text>}
      </View>
      {h && h.recent.length > 1 && h.chart !== 'number' ? (
        <View style={stale && { opacity: 0.35 }}><Spark values={h.recent} bars={h.chart === 'bars'} height={wide ? 46 : 34} /></View>
      ) : (
        <View style={{ height: wide ? 0 : 34 }} />
      )}
      <View style={styles.cardFoot}>
        {!wide && <Avatar bot={bot} size={18} />}
        <Text style={[styles.foot, { color: d.stale ? theme.err : theme.faint }]} numberOfLines={1}>
          {d.stale && !wide ? t('Check access') : [wide ? bot?.name : bot?.name, when(h?.at), wide && d.widgets && d.widgets > 1 ? t('+{n} more', { n: d.widgets - 1 }) : ''].filter(Boolean).join(' · ')}
        </Text>
      </View>
    </Pressable>
  )
}

// ---- starting one

/** The bot a dashboard is for, as a chip: pressed, it asks which. */
export function BotChip({ botId, onPress }: { botId: string; onPress?: () => void }) {
  const theme = useTheme()
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('For {name}', { name: bot?.name ?? '' })}
      accessibilityHint={onPress ? t('Choose another bot') : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.botChip, { backgroundColor: theme.groupCard, borderColor: theme.border }, pressed && { opacity: 0.7 }]}
    >
      <Avatar bot={bot} size={26} />
      <Text style={{ color: theme.text, fontWeight: '600', fontSize: 15 }} numberOfLines={1}>{bot?.name}</Text>
      {onPress && <Glyph name="down" size={15} color={theme.muted} weight={2.2} />}
    </Pressable>
  )
}

/** Which bot: every bot, the chosen one checked. A dashboard reads with its bot's sign-ins and keys. */
export function BotSheet({ chosen, choose, close }: { chosen: string; choose: (id: string) => void; close: () => void }) {
  const theme = useTheme()
  const bots = useStore((s) => s.bots)
  return (
    <Modal presentationStyle="pageSheet" visible onRequestClose={close} animationType="slide">
      <SheetBar title={t('Which bot?')} right={t('Done')} onRight={close} />
      <ScrollView style={{ backgroundColor: theme.group }} contentContainerStyle={styles.sheetPage}>
        <Section inset={62} footer={t('A dashboard reads with its bot’s sign-ins and keys, and its alerts come from that bot.')}>
          {bots.map((b) => (
            <Row key={b.id} leading={<Avatar bot={b} size={34} />} label={b.name} detail={<Text style={{ color: theme.faint, fontSize: 13.5 }} numberOfLines={1}>{b.description}</Text>} checked={b.id === chosen} onPress={() => (choose(b.id), close())} />
          ))}
        </Section>
      </ScrollView>
    </Modal>
  )
}

/** A sheet's bar: what is left of it (Cancel), its title, and what is right of it (Done, Save). */
export function SheetBar({ title, left, onLeft, right, onRight, rightDisabled }: { title: string; left?: string; onLeft?: () => void; right?: string; onRight?: () => void; rightDisabled?: boolean }) {
  const theme = useTheme()
  return (
    <View style={[styles.bar, { backgroundColor: theme.group }]}>
      <View style={styles.barSide}>
        {!!left && <Pressable accessibilityRole="button" hitSlop={8} onPress={onLeft}><Text style={{ color: theme.accent, fontSize: 16 }}>{left}</Text></Pressable>}
      </View>
      <Text accessibilityRole="header" style={[styles.barTitle, { color: theme.text }]} numberOfLines={1}>{title}</Text>
      <View style={[styles.barSide, { alignItems: 'flex-end' }]}>
        {!!right && <Pressable accessibilityRole="button" hitSlop={8} disabled={rightDisabled} onPress={onRight}><Text style={{ color: rightDisabled ? theme.faint : theme.accent, fontSize: 16, fontWeight: '600' }}>{right}</Text></Pressable>}
      </View>
    </View>
  )
}

/**
 * The start of a dashboard: the bot, what to keep an eye on (which the bot's model drafts), and the
 * starters, each saying whether it is ready for that bot. On the empty list, and in its sheet.
 */
export function StartForm({ bot, pickBot, draft, starter, empty }: { bot: string; pickBot: () => void; draft: (prompt: string) => void; starter: (id: string) => void; empty: () => void }) {
  const theme = useTheme()
  const name = useStore((s) => s.bots.find((b) => b.id === bot)?.name ?? '')
  const connected = useStore((s) => s.connected)
  const { need } = useReadiness(bot)
  const [prompt, setPrompt] = useState('')
  const can = connected && !!prompt.trim()
  return (
    <View style={{ gap: 14 }}>
      <BotChip botId={bot} onPress={pickBot} />
      <TextInput
        accessibilityLabel={t('What should {bot} keep an eye on?', { bot: name })}
        value={prompt}
        onChangeText={setPrompt}
        placeholder={t('What should {bot} keep an eye on? For example: “Track automation runs and tell me when they reach 10.”', { bot: name })}
        placeholderTextColor={theme.faint}
        multiline
        maxLength={1200}
        style={[styles.ask, { backgroundColor: theme.groupCard, color: theme.text }]}
      />
      <View style={styles.askRow}>
        <Pressable
          accessibilityRole="button"
          disabled={!can}
          onPress={() => draft(prompt)}
          style={({ pressed }) => [styles.primary, { backgroundColor: can ? theme.primary : theme.bubble }, pressed && { opacity: 0.7 }]}
        >
          <Glyph name="bolt" size={15} color={can ? theme.onPrimary : theme.faint} weight={2.2} />
          <Text style={{ color: can ? theme.onPrimary : theme.faint, fontWeight: '600', fontSize: 15 }}>{t('Draft it')}</Text>
        </Pressable>
        <Text style={[styles.small, { color: theme.muted }]}>{t('{bot}’s model drafts it once. You check every source before saving.', { bot: name })}</Text>
      </View>
      <Section title={t('Or start from')} inset={58}>
        {STARTERS.map((s) => {
          const n = s.id === 'activity' ? 'ready' : need(s.source)
          return <Row key={s.id} leading={<SourceMark source={s.source} />} label={starterTitle(s)} detail={starterAbout(s)} trailing={<NeedChip need={n} source={s.source} />} onPress={() => starter(s.id)} />
        })}
        <Row leading={<View style={[styles.plus, { backgroundColor: theme.bubble }]}><Glyph name="plus" size={17} color={theme.muted} weight={2.2} /></View>} label={t('Start empty')} opens onPress={empty} />
      </Section>
    </View>
  )
}

// ---- a widget's tile

/** A widget as a dashboard draws it: its title, its latest value, a chart below and how it is read. */
export function Tile({ w, sample, error, reading, unset, wide, children, foot, onPress }: {
  w: Widget
  sample?: Sample
  error?: string
  reading?: boolean
  unset?: boolean
  wide?: boolean
  children?: ReactNode
  foot?: string
  onPress?: () => void
}) {
  const theme = useTheme()
  const body = (
    <>
      <View style={styles.cardTop}>
        <Text style={[styles.cardTitle, { color: theme.muted }]} numberOfLines={1}>{w.title || sourceName(w.source)}</Text>
        {onPress && <Glyph name="sliders" size={14} color={theme.faint} weight={2} />}
      </View>
      {unset ? (
        <Text style={{ color: theme.accent, fontWeight: '600', fontSize: 15, paddingVertical: 8 }}>{t('Set up')}</Text>
      ) : reading ? (
        <ActivityIndicator style={{ alignSelf: 'flex-start', paddingVertical: 10 }} color={theme.muted} />
      ) : sample?.rows ? (
        <View style={{ gap: 6, paddingTop: 2 }}>
          {!sample.rows.length && <Text style={{ color: theme.muted }}>{t('No issues')}</Text>}
          {sample.rows.slice(0, wide ? 20 : 3).map((row) => (
            <View key={row.key} style={{ flexDirection: 'row', gap: 6 }}>
              <Text style={{ color: theme.accent, fontWeight: '600', fontSize: 13.5 }}>{row.key}</Text>
              <Text style={{ color: theme.text, fontSize: 13.5, flex: 1 }} numberOfLines={1}>{row.title}</Text>
              {wide && <Text style={{ color: theme.faint, fontSize: 13 }}>{row.state}</Text>}
            </View>
          ))}
          {sample.more && wide && <Text style={{ color: theme.faint, fontSize: 13 }}>{t('More issues in Linear')}</Text>}
        </View>
      ) : (
        <Text style={[styles.value, { color: error ? theme.faint : theme.text }]} numberOfLines={1}>{sample ? (sample.report?.unit ? shown(sample) : wide ? num(sample.value) : short(sample.value)) : '—'}</Text>
      )}
      {!!error && <Text style={{ color: theme.err, fontSize: 13 }} numberOfLines={3}>{error}</Text>}
      {children}
      {!!sample?.report && <Text style={[styles.foot, { color: theme.faint }]} numberOfLines={1}>{sample.report.file} · {when(sample.report.modified)}</Text>}
      {!!foot && <Text style={[styles.foot, { color: theme.faint }]} numberOfLines={2}>{foot}</Text>}
    </>
  )
  const style = [styles.card, { backgroundColor: theme.groupCard }, wide ? styles.wide : styles.half]
  return onPress ? (
    <Pressable accessibilityRole="button" accessibilityLabel={w.title} onPress={onPress} style={({ pressed }) => [style, pressed && { opacity: 0.7 }]}>{body}</Pressable>
  ) : (
    <View style={style}>{body}</View>
  )
}


const styles = StyleSheet.create({
  chip: { minHeight: 22, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 11, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  chipText: { fontSize: 12.5, fontWeight: '600' },
  card: { borderRadius: 16, paddingHorizontal: 13, paddingTop: 12, paddingBottom: 11, gap: 4 },
  half: { flexBasis: '47%', flexGrow: 1 },
  wide: { width: '100%' },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  cardTitle: { flex: 1, fontSize: 13.5, fontWeight: '500' },
  cardName: { flex: 1, fontSize: 15.5, fontWeight: '600' },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  value: { fontSize: 28, fontWeight: '700', letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 14, flexShrink: 1 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  foot: { fontSize: 12, flexShrink: 1 },
  botChip: { flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start', borderRadius: 22, paddingLeft: 5, paddingRight: 12, paddingVertical: 4, borderWidth: StyleSheet.hairlineWidth },
  ask: { borderRadius: 14, paddingHorizontal: 14, paddingTop: 13, paddingBottom: 13, minHeight: 96, fontSize: 16.5, lineHeight: 22, textAlignVertical: 'top' },
  askRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  primary: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 15, borderRadius: 19 },
  small: { flex: 1, fontSize: 13, lineHeight: 17 },
  plus: { width: 30, height: 30, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 16, gap: 10 },
  barSide: { flex: 1 },
  barTitle: { fontWeight: '600', fontSize: 16.5, flexShrink: 1, textAlign: 'center' },
  sheetPage: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 48, gap: 18 },
})
export const partStyles = styles
