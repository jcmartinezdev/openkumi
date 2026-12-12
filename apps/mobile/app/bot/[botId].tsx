// A bot's card, opened from the head or the name at the top of its conversation (src/BotTop.tsx):
// who it is and what it runs on, what to do with it (call it, open its browser, start fresh, its
// settings), and its pages. A sheet over the conversation; whatever it opens, it makes way for.
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native'
import { type Href, useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
import type { Bot } from '@openkumi/shared'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useBotId } from '@openkumi/client/bots'
import { useCalling, useVoiceChoices } from '@openkumi/client/calls'
import { api, mainThread, useStore } from '@openkumi/client/store'
import { boardName } from '@openkumi/client/dashboards'
import { ACTIVE } from '@openkumi/client/superpowers'
import { t, tx } from '@openkumi/client/i18n'
import { startCall } from '../../src/calls'
import { Glyph, type GlyphName } from '../../src/icons'
import { BotHead } from '../../src/Mascot'
import { useBotModel } from '../../src/ModelChip'
import { Count, ICON_INSET, Row, Section } from '../../src/SettingsUi'
import { type Theme, BotColors, useTheme } from '../../src/theme'

export default function BotCard() {
  const params = useLocalSearchParams<{ botId: string }>()
  // Its id may change while this is open, here or on another device: the card goes on with the bot.
  const botId = useBotId(params.botId)
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  return (
    <BotColors bot={bot}>
      <Card botId={botId} />
    </BotColors>
  )
}

function Card({ botId }: { botId: string }) {
  const theme = useTheme()
  const router = useRouter()
  const navigation = useNavigation()
  const insets = useSafeAreaInsets()
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  const thread = useStore((s) => mainThread(s.threads, botId))
  const said = useStore((s) => (thread ? (s.items[thread.id]?.length ?? 0) : 0))
  const dashboards = useStore(s => s.dashboards?.filter(d => d.botId === botId && d.status !== 'archived').length)
  const automations = useStore((s) => s.automations.filter((a) => a.botId === botId).length)
  const calls = useStore((s) => s.calls)
  const calling = useCalling()
  const voices = useVoiceChoices(bot?.voice ?? '')
  // Gone, because it was deleted elsewhere while this was open.
  if (!bot) return null
  const running = thread?.status === 'running'
  const onCall = calling.phase !== 'off' && calling.botId === bot.id

  // The card makes way for what it opens, which goes over the conversation: back from it is the conversation.
  const go = (href: Href) => {
    router.back()
    router.push(href)
  }
  const call = () => {
    router.back()
    void startCall(bot.id, { calls, calling, show: () => router.push('/call') })
  }
  const startFresh = () =>
    Alert.alert(t('Start fresh?'), t('Sets this conversation aside. The bot keeps what it learned.'), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Start fresh'),
        // Closes the card. The pop is aimed at the card itself, so it does nothing if the card was put away while the server answered.
        onPress: () =>
          api('POST', `/api/bots/${bot.id}/fresh`).then(
            () => navigation.dispatch({ type: 'POP', payload: { count: 1 }, target: navigation.getState()?.key }),
            (e) => Alert.alert(t('Could not start fresh'), (e as Error).message),
          ),
      },
    ])

  return (
    <View style={[styles.card, { paddingBottom: Math.max(insets.bottom - 14, 16) }]}>
      <View style={styles.who}>
        {/* Holding its sign, as at the top of the conversation and in the list of bots. */}
        <View style={styles.head}><BotHead bot={bot} size={84} /></View>
        <Text accessibilityRole="header" style={[styles.name, { color: theme.text }]}>{bot.name}</Text>
        <Status bot={bot} running={running} theme={theme} />
      </View>
      <View style={styles.tiles}>
        <Tile icon="handset" label={onCall ? t('Show the call') : t('Call')} theme={theme} onPress={call} />
        <Tile icon="globe" label={t('Browser')} theme={theme} onPress={() => go({ pathname: '/browser/[botId]', params: { botId: bot.id, threadId: thread?.id ?? '' } })} />
        <Tile icon="compose" label={t('Start fresh')} theme={theme} disabled={running || !said} onPress={startFresh} />
        <Tile icon="sliders" label={t('Settings')} theme={theme} onPress={() => go({ pathname: '/settings/bot/[botId]', params: { botId: bot.id } })} />
      </View>
      <Section inset={ICON_INSET}>
        <Row
          icon="bolt"
          label={t('Superpowers')}
          trailing={<Count n={bot.superpowers.length} />}
          opens
          // Opened on the ones it has, when it has any, as from its settings.
          onPress={() => go({ pathname: '/superpowers/[botId]', params: { botId: bot.id, ...(bot.superpowers.length ? { group: ACTIVE } : {}) } })}
        />
        {dashboards !== undefined && <Row icon="table" label={boardName()} trailing={<Count n={dashboards} />} opens onPress={() => go({ pathname: '/dashboards', params: { bot: bot.id } })} />}
        <Row icon="clock" label={t('Automations')} trailing={<Count n={automations} />} opens onPress={() => go({ pathname: '/automations', params: { bot: bot.id } })} />
        <Row icon="folder" label={t('Workspace')} opens onPress={() => go({ pathname: '/workspace/[botId]', params: { botId: bot.id } })} />
        <Row
          icon="speaker"
          label={t('Voice')}
          value={voices?.find(([voice]) => voice === (bot.voice ?? ''))?.[1] ?? (bot.voice || t('Usual'))}
          disabled={!voices}
          opens
          onPress={() => go({ pathname: '/settings/voice/[botId]', params: { botId: bot.id } })}
        />
      </Section>
    </View>
  )
}

/** Under the name: whether the bot is at work, or ready or cut off from what it runs on; and what that is. */
function Status({ bot, running, theme }: { bot: Bot; running: boolean; theme: Theme }) {
  const { provider, name } = useBotModel(bot)
  const state = running ? t('Working…') : provider && !provider.connected ? t('{provider} is not connected', { provider: provider.name }) : tx('a bot not at work', 'Ready')
  return <Text style={[styles.status, { color: theme.faint }]} numberOfLines={2}>{`${state} · ${name}`}</Text>
}

function Tile({ icon, label, theme, disabled, onPress }: { icon: GlyphName; label: string; theme: Theme; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      style={({ pressed }) => [styles.tile, { backgroundColor: pressed ? theme.bubble : theme.groupCard }, disabled && { opacity: 0.4 }]}
      onPress={onPress}
    >
      <Glyph name={icon} size={22} color={theme.text} weight={1.7} />
      <Text style={[styles.tileLabel, { color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: { paddingTop: 30, paddingHorizontal: 16, gap: 20 },
  who: { alignItems: 'center', gap: 4, paddingHorizontal: 16 },
  // Room for the sign, which hangs below the head's box.
  head: { marginBottom: 18 },
  name: { marginTop: 6, fontSize: 22, lineHeight: 27, fontWeight: '700', letterSpacing: -0.4, textAlign: 'center' },
  status: { fontSize: 14, lineHeight: 19, textAlign: 'center' },
  tiles: { flexDirection: 'row', gap: 8 },
  tile: { flex: 1, height: 66, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 4 },
  tileLabel: { fontSize: 12.5, fontWeight: '500' },
})
