// What the server this phone is paired with tells OpenKumi's makers: whether it does, what that
// is and is not, and each thing it sent. The same page as on the computer (apps/web/src/Telemetry.tsx).
import { useEffect, useState } from 'react'
import { Alert, Linking, View } from 'react-native'
import type { TelemetryEvent, TelemetryReport } from '@openkumi/shared'
import { PRIVACY_POLICY_URL, TELEMETRY_ASK, TELEMETRY_CHOICE, TELEMETRY_HOW, TELEMETRY_URL } from '@openkumi/shared/telemetry'
import { api, saveSettings, useStore } from '@openkumi/client/store'
import { locale, t } from '@openkumi/client/i18n'
import { useSession } from '../../src/session'
import { Note, Row, Section, SettingsPage, SwitchRow } from '../../src/SettingsUi'
import { TelemetryLists } from '../../src/Telemetry'

const when = (at: string) => new Date(at).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
/** What an event carried, in a line. What PostHog needs for its own bookkeeping begins with "$". */
const carried = (event: TelemetryEvent) =>
  Object.entries(event.properties)
    .filter(([name]) => !name.startsWith('$'))
    .map(([name, value]) => `${name}: ${Array.isArray(value) ? value.join(', ') || t('none') : String(value)}`)
    .join(' · ')

export default function Privacy() {
  const { server } = useSession()
  const info = useStore((s) => s.about.telemetry)
  const answer = useStore((s) => s.settings.telemetry)
  const connected = useStore((s) => s.connected)
  const [report, setReport] = useState<TelemetryReport | null>(null)
  const [busy, setBusy] = useState(false)
  const failed = (e: unknown) => Alert.alert(t('That did not work'), (e as Error).message)
  const load = () => {
    setBusy(true)
    return api<TelemetryReport>('GET', '/api/telemetry').then(setReport, failed).finally(() => setBusy(false))
  }
  useEffect(() => {
    if (connected && info) void load()
  }, [connected, answer])
  const name = server?.name ?? t('the server')
  const on = answer === true
  const policy = <Row label={t('Privacy policy')} tone="action" accessibilityHint={t('Opens OpenKumi’s privacy policy')} onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)} />

  // A server from before any of this sends nothing and has nothing to ask.
  if (!info) {
    return (
      <SettingsPage title={t('Privacy')}>
        <Note>{t('{name} runs a version of OpenKumi that tells its makers nothing.', { name })}</Note>
        <Section>{policy}</Section>
      </SettingsPage>
    )
  }
  return (
    <SettingsPage title={t('Privacy')} refresh={{ busy, run: () => void load() }}>
      <Section
        title={t('On {name}', { name })}
        footer={!info.can ? t('Nothing is sent from there whatever this says. {why}', { why: info.why }) : answer === null ? t('Not answered yet, so nothing is sent.') : t('{how} It applies to every app that uses {name}.', { how: TELEMETRY_HOW, name })}
      >
        <SwitchRow label={TELEMETRY_CHOICE} detail={TELEMETRY_ASK} value={on} onChange={(next) => void saveSettings({ telemetry: next }).catch(failed)} />
      </Section>

      <View style={{ paddingHorizontal: 16 }}><TelemetryLists /></View>

      <Section>
        <Row label={t('Everything that can be sent')} tone="action" accessibilityHint={t('Opens the page in OpenKumi’s docs')} onPress={() => void Linking.openURL(TELEMETRY_URL)} />
        {policy}
      </Section>

      {on && info.can && (
        <Section title={t('Its id')} footer={t('A random id, so that what is sent can be told apart from what another computer sends. It says nothing about you. Switching off throws it away; a new one starts afresh.')}>
          <Row label={report?.id ?? t('Made when something is first sent')} />
          <Row label={t('New id')} tone="action" disabled={!report?.id} onPress={() => void api<TelemetryReport>('POST', '/api/telemetry/id').then(setReport, failed)} />
        </Section>
      )}

      {info.can && answer !== false && (
        <Section title={t('What was sent')} footer={report?.waiting ? (on ? t('{count} more waiting to be sent, within half a minute.', { count: report.waiting }) : t('{count} more kept in memory until you answer: sent after a yes, dropped after a no.', { count: report.waiting })) : undefined}>
          {report?.sent.length ? report.sent.map((event, i) => <Row key={`${event.at}:${i}`} label={event.event === '$exception' ? 'error' : event.event} detail={`${when(event.at)}\n${carried(event)}`} />) : <Row label={t('Nothing yet')} detail={t('Each thing that is sent shows here, exactly as it went.')} />}
        </Section>
      )}
    </SettingsPage>
  )
}
