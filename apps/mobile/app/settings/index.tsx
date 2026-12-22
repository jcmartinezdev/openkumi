// Settings, opened from the gear on the list of bots. Laid out as T3 Code's phone app has it: the
// server this phone is paired with at the top, then a row per page. What this phone prefers is
// kept on it; the rest is kept on the server and is the same on every device, as on the computer.
import { Alert, StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import type { Bot } from '@openkumi/shared'
import { MAIL_LINE_SWITCH } from '@openkumi/client/approvals'
import { BOT_SORTS, useBotOrder } from '@openkumi/client/bots'
import { saveSettings, useStore } from '@openkumi/client/store'
import { setDisplayName, useHasChannels, useMe, usePeople } from '@openkumi/client/channels'
import { t, tx } from '@openkumi/client/i18n'
import { Glyph } from '../../src/icons'
import { useBotModel } from '../../src/ModelChip'
import { THEME_LABEL, usePrefs } from '../../src/prefs'
import { useServerStatus, useSession } from '../../src/session'
import { Avatar, Field, ICON_INSET, Row, Section, SettingsPage, SwitchRow, Tag } from '../../src/SettingsUi'
import { useUpdateOffered } from '../../src/serverUpdate'
import { useTheme } from '../../src/theme'

export default function Settings() {
  const theme = useTheme()
  const router = useRouter()
  const { server } = useSession()
  const status = useServerStatus()
  // A newer OpenKumi for the server, waiting to be asked for on its page.
  const updateOffered = useUpdateOffered()
  const prefs = usePrefs()
  const loaded = useStore((s) => s.loaded)
  const bots = useStore((s) => s.bots)
  const providers = useStore((s) => s.providers)
  const automations = useStore((s) => s.automations)
  const version = useStore((s) => s.about.version)
  const botMessages = useStore((s) => s.settings.botMessages)
  // Missing from an older server, which still keeps a line for each mailbox of each bot.
  const mailSignature = useStore((s) => s.settings.mailSignature)
  const telemetry = useStore((s) => s.settings.telemetry)
  const connected = providers.filter((p) => p.connected && p.enabled !== false).length
  const name = server?.name ?? t('the server')
  const people = usePeople()
  const me = useMe()
  const hasChannels = useHasChannels()
  const display = people.find((p) => p.name === me)?.display ?? ''
  // How the first screen lists the bots: a choice once there is more than one, on a server that keeps it.
  const order = useBotOrder()

  return (
    <SettingsPage title={t('Settings')}>
      <Section inset={68}>
        <Row
          leading={
            <View style={[styles.server, { backgroundColor: theme.bubble }]}>
              <Glyph name="monitor" size={22} color={theme.text} weight={1.7} />
              <View style={[styles.dot, { backgroundColor: status.ok ? theme.ok : theme.run, borderColor: theme.groupCard }]} />
            </View>
          }
          label={name}
          detail={status.text}
          trailing={updateOffered && <Tag tone="fresh">{t('Update')}</Tag>}
          opens
          onPress={() => router.push('/settings/server')}
        />
      </Section>

      {/* You on this phone: how it looks, and the name the others on the computer see you by in channels. */}
      <Section title={t('This phone')} inset={ICON_INSET} footer={loaded && hasChannels && !!me ? t('Your name is how the others on this computer see you in channels. Empty goes back to “{me}”.', { me }) : undefined}>
        <Row icon="sun" label={t('Appearance')} value={THEME_LABEL[prefs.theme]} opens onPress={() => router.push('/settings/appearance')} />
        {loaded && hasChannels && !!me && (
          <Field label={t('Your name')} lineInset={16} value={display} placeholder={me} maxLength={40} autoCapitalize="words" onCommit={(given) => void setDisplayName(given).catch((e) => Alert.alert(t('Not saved'), (e as Error).message))} />
        )}
      </Section>

      {loaded && (
        <Section
          title={t('Bots')}
          inset={60}
          footer={bots.length ? t('A bot can write into another bot’s conversation, to pass it work or ask it for something. You see the message in both.') : t('There are no bots on this server yet. Create one in the app on your computer, or ask a bot to make one.')}
        >
          {bots.map((bot, i) => <BotRow key={bot.id} bot={bot} main={i === 0 && bots.length > 1} />)}
          {order.choosable && bots.length > 1 && <Row label={t('Order of the bots')} lineInset={16} value={BOT_SORTS.find(([sort]) => sort === order.sort)?.[1]} opens onPress={() => router.push('/settings/order')} />}
          {bots.length > 0 && <SwitchRow label={t('Bots can message each other')} lineInset={16} value={botMessages} onChange={(on) => void saveSettings({ botMessages: on }).catch((e) => Alert.alert(t('Not saved'), (e as Error).message))} />}
        </Section>
      )}

      {loaded && mailSignature !== undefined && (
        <Section title={MAIL_LINE_SWITCH.section} footer={mailSignature === false ? MAIL_LINE_SWITCH.off : MAIL_LINE_SWITCH.on}>
          <SwitchRow
            label={MAIL_LINE_SWITCH.name}
            value={mailSignature !== false}
            onChange={(on) => void saveSettings({ mailSignature: on }).catch((e) => Alert.alert(t('Not saved'), (e as Error).message))}
          />
        </Section>
      )}

      {loaded && (
        <Section title={t('On {name}', { name })} inset={ICON_INSET} footer={t('Kept on the computer that runs your bots, and the same on every device.')}>
          <Row icon="cpu" label={t('Providers')} value={t('{count} connected', { count: connected })} opens onPress={() => router.push('/settings/providers')} />
          <Row icon="sliders" label={t('New bots')} opens onPress={() => router.push('/settings/new-bots')} />
          <Row icon="clock" label={t('Automations')} value={automations.length ? String(automations.length) : tx('no automations', 'None')} opens onPress={() => router.push('/automations')} />
          <Row icon="chart" label={t('Stats')} opens onPress={() => router.push('/settings/stats')} />
          <Row icon="eye" label={t('Privacy')} value={telemetry === true ? t('Sends usage') : telemetry === false ? t('Sends nothing') : undefined} opens onPress={() => router.push('/settings/privacy')} />
        </Section>
      )}

      <Section inset={ICON_INSET}>
        <Row icon="info" label={t('About')} value={version ? `OpenKumi ${version}` : undefined} opens onPress={() => router.push('/settings/about')} />
      </Section>
    </SettingsPage>
  )
}

function BotRow({ bot, main }: { bot: Bot; main: boolean }) {
  const router = useRouter()
  const { name, effort } = useBotModel(bot)
  return (
    <Row
      leading={<Avatar bot={bot} />}
      label={bot.name}
      detail={[main && t('Main assistant'), name, effort].filter(Boolean).join(' · ')}
      opens
      onPress={() => router.push({ pathname: '/settings/bot/[botId]', params: { botId: bot.id } })}
    />
  )
}

const styles = StyleSheet.create({
  server: { width: 40, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', right: -2, bottom: -2, width: 13, height: 13, borderRadius: 7, borderWidth: 2.5 },
})
