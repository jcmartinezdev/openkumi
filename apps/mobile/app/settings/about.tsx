// Which OpenKumi this is, on the phone and on the server it is paired with.
import { Linking } from 'react-native'
import Constants from 'expo-constants'
import { BETA_NOTE, ISSUES_URL } from '@openkumi/shared/beta'
import { PRIVACY_POLICY_URL } from '@openkumi/shared/telemetry'
import { useStore } from '@openkumi/client/store'
import { locale, t } from '@openkumi/client/i18n'
import { useAppUpdate } from '../../src/appUpdates'
import { useUpdateRows } from '../../src/serverUpdate'
import { useSession } from '../../src/session'
import { ANDROID } from '../../src/platform'
import { Row, Section, SettingsPage } from '../../src/SettingsUi'

export default function About() {
  const { server } = useSession()
  const about = useStore((s) => s.about)
  const update = useAppUpdate()
  // The server's own, beside the version it runs, as on its page.
  const serverUpdate = useUpdateRows(server?.name ?? t('The server'))
  return (
    <SettingsPage title={t('About')}>
      <Section title={t('Beta')} footer={BETA_NOTE}>
        <Row label={t('Report a problem')} tone="action" accessibilityHint={t('Opens OpenKumi’s issues on GitHub')} onPress={() => void Linking.openURL(ISSUES_URL)} />
      </Section>

      <Section title={t('This phone')} footer={update ? (ANDROID ? t('Most updates arrive by themselves and are used the next time the app starts. Bigger ones come as a new version of the app.') : t('Most updates arrive by themselves and are used the next time the app starts. Bigger ones come as a new version, through TestFlight.')) : undefined}>
        <Row label={ANDROID ? t('OpenKumi for Android') : t('OpenKumi for iPhone')} value={Constants.expoConfig?.version ?? ''} />
        {update?.state === 'ready' ? (
          <Row label={t('Restart to update')} detail={t('An update is downloaded.')} tone="action" onPress={update.restart} />
        ) : update ? (
          <Row
            label={update.state === 'downloading' ? t('Downloading an update…') : update.state === 'checking' ? t('Looking for an update…') : t('Check for updates')}
            detail={update.published ? t('Last update {date}', { date: update.published.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) }) : undefined}
            tone="action"
            disabled={update.state !== 'current'}
            onPress={update.check}
          />
        ) : null}
      </Section>

      {!!about.version && (
        <Section title={server?.name} footer={serverUpdate?.footer}>
          {serverUpdate?.rows}
          <Row label={t('Runs with')} value={t('Node.js {version} on {platform}', { version: about.node.replace(/^v/, ''), platform: about.platform })} />
          {!!about.timeZone && <Row label={t('Time zone')} value={about.timeZone} />}
        </Section>
      )}

      <Section footer={t('OpenKumi is open source.')}>
        <Row label={t('License')} value="MIT" />
        <Row label={t('Privacy policy')} tone="action" accessibilityHint={t('Opens OpenKumi’s privacy policy')} onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)} />
      </Section>
    </SettingsPage>
  )
}
