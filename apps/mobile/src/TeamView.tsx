// Stats › Team View on the phone: you and your bots, and how you work together, as on the computer
// (apps/web/src/TeamView.tsx), drawn tall for a narrow screen. What is fetched, placed and counted
// is shared (@openkumi/client/team); this file draws it and keeps it moving. The lines are drawn
// with Skia; what moves along them is moved by the system (the native driver), so the phone is
// not asked to redraw the picture for every step. A bot tapped says what it did, under the picture.
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, AppState, Easing, Pressable, StyleSheet, Text, View } from 'react-native'
import { Canvas, DashPathEffect, Path, Skia } from '@shopify/react-native-skia'
import type { Team, TeamEvent, Usage } from '@openkumi/shared'
import { VIEWS } from '@openkumi/client/mascot'
import {
  type Fact, type FetchedTeam, type Layout, type Speed, type Tally, PACE, SPEEDS, YOU,
  along, busyness, endsOf, facts as factsOf, layout as placeAll, mainOf, most, onLine, pairOf, pool, powerName, presentAt, replay as planReplay, tally, thickness,
} from '@openkumi/client/team'
import { type Range, colorOf, groupBy, providerName, tokens } from '@openkumi/client/usage'
import { useStore } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { Glyph, PathGlyph } from './icons'
import { BotHead, Mascot } from './Mascot'
import { Note, Section, Segments } from './SettingsUi'
import { askToShare, canShareTeam } from './teamPicture'
import { useAppearance, useTheme } from './theme'

const PERSON = 'M8 8a4 4 0 1 0 8 0 4 4 0 1 0-8 0M4.5 20.5a7.5 7.5 0 0 1 15 0'
const ASK = { light: '#9333ea', dark: '#c08cff' }
const OWNER = { light: '#2563eb', dark: '#6aa9ff' }

export function TeamView({ fetched: { team, error, fresh }, usage, range }: { fetched: FetchedTeam; usage: Usage | null; range: Range }) {
  const counted = useMemo(() => (team ? tally(team.events) : null), [team])
  const order = useRef<string[] | undefined>(undefined)
  const placed = useMemo(() => {
    if (!team || !counted) return null
    const done = placeAll(team, counted, order.current, 'tall')
    order.current = done.order
    return done
  }, [team, counted])
  const facts = useMemo(() => (team && counted ? factsOf(team, counted) : []), [team, counted])
  if (!team || !counted || !placed) return error ? <Note tone="error">{error}</Note> : <Note>{t('Adding it up…')}</Note>
  return (
    <>
      {!!error && <Note tone="error">{error}</Note>}
      <Section bare footer={t('You and your bots, working together. A line joins two of you who wrote to each other, and grows thicker the more you do. Only who, when and how much is shown here, never what anyone wrote.')}>
        <Tiles team={team} counted={counted} usage={usage} />
      </Section>
      <Stage team={team} counted={counted} placed={placed} fresh={fresh} range={range} facts={facts} />
      {facts.length > 0 && (
        <Section title={t('Fun facts')}>
          {facts.map((fact) => <FactRow key={fact.key} fact={fact} team={team} />)}
        </Section>
      )}
    </>
  )
}

// ---- the numbers at the top

function Tiles({ team, counted, usage }: { team: Team; counted: Tally; usage: Usage | null }) {
  const theme = useTheme()
  const appearance = useAppearance()
  const providers = useStore((s) => s.providers)
  const name = (id: string) => team.bots.find((bot) => bot.id === id)?.name ?? id
  const { totals } = counted
  const run = most(counted.byAutomation)
  const helper = most(counted.helpers)
  const between = Object.keys(counted.lines).filter((key) => !onLine(key).includes(YOU)).length
  const byProvider = usage ? groupBy(usage.rows, (row) => row.provider) : []
  const all = byProvider.reduce((sum, group) => sum + group.tokens, 0)
  const tile = (label: string, value: string, detail: string, wide?: ReactNode) => (
    <View style={[styles.tile, { backgroundColor: theme.groupCard }, !!wide && styles.wide]}>
      <Text style={[styles.tileLabel, { color: theme.muted }]}>{label}</Text>
      <Text style={[styles.tileValue, { color: theme.text }]}>{value}</Text>
      {!!detail && <Text style={[styles.tileDetail, { color: theme.faint }]} numberOfLines={2}>{detail}</Text>}
      {wide}
    </View>
  )
  return (
    <View style={styles.tiles}>
      {tile(t('Messages from you'), String(totals.mine), totals.mine ? t('to {bots, plural, one {# bot} other {# bots}} · {calls, plural, one {# call} other {# calls}}', { bots: Object.keys(counted.mine).length, calls: totals.calls }) : t('none in this time'))}
      {tile(t('Messages between bots'), String(totals.messages), totals.messages ? t('{count, plural, one {between # pair of bots} other {between # pairs of bots}}', { count: between }) : t('none in this time'))}
      {tile(t('Automation runs'), String(totals.runs), run ? t('most often: {title}', { title: run[0].split('\n')[1] }) : t('none in this time'))}
      {tile(t('Subagents sent out'), String(totals.helpers), helper ? t('most by {bot}', { bot: name(helper[0]) }) : t('none in this time'))}
      {tile(
        t('Models used'),
        usage ? t('{count} tokens', { count: tokens(all) }) : '–',
        usage && !all ? t('none in this time') : '',
        all > 0 ? (
          <>
            <View style={styles.split}>{byProvider.map((group) => <View key={group.key} style={{ flex: group.tokens, backgroundColor: colorOf(group.key, appearance) }} />)}</View>
            <View style={styles.splitKey}>
              {byProvider.map((group) => (
                <Text key={group.key} style={[styles.tileDetail, { color: theme.muted }]}>
                  <Text style={{ color: colorOf(group.key, appearance) }}>■ </Text>
                  {providerName(group.key, providers)} {group.tokens / all < 0.01 ? '<1' : Math.round((group.tokens / all) * 100)}%
                </Text>
              ))}
            </View>
          </>
        ) : <View />,
      )}
    </View>
  )
}

// ---- who is who

function Face({ id, team, size = 32 }: { id: string; team: Team; size?: number }) {
  if (id === YOU) return <You size={size} />
  return <BotHead bot={team.bots.find((bot) => bot.id === id)} size={size} sign={false} />
}

function You({ size }: { size: number }) {
  return (
    <View style={[styles.you, { width: size, height: size, borderRadius: size / 2, borderWidth: Math.max(1.5, size * 0.05) }]}>
      <PathGlyph d={PERSON} size={size * 0.52} color="#1e3a8a" weight={2.2} />
    </View>
  )
}

function FactRow({ fact, team }: { fact: Fact; team: Team }) {
  const theme = useTheme()
  return (
    <View style={styles.fact}>
      <View style={styles.faces}>{fact.faces.map((id, i) => <View key={id} style={i > 0 && { marginLeft: -10 }}><Face id={id} team={team} size={34} /></View>)}</View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.factLabel, { color: theme.muted }]}>{fact.label.toUpperCase()}</Text>
        <Text style={[styles.factTitle, { color: theme.text }]}>{fact.title}</Text>
        <Text style={[styles.tileDetail, { color: theme.faint }]}>{fact.detail}</Text>
      </View>
    </View>
  )
}

// ---- the picture, and what moves on it

type Flight = { id: number; kind: TeamEvent['kind']; xs: number[]; ys: number[]; progress: Animated.Value }
type Pop = { id: number; bot: string; kind: 'clock' | 'call' }
type Orbit = { id: number; bot: string; n: number }

/** How many points a flight's way is cut into for the system to move it along. */
const STEPS = 12

function Stage({ team, counted, placed, fresh, range, facts }: { team: Team; counted: Tally; placed: Layout & { order: string[] }; fresh: TeamEvent[]; range: Range; facts: Fact[] }) {
  const theme = useTheme()
  const appearance = useAppearance()
  const [width, setWidth] = useState(0)
  const scale = width / placed.width
  const [mode, setMode] = useState<'live' | 'replay'>('live')
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<Speed>(1)
  const [stretch, setStretch] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [flights, setFlights] = useState<Flight[]>([])
  const [pops, setPops] = useState<Pop[]>([])
  const [orbits, setOrbits] = useState<Orbit[]>([])
  const [lines, setLines] = useState<Record<string, number>>(counted.lines)
  const [busy, setBusy] = useState<Record<string, number>>({})
  const [present, setPresent] = useState<{ here: Set<string> | null; left: Set<string> }>({ here: null, left: new Set(team.bots.filter((b) => b.gone).map((b) => b.id)) })
  const [still, setStill] = useState(false)
  const plan = useMemo(() => planReplay(team), [team])
  const moving = useMemo(() => pool(team), [team])
  const main = mainOf(team)?.id
  const hops = useRef(new Map<string, Animated.Value>()).current
  const hopOf = (id: string) => hops.get(id) ?? (hops.set(id, new Animated.Value(0)), hops.get(id)!)
  // `gen` counts the times the picture was set afresh: a flight from before one is let go of, and arrives nowhere.
  const state = useRef({ mode, playing, speed, at: 0, next: 1, cursor: 0, inAir: 0, gen: 0 })
  const inFlight = useRef(new Set<Animated.Value>()).current
  state.current.mode = mode
  state.current.playing = playing
  state.current.speed = speed

  // Moving pictures are left out when the phone is asked for less motion, and while the app is away.
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setStill)
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill)
    return () => motion.remove()
  }, [])

  const countsOf = (s: Tally) => Object.fromEntries([...Object.keys(placed.spots)].map((id) => [id, busyness(s, id)]))
  /** Lines, counts and who is there, as at `at` of the replay, or as the whole stretch has them. */
  const settle = (at: number | null) => {
    state.current.gen++
    for (const progress of inFlight) progress.stopAnimation()
    inFlight.clear()
    state.current.inAir = 0
    // Where the replay goes on from, in what is to be played now (it is worked out again when new things arrive).
    state.current.cursor = at === null ? plan.moments.length : plan.moments.findIndex((m) => m.play > at)
    if (state.current.cursor < 0) state.current.cursor = plan.moments.length
    setFlights([])
    setPops([])
    setOrbits([])
    const s = at === null ? counted : tally(plan.moments.filter((m): m is (typeof plan.moments)[number] & TeamEvent => m.play <= at && m.kind !== 'joined' && m.kind !== 'left'))
    setLines(s.lines)
    setBusy(countsOf(s))
    setPresent(at === null ? { here: null, left: new Set(team.bots.filter((b) => b.gone).map((b) => b.id)) } : presentAt(plan, at))
  }
  useEffect(() => settle(state.current.mode === 'replay' ? state.current.at : null), [team, counted, placed])

  const arrive = (key: string, to: string, counts: boolean, ends: string[]) => {
    if (counts) {
      setLines((had) => ({ ...had, [key]: (had[key] ?? 0) + 1 }))
      setBusy((had) => ({ ...had, ...Object.fromEntries(ends.map((id) => [id, (had[id] ?? 0) + 1])) }))
    }
    const hop = hopOf(to)
    hop.setValue(0)
    Animated.timing(hop, { toValue: 1, duration: 520, easing: Easing.out(Easing.quad), useNativeDriver: true }).start()
  }
  const fly = (event: TeamEvent, counts: boolean) => {
    const ends = endsOf(event)
    if (!ends) return
    const key = pairOf(...ends)
    const line = placed.lines[key]
    if (!line) return
    const from = placed.spots[ends[0]]
    const to = placed.spots[ends[1]]
    if (state.current.inAir >= 16) return arrive(key, ends[1], counts, ends)
    state.current.inAir++
    const points = Array.from({ length: STEPS + 1 }, (_, i) => along(from, line.c, to, i / STEPS))
    const progress = new Animated.Value(0)
    const id = state.current.next++
    const gen = state.current.gen
    inFlight.add(progress)
    setFlights((had) => [...had, { id, kind: event.kind, xs: points.map((p) => p.x), ys: points.map((p) => p.y), progress }])
    Animated.timing(progress, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start(() => {
      inFlight.delete(progress)
      if (gen !== state.current.gen) return
      state.current.inAir--
      setFlights((had) => had.filter((f) => f.id !== id))
      arrive(key, ends[1], counts, ends)
    })
  }
  const pop = (bot: string, kind: 'clock' | 'call') => {
    const id = state.current.next++
    setPops((had) => (had.some((p) => p.bot === bot && p.kind === kind) ? had : [...had, { id, bot, kind }]))
    setTimeout(() => setPops((had) => had.filter((p) => p.id !== id)), 1800)
  }
  const happen = (event: TeamEvent | (typeof plan.moments)[number], counts: boolean) => {
    if (event.kind === 'joined') return setPresent((had) => ({ ...had, here: new Set([...(had.here ?? []), event.bot]) }))
    if (event.kind === 'left') return setPresent((had) => ({ ...had, left: new Set([...had.left, event.bot]) }))
    if (event.kind === 'run') return pop(event.bot, 'clock')
    if (event.kind === 'helper') {
      const id = state.current.next++
      setOrbits((had) => {
        const n = had.filter((o) => o.bot === event.bot).length
        return n >= 2 ? had : [...had, { id, bot: event.bot, n }]
      })
      setTimeout(() => setOrbits((had) => had.filter((o) => o.id !== id)), 2600)
      return
    }
    if (event.kind === 'call') {
      pop(event.bot, 'call')
      pop(YOU, 'call')
      if (counts) arrive(pairOf(YOU, event.bot), event.bot, true, [YOU, event.bot])
      return
    }
    fly(event as TeamEvent, counts)
  }
  const happenRef = useRef(happen)
  happenRef.current = happen

  // Whatever really happened since the last look moves now, while the page is live.
  useEffect(() => {
    if (state.current.mode === 'live' && !still) for (const event of fresh.slice(-8)) happenRef.current(event, false)
  }, [fresh])

  useEffect(() => {
    let last = Date.now()
    let due = 0
    let shown = -1
    let away = AppState.currentState !== 'active'
    const watching = AppState.addEventListener('change', (now) => (away = now !== 'active'))
    const timer = setInterval(() => {
      const now = Date.now()
      const dt = Math.min(200, now - last)
      last = now
      const s = state.current
      if (away) return
      if (s.mode === 'replay' && s.playing) {
        s.at = Math.min(plan.length, s.at + dt * s.speed)
        while (s.cursor < plan.moments.length && plan.moments[s.cursor].play <= s.at) happenRef.current(plan.moments[s.cursor++], true)
        const at = Math.min(plan.stretches.length - 1, Math.floor(s.at / plan.each))
        if (at !== shown) setStretch((shown = at))
        if (s.at >= plan.length) {
          s.playing = false
          setTimeout(() => {
            setPlaying(false)
            setMode('live')
            settle(null)
          }, 900)
        }
      } else if (s.mode === 'live' && !still && moving.length) {
        due += (dt / 1000) * PACE * s.speed
        while (due >= 1) {
          due -= 1
          happenRef.current(moving[Math.floor(Math.random() * moving.length)], false)
        }
      }
    }, 50)
    return () => {
      clearInterval(timer)
      watching.remove()
    }
  }, [plan, moving, still])

  const seek = (at: number) => {
    state.current.at = at
    setStretch(Math.min(plan.stretches.length - 1, Math.floor(at / plan.each)))
    settle(at)
  }
  const startReplay = () => {
    setMode('replay')
    setPlaying(true)
    seek(0)
  }
  const backToLive = () => {
    setMode('live')
    setPlaying(false)
    settle(null)
  }

  const strip = useMemo(() => {
    const counts = plan.stretches.map(() => 0)
    for (const m of plan.moments) if (endsOf(m as TeamEvent)) counts[Math.min(counts.length - 1, Math.floor(m.play / plan.each))]++
    const top = Math.max(1, ...counts)
    return counts.map((n) => n / top)
  }, [plan])
  const ids = [...(main ? [main] : []), YOU, ...placed.order]
  const label = mode === 'live' ? (range === 1 ? t('Last 24 hours') : t('Last {count} days', { count: range })) : plan.stretches[stretch]?.label ?? ''
  const gone = new Set(team.bots.filter((b) => b.gone).map((b) => b.id))
  const lineColour = (key: string, lit: boolean) => (onLine(key).includes(YOU) ? `${OWNER[appearance]}${lit ? 'cc' : '4d'}` : appearance === 'dark' ? `rgba(255,255,255,${lit ? 0.5 : 0.17})` : `rgba(0,0,0,${lit ? 0.45 : 0.14})`)
  const paths = useMemo(
    () => Object.entries(placed.lines).map(([key, line]) => {
      const p = placed.spots[line.a]
      const q = placed.spots[line.b]
      const path = Skia.PathBuilder.Make().moveTo(p.x * scale, p.y * scale).quadTo(line.c.x * scale, line.c.y * scale, q.x * scale, q.y * scale).build()
      return { key, path, dead: gone.has(line.a) || gone.has(line.b) }
    }),
    [placed, scale],
  )

  return (
    <Section bare>
      <View style={[styles.card, { backgroundColor: theme.groupCard }]}>
        <View style={styles.top}>
          <Text style={[styles.when, { color: theme.text }]}>{label}</Text>
          <View style={[styles.badge, { backgroundColor: mode === 'live' ? theme.okTint : theme.bubble }]}>
            {mode === 'live' && <View style={[styles.liveDot, { backgroundColor: theme.ok }]} />}
            <Text style={[styles.badgeText, { color: mode === 'live' ? theme.okText : theme.muted }]}>{mode === 'live' ? t('Live') : t('Replay')}</Text>
          </View>
          <View style={{ flex: 1 }} />
          {canShareTeam && <Pressable accessibilityRole="button" accessibilityLabel={t('Share')} onPress={() => askToShare({ team, counted, facts })} style={[styles.share, { backgroundColor: theme.primary }]}>
            <Glyph name="share" size={15} color={theme.onPrimary} />
            <Text style={[styles.shareText, { color: theme.onPrimary }]}>{t('Share')}</Text>
          </Pressable>}
        </View>
        <View
          style={[styles.stage, { aspectRatio: placed.width / placed.height, backgroundColor: theme.group }]}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        >
          {width > 0 && (
            <>
              <View
                style={StyleSheet.absoluteFill}
                accessible
                accessibilityRole="image"
                accessibilityLabel={t('{bots, plural, one {You and # bot.} other {You and # bots.}} You wrote {mine, plural, one {# message} other {# messages}}; your bots wrote each other {messages, plural, one {# message} other {# messages}}.', { bots: team.bots.filter((b) => !b.gone).length, mine: counted.totals.mine, messages: counted.totals.messages })}
              />
              <Canvas style={StyleSheet.absoluteFill}>
                {paths.map(({ key, path, dead }) => {
                  const n = lines[key] ?? 0
                  if (!n) return null
                  const lit = !!picked && onLine(key).includes(picked)
                  return (
                    <Path key={key} path={path} style="stroke" strokeCap="round" strokeWidth={Math.max(1, thickness(n, onLine(key).includes(YOU)) * Math.max(scale, 0.6))} color={lineColour(key, lit)} opacity={picked && !lit ? 0.3 : 1}>
                      {dead && <DashPathEffect intervals={[2, 7]} />}
                    </Path>
                  )
                })}
              </Canvas>
              {/* What moves along the lines goes under the bots, out of one and into the other. */}
              {flights.map((f) => {
                const range_ = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS)
                return (
                  <Animated.View
                    key={f.id}
                    pointerEvents="none"
                    style={[
                      styles.flight,
                      {
                        transform: [
                          { translateX: f.progress.interpolate({ inputRange: range_, outputRange: f.xs.map((x) => x * scale - 9) }) },
                          { translateY: f.progress.interpolate({ inputRange: range_, outputRange: f.ys.map((y) => y * scale - 6) }) },
                          { rotate: f.progress.interpolate({ inputRange: [0, 0.25, 0.75, 1], outputRange: ['-8deg', '8deg', '-8deg', '0deg'] }) },
                          { scale: f.progress.interpolate({ inputRange: [0, 0.15, 0.85, 1], outputRange: [0.5, 1, 1, 0.4] }) },
                        ],
                      },
                    ]}
                  >
                    {f.kind === 'question' ? (
                      <View style={[styles.question, { backgroundColor: ASK[appearance] }]}><Text style={styles.questionText}>?</Text></View>
                    ) : (
                      <EnvelopeShape owner={f.kind === 'mine'} />
                    )}
                  </Animated.View>
                )
              })}
              {ids.map((id) => {
                const spot = placed.spots[id]
                const bot = team.bots.find((b) => b.id === id)
                if (!spot) return null
                const size = spot.size * scale
                const height = id === YOU ? size : (size * VIEWS.full.height) / VIEWS.full.width
                const away = id !== YOU && id !== main && present.here !== null && !present.here.has(id)
                const left = present.left.has(id)
                const hop = hopOf(id)
                // Wider than the bot, so its name fits under it.
                const box = Math.max(size, 124)
                return (
                  <Pressable
                    key={id}
                    accessibilityRole="button"
                    accessibilityLabel={id === YOU ? t('You') : bot?.name}
                    onPress={() => setPicked(picked === id ? null : id)}
                    style={[styles.bot, { left: spot.x * scale - box / 2, top: spot.y * scale - height * (id === YOU ? 0.5 : 0.56), width: box, opacity: away ? 0 : left ? 0.38 : 1 }]}
                  >
                    <Animated.View style={{ transform: [{ translateY: hop.interpolate({ inputRange: [0, 0.35, 0.7, 1], outputRange: [0, -size * 0.09, 0, 0] }) }] }}>
                      {id === YOU ? <You size={size} /> : bot && <Mascot look={bot.look} emoji={bot.emoji} size={size} live />}
                    </Animated.View>
                    <View style={[styles.plate, { backgroundColor: theme.raised, borderColor: theme.border }]}>
                      <Text style={[styles.plateText, { color: theme.text }]} numberOfLines={1}>{id === YOU ? t('You') : bot?.name}</Text>
                      {!!busy[id] && <Text style={[styles.plateCount, { color: theme.faint }]}>{busy[id]}</Text>}
                    </View>
                    {pops.filter((p) => p.bot === id).map((p) => <PopUp key={p.id} kind={p.kind} />)}
                    {orbits.filter((o) => o.bot === id).map((o) => bot && <Circling key={o.id} bot={bot} size={size} centre={box / 2} n={o.n} />)}
                  </Pressable>
                )
              })}
            </>
          )}
        </View>
        {picked && <Picked id={picked} team={team} counted={counted} close={() => setPicked(null)} />}
        <View style={[styles.foot, { borderTopColor: theme.border }]}>
          {mode === 'live' ? (
            <Pressable accessibilityRole="button" onPress={startReplay} disabled={!plan.moments.length} style={[styles.replay, { borderColor: theme.border }]}>
              <Glyph name="play" size={13} color={theme.text} filled />
              <Text style={[styles.replayText, { color: theme.text }]}>{t('Replay')}</Text>
            </Pressable>
          ) : (
            <>
              <Pressable accessibilityRole="button" accessibilityLabel={playing ? t('Pause') : t('Play')} onPress={() => setPlaying(!playing)} style={[styles.play, { backgroundColor: theme.primary }]}>
                <Glyph name={playing ? 'pause' : 'play'} size={14} color={theme.onPrimary} filled={!playing} />
              </Pressable>
              <View style={styles.strip} accessibilityLabel={t('When')}>
                {strip.map((h, i) => (
                  <Pressable key={i} style={styles.barBox} onPress={() => seek(i * plan.each)} accessibilityLabel={plan.stretches[i].label}>
                    <View style={[styles.bar, { height: `${8 + h * 92}%`, backgroundColor: i <= stretch ? theme.text : theme.faint, opacity: i <= stretch ? 0.75 : 0.35 }]} />
                  </Pressable>
                ))}
              </View>
              <Pressable accessibilityRole="button" onPress={backToLive}><Text style={[styles.back, { color: theme.fresh }]}>{t('Back to live')}</Text></Pressable>
            </>
          )}
        </View>
        <View style={styles.speed}>
          <Segments label={t('Speed')} value={String(speed)} options={SPEEDS.map((s) => [String(s), `${s}×`] as const)} onChange={(s) => setSpeed(Number(s) as Speed)} />
        </View>
      </View>
    </Section>
  )
}

function EnvelopeShape({ owner }: { owner: boolean }) {
  const ink = owner ? '#1d4ed8' : '#2b2b33'
  return (
    <View style={[styles.envelope, { backgroundColor: owner ? '#dbe7ff' : '#fffaf1', borderColor: ink }]}>
      <View style={[styles.flap, { backgroundColor: ink, left: 1, transform: [{ rotate: '32deg' }] }]} />
      <View style={[styles.flap, { backgroundColor: ink, right: 1, transform: [{ rotate: '-32deg' }] }]} />
    </View>
  )
}

/** A clock for an automation that ran, or a handset for a call, rising over the bot and fading. */
function PopUp({ kind }: { kind: 'clock' | 'call' }) {
  const theme = useTheme()
  const rise = useRef(new Animated.Value(0)).current
  useEffect(() => {
    Animated.timing(rise, { toValue: 1, duration: 1700, easing: Easing.out(Easing.quad), useNativeDriver: true }).start()
  }, [])
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.pop,
        { backgroundColor: kind === 'call' ? theme.ok : theme.run },
        { opacity: rise.interpolate({ inputRange: [0, 0.15, 0.75, 1], outputRange: [0, 1, 1, 0] }), transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [6, -22] }) }, { scale: rise.interpolate({ inputRange: [0, 0.18, 0.3, 1], outputRange: [0.3, 1.1, 1, 0.9] }) }] },
      ]}
    >
      <Glyph name={kind === 'call' ? 'handset' : 'clock'} size={12} color="#ffffff" weight={2.4} />
    </Animated.View>
  )
}

/** A subagent: a small copy of the bot going round it for a while. */
function Circling({ bot, size, centre, n }: { bot: Team['bots'][number]; size: number; centre: number; n: number }) {
  const turn = useRef(new Animated.Value(0)).current
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(turn, { toValue: 1, duration: 2400 + n * 500, easing: Easing.linear, useNativeDriver: true }))
    loop.start()
    return () => loop.stop()
  }, [])
  const mini = Math.max(14, size * 0.3)
  const r = size * 0.6 + n * 6
  return (
    <Animated.View pointerEvents="none" style={[styles.orbit, { left: centre, top: size * 0.55, transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: [`${n * 120}deg`, `${n * 120 + 360}deg`] }) }] }]}>
      <View style={{ position: 'absolute', left: r - mini / 2, top: -mini / 2 }}>
        <BotHead bot={bot} size={mini} sign={false} />
      </View>
    </Animated.View>
  )
}

/** What the bot (or the owner) tapped did, under the picture. */
function Picked({ id, team, counted, close }: { id: string; team: Team; counted: Tally; close: () => void }) {
  const theme = useTheme()
  const name = (of: string) => (of === YOU ? t('You') : team.bots.find((b) => b.id === of)?.name ?? of)
  const rows: [string, number | undefined][] =
    id === YOU
      ? [[t('Messages to your bots'), counted.totals.mine], [t('Calls'), counted.totals.calls], [t('Questions your bots asked you'), counted.totals.questions]]
      : [
          [t('Messages from you'), counted.mine[id]],
          [t('Calls with you'), counted.calls[id]],
          [t('Questions for you'), counted.questions[id]],
          [t('Messages to other bots'), counted.sent[id]],
          [t('Messages from other bots'), counted.got[id]],
          [t('Automation runs'), counted.runs[id]],
          [t('Subagents sent out'), counted.helpers[id]],
        ]
  const partner = id === YOU ? most(counted.mine) : most(Object.fromEntries(Object.entries(counted.lines).filter(([key]) => onLine(key).includes(id) && !onLine(key).includes(YOU))))
  const powers = team.powers.filter((p) => p.bot === id).slice(0, 3)
  const bot = team.bots.find((b) => b.id === id)
  return (
    <Pressable onPress={close} accessibilityRole="button" accessibilityHint={t('Close')} style={[styles.picked, { borderTopColor: theme.border }]}>
      <Text style={[styles.pickedName, { color: theme.text }]}>{name(id)}{bot?.gone ? ` · ${t('Deleted')}` : ''}</Text>
      {rows.filter(([, n]) => n).map(([label, n]) => (
        <View key={label} style={styles.pickedRow}>
          <Text style={[styles.tileDetail, { color: theme.muted }]}>{label}</Text>
          <Text style={[styles.tileDetail, { color: theme.text, fontWeight: '600' }]}>{n}</Text>
        </View>
      ))}
      {partner && <Text style={[styles.tileDetail, { color: theme.muted }]}>{id === YOU ? t('You write most to {bot}', { bot: name(partner[0]) }) : t('Works most with {bot}', { bot: name(onLine(partner[0]).find((x) => x !== id)!) })}</Text>}
      {powers.length > 0 && <Text style={[styles.tileDetail, { color: theme.muted }]}>{t('Uses most: {list}', { list: powers.map((p) => `${powerName(p)} ${p.uses}`).join(' · ') })}</Text>}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexBasis: '47%', flexGrow: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, gap: 2 },
  wide: { flexBasis: '100%' },
  tileLabel: { fontSize: 12.5 },
  tileValue: { fontSize: 24, fontWeight: '700', letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  tileDetail: { fontSize: 12.5, lineHeight: 17 },
  split: { flexDirection: 'row', gap: 2, height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 6 },
  splitKey: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, marginTop: 4 },
  card: { borderRadius: 16, overflow: 'hidden' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
  when: { fontSize: 15, fontWeight: '700' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 22, paddingHorizontal: 8, borderRadius: 11 },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  badgeText: { fontSize: 11.5, fontWeight: '600' },
  share: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 30, paddingHorizontal: 11, borderRadius: 15 },
  shareText: { fontSize: 13, fontWeight: '600' },
  stage: { width: '100%', overflow: 'hidden' },
  bot: { position: 'absolute', alignItems: 'center' },
  plate: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1, maxWidth: 124, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 9, borderWidth: StyleSheet.hairlineWidth },
  plateText: { fontSize: 10.5, fontWeight: '600', flexShrink: 1 },
  plateCount: { fontSize: 10, fontVariant: ['tabular-nums'] },
  you: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#c7d9fb', borderColor: '#ffffff' },
  flight: { position: 'absolute', left: 0, top: 0 },
  envelope: { width: 18, height: 12, borderRadius: 2, borderWidth: 1.2, overflow: 'hidden' },
  flap: { position: 'absolute', top: 2.5, width: 9, height: 1.2 },
  question: { width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1.2, borderColor: '#ffffff' },
  questionText: { color: '#ffffff', fontSize: 11, fontWeight: '800' },
  pop: { position: 'absolute', top: '4%', alignSelf: 'center', width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  orbit: { position: 'absolute', width: 0, height: 0 },
  picked: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, paddingVertical: 10, gap: 3 },
  pickedName: { fontSize: 15, fontWeight: '700', marginBottom: 2 },
  pickedRow: { flexDirection: 'row', justifyContent: 'space-between' },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  replay: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
  replayText: { fontSize: 14, fontWeight: '600' },
  play: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  strip: { flex: 1, height: 28, flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  barBox: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { borderRadius: 2 },
  back: { fontSize: 13.5, fontWeight: '600' },
  speed: { padding: 14, paddingTop: 10 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
  faces: { flexDirection: 'row' },
  factLabel: { fontSize: 11, fontWeight: '600', letterSpacing: 0.5 },
  factTitle: { fontSize: 15.5, fontWeight: '600' },
})
