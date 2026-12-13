import { useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { frequency, useLibrary, when } from '@openkumi/client/artifacts'
import { t } from '@openkumi/client/i18n'
import { useStore } from '@openkumi/client/store'
import { Avatar, Note, SettingsPage } from '../../src/SettingsUi'
import { ArtifactPrompt } from '../../src/ArtifactPrompt'
import { Glyph } from '../../src/icons'
import { useTheme } from '../../src/theme'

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
      {library && <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button icon="plus" accessibilityLabel={t('New artifact')} onPress={() => setCreating(true)}>{t('New artifact')}</Stack.Toolbar.Button>
      </Stack.Toolbar>}
      {!pages ? <Note>{t('Reconnecting…')}</Note> : !library ? (
        <ArtifactPrompt initial={bot} close={creating ? () => setCreating(false) : undefined} />
      ) : (
        <View style={{ gap: 12 }}>
          {!connected && <Note tone="error">{t('Reconnecting…')}</Note>}
          {searchable && <TextInput value={query} onChangeText={setQuery} accessibilityLabel={t('Search artifacts or bots')} placeholder={t('Search artifacts or bots')}
            placeholderTextColor={theme.faint} style={{ backgroundColor: theme.groupCard, color: theme.text, borderRadius: 12, padding: 12, fontSize: 16 }} />}
          {!visible?.length && <Note>{t('No matching artifacts')}</Note>}
          {visible?.map(page => {
            const owner = owners.get(page.botId)
            return (
              <Pressable key={page.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/artifacts/[id]', params: { id: page.id } })}
                style={({ pressed }) => ({ gap: 7, padding: 17, borderRadius: 18, backgroundColor: theme.groupCard, opacity: pressed ? 0.7 : 1 })}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Avatar bot={owner} size={25} />
                  <Text style={{ flex: 1, color: theme.muted }}>{owner?.name}</Text>
                  <Glyph name="chevron" color={theme.faint} size={14} />
                </View>
                <Text style={{ color: theme.text, fontSize: 19, fontWeight: '600', marginTop: 6 }}>{page.title}</Text>
                <Text style={{ color: theme.muted, fontSize: 15, lineHeight: 20 }}>{page.description}</Text>
                <Text style={{ color: page.error ? theme.err : theme.faint, marginTop: 8 }}>{page.error ? t('Refresh failed') : frequency(page.every)} · {when(page.refreshed)}</Text>
              </Pressable>
            )
          })}
        </View>
      )}
    </SettingsPage>
  )
}
