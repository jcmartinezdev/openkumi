// How a bot may use one of its superpowers, on that superpower's page in the bot's settings. Every
// superpower with actions has a choice for each: on its own, ask me first, or never. The calendars
// and the mailboxes have more: the calendars or folders the bot sees, and what happens to a mail it
// writes. Google Search Console shows the sites the account has there, which only Google decides. Apple's are activated with an app-specific password, which the owner makes at Apple and
// gives here (PasswordActivate); it is tried before it is kept, and the bot never sees it. Google's
// are activated by signing in with a Google Account in the owner's own browser (AccountActivate),
// and Google has questions of its own about what a bot reads, which the owner answers here too.
import { type FormEvent, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Allowance, Bot, CalendarChoice, PowerSettings, PowerSettingsView, SiteChoice, Superpower } from '@openkumi/shared'
import { ALLOWANCES, type ReadingQuestion, SENDING, aboutReading, givePassword, giveUpPassword, passwordName, usePowerSettings } from '@openkumi/client/approvals'
import { ServiceQuestionCard } from './Approvals'
import { desktop, reason } from './desktop'
import { Icon } from './Icon'
import { Dialog } from './Modals'
import { Field, Pick as Select, Row, Section, Switch } from './settingsUi'
import { onSignInReturned, serverNow, startedHere, stateOf } from './signIn'
import { api } from './store'

/** On its own, ask me first, or never: one action's choice. `noOwn` when the service asks every time, so the bot can never do it alone. */
function Choice({ value, set, label, noOwn }: { value: Allowance; set: (value: Allowance) => void; label: string; noOwn?: boolean }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {ALLOWANCES.map(([id, name]) => (
        <button key={id} className={value === id ? 'active' : ''} aria-pressed={value === id} disabled={noOwn && id === 'own'} title={noOwn && id === 'own' ? 'It always needs your yes' : undefined} onClick={() => value !== id && set(id)}>
          {name}
        </button>
      ))}
    </div>
  )
}

/** A day as the settings say it ("1 Mar", with its year when it is not this one). */
const dayOf = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(new Date(at).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })

/**
 * The questions a service has for the owner before a bot may read what others sent or made, put to
 * them one at a time, each with the service's own words and choices. `settled` once it asks no more.
 */
function ReadingQuestions({ bot, power, settled }: { bot: Bot; power: Superpower; settled: () => void }) {
  const by = power.signInWith?.name ?? power.name
  const [now, setNow] = useState<ReadingQuestion | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const take = (next: ReadingQuestion) => {
    setNow(next)
    if (next.done || !next.question) settled()
  }
  useEffect(() => {
    let current = true
    aboutReading(bot.id, power.id).then(
      (next) => current && take(next),
      (e: Error) => current && (setError(e.message), settled()),
    )
    return () => {
      current = false
    }
  }, [bot.id, power.id])
  const answer = (option: string) => {
    if (!now?.token || busy) return
    setBusy(true)
    setError('')
    aboutReading(bot.id, power.id, { token: now.token, option })
      .then(take, (e: Error) => (setError(e.message), settled()))
      .finally(() => setBusy(false))
  }
  if (error) return <div className="notice error">{error}</div>
  if (!now) return <p className="activate-wait"><span className="spinner" /> Asking {by}…</p>
  if (now.done || !now.question) return <p className="activate-done"><Icon name="check" size={16} /> {by} has nothing more to ask about reading.</p>
  return <ServiceQuestionCard question={now.question} where={power.name} busy={busy} prefer="ALLOW_TOOL_ALWAYS" answer={answer} />
}

/**
 * What a service itself asks before a bot reads what other people sent or made: until when the
 * owner's yes holds, and, while the service still asks each time, a way to answer its questions now.
 */
function ReadingRow({ bot, power, view }: { bot: Bot; power: Superpower; view: PowerSettingsView }) {
  const [asking, setAsking] = useState(false)
  const [settled, setSettled] = useState(false)
  const by = power.signInWith?.name ?? power.name
  const calendar = power.builtin === 'calendar'
  const until = view.reading?.until ?? null
  const close = () => (setAsking(false), setSettled(false))
  return (
    <>
      <Row
        title={calendar ? 'Events other people made' : 'Mail from other people'}
        description={`${by} asks before an app may read ${calendar ? 'an event someone else put in your calendar' : 'mail someone sent you'}, and keeps your yes for 90 days. Until you say yes, it leaves ${calendar ? 'those events' : 'that mail'} out of what ${bot.name} finds.`}
        control={until ? <span className="pill good">Allowed until {dayOf(until)}</span> : <button onClick={() => setAsking(true)}>Answer {by}’s questions</button>}
      />
      {asking &&
        createPortal(
          <Dialog title={`${by}’s questions about reading`} close={close} wide>
            <div className="form activate">
              <p className="muted">Pick “Always allow this tool” and {by} stops asking for 90 days, which {by} has no way to take back sooner. These are {by}’s words and {by}’s choices.</p>
              <ReadingQuestions bot={bot} power={power} settled={() => setSettled(true)} />
              <div className="actions">
                <span className="grow" />
                <button className={settled ? 'primary' : 'ghost'} onClick={close}>{settled ? 'Done' : 'Not now'}</button>
              </div>
            </div>
          </Dialog>,
          document.body,
        )}
    </>
  )
}

/** The calendars of an account, and whether the bot sees and changes each. */
function CalendarTable({ bot, calendars, change, where = 'iCloud' }: { bot: Bot; calendars: CalendarChoice[]; change: (patch: Record<string, unknown>) => void; where?: string }) {
  if (!calendars.length) return <Row title="No calendars" description="The account has no calendars with events in them." />
  const set = (c: CalendarChoice, patch: Partial<Pick<CalendarChoice, 'sees' | 'changes'>>) => change({ calendars: [{ id: c.id, ...patch }] })
  return (
    <div className="cal-table">
      <div className="cal-row cal-headrow">
        <span>Calendar</span>
        <span>Sees it</span>
        <span>Changes it</span>
      </div>
      {calendars.map((c) => (
        <div key={c.id} className="cal-row">
          <span className="cal-name">
            <i style={{ background: c.color || 'var(--faint)' }} />
            {c.name}
            {c.readOnly && <small>Read-only at {where}</small>}
          </span>
          <span>
            <Switch label={`${bot.name} sees ${c.name}`} checked={c.sees} onChange={(sees) => set(c, { sees, ...(sees ? {} : { changes: false }) })} />
          </span>
          <span>
            <Switch label={`${bot.name} changes ${c.name}`} checked={c.changes} disabled={c.readOnly || !c.sees} onChange={(changes) => set(c, { changes })} />
          </span>
        </div>
      ))}
    </div>
  )
}

/** The folders of a mailbox, as chips to tick: the ones the bot reads. */
function FolderChips({ folders, change }: { folders: NonNullable<PowerSettings['folders']>; change: (patch: Record<string, unknown>) => void }) {
  return (
    <div className="power-chips" role="group" aria-label="Folders it reads">
      {folders.map((f) => (
        <button key={f.path} className={`power-chip ${f.reads ? 'on' : ''}`} aria-pressed={f.reads} onClick={() => change({ folders: [{ path: f.path, reads: !f.reads }] })}>
          {f.reads && <Icon name="check" size={12} />}
          {f.name}
        </button>
      ))}
    </div>
  )
}

/** What happens to a mail the bot writes: three choices, each with what it means. */
function SendingChoice({ bot, value, set, app }: { bot: Bot; value: PowerSettings['sending']; set: (value: NonNullable<PowerSettings['sending']>) => void; app?: string }) {
  return (
    <div className="power-choices" role="radiogroup" aria-label="Sending">
      {SENDING.map((choice) => {
        const on = (value ?? 'ask') === choice.id
        return (
          <button key={choice.id} role="radio" aria-checked={on} className={`power-choice ${on ? 'on' : ''}`} onClick={() => !on && set(choice.id)}>
            <span className="question-mark">{on && <Icon name="check" size={11} />}</span>
            <strong>
              {choice.name}
              {choice.id === 'ask' && <span className="pill">Default</span>}
            </strong>
            <span className="power-choice-about">{choice.about(bot.name, app)}</span>
          </button>
        )
      })}
    </div>
  )
}

/** The people a bot may write to on its own, with a box to add one. */
function SendToList({ bot, view, change, first }: { bot: Bot; view: PowerSettingsView; change: (patch: Record<string, unknown>) => Promise<void>; first?: string }) {
  const [adding, setAdding] = useState('')
  const list = view.settings.sendTo ?? []
  // The owner's own addresses: the account, and the one it sends as.
  const own = [...new Set([view.account ?? '', view.settings.sendAs ?? ''].filter(Boolean))]
  const add = (e: FormEvent) => {
    e.preventDefault()
    const address = adding.trim().toLowerCase()
    if (!address) return
    change({ sendTo: [...list, address] }).then(() => setAdding(''), () => {})
  }
  return (
    <Row title="Sends on its own to" description={`You (${own.join(', ') || 'your addresses'}), and the people you add. ${bot.name} can’t add anyone to this list; someone you say yes to once is added.${first ? ` The first mail to each person, ${first} asks you about once.` : ''}`}>
      <div className="power-chips">
        {list.map((address) => (
          <span key={address} className="power-chip on">
            {address}
            <button className="icon" title={`Remove ${address}`} aria-label={`Remove ${address}`} onClick={() => change({ sendTo: list.filter((a) => a !== address) }).catch(() => {})}>
              <Icon name="x" size={11} />
            </button>
          </span>
        ))}
        <form className="power-chip-add" onSubmit={add}>
          <input className="set-input" type="email" placeholder="Add an address" aria-label="Add an address" value={adding} onChange={(e) => setAdding(e.target.value)} />
          <button type="submit" disabled={!adding.trim()}>
            <Icon name="plus" size={12} /> Add
          </button>
        </form>
      </div>
    </Row>
  )
}

const ACCESS: Record<SiteChoice['access'], string> = { owner: 'Owner', full: 'Full user', restricted: 'Restricted user', unverified: 'Not verified' }

/** The sites a Search Console account has, as Google says it has them: nothing to choose, only to see. */
function SiteRows({ bot, sites }: { bot: Bot; sites: SiteChoice[] }) {
  if (!sites.length) return <Row title="No sites" description={`This Google Account has no sites in Search Console. Add one there, and ${bot.name} sees it.`} />
  return (
    <>
      {sites.map((s) => (
        <Row
          key={s.url}
          title={s.url.startsWith('sc-domain:') ? s.url.slice('sc-domain:'.length) : s.url}
          description={s.access === 'unverified' ? 'Not verified in Search Console yet, so Google shows nothing of it.' : s.url.startsWith('sc-domain:') ? 'The whole domain' : 'This address and what is under it'}
          control={<span className={s.access === 'unverified' ? 'pill warn' : 'pill good'}>{ACCESS[s.access]}</span>}
        />
      ))}
    </>
  )
}

/** Google Search Console's own settings: the sites the account has, and that the bot only reads them. */
function SiteSettings({ bot, power, view }: { bot: Bot; power: Superpower; view: PowerSettingsView }) {
  return (
    <Section title="Sites">
      <SiteRows bot={bot} sites={view.settings.sites ?? []} />
      <Row
        title="Read only"
        description={`${bot.name} reads search figures, page indexing and sitemaps, and changes nothing in Search Console. A site you add there shows here the next time you open this page.`}
        control={
          power.site ? (
            <a className="button" href={power.site} target="_blank" rel="noreferrer">
              Open Search Console
            </a>
          ) : undefined
        }
      />
    </Section>
  )
}

const DAYS: readonly (readonly [number, string])[] = [
  [30, 'Last 30 days'],
  [90, 'Last 90 days'],
  [365, 'Last year'],
  [0, 'All mail'],
]
const LIMITS = [5, 10, 20, 50, 100] as const

/** Apple Calendar's own settings: the calendars, where new events go, and what the bot reads in one. */
function CalendarSettings({ bot, power, view, change }: { bot: Bot; power: Superpower; view: PowerSettingsView; change: (patch: Record<string, unknown>) => Promise<void> }) {
  const { settings } = view
  const changeable = (settings.calendars ?? []).filter((c) => c.changes)
  const quiet = (patch: Record<string, unknown>) => void change(patch).catch(() => {})
  return (
    <Section title="Calendars">
      <CalendarTable bot={bot} calendars={settings.calendars ?? []} change={quiet} where={power.signInWith?.name} />
      {changeable.length > 0 && (
        <Row
          title="New events go to"
          description="When you don’t say which calendar."
          control={<Select label="New events go to" value={settings.newEventsTo ?? changeable[0].id} options={changeable.map((c) => [c.id, c.name] as const)} onChange={(newEventsTo) => quiet({ newEventsTo })} />}
        />
      )}
      <Row
        title="What it reads in an event"
        description={`Only busy times keeps titles, places, notes and guests from ${bot.name}: it sees when you’re free, nothing more.`}
        control={
          <div className="segmented" role="group" aria-label="What it reads in an event">
            {[
              [false, 'Everything'],
              [true, 'Only busy times'],
            ].map(([busy, name]) => (
              <button key={String(busy)} className={!!settings.busyOnly === busy ? 'active' : ''} aria-pressed={!!settings.busyOnly === busy} onClick={() => quiet({ busyOnly: busy })}>
                {name}
              </button>
            ))}
          </div>
        }
      />
      {view.reading && <ReadingRow bot={bot} power={power} view={view} />}
    </Section>
  )
}

/** A mailbox's own settings: what happens to a mail the bot writes, and what it reads. Gmail has labels where iCloud Mail has folders. */
function MailSettings({ bot, power, view, change }: { bot: Bot; power: Superpower; view: PowerSettingsView; change: (patch: Record<string, unknown>) => Promise<void> }) {
  const { settings } = view
  const labels = !!power.signInWith
  const quiet = (patch: Record<string, unknown>) => void change(patch).catch(() => {})
  const signed = !!settings.signature
  return (
    <>
      <Section title="Sending">
        <SendingChoice bot={bot} value={settings.sending} set={(sending) => quiet({ sending })} app={labels ? power.name : undefined} />
        {settings.sending === 'own' && (
          <div className="power-sub">
            <SendToList bot={bot} view={view} change={change} first={power.signInWith?.name} />
            <Row
              title="Anyone else"
              description={`Someone ${bot.name} hasn’t written to with your OK before.`}
              control={<Select label="Anyone else" value={settings.otherwise ?? 'ask'} options={[['ask', 'Ask me each time'], ['drafts', 'Drafts only']] as const} onChange={(otherwise) => quiet({ otherwise })} />}
            />
            <Row
              title="At most"
              description="A stop in case something goes wrong: past it, each mail is asked about."
              control={<Select label="At most" value={settings.dailyLimit ?? 20} options={LIMITS.map((n) => [n, `${n} mails a day`] as const)} onChange={(dailyLimit) => quiet({ dailyLimit })} />}
            />
          </div>
        )}
        {(view.sendsAs?.length ?? 0) > 0 && (
          <Row
            title="Send as"
            description="Any address your mailbox sends from."
            control={<Select label="Send as" value={settings.sendAs ?? view.sendsAs![0].address} options={view.sendsAs!.map((a) => [a.address, a.address] as const)} onChange={(sendAs) => quiet({ sendAs })} />}
          />
        )}
        <Row
          title={`Say it was ${bot.name}`}
          description={signed ? 'Ends each mail with this line.' : `Mails ${bot.name} writes end without saying it wrote them.`}
          control={<Switch label={`Say it was ${bot.name}`} checked={signed} onChange={(on) => quiet({ signature: on ? `Sent by ${bot.name}` : '' })} />}
        >
          {signed && <Field className="set-input set-line" label="The line it ends with" value={settings.signature ?? ''} onCommit={(signature) => change({ signature })} />}
        </Row>
        {labels && (
          <Row
            title={`Add my ${power.name} signature`}
            description={`The one you set in ${power.name}, under what ${bot.name} wrote.`}
            control={<Switch label={`Add my ${power.name} signature`} checked={!!settings.ownSignature} onChange={(ownSignature) => quiet({ ownSignature })} />}
          />
        )}
      </Section>
      <Section title="Reading">
        {labels ? (
          <Row title="Labels it reads" description={`${bot.name} reads a mail that has one of the ticked labels. Mail in a category, in Spam or in Trash that is not ticked stays hidden, whatever else it has. Reading a mail never marks it as read.`}>
            <FolderChips folders={settings.folders ?? []} change={quiet} />
          </Row>
        ) : (
          <Row title="Folders it reads" description="A folder it doesn’t read doesn’t exist for it. Reading a mail never marks it as read.">
            <FolderChips folders={settings.folders ?? []} change={quiet} />
          </Row>
        )}
        <Row title="How far back" control={<Select label="How far back" value={settings.days ?? 90} options={DAYS} onChange={(days) => quiet({ days })} />} />
        {!labels && <Row title="Attachments" description={`Opens the ones a task needs; copies go to ${bot.name}’s files/inbox.`} control={<Switch label="Attachments" checked={settings.files !== false} onChange={(files) => quiet({ files })} />} />}
        {view.reading && <ReadingRow bot={bot} power={power} view={view} />}
      </Section>
    </>
  )
}

/**
 * Everything the owner sets for a bot's use of a superpower that is active for it: its own
 * settings, the choice for each action, and, for one activated with a password, its sign-in.
 */
export function PowerSettingsSections({ bot, power, replace }: { bot: Bot; power: Superpower; replace: () => void }) {
  const { view, error, change } = usePowerSettings(bot.id, power.id, !!power.builtin)
  const actions = power.actions ?? []
  if (!view) return error ? <div className="notice error">{error}</div> : null
  const set = (id: string, value: Allowance) => void change({ actions: { [id]: value } }).catch(() => {})
  const name = power.password ? passwordName(power.password.name, bot.name) : ''
  return (
    <>
      {error && <div className="notice error">{error}</div>}
      {power.builtin === 'calendar' && <CalendarSettings bot={bot} power={power} view={view} change={change} />}
      {power.builtin === 'mail' && <MailSettings bot={bot} power={power} view={view} change={change} />}
      {power.builtin === 'search-console' && <SiteSettings bot={bot} power={power} view={view} />}
      {actions.length > 0 && (
        <Section title={power.builtin === 'mail' ? 'Tidying' : `What ${bot.name} may do`}>
          {actions.map((action) => (
            <Row key={action.id} title={action.name} description={action.about || undefined} control={<Choice label={action.name} noOwn={action.noOwn} value={view.settings.actions[action.id] ?? action.default} set={(value) => set(action.id, value)} />} />
          ))}
        </Section>
      )}
      {power.password && view.account && (
        <Section title="Sign-in">
          <Row
            title={<><Icon name="key" size={15} />{power.password.account}</>}
            description={`${view.account}, with the app-specific password “${name}”. Encrypted in ${bot.name}’s vault; ${bot.name} never sees it.`}
            control={<button className="ghost" onClick={replace}>Replace password</button>}
          />
          <Row
            title={<><Icon name="power" size={15} />Revoke it at Apple too</>}
            description="Deactivating forgets the password here. To be sure it works nowhere, also delete it at Apple. Changing your Apple Account password deletes every app password at once."
            control={
              <a className="button" href={power.password.link.url} target="_blank" rel="noreferrer">
                {power.password.link.label}
              </a>
            }
          />
        </Section>
      )}
      {power.signInWith && view.account && (
        <Section title="Sign-in">
          <Row
            title={<><Icon name="key" size={15} />{power.signInWith.name} Account</>}
            description={`${view.account}. The sign-in is encrypted in ${bot.name}’s vault; ${bot.name} never sees it.`}
            control={<button className="ghost" onClick={replace}>Sign in again</button>}
          />
          <Row
            title={<><Icon name="power" size={15} />Remove OpenKumi at {power.signInWith.name} too</>}
            description={`Deactivating forgets the sign-in here. To be sure it works nowhere, also remove OpenKumi under your ${power.signInWith.name} Account’s connections.`}
            control={
              <a className="button" href={power.signInWith.manage} target="_blank" rel="noreferrer">
                Open {new URL(power.signInWith.manage).host}
              </a>
            }
          />
        </Section>
      )}
    </>
  )
}

/**
 * Activating a superpower by signing in with an account at the service's maker (Google), or signing
 * it in again. One button opens the sign-in in the owner's own browser, and the OpenKumi app on this
 * computer waits for it to come back. What the account has (calendars, labels) is then chosen from
 * before the superpower is active, and once it is, the service's own questions about reading are
 * put to the owner right here, so the bot does not run into them later. Giving up leaves nothing behind.
 */
export function AccountActivate({ bot, power, again, close }: { bot: Bot; power: Superpower; again: boolean; close: () => void }) {
  const sign = power.signInWith!
  const [step, setStep] = useState<'ask' | 'browser' | 'pick' | 'reading' | 'done'>('ask')
  const [page, setPage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [settled, setSettled] = useState(false)
  const live = usePowerSettings(bot.id, power.id)
  const path = `/api/bots/${bot.id}/superpowers/${power.id}`
  const canWait = !!desktop?.listenForSignIn

  // The browser came back by way of the app, and the environment finished the sign-in, or said why not.
  // Only the sign-in this popup started is its to hear of.
  useEffect(
    () =>
      onSignInReturned((problem, url) => {
        if (step !== 'browser' || !page || stateOf(url) !== stateOf(page)) return
        if (problem) return void (setError(problem), setStep('ask'))
        setStep(again ? 'done' : 'pick')
      }),
    [step, again, page],
  )

  const begin = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      // Whose bots the window shows now: the sign-in is theirs, whoever it shows by the time the browser comes back.
      const server = serverNow()
      // The app waits on this computer for the browser to come back, and says where.
      const redirect = await desktop.listenForSignIn!()
      const { url } = await api<{ url: string }>('POST', `${path}/login`, { via: 'app', redirect })
      if (serverNow() !== server) throw new Error('You switched to other bots while signing in. Start the sign-in again.')
      // It takes only the way back of the sign-in that was just started.
      startedHere(url, server)
      await desktop.listenForSignIn!(stateOf(url))
      setPage(url)
      // Opens in the computer's own browser.
      window.open(url)
      setStep('browser')
    } catch (e) {
      setError(reason(e))
    } finally {
      setBusy(false)
    }
  }
  const activate = () => {
    setBusy(true)
    setError('')
    api('PUT', path, { on: true }).then(
      () => (setBusy(false), setStep(live.view?.reading ? 'reading' : 'done')),
      (e: Error) => (setError(e.message), setBusy(false)),
    )
  }
  const cancel = () => {
    // One that was being activated goes with what was kept for it; an active one stays signed in as it was.
    if (step === 'ask' || step === 'browser' || step === 'pick') void api('DELETE', `${path}/login`).catch(() => {})
    close()
  }
  const change = (patch: Record<string, unknown>) => void live.change(patch).catch((e: Error) => setError(e.message))
  const shown = live.view
  const title = again ? `Sign ${bot.name} in to ${power.name} again` : `Activate ${power.name} for ${bot.name}`

  return createPortal(
    <Dialog title={title} close={cancel} wide>
      <div className="form activate">
        {step === 'ask' && (
          <>
            <div className="activate-head">
              <span className="power-tile card" aria-hidden>
                {power.icon ? <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(power.icon)}`} alt="" /> : power.name.slice(0, 1)}
              </span>
              <p>{power.tagline}</p>
            </div>
            <p className="muted">
              {again ? `${bot.name} is not signed in to ${power.name} any more.` : `${bot.name} signs in to ${power.name} with your ${sign.name} Account. ${power.builtin === 'search-console' ? 'You see the sites it reads before it is active.' : 'You pick what it may see and do before it is active.'}`}
            </p>
            {error && <div className="notice error">{error}</div>}
            {!sign.ready ? (
              <div className="notice">This copy of OpenKumi was built without what signing in with {sign.name} needs. Use a released version of OpenKumi.</div>
            ) : !canWait ? (
              <div className="notice">Signing in with {sign.name} needs the latest OpenKumi app on this computer. Update it, then try again.</div>
            ) : (
              <div className="sign-in-choices">
                <button className="primary" disabled={busy} onClick={() => void begin()}>
                  <strong>Sign in with {sign.name}</strong>
                  <span>Opens your browser. Pick the account, allow what it asks, and you are back here.</span>
                </button>
              </div>
            )}
            <div className="actions">
              <span className="grow" />
              <button className="ghost" onClick={cancel}>Cancel</button>
            </div>
          </>
        )}
        {step === 'browser' && (
          <>
            <p className="activate-wait"><span className="spinner" /> Finish signing in with {sign.name} in your browser. This updates by itself when you are done.</p>
            <div className="actions">
              <button onClick={cancel}>Cancel</button>
              <button onClick={() => window.open(page)}>Open the page again</button>
            </div>
          </>
        )}
        {step === 'pick' && (
          <>
            {!shown?.account ? (
              <p className="activate-wait"><span className="spinner" /> Looking at what the account has…</p>
            ) : (
              <>
                <p className="activate-done">
                  <Icon name="check" size={16} /> Signed in as {shown.account}.
                </p>
                {power.builtin === 'calendar' && (
                  <>
                    <p className="muted">Pick what {bot.name} may use. A calendar it doesn’t see doesn’t exist for it: not its events, not its name.</p>
                    <div className="set-group">
                      <CalendarTable bot={bot} calendars={shown.settings.calendars ?? []} change={change} where={sign.name} />
                    </div>
                    {(shown.settings.calendars ?? []).some((c) => c.changes) && (
                      <label className="pick-line">
                        New events go to
                        <Select
                          label="New events go to"
                          value={shown.settings.newEventsTo ?? ''}
                          options={(shown.settings.calendars ?? []).filter((c) => c.changes).map((c) => [c.id, c.name] as const)}
                          onChange={(newEventsTo) => change({ newEventsTo })}
                        />
                      </label>
                    )}
                  </>
                )}
                {power.builtin === 'mail' && (
                  <>
                    <p className="muted">Pick what happens to a mail {bot.name} writes. The labels it reads, and everything else, are on {power.name}’s page afterwards.</p>
                    <SendingChoice bot={bot} value={shown.settings.sending} set={(sending) => change({ sending })} app={power.name} />
                  </>
                )}
                {power.builtin === 'search-console' && (
                  <>
                    <p className="muted">{bot.name} sees these sites, as this account has them in Search Console. It only reads: it changes nothing there.</p>
                    <div className="set-group">
                      <SiteRows bot={bot} sites={shown.settings.sites ?? []} />
                    </div>
                  </>
                )}
              </>
            )}
            {error && <div className="notice error">{error}</div>}
            <div className="actions">
              <span className="grow" />
              <button className="ghost" onClick={cancel}>Cancel</button>
              <button className="primary" disabled={busy || !shown?.account} onClick={activate}>Activate superpower</button>
            </div>
          </>
        )}
        {step === 'reading' && (
          <>
            <p className="activate-done">
              <Icon name="check" size={16} /> {power.name} is active for {bot.name}.
            </p>
            <p className="muted">
              One more thing: {sign.name} asks you itself before an app reads what other people {power.builtin === 'calendar' ? 'put in your calendar' : 'sent you'}. Pick “Always allow this tool” and it stops asking for 90 days, which {sign.name} has no way to take back sooner; otherwise it asks whenever {bot.name} reads.
            </p>
            <ReadingQuestions bot={bot} power={power} settled={() => setSettled(true)} />
            <div className="actions">
              <span className="grow" />
              <button className={settled ? 'primary' : 'ghost'} onClick={close}>{settled ? 'Done' : 'Not now'}</button>
            </div>
          </>
        )}
        {step === 'done' && (
          <>
            <p className="activate-done">
              <Icon name="check" size={16} /> {again ? `${bot.name} is signed in to ${power.name} again.` : `${power.name} is active for ${bot.name}.`}
            </p>
            {!again && <p className="faint">Everything else {bot.name} may do with it is on this page.</p>}
            <div className="actions">
              <span className="grow" />
              <button className="primary" onClick={close}>Done</button>
            </div>
          </>
        )}
      </div>
    </Dialog>,
    document.body,
  )
}

/**
 * Activating a superpower that takes an app-specific password, or giving it a new one. The owner
 * makes the password at the service, gives it here, and it is tried before it is kept; what the
 * account has (calendars, folders) is then chosen from before the superpower is active. Giving up
 * leaves nothing behind.
 */
export function PasswordActivate({ bot, power, again, close }: { bot: Bot; power: Superpower; again: boolean; close: () => void }) {
  const sign = power.password!
  const name = passwordName(sign.name, bot.name)
  const [step, setStep] = useState<'password' | 'pick' | 'done'>('password')
  const [account, setAccount] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [view, setView] = useState<PowerSettingsView | null>(null)
  const live = usePowerSettings(bot.id, power.id)
  const shown = live.view ?? view

  const check = (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    givePassword(bot.id, power.id, account, password)
      .then((found) => {
        setView(found)
        setPassword('')
        setStep(again ? 'done' : 'pick')
      }, (e: Error) => setError(e.message))
      .finally(() => setBusy(false))
  }
  const activate = () => {
    setBusy(true)
    setError('')
    api('PUT', `/api/bots/${bot.id}/superpowers/${power.id}`, { on: true }).then(
      () => setStep('done'),
      (e: Error) => (setError(e.message), setBusy(false)),
    )
  }
  const cancel = () => {
    if (!again && step !== 'done') void giveUpPassword(bot.id, power.id).catch(() => {})
    close()
  }
  const change = (patch: Record<string, unknown>) => void live.change(patch).catch((e: Error) => setError(e.message))
  const title = again ? `A new password for ${power.name}` : `Activate ${power.name} for ${bot.name}`
  const steps = sign.steps.map((s) => s.replace('{name}', name))

  return createPortal(
    <Dialog title={title} close={cancel} wide>
      <div className="form activate">
        {step === 'password' && (
          <form className="form nested password-form" onSubmit={check}>
            <div className="activate-head">
              <span className="power-tile card" aria-hidden>
                {power.icon ? <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(power.icon)}`} alt="" /> : power.name.slice(0, 1)}
              </span>
              <p>{power.tagline}</p>
            </div>
            <ol className="password-steps">
              {steps.map((s, i) => (
                <li key={i}>
                  {s}
                  {i === 0 && (
                    <a className="button" href={sign.link.url} target="_blank" rel="noreferrer">
                      {sign.link.label} <Icon name="expand" size={12} />
                    </a>
                  )}
                </li>
              ))}
            </ol>
            <div className="password-fields">
              <label>
                {sign.account}
                <input className="set-input" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder={sign.placeholder} value={account} onChange={(e) => setAccount(e.target.value)} />
              </label>
              <label>
                {sign.password}
                <input className="set-input" type="password" autoComplete="off" spellCheck={false} placeholder="xxxx-xxxx-xxxx-xxxx" value={password} onChange={(e) => setPassword(e.target.value)} />
              </label>
            </div>
            <div className="callout warn">
              <Icon name="info" size={15} />
              <span>{sign.warning}</span>
            </div>
            <div className="callout">
              <Icon name="key" size={15} />
              <span>
                Kept encrypted in <b>{bot.name}’s vault</b>. {bot.name} never sees it, and no other bot can use it.
              </span>
            </div>
            {error && <div className="notice error">{error}</div>}
            <div className="actions">
              <span className="grow" />
              <button type="button" className="ghost" onClick={cancel}>Cancel</button>
              <button type="submit" className="primary" disabled={busy || !account.trim() || !password.trim()}>
                {busy ? 'Checking…' : 'Check and continue'}
              </button>
            </div>
          </form>
        )}
        {step === 'pick' && shown && (
          <>
            <p className="activate-done">
              <Icon name="check" size={16} /> Signed in as {shown.account}.
              {power.builtin === 'calendar' ? ` ${(shown.settings.calendars ?? []).length} calendars found.` : ` ${(shown.settings.folders ?? []).length} folders found.`}
            </p>
            {power.builtin === 'calendar' && (
              <>
                <p className="muted">Pick what {bot.name} may use. A calendar it doesn’t see doesn’t exist for it: not its events, not its name.</p>
                <div className="set-group">
                  <CalendarTable bot={bot} calendars={shown.settings.calendars ?? []} change={change} />
                </div>
                {(shown.settings.calendars ?? []).some((c) => c.changes) && (
                  <label className="pick-line">
                    New events go to
                    <Select
                      label="New events go to"
                      value={shown.settings.newEventsTo ?? ''}
                      options={(shown.settings.calendars ?? []).filter((c) => c.changes).map((c) => [c.id, c.name] as const)}
                      onChange={(newEventsTo) => change({ newEventsTo })}
                    />
                  </label>
                )}
              </>
            )}
            {power.builtin === 'mail' && (
              <>
                <p className="muted">Pick the folders {bot.name} reads, and what happens to a mail it writes. A folder it doesn’t read doesn’t exist for it.</p>
                <FolderChips folders={shown.settings.folders ?? []} change={change} />
                <SendingChoice bot={bot} value={shown.settings.sending} set={(sending) => change({ sending })} />
              </>
            )}
            {error && <div className="notice error">{error}</div>}
            <div className="actions">
              <button className="ghost" onClick={() => setStep('password')}>Back</button>
              <span className="grow" />
              <button className="ghost" onClick={cancel}>Cancel</button>
              <button className="primary" disabled={busy} onClick={activate}>Activate superpower</button>
            </div>
          </>
        )}
        {step === 'done' && (
          <>
            <p className="activate-done">
              <Icon name="check" size={16} /> {again ? `${power.name} has its new password.` : `${power.name} is active for ${bot.name}.`}
            </p>
            <p className="faint">{again ? `Delete the old one at Apple, if it is still there.` : `Everything else ${bot.name} may do with it is on this page.`}</p>
            <div className="actions">
              <span className="grow" />
              <button className="primary" onClick={close}>Done</button>
            </div>
          </>
        )}
      </div>
    </Dialog>,
    document.body,
  )
}
