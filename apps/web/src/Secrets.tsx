// A bot's secrets, as its owner looks after them: what each is, where it may be sent, who put it
// there and when it was last used. A value is typed in here and is not sent back, except to be
// read on the computer that runs OpenKumi. The bot itself only ever has the names. The ones with a
// user name are its logins, listed first: accounts it signs in to by itself.
import { type FormEvent, useState } from 'react'
import type { Bot, Secret } from '@openkumi/shared'
import { addLogin, addSecret, howKept, howLogins, loginsOf, plainSecretsOf, removeSecret, saveSecret, secretStanding, showSecret, siteName, useSecrets } from '@openkumi/client/secrets'
import { t } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { CopyButton, Page, Row, Section, onServer } from './settingsUi'

/** The fields of a secret: all of them for a new one; for one that is there, everything but its name, and a value only to replace it. */
function SecretForm({ bot, secret, done }: { bot: Bot; secret?: Secret; done: () => void }) {
  const [name, setName] = useState('')
  const [what, setWhat] = useState(secret?.what ?? '')
  const [sites, setSites] = useState(secret?.sites.join(', ') ?? '')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    // Adding never writes over one that is there: a name that is taken is said to be.
    ;(secret ? saveSecret(bot.id, secret.name, { what, sites, ...(value ? { value } : {}) }) : addSecret(bot.id, { name, what, sites, value }))
      .then(done, (e) => setError(e.message))
      .finally(() => setBusy(false))
  }
  const which = secret ? `“${secret.name}”` : t('new secret')
  return (
    <form className="secret-form" onSubmit={save}>
      {!secret && (
        <label>
          {t('Name')}
          <input className="set-input" autoFocus autoCapitalize="off" spellCheck={false} aria-label={t('Name of the new secret')} placeholder="plausible" value={name} onChange={(e) => setName(e.target.value)} />
          <small>{t('What {name} calls it. Lower-case letters, digits and “-”.', { name: bot.name })}</small>
        </label>
      )}
      <label>
        {t('What it is')}
        <input className="set-input" aria-label={t('What it is: {which}', { which })} placeholder={t('Plausible API key')} value={what} onChange={(e) => setWhat(e.target.value)} />
      </label>
      <label>
        {t('Sent only to')}
        <input className="set-input" autoCapitalize="off" spellCheck={false} aria-label={t('Sites it is sent to: {which}', { which })} placeholder="plausible.io" value={sites} onChange={(e) => setSites(e.target.value)} />
        <small>{t('The site it is for, exactly as its address names it. Separate several with commas.')}</small>
      </label>
      <label>
        {secret ? t('New value') : t('Value')}
        <input className="set-input" type="password" autoComplete="off" spellCheck={false} aria-label={t('Value: {which}', { which })} placeholder={secret ? t('Leave empty to keep the one it has') : t('Paste or type it here')} value={value} onChange={(e) => setValue(e.target.value)} />
      </label>
      {error && <small className="err">{error}</small>}
      <div className="secret-form-actions">
        <button type="submit" className="primary" disabled={busy || (!secret && (!name.trim() || !value || !sites.trim()))}>{secret ? t('Save') : t('Add secret')}</button>
        <button type="button" className="ghost" disabled={busy} onClick={done}>{t('Cancel')}</button>
      </div>
    </form>
  )
}

/** The fields of a login: the site its form is on, the user name and the password. One that is there keeps its password unless a new one is typed. */
function LoginForm({ bot, login, done }: { bot: Bot; login?: Secret; done: () => void }) {
  const [sites, setSites] = useState(login?.sites.join(', ') ?? '')
  const [user, setUser] = useState(login?.user ?? '')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    ;(login ? saveSecret(bot.id, login.name, { sites, user, ...(value ? { value } : {}) }) : addLogin(bot.id, { sites, user, value }))
      .then(done, (e) => setError(e.message))
      .finally(() => setBusy(false))
  }
  const which = login ? `“${login.name}”` : t('new login')
  return (
    <form className="secret-form" onSubmit={save}>
      <label>
        {t('Site')}
        <input className="set-input" autoFocus={!login} autoCapitalize="off" spellCheck={false} aria-label={t('Site: {which}', { which })} placeholder="github.com" value={sites} onChange={(e) => setSites(e.target.value)} />
        <small>{t('The site whose page asks for the password, exactly as its address names it. Some sign in on another address than their own, such as accounts.google.com. Separate several with commas.')}</small>
      </label>
      <label>
        {t('User name')}
        <input className="set-input" autoComplete="off" autoCapitalize="off" spellCheck={false} aria-label={t('User name: {which}', { which })} placeholder={t('User name or e-mail')} value={user} onChange={(e) => setUser(e.target.value)} />
        <small>{t('{name} is told this, and never the password.', { name: bot.name })}</small>
      </label>
      <label>
        {login ? t('New password') : t('Password')}
        <input className="set-input" type="password" autoComplete="off" spellCheck={false} aria-label={t('Password: {which}', { which })} placeholder={login ? t('Leave empty to keep the one it has') : t('Paste or type it here')} value={value} onChange={(e) => setValue(e.target.value)} />
      </label>
      {error && <small className="err">{error}</small>}
      <div className="secret-form-actions">
        <button type="submit" className="primary" disabled={busy || !sites.trim() || !user.trim() || (!login && !value)}>{login ? t('Save') : t('Add login')}</button>
        <button type="button" className="ghost" disabled={busy} onClick={done}>{t('Cancel')}</button>
      </div>
    </form>
  )
}

function SecretRow({ bot, secret }: { bot: Bot; secret: Secret }) {
  const [changing, setChanging] = useState(false)
  const [shown, setShown] = useState<string | null>(null)
  const [error, setError] = useState('')
  const show = () => (shown === null ? showSecret(bot.id, secret.name).then((value) => (setError(''), setShown(value)), (e) => setError(e.message)) : setShown(null))
  const login = !!secret.user
  const remove = () =>
    confirm(
      login
        ? t('Remove the login “{name}” ({user}) from {bot}? Its password is deleted here, and {bot} can no longer sign in to {sites} by itself. {by, select, bot {{bot} made the account itself, so the password may be written down nowhere else.} other {}}', { name: secret.name, user: secret.user, bot: bot.name, sites: secret.sites.join(', '), by: secret.by })
        : t('Remove “{name}” from {bot}’s secrets? Its value is deleted. {by, select, bot {{bot} kept it itself, so it may be written down nowhere else.} other {What needs it will ask for it again.}}', { name: secret.name, bot: bot.name, by: secret.by }),
    ) && removeSecret(bot.id, secret.name).catch((e) => setError(e.message))
  return (
    <Row
      title={<><Icon name={login ? 'person' : 'key'} size={15} />{login ? t('{user} at {site}', { user: secret.user, site: siteName(secret.sites[0]) }) : secret.name}</>}
      description={`${secret.what ? `${secret.what}. ` : ''}${login ? t('Called “{name}”. The password is entered only on {sites}.', { name: secret.name, sites: secret.sites.join(', ') }) : t('Sent only to {sites}.', { sites: secret.sites.join(', ') })}`}
      status={secret.problem ? <span className="err">{secret.problem}</span> : error ? <span className="err">{error}</span> : secretStanding(secret, bot.name)}
      control={
        <>
          {/* Only the computer that runs OpenKumi is given a value to show. */}
          {onServer() && !secret.problem && (
            <button
              className="ghost"
              aria-label={shown === null ? (login ? t('Show the password of {name}', { name: secret.name }) : t('Show the value of {name}', { name: secret.name })) : login ? t('Hide the password of {name}', { name: secret.name }) : t('Hide the value of {name}', { name: secret.name })}
              aria-expanded={shown !== null}
              onClick={show}
            >
              {shown === null ? t('Show') : t('Hide')}
            </button>
          )}
          <button className="ghost" aria-label={t('Change {name}', { name: secret.name })} aria-expanded={changing} onClick={() => setChanging(!changing)}>{secret.problem ? t('Enter it again') : t('Change')}</button>
          <button className="ghost" aria-label={t('Remove {name}', { name: secret.name })} onClick={remove}>{t('Remove')}</button>
        </>
      }
    >
      {shown !== null && (
        <div className="secret-value">
          <code>{shown}</code>
          <CopyButton text={shown} label={t('Copy')} />
        </div>
      )}
      {/* What was shown may be the value from before the change. */}
      {changing && (login ? <LoginForm bot={bot} login={secret} done={() => (setChanging(false), setShown(null))} /> : <SecretForm bot={bot} secret={secret} done={() => (setChanging(false), setShown(null))} />)}
    </Row>
  )
}

export function Secrets({ bot }: { bot: Bot }) {
  const { data, error, loading } = useSecrets(bot.id)
  // Still on its way, or asked for again (after a reconnect or a change): an empty list from before is not said to be empty now.
  const waiting = !error && (!data || loading)
  const [adding, setAdding] = useState(false)
  const [addingLogin, setAddingLogin] = useState(false)
  const logins = data ? loginsOf(data.secrets) : []
  const secrets = data ? plainSecretsOf(data.secrets) : []
  return (
    <Page>
      <p className="set-intro">
        {howKept(data?.kept ?? null)}
        {!onServer() && ` ${t('A value can be read back only on that computer.')}`}
      </p>
      {error && <div className="notice error">{error}</div>}
      <Section title={t('Logins')} action={!addingLogin && data ? <button onClick={() => setAddingLogin(true)}><Icon name="plus" size={14} /> {t('Add a login')}</button> : undefined}>
        {addingLogin && (
          <Row title={t('New login')} description={howLogins(bot.name)}>
            <LoginForm bot={bot} done={() => setAddingLogin(false)} />
          </Row>
        )}
        {logins.map((login) => <SecretRow key={login.name} bot={bot} secret={login} />)}
        {data && !waiting && !logins.length && !addingLogin && (
          <Row title={t('None yet')} description={`${howLogins(bot.name)} ${t('Add one here, or sign in yourself in {name}’s browser and say yes when you are asked whether to save it.', { name: bot.name })}`} />
        )}
        {waiting && !logins.length && !addingLogin && <Row title={t('Loading…')} />}
      </Section>
      <Section title={t('Secrets')} action={!adding && data ? <button onClick={() => setAdding(true)}><Icon name="plus" size={14} /> {t('Add a secret')}</button> : undefined}>
        {adding && (
          <Row title={t('New secret')} description={t('An API key, a password or a token for {name} to work with.', { name: bot.name })}>
            <SecretForm bot={bot} done={() => setAdding(false)} />
          </Row>
        )}
        {secrets.map((secret) => <SecretRow key={secret.name} bot={bot} secret={secret} />)}
        {data && !waiting && !secrets.length && !adding && (
          <Row title={t('None yet')} description={t('{name} asks for one in the conversation when a task needs it, and you type it into a card there. Or add one here.', { name: bot.name })} />
        )}
        {waiting && !secrets.length && !adding && <Row title={t('Loading…')} />}
      </Section>
    </Page>
  )
}
