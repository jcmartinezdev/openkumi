// A few words at the top of the screen that go by themselves: "Saved to Photos". One shows at a
// time; a new one takes the place of the one before. While something takes a moment (a file being
// fetched before it is shared), one can stay up with a spinner until it is done.
//
// A host draws them. The app has one over its screens (app/_layout.tsx); a screen shown over
// everything (the full-screen picture) has its own, and the one put up last is the one that shows.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ActivityIndicator, Animated, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Glyph } from './icons'

interface Shown {
  id: number
  text: string
  /** Stays up, with a spinner, until it is cleared or another takes its place. */
  busy: boolean
  /** What it starts with: a check for something done, or a plain word of note. */
  mark: 'check' | 'info'
}

let shown: Shown | null = null
let count = 0
let timer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()
const hosts: number[] = []
let hostCount = 0
const changed = () => listeners.forEach((fn) => fn())

/** Shows a few words for a moment, or until cleared when `busy`. Gives its id, to clear it with. */
export function toast(text: string, { busy = false, mark = 'check' }: { busy?: boolean; mark?: Shown['mark'] } = {}): number {
  if (timer) clearTimeout(timer)
  shown = { id: ++count, text, busy, mark }
  const id = shown.id
  if (!busy) timer = setTimeout(() => clearToast(id), mark === 'info' ? 2600 : 1800)
  changed()
  return id
}

/** Takes a toast down, if it is still the one showing. */
export function clearToast(id: number) {
  if (shown?.id !== id) return
  shown = null
  changed()
}

const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn))

/**
 * Draws the toasts `below` the top of the safe area: the screens' navigation bar is drawn over
 * everything here, so the app's own host keeps clear of it; a screen without one can use less.
 */
export function ToastHost({ below = 58 }: { below?: number }) {
  const insets = useSafeAreaInsets()
  const [me] = useState(() => ++hostCount)
  // The latest host put up draws the toasts; when it goes, the one before it does again.
  useEffect(() => {
    hosts.push(me)
    changed()
    return () => {
      hosts.splice(hosts.indexOf(me), 1)
      changed()
    }
  }, [me])
  const current = useSyncExternalStore(subscribe, () => (hosts.at(-1) === me ? shown : null))
  const [last, setLast] = useState<Shown | null>(null)
  const fade = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (current) setLast(current)
    Animated.timing(fade, { toValue: current ? 1 : 0, duration: current ? 160 : 260, useNativeDriver: true }).start()
  }, [current])
  if (!last) return null
  return (
    <Animated.View pointerEvents="none" style={[styles.wrap, { top: insets.top + below, opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) }] }]}>
      <View accessibilityLiveRegion="polite" accessible accessibilityLabel={last.text} style={styles.pill}>
        {last.busy ? <ActivityIndicator size="small" color="#fff" /> : last.mark === 'info' ? <Glyph name="info" size={17} color="#d4d4d8" weight={2} /> : <Glyph name="check" size={16} color="#4ade80" weight={2.6} />}
        <Text style={styles.text}>{last.text}</Text>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 50 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingLeft: 13, paddingRight: 16, borderRadius: 20, backgroundColor: 'rgba(44,44,48,0.94)', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  text: { color: '#fff', fontSize: 15, fontWeight: '600' },
})
