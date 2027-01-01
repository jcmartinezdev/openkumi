// Says over a screen that what it shows may be behind: while the phone connects to the server
// again, and while it catches up on what changed meanwhile (see @openkumi/client/sync). A strip
// across the top of the list of bots; over a chat, a pill that floats, so the conversation under it
// does not move when it comes and goes. Once it was tried a few times it no longer says that it is
// connecting, though it goes on trying: the computer cannot be reached, and the list says how many
// messages wait for that (src/NotSent.tsx).
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { SYNC_WORDS, type Sync } from '@openkumi/client/sync'
import { useStore } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { useSession } from './session'
import { useTheme } from './theme'

/** How far down a chat the pill reaches, for what floats beside it to keep clear of it. */
export const PILL_ROOM = 8 + 30

/** After so many tries it is said that the computer cannot be reached. */
const TRIES = 2

export function SyncNote({ sync, notSent = 0, floating = false }: { sync: Sync | null; /** For the list: how many messages wait on this phone. */ notSent?: number; floating?: boolean }) {
  const theme = useTheme()
  const starting = useStore((s) => s.serverStarting)
  const failures = useStore((s) => s.failures)
  const { server } = useSession()
  if (!sync) return null
  const away = sync === 'reconnecting' && !starting && failures >= TRIES
  const how =
    // Away because it was told from here to start its new version: that is why.
    sync === 'reconnecting' && starting ? t('Starting OpenKumi {version}…', { version: String(starting.version) })
    : !away ? SYNC_WORDS[sync]
    : floating || !server ? t('Can’t reach your computer')
    : t('Can’t reach {name}', { name: server.name })
  const word = notSent && sync === 'reconnecting' ? t('{how} · {count, plural, one {# message not sent yet} other {# messages not sent yet}}', { how, count: notSent }) : how
  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityRole="text"
      accessibilityLabel={word}
      accessibilityLiveRegion="polite"
      style={floating ? [styles.pill, { backgroundColor: theme.raised, borderColor: theme.border }] : [styles.strip, { backgroundColor: theme.side }]}
    >
      {!away && <ActivityIndicator size="small" color={theme.muted} style={styles.spinner} />}
      <Text style={[styles.word, { color: theme.muted }, away && floating && styles.alone]} numberOfLines={1}>{word}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  strip: { height: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  pill: {
    position: 'absolute', top: 8, alignSelf: 'center', zIndex: 2, height: 30, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 8, paddingRight: 13,
    borderRadius: 15, borderWidth: StyleSheet.hairlineWidth, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 },
  },
  // The small spinner is 20 points across; a little smaller sits better beside 13-point words.
  spinner: { transform: [{ scale: 0.75 }] },
  word: { flexShrink: 1, fontSize: 13, fontWeight: '500' },
  // Without the spinner the pill is as far from its words on both sides.
  alone: { marginLeft: 5 },
})
