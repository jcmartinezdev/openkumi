// One folder of a bot's workspace: its folders, then its files, each opening to its own screen.
// Select (or a file pressed and held) lets files be chosen, to save the pictures among them to
// Photos or share them all at once.
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { useBotId } from '@openkumi/client/bots'
import { useChanges, useFiles, useStore } from '@openkumi/client/store'
import { childrenOf, isRecorded, nameOf } from '@openkumi/client/workspace'
import { t } from '@openkumi/client/i18n'
import { canSave } from '../../../src/Save'
import { ICON_INSET, Row, Section, SettingsPage } from '../../../src/SettingsUi'
import { CHOOSING_INSET, ChoosingBar, FileRow, useChoosing } from '../../../src/Workspace'
import { useTheme } from '../../../src/theme'
import { Toolbar } from '../../../src/Toolbar'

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
    <SettingsPage title={nameOf(path)} subtitle={t('{name}’s workspace', { name: bot.name })} buttons={canSave && (files.length || choosing.on) ? 1 : 0} bar={choosing.on && <ChoosingBar files={choosing.files} done={choosing.stop} />}>
      {canSave && (!!files.length || choosing.on) && (
        <Toolbar placement="right">
          {choosing.on ? (
            <Toolbar.Button variant="done" onPress={choosing.stop}>{t('Done')}</Toolbar.Button>
          ) : (
            <Toolbar.Button onPress={() => choosing.start()}>{t('Select')}</Toolbar.Button>
          )}
        </Toolbar>
      )}
      <Section
        inset={choosing.on ? CHOOSING_INSET : ICON_INSET}
        heading={
          choosing.on && (
            <View style={styles.heading}>
              <Text style={[styles.count, { color: theme.muted }]}>{choosing.chosen.size ? t('{count} of {total, plural, one {# file} other {# files}} selected', { count: choosing.chosen.size, total: files.length }) : t('Tap files to select them')}</Text>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={all ? choosing.none : choosing.all}>
                <Text style={[styles.all, { color: theme.fresh }]}>{all ? t('Deselect all') : t('Select all')}</Text>
              </Pressable>
            </View>
          )
        }
        footer={isRecorded(path) ? undefined : t('Changes to working files are not recorded.')}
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
            hold={canSave && !entry.dir ? () => choosing.hold(entry.path) : undefined}
          />
        ))}
        {entries && !inside.length && <Row label={t('Nothing here yet')} />}
      </Section>
    </SettingsPage>
  )
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  count: { fontSize: 13, fontWeight: '500' },
  all: { fontSize: 13, fontWeight: '600' },
})
