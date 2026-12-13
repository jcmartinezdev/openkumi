import { type ReactNode, useMemo } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Canvas, ImageSVG, LinearGradient, Rect, Skia, vec } from '@shopify/react-native-skia'
import type { Bot } from '@openkumi/shared'
import { t } from '@openkumi/client/i18n'
import { useBriefing, words } from '@openkumi/client/briefing'
import { morning, type mood } from '@openkumi/client/morning'
import { Glyph } from './icons'
import { useAppearance } from './theme'

/** One skyline, drawn with the main assistant's look, on the home screen and in the full briefing. */
export function Morning({ bot, compact, children, art }: { bot?: Bot; art: ReturnType<typeof mood>; compact?: boolean; children: (color: string) => ReactNode }) {
  const dark = useAppearance() === 'dark'
  const { bg, color, svg } = useMemo(() => morning(bot?.look, dark, art), [bot?.look, dark, art.time, art.hold])
  const picture = useMemo(() => Skia.SVG.MakeFromString(svg), [svg])
  const width = compact ? 306 : 390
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
      <View style={{ padding: 16, paddingRight: compact ? 127 : 154 }}>{children(color)}</View>
    </View>
  )
}

export function BriefingLink({ bot, open }: { bot: Bot; open: () => void }) {
  const { art } = useBriefing(false)
  return (
    <Pressable accessibilityRole="button" onPress={open} style={({ pressed }) => ({ marginHorizontal: 16, marginVertical: 6, opacity: pressed ? 0.7 : 1 })}>
      <Morning bot={bot} art={art} compact>{(color) => (
        <>
          <Text style={{ color, fontSize: 19, fontWeight: '700' }}>{t('Today')}</Text>
          <View style={styles.link}>
            <Text style={{ color, fontSize: 15, flexShrink: 1 }}>{words.title}</Text>
            <Glyph name="arrow" size={16} color={color} />
          </View>
        </>
      )}</Morning>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  banner: { borderRadius: 18, overflow: 'hidden', justifyContent: 'center' },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
})
