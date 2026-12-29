// The bar at the top of a screen, on Android: the same parts as the iPhone's (src/Toolbar.tsx),
// written the same way, drawn with the app's own icons. Expo Router's for Android takes neither the
// iPhone's icon names nor a button that is only a word, and would leave those buttons out.
import { Children, Fragment, type ReactElement, type ReactNode, isValidElement, useLayoutEffect } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Stack, useNavigation } from 'expo-router'
import { type MenuItem, openMenu } from './dialogs'
import { Glyph, type GlyphName } from './icons'
import { useTheme } from './theme'

/** The app's own icon for each of the iPhone's that a screen names. */
const ICONS: Record<string, GlyphName> = {
  'arrow.clockwise': 'reload',
  'clock.arrow.circlepath': 'history',
  dice: 'dice',
  ellipsis: 'moreUp',
  folder: 'folder',
  gearshape: 'gear',
  globe: 'globe',
  'person.2': 'people',
  phone: 'handset',
  'phone.fill': 'handset',
  plus: 'plus',
  'slider.horizontal.3': 'sliders',
  sparkles: 'sparkles',
  'square.and.arrow.down': 'save',
  'square.and.arrow.up': 'share',
  'square.and.pencil': 'compose',
  tablecells: 'table',
  trash: 'trash',
}
const iconOf = (icon: unknown): GlyphName | undefined => (typeof icon === 'string' ? ICONS[icon] : undefined)

interface ButtonProps {
  icon?: string
  accessibilityLabel?: string
  /** `done` is what the screen is for: saving it. */
  variant?: string
  disabled?: boolean
  onPress?: () => void
  children?: ReactNode
}

function Button({ icon, accessibilityLabel, variant, disabled, onPress, children }: ButtonProps) {
  const theme = useTheme()
  const glyph = iconOf(icon)
  const word = typeof children === 'string' ? children : undefined
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? word}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ color: theme.bubble, borderless: true, radius: 24 }}
      style={[glyph ? styles.icon : styles.word, disabled && { opacity: 0.4 }]}
    >
      {glyph ? <Glyph name={glyph} size={23} color={theme.text} filled={icon === 'phone.fill'} /> : <Text style={{ color: theme.text, fontSize: 16, fontWeight: variant === 'done' ? '700' : '500' }}>{children}</Text>}
    </Pressable>
  )
}

/** Never drawn itself: the menu it is in reads what it says. */
function MenuAction(_: { icon?: string; subtitle?: string; disabled?: boolean; destructive?: boolean; onPress?: () => void; children?: ReactNode }) {
  return null
}
/** Never drawn itself: the name of the menu it is in. */
function Label(_: { children?: ReactNode }) {
  return null
}

/** What is in a menu, looking into the fragments a screen may hand over. */
const flat = (nodes: ReactNode): ReactElement<any>[] => Children.toArray(nodes).flatMap((node) => (!isValidElement<{ children?: ReactNode }>(node) ? [] : node.type === Fragment ? flat(node.props.children) : [node]))

function Menu({ icon, accessibilityLabel, children }: { icon?: string; accessibilityLabel?: string; children?: ReactNode }) {
  const parts = flat(children)
  const items: MenuItem[] = parts
    .filter((part) => part.type === MenuAction)
    .map(({ props }) => ({ label: Children.toArray(props.children).join(''), detail: props.subtitle || undefined, icon: iconOf(props.icon), disabled: props.disabled, destructive: props.destructive, onPress: props.onPress }))
  return <Button icon={icon} accessibilityLabel={accessibilityLabel} onPress={() => openMenu(undefined, items)} />
}

/** Something of the screen's own in the bar. */
function Own({ children }: { hidesSharedBackground?: boolean; children?: ReactNode }) {
  return <>{children}</>
}

function Bar({ placement, children }: { placement: 'left' | 'right'; children?: ReactNode }) {
  const navigation = useNavigation()
  // What a screen says of its bar stays when the part that said it goes: buttons drawn only at times are taken out here.
  useLayoutEffect(() => (placement === 'right' ? () => navigation.setOptions({ headerRight: undefined }) : undefined), [navigation, placement])
  // On the left is a title of ours, which goes where Android's own is: beside the back button.
  if (placement === 'left') return <Stack.Screen options={{ headerTitle: () => <>{children}</>, headerTitleAlign: 'left' }} />
  return <Stack.Screen options={{ headerRight: () => <View style={styles.right}>{children}</View> }} />
}

export const Toolbar = Object.assign(Bar, { Button, Menu, MenuAction, Label, View: Own })

const styles = StyleSheet.create({
  right: { flexDirection: 'row', alignItems: 'center', marginRight: -8 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  word: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' },
})
