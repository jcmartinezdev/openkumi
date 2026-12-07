// A channel's files: copies people and bots shared there, in the folders they chose, each with
// every version it has had. Nothing is ever deleted. A file opens over the list, as it is or as it
// was at a version picked above it.
import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { ChannelFileEntry } from '@openkumi/shared'
import { byFolder, fileName, listFiles, personName, useChannel, useMe, usePeople } from '@openkumi/client/channels'
import { cardTime } from '@openkumi/client/asks'
import { useStore } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { ChannelFileSheet, FileTag } from '../../../src/Channels'
import { ScreenTitle } from '../../../src/ScreenTitle'
import { useTheme } from '../../../src/theme'

export default function ChannelFiles() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { id } = useLocalSearchParams<{ id: string }>()
  const channel = useChannel(id)
  const people = usePeople()
  const me = useMe()
  const connected = useStore((s) => s.connected)
  const [entries, setEntries] = useState<ChannelFileEntry[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  // Fetched again when the server counts something shared (a new version too); an older server only says the number of files and the last message.
  const count = channel?.files ?? 0
  const rev = channel?.filesRev ?? 0
  const lastId = channel?.last?.id ?? 0
  const fetch = useCallback(() => {
    setBusy(true)
    listFiles(id)
      .then((found) => (setEntries(found), setError('')), (e) => setError((e as Error).message))
      .finally(() => setBusy(false))
  }, [id])
  useEffect(() => {
    if (connected) fetch()
  }, [connected, count, rev, lastId, fetch])

  /** Who shared the latest version of a file, in a word or two. */
  const byWords = (entry: ChannelFileEntry) => {
    const by = entry.by
    if (!by || !channel) return ''
    if (by.kind === 'person') return by.person === me ? t('You') : personName(people, by.person)
    const bot = channel.bots.find((b) => b.owner === by.owner && b.id === by.botId)
    const name = bot?.name ?? t('A bot')
    return by.owner === me ? t('{bot}, yours', { bot: name }) : t('{bot}, {person}’s', { bot: name, person: personName(people, by.owner) })
  }

  return (
    <>
      <ScreenTitle title={t('Files')} subtitle={channel ? `#${channel.name}` : undefined} />
      <ScrollView
        style={{ flex: 1, backgroundColor: theme.bg }}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 24 }}
        refreshControl={<RefreshControl refreshing={busy && !!entries} onRefresh={fetch} tintColor={theme.muted} />}
      >
        {!!error && <Text accessibilityRole="alert" style={[styles.note, { color: theme.err }]}>{error}</Text>}
        {!entries && !error && <ActivityIndicator style={{ marginTop: 40 }} color={theme.muted} />}
        {entries && !entries.length && <Text style={[styles.note, { color: theme.muted }]}>{t('Nothing has been shared here yet. Files come in when someone shares one from the composer, or a bot posts one.')}</Text>}
        {entries &&
          byFolder(entries).map(({ folder, files }) => (
            <View key={folder || '.'}>
              <Text accessibilityRole="header" style={[styles.folder, { color: theme.muted }]}>{folder || t('Shared here')}</Text>
              {files.map((entry) => (
                <Pressable
                  key={entry.path}
                  accessibilityRole="button"
                  accessibilityLabel={`${fileName(entry.path)}, ${byWords(entry)}, ${t('{count, plural, one {# version} other {# versions}}', { count: entry.versions })}`}
                  style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.side }]}
                  onPress={() => setOpen(entry.path)}
                >
                  <FileTag path={entry.path} size={36} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontSize: 16 }} numberOfLines={1}>{fileName(entry.path)}</Text>
                    <Text style={{ color: theme.muted, fontSize: 13.5 }} numberOfLines={1}>{[byWords(entry), cardTime(entry.modifiedAt)].filter(Boolean).join(' · ')}</Text>
                  </View>
                  {entry.versions > 1 && <Text style={{ color: theme.faint, fontSize: 13 }}>{t('{count, plural, one {# version} other {# versions}}', { count: entry.versions })}</Text>}
                </Pressable>
              ))}
            </View>
          ))}
        {entries && entries.length > 0 && <Text style={[styles.note, { color: theme.faint }]}>{t('Files are never deleted. Sharing a file where one is adds a new version, and the older ones stay.')}</Text>}
      </ScrollView>
      {open && channel && <ChannelFileSheet channel={channel} path={open} me={me} people={people} close={() => setOpen(null)} />}
    </>
  )
}

const styles = StyleSheet.create({
  folder: { fontSize: 13, fontWeight: '600', paddingHorizontal: 18, paddingTop: 16, paddingBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 9 },
  note: { fontSize: 14, lineHeight: 20, padding: 18 },
})
