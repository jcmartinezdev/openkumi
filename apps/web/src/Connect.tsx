// OpenKumi Connect in the window: a service people sign in to, so that their own devices reach
// their bots without a pairing code, and an admin says who has bots on which computer. None of it
// is there unless a setting names the service (or this computer is registered with it already).
// - Settings › Connect, in the app on the computer that runs the bots: registering that computer,
//   how it stands, and taking it out again. Nobody signs in there: the computer shows a code, and
//   an admin types it on the service's web page. People are looked after on that page, not here.
// - "Sign in", beside the pairing code, as a way to add environments: on the first screen and
//   under Settings › Environments. The app behind the window does it (apps/desktop/src/connect.ts).
import { useEffect, useRef, useState } from 'react'
import type { ConnectStatus } from '@openkumi/shared'
import type { SignedInPlace } from '@openkumi/shared/desktop'
import { shownName } from '@openkumi/shared/people'
import { usePeople } from '@openkumi/client/channels'
import { locale, richText, t } from '@openkumi/client/i18n'
import { ago } from '@openkumi/client/serverUpdate'
import { desktop, reason, useDesktop } from './desktop'
import { Icon } from './Icon'
import { CopyButton, Page, Pick, Qr, Row, Section, useSetting } from './settingsUi'
import { api, openSettings, useStore } from './store'

const clock = (time: number) => new Date(time).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' })
/** When a sign-in that waits runs out: the hour when that is within a day, the day otherwise. */
const until = (time: number) => (time - Date.now() < 24 * 60 * 60_000 ? new Date(time).toLocaleString(locale(), { weekday: 'long', hour: 'numeric', minute: '2-digit' }) : new Date(time).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }))
const day = (time: number) => new Date(time).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })
/** An address as it is read: without what every one of them starts with. */
const read = (url: string) => url.replace(/^https?:\/\//, '')
/** The answer "nobody here" to who is registering. */
const NOBODY = ''

// ---- Settings › Connect

export function ConnectPage() {
  const app = useDesktop()
  const about = useStore((s) => s.about)
  const connected = useStore((s) => s.connected)
  const lan = useSetting('lan')
  const displays = usePeople()
  /** Whose bots the window shows, by their name on this computer, and everyone who has bots here. */
  const me = app.connection?.person ?? about.person ?? ''
  const everyone = app.local.people?.length ? app.local.people : me ? [me] : []
  const called = (name: string) => displays.find((p) => p.name === name)?.display || shownName(name)
  const [status, setStatus] = useState<ConnectStatus | null>(null)
  const [claims, setClaims] = useState(me)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  /** What went wrong the last time it was asked how it stands: gone again once it answers. */
  const [away, setAway] = useState('')
  const [note, setNote] = useState('')
  /** Counts what was asked for here, so that an answer from before it is not shown over its own. */
  const turn = useRef(0)

  // How it stands: asked when the page opens, every few seconds while a code waits to be typed
  // (the server asks the service then), and now and then otherwise.
  const waits = status?.state === 'asking'
  useEffect(() => {
    if (!connected) return
    let current = true
    const load = async () => {
      const asked = turn.current
      const now = await api<ConnectStatus>('GET', '/api/connect').catch((e) => (current && asked === turn.current && setAway(e.message), null))
      if (!now || !current || asked !== turn.current) return
      setAway('')
      setStatus(now)
    }
    void load()
    const timer = setInterval(load, waits ? 3000 : 30_000)
    return () => {
      current = false
      clearInterval(timer)
    }
  }, [connected, waits])

  const change = async <T extends ConnectStatus>(work: () => Promise<T>): Promise<T | null> => {
    turn.current++
    setError('')
    setAway('')
    setNote('')
    setBusy(true)
    try {
      const now = await work()
      setStatus(now)
      return now
    } catch (e) {
      setError((e as Error).message)
      return null
    } finally {
      turn.current++
      setBusy(false)
    }
  }
  const register = (who = claims) => void change(() => api<ConnectStatus>('POST', '/api/connect/registration', { claims: who || null }))
  const answer = (yes: boolean) => void change(() => api<ConnectStatus>('POST', '/api/connect/claim', { yes, id: status?.claim?.id }))
  const unregister = async () => {
    if (!confirm(t('Take this computer out of {group}? Everyone’s bots, data and devices stay as they are. People can no longer get in by signing in until it is registered again.', { group: status?.group ?? 'OpenKumi Connect' }))) return
    const now = await change(() => api<ConnectStatus & { told?: boolean; why?: string }>('DELETE', '/api/connect'))
    if (now && now.told === false) setNote(t('OpenKumi Connect could not be told: {why} This computer has forgotten its key all the same. An admin can take it off the list on the Connect page.', { why: now.why ?? '' }))
  }

  const wrong = error || away
  if (!status) return <Page>{wrong ? <div className="notice error">{wrong}</div> : <p className="set-intro">{t('Checking…')}</p>}</Page>

  const web = status.web ?? ''
  const link = (words: string) => <a href={web} target="_blank" rel="noreferrer">{words}</a>
  const told = (
    <Section title={t('What the service is told')}>
      <Row
        id="connect-told"
        title={t('About this computer, and never what is on it')}
        description={t('This computer’s name, its system and OpenKumi version, its addresses on your home network, and for each person with bots here: their name, the port of their server, the account they are tied to, and their devices’ names, with how and when each got in and when it was last here. Never your bots, conversations, files, keys or pairing codes.')}
      />
    </Section>
  )

  if (status.state === 'registered') {
    const { claim } = status
    const group = status.group ?? ''
    const lanOn = about.lanForced || lan.value
    return (
      <Page>
        {wrong && <div className="notice error">{wrong}</div>}
        {status.unchecked && <div className="notice">{t('This computer is registered, but who typed the code could not be checked, so {person} was not tied to an account. To tie them, unregister this computer and register it again.', { person: called(status.unchecked) })}</div>}
        {claim && (
          <Section title={t('One more answer, at this computer')}>
            <Row
              id="connect-claim"
              title={t('{email} typed the code. Is that {person}?', { email: claim.email, person: called(claim.person) })}
              description={t('On yes, {person}’s bots here belong to that account: their devices get in by signing in with it. On no, this computer stays registered and nobody here is tied to an account.', { person: called(claim.person) })}
              status={t('The email is as the sign-in itself signed it, which this computer checked. The service cannot make one up.')}
              control={
                <>
                  <button disabled={busy} onClick={() => answer(false)}>{t('No')}</button>
                  <button className="primary" disabled={busy} onClick={() => answer(true)}>{t('Yes, tie them')}</button>
                </>
              }
            />
          </Section>
        )}
        <Section title="OpenKumi Connect">
          <Row
            id="connect"
            title={<><Icon name="monitor" size={15} />{status.computer}<span className="pill good">{t('Registered')}</span></>}
            description={
              status.by
                ? t('In {group} · added {date} by {email}', { group, date: day(status.registeredAt ?? Date.now()), email: status.by })
                : t('In {group} · added {date}', { group, date: day(status.registeredAt ?? Date.now()) })
            }
            status={status.touchedAt ? t('Last in touch with Connect {when}. No account is signed in on this computer.', { when: ago(status.touchedAt) }) : t('No account is signed in on this computer.')}
          />
          <Row
            id="connect-people"
            title={t('People, invitations and admins')}
            description={t('Looked after on the Connect page, by an admin of {group}.', { group })}
            control={<a className="button" href={web} target="_blank" rel="noreferrer"><Icon name="link" size={14} /> {t('Open Connect')}</a>}
          />
          {me && !claim && (
            <Row
              id="connect-account"
              title={t('{name}’s bots here', { name: called(me) })}
              description={status.account ? t('Belong to {account}. Their devices get in by signing in with it, and with a pairing code as before.', { account: status.account }) : t('Not tied to an account. Their devices are paired with a code, as before.')}
              status={status.account && !lanOn ? t('“Let other devices connect” is off for them, so no other device reaches these bots yet.') : undefined}
              control={status.account && !lanOn && <button onClick={() => openSettings('profile')}>{t('Profile & devices')}</button>}
            />
          )}
        </Section>
        <Section title={t('Unregister')}>
          <Row
            id="connect-unregister"
            title={t('Unregister this computer')}
            description={t('Takes it out of {group}. Everyone’s bots and data stay here, and devices that are already in stay in. No sign-in is asked for: being at this computer is enough.', { group })}
            control={<button className="danger" disabled={busy} onClick={() => void unregister()}>{t('Unregister')}</button>}
          />
        </Section>
        {told}
      </Page>
    )
  }

  const who = (
    <Row
      id="connect-who"
      title={t('Who is registering')}
      description={t('The person here that whoever types the code is. After a yes at this computer, their bots here belong to the account that typed it. Choose “nobody here” if you only look after this computer.')}
      control={
        <Pick
          label={t('Who is registering')}
          value={claims}
          disabled={busy}
          options={[...everyone.map((name) => [name, called(name)] as const), [NOBODY, t('nobody here')] as const]}
          // A code that is shown was asked for with the answer before: a new one takes its place.
          onChange={(next) => (setClaims(next), waits && register(next))}
        />
      }
    />
  )
  return (
    <Page>
      {wrong && <div className="notice error">{wrong}</div>}
      {note && <div className="notice">{note}</div>}
      {status.state === 'gone' && (
        <div className="notice">
          {status.why === 'replaced'
            ? t('OpenKumi Connect no longer takes this computer’s key: a newer registration took its place. Everyone’s bots, data and devices here are as they were, and it can be registered again.')
            : t('OpenKumi Connect no longer knows this computer: an admin took it off the list there. Everyone’s bots, data and devices here are as they were, and it can be registered again.')}
        </div>
      )}
      {status.state === 'unregistered' && status.ended && <div className="notice">{status.ended === 'refused' ? t('The last code was turned down on the Connect page.') : t('The last code was not typed in time.')}</div>}
      {status.state === 'asking' && status.code ? (
        <Section title={t('Register this computer')} action={<button className="ghost" disabled={busy} onClick={() => register()}><Icon name="reload" size={14} /> {t('New code')}</button>}>
          <Row
            id="connect"
            title={t('Type this code on the Connect page')}
            description={richText('On another device, sign in at {address}, choose “Add a computer” and type this code. Or scan the picture with your phone.', { address: link(read(web)) })}
          >
            <div className="set-below set-links">
              <div className="set-link-row">
                <span className="faint">{t('Code')}</span>
                <code className="pair-code">{status.code}</code>
                <CopyButton text={status.code} />
              </div>
              <div className="pair-qr">
                <Qr text={`${web}/add?code=${encodeURIComponent(status.code)}`} label={t('The code as a QR code')} />
                <p className="faint">{t('The picture opens the Connect page with the code filled in. You still have to be signed in there as an admin, and say yes.')}</p>
              </div>
              <p className="faint">{t('The code works once, until {time}. Waiting for it to be typed on the Connect page…', { time: clock(status.expiresAt ?? Date.now()) })}</p>
            </div>
          </Row>
          {who}
        </Section>
      ) : (
        <Section title="OpenKumi Connect">
          <Row
            id="connect"
            title={t('Register this computer')}
            description={t('People with bots here can then get in by signing in, with no pairing codes, and you invite and remove people from a web page. The bots, and everything they hold, stay on this computer.')}
            status={t('Makes a code to type on the Connect page. No account is signed in here, and pairing codes keep working as before.')}
            control={<button className="primary" disabled={busy} onClick={() => register()}>{busy ? t('Asking for a code…') : status.state === 'gone' ? t('Register it again') : t('Register this computer')}</button>}
          />
          {who}
        </Section>
      )}
      {told}
    </Page>
  )
}

// ---- Sign in: another way to add environments

type Found = { email?: string; places: SignedInPlace[] }

/** Signing in, from where it is offered: `start` opens the computer's browser, and `found` is what came of it. */
export function useSignIn() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [found, setFound] = useState<Found | null>(null)
  /** Started again, the sign-in before is given up: only the last one's outcome is shown. */
  const turn = useRef(0)
  const start = async () => {
    const mine = ++turn.current
    setError('')
    setFound(null)
    setBusy(true)
    try {
      const now = await desktop.connect!.signIn()
      if (mine === turn.current) setFound(now)
    } catch (e) {
      if (mine === turn.current) setError(reason(e))
    } finally {
      if (mine === turn.current) setBusy(false)
    }
  }
  return { busy, error, found, start }
}

/** Whether signing in is offered: a setting names the service, and the app is new enough to do it. */
export const useCanSignIn = () => !!useDesktop().connect && !!desktop.connect

const PLACE: Record<SignedInPlace['state'], { pill: string; label: string }> = {
  added: { pill: 'good', label: t('Added') },
  waiting: { pill: 'warn', label: t('Waiting') },
  here: { pill: '', label: t('This computer') },
  failed: { pill: 'bad', label: t('Not added') },
}

/** What a sign-in found, place by place: a person's bots on a computer. */
function Places({ found }: { found: Found }) {
  const app = useDesktop()
  const [error, setError] = useState('')
  /** One that waited when it was found may have been added since, or forgotten: the list goes on saying how each stands. */
  const now = (place: SignedInPlace): SignedInPlace | null => {
    if (place.state !== 'waiting' || app.connect?.waiting.some((waits) => waits.id === place.id)) return place
    const environment = app.environments.find((e) => e.signedIn?.place === place.id)
    return environment ? { ...place, state: 'added', environment: environment.id } : null
  }
  const places = found.places.map(now).filter((place) => !!place)
  const about = (place: SignedInPlace) => {
    const names = { group: place.group, computer: place.computer }
    if (place.state === 'added') return t('In {group}. It showed it is {computer}, checked your sign-in itself, and gave this computer a key of its own.', names)
    if (place.state === 'waiting') return t('In {group}, and not reached from this network. It is added by itself the first time this computer is on the same network as {computer}.', names)
    if (place.state === 'here') return t('In {group}. These bots are on this computer: the local environment shows them already.', names)
    return place.error ?? ''
  }
  return (
    <div className="set-below set-links signed-in">
      <p className="faint">
        {found.email ? t('Signed in as {email}.', { email: found.email }) : t('Signed in.')}
        {!found.places.length && <> {t('No computer has bots of this account yet. If you were invited a moment ago, sign in again shortly.')}</>}
      </p>
      {places.map((place) => (
        <div key={place.id} className="signed-in-place">
          <Icon name="monitor" size={15} />
          <div className="grow">
            <strong>{place.name}</strong>
            <span className={`pill ${PLACE[place.state].pill}`}>{PLACE[place.state].label}</span>
            <p className="faint">{about(place)}</p>
          </div>
          {place.state === 'added' && place.environment && app.current !== place.environment && <button onClick={() => void desktop.open(place.environment!)}>{t('Open')}</button>}
          {place.state === 'waiting' && <button onClick={() => void desktop.connect!.forget(place.id).then(() => setError(''), (e) => setError(reason(e)))}>{t('Forget')}</button>}
        </div>
      ))}
      {error && <div className="notice error">{error}</div>}
      {places.some((place) => place.state === 'waiting') && (
        <p className="faint">
          {t('Your sign-in is kept on this computer only until what waits has been added, and then thrown away. The keys are what let this computer in from then on.')}
          {app.connect?.until && <> {t('It waits until {when}. After that, sign in again.', { when: until(app.connect.until) })}</>}
        </p>
      )}
    </div>
  )
}

/** The row that signs in, with what came of it under it. */
export function SignInRow({ signing }: { signing: ReturnType<typeof useSignIn> }) {
  const { busy, error, found, start } = signing
  return (
    <Row
      id="sign-in"
      title={<><Icon name="login" size={15} />{t('Sign in')}</>}
      description={t('With your OpenKumi Connect account. Every computer that has bots of yours is found and added, with nothing to type.')}
      status={busy ? t('Your browser opened for you to sign in. This goes on by itself once you are back.') : t('Opens your browser. For now, a computer is only reached on its own network.')}
      control={<button className={busy ? '' : 'primary'} onClick={() => void start()}>{busy ? t('Open the browser again') : found ? t('Sign in again') : t('Sign in')}</button>}
    >
      {error && <div className="notice error">{error}</div>}
      {found && <Places found={found} />}
    </Row>
  )
}

/**
 * The places a sign-in found that could not be reached yet. Each is added by itself once it can be,
 * or forgotten here. `without` are the ones a sign-in's own list, shown beside this, already says it of.
 */
export function WaitingPlaces({ without }: { without?: SignedInPlace[] }) {
  const app = useDesktop()
  const [error, setError] = useState('')
  const waiting = (app.connect?.waiting ?? []).filter((place) => !without?.some((listed) => listed.id === place.id))
  if (!waiting.length) return null
  return (
    <>
      {error && <div className="notice error">{error}</div>}
      {waiting.map((place) => (
        <Row
          key={place.id}
          title={<><Icon name="monitor" size={15} />{place.name}<span className="pill warn">{t('Waiting for its network')}</span></>}
          description={t('Not reached yet. It is added the first time this computer is on the same network as {computer}.', { computer: place.computer })}
          status={app.connect?.until ? t('It waits until {when}. After that, sign in again.', { when: until(app.connect.until) }) : undefined}
          control={<button onClick={() => void desktop.connect!.forget(place.id).then(() => setError(''), (e) => setError(reason(e)))}>{t('Forget')}</button>}
        />
      ))}
    </>
  )
}
