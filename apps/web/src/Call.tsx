// Calling a bot from the window: a button in its conversation, and while a call is on a small
// panel over the window with who is on the line, what is being said, a way to mute and a way to
// hang up. The panel stays wherever the window goes, so a call can go on while another bot's
// conversation or the settings are showing. The call itself is made in @openkumi/client/calls;
// what is here is how a window opens the microphone and plays the bot's voice.
import { useEffect, useRef, useState } from 'react'
import type { Bot, CallLine } from '@openkumi/shared'
import { Denied, call, callLength, callTime, dismissCallError, endCall, hangUp, mute, useCallShown, useCalling, usePhone } from '@openkumi/client/calls'
import { t, tx } from '@openkumi/client/i18n'
import { desktop, inDesktopApp } from './desktop'
import { Icon } from './Icon'
import { BotHead } from './Mascot'
import { usePrefs } from './prefs'
import { navigate, useStore } from './store'

if (inDesktopApp && typeof RTCPeerConnection !== 'undefined') {
  usePhone({
    async microphone() {
      // A Mac asks the person, the first time, whether the app may listen.
      if (desktop.microphone && !(await desktop.microphone())) throw new Denied(t('OpenKumi is not allowed to use the microphone.'))
      try {
        // The bot's voice comes out of the speakers, so what the microphone hears of it is taken out.
        return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      } catch (e: any) {
        if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') throw new Denied(t('OpenKumi is not allowed to use the microphone.'))
        throw new Error(e?.name === 'NotFoundError' ? t('This computer has no microphone to call with.') : t('The microphone could not be opened: {error}', { error: String(e?.message ?? e) }))
      }
    },
    line: () => new RTCPeerConnection(),
    play(sound) {
      const voice = new Audio()
      voice.srcObject = sound as MediaStream
      void voice.play().catch(() => {})
      return (over) => {
        voice.pause()
        voice.srcObject = null
        if (over) sayOver()
      }
    },
  })
}

/**
 * The sound that says a call is over: three soft notes going down, G, E, C, plucked. Made sample by
 * sample just as the iPhone makes it (apps/mobile/modules/call-audio/apple/HangUpSound.swift, where
 * what each number is for is told), so that both sound the same.
 */
function sayOver() {
  try {
    const sound = new AudioContext()
    const rate = 24_000
    const step = 0.12
    const ring = 0.55
    const attack = 0.004
    const release = 0.05
    const pitches = [392, 329.6, 261.6]
    const parts = [
      { times: 1, level: 1, life: 0.26 },
      { times: 2, level: 0.3, life: 0.13 },
      { times: 3, level: 0.1, life: 0.07 },
      { times: 4, level: 0.04, life: 0.04 },
    ]
    const length = Math.floor(ring * rate)
    const starts = pitches.map((_, n) => Math.floor(n * step * rate))
    const notes = sound.createBuffer(1, starts[starts.length - 1] + length, rate)
    const samples = notes.getChannelData(0)
    pitches.forEach((pitch, n) => {
      for (let i = 0; i < length; i++) {
        const t = i / rate
        const edge = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, t / attack, (ring - t) / release))
        let value = 0
        for (const part of parts) value += part.level * Math.exp(-t / part.life) * Math.sin(2 * Math.PI * pitch * part.times * t)
        samples[starts[n] + i] += value * edge * 0.225
      }
    })
    const play = sound.createBufferSource()
    play.buffer = notes
    play.connect(sound.destination)
    play.start(sound.currentTime + 0.02)
    setTimeout(() => void sound.close().catch(() => {}), (notes.duration + 0.5) * 1000)
  } catch {
    // No sound to play it with.
  }
}

/** In a bot's conversation: calls it, or hangs up when this window is on a call with it. */
export function CallButton({ bot, setError }: { bot: Bot; setError: (message: string) => void }) {
  const calls = useStore((s) => s.calls)
  const calling = useCalling()
  const on = calling.phase !== 'off' && calling.botId === bot.id
  if (on) {
    return (
      <button className="icon on calling" title={t('Hang up')} aria-label={t('Hang up the call with {name}', { name: bot.name })} onClick={() => void hangUp()}>
        <Icon name="phone" size={16} />
      </button>
    )
  }
  const start = () => {
    // Said in the conversation, where it can be read, rather than in a tooltip.
    if (!calls?.available) return setError(calls?.reason || t('The OpenKumi this bot runs on is too old for calls. Update it first.'))
    setError('')
    void call(bot.id)
  }
  return (
    // Where bots cannot be called, pointing at the button says why, as a press on it does.
    <button className="icon" title={calls?.available === false && calls.reason ? calls.reason : t('Call {name}', { name: bot.name })} aria-label={t('Call {name}', { name: bot.name })} onClick={start}>
      <Icon name="phone" size={16} />
    </button>
  )
}

function Elapsed({ since }: { since: number }) {
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 500)
    return () => clearInterval(timer)
  }, [])
  return <span className="call-time">{callTime(since)}</span>
}

/** What is being said, the newest at the foot and kept in view. */
function Words({ lines, saying, name }: { lines: CallLine[]; saying: { user: string; assistant: string }; name: string }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight
  }, [lines, saying])
  const shown = [
    ...lines.slice(-6),
    ...(saying.user.trim() ? [{ role: 'user' as const, text: saying.user, live: true }] : []),
    ...(saying.assistant.trim() ? [{ role: 'assistant' as const, text: saying.assistant, live: true }] : []),
  ]
  if (!shown.length) return <div className="call-words empty">{t('Say something: {name} is listening.', { name })}</div>
  return (
    <div className="call-words" ref={box} aria-live="off">
      {shown.map((line, i) => (
        <p key={i} className={`${line.role} ${'live' in line ? 'live' : ''}`}>{line.text.trim()}</p>
      ))}
    </div>
  )
}

/** Over the window while a call is on, and after one that ended by itself until that is dismissed. */
export function CallPanel() {
  const { calling, call, mine, elsewhere, bot, status } = useCallShown()
  const lines = useStore((s) => s.callLines)
  const saying = useStore((s) => s.callSaying)

  if (!mine && !elsewhere) {
    if (!calling.error) return null
    return (
      <div className="call-panel ended" role="alert">
        <div className="call-head">
          <span className="call-icon"><Icon name="phone" size={15} /></span>
          <div className="grow">
            <div className="call-name">{t('The call ended')}</div>
            <div className="call-status">{calling.denied ? t('{message} You can allow it in System Settings, under Privacy & Security.', { message: calling.error }) : calling.error}</div>
          </div>
          <button className="icon" title={t('Dismiss')} aria-label={t('Dismiss')} onClick={dismissCallError}><Icon name="x" size={14} /></button>
        </div>
        {calling.denied && inDesktopApp && desktop.dictation && (
          <div className="call-foot"><button onClick={() => void desktop.dictation?.openMicrophoneSettings()}>{t('Open System Settings')}</button></div>
        )}
      </div>
    )
  }
  if (!bot) return null

  return (
    <div className="call-panel" role="group" aria-label={t('Call with {name}', { name: bot.name })}>
      <div className="call-head">
        <button className="call-who" title={t('Open {name}’s conversation', { name: bot.name })} onClick={() => navigate(bot.id)}>
          <BotHead bot={bot} sign={false} className={calling.phase === 'live' ? 'bob' : ''} />
          <span className="grow">
            <span className="call-name">{bot.name}</span>
            <span className="call-status">
              {calling.phase === 'live' && <Elapsed since={calling.since} />}
              {calling.phase !== 'live' && !elsewhere && <span className="spinner" />}
              {status}
            </span>
          </span>
        </button>
        {mine && calling.phase === 'live' && (
          <button className={`icon round ${calling.muted ? 'on' : ''}`} title={calling.muted ? t('Unmute') : t('Mute')} aria-label={calling.muted ? t('Unmute') : t('Mute')} aria-pressed={calling.muted} onClick={() => mute(!calling.muted)}>
            <Icon name={calling.muted ? 'micOff' : 'mic'} size={16} />
          </button>
        )}
        <button className="icon round hang-up" title={t('Hang up')} aria-label={t('Hang up')} onClick={() => void (mine ? hangUp() : endCall(call!.id).catch(() => {}))}>
          <Icon name="hangUp" size={17} />
        </button>
      </div>
      {(calling.phase === 'live' || elsewhere) && <Words lines={lines} saying={saying} name={bot.name} />}
    </div>
  )
}

/** A call that ended, in the conversation: how long it was, and what was said on it, to unfold. */
export function CallRecord({ id, seconds, lines, name }: { id: number; seconds: number; lines: CallLine[]; name: string }) {
  const expand = usePrefs().expandSteps
  return (
    <div data-item={id} className="msg report call-record">
      <div className="report-head">
        <Icon name="phone" size={13} />
        <span className="eyebrow">{tx('a call that took place', 'Call')}</span>
      </div>
      <details open={expand || undefined}>
        <summary className="report-title">
          {t('Talked with {name} for {length}', { name, length: callLength(seconds) })}
          <Icon name="chevron" size={12} />
        </summary>
        <div className="report-body call-lines">
          {lines.map((line, i) => (
            <p key={i} className={line.role}><span className="eyebrow">{line.role === 'user' ? t('You') : name}</span>{line.text}</p>
          ))}
        </div>
      </details>
    </div>
  )
}
