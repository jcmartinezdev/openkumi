// The server this phone is paired with: what the phone calls it, how the connection stands, the
// addresses it is reached at, and unpairing. Who may connect is decided only on the computer that
// runs the bots.
import { useState } from 'react'
import { Alert } from 'react-native'
import { useRouter } from 'expo-router'
import { KIND_NAMES, kindOf, ordered } from '@openkumi/client/addresses'
import { useNotSent } from '@openkumi/client/outbox'
import { useStore } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { addAddress, forget, hostOf, removeAddress, rename, useServerStatus, useSession } from '../../src/session'
import { goesToo } from '../../src/NotSent'
import { Field, Row, Section, SettingsPage, Tag } from '../../src/SettingsUi'
import { useUpdateRows } from '../../src/serverUpdate'

export default function ServerSettings() {
  const router = useRouter()
  const { server } = useSession()
  const status = useServerStatus()
  const about = useStore((s) => s.about)
  const inUse = useStore((s) => s.address)
  const notSent = useNotSent()
  const [note, setNote] = useState('')
  const updates = useUpdateRows(server?.name ?? t('The server'))
  if (!server) return null
  const host = hostOf(server)

  const unpair = () =>
    Alert.alert(t('Unpair this phone?'), [t('The phone forgets {name}. To use it again, pair it again with a new code.', { name: server.name }), goesToo(notSent)].filter(Boolean).join(' '), [
      { text: t('Cancel'), style: 'cancel' },
      // Back to the first screen before the server is forgotten, which then makes way for the welcome.
      { text: t('Unpair'), style: 'destructive', onPress: () => (router.dismissAll(), void forget()) },
    ])

  const add = async (address: string) => {
    if (!address) return
    setNote('')
    try {
      const { checked } = await addAddress(address)
      if (!checked) setNote(t('Added. Nothing answers there right now: it is sent this phone’s key only once it has shown it is {name}.', { name: server.name }))
    } catch (e) {
      Alert.alert(t('That address was not added'), (e as Error).message)
    }
  }
  const remove = (url: string) =>
    Alert.alert(t('Remove this address?'), new URL(url).host, [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Remove'), style: 'destructive', onPress: () => void removeAddress(url) },
    ])

  return (
    <SettingsPage title={server.name} subtitle={t('Server')}>
      <Section footer={t('What this phone calls it. Leave it empty to show its address.')}>
        <Field label={t('Name')} value={server.name === host ? '' : server.name} placeholder={host} onCommit={(name) => void rename(name)} />
      </Section>

      <Section title={t('Connection')}>
        <Row label={t('Status')} value={status.word} />
        {!!inUse && <Row label={t('Through')} detail={new URL(inUse).host} value={t(KIND_NAMES[kindOf(inUse)])} />}
        {!!about.timeZone && <Row label={t('Time zone')} value={about.timeZone} />}
      </Section>

      {updates && (
        <Section title={t('Updates')} footer={updates.footer}>
          {updates.rows}
        </Section>
      )}

      <Section
        title={t('Addresses')}
        footer={
          note ||
          t('Tried from the top: the home network, then Tailscale, then the rest. The ones the server reports itself stay up to date by themselves. This phone’s key goes to an address only after whatever answers there has shown it is {name}. Plain http works only at home; anywhere else, Tailscale included, the address needs https.', { name: server.name })
        }
      >
        {ordered(server.addresses).map((url) => {
          const found = server.addresses.find((a) => a.url === url)?.found
          const removable = !found && server.addresses.length > 1
          return (
            <Row
              key={url}
              label={new URL(url).host}
              detail={[t(KIND_NAMES[kindOf(url)]), found && t('reported by the server')].filter(Boolean).join(' · ')}
              trailing={url === inUse && <Tag>{t('In use')}</Tag>}
              onPress={removable ? () => remove(url) : undefined}
              accessibilityHint={removable ? t('Removes this address') : undefined}
            />
          )
        })}
        <Field key={server.addresses.length} label={t('Add')} value="" placeholder="https://mac-mini.tail1234.ts.net" autoCapitalize="none" keyboardType="url" onCommit={(address) => void add(address)} />
      </Section>

      <Section footer={t('This phone has a key of its own, kept in its keychain. The computer can shut it out at any time, in Settings › Profile & devices.')}>
        <Row label={t('Unpair this phone')} tone="destructive" onPress={unpair} />
      </Section>
    </SettingsPage>
  )
}
