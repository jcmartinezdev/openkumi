import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { frequency, useArtifact, when } from '@openkumi/client/artifacts'
import { t } from '@openkumi/client/i18n'
import { useStore } from '@openkumi/client/store'
import { ArtifactPrompt } from '../../src/ArtifactPrompt'
import { PageView } from '../../src/PageView'
import { Note, Row, Section, SettingsPage } from '../../src/SettingsUi'
import { Glyph } from '../../src/icons'
import { useTheme } from '../../src/theme'

export default function Viewer() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { summary, html, refresh, connected, busy, error, retry } = useArtifact(id)
  const owner = useStore(s => s.bots.find(b => b.id === summary?.botId))
  const [changing, setChanging] = useState(false)
  const theme = useTheme()
  return (
    <SettingsPage title={summary?.title ?? t('Live artifacts')} subtitle={owner?.name} refresh={summary && connected ? { busy, run: refresh } : undefined}>
      {!!error && <Note tone="error">{error}</Note>}
      {!!error && summary && connected && <Section><Row icon="reload" label={t('Retry')} onPress={retry} /></Section>}
      {summary && <>
        {changing ? <ArtifactPrompt target={summary} close={() => setChanging(false)} /> : (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <Pressable accessibilityRole="button" disabled={busy || !connected} onPress={refresh} style={{ flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 10 }}>
                <Glyph name="reload" size={17} color={theme.accent} />
                <Text style={{ color: theme.accent, fontWeight: '600', fontSize: 16 }}>{busy ? t('Checking…') : t('Refresh now')}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={!connected} onPress={() => setChanging(true)} style={{ backgroundColor: theme.primary, borderRadius: 20, paddingHorizontal: 18, paddingVertical: 10 }}>
                <Text style={{ color: theme.onPrimary, fontWeight: '600', fontSize: 16 }}>{t('Change')}</Text>
              </Pressable>
            </View>
            <Text style={{ color: theme.muted }}>{frequency(summary.every)} · {t('Refreshed {time}', { time: when(summary.refreshed) })}</Text>
            {!!summary.next && <Text style={{ color: theme.muted }}>{t('Next refresh {time}', { time: when(summary.next) })}</Text>}
          </View>
        )}
        {!!summary.error && <Note tone="error">{t('Showing the last successful refresh.')} {summary.error}</Note>}
        {html ? <PageView artifact title={summary.title} html={html} height={400} /> : !error && <Note>{t('Loading…')}</Note>}
      </>}
    </SettingsPage>
  )
}
