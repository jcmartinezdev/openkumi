// Stats › Team View: you and your bots, and how you work together. The main assistant stands in
// the middle with you under it and the other bots around you; a line joins any two who wrote to
// each other, thicker the more they did. What is fetched, placed and counted is shared with the
// phone (@openkumi/client/team); this file draws it and keeps it moving.
//
// Live, things move along the lines about as often as each pair really writes (drawn at random from
// what happened), and whatever really happens while the page is open moves as it happens. "Replay"
// tells the stretch of time from its start: bots join, lines grow, a deleted bot greys out. Nothing
// anyone wrote is shown, only who, when and how much.
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import type { Team, TeamEvent } from '@openkumi/shared'
import { mascotSvg } from '@openkumi/client/mascot'
import {
  type Fact, type Layout, type Speed, type Tally, PACE, SPEEDS, STAGE, YOU,
  along, busyness, endsOf, onLine, facts as factsOf, layout as placeAll, mainOf, most, pairOf, pool, powerName, presentAt, replay as planReplay, tally, thickness, useTeam,
} from '@openkumi/client/team'
import { type Range, colorOf, groupBy, providerName, tokens, useUsage } from '@openkumi/client/usage'
import { t } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { Mascot } from './Mascot'
import { appearance, usePrefs } from './prefs'
import { Page } from './settingsUi'
import { statsAddress, useStore } from './store'
import { TeamPicture } from './TeamPicture'

export function TeamView({ range, head }: { range: Range; head: (extra: ReactNode) => ReactNode }) {
  const { team, error, fresh } = useTeam(range)
  const { usage } = useUsage(range, false)
  const [sharing, setSharing] = useState(false)
  const counted = useMemo(() => (team ? tally(team.events) : null), [team])
  // The ring keeps its order while the same bots are on it.
  const order = useRef<string[] | undefined>(undefined)
  const placed = useMemo(() => {
    if (!team || !counted) return null
    const done = placeAll(team, counted, order.current)
    order.current = done.order
    return done
  }, [team, counted])
  const facts = useMemo(() => (team && counted ? factsOf(team, counted) : []), [team, counted])

  return (
    <div className="parts">
      {head(null)}
      <div className="automations-body">
        <Page wide>
          {error && <div className="notice error" role="alert">{error}</div>}
          {!team || !counted || !placed ? (
            !error && <p className="set-intro">{t('Adding it up…')}</p>
          ) : (
            <div className="team">
              <p className="set-intro">{t('You and your bots, working together. A line joins two of you who wrote to each other, and grows thicker the more you do. Only who, when and how much is shown here, never what anyone wrote.')}</p>
              <Tiles team={team} counted={counted} usage={usage} />
              <Stage team={team} counted={counted} placed={placed} fresh={fresh} range={range} share={() => setSharing(true)} />
              {facts.length > 0 && (
                <section className="set-section">
                  <div className="set-section-head"><h2>{t('Fun facts')}</h2></div>
                  <div className="team-facts">{facts.map((fact) => <FactCard key={fact.key} fact={fact} team={team} />)}</div>
                </section>
              )}
            </div>
          )}
        </Page>
      </div>
      {sharing && team && counted && placed && <TeamPicture team={team} counted={counted} placed={placed} facts={facts} close={() => setSharing(false)} />}
    </div>
  )
}

// ---- the numbers at the top

function Tiles({ team, counted, usage }: { team: Team; counted: Tally; usage: ReturnType<typeof useUsage>['usage'] }) {
  usePrefs()
  const providers = useStore((s) => s.providers)
  const name = (id: string) => team.bots.find((bot) => bot.id === id)?.name ?? id
  const { totals } = counted
  const run = most(counted.byAutomation)
  const helper = most(counted.helpers)
  const between = Object.keys(counted.lines).filter((key) => !onLine(key).includes(YOU)).length
  const byProvider = usage ? groupBy(usage.rows, (row) => row.provider) : []
  const all = byProvider.reduce((sum, group) => sum + group.tokens, 0)
  return (
    <div className="team-tiles">
      <Tile label={t('Messages from you')} value={String(totals.mine)} detail={totals.mine ? t('to {bots, plural, one {# bot} other {# bots}} · {calls, plural, one {# call} other {# calls}}', { bots: Object.keys(counted.mine).length, calls: totals.calls }) : t('none in this time')} />
      <Tile label={t('Messages between bots')} value={String(totals.messages)} detail={totals.messages ? t('{count, plural, one {between # pair of bots} other {between # pairs of bots}}', { count: between }) : t('none in this time')} />
      <Tile label={t('Automation runs')} value={String(totals.runs)} detail={run ? t('most often: {title}', { title: run[0].split('\n')[1] }) : t('none in this time')} />
      <Tile label={t('Subagents sent out')} value={String(totals.helpers)} detail={helper ? t('most by {bot}', { bot: name(helper[0]) }) : t('none in this time')} />
      <div className="usage-tile team-models">
        <span className="usage-tile-label">{t('Models used')}</span>
        <span className="usage-tile-value">{usage ? t('{count} tokens', { count: tokens(all) }) : '–'}</span>
        {usage && !all && <span className="usage-tile-detail">{t('none in this time')}</span>}
        {all > 0 && (
          <>
            <span className="team-split" aria-hidden>{byProvider.map((group) => <span key={group.key} style={{ flexGrow: group.tokens, background: colorOf(group.key, appearance()) }} />)}</span>
            <span className="team-split-key">
              {byProvider.map((group) => <span key={group.key}><i style={{ background: colorOf(group.key, appearance()) }} />{providerName(group.key, providers)} {group.tokens / all < 0.01 ? '<1' : Math.round((group.tokens / all) * 100)}%</span>)}
            </span>
          </>
        )}
        <a className="team-more" href={statsAddress('usage')}>{t('Usage')} ›</a>
      </div>
    </div>
  )
}

function Tile({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="usage-tile">
      <span className="usage-tile-label">{label}</span>
      <span className="usage-tile-value">{value}</span>
      <span className="usage-tile-detail">{detail}</span>
    </div>
  )
}

// ---- who is who, drawn

/** A face for a bot, or for you. */
export function Face({ id, team }: { id: string; team: Team }) {
  if (id === YOU) return <span className="team-face team-you-face" aria-hidden><Icon name="person" size={16} /></span>
  const bot = team.bots.find((b) => b.id === id)
  return <span className="team-face" aria-hidden>{bot && <Mascot look={bot.look} emoji={bot.emoji} crop="head" />}</span>
}

function FactCard({ fact, team }: { fact: Fact; team: Team }) {
  return (
    <div className="team-fact">
      <span className="team-fact-faces">{fact.faces.map((id) => <Face key={id} id={id} team={team} />)}</span>
      <div>
        <div className="team-fact-label">{fact.label}</div>
        <div className="team-fact-title">{fact.title}</div>
        <div className="team-fact-detail">{fact.detail}</div>
      </div>
    </div>
  )
}

// ---- the picture, and what moves on it

const CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg>'
const PHONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.6 3.5h3l1.5 4-2 1.5a11 11 0 0 0 5.9 5.9l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z"/></svg>'
/** An envelope: the owner's in blue, the bots' on the paper of their signs. */
const envelope = (owner: boolean) =>
  `<g class="team-envelope"><rect x="-12" y="-8" width="24" height="16" rx="2.6" fill="${owner ? '#dbe7ff' : '#fffaf1'}" stroke="${owner ? '#1d4ed8' : '#2b2b33'}" stroke-width="1.5"/><path d="M-10.5 -6.2 L0 1.8 L10.5 -6.2" fill="none" stroke="${owner ? '#1d4ed8' : '#2b2b33'}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></g>`
const QUESTION = '<g class="team-envelope"><circle r="10" class="team-question" stroke="#fff" stroke-width="1.5"/><text y="1" text-anchor="middle" dominant-baseline="central" font-size="13" font-weight="800" fill="#fff">?</text></g>'
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

type Mode = 'live' | 'replay'
type Pointed = { kind: 'bot'; id: string; x: number; y: number } | { kind: 'line'; key: string; x: number; y: number } | null

function Stage({ team, counted, placed, fresh, range, share }: { team: Team; counted: Tally; placed: Layout & { order: string[] }; fresh: TeamEvent[]; range: Range; share: () => void }) {
  const [mode, setMode] = useState<Mode>('live')
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<Speed>(1)
  const [stretch, setStretch] = useState(0)
  const [pointed, setPointed] = useState<Pointed>(null)
  const plan = useMemo(() => planReplay(team), [team])
  const moving = useMemo(() => pool(team), [team])
  const main = mainOf(team)?.id
  const box = useRef<HTMLDivElement>(null)
  const flights = useRef<SVGGElement>(null)
  const scrub = useRef<HTMLInputElement>(null)
  // What the loop below reads; the buttons write it.
  const live = useRef({ mode, playing, speed, at: 0, seekTo: -1 })
  live.current.mode = mode
  live.current.playing = playing
  live.current.speed = speed
  const engine = useRef<{ happen: (event: TeamEvent, counts: boolean) => void } | null>(null)

  useEffect(() => {
    const stage = box.current
    const group = flights.current
    if (!stage || !group) return
    const bots = new Map<string, HTMLElement>()
    for (const el of stage.querySelectorAll<HTMLElement>('.team-bot')) bots.set(el.dataset.bot!, el)
    const lines = new Map<string, SVGPathElement>()
    for (const el of stage.querySelectorAll<SVGPathElement>('.team-line')) lines.set(el.dataset.pair!, el)
    const along_ = new Map<string, number>()
    const busy = new Map<string, number>()
    const timers = new Set<ReturnType<typeof setTimeout>>()
    const later = (ms: number, fn: () => void) => {
      const timer = setTimeout(() => (timers.delete(timer), fn()), ms)
      timers.add(timer)
    }
    const owned = (id: string) => id === YOU || id === main

    const paintLine = (key: string) => {
      const el = lines.get(key)
      if (!el) return
      const n = along_.get(key) ?? 0
      el.classList.toggle('hidden', !n)
      el.style.strokeWidth = String(thickness(n, onLine(key).includes(YOU)))
    }
    const paintCount = (id: string) => {
      const small = bots.get(id)?.querySelector('.team-plate small')
      if (small) small.textContent = busy.get(id) ? String(busy.get(id)) : ''
    }
    /** Lines, counts and who is there, as at `at` of the replay, or as the whole stretch has them. */
    const settle = (at: number | null) => {
      group.replaceChildren()
      flying.length = 0
      for (const el of stage.querySelectorAll('.team-pop, .team-ring, .team-orbit, .team-sparkle')) el.remove()
      const s = at === null ? counted : tally(plan.moments.filter((m): m is (typeof plan.moments)[number] & TeamEvent => m.play <= at && m.kind !== 'joined' && m.kind !== 'left'))
      along_.clear()
      // A line lit for a message or a call that a new start cut short goes back to how it was.
      for (const el of lines.values()) el.classList.remove('on', 'calling')
      for (const key of lines.keys()) along_.set(key, s.lines[key] ?? 0)
      for (const key of lines.keys()) paintLine(key)
      busy.clear()
      for (const id of bots.keys()) {
        busy.set(id, busyness(s, id))
        paintCount(id)
      }
      const { here, left } = at === null ? { here: new Set(bots.keys()), left: new Set(team.bots.filter((bot) => bot.gone).map((bot) => bot.id)) } : presentAt(plan, at)
      for (const [id, el] of bots) {
        el.classList.toggle('away', id !== YOU && id !== main && !here.has(id))
        el.classList.toggle('left', left.has(id))
      }
    }

    type Flight = { el: SVGGElement; p: { x: number; y: number }; c: { x: number; y: number }; q: { x: number; y: number }; key: string; to: string; counts: boolean; t0: number; wobble: number }
    const flying: Flight[] = []
    const arrive = (key: string, to: string, counts: boolean) => {
      if (counts) {
        along_.set(key, (along_.get(key) ?? 0) + 1)
        paintLine(key)
      }
      const line = lines.get(key)
      line?.classList.add('on')
      later(500, () => line?.classList.remove('on'))
      const bot = bots.get(to)
      if (bot) {
        bot.classList.remove('got')
        void bot.offsetWidth
        bot.classList.add('got')
      }
    }
    const fly = (event: TeamEvent, counts: boolean) => {
      const ends = endsOf(event)!
      const key = pairOf(...ends)
      const line = placed.lines[key]
      if (!line) return
      for (const id of ends) if (counts) (busy.set(id, (busy.get(id) ?? 0) + 1), paintCount(id))
      if (flying.length >= 26) return arrive(key, ends[1], counts)
      const from = placed.spots[ends[0]]
      const to = placed.spots[ends[1]]
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'g')
      el.innerHTML = event.kind === 'question' ? QUESTION : envelope(event.kind === 'mine')
      group.append(el)
      if (!(along_.get(key) ?? 0)) {
        lines.get(key)?.classList.remove('hidden')
        lines.get(key)!.style.strokeWidth = '1.2'
      }
      flying.push({ el, p: from, c: line.c, q: to, key, to: ends[1], counts, t0: performance.now(), wobble: Math.random() * 6 })
    }
    const pop = (id: string, kind: 'clock' | 'call') => {
      const bot = bots.get(id)
      if (!bot || bot.querySelector(`.team-pop.${kind}`)) return
      const el = document.createElement('span')
      el.className = `team-pop ${kind}`
      el.innerHTML = kind === 'call' ? PHONE : CLOCK
      bot.append(el)
      later(1950, () => el.remove())
      if (kind === 'clock') {
        const ring = document.createElement('span')
        ring.className = 'team-ring'
        bot.append(ring)
        later(1350, () => ring.remove())
      }
    }
    const subagent = (id: string) => {
      const bot = bots.get(id)
      const who = team.bots.find((b) => b.id === id)
      if (!bot || !who) return
      const n = bot.querySelectorAll('.team-orbit').length
      if (n >= 3) return
      const width = bot.getBoundingClientRect().width
      const orbit = document.createElement('span')
      orbit.className = 'team-orbit'
      orbit.style.setProperty('--spin', `${2.4 + n * 0.5}s`)
      orbit.style.setProperty('--r', `${(width * 0.6 + n * 9).toFixed(1)}px`)
      orbit.style.setProperty('--size', `${Math.max(14, width * 0.3).toFixed(1)}px`)
      orbit.style.animationDelay = `${-n * 0.7}s`
      orbit.innerHTML = `<span class="team-mini">${mascotSvg(who.look, who.emoji, { crop: 'head', id: `orbit-${id}-${Math.random().toString(36).slice(2, 8)}` })}</span>`
      bot.append(orbit)
      later(2600, () => {
        orbit.classList.add('leaving')
        later(400, () => orbit.remove())
      })
    }
    const join = (id: string) => {
      const bot = bots.get(id)
      if (!bot) return
      bot.classList.remove('away')
      bot.classList.add('born')
      later(950, () => bot.classList.remove('born'))
      for (let i = 0; i < 12; i++) {
        const spark = document.createElement('span')
        spark.className = 'team-sparkle'
        spark.style.setProperty('--a', `${i * 30 + Math.random() * 15}deg`)
        spark.style.setProperty('--d', `${45 + Math.random() * 30}px`)
        bot.append(spark)
        later(1000, () => spark.remove())
      }
    }
    const happen = (event: TeamEvent | (typeof plan.moments)[number], counts: boolean) => {
      if (event.kind === 'joined') return join(event.bot)
      if (event.kind === 'left') return void bots.get(event.bot)?.classList.add('left')
      if (event.kind === 'run') return pop(event.bot, 'clock')
      if (event.kind === 'helper') return subagent(event.bot)
      if (event.kind === 'call') {
        pop(event.bot, 'call')
        pop(YOU, 'call')
        const key = pairOf(YOU, event.bot)
        lines.get(key)?.classList.add('calling')
        later(1800, () => lines.get(key)?.classList.remove('calling'))
        if (counts) {
          along_.set(key, (along_.get(key) ?? 0) + 1)
          paintLine(key)
          for (const id of [YOU, event.bot]) (busy.set(id, (busy.get(id) ?? 0) + 1), paintCount(id))
        }
        return
      }
      // What is left is a message along a line: the owner's, a bot's, or a question for the owner.
      fly(event as TeamEvent, counts)
    }
    engine.current = { happen }

    // Where the loop left off, kept across a new answer from the server.
    let cursor = plan.moments.findIndex((m) => m.play > live.current.at)
    if (cursor < 0) cursor = plan.moments.length
    settle(live.current.mode === 'replay' ? live.current.at : null)
    let shownStretch = -1
    let due = 0
    let last = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const dt = Math.min(100, now - last)
      last = now
      const state = live.current
      if (state.seekTo >= 0) {
        state.at = state.seekTo
        state.seekTo = -1
        cursor = plan.moments.findIndex((m) => m.play > state.at)
        if (cursor < 0) cursor = plan.moments.length
        settle(state.mode === 'replay' ? state.at : null)
      }
      if (state.mode === 'replay' && state.playing) {
        state.at = Math.min(plan.length, state.at + dt * state.speed)
        while (cursor < plan.moments.length && plan.moments[cursor].play <= state.at) happen(plan.moments[cursor++], true)
        if (scrub.current) scrub.current.value = String(Math.round((state.at / plan.length) * 1000))
        const now_ = Math.min(plan.stretches.length - 1, Math.floor(state.at / plan.each))
        if (now_ !== shownStretch) setStretch((shownStretch = now_))
        if (state.at >= plan.length) {
          state.playing = false
          later(900, () => {
            setPlaying(false)
            setMode('live')
            state.seekTo = plan.length
          })
        }
      } else if (state.mode === 'live' && !document.hidden && !reduced() && moving.length) {
        due += (dt / 1000) * PACE * state.speed
        while (due >= 1) {
          due -= 1
          happen(moving[Math.floor(Math.random() * moving.length)], false)
        }
      }
      for (let i = flying.length - 1; i >= 0; i--) {
        const f = flying[i]
        const k = Math.min(1, (now - f.t0) / 1300)
        const ease = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2
        const at = along(f.p, f.c, f.q, ease)
        const grow = k < 0.15 ? 0.5 + (k / 0.15) * 0.5 : k > 0.85 ? 1 - ((k - 0.85) / 0.15) * 0.6 : 1
        f.el.setAttribute('transform', `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)}) rotate(${(Math.sin(k * Math.PI * 2 + f.wobble) * 9).toFixed(1)}) scale(${grow.toFixed(2)})`)
        if (k >= 1) {
          f.el.remove()
          flying.splice(i, 1)
          arrive(f.key, f.to, f.counts)
        }
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      for (const timer of timers) clearTimeout(timer)
      engine.current = null
    }
  }, [team, counted, placed, plan, moving, main])

  // Whatever really happened since the last look moves now, while the page is live. After the
  // engine above: an answer with news also brings a new team, which starts a new engine first.
  useEffect(() => {
    if (live.current.mode !== 'live' || !engine.current || reduced()) return
    for (const event of fresh.slice(-12)) engine.current.happen(event, false)
  }, [fresh])

  const startReplay = () => {
    live.current.seekTo = 0
    live.current.at = 0
    setStretch(0)
    setMode('replay')
    setPlaying(true)
  }
  const backToLive = () => {
    live.current.seekTo = plan.length
    setMode('live')
    setPlaying(false)
  }
  const seek = (value: number) => {
    live.current.seekTo = (value / 1000) * plan.length
    setStretch(Math.min(plan.stretches.length - 1, Math.floor(live.current.seekTo / plan.each)))
  }

  const ids = [...(main ? [main] : []), YOU, ...placed.order]
  const label = mode === 'live' ? (range === 1 ? t('Last 24 hours') : t('Last {count} days', { count: range })) : plan.stretches[stretch]?.label ?? ''
  const strip = useMemo(() => {
    const counts = plan.stretches.map(() => 0)
    for (const m of plan.moments) if (endsOf(m as TeamEvent)) counts[Math.min(counts.length - 1, Math.floor(m.play / plan.each))]++
    const top = Math.max(1, ...counts)
    return counts.map((n) => n / top)
  }, [plan])
  const point = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = box.current!.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const target = e.target as Element
    const bot = target.closest<HTMLElement>('.team-bot')
    const line = target.closest<SVGPathElement>('.team-hit')
    if (bot && !bot.classList.contains('away')) setPointed({ kind: 'bot', id: bot.dataset.bot!, x, y })
    else if (line) setPointed({ kind: 'line', key: line.dataset.pair!, x, y })
    else setPointed(null)
  }
  const focused = pointed?.kind === 'bot' ? pointed.id : null

  return (
    <section className="team-card" aria-label={t('How you and your bots work together')}>
      <div className="team-top">
        <span className="team-when" key={label}>{label}</span>
        <span className={`team-badge ${mode === 'live' ? 'live' : ''}`}>{mode === 'live' ? t('Live') : t('Replay')}</span>
        <span className="grow" />
        <Legend team={team} main={main} />
        <button className="primary small" onClick={share}><Icon name="upload" size={13} /> {t('Share')}</button>
      </div>
      <div
        className={`team-stage ${pointed ? 'focus' : ''}`}
        ref={box}
        onPointerMove={point}
        onPointerLeave={() => setPointed(null)}
        role="img"
        aria-label={t('{bots, plural, one {You and # bot.} other {You and # bots.}} You wrote {mine, plural, one {# message} other {# messages}}; your bots wrote each other {messages, plural, one {# message} other {# messages}}.', { bots: team.bots.filter((b) => !b.gone).length, mine: counted.totals.mine, messages: counted.totals.messages })}
      >
        <svg className="team-lines" viewBox={`0 0 ${STAGE.width} ${STAGE.height}`} aria-hidden>
          {Object.entries(placed.lines).map(([key, line]) => {
            const p = placed.spots[line.a]
            const q = placed.spots[line.b]
            const d = `M${p.x.toFixed(1)} ${p.y.toFixed(1)} Q${line.c.x.toFixed(1)} ${line.c.y.toFixed(1)} ${q.x.toFixed(1)} ${q.y.toFixed(1)}`
            const lit = focused ? onLine(key).includes(focused) : pointed?.kind === 'line' && pointed.key === key
            return (
              <g key={key}>
                <path className={`team-line ${onLine(key).includes(YOU) ? 'mine' : ''} ${[line.a, line.b].some((id) => team.bots.find((b) => b.id === id)?.gone) ? 'dead' : ''} ${lit ? 'lit' : ''}`} data-pair={key} d={d} />
                <path className="team-hit" data-pair={key} d={d} />
              </g>
            )
          })}
          <g ref={flights} />
        </svg>
        {ids.map((id) => {
          const spot = placed.spots[id]
          if (!spot) return null
          const bot = team.bots.find((b) => b.id === id)
          return (
            <div key={id} className={`team-bot ${id === YOU ? 'you' : ''}`} data-bot={id} style={{ left: `${(spot.x / STAGE.width) * 100}%`, top: `${(spot.y / STAGE.height) * 100}%`, width: `${(spot.size / STAGE.width) * 100}%` }}>
              <div className="team-hop">{id === YOU ? <span className="team-me"><Icon name="person" size={22} /></span> : bot && <Mascot look={bot.look} emoji={bot.emoji} live />}</div>
              <div className="team-plate">
                {id === YOU ? t('You') : bot?.name}
                <small />
                {bot?.gone && <span className="team-tag">{t('Deleted')}</span>}
              </div>
            </div>
          )
        })}
        {pointed && <Pointer pointed={pointed} team={team} counted={counted} />}
      </div>
      <div className="team-foot">
        {mode === 'live' ? (
          <div className="team-foot-side">
            <button onClick={startReplay} disabled={!plan.moments.length}><Icon name="play" size={13} /> {t('Replay')}</button>
            <span className="team-caption">{t('What moves is how often each of you writes to the other, not each message one by one.')}</span>
          </div>
        ) : (
          <div className="team-foot-side">
            <button className="icon team-play" aria-label={playing ? t('Pause') : t('Play')} title={playing ? t('Pause') : t('Play')} onClick={() => setPlaying(!playing)}><Icon name={playing ? 'pause' : 'play'} size={15} /></button>
            <div className="team-strip">
              <span className="team-bars" aria-hidden>{strip.map((h, i) => <i key={i} className={i <= stretch ? 'past' : ''} style={{ height: `${8 + h * 92}%` }} />)}</span>
              <input ref={scrub} type="range" min={0} max={1000} defaultValue={0} aria-label={t('When')} onChange={(e) => seek(Number(e.target.value))} />
            </div>
            <button className="link" onClick={backToLive}>{t('Back to live')}</button>
          </div>
        )}
        <div className="segmented" role="group" aria-label={t('Speed')}>
          {SPEEDS.map((s) => <button key={s} className={s === speed ? 'active' : ''} aria-pressed={s === speed} onClick={() => setSpeed(s)}>{s}×</button>)}
        </div>
      </div>
    </section>
  )
}

function Legend({ team, main }: { team: Team; main?: string }) {
  const bot = team.bots.find((b) => b.id === main)
  return (
    <div className="team-legend" aria-hidden>
      <span><svg viewBox="-14 -10 28 20" dangerouslySetInnerHTML={{ __html: envelope(true) }} />{t('From you')}</span>
      <span><svg viewBox="-14 -10 28 20" dangerouslySetInnerHTML={{ __html: envelope(false) }} />{t('Between bots')}</span>
      <span><svg viewBox="-12 -12 24 24" dangerouslySetInnerHTML={{ __html: QUESTION }} />{t('Asks you')}</span>
      <span><span className="team-dot call" dangerouslySetInnerHTML={{ __html: PHONE }} />{t('Call')}</span>
      <span><span className="team-dot clock" dangerouslySetInnerHTML={{ __html: CLOCK }} />{t('Automation')}</span>
      {bot && <span><span className="team-face small"><Mascot look={bot.look} emoji={bot.emoji} crop="head" /></span>{t('Subagent')}</span>}
    </div>
  )
}

/** What there is to know about the bot or the line pointed at. */
function Pointer({ pointed, team, counted }: { pointed: NonNullable<Pointed>; team: Team; counted: Tally }) {
  const ref = useRef<HTMLDivElement>(null)
  const [where, setWhere] = useState({ left: pointed.x, top: pointed.y })
  useEffect(() => {
    const el = ref.current
    const stage = el?.parentElement
    if (!el || !stage) return
    const w = el.offsetWidth
    const h = el.offsetHeight
    setWhere({ left: Math.min(stage.clientWidth - w - 8, Math.max(8, pointed.x - w / 2)), top: pointed.y - h - 14 < 8 ? pointed.y + 18 : pointed.y - h - 14 })
  }, [pointed.x, pointed.y, pointed.kind === 'bot' ? pointed.id : pointed.key])
  const name = (id: string) => (id === YOU ? t('You') : team.bots.find((b) => b.id === id)?.name ?? id)
  const row = (label: string, n: number | undefined) => (n ? <div className="team-tip-row">{label} <b>{n}</b></div> : null)
  let body: ReactNode
  if (pointed.kind === 'line') {
    const [a, b] = onLine(pointed.key)
    body = (
      <>
        <strong>{t('{first} & {second}', { first: name(a), second: name(b) })}</strong>
        {row(t('Messages and calls between them'), counted.lines[pointed.key])}
      </>
    )
  } else if (pointed.id === YOU) {
    const favourite = most(counted.mine)
    body = (
      <>
        <strong>{t('You')}</strong>
        {row(t('Messages to your bots'), counted.totals.mine)}
        {row(t('Calls'), counted.totals.calls)}
        {row(t('Questions your bots asked you'), counted.totals.questions)}
        {favourite && <div className="team-tip-more">{t('You write most to {bot}', { bot: name(favourite[0]) })}</div>}
      </>
    )
  } else {
    const id = pointed.id
    const bot = team.bots.find((b) => b.id === id)
    const partner = most(Object.fromEntries(Object.entries(counted.lines).filter(([key]) => onLine(key).includes(id) && !onLine(key).includes(YOU))))
    const powers = team.powers.filter((p) => p.bot === id).slice(0, 3)
    body = (
      <>
        <strong>{bot?.name}{bot?.gone ? ` · ${t('Deleted')}` : ''}</strong>
        {row(t('Messages from you'), counted.mine[id])}
        {row(t('Calls with you'), counted.calls[id])}
        {row(t('Questions for you'), counted.questions[id])}
        {row(t('Messages to other bots'), counted.sent[id])}
        {row(t('Messages from other bots'), counted.got[id])}
        {row(t('Automation runs'), counted.runs[id])}
        {row(t('Subagents sent out'), counted.helpers[id])}
        {partner && <div className="team-tip-more">{t('Works most with {bot}', { bot: name(onLine(partner[0]).find((x) => x !== id)!) })}</div>}
        {powers.length > 0 && <div className="team-tip-more">{t('Uses most: {list}', { list: powers.map((p) => `${powerName(p)} ${p.uses}`).join(' · ') })}</div>}
      </>
    )
  }
  return <div className="team-tip" ref={ref} style={where}>{body}</div>
}

