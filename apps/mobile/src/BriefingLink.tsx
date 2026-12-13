import { type ReactNode, useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import { Canvas, ImageSVG, LinearGradient, Rect, Skia, vec } from '@shopify/react-native-skia'
import type { Bot } from '@openkumi/shared'
import { morning, type mood } from '@openkumi/client/morning'
import { useAppearance } from './theme'

/** One skyline, drawn with the main assistant's look, at the top of Today. */
export function Morning({ bot, children, art }: { bot?: Bot; art: ReturnType<typeof mood>; children: (color: string) => ReactNode }) {
  const dark = useAppearance() === 'dark'
  const { bg, color, svg } = useMemo(() => morning(bot?.look, dark, art), [bot?.look, dark, art.time, art.hold])
  const picture = useMemo(() => Skia.SVG.MakeFromString(svg), [svg])
  const width = 390
  const height = width * 142 / 520
  return (
    <View style={[styles.banner, { backgroundColor: bg, minHeight: height }]}>
      <View accessibilityElementsHidden pointerEvents="none" style={{ position: 'absolute', right: -8, bottom: 0 }}>
        <Canvas style={{ width, height }}>
          {picture && <ImageSVG svg={picture} x={0} y={0} width={width} height={height} />}
          {/* Larger type can lift the greeting above the skyline. Fade the sky into the extra space. */}
          <Rect x={0} y={0} width={width} height={20}>
            <LinearGradient start={vec(0, 0)} end={vec(0, 20)} colors={[bg, bg + '00']} />
          </Rect>
        </Canvas>
      </View>
      <View style={{ padding: 16, paddingRight: 154 }}>{children(color)}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  banner: { borderRadius: 18, overflow: 'hidden', justifyContent: 'center' },
})
