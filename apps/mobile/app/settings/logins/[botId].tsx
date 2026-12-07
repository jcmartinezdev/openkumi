// A bot's logins: the sign-ins it keeps for the sites it uses, each opening to its details, and a
// way to add one. Opened from Logins on the bot's settings.
import { ActivityIndicator } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useBotId } from '@openkumi/client/bots'
import { useStore } from '@openkumi/client/store'
import { NEW_LOGIN, howLogins, loginsOf, siteName, useSecrets } from '@openkumi/client/secrets'
import { t, tx } from '@openkumi/client/i18n'
import { ICON_INSET, Row, Section, SettingsPage } from '../../../src/SettingsUi'
import { useTheme } from '../../../src/theme'

export default function Logins() {
  const theme = useTheme()
  const router = useRouter()
  const params = useLocalSearchParams<{ botId: string }>()
  const botId = useBotId(params.botId)
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  const { data: vault, error, loading } = useSecrets(botId)
  const logins = vault && loginsOf(vault.secrets)
  // Still on its way, or asked for again (after a reconnect or a change): an empty list from before is not said to be empty now.
  const waiting = !error && (!vault || loading)
  if (!bot) return null
  return (
    <SettingsPage title={t('Logins')} subtitle={bot.name}>
      <Section inset={ICON_INSET} footer={error ? t('Its logins could not be fetched: {error}', { error }) : t('{how} You can also sign in yourself in its browser, and say yes when you are asked whether to save it.', { how: howLogins(bot.name) })}>
        {logins?.map((login) => (
          <Row
            key={login.name}
            icon="key"
            label={siteName(login.sites[0])}
            detail={login.problem ? t('Cannot be read: enter the password again') : login.user}
            opens
            onPress={() => router.push({ pathname: '/settings/secrets/[botId]/[name]', params: { botId: bot.id, name: login.name } })}
          />
        ))}
        {/* Still on its way, or there are none: never the same sight, or a slow answer reads as an empty vault. Ones already shown stay while they are asked for again. */}
        {waiting && !logins?.length && <Row label={t('Loading…')} trailing={<ActivityIndicator size="small" color={theme.faint} />} />}
        {!waiting && logins && !logins.length && <Row label={tx('none saved', 'None yet')} />}
        <Row icon="plus" label={t('Add a login')} tone="action" onPress={() => router.push({ pathname: '/settings/secrets/[botId]/[name]', params: { botId: bot.id, name: NEW_LOGIN } })} />
      </Section>
    </SettingsPage>
  )
}

