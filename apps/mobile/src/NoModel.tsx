// What a bot's conversation shows while no model is there to answer, or the bot's own is gone: what to
// do about it, the way to the providers or to the bot's model, and the page that explains it. Nothing
// is sent meanwhile (src/sending.ts), and what was written stays in the message box.
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import type { Bot } from '@openkumi/shared'
import { t } from '@openkumi/client/i18n'
import { type ModelGone, goneWords } from '@openkumi/client/models'
import { useTextScale } from './prefs'
import { useTheme } from './theme'

/** Where setting a model up is explained. */
const GUIDE_URL = 'https://docs.openkumi.ai/setup/providers/'

/** What is said while there is no model at all: what to install. Signing in to one is done on the computer: what the phone has is how each of them stands. */
const noneWords = () => ({
  title: t('Connect a model to start chatting.'),
  how: t('On the computer running OpenKumi, install one of these and sign in to it: Claude Code, Codex, Grok, Antigravity or OpenCode. Or run a local model there with Ollama or LM Studio.'),
  action: t('Providers'),
  to: '/settings/providers' as const,
})

/** What is said while this bot's own model is gone: how to get it back, or to pick another, which opens on one that is ready. */
function goneNote(gone: ModelGone, bot: Bot) {
  const { title, fix, another } = goneWords(gone, bot.name)
  // What this thread runs on was chosen for it, so another model for the bot would not help here.
  if (gone.own) return { ...noneWords(), title, how: fix }
  return { title, how: `${fix} ${t('Or pick another model for {bot}.', { bot: bot.name })}`, action: another, to: { pathname: '/model/[botId]' as const, params: { botId: bot.id, another: '1' } } }
}

/**
 * `gone` is why the bot's own model cannot answer, when another one could. `middle` is how it stands
 * in an empty conversation, under the bot; otherwise it is a card over the message box, which leaves
 * out what to do while the keyboard is up, to leave room for what was said.
 */
export function NoModel({ bot, gone, middle = false, keyboard = false }: { bot?: Bot; gone?: ModelGone | null; middle?: boolean; keyboard?: boolean }) {
  const theme = useTheme()
  const scale = useTextScale()
  const router = useRouter()
  const align = middle ? 'center' : 'left'
  const { title, how, action, to } = gone && bot ? goneNote(gone, bot) : noneWords()
  return (
    <View style={middle ? styles.middle : [styles.card, { backgroundColor: theme.runTint }]}>
      <Text style={{ color: theme.text, fontSize: (middle ? 15 : 13.5) * scale, lineHeight: (middle ? 21 : 18) * scale, fontWeight: '600', textAlign: align }}>{title}</Text>
      {(middle || !keyboard) && (
        <Text style={{ color: middle ? theme.muted : theme.text, fontSize: 13.5 * scale, lineHeight: 19 * scale, textAlign: align }}>
          {how}
        </Text>
      )}
      <View style={[styles.ways, middle && styles.centred]}>
        <Pressable accessibilityRole="button" hitSlop={6} style={[styles.pill, { borderColor: middle ? theme.border : theme.faint }]} onPress={() => router.push(to)}>
          <Text style={{ color: theme.text, fontSize: 13.5, fontWeight: '500' }}>{action}</Text>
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
