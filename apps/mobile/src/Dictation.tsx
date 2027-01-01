// Dictation in the composer. The microphone becomes a button that stops, and the other buttons stay
// where they are; over them runs a wave of how loud it is, as wide as the composer, with a way to give
// up before it and how long it has been after it; and the message above that fills with what is said,
// as it is heard. Sending finishes it: the message goes once the last words are in. What is said is
// written down on the phone (@openkumi/dictation) and goes into the draft (@openkumi/client/dictation);
// only the words are ever sent, and only when sent.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Alert, AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { Canvas, LinearGradient, Path, Skia, vec } from '@shopify/react-native-skia'
import * as Haptics from 'expo-haptics'
import { useFocusEffect } from 'expo-router'
import { type Dictating, useDictation } from '@openkumi/client/dictation'
import { listener } from '@openkumi/dictation'
import { t } from '@openkumi/client/i18n'
import { Glyph } from './icons'
import { toast } from './Toast'
import { useTheme } from './theme'

export { listener }

const tap = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)

/** Dictation into a composer's draft. */
export interface Speaking extends Omit<Dictating, 'finish' | 'failure' | 'dismiss'> {
  /** It is under way, from the microphone's button until the last words are in. */
  speaking: boolean
  /** It was finished by sending: the message goes once the last words are in. */
  sending: boolean
  /** Stops listening, with what was said left in the draft, and does `then` once the last words are in it. */
  stop: (then?: () => void) => void
  /** Stops listening and sends what was said. With nothing heard, or if it fails, nothing is sent and the draft stays. */
  finishAndSend: () => void
}

/**
 * Dictation into one composer's draft. `write` is given the draft as it changes, and where its cursor
 * goes; `send` the whole of it, to send. It also stops when another screen opens over the composer and
 * when the app goes into the background, where the phone stops listening anyway, and says why when it
 * stopped early.
 */
export function useSpeaking({ write, send }: { write: (draft: string, cursor: number) => void; send: (draft: string) => void }): Speaking {
  const { failure, dismiss, finish, ...dictating } = useDictation(listener, write)
  const { phase } = dictating
  const [sending, setSending] = useState(false)
  // What is sent is sent as things stand once the last words are in, not as they stood at the tap.
  const latest = useRef({ send, phase })
  latest.current = { send, phase }

  const speaking = phase !== 'off'
  const stop = (then?: () => void) => {
    // Already finishing: what it was finished for stays.
    if (latest.current.phase === 'finishing') return
    finish((_, heard) => {
      if (!heard) toast(t('Nothing was heard'), { mark: 'info' })
      then?.()
    })
  }
  // On Android only once it listens: there the app is in the background, too, while the phone asks whether
  // it may use the microphone, or may fetch a speech model. (Left for real by then, it does not begin.)
  const leavable = Platform.OS === 'android' ? phase === 'listening' : speaking
  useEffect(() => {
    if (!leavable) return
    const watch = AppState.addEventListener('change', (state) => state === 'background' && stop())
    return () => watch.remove()
  }, [leavable])
  useFocusEffect(useCallback(() => () => stop(), []))

  useEffect(() => {
    if (!failure) return
    dismiss()
    if (failure.code === 'denied') {
      return Alert.alert(t('Allow the microphone'), t('OpenKumi is not allowed to use the microphone. You can allow it in Settings.'), [
        { text: t('Not now'), style: 'cancel' },
        { text: t('Open Settings'), onPress: () => void Linking.openSettings() },
      ])
    }
    const why = {
      unavailable: t('This phone cannot write down speech on its own.'),
      'no-microphone': t('There is no microphone to listen with.'),
      language: t('This phone cannot write down any of your languages on its own yet.'),
      later: t('The speech model for your language is not on the phone yet. Try again in a few minutes.'),
      // Apple's come in the phone's language, Android's are numbers.
      failed: Platform.OS === 'android' ? t('The phone’s speech recognition stopped.') : failure.message,
      interrupted: failure.message,
    }[failure.code]
    Alert.alert(t('Dictation stopped'), sending ? `${why} ${t('Nothing was sent. What was heard is in your draft.')}` : why)
  }, [failure])

  return {
    ...dictating,
    speaking,
    sending: sending && speaking,
    start: (...draft) => (setSending(false), dictating.start(...draft)),
    stop,
    finishAndSend: () => {
      setSending(true)
      finish((draft, heard) => void (heard ? latest.current.send(draft) : toast(t('Nothing was heard, so nothing was sent'), { mark: 'info' })))
    },
  }
}

/** The microphone, and the button in its place that stops it. Without `start` it cannot be used just now. */
export function MicButton({ dictating, start }: { dictating: Speaking; start?: () => void }) {
  const theme = useTheme()
  const { speaking, sending, phase, stop } = dictating
  if (!speaking) {
    // A button of its own, with its own key: Android would go on calling it busy, as the other one was last.
    return (
      <Pressable key="start" accessibilityRole="button" accessibilityLabel={t('Dictate')} accessibilityState={{ disabled: !start }} disabled={!start} hitSlop={6} style={({ pressed }) => [styles.round, pressed && { backgroundColor: theme.bubble }, !start && { opacity: 0.35 }]} onPress={() => (tap(), start?.())}>
        <Glyph name="mic" size={20} color={theme.text} weight={1.9} />
      </Pressable>
    )
  }
  const finishing = phase === 'finishing'
  return (
    <Pressable
      key="stop"
      accessibilityRole="button"
      accessibilityLabel={t('Stop dictation')}
      accessibilityState={{ disabled: finishing, busy: finishing }}
      disabled={finishing}
      hitSlop={6}
      style={({ pressed }) => [styles.round, { backgroundColor: theme.errTint, opacity: pressed || sending ? 0.5 : 1 }]}
      onPress={() => (tap(), stop())}
    >
      {finishing && !sending ? <ActivityIndicator size="small" color={theme.err} /> : <View style={[styles.square, { backgroundColor: theme.err }]} />}
    </Pressable>
  )
}

/**
 * The message while it is being spoken, where it is otherwise typed: the newest words are always in
 * view. It grows to a few lines, fewer on a small phone or with large text, and then moves up.
 */
export function SpokenWords({ text, dictating }: { text: string; dictating: Speaking }) {
  const theme = useTheme()
  const { height, fontScale } = useWindowDimensions()
  const scroll = useRef<{ scrollToEnd: (options: { animated: boolean }) => void }>(null)
  const line = LINE * fontScale
  // Nobody speaks to it before it does: while it gets ready, the row below says so.
  const hears = dictating.phase === 'listening' || dictating.phase === 'finishing'
  // Whole lines, so that none is cut in half at the top.
  const lines = Math.min(6, Math.max(2, Math.floor((height * 0.2) / line)))
  return (
    <View style={styles.words}>
      <ScrollView ref={scroll as never} style={{ maxHeight: lines * line, flexGrow: 0 }} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
        <Text accessibilityLabel={text ? `${t('Message')}: ${text}` : hears ? t('Listening') : t('Message')} style={{ color: text ? theme.text : theme.faint, fontSize: 17, lineHeight: LINE }}>{text || (hears ? t('Listening…') : ' ')}</Text>
      </ScrollView>
    </View>
  )
}

/** Over the composer's buttons while it listens: giving up, the wave, and how long it has been. */
export function ListeningRow({ dictating }: { dictating: Speaking }) {
  const theme = useTheme()
  const { phase, progress, cancel } = dictating
  return (
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Cancel dictation')} accessibilityHint={t('The draft goes back to how it was')} hitSlop={6} style={({ pressed }) => [styles.round, pressed && { backgroundColor: theme.bubble }]} onPress={() => (tap(), cancel())}>
        <Glyph name="x" size={17} color={theme.muted} weight={2} />
      </Pressable>
      {phase === 'preparing' ? (
        <View style={styles.preparing} accessible accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={theme.muted} />
          <Text style={{ flex: 1, color: theme.muted, fontSize: 14 }} numberOfLines={2}>{progress > 0 ? t('Getting the speech model ready · {percent}%', { percent: Math.round(progress * 100) }) : t('Getting the speech model ready')}</Text>
        </View>
      ) : (
        <>
          <Wave still={phase !== 'listening'} />
          {/* Counted from when the microphone is on, not while the phone asks whether it may be. */}
          <Elapsed running={phase === 'listening'} />
        </>
      )}
    </View>
  )
}

/** From one bar of the wave to the next, and how high the loudest is. */
const STEP = 6
const TALL = 30

/** How loud it is, as bars that come in on the right and move along to the left, fainter the longer ago. */
function Wave({ still }: { still: boolean }) {
  const theme = useTheme()
  const [width, setWidth] = useState(0)
  const [levels, setLevels] = useState<number[]>([])
  const count = Math.floor(width / STEP)
  const room = useRef(count)
  room.current = count
  useEffect(() => listener?.onEvent((event) => event.type === 'level' && setLevels((was) => [...was, event.level].slice(-Math.max(room.current, 1)))), [])
  const bars = useMemo(() => {
    const path = Skia.PathBuilder.Make()
    for (let i = 0; i < count; i++) {
      // Not heard yet is drawn as quiet, so the wave is as wide from the start.
      const level = levels[levels.length - count + i] ?? 0
      const x = width - (count - i - 0.5) * STEP
      const half = 0.5 + level * (TALL / 2 - 2)
      path.moveTo(x, TALL / 2 - half).lineTo(x, TALL / 2 + half)
    }
    return path.detach()
  }, [levels, count, width])
  return (
    <View style={styles.wave} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Canvas style={{ width, height: TALL, opacity: still ? 0.45 : 1 }}>
        <Path path={bars} style="stroke" strokeWidth={3} strokeCap="round">
          <LinearGradient start={vec(0, 0)} end={vec(Math.max(width, 1), 0)} positions={[0, 0.5, 1]} colors={[`${theme.faint}33`, theme.faint, theme.text]} />
        </Path>
      </Canvas>
    </View>
  )
}

function Elapsed({ running }: { running: boolean }) {
  const theme = useTheme()
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    if (!running) return
    const started = Date.now() - seconds * 1000
    const tick = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 500)
    return () => clearInterval(tick)
  }, [running])
  // Beside the wave it has the room of a few digits: its size follows the phone's only so far.
  return <Text maxFontSizeMultiplier={1.3} style={[styles.elapsed, { color: theme.muted }]}>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</Text>
}

/** The height of a line of the message, as it is typed (`input` in app/chat/[id].tsx). */
const LINE = 22

const styles = StyleSheet.create({
  round: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  square: { width: 13, height: 13, borderRadius: 3.5 },
  words: { minHeight: 44, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingTop: 4, paddingBottom: 6 },
  preparing: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 36, paddingRight: 10 },
  wave: { flex: 1, height: TALL, overflow: 'hidden' },
  elapsed: { fontSize: 13, fontVariant: ['tabular-nums'], minWidth: 36, textAlign: 'center' },
})
