// What a bot keeps an eye on, to come back to unasked: what comes up within a week, then the rest.
// Each opens to all there is to know about it and a way to stop following it (the ⓘ), as the
// phone's Bluetooth settings put a device's details and Forget behind one. Pressed and held, it
// can be stopped from here. Opened from Keeping an eye on, under a bot's Proactive updates.
import { StyleSheet, Text, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import type { Bot, ProactiveThing } from '@openkumi/shared'
import { useBotId } from '@openkumi/client/bots'
import { useStore } from '@openkumi/client/store'
import { THINGS, aboutThings, thingGroups, thingLine, useProactive } from '@openkumi/client/proactive'
import { t } from '@openkumi/client/i18n'
import { Glyph } from '../../../../src/icons'
import { Note, Row, Section, SettingsPage } from '../../../../src/SettingsUi'
import { askToStop, thingIcon } from '../../../../src/things'
import { useTheme } from '../../../../src/theme'
import { chooseOne } from '../../../../src/dialogs'

export default function Things() {
  const params = useLocalSearchParams<{ botId: string }>()
  const botId = useBotId(params.botId)
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  const { data, error } = useProactive(botId)
  if (!bot) return null
  const groups = thingGroups(data?.things ?? [])
  return (
    <SettingsPage title={THINGS} subtitle={bot.name}>
      {!!error && <Note tone="error">{error}</Note>}
      {!data || !data.things.length ? (
        <Section footer={aboutThings(bot.name)}>
          <Row label={data ? t('Nothing yet') : t('Loading…')} />
        </Section>
      ) : (
        groups.map((group, i) => (
          <Section key={group.title} title={group.title} inset={58} footer={i === groups.length - 1 ? aboutThings(bot.name) : undefined}>
            {group.things.map((thing) => <ThingRow key={thing.id} bot={bot} thing={thing} />)}
          </Section>
        ))
      )}
    </SettingsPage>
  )
}

function ThingRow({ bot, thing }: { bot: Bot; thing: ProactiveThing }) {
  const theme = useTheme()
  const router = useRouter()
  const line = thingLine(thing)
  const small = { fontSize: 13.5, lineHeight: 18, color: theme.faint }
  return (
    <Row
      leading={
        <View style={[styles.tile, { backgroundColor: theme.bubble }]}>
          <Glyph name={thingIcon(thing)} size={16} color={theme.muted} weight={1.8} />
        </View>
      }
      label={thing.title}
      detail={
        <>
          <Text style={small} numberOfLines={1}>
            {!!line.when && <Text style={line.soon ? { color: theme.runText, fontWeight: '600' } : undefined}>{line.when} · </Text>}
            {line.from}
          </Text>
          {!!thing.note && <Text style={small} numberOfLines={1}>{thing.note}</Text>}
        </>
      }
      trailing={<Glyph name="info" size={21} color={theme.faint} weight={1.7} />}
      accessibilityHint={t('Shows all there is to know about it, and a way to stop following it')}
      onPress={() => router.push({ pathname: '/settings/things/[botId]/[id]', params: { botId: bot.id, id: thing.id } })}
      onLongPress={() =>
        chooseOne({ title: thing.title, options: [t('Stop following'), t('Cancel')], destructiveButtonIndex: 0, cancelButtonIndex: 1 }, (choice) => {
          if (choice === 0) askToStop(bot, thing)
        })
      }
    />
  )
}

const styles = StyleSheet.create({
  tile: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start', marginTop: 1 },
})
