// A bot's secrets: the keys and passwords it works with, each opening to its details, and a way to
// add one. Opened from Secrets on the bot's settings.
import { ActivityIndicator } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useBotId } from '@openkumi/client/bots'
import { useStore } from '@openkumi/client/store'
import { NEW_SECRET, plainSecretsOf, useSecrets } from '@openkumi/client/secrets'
import { t, tx } from '@openkumi/client/i18n'
import { ICON_INSET, Row, Section, SettingsPage } from '../../../../src/SettingsUi'
import { useTheme } from '../../../../src/theme'

export default function Secrets() {
  const theme = useTheme()
  const router = useRouter()
  const params = useLocalSearchParams<{ botId: string }>()
  const botId = useBotId(params.botId)
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  const { data: vault, error, loading } = useSecrets(botId)
  const secrets = vault && plainSecretsOf(vault.secrets)
  // Still on its way, or asked for again (after a reconnect or a change): an empty list from before is not said to be empty now.
  const waiting = !error && (!vault || loading)
  if (!bot) return null
  return (
    <SettingsPage title={t('Secrets')} subtitle={bot.name}>
      <Section inset={ICON_INSET} footer={error ? t('Its secrets could not be fetched: {error}', { error }) : t('Keys and passwords {name} works with. They are kept encrypted: it uses one by name without seeing it, and each is sent only to the site it is for.', { name: bot.name })}>
        {secrets?.map((secret) => (
          <Row
            key={secret.name}
            icon="lock"
            label={secret.name}
            detail={secret.problem ? t('Cannot be read: enter it again') : `${secret.what ? `${secret.what} · ` : ''}${secret.sites.join(', ')}`}
            opens
            onPress={() => router.push({ pathname: '/settings/secrets/[botId]/[name]', params: { botId: bot.id, name: secret.name } })}
          />
        ))}
        {waiting && !secrets?.length && <Row label={t('Loading…')} trailing={<ActivityIndicator size="small" color={theme.faint} />} />}
        {!waiting && secrets && !secrets.length && <Row label={tx('none saved', 'None yet')} />}
        <Row icon="plus" label={t('Add a secret')} tone="action" onPress={() => router.push({ pathname: '/settings/secrets/[botId]/[name]', params: { botId: bot.id, name: NEW_SECRET } })} />
      </Section>
    </SettingsPage>
  )
}
