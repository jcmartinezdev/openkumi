// Work a bot has OpenKumi follow in an app (a T3 Code thread), in the conversation: a card that
// says where it stands as it goes, from which the owner can stop following it.
import { useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import type { Follow, FollowState } from '@openkumi/shared'
import { shortWhen } from '@openkumi/client/actionCards'
import { usePowerIcon } from '@openkumi/client/approvals'
import { followAbout, followLine, followMark, stillFollowed, stopFollowingPath } from '@openkumi/client/follows'
import { api } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { Glyph, type GlyphName, SuperpowerIcon } from './icons'
import type { Theme } from './theme'

const MARK_GLYPH: Partial<Record<FollowState, GlyphName>> = { needs_you: 'bell', done: 'check', failed: 'warn', interrupted: 'x', unfollowed: 'x', lost: 'warn' }

/** The card of work a bot follows: what it is and in which app, where it stands, and, while it is followed, a way to stop. */
export function FollowCard({ at, follow, botId, theme, scale }: { at: number; follow: Follow; botId: string; theme: Theme; scale: number }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const icon = usePowerIcon(follow.power)
  const mark = followMark(follow)
  const going = stillFollowed(follow.state)
  const about = followAbout(follow)
  const [color, backgroundColor] = {
    running: [theme.runText, theme.runTint],
    later: [theme.freshText, theme.freshTint],
    allowed: [theme.okText, theme.okTint],
    declined: [theme.muted, theme.bubble],
    failed: [theme.err, theme.errTint],
  }[mark.tone]
  const glyph = MARK_GLYPH[follow.state]
  const stop = () => {
    setBusy(true)
    setError('')
    api('POST', stopFollowingPath(botId, follow.id)).catch((e: Error) => (setError(e.message), setBusy(false)))
  }
  const words = { color: theme.muted, fontSize: 13 * scale, lineHeight: 18 * scale }
  const faded = follow.state === 'unfollowed' || follow.state === 'interrupted'
  return (
    <View accessibilityLabel={`${follow.powerName}: ${mark.word}, ${follow.title}`} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <View style={[styles.head, { backgroundColor: theme.side, borderBottomColor: theme.border }]}>
        <SuperpowerIcon power={{ icon, name: follow.powerName }} size={20} />
        <Text style={{ flexShrink: 1, color: theme.text, fontSize: 13.5 * scale, fontWeight: '600' }} numberOfLines={1}>{follow.powerName}</Text>
        <View style={{ flex: 1 }} />
        <View style={[styles.pill, { backgroundColor }]}>
          {glyph ? <Glyph name={glyph} size={12} color={color} weight={2.2} /> : <ActivityIndicator size="small" color={color} style={styles.turning} />}
          <Text style={{ flexShrink: 1, color, fontSize: 12.5, fontWeight: '600' }} numberOfLines={1}>{mark.word}</Text>
        </View>
        <Text style={{ color: theme.faint, fontSize: 12, fontVariant: ['tabular-nums'] }}>{shortWhen(at)}</Text>
      </View>
      <View style={[styles.body, { opacity: faded ? 0.62 : 1 }]}>
        <Text selectable style={{ color: theme.text, fontSize: 14.5 * scale, lineHeight: 19 * scale, fontWeight: '600' }} numberOfLines={3}>{follow.title}</Text>
        <Text style={words}>{followLine(follow)}</Text>
        {!!about && <Text style={[words, { color: follow.state === 'lost' || follow.state === 'failed' ? theme.err : theme.muted }]}>{about}</Text>}
        {!!error && <Text style={[words, { color: theme.err }]}>{error}</Text>}
      </View>
      {going && (
        <View style={[styles.foot, { borderTopColor: theme.border }]}>
          {/* The computer follows it, not the phone. */}
          <Text style={{ flex: 1, color: theme.faint, fontSize: 12.5 * scale, lineHeight: 17 * scale }}>{t('Followed from your computer. No model runs while it waits.')}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            hitSlop={6}
            onPress={stop}
            style={({ pressed }) => [styles.small, { borderColor: theme.border, opacity: busy ? 0.4 : pressed ? 0.6 : 1 }]}
          >
            <Text style={{ color: theme.text, fontSize: 13, fontWeight: '500' }} numberOfLines={1}>{t('Stop following')}</Text>
          </Pressable>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { marginVertical: 4, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12, paddingRight: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  pill: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 4, height: 24, paddingLeft: 7, paddingRight: 9, borderRadius: 12 },
  turning: { width: 12, height: 12, transform: [{ scale: 0.6 }] },
  body: { gap: 4, paddingHorizontal: 12, paddingVertical: 11 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 9, borderTopWidth: StyleSheet.hairlineWidth },
  small: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 30, paddingHorizontal: 11, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth },
})
