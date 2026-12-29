// The menu a held row opens, as the iPhone's own do: the row lifted where it was, over the dimmed
// screen, with the menu under it, or over it when there is no room below. A tap anywhere else
// closes it. The row is drawn again here, so the list under it stays as it is.
import { type ReactNode, useState } from 'react'
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { t } from '@openkumi/client/i18n'
import { Glyph, type GlyphName } from './icons'
import { useAppearance, useTheme } from './theme'

export interface HeldItem {
  label: string
  /** Under the label, in fainter type: what it does, or why it cannot be done. */
  detail?: string
  icon: GlyphName
  disabled?: boolean
  onPress: () => void
}

/** Where the held row is in the window. */
export interface HeldFrame {
  x: number
  y: number
  width: number
  height: number
}

const GAP = 8
const WIDTH = 270
/** How far in from the row's own edges the lifted row is drawn, so its corners show. */
const INSET = 8
/** The same, for a row drawn there that has margins of its own to keep to (one of Today's automations). */
export const HELD_INSET = INSET

export function HeldMenu({ frame, label, row, items, close }: { frame: HeldFrame; label: string; row: ReactNode; items: HeldItem[]; close: () => void }) {
  const theme = useTheme()
  const dark = useAppearance() === 'dark'
  const window = useWindowDimensions()
  const insets = useSafeAreaInsets()
  // Its height once drawn; until then a guess, which is near enough to choose above or below.
  const [tall, setTall] = useState(items.length * 58)
  const below = frame.y + frame.height + GAP + tall <= window.height - insets.bottom - GAP
  const top = below ? frame.y + frame.height + GAP : Math.max(insets.top + GAP, frame.y - GAP - tall)
  const left = Math.min(frame.x + INSET, window.width - WIDTH - INSET)
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={close} supportedOrientations={['portrait', 'landscape']}>
      {/* VoiceOver closes it with its escape gesture too. */}
      <View style={StyleSheet.absoluteFill} accessibilityViewIsModal onAccessibilityEscape={close}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Close the menu')}
          // VoiceOver would otherwise tap the middle of the screen, where the menu can be.
          onAccessibilityTap={close}
          style={[StyleSheet.absoluteFill, { backgroundColor: dark ? 'rgba(0,0,0,0.55)' : 'rgba(0,0,0,0.2)' }]}
          onPress={close}
        />
        {/* The row is shown, not read: the menu says whose it is. */}
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.row, { top: frame.y, left: frame.x + INSET, width: frame.width - 2 * INSET, height: frame.height, backgroundColor: theme.raised }]}>
          {/* What is in it stays where it was in the list. */}
          <View style={{ marginHorizontal: -INSET }}>{row}</View>
        </View>
        <View
          accessibilityRole="menu"
          accessibilityLabel={label}
          onLayout={(e) => setTall(e.nativeEvent.layout.height)}
          style={[styles.menu, { top, left }]}
        >
          {/* Its corners cut what is in it; the shadow is the box's around it, which nothing cuts. */}
          <View style={[styles.inside, { backgroundColor: theme.raised, borderColor: theme.border }]}>
          {items.map((item, i) => (
            <Pressable
              key={item.label}
              accessibilityRole="menuitem"
              accessibilityLabel={item.label}
              accessibilityHint={item.detail}
              accessibilityState={{ disabled: !!item.disabled }}
              disabled={item.disabled}
              style={({ pressed }) => [styles.item, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }, pressed && { backgroundColor: theme.bubble }, item.disabled && { opacity: 0.4 }]}
              onPress={() => (close(), item.onPress())}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.text }]}>{item.label}</Text>
                {!!item.detail && <Text style={[styles.detail, { color: theme.muted }]}>{item.detail}</Text>}
              </View>
              <Glyph name={item.icon} size={20} color={theme.text} weight={1.8} />
            </Pressable>
          ))}
          </View>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  row: { position: 'absolute', borderRadius: 14, shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
  menu: { position: 'absolute', width: WIDTH, borderRadius: 14, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 20, shadowOffset: { width: 0, height: 8 } },
  inside: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  label: { fontSize: 17, lineHeight: 22 },
  detail: { fontSize: 13, lineHeight: 17, marginTop: 1 },
})
