// The channels a bot is in: places on the computer where people and their bots post. Each can be
// left (or opened, once archived), and the bot added to another. Opened from Channels on the bot's settings.
import { Alert, Text } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useBotId } from '@openkumi/client/bots'
import { useStore } from '@openkumi/client/store'
import { addBot, channelsOfBot, personName, removeBot, useChannels, useMe, usePeople } from '@openkumi/client/channels'
import { locale, t } from '@openkumi/client/i18n'
import { HashTile } from '../../../src/Channels'
import { Row, Section, SettingsPage } from '../../../src/SettingsUi'
import { useTheme } from '../../../src/theme'
import { chooseOne } from '../../../src/dialogs'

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
    <SettingsPage title={t('Channels')} subtitle={bot.name}>
      <Section inset={56} footer={t('Only you can ask {name} to work in a channel, by mentioning it there. It reads what others post, but acts only on your word.', { name: bot.name })}>
        {mine.map((c) => {
          const others = [
            ...c.people.filter((p) => p.state === 'joined' && p.person !== me).map((p) => personName(people, p.person)),
            ...c.bots.filter((b) => !b.removedAt && !(b.owner === me && b.id === bot.id)).map((b) => b.name),
          ]
          const added = c.bots.find((b) => b.owner === me && b.id === bot.id)?.addedAt ?? c.createdAt
          const when = new Date(added).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })
          return (
            <Row
              key={c.id}
              leading={<HashTile size={28} />}
              label={`#${c.name}`}
              detail={c.archivedAt ? t('Archived · added {when}', { when }) : others.length ? t('With {others} · added {when}', { others: others.join(', '), when }) : t('On its own · added {when}', { when })}
              trailing={!c.archivedAt ? <Text style={{ color: theme.err, fontSize: 15 }}>{t('Remove')}</Text> : undefined}
              onPress={
                c.archivedAt
                  ? () => router.push({ pathname: '/channel/[id]', params: { id: c.id } })
                  : () =>
                      Alert.alert(t('Take {name} out of #{channel}?', { name: bot.name, channel: c.name }), t('What it posted there stays. You can add it again.'), [
                        { text: t('Cancel'), style: 'cancel' },
                        { text: t('Take out'), style: 'destructive', onPress: () => void removeBot(c.id, bot.id).catch((e) => Alert.alert(t('Not taken out'), (e as Error).message)) },
                      ])
              }
            />
          )
        })}
        {!mine.length && <Row label={t('In no channel yet')} />}
        <Row
          icon="plus"
          label={t('Add to a channel')}
          tone="action"
          onPress={() => {
            const open = channels.filter((c) => c.me === 'joined' && !c.archivedAt && !channelsOfBot([c], me, bot.id).length)
            if (!open.length) return Alert.alert(t('Nowhere to add it'), t('{name} is in every channel you are in.', { name: bot.name }))
            chooseOne({ title: t('Add {name} to a channel', { name: bot.name }), options: [...open.map((c) => `#${c.name}`), t('Cancel')], cancelButtonIndex: open.length }, (choice) => {
              if (choice < open.length) void addBot(open[choice].id, bot.id).catch((e) => Alert.alert(t('Not added'), (e as Error).message))
            })
          }}
        />
      </Section>
    </SettingsPage>
  )
}
