import { useState } from 'react'
import { TextInput, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useLibrary } from '@openkumi/client/artifacts'
import { t } from '@openkumi/client/i18n'
import { useStore } from '@openkumi/client/store'
import { Note, SettingsPage } from '../../src/SettingsUi'
import { ArtifactPrompt } from '../../src/ArtifactPrompt'
import { ArtifactTile } from '../../src/ArtifactTile'
import { useTheme } from '../../src/theme'
import { Toolbar } from '../../src/Toolbar'

export default function Artifacts({ tab = false }: { tab?: boolean }) {
  const { bot } = useLocalSearchParams<{ bot?: string }>()
  const { pages, owners, searchable, query, setQuery, visible } = useLibrary(bot)
  const connected = useStore(s => s.connected)
  const [creating, setCreating] = useState(false)
  const theme = useTheme()
  const router = useRouter()
  const library = !!pages?.length && !creating
  return (
    <SettingsPage tab={tab} title={creating ? t('New artifact') : t('Live artifacts')} subtitle={bot ? owners.get(bot)?.name : undefined} buttons={library ? 1 : 0}>
      {library && <Toolbar placement="right">
        <Toolbar.Button icon="plus" accessibilityLabel={t('New artifact')} onPress={() => setCreating(true)}>{t('New artifact')}</Toolbar.Button>
      </Toolbar>}
      {!pages ? <Note>{t('Reconnecting…')}</Note> : !library ? (
        <ArtifactPrompt initial={bot} close={creating ? () => setCreating(false) : undefined} />
      ) : (
        <View style={{ gap: 12 }}>
          {!connected && <Note tone="error">{t('Reconnecting…')}</Note>}
          {searchable && <TextInput value={query} onChangeText={setQuery} accessibilityLabel={t('Search artifacts or bots')} placeholder={t('Search artifacts or bots')}
            placeholderTextColor={theme.faint} style={{ backgroundColor: theme.groupCard, color: theme.text, borderRadius: 12, padding: 12, fontSize: 16 }} />}
          {!visible?.length && <Note>{t('No matching artifacts')}</Note>}
          {visible?.map(page => (
            <ArtifactTile key={page.id} page={page} bot={owners.get(page.botId)} onPress={() => router.push({ pathname: '/artifacts/[id]', params: { id: page.id } })} />
          ))}
        </View>
      )}
    </SettingsPage>
  )
}
