// The top of a bot's own conversation, as Messages has the person you write to: the bot's head in
// the middle of the bar, and its name in a small capsule under it. Either opens the bot's card
// (app/bot/[botId].tsx), with what there is to do with the bot. The bar keeps one button a side
// (back, and call), so the name never has to share the bar with buttons, however long it is.
// The bar is see-through and the conversation runs under it: the buttons, the head and the name
// float over it, on a fade in the page's colour (TopFade).
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Bot } from '@openkumi/shared'
import { t } from '@openkumi/client/i18n'
import { Glyph } from './icons'
import { Bobbing, BotHead } from './Mascot'
import { usePrefs } from './prefs'
import { useTheme } from './theme'

/** How wide the head is: with the sign under its chin it is as tall as the bar, 44. */
const HEAD = 36

/** The bot's head holding its sign, as in the list of bots, for the middle of the bar. While the bot works it bobs, as in the chat, and wears a typing bubble. */
export function BarHead({ bot, working, onPress }: { bot: Pick<Bot, 'name' | 'look' | 'emoji'>; working: boolean; onPress: () => void }) {
  const theme = useTheme()
  // Still when the person switched mascots moving off (Settings › Appearance); the bubble says it all the same.
  const moving = usePrefs().motion
  const head = <BotHead bot={bot} size={HEAD} />
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={working ? t('{name}, working', { name: bot.name }) : bot.name}
      accessibilityHint={t('Shows what you can do with {name}', { name: bot.name })}
      hitSlop={{ top: 2, bottom: 2, left: 16, right: 16 }}
      style={({ pressed }) => [styles.head, pressed && { opacity: 0.6 }]}
      onPress={onPress}
    >
      {working && moving ? <Bobbing>{head}</Bobbing> : head}
      {working && (
        <View style={[styles.typing, { backgroundColor: theme.bubble, borderColor: theme.bg }]}>
          <View style={[styles.dot, { backgroundColor: theme.faint }]} />
          <View style={[styles.dot, { backgroundColor: theme.faint, opacity: 0.7 }]} />
          <View style={[styles.dot, { backgroundColor: theme.faint, opacity: 0.45 }]} />
        </View>
      )}
    </Pressable>
  )
}

/** How much room the name takes under the bar, until it has been measured: more with larger text. */
export const NAME_ROOM = 32

/** The bot's name in a capsule, floating under the bar (`top`, where the bar ends), opening the same card as the head. `onHeight`: the room it takes. */
export function NamePill({ name, top, onHeight, onPress }: { name: string; top: number; onHeight: (height: number) => void; onPress: () => void }) {
  const theme = useTheme()
  return (
    // The head in the bar is the button a screen reader finds; this is the same button again.
    // Only the capsule is a button: beside it, a touch reaches the conversation under it.
    <View
      pointerEvents="box-none"
      style={[styles.row, { top }]}
      onLayout={(e) => onHeight(Math.ceil(e.nativeEvent.layout.height))}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Pressable
        hitSlop={{ top: 4, bottom: 6, left: 8, right: 8 }}
        style={({ pressed }) => [styles.pill, { backgroundColor: pressed ? theme.bubble : theme.raised, borderColor: theme.border }]}
        onPress={onPress}
      >
        <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>{name}</Text>
        <Glyph name="chevron" size={11} color={theme.faint} weight={2.4} />
      </Pressable>
    </View>
  )
}

/** How far past the name the conversation takes to come up in full. */
const FADE = 22

/** The page's colour at `alpha` (0–1), for a theme's background, which is always "#rrggbb". */
const thinned = (color: string, alpha: number) => (/^#[0-9a-f]{6}$/i.test(color) ? color + Math.round(alpha * 255).toString(16).padStart(2, '0') : color)

/**
 * Over the top of the conversation, under the bar and the name (`bar`: where the bar ends; `clear`:
 * where the name ends): the page's colour, strong behind the clock and thinning to nothing just past
 * the name, so what scrolls up shows through faintly behind the buttons and the head, and is read
 * in full only once clear of them.
 */
export function TopFade({ bar, clear }: { bar: number; clear: number }) {
  const theme = useTheme()
  const { top } = useSafeAreaInsets()
  const height = clear + FADE
  const stop = (alpha: number, y: number) => `${thinned(theme.bg, alpha)} ${((y / height) * 100).toFixed(1)}%`
  const gradient = `linear-gradient(to bottom, ${[stop(1, 0), stop(0.96, top), stop(0.86, bar), stop(0.5, clear), stop(0, height)].join(', ')})`
  return <View pointerEvents="none" style={[styles.fade, { height, backgroundImage: gradient }]} />
}

const styles = StyleSheet.create({
  fade: { position: 'absolute', top: 0, left: 0, right: 0 },
  head: { width: HEAD, height: 44, alignItems: 'center', paddingTop: 2 },
  // Beside the sign, clear of the face.
  typing: { position: 'absolute', right: -25, top: 24, flexDirection: 'row', gap: 2.5, paddingHorizontal: 6, paddingVertical: 4.5, borderRadius: 9, borderWidth: 2 },
  dot: { width: 4.5, height: 4.5, borderRadius: 2.25 },
  row: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 64, paddingBottom: 6 },
  pill: {
    maxWidth: '100%',
    // Taller with larger text, rather than cutting the name.
    minHeight: 26,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingLeft: 12,
    paddingRight: 9,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  name: { flexShrink: 1, fontSize: 13, fontWeight: '600', letterSpacing: -0.1 },
})
