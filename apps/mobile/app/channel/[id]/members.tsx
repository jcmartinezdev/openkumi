// Who is in a channel: its people, who are invited, and the bots their owners put in it. Only a
// bot's owner adds it or takes it out. Leaving takes one's bots out with one, and keeps what one
// posted; archiving makes the channel read-only for everyone, and keeps everything.
import { useState } from 'react'
import { Alert, Text } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import type { ChannelPerson } from '@openkumi/shared'
import { addBot, hideChannel, invite, leave, personName, removeBot, setArchived, useChannel, useChannelLists, useMe, usePeople } from '@openkumi/client/channels'
import { useStore } from '@openkumi/client/store'
import { locale, t } from '@openkumi/client/i18n'
import { PersonAvatar } from '../../../src/Channels'
import { BotHead } from '../../../src/Mascot'
import { ICON_INSET, Note, Row, Section, SettingsPage, SwitchRow } from '../../../src/SettingsUi'
import { useTheme } from '../../../src/theme'
import { chooseOne } from '../../../src/dialogs'

const day = (at: number) => new Date(at).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })

export default function ChannelMembers() {
  const theme = useTheme()
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id: string }>()
  const channel = useChannel(id)
  const people = usePeople()
  const me = useMe()
  const bots = useStore((s) => s.bots)
  const { hidden, hidable } = useChannelLists()
  const [error, setError] = useState('')
  if (!channel) return <SettingsPage title={t('Members')}><Note>{t('This channel is no longer yours to see.')}</Note></SettingsPage>

  const archived = !!channel.archivedAt
  const act = (doing: Promise<unknown>) => void doing.then(() => setError(''), (e) => setError((e as Error).message))
  const present = channel.bots.filter((b) => !b.removedAt)
  const listed = channel.people.filter((p) => p.state === 'joined' || p.state === 'invited')
  const standing = (p: ChannelPerson) =>
    p.state === 'invited'
      ? p.invitedBy === me
        ? t('Invited by you · hasn’t answered')
        : t('Invited by {person} · hasn’t answered', { person: personName(people, p.invitedBy) })
      : p.person === channel.createdBy
        ? t('Made the channel on {day}', { day: day(channel.createdAt) })
        : t('Joined on {day}', { day: day(p.at) })

  // Someone on this computer who is not in it, or asked: anyone who declined or left can be asked again.
  const invitable = people.filter((p) => p.name !== me && !listed.some((l) => l.person === p.name))
  const askSomeone = () => {
    if (!invitable.length) return Alert.alert(t('Everyone is here'), t('Everyone with bots on this computer is in this channel or invited to it.'))
    chooseOne({ title: t('Invite someone on this computer'), options: [...invitable.map((p) => p.display), t('Cancel')], cancelButtonIndex: invitable.length }, (choice) => {
      if (choice < invitable.length) act(invite(channel.id, invitable[choice].name))
    })
  }
  const addable = bots.filter((b) => !present.some((p) => p.owner === me && p.id === b.id))
  const addMine = () => {
    if (!addable.length) return Alert.alert(t('All your bots are here'), t('Every one of your bots is in this channel.'))
    chooseOne({ title: t('Add one of your bots'), message: t('It reads what is posted here, and works only when you ask it.'), options: [...addable.map((b) => b.name), t('Cancel')], cancelButtonIndex: addable.length }, (choice) => {
      if (choice < addable.length) act(addBot(channel.id, addable[choice].id))
    })
  }
  const takeOut = (botId: string, name: string) =>
    Alert.alert(t('Take {name} out of #{channel}?', { name, channel: channel.name }), t('What it posted stays. You can add it again.'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Take out'), style: 'destructive', onPress: () => act(removeBot(channel.id, botId)) },
    ])
  const leaveIt = () =>
    Alert.alert(t('Leave #{channel}?', { channel: channel.name }), t('What you posted stays, and your bots leave with you. Someone in it can invite you back.'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Leave'), style: 'destructive', onPress: () => void leave(channel.id).then(() => router.dismissAll(), (e) => setError((e as Error).message)) },
    ])
  const archive = () =>
    archived
      ? act(setArchived(channel.id, false))
      : Alert.alert(t('Archive #{channel}?', { channel: channel.name }), t('For everyone in it: it becomes read-only and folds away. Nothing is deleted, and anyone in it can bring it back.'), [
          { text: t('Cancel'), style: 'cancel' },
          { text: t('Archive'), onPress: () => act(setArchived(channel.id, true)) },
        ])

  return (
    <SettingsPage title={t('Members')} subtitle={`#${channel.name}`}>
      {!!error && <Note tone="error">{error}</Note>}
      <Section title={t('People')} inset={60}>
        {listed.map((p) => (
          <Row key={p.person} leading={<PersonAvatar person={p.person} people={people} size={32} />} label={p.person === me ? t('You') : personName(people, p.person)} detail={standing(p)} />
        ))}
        {!archived && <Row icon="plus" label={t('Invite someone on this computer')} tone="action" onPress={askSomeone} />}
      </Section>

      <Section title={t('Bots')} inset={60} footer={t('Each bot works for its owner only: it reads what is posted here, and does something when its owner asks.')}>
        {present.map((b) => (
          <Row
            key={`${b.owner}:${b.id}`}
            leading={<BotHead bot={b} size={32} />}
            label={b.name}
            detail={b.owner === me ? t('Yours · added {day}', { day: day(b.addedAt) }) : t('{person}’s · added {day} · only {person} can take it out', { person: personName(people, b.owner), day: day(b.addedAt) })}
            trailing={b.owner === me ? <Text style={{ color: theme.err, fontSize: 15 }}>{t('Remove')}</Text> : undefined}
            onPress={b.owner === me ? () => takeOut(b.id, b.name) : undefined}
            accessibilityHint={b.owner === me ? t('Takes it out of the channel') : undefined}
          />
        ))}
        {!present.length && <Row label={t('No bots yet')} />}
        {!archived && <Row icon="plus" label={t('Add my bots')} tone="action" onPress={addMine} />}
      </Section>

      {/* An archived channel is folded away already; a server from before channels could be hidden keeps every one listed. */}
      {hidable && !archived && (
        <Section footer={t('For a channel your bots use between them. It moves to Hidden, at the bottom of the list of bots here and in your computer’s sidebar, and new posts are not counted. You are still told when someone mentions you.')}>
          <SwitchRow label={t('Hide from the list')} value={hidden.some((c) => c.id === channel.id)} onChange={(hide) => act(hideChannel(channel.id, hide))} />
        </Section>
      )}

      <Section inset={ICON_INSET} footer={archived ? t('Archived: read-only for everyone. Messages and files stay.') : t('Archiving is for everyone in it, and keeps everything.')}>
        <Row icon="inbox" label={archived ? t('Unarchive') : t('Archive')} tone="action" onPress={archive} />
        <Row label={t('Leave')} tone="destructive" onPress={leaveIt} />
      </Section>
    </SettingsPage>
  )
}
