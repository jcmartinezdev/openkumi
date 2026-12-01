// How a bot may use one of its superpowers, on that superpower's page in the bot's settings. Every
// superpower with actions has a choice for each: on its own, ask me first, or never. Apple Calendar
// and iCloud Mail have more: the calendars or folders the bot sees, and what happens to a mail it
// writes. They are activated with an app-specific password, which the owner makes at Apple and
// gives here (PasswordActivate); it is tried before it is kept, and the bot never sees it.
import { type FormEvent, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Allowance, Bot, CalendarChoice, PowerSettings, PowerSettingsView, Superpower } from '@openkumi/shared'
import { ALLOWANCES, SENDING, givePassword, giveUpPassword, passwordName, usePowerSettings } from '@openkumi/client/approvals'
import { Icon } from './Icon'
import { Dialog } from './Modals'
import { Field, Pick as Select, Row, Section, Switch } from './settingsUi'
import { api } from './store'

/** On its own, ask me first, or never: one action's choice. */
function Choice({ value, set, label }: { value: Allowance; set: (value: Allowance) => void; label: string }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {ALLOWANCES.map(([id, name]) => (
        <button key={id} className={value === id ? 'active' : ''} aria-pressed={value === id} onClick={() => value !== id && set(id)}>
          {name}
        </button>
      ))}
    </div>
  )
}

/** The calendars of an account, and whether the bot sees and changes each. */
function CalendarTable({ bot, calendars, change }: { bot: Bot; calendars: CalendarChoice[]; change: (patch: Record<string, unknown>) => void }) {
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
            {c.readOnly && <small>Read-only at iCloud</small>}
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
function SendingChoice({ bot, value, set }: { bot: Bot; value: PowerSettings['sending']; set: (value: NonNullable<PowerSettings['sending']>) => void }) {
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
            <span className="power-choice-about">{choice.about(bot.name)}</span>
          </button>
        )
      })}
    </div>
  )
}

/** The people a bot may write to on its own, with a box to add one. */
function SendToList({ bot, view, change }: { bot: Bot; view: PowerSettingsView; change: (patch: Record<string, unknown>) => Promise<void> }) {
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
    <Row title="Sends on its own to" description={`You (${own.join(', ') || 'your addresses'}), and the people you add. ${bot.name} can’t add anyone to this list; someone you say yes to once is added.`}>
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

const DAYS: readonly (readonly [number, string])[] = [
  [30, 'Last 30 days'],
  [90, 'Last 90 days'],
  [365, 'Last year'],
  [0, 'All mail'],
]
const LIMITS = [5, 10, 20, 50, 100] as const

/** Apple Calendar's own settings: the calendars, where new events go, and what the bot reads in one. */
function CalendarSettings({ bot, view, change }: { bot: Bot; view: PowerSettingsView; change: (patch: Record<string, unknown>) => Promise<void> }) {
  const { settings } = view
  const changeable = (settings.calendars ?? []).filter((c) => c.changes)
  const quiet = (patch: Record<string, unknown>) => void change(patch).catch(() => {})
  return (
    <Section title="Calendars">
      <CalendarTable bot={bot} calendars={settings.calendars ?? []} change={quiet} />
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
    </Section>
  )
}

/** iCloud Mail's own settings: what happens to a mail the bot writes, and what it reads. */
function MailSettings({ bot, view, change }: { bot: Bot; view: PowerSettingsView; change: (patch: Record<string, unknown>) => Promise<void> }) {
  const { settings } = view
  const quiet = (patch: Record<string, unknown>) => void change(patch).catch(() => {})
  const signed = !!settings.signature
  return (
    <>
      <Section title="Sending">
        <SendingChoice bot={bot} value={settings.sending} set={(sending) => quiet({ sending })} />
        {settings.sending === 'own' && (
          <div className="power-sub">
            <SendToList bot={bot} view={view} change={change} />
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
      </Section>
      <Section title="Reading">
        <Row title="Folders it reads" description="A folder it doesn’t read doesn’t exist for it. Reading a mail never marks it as read.">
          <FolderChips folders={settings.folders ?? []} change={quiet} />
        </Row>
        <Row title="How far back" control={<Select label="How far back" value={settings.days ?? 90} options={DAYS} onChange={(days) => quiet({ days })} />} />
        <Row title="Attachments" description={`Opens the ones a task needs; copies go to ${bot.name}’s files/inbox.`} control={<Switch label="Attachments" checked={settings.files !== false} onChange={(files) => quiet({ files })} />} />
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
      {power.builtin === 'calendar' && <CalendarSettings bot={bot} view={view} change={change} />}
      {power.builtin === 'mail' && <MailSettings bot={bot} view={view} change={change} />}
      {actions.length > 0 && (
        <Section title={power.builtin === 'mail' ? 'Tidying' : `What ${bot.name} may do`}>
          {actions.map((action) => (
            <Row key={action.id} title={action.name} description={action.about || undefined} control={<Choice label={action.name} value={view.settings.actions[action.id] ?? action.default} set={(value) => set(action.id, value)} />} />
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
    </>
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
