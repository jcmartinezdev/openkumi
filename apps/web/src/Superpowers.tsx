// Superpowers: what a bot can do beyond its own tools. A catalog to browse and search, and a page
// for each that says what it does, shows what it gives a bot to read, and lets the owner activate
// it. Both come in two kinds: for every bot, under Superpowers, and for one bot, in its settings,
// where activating is for that bot alone. A superpower is always activated for one bot, never for
// all of them. Activating one that works in an app means signing the bot in to it, in this
// computer's browser or in the bot's own. One the owner runs themselves, such as Home Assistant,
// is first asked the address of. An app that can call OpenKumi when something happens there has
// its webhook set up on its page too, once for each bot.
import { type ReactNode, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Bot, Superpower, SuperpowerStatus } from '@openkumi/shared'
import { control, driverOf, signInThread, windowOf } from '@openkumi/client/browser'
import { hookAddress, hookStanding } from '@openkumi/client/webhooks'
import { ACTIVE, activeList, matches, needsOwner, searchWords, shortAddress, unwrap } from '@openkumi/client/superpowers'
import { PageView } from './BrowserPane'
import { desktop, useDesktop } from './desktop'
import { Markdown } from './Markdown'
import { Icon } from './Icon'
import { Dialog } from './Modals'
import { CopyButton, Field, Page, Row, Section } from './settingsUi'
import { api, saveSettings, useStore, useSuperpowers } from './store'
import { BotHead } from './Mascot'
import { AccountActivate, PasswordActivate, PowerSettingsSections } from './PowerSettings'
import { onSignInReturned, serverNow, startedHere, stateOf } from './signIn'

/** A superpower's app icon, or its first letter when it has none. Drawn as a picture, so nothing in it can run. */
export const Tile = ({ power, size = 'card' }: { power: Superpower; size?: 'row' | 'card' | 'big' }) => (
  <span className={`power-tile ${size}`} aria-hidden>
    {power.icon ? <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(power.icon)}`} alt="" draggable={false} /> : power.name.slice(0, 1)}
  </span>
)
/** For how many of the bots a superpower is active, when there is more than one bot to tell apart. */
const count = (n: number, of: number) => (of > 1 ? `Active for ${n} of ${of} bots` : 'Active')
/** A superpower's page: for every bot, or, from a bot's settings, for that bot. */
const pageOf = (power: Superpower, bot?: Bot) =>
  bot ? `#/settings/bots/${encodeURIComponent(bot.id)}/superpowers/${encodeURIComponent(power.id)}` : `#/settings/superpowers/${encodeURIComponent(power.id)}`

/** What the catalog showed last, so coming back to it from a superpower's page finds it as it was. */
const lastLook = { query: '', category: '' }

/**
 * Every superpower, apps and know-how together, to browse by what it is for or search. A superpower
 * is in every group it belongs to, and stands out where it is active; a search lists each once. For
 * one bot, active means for that bot, and each opens on a page that activates it for that bot.
 * Beside the groups, Active lists only the active ones (for any bot, in the catalog for every bot),
 * those that need their owner first; it is there once one is.
 */
export function SuperpowerCatalog({ bot }: { bot?: Bot }) {
  const { superpowers: powers, categories: listed, loaded } = useSuperpowers()
  const bots = useStore((s) => s.bots.length)
  const statuses = useStore((s) => (bot ? s.superpowerStatus[bot.id] : undefined))
  const [query, setQuery] = useState(lastLook.query)
  const [category, setCategory] = useState(lastLook.category)
  useEffect(() => void Object.assign(lastLook, { query, category }), [query, category])
  useCheck(bot ? [bot.id] : [])

  const categories = listed.length ? listed : [...new Set(powers.flatMap((p) => p.categories))]
  const on = (p: Superpower) => (bot ? bot.superpowers.includes(p.id) : p.onFor.length > 0)
  const needs = (p: Superpower) => needsOwner(statuses?.[p.id])
  const active = activeList(powers, on, needs)
  // Active, once none is, shows them all again.
  const shown = category === ACTIVE ? (active.length ? ACTIVE : '') : category && categories.includes(category) ? category : ''
  // Said only when it changes the order: some need their owner and some do not.
  const needing = active.filter(needs).length
  const words = searchWords(query)
  const found = (shown === ACTIVE ? active : powers.filter((p) => !shown || p.categories.includes(shown))).filter((p) => matches(p, words))
  const groups: [title: string, powers: Superpower[], aside?: string][] = words.length
    ? [[`${found.length} found`, found]]
    : shown === ACTIVE
      ? [[bot ? `Active for ${bot.name}` : bots > 1 ? 'Active for your bots' : 'Active', found, needing && needing < active.length ? 'Ones that need you come first' : undefined]]
      : (shown ? [shown] : categories).map((c) => [c, found.filter((p) => p.categories.includes(c))])
  const badge = (power: Superpower) => {
    if (!on(power)) return null
    if (!bot) return <span className="pill good"><Icon name="check" size={11} />{count(power.onFor.length, bots)}</span>
    const status = statuses?.[power.id]
    if (status?.state === 'needs-login') return <span className="pill warn">Sign in again</span>
    if (status?.state === 'error') return <span className="pill bad">Not working</span>
    return <span className="pill good"><Icon name="check" size={11} />Active</span>
  }
  const chip = (id: string, label: ReactNode, n: number) => (
    <button key={id || 'all'} className={`${shown === id ? 'active' : ''} ${id === ACTIVE ? 'on-chip' : ''}`} aria-pressed={shown === id} onClick={() => setCategory(id)}>
      {label} <span className="count">{n}</span>
    </button>
  )

  return (
    <Page wide>
      <p className="set-intro">
        {bot
          ? `What ${bot.name} can do beyond its own tools. Open one to read what it does and activate it for ${bot.name}. Only you can give a bot a superpower; the bot cannot.`
          : 'What your bots can do beyond chatting and browsing, such as working in the apps you use. Open one to see what it does, then activate it for the bots that should have it. Only you can give a bot a superpower.'}
      </p>
      {powers.length > 0 && (
        <div className="catalog-bar">
          <label className="catalog-search">
            <Icon name="search" size={15} />
            <input
              type="text"
              value={query}
              placeholder={shown === ACTIVE ? `Search ${active.length} active ${active.length === 1 ? 'superpower' : 'superpowers'}` : `Search ${powers.length} superpowers`}
              aria-label="Search superpowers"
              onChange={(e) => setQuery(e.target.value)}
              // Escape clears the search first; a second press closes the settings.
              onKeyDown={(e) => e.key === 'Escape' && query && (e.stopPropagation(), setQuery(''))}
            />
          </label>
          <div className="catalog-chips" role="group" aria-label="Groups">
            {chip('', 'All', powers.length)}
            {active.length > 0 && chip(ACTIVE, <><Icon name="check" size={12} />Active</>, active.length)}
            {active.length > 0 && <span className="chip-sep" aria-hidden />}
            {categories.map((c) => chip(c, c, powers.filter((p) => p.categories.includes(c)).length))}
          </div>
        </div>
      )}
      {groups.filter(([, list]) => list.length).map(([title, list, aside], i) => (
        <section key={title} className="set-section">
          <div className="set-section-head"><h2>{title}</h2>{aside && <span className="faint">{aside}</span>}</div>
          <div className="power-grid" id={i === 0 && !bot ? 'superpowers' : undefined}>
            {list.map((power) => (
              <a key={power.id} className={`power-card ${on(power) ? 'on' : ''}`} href={pageOf(power, bot)}>
                <Tile power={power} />
                <div className="power-card-text">
                  <h3>{power.name}</h3>
                  <p>{power.tagline}</p>
                  {badge(power)}
                </div>
              </a>
            ))}
          </div>
        </section>
      ))}
      {powers.length > 0 && !found.length && <p className="set-intro">No superpowers match{query ? ` “${query.trim()}”` : ''}{shown ? ` in ${shown === ACTIVE ? 'Active' : shown}` : ''}.</p>}
      {loaded && !powers.length && <p className="set-intro">There are no superpowers in this version of OpenKumi.</p>}
    </Page>
  )
}

/** How a superpower stands for a bot it is active for, in a few words. */
function standing(power: Superpower, status: SuperpowerStatus | undefined): string {
  if (!power.service) return 'Active. Nothing to sign in to.'
  const at = status?.address ? ` · at ${shortAddress(status.address)}` : ''
  if (status?.state === 'connected') return `${status.signedIn ? 'Signed in' : 'Connected'} · ${status.tools} ${status.tools === 1 ? 'tool' : 'tools'}${at}`
  if (status?.state === 'needs-login') return `Not signed in any more. Sign in again to use it${at ? `, ${at.slice(3)}` : ''}.`
  if (status?.state === 'error') return status.error ?? 'Not working.'
  return 'Connecting…'
}

/** Nothing connects until it is needed, so a view that shows how bots' services stand asks for that when it opens. */
function useCheck(botIds: string[]) {
  const key = botIds.join()
  useEffect(() => {
    for (const botId of key ? key.split(',') : []) api('POST', `/api/bots/${botId}/superpowers/check`).catch(() => {})
  }, [key])
}


/**
 * One superpower for one bot: whether it is active and how it stands, and the buttons that activate
 * or deactivate it. Activating one that works in an app means signing the bot in to it, which the
 * popup takes care of.
 */
function usePower(power: Superpower, bot: Bot, fail: (message: string) => void): { on: boolean; now: string; control: ReactNode } {
  const status = useStore((s) => s.superpowerStatus[bot.id]?.[power.id])
  const on = bot.superpowers.includes(power.id)
  const [activating, setActivating] = useState<Mode | null>(null)
  // Until the server has answered, so a second press does not undo the first.
  const [busy, setBusy] = useState(false)
  const deactivate = () => {
    if (status?.signedIn && !confirm(`Deactivate ${power.name} for ${bot.name}? Its sign-in to ${power.name} is forgotten.`)) return
    fail('')
    setBusy(true)
    api('PUT', `/api/bots/${bot.id}/superpowers/${power.id}`, { on: false }).catch((e) => fail(e.message)).finally(() => setBusy(false))
  }
  // Every bot has the same buttons, so their names say which bot and superpower they are for.
  const which = `${power.name} for ${bot.name}`
  return {
    on,
    now: on ? standing(power, status) : 'Not active',
    control: (
      <>
        {activating &&
          (power.password ? (
            <PasswordActivate bot={bot} power={power} again={activating === 'again'} close={() => setActivating(null)} />
          ) : power.signInWith ? (
            <AccountActivate bot={bot} power={power} again={activating === 'again'} close={() => setActivating(null)} />
          ) : (
            <Activate bot={bot} power={power} mode={activating} close={() => setActivating(null)} />
          ))}
        {on && status?.state === 'needs-login' && <button className="primary" onClick={() => setActivating('again')}>Sign in again</button>}
        {on && power.address && status && status.state !== 'needs-login' && (
          <button className="ghost" aria-label={`Change address: ${which}`} onClick={() => setActivating('address')}>Change address</button>
        )}
        {on ? (
          <button className="ghost" disabled={busy} aria-label={`Deactivate superpower: ${which}`} onClick={deactivate}>Deactivate superpower</button>
        ) : (
          <button className="primary" aria-label={`Activate superpower: ${which}`} onClick={() => setActivating('activate')}>Activate superpower</button>
        )}
      </>
    ),
  }
}

/** A row for a bot on a superpower's page, with how it stands for that bot. */
function PowerRow({ power, bot, fail }: { power: Superpower; bot: Bot; fail: (message: string) => void }) {
  const { now, control } = usePower(power, bot, fail)
  return <Row title={<><BotHead bot={bot} />{bot.name}</>} description={now} control={control} />
}

/** On a superpower's page opened from a bot's settings: how it stands for that bot, and its buttons, by the name. */
function PowerHeadAction({ power, bot, fail }: { power: Superpower; bot: Bot; fail: (message: string) => void }) {
  const { on, now, control } = usePower(power, bot, fail)
  return (
    <div className="power-head-action">
      <div className="set-control">{control}</div>
      <p className={on ? 'power-standing on' : 'power-standing'}>{on ? now : `Not active for ${bot.name}`}</p>
    </div>
  )
}

/**
 * The files a superpower gives a bot to read, which its owner can read too but not change: a list
 * of them that opens one at a time, its instructions first, shown formatted or as written.
 */
function SkillFiles({ power }: { power: Superpower }) {
  const [file, setFile] = useState<string | null>(null)
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [source, setSource] = useState(false)
  useEffect(() => {
    if (!file) return
    let current = true
    setText(null)
    setError('')
    api<{ text: string }>('GET', `/api/superpowers/${encodeURIComponent(power.id)}/file?path=${encodeURIComponent(file)}`).then(
      (d) => current && setText(d.text),
      (e) => current && setError(e.message),
    )
    return () => {
      current = false
    }
  }, [power.id, file])
  const n = power.files.length
  const open = file !== null
  return (
    <Row
      title={<><Icon name="book" size={15} />Skill</>}
      description={`What ${power.name} teaches a bot, which it reads when a task calls for it: ${n} ${n === 1 ? 'file' : 'files'}. The bot can read them but never change them, and neither can anyone else here.`}
      control={
        <button className="ghost" aria-expanded={open} onClick={() => setFile(open ? null : power.files[0])}>
          {open ? 'Hide files' : 'Read the files'}
        </button>
      }
    >
      {open && (
        <div className="skill">
          <div className="skill-files" role="list" aria-label={`${power.name}’s files`}>
            {power.files.map((path) => (
              <button key={path} role="listitem" className={`file-row ${path === file ? 'active' : ''}`} aria-current={path === file} onClick={() => setFile(path)}>
                <Icon name="file" size={14} /><span className="title mono">{path}</span>
              </button>
            ))}
          </div>
          <div className="skill-view">
            <div className="skill-view-head">
              <span className="grow title mono">{file}</span>
              {/\.md$/i.test(file) && (
                <div className="segmented" role="group" aria-label="Show the file">
                  <button className={source ? '' : 'active'} aria-pressed={!source} onClick={() => setSource(false)}>Formatted</button>
                  <button className={source ? 'active' : ''} aria-pressed={source} onClick={() => setSource(true)}>Source</button>
                </div>
              )}
            </div>
            {error ? (
              <div className="notice error">{error}</div>
            ) : text === null ? (
              <p className="muted">Loading…</p>
            ) : source || !/\.md$/i.test(file) ? (
              <pre className="skill-source" aria-label={`Contents of ${file}`}>{text}</pre>
            ) : (
              <div className="skill-text" aria-label={`Contents of ${file}`}><Markdown text={unwrap(text)} /></div>
            )}
          </div>
        </div>
      )}
    </Row>
  )
}

/**
 * Activating a superpower for a bot. One that works in an app is active only once the bot has
 * signed in to it, so the popup asks how: in the browser on this computer, where the person's
 * accounts already are, or in the bot's own browser, which works from any device and suits another
 * account. An app that refuses any other way back is signed in to in the bot's browser alone.
 * Giving up leaves the superpower as it was. 'again' signs a bot in again that was signed out.
 * One the owner runs themselves is asked the address of first, and 'address' gives it another,
 * which means signing in again there.
 */
type Mode = 'activate' | 'again' | 'address'
function Activate({ bot, power, mode, close }: { bot: Bot; power: Superpower; mode: Mode; close: () => void }) {
  const again = mode !== 'activate'
  const [step, setStep] = useState<'ask' | 'browser' | 'bot' | 'done'>('ask')
  const [error, setError] = useState('')
  const [page, setPage] = useState('')
  const status = useStore((s) => s.superpowerStatus[bot.id]?.[power.id])
  const active = useStore((s) => !!s.bots.find((b) => b.id === bot.id)?.superpowers.includes(power.id))
  // Where the owner says the service is, starting from where the bot has it; and where the sign-in under way is for.
  const [address, setAddress] = useState(status?.address ?? '')
  const [expected, setExpected] = useState('')
  // While a sign-in is being started, so that a second press does not start another.
  const [starting, setStarting] = useState(false)
  const here = useDesktop()
  const catchesSignIns = !!here.catchesSignIns
  // A service that sends the browser back only to the computer it is on: this app waits there for it.
  const waitsHere = !!power.loopback && !!here.listensForSignIns && !!desktop?.listenForSignIn
  const ownBrowser = power.loopback ? waitsHere : catchesSignIns && !power.botBrowserOnly
  const path = `/api/bots/${bot.id}/superpowers/${power.id}`
  const waiting = step === 'browser' || step === 'bot'

  // Done once the bot is signed in: the superpower is active, or (signing in again) works again.
  useEffect(() => {
    // With a new address the bot is connected at the old one for a moment still.
    if (waiting && (again ? status?.state === 'connected' && (!expected || status.address === expected) : active)) setStep('done')
  }, [waiting, active, status?.state, status?.address, expected])
  useEffect(() => onSignInReturned((problem) => problem && setError(problem)), [])

  const begin = async (via: 'app' | 'bot') => {
    if (starting) return
    setError('')
    setStarting(true)
    try {
      if (power.address && !address.trim()) return setError(`Enter the address first, like ${power.address.example}.`)
      // Whose bots the window shows now, for a sign-in that comes back to this computer: it is theirs, whoever it shows by then.
      const server = serverNow()
      const redirect = via === 'app' && power.loopback ? await desktop.listenForSignIn!() : undefined
      const started = await api<{ url?: string; windowId?: string; done?: true; address?: string }>('POST', `${path}/login`, { via, ...(power.address && { address }), ...(redirect && { redirect }) })
      if (started.done) return setStep('done')
      setExpected(started.address ?? '')
      if (redirect && started.url) {
        if (serverNow() !== server) throw new Error('You switched to other bots while signing in. Start the sign-in again.')
        // The app takes only the way back of the sign-in that was just started.
        startedHere(started.url, server)
        await desktop.listenForSignIn!(stateOf(started.url))
      }
      if (started.url) {
        setPage(started.url)
        // Opens in the computer's own browser.
        window.open(started.url)
      }
      setStep(via === 'app' ? 'browser' : 'bot')
    } catch (e: any) {
      setError(e.message)
    } finally {
      setStarting(false)
    }
  }
  const activate = () => api('PUT', path, { on: true }).then(() => setStep('done'), (e) => setError(e.message))
  const cancel = () => {
    if (step !== 'done' && power.signIn) void api('DELETE', `${path}/login`).catch(() => {})
    close()
  }

  const title = mode === 'address' ? `Change the address of ${power.name} for ${bot.name}` : again ? `Sign ${bot.name} in to ${power.name} again` : `Activate ${power.name} for ${bot.name}`
  return createPortal(
    <Dialog title={title} close={cancel} full={step === 'bot'} wide={step !== 'bot'}>
      {step === 'bot' ? (
        <BotSignIn bot={bot} power={power} />
      ) : (
        <div className="form activate">
          <div className="activate-head">
            <Tile power={power} size="card" />
            <p>{power.tagline}</p>
          </div>
          {/* A browser can hand the same way back over twice; once the bot is signed in, the second one's "expired" does not matter. */}
          {error && step !== 'done' && <div className="notice error">{error}</div>}
          {step === 'ask' && !power.signIn && (
            <>
              <p className="muted">{bot.name} can use {power.name} as soon as you activate it. There is nothing to sign in to.</p>
              <div className="actions">
                <button onClick={cancel}>Cancel</button>
                <button className="primary" onClick={activate}>Activate superpower</button>
              </div>
            </>
          )}
          {step === 'ask' && power.signIn && (
            <>
              <p className="muted">
                {mode === 'address'
                  ? `${bot.name} signs in again at the new address. Its sign-in at the old one is forgotten as soon as you go on.`
                  : again
                    ? `${bot.name} is not signed in to ${power.name} any more.`
                    : `${bot.name} signs in to ${power.name} with an account of its own. Once it is signed in, ${power.name} is active for ${bot.name}.`}
              </p>
              {power.address && (
                <label className="activate-address">
                  <span>{power.address.ask}</span>
                  <input
                    className="set-input wide"
                    type="text"
                    autoFocus
                    spellCheck={false}
                    autoComplete="off"
                    value={address}
                    disabled={starting}
                    placeholder={power.address.example}
                    onChange={(e) => setAddress(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && void begin('bot')}
                  />
                  <span className="faint">The computer that runs your bots has to reach it there. An address that starts with http:// has to be in numbers, as in the example.</span>
                </label>
              )}
              <SignInSteps bot={bot} power={power} />
              <div className="sign-in-choices">
                {ownBrowser && (
                  <button className="primary" disabled={starting} onClick={() => begin('app')}>
                    <strong>Sign in with your browser</strong>
                    <span>With the accounts you are already signed in to there.</span>
                  </button>
                )}
                <button className={ownBrowser ? '' : 'primary'} disabled={starting} onClick={() => begin('bot')}>
                  <strong>Sign in inside {bot.name}’s browser</strong>
                  <span>{bot.name}’s own browser, on the computer that runs your bots.{power.botBrowserOnly && !power.loopback ? '' : ' Good for using a different account for this bot.'}</span>
                </button>
              </div>
              {power.address ? null : power.botBrowserOnly && !power.loopback ? (
                <p className="faint">{power.name} lets apps sign in only this way.</p>
              ) : power.loopback ? (
                !waitsHere && <p className="faint">To sign in with your own browser, use the latest OpenKumi app on this computer.</p>
              ) : (
                !catchesSignIns && <p className="faint">To sign in with your own browser, use the latest OpenKumi app installed on this computer.</p>
              )}
            </>
          )}
          {step === 'browser' && (
            <>
              <p className="activate-wait"><span className="spinner" /> Finish signing in to {power.name} in your browser. This updates by itself when you are done.</p>
              <div className="actions">
                <button onClick={cancel}>Cancel</button>
                <button onClick={() => window.open(page)}>Open the page again</button>
              </div>
            </>
          )}
          {step === 'done' && (
            <>
              <p className="activate-done"><Icon name="check" size={16} /> {mode === 'address' ? `${bot.name} uses ${power.name} at the new address now.` : again ? `${bot.name} is signed in to ${power.name} again.` : `${power.name} is active for ${bot.name}.`}</p>
              <p className="faint">{standing(power, status)}</p>
              <div className="actions">
                <button className="primary" onClick={close}>Done</button>
              </div>
            </>
          )}
        </div>
      )}
    </Dialog>,
    document.body,
  )
}

/**
 * The service's sign-in page, open in a window of the bot's own browser on the computer that runs
 * it, and used from here like any window the owner takes control of. The bot never works in it.
 */
function BotSignIn({ bot, power }: { bot: Bot; power: Superpower }) {
  const browser = useStore((s) => s.browsers[bot.id])
  const win = windowOf(browser, signInThread(power.id))
  const tab = browser?.tabs.find((t) => t.id === win?.activeTab)
  const windowId = win?.id
  useEffect(() => {
    if (!windowId) return
    control(bot.id, windowId, 'take')
    return () => control(bot.id, windowId, 'give')
  }, [bot.id, windowId])
  return (
    <>
      <p className="sign-in-note">This is {bot.name}’s own browser, so whoever signs in here is signed in for {bot.name} alone.</p>
      <SignInSteps bot={bot} power={power} compact />
      <PageView bot={bot} tab={tab} drive={driverOf(win) === 'you'}>
        {!tab ? <div className="view-wait"><span className="spinner" /> Opening the sign-in page</div> : undefined}
      </PageView>
    </>
  )
}

/**
 * What the owner does for a sign-in, for a service whose page asks for something they make first
 * (T3 Code's pairing code): before it starts, and beside the page while it is open.
 */
function SignInSteps({ bot, power, compact }: { bot: Bot; power: Superpower; compact?: boolean }) {
  const steps = (power.signInSteps ?? []).map((step) => step.replaceAll('{bot}', bot.name))
  if (steps.length === 0) return null
  return (
    <ol className={`password-steps sign-in-steps${compact ? ' compact' : ''}`} aria-label={`How to sign ${bot.name} in to ${power.name}`}>
      {steps.map((step, i) => <li key={i}>{step}</li>)}
    </ol>
  )
}

/**
 * The webhook of a superpower's app: the address the internet reaches this computer's webhooks by,
 * which is the owner's to give and serves every webhook, and then, for each bot the superpower is
 * active for, the steps to set its webhook up in the app and how it stands.
 */
function Webhooks({ power, bots }: { power: Superpower; bots: Bot[] }) {
  const base = useStore((s) => s.settings.hookAddress)
  const port = useStore((s) => s.about.hooksPort)
  const [suggestion, setSuggestion] = useState('')
  useEffect(() => {
    api<{ suggestion: string | null }>('GET', '/api/hooks/address').then((found) => setSuggestion(found.suggestion ?? ''), () => {})
  }, [])
  const give = async (address: string) => {
    if (address.trim() && !/^https:\/\/[^\s/]+/.test(address.trim())) throw new Error('An https address, like https://my-mac.example.ts.net')
    await saveSettings({ hookAddress: address.trim() })
  }
  return (
    <Section title="Webhook">
      <Row
        title={<><Icon name="bolt" size={15} />Start automations the moment something happens</>}
        description={`${power.name} can call OpenKumi when something happens there, so that an automation starts at once instead of at a watch’s next look. A call is taken only when ${power.name} signed it, and a run is told what it was about by id alone: the bot reads the rest itself.`}
      />
      <Row
        id="hook-address"
        title="Public address"
        description={
          `Where the internet reaches port ${port} of the computer running OpenKumi. That port takes the calls of webhooks and nothing else, and is open on that computer only, so a tunnel has to point at it. One address serves every webhook. ` +
          (suggestion ? `With Tailscale Funnel it is ${suggestion}: run “tailscale funnel ${port}” on that computer.` : 'Tailscale Funnel or a tunnel of your own gives you one.')
        }
        control={suggestion && !base ? <button className="ghost" onClick={() => void give(suggestion).catch((e) => alert(e.message))}>Use {suggestion.replace(/^https:\/\//, '')}</button> : undefined}
      >
        <Field className="set-input set-line" label="Public address for webhooks" value={base} placeholder={suggestion || 'https://my-mac.example.ts.net'} onCommit={give} />
      </Row>
      {bots.map((bot) => <HookRow key={bot.id} power={power} bot={bot} base={base} />)}
    </Section>
  )
}

/** One bot's webhook for an app: set up with a press, then entered in the app by the steps the superpower gives, and given the secret the app shows. */
function HookRow({ power, bot, base }: { power: Superpower; bot: Bot; base: string }) {
  const hook = useStore((s) => s.hooks.find((h) => h.botId === bot.id && h.power === power.id))
  const [secret, setSecret] = useState('')
  const [steps, setSteps] = useState(false)
  const [error, setError] = useState('')
  const which = `${power.name} for ${bot.name}`
  const path = `/api/bots/${bot.id}/hooks/${power.id}`
  const act = (run: Promise<unknown>) => run.then(() => setError(''), (e) => setError(e.message))
  const who = <><BotHead bot={bot} />{bot.name}</>
  if (!hook) {
    return <Row title={who} description="No webhook." status={error} control={<button className="primary" aria-label={`Set up webhook: ${which}`} onClick={() => act(api('PUT', path, {}))}>Set up webhook</button>} />
  }
  const address = hookAddress(base, hook)
  const remove = () => confirm(`Remove ${bot.name}’s webhook for ${power.name}? Its address stops working, and the automations that start on its calls are paused.`) && act(api('DELETE', path))
  return (
    <Row
      title={who}
      description={hookStanding(hook, power.name)}
      status={error}
      control={
        <>
          {hook.secret && <button className="ghost" aria-expanded={steps} onClick={() => setSteps(!steps)}>{steps ? 'Hide the steps' : 'Show the steps'}</button>}
          <button className="ghost" aria-label={`Remove webhook: ${which}`} onClick={remove}>Remove webhook</button>
        </>
      }
    >
      {(!hook.secret || steps) && (
        <div className="hook-steps">
          <ol>
            {power.hooks!.setup.map((step, i) => {
              const [before, after] = step.split('{address}')
              return (
                <li key={i}>
                  {before}
                  {after !== undefined && (address ? <><code className="hook-address">{address}</code> <CopyButton text={address} label="Copy address" /></> : <em>(give the public address above first)</em>)}
                  {after}
                </li>
              )
            })}
          </ol>
          <div className="hook-secret">
            <input className="set-input wide" type="password" autoComplete="off" aria-label={`Signing secret: ${which}`} placeholder="Signing secret" value={secret} onChange={(e) => setSecret(e.target.value)} />
            <button className="primary" disabled={!secret.trim()} onClick={() => act(api('PUT', path, { secret }).then(() => (setSecret(''), setSteps(false))))}>{hook.secret ? 'Change secret' : 'Save secret'}</button>
          </div>
        </div>
      )}
    </Row>
  )
}

/** A superpower's page. Opened from a bot's settings, it is about that bot alone, whose buttons are by its name. */
export function SuperpowerPage({ id, bot }: { id: string; bot?: Bot }) {
  const { loaded } = useSuperpowers()
  const power = useStore((s) => s.superpowers.find((p) => p.id === id))
  const bots = useStore((s) => s.bots)
  const [error, setError] = useState('')
  // A new app-specific password for one that is active.
  const [replacing, setReplacing] = useState(false)
  useCheck(power?.service ? (bot ? [bot.id] : bots.filter((b) => b.superpowers.includes(power.id)).map((b) => b.id)) : [])

  const all = bot ? `#/settings/bots/${encodeURIComponent(bot.id)}/superpowers` : '#/settings/superpowers'
  const active = (bot ? [bot] : bots).filter((b) => power && b.superpowers.includes(power.id))
  // Until the catalog has come, nothing is said about it.
  if (!power) return <Page>{loaded && <p className="set-intro">There is no such superpower. <a href={all}>See all superpowers.</a></p>}</Page>
  return (
    <Page>
      <header className="power-head">
        <Tile power={power} size="big" />
        <div className="power-head-text">
          <h1>{power.name}</h1>
          <p>{power.tagline}</p>
          <p className="faint power-groups">
            {/* Each group opens the catalog on it. */}
            {power.categories.map((c) => <a key={c} href={all} onClick={() => Object.assign(lastLook, { query: '', category: c })}>{c}</a>)}
            {power.site && <a href={power.site} target="_blank" rel="noreferrer">{new URL(power.site).host.replace(/^www\./, '')}</a>}
          </p>
        </div>
        {bot && <PowerHeadAction power={power} bot={bot} fail={setError} />}
      </header>
      {error && <div className="notice error">{error}</div>}

      {/* How the bot may use it, once it is active for the bot: its own settings, a choice for each action, its sign-in. */}
      {bot && bot.superpowers.includes(power.id) && <PowerSettingsSections bot={bot} power={power} replace={() => setReplacing(true)} />}
      {bot && replacing && (power.signInWith ? <AccountActivate bot={bot} power={power} again close={() => setReplacing(false)} /> : <PasswordActivate bot={bot} power={power} again close={() => setReplacing(false)} />)}

      <section className="power-about"><Markdown text={unwrap(power.about)} /></section>

      <Section title="What a bot can do with it">
        {power.can.map((line) => <Row key={line} title={<><Icon name="check" size={14} />{line}</>} />)}
      </Section>

      {!bot && (
        <Section title="Your bots">
          {bots.map((other) => <PowerRow key={other.id} power={power} bot={other} fail={setError} />)}
        </Section>
      )}

      <Section title="What it gives a bot">
        {power.files.length > 0 && <SkillFiles power={power} />}
        {power.service && (
          <Row
            title={<><Icon name="plug" size={15} />Tools from {power.service}</>}
            description={
              power.password
                ? `OpenKumi speaks to ${power.service} itself, with ${power.password.find ? 'a password' : 'an app-specific password'} kept for each bot, encrypted, where the bot cannot read it. The tools are held to your settings: one set to Never is not given to the bot at all, and one set to Ask me first waits for you. Deactivating it forgets the password and the settings.`
                : 'Each bot signs in in its own browser, with an account of its own, kept in that bot’s folder where the bot itself cannot read it. Deactivating the superpower for a bot forgets its sign-in.'
            }
          />
        )}
      </Section>

      {/* A webhook is set up for a bot the superpower is active for; until there is one, there is nothing to set up. */}
      {power.hooks && active.length > 0 && <Webhooks power={power} bots={active} />}
    </Page>
  )
}
