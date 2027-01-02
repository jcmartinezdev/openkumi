// The first screen, while the app has no environment at all: a few bots say hello, and under them
// are the ways to start, running them on this computer or pairing with another one that runs them.
// Running them here asks one more thing first: whether OpenKumi opens when someone logs in to this
// computer (LoginItem.tsx). Where a setting names OpenKumi Connect there is a third way: signing in
// (Connect.tsx). The iPhone has the same welcome (apps/mobile/app/welcome.tsx); keep the
// two alike, though only a computer can run the bots, and so only it asks that.
import { type CSSProperties, type ComponentProps, type RefObject, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Look } from '@openkumi/shared'
import { BETA_NOTE, ISSUES_URL } from '@openkumi/shared/beta'
import { BODY_COLORS, describeLook, surprise } from '@openkumi/client/mascot'
import { richText, t } from '@openkumi/client/i18n'
import { note, screen } from '@openkumi/client/telemetry'
import { typedName } from '@openkumi/shared/people'
import { SignInRow, WaitingPlaces, useCanSignIn, useSignIn } from './Connect'
import { desktop, reason, useDesktop } from './desktop'
import { Icon } from './Icon'
import { Mascot } from './Mascot'
import { LoginChoices } from './LoginItem'
import { usePrefs } from './prefs'
import { AddEnvironment } from './Settings'
import { Row, Section } from './settingsUi'

interface Dress {
  look: Look
  emoji: string
}

/** Who says hello: OpenKumi's own bear in front, waving, between two of the crew on the website. */
const CREW: Dress[] = [
  { look: { creature: 'cat', color: 'periwinkle', hat: 'grad', extra: 'glasses', clothes: 'navy' }, emoji: '🔬' },
  { look: { creature: 'bear', color: 'sky', hat: 'headphones', extra: 'none', clothes: 'orange' }, emoji: '👋' },
  { look: { creature: 'blob', color: 'tangerine', hat: 'chef', extra: 'bowtie', clothes: 'red' }, emoji: '🍳' },
]

/** The ways to start. More can go here. */
const STARTS: { key: 'local' | 'pair' | 'sign-in'; icon: ComponentProps<typeof Icon>['name']; title: string; detail: string }[] = [
  { key: 'local', icon: 'cpu', title: t('Run them on this computer'), detail: t('OpenKumi starts here, and your bots, their memory and their browsers stay on this computer.') },
  { key: 'pair', icon: 'monitor', title: t('Connect to another computer'), detail: t('Your bots run on it. Pair with the code it shows in its settings.') },
  // Only where a setting names OpenKumi Connect.
  { key: 'sign-in', icon: 'login', title: t('Sign in'), detail: t('If you have an OpenKumi Connect account, or were invited. Your bots on another computer appear by themselves.') },
]

/** Bits of sparkle around the crew, placed as fractions of the space it stands in. */
const SPARKLES: { x: number; y: number; size: number; color: string; star?: boolean }[] = [
  { x: 0.08, y: 0.2, size: 16, color: BODY_COLORS.lemon.hex, star: true },
  { x: 0.9, y: 0.12, size: 9, color: BODY_COLORS.berry.hex },
  { x: 0.86, y: 0.5, size: 18, color: BODY_COLORS.sky.hex, star: true },
  { x: 0.16, y: 0.62, size: 8, color: BODY_COLORS.mint.hex },
  { x: 0.52, y: 0.02, size: 10, color: BODY_COLORS.grape.hex, star: true },
  { x: 0.03, y: 0.44, size: 7, color: BODY_COLORS.coral.hex },
  { x: 0.96, y: 0.74, size: 7, color: BODY_COLORS.lime.hex },
]

const STAR = 'm12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.2-4.1 5.8-.8z'

const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const watchMotion = (changed: () => void) => (reduced.addEventListener('change', changed), () => reduced.removeEventListener('change', changed))
/**
 * Whether the bots keep still, and only change clothes: when the computer is set to reduce motion
 * (`system`), or Mascots move is off in Settings › Appearance.
 */
function useStill() {
  const system = useSyncExternalStore(watchMotion, () => reduced.matches)
  const off = !usePrefs().motion
  return { still: system || off, system }
}

/** Off the ground fast, slowing towards the top. */
const rise = (t: number) => 1 - (1 - t) * (1 - t)
/** Back to the ground, bouncing as it lands (React Native's Easing.bounce, which the iPhone uses). */
function bounce(t: number) {
  if (t < 1 / 2.75) return 7.5625 * t * t
  if (t < 2 / 2.75) return 7.5625 * (t -= 1.5 / 2.75) * t + 0.75
  if (t < 2.5 / 2.75) return 7.5625 * (t -= 2.25 / 2.75) * t + 0.9375
  return 7.5625 * (t -= 2.625 / 2.75) * t + 0.984375
}

/**
 * A hop under way: when it began, the height it began at and goes up to (1 is a whole jump), and
 * how long up and down take.
 */
interface Hop {
  at: number
  from: number
  peak: number
  up: number
  down: number
}

/** Where bounce() first reaches the ground. */
const CONTACT = 1 / 2.75
const over = (hop: Hop, now: number) => now >= hop.at + hop.up + hop.down
function heightOf(hop: Hop, now: number) {
  const t = now - hop.at
  if (t < hop.up) return hop.from + (hop.peak - hop.from) * rise(t / hop.up)
  return t < hop.up + hop.down ? hop.peak * (1 - bounce((t - hop.up) / hop.down)) : 0
}
/** How squashed a hop leaves the bot: most as it first touches the ground, and more the higher it came from. */
function squashOf(hop: Hop, now: number) {
  const t = (now - hop.at - hop.up) / hop.down
  return t < 0 ? 0 : Math.max(0, 1 - Math.abs(t - CONTACT) / 0.1) * (0.04 + 0.06 * Math.min(hop.peak, 1))
}
/** `a` to `b` as `t` goes from 0 to 1. */
const towards = (a: number, b: number, t: number) => a + (b - a) * Math.min(Math.max(t, 0), 1)

/**
 * One of the crew: pops up when the screen opens, hops now and then and when the pointer comes over
 * it, and when clicked jumps into new clothes. Its hops are higher and more often than the iPhone's,
 * which would hardly show in a window this size.
 */
function Hopper({ start, order, still, front = false }: { start: Dress; order: number; still: boolean; front?: boolean }) {
  const [dress, setDress] = useState(start)
  const body = useRef<HTMLSpanElement>(null)
  const shadow = useRef<HTMLSpanElement>(null)
  // A little hop and the jump it makes when clicked, which add up; and the frame drawing them.
  const hops = useRef<{ little?: Hop; leap?: Hop; dressed?: boolean; frame?: number }>({})

  /**
   * Puts the bot at a height: stretched a little while in the air and squashed as it lands, over a
   * shadow that stays on the ground.
   */
  const pose = (height: number, squash: number) => {
    if (!body.current || !shadow.current) return
    const stretch = height < 0.25 ? height / 0.25 : 1 - (height - 0.25) / 0.95
    const scaleY = (height < 0.25 ? towards(1, 1.06, stretch) : towards(1.03, 1.06, stretch)) - squash
    const scaleX = (height < 0.25 ? towards(1, 0.95, stretch) : towards(0.97, 0.95, stretch)) + squash
    body.current.style.transform = height || squash ? `translateY(${-height * 0.36 * body.current.offsetWidth}px) scale(${scaleX}, ${scaleY})` : ''
    // Smaller and fainter the higher the bot goes.
    const ground = towards(1, 0.45, height / 1.2)
    shadow.current.style.transform = height ? `scale(${ground})` : ''
    shadow.current.style.opacity = height ? String(ground) : ''
  }

  /** Draws a frame of whatever hops are under way, and asks for the next one until they are over. */
  const draw = () => {
    const now = performance.now()
    const state = hops.current
    if (state.little && over(state.little, now)) state.little = undefined
    if (state.leap && over(state.leap, now)) state.leap = undefined
    // The clothes change at the top of the jump.
    if (state.leap && !state.dressed && now >= state.leap.at + state.leap.up) {
      state.dressed = true
      setDress(surprise())
    }
    const going = [state.little, state.leap].filter((hop) => !!hop)
    pose(going.reduce((sum, hop) => sum + heightOf(hop, now), 0), Math.max(0, ...going.map((hop) => squashOf(hop, now))))
    state.frame = going.length ? requestAnimationFrame(draw) : undefined
  }

  const hop = (kind: 'little' | 'leap', peak: number, up: number, down: number) => {
    const state = hops.current
    const now = performance.now()
    // A hop made in the middle of another goes on from where that one has got to.
    const going = state[kind]
    state[kind] = { at: now, from: going && !over(going, now) ? heightOf(going, now) : 0, peak, up, down }
    if (kind === 'leap') state.dressed = false
    state.frame ??= requestAnimationFrame(draw)
  }
  const little = (peak: number) => hop('little', peak, 160 + 60 * peak, 400 + 240 * peak)

  useEffect(() => {
    if (still) return
    // Each at its own pace, and now and then higher, so the crew never hops in step.
    let timer = setTimeout(function next() {
      little(Math.random() < 0.3 ? 0.7 : 0.4)
      timer = setTimeout(next, 1400 + Math.random() * 2600)
    }, 1100 + order * 600 + Math.random() * 1000)
    return () => {
      clearTimeout(timer)
      if (hops.current.frame) cancelAnimationFrame(hops.current.frame)
      hops.current = {}
      pose(0, 0)
    }
  }, [still])

  const poke = () => (still ? setDress(surprise()) : hop('leap', 1, 200, 640))

  return (
    <button
      type="button"
      className={`hopper ${front ? 'front' : ''}`}
      style={{ '--order': order } as CSSProperties}
      aria-label={describeLook(dress.look)}
      onClick={poke}
      onPointerEnter={() => !still && !hops.current.leap && little(0.5)}
    >
      <span className="hopper-in">
        <span className="hopper-body" ref={body}>
          <Mascot look={dress.look} emoji={dress.emoji} live={!still} />
        </span>
      </span>
      <span className="hopper-ground">
        <span className="hopper-shadow" ref={shadow} />
      </span>
    </button>
  )
}

/** The crew's eyes follow the pointer around the window, and look ahead again when it leaves. */
function useWatching(crew: RefObject<HTMLDivElement | null>, still: boolean) {
  useEffect(() => {
    if (still) return
    let pointer = { x: 0, y: 0 }
    let frame = 0
    const bots = () => [...(crew.current?.querySelectorAll<HTMLElement>('.hopper-body') ?? [])]
    const look = () => {
      frame = 0
      for (const bot of bots()) {
        const box = bot.getBoundingClientRect()
        // From between its eyes, halfway down the drawing.
        const dx = pointer.x - (box.left + box.width / 2)
        const dy = pointer.y - (box.top + box.height / 2)
        const far = Math.hypot(dx, dy) || 1
        // In the drawing's own units: a glance of up to 5 across and 4 up or down.
        const reach = Math.min(far / 160, 1)
        bot.style.setProperty('--look', `${((dx / far) * reach * 5).toFixed(2)}px ${((dy / far) * reach * 4).toFixed(2)}px`)
      }
    }
    const move = (e: PointerEvent) => {
      pointer = { x: e.clientX, y: e.clientY }
      frame ||= requestAnimationFrame(look)
    }
    const away = () => {
      cancelAnimationFrame(frame)
      frame = 0
      bots().forEach((bot) => bot.style.removeProperty('--look'))
    }
    addEventListener('pointermove', move)
    document.documentElement.addEventListener('pointerleave', away)
    return () => {
      removeEventListener('pointermove', move)
      document.documentElement.removeEventListener('pointerleave', away)
      away()
    }
  }, [still])
}

/** A sparkle that comes and goes. */
function Sparkle({ x, y, size, color, star, order }: (typeof SPARKLES)[number] & { order: number }) {
  const place = { left: `${x * 100}%`, top: `${y * 100}%`, width: size, height: size, color, rotate: `${order * 23}deg`, '--order': order } as CSSProperties
  return (
    <span className={`sparkle ${star ? '' : 'dot'}`} style={place}>
      {star && (
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d={STAR} fill="currentColor" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  )
}

/** Asks the app to do something, keeping what went wrong to show. */
function useChange() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const change = async (fn: () => Promise<void>) => {
    setError('')
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      setError(reason(e))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, change }
}

export function Welcome({ starter }: { starter?: string }) {
  const { still, system } = useStill()
  const [pairing, setPairing] = useState(false)
  /** Signing in to OpenKumi Connect, where it is offered: the browser is open, or what it found is shown. */
  const [signingIn, setSigningIn] = useState(false)
  const canSignIn = useCanSignIn()
  const signing = useSignIn()
  /** Asked what they are called, before OpenKumi starts here for the first time. */
  const [naming, setNaming] = useState(false)
  /** Asked whether OpenKumi opens at login here, before it starts here for the first time. */
  const [login, setLogin] = useState(false)
  const app = useDesktop()
  /** What the first person here would be called, while nobody has bots on this computer yet. */
  const { nobodyYet } = app.local
  const item = app.loginItem
  const { busy, error, change } = useChange()
  const crew = useRef<HTMLDivElement>(null)
  useWatching(crew, still || pairing || naming || signingIn)
  useEffect(() => screen('welcome'), [])
  useEffect(() => {
    // Not while an answer is on its way: it goes on from the step it was given on.
    if (!login || busy) return
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && setLogin(false)
    addEventListener('keydown', escape)
    return () => removeEventListener('keydown', escape)
  }, [login, busy])
  // Once OpenKumi is turned on here, or another computer is paired, the window moves on by itself.
  if (pairing) return <Pairing back={() => setPairing(false)} />
  if (signingIn) return <SigningIn signing={signing} back={() => setSigningIn(false)} />
  if (naming) return <Naming suggested={nobodyYet ?? ''} back={() => setNaming(false)} />
  /** Bots belong to a person: the first one here says what they are called before anything starts. */
  const startHere = () => (nobodyYet === undefined ? void change(() => desktop.setLocal(true)) : setNaming(true))
  /** Whether OpenKumi opens at login is asked first, once, where the app can do it. */
  const runHere = () => (item?.can && !item.asked && desktop.setLoginItem ? setLogin(true) : startHere())
  /** Then on as before: their name, when nobody has bots here yet, or OpenKumi starts. */
  const answerLogin = (on: boolean) =>
    void change(async () => {
      await desktop.setLoginItem!(on)
      setLogin(false)
      if (nobodyYet !== undefined) setNaming(true)
      else await desktop.setLocal(true)
    })

  return (
    <div className="gate welcome">
      <div className="gate-bar" />
      <div className="welcome-scroll">
        <div className="welcome-page">
          {login && <button type="button" className="ghost welcome-back login-back" disabled={busy} onClick={() => setLogin(false)}><Icon name="back" size={14} /> {t('Back')}</button>}
          <div className="welcome-hero">
            <div className="welcome-stage">
              {/* A soft light behind them, in two of the bots' colours. */}
              <span className="welcome-glow" style={{ left: '36%', top: '55%', width: '84%', '--tint': BODY_COLORS.sky.hex } as CSSProperties} />
              <span className="welcome-glow" style={{ left: '66%', top: '50%', width: '76%', '--tint': BODY_COLORS.berry.hex } as CSSProperties} />
              {SPARKLES.map((sparkle, i) => <Sparkle key={i} {...sparkle} order={i} />)}
              <div className="welcome-crew" ref={crew}>
                <Hopper start={CREW[0]} order={1} still={still} />
                <Hopper start={CREW[1]} order={0} still={still} front />
                <Hopper start={CREW[2]} order={2} still={still} />
              </div>
            </div>
            {/* Otherwise nothing would say why they stand so still. */}
            <p className="welcome-hint">{starter ? t('Next, review {name} in OpenKumi.', { name: starter }) : system ? t('This computer is set to reduce motion, so they keep still. Click one for a new outfit.') : t('Click one for a new outfit')}</p>
            {login && item ? (
              // The same crew, asked about this computer: which one is said, as each computer keeps its own answer.
              <div className="welcome-words" key="login" data-step="login">
                <p className="welcome-eyebrow welcome-computer"><Icon name="cpu" size={15} />{item.computer}</p>
                <h1>{t('Keep your crew working after a restart?')}</h1>
                <p className="welcome-lead">{t('Your bots run on this computer, and only while OpenKumi is open on it.')}</p>
              </div>
            ) : (
              <div className="welcome-words">
                <p className="welcome-eyebrow">{richText('Welcome to OpenKumi <badge>Beta</badge>', { badge: (s) => <span className="beta-badge">{s}</span> })}</p>
                <h1>{richText('Your own crew<br/>of AI bots', { br: () => <br /> })}</h1>
                <p className="welcome-lead">
                  {t('They get things done for you, each with its own memory and its own browser. Run them on this computer, or on another one of yours and work with them from here.')}
                </p>
              </div>
            )}
          </div>

          {login && item ? (
            <>
              {error && <div className="notice error">{error}</div>}
              <LoginChoices item={item} choose={answerLogin} busy={busy} />
            </>
          ) : (
            <section className="welcome-starts">
              <h2>{t('Get started')}</h2>
              {error && <div className="notice error">{error}</div>}
              {STARTS.filter((start) => start.key !== 'sign-in' || canSignIn).map((start) => (
                <button
                  key={start.key}
                  type="button"
                  className="welcome-start"
                  disabled={busy}
                  onClick={() => {
                    // The browser opens at once; what comes of it is on the screen this goes to.
                    if (start.key === 'sign-in') return void (setSigningIn(true), signing.start())
                    note({ event: 'welcome answered', choice: start.key })
                    if (start.key === 'pair') setPairing(true)
                    else runHere()
                  }}
                >
                  <span className="welcome-start-icon"><Icon name={start.icon} size={22} /></span>
                  <span className="grow">
                    <strong>{start.title}</strong>
                    <span>{start.detail}</span>
                  </span>
                  <Icon name="chevron" size={16} />
                </button>
              ))}
              {/* What a sign-in from before could not reach yet: it is added by itself, and shown here meanwhile. */}
              {canSignIn && !!app.connect?.waiting.length && <div className="set-group welcome-waiting"><WaitingPlaces /></div>}
            </section>
          )}
          <p className="welcome-beta">{t(BETA_NOTE)} <a href={ISSUES_URL} target="_blank" rel="noreferrer">{t('Report a problem')}</a></p>
        </div>
      </div>
    </div>
  )
}

/** Pairing with OpenKumi on another computer, the way to start that the welcome offers. */
function Pairing({ back }: { back: () => void }) {
  const { busy, error, change } = useChange()
  useEffect(() => {
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && back()
    addEventListener('keydown', escape)
    return () => removeEventListener('keydown', escape)
  }, [])
  return (
    <div className="gate welcome">
      <div className="gate-bar" />
      <div className="set-scroll">
        <div className="set-column welcome-pairing">
          <button type="button" className="ghost welcome-back" onClick={back}><Icon name="back" size={14} /> {t('Back')}</button>
          <div className="gate-head">
            <h1>{t('Connect to another computer')}</h1>
            <p>{t('Your bots run on it, and you work with them from here.')}</p>
          </div>
          {error && <div className="notice error">{error}</div>}
          <Section title={t('Pair with it')}>
            <AddEnvironment add={(input) => void change(() => desktop.add(input))} busy={busy} />
          </Section>
        </div>
      </div>
    </div>
  )
}

/**
 * Signing in to OpenKumi Connect, the third way to start, where it is offered. A computer that can
 * be reached is added and the window moves on by itself; one that cannot waits, and says so here.
 */
function SigningIn({ signing, back }: { signing: ReturnType<typeof useSignIn>; back: () => void }) {
  useEffect(() => {
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && back()
    addEventListener('keydown', escape)
    return () => removeEventListener('keydown', escape)
  }, [])
  return (
    <div className="gate welcome">
      <div className="gate-bar" />
      <div className="set-scroll">
        <div className="set-column welcome-pairing">
          <button type="button" className="ghost welcome-back" onClick={back}><Icon name="back" size={14} /> {t('Back')}</button>
          <div className="gate-head">
            <h1>{t('Sign in')}</h1>
            <p>{t('Your bots run on another computer, and you work with them from here.')}</p>
          </div>
          <Section title="OpenKumi Connect">
            <SignInRow signing={signing} />
            <WaitingPlaces without={signing.found?.places} />
          </Section>
        </div>
      </div>
    </div>
  )
}

/**
 * Who the bots on this computer belong to. Bots are kept by person, so the first one to run them
 * here says what they are called; someone else can be given bots of their own beside theirs later.
 */
function Naming({ suggested, back }: { suggested: string; back: () => void }) {
  const { busy, error, change } = useChange()
  const [name, setName] = useState(suggested)
  const ready = !!name.replace(/-+$/, '')
  const start = () => ready && !busy && void change(() => desktop.setLocal(true, name))
  useEffect(() => {
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && back()
    addEventListener('keydown', escape)
    return () => removeEventListener('keydown', escape)
  }, [])
  return (
    <div className="gate welcome">
      <div className="gate-bar" />
      <div className="set-scroll">
        <div className="set-column welcome-pairing">
          <button type="button" className="ghost welcome-back" onClick={back}><Icon name="back" size={14} /> {t('Back')}</button>
          <div className="gate-head">
            <h1>{t('What should we call you?')}</h1>
            <p>{t('Your bots, and everything they keep, go under this name on this computer. Someone else here can have bots of their own beside yours later.')}</p>
          </div>
          {error && <div className="notice error">{error}</div>}
          <Section title={t('Your name here')}>
            <Row
              title={t('Name')}
              description={t('Small letters, digits and dashes. It can be changed later, in Settings under Environments.')}
              control={<input className="set-input wide" spellCheck={false} autoCapitalize="off" autoFocus aria-label={t('Your name here')} value={name} placeholder={t('such as ana')} onChange={(e) => setName(typedName(e.target.value))} onKeyDown={(e) => e.key === 'Enter' && start()} />}
            />
            <Row title="" control={<button className="primary" disabled={busy || !ready} onClick={start}>{busy ? t('Starting…') : t('Start OpenKumi here')}</button>} />
          </Section>
        </div>
      </div>
    </div>
  )
}
