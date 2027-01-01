// The few numbers and names that differ between the iPhone and Android, so no screen has to know them.
import { useEffect, useState } from 'react'
import { AccessibilityInfo, Keyboard, Platform } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

export const ANDROID = Platform.OS === 'android'

/** How high the bar at the top of a screen is, under the status bar. */
export const BAR = ANDROID ? 56 : 44

/** A font whose letters are all as wide, for code, as the phone names it. */
export const MONO = ANDROID ? 'monospace' : 'Menlo'

/**
 * How much of the foot of the window the keyboard takes, for the whole app to end above it: Android
 * no longer makes a window smaller for the keyboard once an app is drawn from edge to edge. React
 * Native leaves the system's bar at the foot out of the height it gives, so that is added back.
 * Always 0 on the iPhone, where each screen moves for the keyboard on its own.
 */
export function useKeyboardRoom(): number {
  const [height, setHeight] = useState(0)
  const { bottom } = useSafeAreaInsets()
  useEffect(() => {
    if (!ANDROID) return
    const up = Keyboard.addListener('keyboardDidShow', (e) => setHeight(e.endCoordinates.height))
    const down = Keyboard.addListener('keyboardDidHide', () => setHeight(0))
    return () => (up.remove(), down.remove())
  }, [])
  return height && height + bottom
}

/** Whether the keyboard is up, so what sits above it can drop the room it keeps for the foot of the screen. */
export function useKeyboardUp(): boolean {
  const [up, setUp] = useState(false)
  useEffect(() => {
    // Android says so only once it is there.
    const shown = Keyboard.addListener(ANDROID ? 'keyboardDidShow' : 'keyboardWillShow', () => setUp(true))
    const hidden = Keyboard.addListener(ANDROID ? 'keyboardDidHide' : 'keyboardWillHide', () => setUp(false))
    return () => (shown.remove(), hidden.remove())
  }, [])
  return up
}

/** Whether the phone is asked for less motion (Reduce Motion, Remove animations); null until it has said. */
export function useReduceMotion(): boolean | null {
  const [less, setLess] = useState<boolean | null>(null)
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setLess)
    const watching = AccessibilityInfo.addEventListener('reduceMotionChanged', setLess)
    return () => watching.remove()
  }, [])
  return less
}

/** Whether the phone's web view draws PDFs, Word, Excel and the like: the iPhone's does, Android's shows an empty page. */
export const DRAWS_DOCUMENTS = !ANDROID
