// The camera inside a conversation: it takes the place of the composer, over the lower half of the
// screen, as the keyboard does, so what was said stays in view above it. One press takes the photo,
// which waits in the composer with the other files picked. A tap above it, or Android's way back,
// puts the composer back with everything that was in it.
//
// A screen with a composer uses it in four places: `open` goes to chooseFiles (src/Attachments.tsx),
// `up` hides the composer, `behind` goes on the conversation, and `view` after them both.
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Animated, BackHandler, Easing, Keyboard, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native'
import { CameraView } from 'expo-camera'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import * as Haptics from 'expo-haptics'
import { useIsFocused } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { type Picked, cropTo } from '@openkumi/client/attachments'
import { t } from '@openkumi/client/i18n'
import { photo } from './Attachments'
import { Glyph } from './icons'
import { ANDROID, useKeyboardUp, useReduceMotion } from './platform'

/** A camera that has not come on by then is not going to. */
const PATIENCE = 15_000

/** The composer's camera. `add` is given the photo; `typing` brings the keyboard back, if it was up before. */
export function useChatCamera(add: (picked: Picked[]) => void, typing: () => void) {
  const [up, setUp] = useState(false)
  const keyboard = useKeyboardUp()
  const typed = useRef(false)
  const focused = useIsFocused()
  // Another screen over this one puts it away: the camera is never on where it is not seen.
  useEffect(() => {
    if (!focused) setUp(false)
  }, [focused])
  const close = () => {
    setUp(false)
    // Once the composer is back to be typed in.
    if (typed.current) setTimeout(typing, 60)
  }
  return {
    up,
    open: () => {
      typed.current = keyboard
      Keyboard.dismiss()
      setUp(true)
    },
    /** Keeps what is behind the camera from being read out, on Android; the iPhone is told by the camera itself. */
    behind: { importantForAccessibility: up ? ('no-hide-descendants' as const) : ('auto' as const) },
    view: up ? <ChatCamera take={(uri) => (add([photo(uri)]), close())} close={close} /> : null,
  }
}

function ChatCamera({ take, close }: { take: (uri: string) => void; close: () => void }) {
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const still = useReduceMotion()
  const tall = Math.round(Math.max(height * 0.48, Math.min(300, height * 0.7)))
  const camera = useRef<CameraView>(null)
  const [facing, setFacing] = useState<'back' | 'front'>('back')
  const [ready, setReady] = useState(false)
  const [taking, setTaking] = useState(false)
  /** Put away while the phone was still taking the photo: it is not added. */
  const gone = useRef(false)
  useEffect(() => () => void (gone.current = true), [])

  // It comes up from the foot of the screen, and the conversation moves up before it.
  const rise = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (still === null) return
    if (still) return rise.setValue(1)
    Animated.timing(rise, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start()
  }, [still])

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => (close(), true))
    return () => back.remove()
  }, [])

  const fail = (why?: string) => {
    if (gone.current) return
    close()
    Alert.alert(t('The camera could not be opened'), why)
  }
  useEffect(() => {
    if (ready) return
    const late = setTimeout(() => fail(), PATIENCE)
    return () => clearTimeout(late)
  }, [ready, facing])

  const shoot = async () => {
    if (!ready || taking || !camera.current) return
    setTaking(true)
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    try {
      const taken = await camera.current.takePictureAsync({ quality: 1, exif: false })
      // The iPhone cuts the photo to what was seen; Android gives all the camera saw.
      const cut = ANDROID && cropTo(taken, { width, height: tall })
      const seen = cut ? await (await ImageManipulator.manipulate(taken.uri).crop(cut).renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 1 }) : taken
      if (!gone.current) take(seen.uri)
    } catch (e) {
      if (gone.current) return
      setTaking(false)
      Alert.alert(t('The photo could not be taken'), (e as Error).message)
    }
  }

  return (
    <>
      {/* The room it takes: what is above it ends here. */}
      <Animated.View style={{ height: rise.interpolate({ inputRange: [0, 1], outputRange: [0, tall] }) }} />
      <View style={StyleSheet.absoluteFill} accessibilityViewIsModal onAccessibilityEscape={close}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Close the camera')} accessibilityHint={t('Your message stays as it was')} style={{ flex: 1 }} onPress={close} />
        <Animated.View style={[styles.panel, { height: tall, marginBottom: rise.interpolate({ inputRange: [0, 1], outputRange: [-tall, 0] }) }]}>
          <CameraView
            key={facing}
            ref={camera}
            style={StyleSheet.absoluteFill}
            facing={facing}
            mode="picture"
            onCameraReady={() => setReady(true)}
            // Without one at the back (some tablets), the one at the front does.
            onMountError={({ message }) => (facing === 'back' ? turn() : fail(message))}
          />
          {!ready && <View style={styles.wait}><ActivityIndicator color="#fff" /></View>}
          <View style={[styles.controls, { paddingBottom: Math.max(insets.bottom, 14) + 8 }]}>
            <View style={styles.side} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Take the photo')}
              accessibilityState={{ disabled: !ready || taking, busy: taking }}
              disabled={!ready || taking}
              hitSlop={10}
              style={({ pressed }) => [styles.shutter, { opacity: ready ? 1 : 0.5, transform: [{ scale: pressed ? 0.93 : 1 }] }]}
              onPress={() => void shoot()}
            >
              <View style={styles.button}>{taking && <ActivityIndicator color="#18181b" />}</View>
            </Pressable>
            <View style={styles.side}>
              <Pressable accessibilityRole="button" accessibilityLabel={facing === 'back' ? t('Use the front camera') : t('Use the back camera')} disabled={taking} hitSlop={10} style={({ pressed }) => [styles.turn, pressed && { opacity: 0.6 }]} onPress={() => turn()}>
                <Glyph name="turn" size={20} color="#fff" weight={2} />
              </Pressable>
            </View>
          </View>
        </Animated.View>
      </View>
    </>
  )

  function turn() {
    setReady(false)
    setFacing((was) => (was === 'back' ? 'front' : 'back'))
  }
}

const styles = StyleSheet.create({
  panel: { backgroundColor: '#000', borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: 'hidden', justifyContent: 'flex-end' },
  wait: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  side: { flex: 1, alignItems: 'flex-end' },
  // A ring apart from the button, as on the phone's own camera.
  shutter: { width: 72, height: 72, borderRadius: 36, borderWidth: 4, borderColor: '#fff', padding: 4 },
  button: { flex: 1, borderRadius: 30, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  turn: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
})
