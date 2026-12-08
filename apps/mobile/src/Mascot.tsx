// A bot's mascot on the phone: the computer's drawing (@openkumi/client/mascot), drawn by Skia from
// its SVG. Skia's SVG draws no emoji, so the emoji on the sign is text laid over it.
import { type ReactNode, useEffect, useMemo, useRef } from 'react'
import { Animated, Easing, StyleSheet, Text, View } from 'react-native'
import { Canvas, ImageSVG, Skia } from '@shopify/react-native-skia'
import type { Bot, Look } from '@openkumi/shared'
import { HEAD_SIGN, JELLY_TOP, SIGN, UNDECIDED, VIEWS, drawJelly, mascotSvg, signColors } from '@openkumi/client/mascot'
import { usePrefs } from './prefs'

interface MascotProps {
  look: Look | undefined
  emoji: string
  /** Its width. */
  size: number
  crop?: keyof typeof VIEWS
  /** Breathes, slowly. Kept for the large ones. */
  live?: boolean
}

export function Mascot({ look, emoji, size, crop = 'full', live = false }: MascotProps) {
  // A server from before bots had looks sends none.
  const shape = look ?? UNDECIDED
  const view = VIEWS[crop]
  const scale = size / view.width
  const height = view.height * scale
  const svg = useMemo(() => Skia.SVG.MakeFromString(mascotSvg(shape, emoji, { crop, bare: true })), [shape.creature, shape.color, shape.hat, shape.extra, shape.clothes, crop])
  const breath = useRef(new Animated.Value(0)).current
  // Still, when the person switched mascots moving off (Settings › Appearance).
  const motion = usePrefs().motion
  const moving = live && motion
  useEffect(() => {
    if (!moving) return
    const half = (toValue: number) => Animated.timing(breath, { toValue, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true })
    const loop = Animated.loop(Animated.sequence([half(1), half(0)]))
    loop.start()
    return () => loop.stop()
  }, [moving])
  const squish = moving ? [{ scaleX: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] }) }, { scaleY: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 0.97] }) }] : []
  const box = SIGN.size * scale * 1.5
  return (
    <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={{ width: size, height, transformOrigin: 'bottom', transform: squish }}>
      <Canvas style={{ width: size, height }}>{svg && <ImageSVG svg={svg} x={0} y={0} width={size} height={height} />}</Canvas>
      {crop === 'full' && (
        <Text
          style={[
            styles.emoji,
            { left: (SIGN.x - view.x) * scale - box / 2, top: (SIGN.y - view.y) * scale - box / 2, width: box, height: box, lineHeight: box, fontSize: SIGN.size * scale * 0.82, transform: [{ rotate: `${SIGN.angle}deg` }] },
          ]}
        >
          {emoji}
        </Text>
      )}
    </Animated.View>
  )
}

/** A jelly drop in a colour theme's colour, with a face: the theme's swatch. */
export function Jelly({ color, size }: { color: string; size: number }) {
  const svg = useMemo(() => {
    const { viewBox, body } = drawJelly(color)
    return Skia.SVG.MakeFromString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`)
  }, [color])
  const height = (size * 162) / 148
  return (
    <Canvas style={{ width: size, height }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
      {svg && <ImageSVG svg={svg} x={0} y={0} width={size} height={height} />}
    </Canvas>
  )
}

/**
 * A bot's head, where its avatar goes, holding its sign under its chin so bots that look alike tell
 * apart. The row beside it says whose it is. `sign={false}` leaves the sign out where the bot is plain.
 */
export function BotHead({ bot, size = 32, sign = true }: { bot: Pick<Bot, 'look' | 'emoji'> | undefined; size?: number; sign?: boolean }) {
  const emoji = bot?.emoji ?? '🤖'
  if (!sign) return <Mascot look={bot?.look} emoji={emoji} size={size} crop="head" />
  const s = HEAD_SIGN
  const { card, paw, pawEdge } = signColors(bot?.look ?? UNDECIDED)
  const pawSize = s.paw * size
  const pawStyle = [styles.paw, { width: pawSize, height: pawSize, top: (s.height * size - pawSize) / 2, backgroundColor: paw, borderColor: pawEdge }]
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={{ width: size, height: size, transform: [{ translateY: -s.lift * size }] }}>
      <Mascot look={bot?.look} emoji={emoji} size={size} crop="head" />
      <View
        style={[
          styles.sign,
          { width: s.width * size, height: s.height * size, left: ((1 - s.width) / 2) * size, bottom: s.bottom * size, borderRadius: s.radius * size, backgroundColor: card, transform: [{ rotate: `${s.angle}deg` }] },
        ]}
      >
        <View style={[pawStyle, { left: -pawSize / 2 }]} />
        <View style={[pawStyle, { right: -pawSize / 2 }]} />
        <Text allowFontScaling={false} style={{ fontSize: s.emoji * size }}>{emoji}</Text>
      </View>
    </View>
  )
}

/**
 * A bot's head beside a line of words, such as its name above its automations. A `BotHead`'s box is
 * the square around ears and hat, with the sign hanging below it, so words centred on it sit above
 * the bot. This box runs from the top of the jelly to the foot of the sign instead, the same for
 * every look, so the words line up with the bot; ears and hats rise above it.
 */
export function FaceHead({ bot, size }: { bot: Pick<Bot, 'look' | 'emoji'> | undefined; size: number }) {
  const s = HEAD_SIGN
  const top = ((JELLY_TOP - VIEWS.head.y) / VIEWS.head.height - s.lift) * size
  const foot = (1 - s.bottom - s.lift) * size
  return (
    <View style={{ width: size, height: foot - top }}>
      <View style={{ transform: [{ translateY: -top }] }}>
        <BotHead bot={bot} size={size} />
      </View>
    </View>
  )
}

/** Rocks what it holds from side to side, as a bot's head does while the bot is at work. */
export function Bobbing({ children }: { children: ReactNode }) {
  const swing = useRef(new Animated.Value(0)).current
  useEffect(() => {
    const half = (toValue: number) => Animated.timing(swing, { toValue, duration: 500, easing: Easing.inOut(Easing.sin), useNativeDriver: true })
    const loop = Animated.loop(Animated.sequence([half(1), half(0)]))
    loop.start()
    return () => loop.stop()
  }, [])
  const rotate = swing.interpolate({ inputRange: [0, 1], outputRange: ['-6deg', '6deg'] })
  const translateY = swing.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -2, 0] })
  return <Animated.View style={{ transform: [{ translateY }, { rotate }] }}>{children}</Animated.View>
}

/** Rocks the bot from side to side while its voice is talking, and lets it come to rest when it stops. */
export function Talking({ on, children }: { on: boolean; children: ReactNode }) {
  const swing = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (!on) {
      Animated.timing(swing, { toValue: 0, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }).start()
      return
    }
    const to = (toValue: number) => Animated.timing(swing, { toValue, duration: 430, easing: Easing.inOut(Easing.sin), useNativeDriver: true })
    const loop = Animated.loop(Animated.sequence([to(1), to(-1)]))
    loop.start()
    return () => loop.stop()
  }, [on])
  const rotate = swing.interpolate({ inputRange: [-1, 1], outputRange: ['-4deg', '4deg'] })
  return <Animated.View style={{ transformOrigin: 'bottom', transform: [{ rotate }] }}>{children}</Animated.View>
}

const styles = StyleSheet.create({
  emoji: { position: 'absolute', textAlign: 'center' },
  // The edge keeps the sign apart from a pale head or screen.
  sign: { position: 'absolute', alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(0,0,0,0.22)', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 1, shadowOffset: { width: 0, height: 1 } },
  paw: { position: 'absolute', borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
})
