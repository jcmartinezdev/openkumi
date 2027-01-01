// What a bot's conversation shows while no model is there to answer: what to install on the computer
// that runs OpenKumi, how its providers stand, and the page that explains it. Nothing is sent
// meanwhile (src/sending.ts), and what was written stays in the message box.
import { useEffect } from 'react'
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import { t } from '@openkumi/client/i18n'
import { api } from '@openkumi/client/store'
import { useTextScale } from './prefs'
import { useTheme } from './theme'

/** Where setting a model up is explained. */
const GUIDE_URL = 'https://docs.openkumi.ai/setup/providers/'
/** How often a model is looked for while the conversation stays in front. */
const EVERY = 15_000

/**
 * Has the server look for a model, now and then every so often, until the function it returns is
 * called. A model is installed on the computer, not here: the phone beside it may never leave this
 * screen, so coming back to it cannot be what has it looked for.
 */
export function lookForModel(): () => void {
  let looking = false
  const look = () => {
    if (looking) return
    looking = true
    api('POST', '/api/providers/check')
      .catch(() => {})
      .finally(() => (looking = false))
  }
  look()
  const every = setInterval(look, EVERY)
  return () => clearInterval(every)
}

/** Looks for a model while `wanted`: there is none, and the conversation is in front of its owner. */
export function useLookForModel(wanted: boolean) {
  useEffect(() => (wanted ? lookForModel() : undefined), [wanted])
}

/**
 * `middle` is how it stands in an empty conversation, under the bot; otherwise it is a card over the
 * message box, which leaves out what to install while the keyboard is up, to leave room for what was said.
 */
export function NoModel({ middle = false, keyboard = false }: { middle?: boolean; keyboard?: boolean }) {
  const theme = useTheme()
  const scale = useTextScale()
  const router = useRouter()
  const align = middle ? 'center' : 'left'
  return (
    <View style={middle ? styles.middle : [styles.card, { backgroundColor: theme.runTint }]}>
      <Text style={{ color: theme.text, fontSize: (middle ? 15 : 13.5) * scale, lineHeight: (middle ? 21 : 18) * scale, fontWeight: '600', textAlign: align }}>{t('Connect a model to start chatting.')}</Text>
      {(middle || !keyboard) && (
        <Text style={{ color: middle ? theme.muted : theme.text, fontSize: 13.5 * scale, lineHeight: 19 * scale, textAlign: align }}>
          {t('On the computer running OpenKumi, install one of these and sign in to it: Claude Code, Codex, Grok, Antigravity or OpenCode. Or run a local model there with Ollama or LM Studio.')}
        </Text>
      )}
      <View style={[styles.ways, middle && styles.centred]}>
        {/* Signing in to one is done on the computer: what the phone has is how each of them stands. */}
        <Pressable accessibilityRole="button" hitSlop={6} style={[styles.pill, { borderColor: middle ? theme.border : theme.faint }]} onPress={() => router.push('/settings/providers')}>
          <Text style={{ color: theme.text, fontSize: 13.5, fontWeight: '500' }}>{t('Providers')}</Text>
        </Pressable>
        <Pressable accessibilityRole="link" hitSlop={10} style={styles.guide} onPress={() => void Linking.openURL(GUIDE_URL).catch(() => {})}>
          <Text style={{ color: theme.text, fontSize: 13.5, textDecorationLine: 'underline' }}>{t('How to set one up')}</Text>
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  middle: { alignItems: 'center', gap: 8, maxWidth: 420, paddingHorizontal: 28 },
  card: { gap: 6, marginBottom: 8, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14 },
  ways: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 8, marginTop: 4 },
  centred: { justifyContent: 'center' },
  pill: { minHeight: 32, paddingHorizontal: 13, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  guide: { flexShrink: 1 },
})
