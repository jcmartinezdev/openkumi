// Who is in a channel: its people, who are invited, and the bots their owners put in it. Only a
// bot's owner adds it or takes it out. Leaving takes one's bots out with one, and keeps what one
// posted; archiving makes the channel read-only for everyone, and keeps everything.
import { useState } from 'react'
import { ActionSheetIOS, Alert, Text } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import type { ChannelPerson } from '@openkumi/shared'
import { addBot, invite, leave, personName, removeBot, setArchived, useChannel, useMe, usePeople } from '@openkumi/client/channels'
import { useStore } from '@openkumi/client/store'
import { PersonAvatar } from '../../../src/Channels'
import { BotHead } from '../../../src/Mascot'
import { ICON_INSET, Note, Row, Section, SettingsPage } from '../../../src/SettingsUi'
import { useTheme } from '../../../src/theme'

const day = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

export default function ChannelMembers() {
  const theme = useTheme()
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id: string }>()
  const channel = useChannel(id)
  const people = usePeople()
  const me = useMe()
  const bots = useStore((s) => s.bots)
  const [error, setError] = useState('')
  if (!channel) return <SettingsPage title="Members"><Note>This channel is no longer yours to see.</Note></SettingsPage>

  const archived = !!channel.archivedAt
  const act = (doing: Promise<unknown>) => void doing.then(() => setError(''), (e) => setError((e as Error).message))
  const present = channel.bots.filter((b) => !b.removedAt)
  const listed = channel.people.filter((p) => p.state === 'joined' || p.state === 'invited')
  const standing = (p: ChannelPerson) =>
    p.state === 'invited' ? `Invited by ${p.invitedBy === me ? 'you' : personName(people, p.invitedBy)} · hasn’t answered` : p.person === channel.createdBy ? `Made the channel on ${day(channel.createdAt)}` : `Joined on ${day(p.at)}`

  // Someone on this computer who is not in it, or asked: anyone who declined or left can be asked again.
  const invitable = people.filter((p) => p.name !== me && !listed.some((l) => l.person === p.name))
  const askSomeone = () => {
    if (!invitable.length) return Alert.alert('Everyone is here', 'Everyone with bots on this computer is in this channel or invited to it.')
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Invite someone on this computer', options: [...invitable.map((p) => p.display), 'Cancel'], cancelButtonIndex: invitable.length }, (choice) => {
      if (choice < invitable.length) act(invite(channel.id, invitable[choice].name))
    })
  }
  const addable = bots.filter((b) => !present.some((p) => p.owner === me && p.id === b.id))
  const addMine = () => {
    if (!addable.length) return Alert.alert('All your bots are here', 'Every one of your bots is in this channel.')
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Add one of your bots', message: 'It reads what is posted here, and works only when you ask it.', options: [...addable.map((b) => b.name), 'Cancel'], cancelButtonIndex: addable.length }, (choice) => {
      if (choice < addable.length) act(addBot(channel.id, addable[choice].id))
    })
  }
  const takeOut = (botId: string, name: string) =>
    Alert.alert(`Take ${name} out of #${channel.name}?`, 'What it posted stays. You can add it again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Take out', style: 'destructive', onPress: () => act(removeBot(channel.id, botId)) },
    ])
  const leaveIt = () =>
    Alert.alert(`Leave #${channel.name}?`, 'What you posted stays, and your bots leave with you. Someone in it can invite you back.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => void leave(channel.id).then(() => router.dismissAll(), (e) => setError((e as Error).message)) },
    ])
  const archive = () =>
    archived
      ? act(setArchived(channel.id, false))
      : Alert.alert(`Archive #${channel.name}?`, 'For everyone in it: it becomes read-only and folds away. Nothing is deleted, and anyone in it can bring it back.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Archive', onPress: () => act(setArchived(channel.id, true)) },
        ])

  return (
    <SettingsPage title="Members" subtitle={`#${channel.name}`}>
      {!!error && <Note tone="error">{error}</Note>}
      <Section title="People" inset={60}>
        {listed.map((p) => (
          <Row key={p.person} leading={<PersonAvatar person={p.person} people={people} size={32} />} label={p.person === me ? 'You' : personName(people, p.person)} detail={standing(p)} />
        ))}
        {!archived && <Row icon="plus" label="Invite someone on this computer" tone="action" onPress={askSomeone} />}
      </Section>

      <Section title="Bots" inset={60} footer="Each bot works for its owner only: it reads what is posted here, and does something when its owner asks.">
        {present.map((b) => (
          <Row
            key={`${b.owner}:${b.id}`}
            leading={<BotHead bot={b} size={32} />}
            label={b.name}
            detail={b.owner === me ? `Yours · added ${day(b.addedAt)}` : `${personName(people, b.owner)}’s · added ${day(b.addedAt)} · only ${personName(people, b.owner)} can take it out`}
            trailing={b.owner === me ? <Text style={{ color: theme.err, fontSize: 15 }}>Remove</Text> : undefined}
            onPress={b.owner === me ? () => takeOut(b.id, b.name) : undefined}
            accessibilityHint={b.owner === me ? 'Takes it out of the channel' : undefined}
          />
        ))}
        {!present.length && <Row label="No bots yet" />}
        {!archived && <Row icon="plus" label="Add my bots" tone="action" onPress={addMine} />}
      </Section>

      <Section inset={ICON_INSET} footer={archived ? 'Archived: read-only for everyone. Messages and files stay.' : 'Archiving is for everyone in it, and keeps everything.'}>
        <Row icon="inbox" label={archived ? 'Unarchive' : 'Archive'} tone="action" onPress={archive} />
        <Row label="Leave" tone="destructive" onPress={leaveIt} />
      </Section>
    </SettingsPage>
  )
}
