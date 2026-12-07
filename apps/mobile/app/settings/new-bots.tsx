// What a new bot starts with: the computer's Settings › General › New bots. Each bot can be
// changed afterwards, in its own settings.
import { Alert } from 'react-native'
import * as Haptics from 'expo-haptics'
import type { Settings } from '@openkumi/shared'
import { saveSettings, useStore } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { ProviderIcon } from '../../src/icons'
import { useSession } from '../../src/session'
import { ICON_INSET, Row, Section, SettingsPage, Slot, SwitchRow } from '../../src/SettingsUi'
import { useTheme } from '../../src/theme'

export default function NewBotSettings() {
  const theme = useTheme()
  const { server } = useSession()
  const settings = useStore((s) => s.settings)
  const providers = useStore((s) => s.providers)
  // The first bot is the main assistant.
  const main = useStore((s) => s.bots[0]?.name) ?? t('the main assistant')
  // What a new bot could run on: what is ready, plus what is chosen now.
  const usable = providers.filter((p) => (p.connected && p.enabled !== false) || p.id === settings.defaultProvider)
  const save = (patch: Partial<Settings>) => saveSettings(patch).catch((e) => Alert.alert(t('Not saved'), (e as Error).message))
  const runOn = (id: string) => {
    if (id === settings.defaultProvider) return
    void Haptics.selectionAsync()
    void save({ defaultProvider: id })
  }

  return (
    <SettingsPage title={t('New bots')} subtitle={server?.name}>
      <Section title={t('Run on')} inset={ICON_INSET} footer={t('What a new bot runs on. Same as {main} gives it {main}’s model and reasoning effort too. Each bot can be moved to another afterwards.', { main })}>
        <Row icon="cpu" label={t('Same as {main}', { main })} checked={!settings.defaultProvider} onPress={() => runOn('')} />
        {usable.map((p) => (
          <Row
            key={p.id}
            leading={<Slot><ProviderIcon provider={p} size={20} color={theme.text} /></Slot>}
            label={p.name}
            detail={p.connected ? undefined : t('Not connected')}
            checked={settings.defaultProvider === p.id}
            onPress={() => runOn(p.id)}
          />
        ))}
      </Section>

      <Section footer={t('Show the browser window opens a new bot’s browser on the desktop of the computer running OpenKumi, as well as in the app. Some sites only allow signing in that way.')}>
        <SwitchRow label={t('Web search')} detail={t('New bots may use the model’s built-in search.')} value={settings.defaultWebSearch} onChange={(defaultWebSearch) => void save({ defaultWebSearch })} />
        <SwitchRow label={t('Show the browser window')} value={settings.defaultShowBrowser} onChange={(defaultShowBrowser) => void save({ defaultShowBrowser })} />
      </Section>
    </SettingsPage>
  )
}
