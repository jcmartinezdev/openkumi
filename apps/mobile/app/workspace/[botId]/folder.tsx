// One folder of a bot's workspace: its folders, then its files, each opening to its own screen.
// Select (or a file pressed and held) lets files be chosen, to save the pictures among them to
// Photos or share them all at once.
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useBotId } from '@openkumi/client/bots'
import { useChanges, useFiles, useStore } from '@openkumi/client/store'
import { childrenOf, isRecorded, nameOf } from '@openkumi/client/workspace'
import { canSave } from '../../../src/Save'
import { ICON_INSET, Row, Section, SettingsPage } from '../../../src/SettingsUi'
import { CHOOSING_INSET, ChoosingBar, FileRow, useChoosing } from '../../../src/Workspace'
import { useTheme } from '../../../src/theme'

export default function Folder() {
  const theme = useTheme()
  const { botId: given, path } = useLocalSearchParams<{ botId: string; path: string }>()
  // Its id may change while this is open: the screen goes on with the bot.
  const botId = useBotId(given)
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  const { entries } = useFiles(botId)
  const { data } = useChanges(botId)
  const inside = childrenOf(entries ?? [], path)
  const files = inside.filter(({ entry }) => !entry.dir).map(({ entry }) => entry.path)
  const choosing = useChoosing(botId, files)
  if (!bot) return null
  const all = choosing.chosen.size === files.length
  return (
    <SettingsPage title={nameOf(path)} subtitle={`${bot.name}’s workspace`} buttons={canSave && (files.length || choosing.on) ? 1 : 0} bar={choosing.on && <ChoosingBar files={choosing.files} done={choosing.stop} />}>
      {canSave && (!!files.length || choosing.on) && (
        <Stack.Toolbar placement="right">
          {choosing.on ? (
            <Stack.Toolbar.Button variant="done" onPress={choosing.stop}>Done</Stack.Toolbar.Button>
          ) : (
            <Stack.Toolbar.Button onPress={() => choosing.start()}>Select</Stack.Toolbar.Button>
          )}
        </Stack.Toolbar>
      )}
      <Section
        inset={choosing.on ? CHOOSING_INSET : ICON_INSET}
        heading={
          choosing.on && (
            <View style={styles.heading}>
              <Text style={[styles.count, { color: theme.muted }]}>{choosing.chosen.size ? `${choosing.chosen.size} of ${files.length} ${files.length === 1 ? 'file' : 'files'} selected` : 'Tap files to select them'}</Text>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={all ? choosing.none : choosing.all}>
                <Text style={[styles.all, { color: theme.fresh }]}>{all ? 'Deselect all' : 'Select all'}</Text>
              </Pressable>
            </View>
          )
        }
        footer={isRecorded(path) ? undefined : 'Changes to working files are not recorded.'}
      >
        {inside.map(({ entry, count }) => (
          <FileRow
            key={entry.path}
            botId={bot.id}
            botName={bot.name}
            entry={entry}
            count={count}
            changes={data?.changes ?? []}
            choosing={choosing.of(entry.path)}
            hold={canSave && !entry.dir && !choosing.on ? () => choosing.start(entry.path) : undefined}
          />
        ))}
        {entries && !inside.length && <Row label="Nothing here yet" />}
      </Section>
    </SettingsPage>
  )
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  count: { fontSize: 13, fontWeight: '500' },
  all: { fontSize: 13, fontWeight: '600' },
})
