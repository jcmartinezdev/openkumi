// One of a bot's secrets, or a new one (NEW_SECRET in place of a name): what it is, the sites it is sent to, and its
// value, which is typed here and never shown again on the phone. Only the computer that runs
// OpenKumi reads a value back. One with a user name is a login (a new one: NEW_LOGIN), which
// shows its site, its user name and its password instead.
import { useEffect, useState } from 'react'
import { Alert } from 'react-native'
import { useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router'
import * as Haptics from 'expo-haptics'
import { useBotId } from '@openkumi/client/bots'
import { NEW_LOGIN, NEW_SECRET, addLogin, addSecret, howKept, howLogins, howPasswordKept, removeSecret, saveSecret, secretStanding, siteName, useSecrets } from '@openkumi/client/secrets'
import { useStore } from '@openkumi/client/store'
import { t, tx } from '@openkumi/client/i18n'
import { Field, Note, Row, Section, SettingsPage } from '../../../../src/SettingsUi'
import { Toolbar } from '../../../../src/Toolbar'

export default function SecretPage() {
  const router = useRouter()
  const { botId: forBot, name: given } = useLocalSearchParams<{ botId: string; name: string }>()
  // Its id may change while this is open: the screen goes on with the bot.
  const botId = useBotId(forBot)
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  const { data, error: fetchError } = useSecrets(botId)
  const isNew = given === NEW_SECRET || given === NEW_LOGIN
  const secret = isNew ? undefined : data?.secrets.find((s) => s.name === given)
  const login = given === NEW_LOGIN || !!secret?.user
  const [user, setUser] = useState('')
  const [name, setName] = useState('')
  const [what, setWhat] = useState('')
  const [sites, setSites] = useState('')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // A screen that goes away with a hidden field still filled has the phone ask whether to keep "the password" in
  // Passwords. So leaving waits a moment for the field to be emptied, whichever way the screen is left.
  usePreventRemove(!!value, ({ repeat }) => (setValue(''), void setTimeout(repeat, 150)))
  // The fields start from what is kept, once that has come.
  const known = secret ? `${secret.what}\n${secret.sites.join(', ')}\n${secret.user ?? ''}` : ''
  useEffect(() => {
    if (!secret) return
    setWhat(secret.what)
    setSites(secret.sites.join(', '))
    setUser(secret.user ?? '')
  }, [known])

  // Removed here or on another device: there is nothing left to show.
  useEffect(() => void (!isNew && data && !secret && router.back()), [isNew, data, secret])
  if (!bot) return null

  const changed = login
    ? !!(sites.trim() && user.trim()) && (isNew ? !!value : !!secret && (sites !== secret.sites.join(', ') || user !== secret.user || !!value))
    : isNew ? !!(name.trim() && sites.trim() && value) : !!secret && (what !== secret.what || sites !== secret.sites.join(', ') || !!value)
  const save = async () => {
    setBusy(true)
    setError('')
    try {
      // Adding never writes over one that is there: a name that is taken is said to be.
      if (login) await (isNew ? addLogin(bot.id, { sites, user, value }) : saveSecret(bot.id, given, { sites, user, ...(value ? { value } : {}) }))
      else if (isNew) await addSecret(bot.id, { name, what, sites, value })
      else await saveSecret(bot.id, given, { what, sites, ...(value ? { value } : {}) })
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setValue('')
      // Once the field is empty, which leaving waits for (see above).
      if (isNew) setTimeout(() => router.back(), 150)
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }
  const remove = () =>
    secret &&
    Alert.alert(
      login ? t('Remove the login for {site}?', { site: siteName(secret.sites[0]) }) : t('Remove “{name}”?', { name: secret.name }),
      login
        ? t('Its password is deleted here, and {name} can no longer sign in there by itself.', { name: bot.name }) + (secret.by === 'bot' ? ' ' + t('{name} made the account itself, so the password may be written down nowhere else.', { name: bot.name }) : '')
        : t('Its value is deleted.') + ' ' + (secret.by === 'bot' ? t('{name} kept it itself, so it may be written down nowhere else.', { name: bot.name }) : t('What needs it will ask for it again.')),
      [
      { text: t('Cancel'), style: 'cancel' },
        { text: t('Remove'), style: 'destructive', onPress: () => void removeSecret(bot.id, secret.name).catch((e) => setError((e as Error).message)) },
      ],
    )

  return (
    <SettingsPage title={login ? (secret ? siteName(secret.sites[0]) : t('New login')) : isNew ? t('New secret') : given} subtitle={isNew ? bot.name : `${bot.name} · ${login ? t('Login') : t('Secret')}`} buttons={1}>
      <Toolbar placement="right">
        <Toolbar.Button variant="done" disabled={busy || !changed} onPress={() => void save()}>
          {isNew ? t('Add') : t('Save')}
        </Toolbar.Button>
      </Toolbar>
      {!!(error || fetchError) && <Note tone="error">{error || fetchError}</Note>}
      {!!secret?.problem && <Note tone="error">{secret.problem}</Note>}

      {secret && (
        <Section>
          <Row label={secret.by === 'bot' ? t('Kept by {name}', { name: bot.name }) : t('Added by you')} value={secretStanding(secret, bot.name).split(' · ')[1]} />
        </Section>
      )}

      {login ? (
        <>
          <Section footer={t('The site whose page asks for the password, exactly as its address names it. Some sign in on another address than their own, such as accounts.google.com. Separate several with commas.')}>
            <Field label={t('Site')} value={sites} placeholder="github.com" onChange={setSites} autoCapitalize="none" keyboardType="url" />
          </Section>
          <Section footer={howLogins(bot.name) + (secret ? ' ' + t('It calls this login “{name}”.', { name: secret.name }) : '')}>
            <Field label={t('User name')} value={user} placeholder={t('User name or e-mail')} onChange={setUser} autoCapitalize="none" maxLength={200} />
          </Section>
          <Section footer={`${secret ? t('Leave it empty to keep the password it has.') + ' ' : ''}${howPasswordKept(data?.kept ?? null)} ${t('A password is read back only on that computer.')}`}>
            <Field label={secret ? t('New password') : t('Password')} value={value} placeholder={secret ? t('Unchanged') : tx('a password', 'Paste or type it')} onChange={setValue} autoCapitalize="none" secure />
          </Section>
        </>
      ) : (
        <>
          <Section footer={isNew ? t('The name is what {name} calls it: lower-case letters, digits and “-”.', { name: bot.name }) : undefined}>
            {isNew && <Field label={t('Name')} value={name} placeholder="plausible" onChange={setName} autoCapitalize="none" maxLength={40} />}
            <Field label={t('What it is')} value={what} placeholder={t('Plausible API key')} onChange={setWhat} autoCapitalize="sentences" maxLength={120} />
          </Section>

          <Section footer={t('The site it is for, exactly as its address names it. It is sent nowhere else. Separate several with commas.')}>
            <Field label={t('Sent only to')} value={sites} placeholder="plausible.io" onChange={setSites} autoCapitalize="none" keyboardType="url" />
          </Section>

          <Section footer={`${secret ? t('Leave it empty to keep the value it has.') + ' ' : ''}${howKept(data?.kept ?? null)} ${t('A value is read back only on that computer.')}`}>
            <Field label={secret ? t('New value') : t('Value')} value={value} placeholder={secret ? t('Unchanged') : tx('a value', 'Paste or type it')} onChange={setValue} autoCapitalize="none" secure />
          </Section>
        </>
      )}

      {secret && (
        <Section>
          <Row label={login ? t('Remove login') : t('Remove secret')} tone="destructive" disabled={busy} onPress={remove} />
        </Section>
      )}
    </SettingsPage>
  )
}
