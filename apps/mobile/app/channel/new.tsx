// Making a channel: its name, what it is for, the people on this computer to invite, and the bots
// of one's own to put in it. The people picked get an invitation, to join or decline; one's own
// bots are in it at once. Other people's bots join only when their owners add them.
import { useState } from 'react'
import { Alert } from 'react-native'
import { useRouter } from 'expo-router'
import { createChannel, hideChannel, useChannelLists, useMe, usePeople } from '@openkumi/client/channels'
import { useStore } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { PersonAvatar } from '../../src/Channels'
import { BotHead } from '../../src/Mascot'
import { Field, Note, Row, Section, SettingsPage, SwitchRow } from '../../src/SettingsUi'
import { Toolbar } from '../../src/Toolbar'

export default function NewChannel() {
  const router = useRouter()
  const people = usePeople()
  const me = useMe()
  const bots = useStore((s) => s.bots)
  const [name, setName] = useState('')
  const [purpose, setPurpose] = useState('')
  const [invited, setInvited] = useState<string[]>([])
  const [mine, setMine] = useState<string[]>([])
  const [hide, setHide] = useState(false)
  const { hidable } = useChannelLists()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const others = people.filter((p) => p.name !== me)
  const toggle = (list: string[], set: (next: string[]) => void, value: string) => set(list.includes(value) ? list.filter((v) => v !== value) : [...list, value])

  const make = async () => {
    if (!name.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      const channel = await createChannel({ name: name.trim(), purpose: purpose.trim(), invite: invited, bots: mine })
      // It is made either way: when it could not be hidden it is listed, and can be hidden from there.
      if (hide) void hideChannel(channel.id, true).catch((e: Error) => Alert.alert(t('Not saved'), e.message))
      router.replace({ pathname: '/channel/[id]', params: { id: channel.id } })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <SettingsPage title={t('New channel')}>
      <Toolbar placement="right">
        <Toolbar.Button variant="done" disabled={busy || !name.trim()} onPress={() => void make()}>{t('Make')}</Toolbar.Button>
      </Toolbar>
      {!!error && <Note tone="error">{error}</Note>}
      <Section footer={t('Its name is written in small letters, with dashes for spaces: “Familia” becomes #familia.')}>
        <Field label={t('Name')} value={name} onChange={setName} placeholder="familia" autoCapitalize="none" maxLength={40} autoFocus />
        <Field label={t('What it’s for')} value={purpose} onChange={setPurpose} placeholder={t('The house and the week')} maxLength={200} />
      </Section>

      {others.length > 0 && (
        <Section title={t('Invite people on this computer')} inset={60} footer={t('They get an invitation, to join or decline. Only people with bots on this computer can be invited.')}>
          {others.map((p) => (
            <Row key={p.name} leading={<PersonAvatar person={p.name} people={people} size={32} />} label={p.display} checked={invited.includes(p.name)} onPress={() => toggle(invited, setInvited, p.name)} />
          ))}
        </Section>
      )}

      {bots.length > 0 && (
        <Section title={t('Add your bots')} inset={60} footer={t('They read what is posted there, and work only when you ask them, by mentioning them.')}>
          {bots.map((b) => (
            <Row key={b.id} leading={<BotHead bot={b} size={32} />} label={b.name} checked={mine.includes(b.id)} onPress={() => toggle(mine, setMine, b.id)} />
          ))}
        </Section>
      )}

      {hidable && (
        <Section footer={t('For a channel your bots use between them. It moves to Hidden, at the bottom of the list of bots here and in your computer’s sidebar, and new posts are not counted. You are still told when someone mentions you.')}>
          <SwitchRow label={t('Hide from the list')} value={hide} onChange={setHide} />
        </Section>
      )}
    </SettingsPage>
  )
}
