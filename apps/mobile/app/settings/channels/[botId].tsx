// The channels a bot is in: places on the computer where people and their bots post. Each can be
// left (or opened, once archived), and the bot added to another. Opened from Channels on the bot's settings.
import { ActionSheetIOS, Alert, Text } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useBotId } from '@openkumi/client/bots'
import { useStore } from '@openkumi/client/store'
import { addBot, channelsOfBot, personName, removeBot, useChannels, useMe, usePeople } from '@openkumi/client/channels'
import { HashTile } from '../../../src/Channels'
import { Row, Section, SettingsPage } from '../../../src/SettingsUi'
import { useTheme } from '../../../src/theme'

export default function BotChannels() {
  const theme = useTheme()
  const router = useRouter()
  const params = useLocalSearchParams<{ botId: string }>()
  const botId = useBotId(params.botId)
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  const channels = useChannels()
  const people = usePeople()
  const me = useMe()
  if (!bot) return null
  const mine = channelsOfBot(channels, me, bot.id)
  return (
    <SettingsPage title="Channels" subtitle={bot.name}>
      <Section inset={56} footer={`Only you can ask ${bot.name} to work in a channel, by mentioning it there. It reads what others post, but acts only on your word.`}>
        {mine.map((c) => {
          const others = [
            ...c.people.filter((p) => p.state === 'joined' && p.person !== me).map((p) => personName(people, p.person)),
            ...c.bots.filter((b) => !b.removedAt && !(b.owner === me && b.id === bot.id)).map((b) => b.name),
          ]
          const added = c.bots.find((b) => b.owner === me && b.id === bot.id)?.addedAt ?? c.createdAt
          const when = new Date(added).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
          return (
            <Row
              key={c.id}
              leading={<HashTile size={28} />}
              label={`#${c.name}`}
              detail={c.archivedAt ? `Archived · added ${when}` : `${others.length ? `With ${others.join(', ')}` : 'On its own'} · added ${when}`}
              trailing={!c.archivedAt ? <Text style={{ color: theme.err, fontSize: 15 }}>Remove</Text> : undefined}
              onPress={
                c.archivedAt
                  ? () => router.push({ pathname: '/channel/[id]', params: { id: c.id } })
                  : () =>
                      Alert.alert(`Take ${bot.name} out of #${c.name}?`, 'What it posted there stays. You can add it again.', [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Take out', style: 'destructive', onPress: () => void removeBot(c.id, bot.id).catch((e) => Alert.alert('Not taken out', (e as Error).message)) },
                      ])
              }
            />
          )
        })}
        {!mine.length && <Row label="In no channel yet" />}
        <Row
          icon="plus"
          label="Add to a channel"
          tone="action"
          onPress={() => {
            const open = channels.filter((c) => c.me === 'joined' && !c.archivedAt && !channelsOfBot([c], me, bot.id).length)
            if (!open.length) return Alert.alert('Nowhere to add it', `${bot.name} is in every channel you are in.`)
            ActionSheetIOS.showActionSheetWithOptions({ title: `Add ${bot.name} to a channel`, options: [...open.map((c) => `#${c.name}`), 'Cancel'], cancelButtonIndex: open.length }, (choice) => {
              if (choice < open.length) void addBot(open[choice].id, bot.id).catch((e) => Alert.alert('Not added', (e as Error).message))
            })
          }}
        />
      </Section>
    </SettingsPage>
  )
}
