// The pages of a month's story (app/story.tsx): one thing each, in one strong colour, with one
// number that stands out, one simple chart, and the bots it is about. What is on them comes worked
// out (@openkumi/client/story); here are the words and the drawing. A chart is read out as one
// sentence with what it shows.
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Animated, Easing, Image, Linking, Pressable, StyleSheet, Switch, Text, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import type { BodyColor, TeamBot } from '@openkumi/shared'
import { usePowerIcon } from '@openkumi/client/approvals'
import { BODY_COLORS, VIEWS } from '@openkumi/client/mascot'
import type { Page, Story } from '@openkumi/client/story'
import { luminance } from '@openkumi/client/themes'
import { modelLabel } from '@openkumi/client/usage'
import { locale, t } from '@openkumi/client/i18n'
import { Glyph, PathGlyph, SuperpowerIcon } from './icons'
import { BotHead, Mascot } from './Mascot'
import { canKeepCard, canShareCard, drawCard, keepCard, shareCard } from './storyPicture'
import { INK, beganOn, dayName, hourOf, monthName, shortDay } from './storyWords'
import { type Theme } from './theme'
import { toast } from './Toast'

/** What a page wears: its colour, what is written on it, its number, and the quiet parts of its chart. */
export interface Dress {
  back: string
  ink: string
  loud: string
  quiet: string
}

/** The colour of each page, and another for when the bot it is about is that colour itself. */
const COLOURS: Record<Exclude<Page['kind'], 'cover'> | 'card', [BodyColor, BodyColor]> = {
  most: ['lemon', 'mint'],
  asked: ['periwinkle', 'lime'],
  runs: ['mint', 'lemon'],
  hour: ['tangerine', 'sky'],
  day: ['coral', 'lemon'],
  power: ['sky', 'tangerine'],
  joined: ['lime', 'periwinkle'],
  model: ['grape', 'mint'],
  card: ['berry', 'sky'],
}

const mix = (a: string, b: string, much: number) => {
  const [x, y] = [a, b].map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * much).toString(16).padStart(2, '0')).join('')}`
}

/** The jelly's own colour by day; by night a deep one of it, with the colour itself for what stands out. */
export function dressOf(kind: Page['kind'] | 'card', theme: Theme, dark: boolean, about?: TeamBot): Dress {
  const [usual, other] = kind === 'cover' ? [null, null] : COLOURS[kind]
  const colour = usual && other ? BODY_COLORS[about?.look?.color === usual ? other : usual].hex : theme.accent.slice(0, 7)
  if (dark) return { back: mix(colour, '#15101d', 0.8), ink: mix(colour, '#ffffff', 0.82), loud: colour, quiet: `${colour}33` }
  // The cover is in the theme's accent, which may be dark.
  const ink = luminance(colour) > 0.3 ? INK : '#ffffff'
  return { back: colour, ink, loud: ink, quiet: `${ink}2b` }
}

/** The bot a page is about, if it is about one. */
export function aboutOf(page: Page): string | undefined {
  if (page.kind === 'most') return page.top.id
  if (page.kind === 'asked') return page.to
  if (page.kind === 'runs') return page.top?.id
  return undefined
}

interface Props {
  story: Story
  page: Page
  dress: Dress
  /** It is the page on screen. */
  current: boolean
  /** Nothing moves: the phone, or the person, asked for that. Null until the phone has said. */
  still: boolean | null
}

/** From 0 to 1 once the page is first on screen: what its chart grows by. */
function useArrival(current: boolean, still: boolean | null) {
  const on = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (still === null) return
    if (still) return on.setValue(1)
    if (current) Animated.timing(on, { toValue: 1, duration: 700, delay: 120, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start()
  }, [current, still])
  return on
}

export function StoryPage({ story, page, dress, current, still }: Props) {
  const on = useArrival(current, still)
  const bot = (id: string) => story.bots.find((b) => b.id === id)
  const name = (id: string) => bot(id)?.name ?? id
  const live = current && still === false
  const team = story.pages[0].kind === 'cover' ? story.pages[0].bots : []
  const star = (id: string | undefined, size = 140) => {
    const who = id ? bot(id) : undefined
    return who && <Mascot look={who.look} emoji={who.emoji} size={size} live={live} />
  }
  const standing = (ids: string[]) => <Standing ids={ids} star={star} />
  const bars = (rows: Row[]) => <Bars rows={rows} dress={dress} on={on} />
  switch (page.kind) {
    case 'cover': {
      const line = [story.soFar && t('so far'), story.began && beganOn(story.began)].filter(Boolean).join(', ')
      return (
        <View style={styles.cover}>
          <View>
            <Text style={[styles.month, { color: dress.ink }]} maxFontSizeMultiplier={1.2} adjustsFontSizeToFit numberOfLines={1} accessibilityRole="header">{monthName(story)}</Text>
            <Text style={[styles.title, { color: dress.ink }]}>{t('with your bots')}</Text>
            {!!line && <Text style={[styles.caption, { color: dress.ink }]}>{line}</Text>}
          </View>
          <View style={styles.crowd}>
            {page.bots.slice(0, 7).map((id, i) => <View key={id} style={{ marginHorizontal: -6, marginTop: i > 2 ? -14 : 0 }}>{star(id, page.bots.length > 4 ? 108 : 132)}</View>)}
          </View>
          <Text style={[styles.caption, { color: dress.ink }]}>{t('What you and your bots got up to, a page at a time. Only who, when and how much: nothing anyone wrote is in it.')}</Text>
        </View>
      )
    }
    case 'most':
      return (
        <Told title={t('{name} had the most to do', { name: name(page.top.id) })} number={page.top.count} caption={t('messages, calls and automation runs')} dress={dress} star={star(page.top.id)}>
          {bars(page.all.slice(0, 5).map(({ id, count }) => ({ key: id, name: name(id), count, lead: <Head bot={bot(id)} /> })))}
        </Told>
      )
    case 'asked':
      return (
        <Told title={t('{first} asked {second} for help', { first: name(page.from), second: name(page.to) })} number={page.count} caption={t('times')} dress={dress}>
          <View style={styles.pair}>
            {star(page.from, 128)}
            <PathGlyph d="M3 12h17M14 6l6 6-6 6" size={34} color={dress.loud} weight={2.6} />
            {star(page.to, 128)}
          </View>
          {page.all.length > 1 && bars(page.all.slice(0, 4).map(({ from, to, count }) => ({ key: `${from} ${to}`, name: `${name(from)} → ${name(to)}`, said: t('{first} asked {second} for help', { first: name(from), second: name(to) }), count })))}
        </Told>
      )
    case 'runs':
      return (
        <Told title={t('Your automations ran')} number={page.count} caption={t('{count, plural, one {time} other {times}}', { count: page.count })} dress={dress} star={star(page.top?.id)}>
          <Calendar days={page.days} start={story.month.start} dress={dress} on={on} />
          {page.top && <Text style={[styles.caption, { color: dress.ink }]}>{t('{name} had the most: {count}', { name: name(page.top.id), count: page.top.count })}</Text>}
        </Told>
      )
    case 'hour':
      return (
        <Told title={t('When you wrote and called most')} number={hourOf(page.hour)} caption={t('{count, plural, one {# message or call} other {# messages and calls}} between {from} and {to}', { count: page.count, from: hourOf(page.hour), to: hourOf(page.hour + 1) })} dress={dress}>
          <Columns values={page.hours} lit={page.hour} ticks={[0, 6, 12, 18].map((h) => [h, hourOf(h)])} label={(h) => hourOf(h)} dress={dress} on={on} />
          {standing(team.slice(0, 1))}
        </Told>
      )
    case 'day':
      return (
        <Told title={dayName(page.at)} number={page.count} caption={t('messages, questions, calls and automation runs, more than on any other day')} dress={dress}>
          <Columns values={page.days} lit={new Date(page.at).getDate() - 1} ticks={[0, 7, 14, 21, 28].filter((d) => d < page.days.length).map((d) => [d, String(d + 1)])} label={(d) => shortDay(story.month.start + d * 864e5 + 432e5)} dress={dress} on={on} />
          {standing(team.slice(0, 3))}
        </Told>
      )
    case 'power':
      return (
        <Told title={t('Your bots used {name} most', { name: page.name })} number={page.count} caption={page.atLeast ? t('times, or a few more') : t('times')} dress={dress} star={<Power id={page.id} name={page.name} size={76} />}>
          {page.all.length > 1 && bars(page.all.slice(0, 5).map(({ id, name, count }) => ({ key: id, name, count, lead: <Power id={id} name={name} size={32} /> })))}
        </Told>
      )
    case 'joined':
      return (
        <Told title={page.bots.length === 1 ? t('{name} joined your team', { name: name(page.bots[0].id) }) : t('New on your team')} number={page.bots.length} caption={t('{count, plural, one {new bot} other {new bots}}', { count: page.bots.length })} dress={dress}>
          <View style={styles.joined}>
            {page.bots.slice(0, 6).map(({ id, at }) => (
              <View key={id} style={{ alignItems: 'center', width: page.bots.length > 1 ? '44%' : '100%' }} accessible>
                {star(id, page.bots.length > 2 ? 96 : 136)}
                <Text style={[styles.name, { color: dress.ink }]} numberOfLines={2}>{name(id)}</Text>
                <Text style={{ color: dress.ink, opacity: 0.75, fontSize: 14 }}>{shortDay(at)}</Text>
              </View>
            ))}
          </View>
        </Told>
      )
    case 'model':
      return (
        <Told title={t('More went through {model} than any other model', { model: modelLabel(page.top.model) })} number={`${page.share}%`} caption={t('of the tokens your bots used')} dress={dress}>
          {bars(page.all.slice(0, 5).map(({ provider, model, share }) => ({ key: `${provider} ${model}`, name: modelLabel(model), count: share, text: share ? `${share}%` : '<1%' })))}
          {standing(team.slice(1, 2))}
        </Told>
      )
  }
}

/** A page's title, its number with what it counts, whoever it is about beside it, and its chart. */
function Told({ title, number, caption, dress, star, children }: { title: string; number: number | string; caption: string; dress: Dress; star?: ReactNode; children?: ReactNode }) {
  const shown = typeof number === 'number' ? new Intl.NumberFormat(locale()).format(number) : number
  return (
    <>
      <Text style={[styles.title, { color: dress.ink }]} accessibilityRole="header">{title}</Text>
      <View style={styles.told}>
        <View style={{ flex: 1 }} accessible accessibilityLabel={`${shown} ${caption}`}>
          <Text style={[styles.number, { color: dress.loud }]} maxFontSizeMultiplier={1.1} adjustsFontSizeToFit numberOfLines={1}>{shown}</Text>
          <Text style={[styles.caption, { color: dress.ink }]}>{caption}</Text>
        </View>
        {star}
      </View>
      {children}
    </>
  )
}

/** Bots under a chart, as large as the room it leaves; nobody on a small phone, or with large text, where there is none. */
function Standing({ ids, star }: { ids: string[]; star: (id: string, size: number) => ReactNode }) {
  const [room, setRoom] = useState(0)
  const size = Math.min(ids.length > 1 ? 112 : 168, (room * VIEWS.full.width) / VIEWS.full.height)
  return (
    <View style={styles.standing} onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
      {size >= 84 && <View style={styles.row}>{ids.map((id) => <View key={id}>{star(id, size)}</View>)}</View>}
    </View>
  )
}

const Head = ({ bot }: { bot: TeamBot | undefined }) => <BotHead bot={bot} size={38} />

function Power({ id, name, size }: { id: string; name: string; size: number }) {
  return <SuperpowerIcon power={{ icon: usePowerIcon(id), name }} size={size} />
}

// ---- the charts

interface Row {
  key: string
  name: string
  count: number
  /** How the count is written, when not as it is; and the name as it is read out, when not as it is written. */
  text?: string
  said?: string
  lead?: ReactNode
}

/** Counts side by side as bars, each under its name; the first is the one that stands out. */
function Bars({ rows, dress, on }: { rows: Row[]; dress: Dress; on: Animated.Value }) {
  const top = Math.max(...rows.map((row) => row.count), 1)
  return (
    <View style={{ gap: 16 }} accessible accessibilityRole="image" accessibilityLabel={rows.map((row) => `${row.said ?? row.name}: ${row.text ?? row.count}`).join('. ')}>
      {rows.map((row, i) => (
        <View key={row.key} style={styles.bar}>
          {row.lead}
          <View style={{ flex: 1, gap: 4 }}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Text style={[styles.name, { color: dress.ink, flex: 1 }]} numberOfLines={1}>{row.name}</Text>
              <Text style={[styles.name, { color: dress.ink, fontVariant: ['tabular-nums'] }]}>{row.text ?? row.count}</Text>
            </View>
            <View style={[styles.track, { backgroundColor: dress.quiet }]}>
              <Animated.View style={[styles.fill, { width: `${Math.max((row.count / top) * 100, 2)}%`, backgroundColor: dress.loud, opacity: i ? 0.55 : 1, transform: [{ scaleX: on }] }]} />
            </View>
          </View>
        </View>
      ))}
    </View>
  )
}

/** A count for each hour or day, with the highest lit. */
function Columns({ values, lit, ticks, label, dress, on }: { values: number[]; lit: number; ticks: [number, string][]; label: (at: number) => string; dress: Dress; on: Animated.Value }) {
  const top = Math.max(...values, 1)
  const [width, setWidth] = useState(0)
  const step = width / values.length
  // Read out: what there was, without the hours and days there was nothing.
  const said = values.map((n, at) => [n, at]).filter(([n]) => n).map(([n, at]) => `${label(at)}: ${n}`).join('. ')
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={said} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={styles.columns}>
        {values.map((n, at) => (
          <View key={at} style={styles.column}>
            <Animated.View style={[styles.stem, { height: `${Math.max((n / top) * 100, 2.5)}%`, backgroundColor: at === lit ? dress.loud : n ? dress.ink : dress.quiet, opacity: at === lit || !n ? 1 : 0.38, transform: [{ scaleY: on }] }]} />
          </View>
        ))}
      </View>
      <View style={{ height: 24 }}>
        {ticks.map(([at, text]) => <Text key={at} maxFontSizeMultiplier={1.2} style={[styles.tick, { left: at * step, color: dress.ink }]}>{text}</Text>)}
      </View>
    </View>
  )
}

/** Where the week begins on a Sunday; elsewhere it is a Monday. */
const SUNDAYS = /[-_](US|CA|MX|BR|CO|PE|VE|JP|KR|TW|HK|IN|IL|ZA|PH)\b/i

/** The month as a calendar: the more there was on a day, the stronger it is. */
function Calendar({ days, start, dress, on }: { days: number[]; start: number; dress: Dress; on: Animated.Value }) {
  const top = Math.max(...days, 1)
  const monday = SUNDAYS.test(new Intl.DateTimeFormat(locale()).resolvedOptions().locale) ? 0 : 1
  const lead = (new Date(start).getDay() - monday + 7) % 7
  const cells: (number | null)[] = [...Array.from({ length: lead }, () => null), ...days.map((_, i) => i)]
  while (cells.length % 7) cells.push(null)
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7))
  const said = days.map((n, i) => [n, i]).filter(([n]) => n).map(([n, i]) => `${shortDay(start + i * 864e5 + 432e5)}: ${n}`).join('. ')
  return (
    <Animated.View style={{ gap: 5, opacity: on }} accessible accessibilityRole="image" accessibilityLabel={said}>
      {weeks.map((week, w) => (
        <View key={w} style={{ flexDirection: 'row', gap: 5 }}>
          {week.map((day, i) => (
            <View key={i} style={[styles.day, day !== null && { backgroundColor: dress.quiet }]}>
              {day !== null && days[day] > 0 && <View style={[StyleSheet.absoluteFill, { backgroundColor: dress.loud, opacity: 0.6 + 0.4 * (days[day] / top) }]} />}
              {day !== null && <Text maxFontSizeMultiplier={1.2} style={{ fontSize: 13, fontWeight: '600', color: days[day] ? dress.back : dress.ink }}>{day + 1}</Text>}
            </View>
          ))}
        </View>
      ))}
    </Animated.View>
  )
}

// ---- the picture at the end

/** The picture to share, as it is: what is on screen is the file that is shared. */
export function SharePage({ story, dress, current }: { story: Story; dress: Dress; current: boolean }) {
  const [names, setNames] = useState(true)
  const [uri, setUri] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // Drawn when first looked at, and again with or without the names.
  const wanted = useRef(false)
  wanted.current ||= current
  useEffect(() => {
    if (!wanted.current) return
    try {
      setUri(drawCard(story, names))
      setError('')
    } catch (e) {
      // Not the one from before: it may have the names in it.
      setUri(null)
      setError((e as Error).message)
    }
  }, [story, names, wanted.current])

  const doing = (what: () => Promise<void>, failed: string) => () => {
    if (busy || !uri) return
    setBusy(true)
    what()
      .catch((e: Error & { code?: string }) =>
        e.code === 'ERR_DENIED'
          ? Alert.alert(t('OpenKumi can’t add to Photos'), t('You can let it in Settings, under OpenKumi › Photos › Add Photos Only.'), [
              { text: t('Not now'), style: 'cancel' },
              { text: t('Open Settings'), onPress: () => void Linking.openSettings() },
            ])
          : Alert.alert(failed, e.message),
      )
      .finally(() => setBusy(false))
  }
  const keep = async () => {
    await keepCard(uri!)
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    toast(t('Saved to Photos'))
  }
  const button = (label: string, icon: ComponentProps<typeof Glyph>['name'], onPress: () => void, loud: boolean) => (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !uri || busy }} disabled={!uri || busy} onPress={onPress} style={({ pressed }) => [styles.button, { backgroundColor: loud ? dress.loud : dress.quiet, opacity: pressed || !uri ? 0.6 : 1 }]}>
      <Glyph name={icon} size={18} color={loud ? dress.back : dress.ink} weight={2} />
      <Text style={{ color: loud ? dress.back : dress.ink, fontSize: 16, fontWeight: '700', flexShrink: 1 }}>{label}</Text>
    </Pressable>
  )
  return (
    <>
      <Text style={[styles.title, { color: dress.ink }]} accessibilityRole="header">{t('Your month in a picture')}</Text>
      <View style={styles.card}>
        {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="contain" accessible accessibilityLabel={names ? t('The picture: how much you and your bots did together, and the bots with their names') : t('The picture: how much you and your bots did together, and the bots without their names')} /> : !error && <ActivityIndicator color={dress.ink} />}
      </View>
      {!!error && <Text accessibilityRole="alert" style={[styles.caption, { color: dress.ink }]}>{error}</Text>}
      <View style={styles.names} accessible accessibilityRole="switch" accessibilityState={{ checked: names }} accessibilityLabel={t('Show the bots’ names')} accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={() => setNames(!names)}>
        <Text style={[styles.name, { color: dress.ink, flex: 1 }]}>{t('Show the bots’ names')}</Text>
        <Switch value={names} onValueChange={setNames} trackColor={{ true: dress.loud, false: dress.quiet }} thumbColor="#ffffff" ios_backgroundColor={dress.quiet} />
      </View>
      <View style={styles.buttons}>
        {canShareCard && button(t('Share'), 'share', doing(() => shareCard(uri!), t('Could not share')), true)}
        {canKeepCard && button(t('Save to Photos'), 'save', doing(keep, t('Not saved')), false)}
      </View>
      <Text style={[styles.caption, { color: dress.ink }]}>{t('Nothing leaves your phone until you share it.')}</Text>
    </>
  )
}

const styles = StyleSheet.create({
  cover: { flexGrow: 1, justifyContent: 'space-between', gap: 22 },
  month: { fontSize: 66, fontWeight: '800', letterSpacing: -2 },
  title: { fontSize: 29, lineHeight: 35, fontWeight: '800', letterSpacing: -0.6 },
  caption: { fontSize: 16, lineHeight: 22, fontWeight: '500', opacity: 0.85 },
  number: { fontSize: 104, lineHeight: 116, fontWeight: '800', letterSpacing: -4 },
  told: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 15, fontWeight: '700' },
  crowd: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'flex-end' },
  pair: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  // No height of its own: it takes what the rest leaves, and whoever stands in it does not change that.
  standing: { flex: 1, flexBasis: 0, minHeight: 0 },
  row: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 4 },
  joined: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  track: { height: 14, borderRadius: 7, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 7, transformOrigin: 'left' },
  columns: { height: 200, flexDirection: 'row', alignItems: 'flex-end' },
  column: { flex: 1, height: '100%', justifyContent: 'flex-end', paddingHorizontal: 1.5 },
  stem: { borderRadius: 4, transformOrigin: 'bottom' },
  tick: { position: 'absolute', top: 5, fontSize: 12.5, fontWeight: '600', opacity: 0.8 },
  day: { flex: 1, height: 38, borderRadius: 11, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  card: { width: '86%', alignSelf: 'center', aspectRatio: 1080 / 1350, borderRadius: 20, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  names: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  button: { flexGrow: 1, minHeight: 50, borderRadius: 25, paddingHorizontal: 20, paddingVertical: 10, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
})
