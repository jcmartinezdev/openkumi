// An artifact in the library, as on the computer: its bot's head and the one number the page leads
// with, over a chart in the bot's own colour. A page without a number says what it is about instead.
import { useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Canvas, LinearGradient, Path, vec } from '@shopify/react-native-skia'
import type { ArtifactGlance, ArtifactSummary, Bot } from '@openkumi/shared'
import { botColor, frequency, glanceChange, glanceNumber, glancePaths, mixColor, when } from '@openkumi/client/artifacts'
import { t } from '@openkumi/client/i18n'
import { BotHead } from './Mascot'
import { useTheme } from './theme'

const PAD = 17
const HEX = /^#[0-9a-f]{6}$/i

export function ArtifactTile({ page, bot, onPress }: { page: ArtifactSummary; bot?: Bot; onPress: () => void }) {
  const theme = useTheme()
  const { glance } = page
  const change = glance && glanceChange(glance)
  const status = `${page.error ? t('Refresh failed') : frequency(page.every)} · ${when(page.refreshed)}`
  const said = [page.title, bot?.name, glance ? `${glanceNumber(glance)} ${glance.label}` : page.description, change?.said, status]
  const tint = change?.tone === 'good' ? [theme.okText, theme.okTint] : change?.tone === 'bad' ? [theme.err, theme.errTint] : [theme.muted, theme.border]
  const dot = page.error ? theme.run : page.every ? theme.ok : theme.faint
  const foot = (
    <View style={styles.status}>
      <View style={[styles.dot, { backgroundColor: dot }]} />
      <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 13, flexShrink: 1 }}>{status}</Text>
    </View>
  )
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={said.filter(Boolean).join(', ')} onPress={onPress}
      style={({ pressed }) => [styles.tile, { backgroundColor: theme.groupCard, paddingBottom: glance?.series ? 0 : 16, opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={styles.top}>
        {/* The sign hangs a fifth of the head below its box; ears and hats stay inside it. */}
        <View style={{ paddingBottom: 8 }}><BotHead bot={bot} size={40} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16, fontWeight: '600' }}>{page.title}</Text>
          <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 13 }}>{bot?.name}</Text>
        </View>
      </View>
      {glance ? (
        <>
          <View style={styles.number}>
            <Text style={{ color: theme.text, fontSize: 38, fontWeight: '700', letterSpacing: -1.2, fontVariant: ['tabular-nums'] }}>{glanceNumber(glance)}</Text>
            {change && <Text style={[styles.change, { color: tint[0], backgroundColor: tint[1] }]}>{change.text}</Text>}
          </View>
          <View style={styles.line}>
            <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 14, flexShrink: 1 }}>{glance.label}</Text>
            {foot}
          </View>
          {glance.series && <Chart glance={glance} color={botColor(bot?.look)} />}
        </>
      ) : (
        <>
          <Text numberOfLines={2} style={{ color: theme.muted, fontSize: 15, lineHeight: 20, marginTop: 12, marginBottom: 10 }}>{page.description}</Text>
          {foot}
        </>
      )}
    </Pressable>
  )
}

/** The tile's chart, edge to edge along its foot. */
function Chart({ glance, color }: { glance: ArtifactGlance; color: string }) {
  const theme = useTheme()
  const [width, setWidth] = useState(0)
  const height = 64
  const paths = useMemo(() => glancePaths(glance.series!, width, height, glance.chart === 'bars', glance.recent), [glance, width])
  // A step towards the text colour, so a pale bot's line still reads on its card.
  const stroke = HEX.test(color) && HEX.test(theme.text) ? mixColor(color, theme.text, 0.22) : color
  return (
    // Bars stay inside the padding, clear of the rounded corners; a line runs edge to edge.
    <View style={{ height, marginHorizontal: glance.chart === 'bars' ? 0 : -PAD, marginTop: 12 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {paths && (
        <Canvas style={{ width, height }}>
          {paths.bars?.map((bar, i) => <Path key={i} path={bar.d} color={bar.strong ? color : color + '52'} />)}
          {paths.area && (
            <Path path={paths.area}>
              <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={[color + '6b', color + '00']} />
            </Path>
          )}
          {paths.line && <Path path={paths.line} style="stroke" strokeWidth={2} strokeJoin="round" strokeCap="round" color={stroke} />}
        </Canvas>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  tile: { paddingTop: PAD, paddingHorizontal: PAD, borderRadius: 22, overflow: 'hidden' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  number: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 10, marginTop: 12 },
  change: { fontSize: 13, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, overflow: 'hidden' },
  // The status goes under the label when both do not fit, as with large text or a longer language.
  line: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: 8, rowGap: 2, marginTop: 2 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  dot: { width: 7, height: 7, borderRadius: 4 },
})
