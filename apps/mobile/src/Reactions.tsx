// Emoji on messages (see @openkumi/client/reactions): the bot's on its owner's messages, tucked on
// their corner, and the owner's on the bot's replies, under each beside Copy. A reply is never
// pressable itself (that would stop its tables and code from scrolling), so the emoji to pick from
// open from a button under it.
import { type ReactNode, createContext, useContext, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import { QUICK_REACTIONS, useReaction } from '@openkumi/client/reactions'
import { t } from '@openkumi/client/i18n'
import type { Theme } from './theme'

/** The conversation shown, and whether its owner can react in it (an earlier conversation, or an older server, only shows what stands). */
export const Reacting = createContext<{ threadId: string; can: boolean }>({ threadId: '', can: false })

/** What the bot put on a message of its owner's, on the corner of the bubble it is placed in. */
export function BotReaction({ emoji, name, theme }: { emoji: string; name: string; theme: Theme }) {
  return (
    <View accessible accessibilityLabel={t('{name} reacted with {emoji}', { name, emoji })} pointerEvents="none" style={[styles.badge, { backgroundColor: theme.raised, borderColor: theme.border }]}>
      <Text style={styles.badgeEmoji}>{emoji}</Text>
    </View>
  )
}

/**
 * The line under a reply: the owner's emoji on it, which takes it off when pressed, then
 * `children` (Copy) and React, which opens the emoji to pick from under the line.
 */
export function ReplyFoot({ id, reaction, theme, children, after }: { id: number; reaction: string | undefined; theme: Theme; children: ReactNode; /** What else can be done with the reply, after React. */ after?: ReactNode }) {
  const { threadId, can } = useContext(Reacting)
  const { emoji, react } = useReaction(threadId, id, reaction)
  const [picking, setPicking] = useState(false)
  const pick = (one: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    react(one)
    setPicking(false)
  }
  return (
    <View style={styles.foot}>
      {/* An emoji is taller than a word: the line keeps clear of the reply above it. */}
      <View style={[styles.line, !!emoji && styles.lineWithChip]}>
        {!!emoji && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Your reaction: {emoji}', { emoji })}
            accessibilityHint={can ? t('Takes it off') : undefined}
            disabled={!can}
            hitSlop={6}
            onPress={() => pick(emoji)}
            style={[styles.chip, { borderColor: theme.fresh, backgroundColor: theme.freshTint }]}
          >
            <Text style={styles.chipEmoji}>{emoji}</Text>
          </Pressable>
        )}
        {children}
        {can && (
          <Pressable accessibilityRole="button" accessibilityLabel={t('React')} accessibilityState={{ expanded: picking }} hitSlop={10} style={styles.react} onPress={() => setPicking(!picking)}>
            <Text style={{ color: picking ? theme.text : theme.faint, fontSize: 13 }}>{t('React')}</Text>
          </Pressable>
        )}
        {after}
      </View>
      {picking && (
        <View accessibilityRole="menu" style={[styles.strip, { backgroundColor: theme.raised, borderColor: theme.border }]}>
          {QUICK_REACTIONS.map((one) => (
            <Pressable
              key={one}
              accessibilityRole="button"
              accessibilityLabel={one}
              accessibilityState={{ selected: one === emoji }}
              onPress={() => pick(one)}
              style={({ pressed }) => [styles.one, (pressed || one === emoji) && { backgroundColor: one === emoji ? theme.freshTint : theme.bubble }]}
            >
              <Text style={styles.oneEmoji}>{one}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute', left: 8, bottom: -18, minWidth: 28, height: 26, paddingHorizontal: 5, borderRadius: 13,
    borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 4, shadowOffset: { width: 0, height: 1 },
  },
  badgeEmoji: { fontSize: 14, lineHeight: 18 },
  foot: { marginTop: -4, gap: 8 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  lineWithChip: { marginTop: 8 },
  chip: { height: 28, minWidth: 40, paddingHorizontal: 9, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginRight: -4 },
  chipEmoji: { fontSize: 15, lineHeight: 19 },
  react: { paddingVertical: 2 },
  strip: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', maxWidth: 360, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 26, borderWidth: StyleSheet.hairlineWidth },
  one: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  oneEmoji: { fontSize: 24, lineHeight: 30 },
})
