// Questions the phone asks over a screen: one of a few choices, and a line to type. The iPhone has
// both of its own (an action sheet, a prompt); Android has neither, so there they are drawn here,
// by a host over the app's screens (app/_layout.tsx), asked in the same words.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { ActionSheetIOS, Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { t } from '@openkumi/client/i18n'
import { Glyph, type GlyphName } from './icons'
import { ANDROID } from './platform'
import { useTheme } from './theme'

export interface Choices {
  title?: string
  message?: string
  options: string[]
  /** Which of the options is to leave it. */
  cancelButtonIndex: number
  destructiveButtonIndex?: number
}

/** A choice in a menu of the bar (src/Toolbar.android.tsx), which can say more than a word. */
export interface MenuItem {
  label: string
  detail?: string
  icon?: GlyphName
  disabled?: boolean
  destructive?: boolean
  onPress?: () => void
}

type Asked =
  | { kind: 'menu'; title?: string; message?: string; items: MenuItem[]; leave?: () => void }
  | { kind: 'line'; title: string; message?: string; yes: string; initial: string; answer: (typed: string) => void }

let asked: Asked | null = null
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn))
function ask(next: Asked | null) {
  asked = next
  listeners.forEach((fn) => fn())
}

/** Asks for one of a few choices; `chosen` hears which, the one that leaves it included. */
export function chooseOne({ cancelButtonIndex, destructiveButtonIndex, ...choices }: Choices, chosen: (index: number) => void) {
  if (!ANDROID) return ActionSheetIOS.showActionSheetWithOptions({ ...choices, cancelButtonIndex, destructiveButtonIndex }, chosen)
  const items = choices.options.map((label, i) => ({ label, destructive: i === destructiveButtonIndex, onPress: () => chosen(i) }))
  ask({ kind: 'menu', title: choices.title, message: choices.message, items: items.filter((_, i) => i !== cancelButtonIndex), leave: () => chosen(cancelButtonIndex) })
}

/** Opens a menu, on Android. */
export const openMenu = (title: string | undefined, items: MenuItem[]) => ask({ kind: 'menu', title, items })

/** Asks for a line of text. `answer` hears it when the button that says `yes` is pressed, and nothing when it is left. */
export function askLine({ title, message, yes, initial = '' }: { title: string; message?: string; yes: string; initial?: string }, answer: (typed: string) => void) {
  if (ANDROID) return ask({ kind: 'line', title, message, yes, initial, answer })
  Alert.prompt(title, message, [{ text: t('Cancel'), style: 'cancel' }, { text: yes, onPress: (typed?: string) => answer(typed ?? '') }], 'plain-text', initial)
}

/** Draws what is asked, on Android. The iPhone draws its own. */
export function DialogHost() {
  const now = useSyncExternalStore(subscribe, () => asked)
  if (!ANDROID || !now) return null
  return now.kind === 'menu' ? <Menu {...now} /> : <Line {...now} />
}

function Menu({ title, message, items, leave }: Extract<Asked, { kind: 'menu' }>) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  // Closed before it is answered, since the answer may ask something else.
  const close = (then?: () => void) => (ask(null), then?.())
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => close(leave)}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Close the menu')} style={styles.dim} onPress={() => close(leave)} />
      <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: theme.raised, paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
        {!!title && <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]} numberOfLines={2}>{title}</Text>}
        {!!message && <Text style={[styles.message, { color: theme.muted }]}>{message}</Text>}
        <ScrollView style={styles.items} bounces={false}>
          {items.map((item, i) => {
            const color = item.destructive ? theme.err : theme.text
            return (
              <Pressable
                key={i}
                accessibilityRole="menuitem"
                accessibilityLabel={item.label}
                accessibilityHint={item.detail}
                accessibilityState={{ disabled: !!item.disabled }}
                disabled={item.disabled}
                android_ripple={{ color: theme.bubble }}
                style={[styles.item, item.disabled && { opacity: 0.4 }]}
                onPress={() => close(item.onPress)}
              >
                {item.icon && <Glyph name={item.icon} size={22} color={color} />}
                <View style={{ flex: 1 }}>
                  <Text style={{ color, fontSize: 16, lineHeight: 22 }}>{item.label}</Text>
                  {!!item.detail && <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>{item.detail}</Text>}
                </View>
              </Pressable>
            )
          })}
        </ScrollView>
      </View>
    </Modal>
  )
}

function Line({ title, message, yes, initial, answer }: Extract<Asked, { kind: 'line' }>) {
  const theme = useTheme()
  const [typed, setTyped] = useState(initial)
  const [field, setField] = useState<{ focus: () => void } | null>(null)
  // A field that asks for the keyboard before its window is there does not get it.
  useEffect(() => {
    if (!field) return
    const timer = setTimeout(() => field.focus(), 80)
    return () => clearTimeout(timer)
  }, [field])
  const leave = () => ask(null)
  const send = () => (ask(null), answer(typed))
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={leave}>
      <KeyboardAvoidingView behavior="padding" style={styles.middle}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Cancel')} style={[StyleSheet.absoluteFill, styles.shade]} onPress={leave} />
        <View accessibilityViewIsModal style={[styles.box, { backgroundColor: theme.raised }]}>
          <Text accessibilityRole="header" style={[styles.boxTitle, { color: theme.text }]}>{title}</Text>
          {!!message && <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{message}</Text>}
          <TextInput
            ref={setField}
            accessibilityLabel={title}
            value={typed}
            onChangeText={setTyped}
            onSubmitEditing={send}
            selectTextOnFocus
            style={[styles.field, { color: theme.text, borderColor: theme.border, backgroundColor: theme.bg }]}
          />
          <View style={styles.buttons}>
            <Pressable accessibilityRole="button" hitSlop={8} onPress={leave}><Text style={[styles.button, { color: theme.muted }]}>{t('Cancel')}</Text></Pressable>
            <Pressable accessibilityRole="button" hitSlop={8} onPress={send}><Text style={[styles.button, { color: theme.text }]}>{yes}</Text></Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  shade: { backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '80%', paddingTop: 18, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  title: { fontSize: 16, lineHeight: 22, fontWeight: '600', paddingHorizontal: 24 },
  message: { fontSize: 14, lineHeight: 20, paddingHorizontal: 24, paddingTop: 4 },
  items: { flexGrow: 0, marginTop: 8 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 52, paddingHorizontal: 24, paddingVertical: 10 },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  box: { width: '100%', maxWidth: 420, borderRadius: 24, padding: 22, gap: 12 },
  boxTitle: { fontSize: 18, lineHeight: 24, fontWeight: '600' },
  field: { minHeight: 48, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 28, paddingTop: 4 },
  button: { fontSize: 15, lineHeight: 22, fontWeight: '600' },
})
