// Keeping OpenKumi up to date, as the window shows it. There are two things to update, and they
// do it apart: this app (apps/desktop/src/updates.ts), and the server of the environment the
// window shows (apps/server/src/update.ts). The server on this computer is part of the app and
// comes with it. One on another computer can be told to update from here: one installed alone
// does it itself, and one inside the desktop app there has that app update and restart.
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { ServerUpdate } from '@openkumi/shared'
import type { AppUpdate, DesktopState, EnvironmentReport } from '@openkumi/shared/desktop'
import { toldOfUpdate } from '@openkumi/shared/update'
import { desktop, reason, useDesktop } from './desktop'
import { Icon } from './Icon'
import { Dialog } from './Modals'
import { Row, Section, Switch, useSetting } from './settingsUi'
import { api, useStore } from './store'

const bots = (n: number) => (n === 1 ? '1 bot is' : `${n} bots are`)
const ago = (at: number) => {
  const minutes = Math.round((Date.now() - at) / 60_000)
  return minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : minutes < 48 * 60 ? `${Math.round(minutes / 60)} h ago` : `${Math.round(minutes / 1440)} days ago`
}

/**
 * What a server asked to update answers, or, once it has had as long as the app gives one it asks
 * itself (apps/desktop/src/environments.ts), that it did not answer. The question is neither taken
 * back nor asked again: the server may still be at it, and how it gets on is heard as it goes.
 */
function inTime<T>(answer: Promise<T>, name: string, ms = 120_000): Promise<T> {
  let late: ReturnType<typeof setTimeout> | undefined
  const gaveUp = new Promise<never>((_, reject) => (late = setTimeout(() => reject(new Error(`${name} did not answer.`)), ms)))
  return Promise.race([answer, gaveUp]).finally(() => clearTimeout(late))
}

/** Whether version `a` comes after `b` (plain x.y.z versions). */
const newer = (a: string, b: string) => {
  const [x, y] = [a, b].map((v) => v.split('-')[0].split('.').map(Number))
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  return false
}

/**
 * Restarts the app into the version it has downloaded. Quitting stops the server this app runs,
 * and with it the bots at work on this computer. The app behind the window asks first when there
 * are any (apps/desktop/src/main.ts): it knows about them whichever environment the window shows.
 */
export function useRestartForUpdate(): () => void {
  return () => void desktop.installUpdate?.().catch((e) => alert(reason(e)))
}

const APP_STATE: Record<AppUpdate['state'], (update: AppUpdate) => string> = {
  none: (u) => (u.checkedAt ? `This is the newest version. Looked ${ago(u.checkedAt)}.` : 'Looks for a newer version by itself, and downloads it in the background.'),
  checking: () => 'Looking for a newer version…',
  downloading: (u) => `Downloading OpenKumi ${u.version}… ${u.progress}%`,
  ready: (u) => `OpenKumi ${u.version} is downloaded. It takes this version’s place when you restart the app, or the next time you quit it.`,
  failed: (u) => u.error,
  unsupported: () => 'This copy of the app does not update itself: it runs from the repository, or was installed in a way the system looks after.',
}

const HOW: Record<ServerUpdate['how'], string> = {
  app: 'It is part of the desktop app on that computer, and is updated with the app.',
  source: 'It runs from its source, and is updated there with git.',
  installed: 'It was installed on its own, and keeps itself up to date.',
}
/** A server inside a desktop app that updates itself: asking it to update has that app restart into its new version. */
const IN_APP = 'It is part of the desktop app on that computer. Updating it has that app restart into the new version once no bot there is working.'

/** How this app stands with its own updates, and the button for what there is to do about it. */
export function AppUpdateRow() {
  const app = useDesktop()
  const restart = useRestartForUpdate()
  const mine = app.update
  if (!mine) return null
  return (
    <Row
      id="app-update"
      title={<>This app<span className="set-version">{app.version}</span></>}
      description={APP_STATE[mine.state](mine)}
      control={
        mine.state === 'ready' ? (
          <button className="primary" onClick={restart}>Restart to update</button>
        ) : mine.state !== 'unsupported' ? (
          <button disabled={mine.state === 'checking' || mine.state === 'downloading'} onClick={() => void desktop.checkForUpdate?.()}>Check for updates</button>
        ) : undefined
      }
    />
  )
}

/** The About page's part on updates: this app, then the server of the environment it shows. */
export function UpdatesSection() {
  const app = useDesktop()
  const about = useStore((s) => s.about)
  const update = useStore((s) => s.update)
  const auto = useSetting('autoUpdate')
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')
  const here = app.current === 'local'
  const name = here ? 'This computer' : (app.environments.find((e) => e.id === app.current)?.name ?? 'The environment')

  /** Has the server fetch the newest version now, and start it at once (`now`) or when its bots are done. */
  const updateServer = async (now: boolean) => {
    setError('')
    setAsking(true)
    try {
      const said = await api<ServerUpdate>('POST', '/api/update', { now })
      if (said.state === 'failed') setError(said.error)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setAsking(false)
    }
  }

  const out = !!update.latest && newer(update.latest, about.version)
  // Older servers do not say; of those, only one installed alone could be asked.
  const askable = update.updatable ?? update.how === 'installed'
  const inApp = update.how === 'app'
  const serverStatus =
    update.state === 'checking'
      ? 'Looking for a newer version…'
      : update.state === 'downloading'
        ? `Downloading OpenKumi ${update.latest}…`
        : update.state === 'ready'
          ? inApp
            ? `OpenKumi ${update.staged ?? update.latest} is downloaded there${update.working ? `, and the app restarts into it once ${bots(update.working)} done working` : '. The app is restarting into it'}.`
            : `OpenKumi ${update.staged ?? update.latest} is in place${update.working ? `, and starts once ${bots(update.working)} done working` : ' and is starting'}.`
          : update.state === 'failed'
            ? update.error
            : out
              ? `OpenKumi ${update.latest} is out.`
              : update.checkedAt
                ? `This is the newest version. Looked ${ago(update.checkedAt)}.`
                : undefined

  return (
    <Section title="Updates">
      <AppUpdateRow />
      {/* The server on this computer, run by this app, has nothing of its own to say: it is the app's. */}
      {!(here && app.local.startedHere) && !!about.version && (
        <>
          <Row
            id="server-update"
            title={<>{here ? 'OpenKumi on this computer' : name}<span className="set-version">{about.version}</span></>}
            description={(here ? 'It was started outside this app, so it is updated on its own. ' : '') + (inApp && askable ? IN_APP : HOW[update.how])}
            status={error || serverStatus}
            control={
              askable &&
              (update.state === 'ready' && update.working ? (
                <button disabled={asking} onClick={() => confirm(`${bots(update.working)} working ${inApp ? 'on that computer' : 'there'}. Starting the new version now stops them; what they have done so far is kept. Start it now?`) && void updateServer(true)}>Start it now</button>
              ) : (
                <button disabled={asking || update.state === 'checking' || update.state === 'downloading' || update.state === 'ready'} onClick={() => void updateServer(false)}>{out ? 'Update' : 'Check for updates'}</button>
              ))
            }
          />
          {update.how === 'installed' && (
            <Row
              id="server-auto-update"
              title="Update by itself"
              description="It fetches a new version when one is out, and starts it once no bot is working. Off, it only updates when you ask."
              reset={auto.reset}
              control={<Switch label="Update by itself" checked={auto.value} onChange={auto.set} />}
            />
          )}
        </>
      )}
    </Section>
  )
}

// ---- everything there is to update, in one place
// The sidebar shows an arrow once anything has a newer version to ask for: this app, or a server
// it does not run (one on another computer, or one started on this computer outside the app).
// The arrow opens a window that lists them all, ticked when there is something to do, and asks
// each one ticked: the servers first, then this app, whose restart closes the window.

/** What the servers this app does not run said last about their updates (DesktopBridge.serverUpdates), and when they were asked it. */
interface Looked {
  reports: Record<string, EnvironmentReport>
  at: number
  looking: boolean
}
let looked: Looked = { reports: {}, at: 0, looking: false }
const lookers = new Set<() => void>()
const setLooked = (patch: Partial<Looked>) => {
  looked = { ...looked, ...patch }
  lookers.forEach((fn) => fn())
}
let asking: Promise<void> | null = null

/**
 * Asks every server this app does not run how it stands with its updates. One question at a time:
 * a second is answered by the one under way, or, `fresh`, asked again once that is done, for an
 * answer from after now (the list of servers changed, or one was just asked to update).
 */
export function lookAtServers(fresh = false): Promise<void> {
  if (!desktop?.serverUpdates) return Promise.resolve()
  if (asking) return fresh ? asking.then(() => lookAtServers()) : asking
  setLooked({ looking: true })
  const at = Date.now()
  asking = desktop
    .serverUpdates()
    .then((reports) => setLooked({ reports, at }), () => {})
    .finally(() => {
      asking = null
      setLooked({ looking: false })
    })
  return asking
}

const useLooked = () => useSyncExternalStore((fn) => (lookers.add(fn), () => void lookers.delete(fn)), () => looked)

/** One thing to update: this app, or a server it does not run. */
export interface UpdateItem {
  /** "app" for this app; otherwise the environment's id, "local" being OpenKumi on this computer started outside the app. */
  id: string
  name: string
  /** The version it runs, when known. */
  version?: string
  /** The newer version, when there is one. */
  next?: string
  /** How it is updated, or what stands in the way. */
  about: string
  /** What is going on with it right now. */
  status?: string
  /** It has something newer that can be asked for now: offered in the window, ticked. */
  offered: boolean
  /** It looked, and runs the newest version. */
  newest?: boolean
  /** Its new version is in place and waits for this many bots to be done: it can be started now instead. */
  waiting?: number
  /** The server the window shows and is connected to: how it stands is heard over that connection, and it is asked over it too. */
  shown?: boolean
}

/** OpenKumi on this computer was started outside this app, so it is a server of its own to update. */
const outsideHere = (app: DesktopState) => app.local.enabled && app.local.state === 'running' && !app.local.startedHere

function appItem(app: DesktopState, mine: AppUpdate): UpdateItem {
  const base = { id: 'app', name: 'This app', version: app.version, offered: false }
  const comes = app.local.enabled && app.local.startedHere ? ' OpenKumi on this computer comes with it.' : ''
  switch (mine.state) {
    case 'ready':
      return { ...base, next: mine.version ?? undefined, offered: true, about: `Downloaded. Restarting the app puts it in place, and stops the bots at work on this computer for that moment.${comes}` }
    case 'none':
      return { ...base, newest: !!mine.checkedAt, about: `Looks for a newer version by itself, and downloads it in the background.${comes}` }
    case 'unsupported':
      return { ...base, about: APP_STATE.unsupported(mine) }
    default:
      return { ...base, next: mine.version ?? undefined, about: `Looks for a newer version by itself, and downloads it in the background.${comes}`, status: APP_STATE[mine.state](mine) }
  }
}

function serverItem(id: string, name: string, report: EnvironmentReport | undefined, looking: boolean): UpdateItem {
  const base = { id, name, version: report?.version, offered: false }
  if (!report) return { ...base, about: looking ? 'Asking…' : 'Not asked yet.' }
  switch (report.status) {
    case 'unreachable':
      return { ...base, about: 'Not reachable right now.' }
    case 'refused':
      return { ...base, about: 'No longer lets this computer in.' }
    case 'newer':
      return { ...base, about: 'Runs a newer OpenKumi than this app can work with. Update this app.' }
    case 'outdated': {
      // When it says how it is updated, only one that can be asked is offered; one already under
      // way (or waiting on its bots, to be started now) is shown as it says, below.
      const said = report.update
      if (said && (said.state === 'checking' || said.state === 'downloading' || said.state === 'ready')) break
      return report.canUpdate && (!said || (said.updatable ?? said.how === 'installed'))
        ? { ...base, offered: true, about: 'Runs an older OpenKumi, which this app cannot work with until it is updated.' }
        : { ...base, about: 'Runs an OpenKumi this app cannot work with, and that cannot be updated from here. Update it on that computer.' }
    }
  }
  const update = report.update
  if (!update) return { ...base, about: 'Did not say how it stands with its updates.' }
  const askable = update.updatable ?? update.how === 'installed'
  const inApp = update.how === 'app'
  const out = !!update.latest && !!report.version && newer(update.latest, report.version)
  // One installed alone with a newer version waiting was set not to update by itself.
  const how = inApp && askable ? IN_APP : out && update.how === 'installed' ? 'It was installed on its own. Updating fetches the new version and starts it once no bot there is working.' : HOW[update.how]
  const about = (id === 'local' ? 'It was started outside this app, so it is updated on its own. ' : '') + how
  const next = out ? update.latest! : undefined
  switch (update.state) {
    case 'checking':
      return { ...base, about, status: 'Looking for a newer version…' }
    case 'downloading':
      return { ...base, about, next: update.latest ?? undefined, status: `Downloading OpenKumi ${update.latest}…` }
    case 'ready': {
      const staged = update.staged ?? update.latest ?? undefined
      const status = inApp
        ? `OpenKumi ${staged} is downloaded there${update.working ? `, and the app restarts into it once ${bots(update.working)} done working` : '. The app is restarting into it'}.`
        : `OpenKumi ${staged} is in place${update.working ? `, and starts once ${bots(update.working)} done working` : ' and is starting'}.`
      return { ...base, about, next: staged, status, waiting: askable && update.working ? update.working : undefined }
    }
    case 'failed':
      return { ...base, about, next, offered: askable && out, status: update.error }
  }
  if (out) return { ...base, about, next, offered: askable, status: askable ? undefined : `OpenKumi ${update.latest} is out.` }
  return { ...base, about, newest: !!update.checkedAt }
}

/**
 * Everything there is to update, this app first; the ones with something newer to ask for; and
 * those with something to do: offered, or waiting on their bots with a new version, which can be started now.
 */
export function useUpdates(): { items: UpdateItem[]; offered: UpdateItem[]; due: UpdateItem[]; looked: Looked } {
  const app = useDesktop()
  const about = useStore((s) => s.about)
  const update = useStore((s) => s.update)
  const connected = useStore((s) => s.connected)
  const now = useLooked()
  const items: UpdateItem[] = app.update ? [appItem(app, app.update)] : []
  const servers = [...(outsideHere(app) ? [{ id: 'local', name: 'OpenKumi on this computer' }] : []), ...app.environments.filter((e) => e.enabled)]
  for (const { id, name } of servers) {
    // The one the window shows tells it how it stands as that changes: it is fresher than what was asked.
    const shown = id === app.current && connected && !!about.version
    const report = shown ? { status: 'connected' as const, addresses: {}, version: about.version, update } : now.reports[id]
    items.push({ ...serverItem(id, name, report, now.looking), ...(shown ? { shown } : {}) })
  }
  return { items, offered: items.filter((item) => item.offered), due: items.filter((item) => item.offered || item.waiting), looked: now }
}

/**
 * Asks the servers this app does not run as the window opens, every half hour after, and whenever
 * the list of them changes. Used once, by the sidebar, which is there as long as the window is.
 */
export function useLookingAtServers() {
  const app = useDesktop()
  const known = `${outsideHere(app)}:${app.environments.filter((e) => e.enabled).map((e) => e.id).join()}`
  useEffect(() => {
    void lookAtServers(true)
    const timer = setInterval(() => void lookAtServers(), 30 * 60_000)
    return () => clearInterval(timer)
  }, [known])
}

/**
 * The arrow at the foot of the sidebar (and of the settings' sections), there only while something
 * has a newer version to ask for, or one waiting on its bots that can be started now.
 */
export function UpdateArrow({ open }: { open: () => void }) {
  const { due } = useUpdates()
  if (!due.length) return null
  const what = due.map((item) => (item.next ? `${item.name} (${item.next})` : item.name)).join(', ')
  return (
    <button className="update-arrow" title={`Update: ${what}`} aria-label={`Update: ${what}`} onClick={open}>
      <Icon name="up" size={14} />
    </button>
  )
}

/** The window the arrow opens: everything there is to update, and what to update now. */
export function UpdatesDialog({ close }: { close: () => void }) {
  const app = useDesktop()
  const { items, offered, looked: now } = useUpdates()
  /** The ones unticked: whatever has something newer is ticked, including what turns up while the window is open. */
  const [skipped, setSkipped] = useState<Set<string>>(() => new Set())
  /** What each one asked said it will do, or why it could not be asked. */
  const [told, setTold] = useState<Record<string, { text: string; error?: boolean }>>({})
  /** When each one was asked: until it has been heard from since, it is not offered again. */
  const [askedAt, setAskedAt] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState(false)
  // Asked again as it opens, and every few seconds while it is open, so what was asked is seen to happen.
  useEffect(() => {
    void lookAtServers()
    const timer = setInterval(() => void lookAtServers(), 6000)
    return () => clearInterval(timer)
  }, [])

  // One just asked is not offered again until it has been heard from since: then how it stands
  // decides, so one that has not put the new version in place yet can be asked again.
  // The one the window shows is heard from as it changes.
  const asked = (item: UpdateItem) => item.id !== app.current && item.id in askedAt && askedAt[item.id] >= now.at
  const open = offered.filter((item) => !asked(item))
  const chosen = open.filter((item) => !skipped.has(item.id))
  const tick = (id: string, on: boolean) =>
    setSkipped((before) => {
      const after = new Set(before)
      if (on) after.delete(id)
      else after.add(id)
      return after
    })
  const say = (id: string, text: string, error = false) => setTold((before) => ({ ...before, [id]: { text, error } }))

  /**
   * Asks one server, and says what it said. Whether it could be asked. The one the window shows is
   * asked over the window's connection, as Settings › About asks it: that connection works, while
   * the app behind the window would first have to find the server again at its addresses, on its
   * own, and could fail to where the window does not.
   */
  const askServer = async (item: UpdateItem, startNow = false) => {
    try {
      const said = item.shown
        ? toldOfUpdate(item.name, await inTime(api<ServerUpdate>('POST', '/api/update', startNow ? { now: true } : {}), item.name), item.version, startNow)
        : await desktop.updateEnvironment!(item.id, startNow)
      say(item.id, said)
      setAskedAt((before) => ({ ...before, [item.id]: Date.now() }))
      return true
    } catch (e) {
      say(item.id, reason(e), true)
      return false
    }
  }

  const update = async () => {
    setBusy(true)
    const servers = chosen.filter((item) => item.id !== 'app')
    const fine = (await Promise.all(servers.map((item) => askServer(item)))).every(Boolean)
    void lookAtServers(true)
    // This app last, since restarting it closes the window; and not when a server could not be
    // asked, so that why can be read first. The app asks first when bots are at work on this computer.
    if (fine && chosen.some((item) => item.id === 'app')) await desktop.installUpdate?.().catch((e) => say('app', reason(e), true))
    setBusy(false)
  }

  const startNow = (item: UpdateItem) =>
    confirm(`${bots(item.waiting!)} working on ${item.name}. Starting the new version now stops them; what they have done so far is kept. Start it now?`) && void askServer(item, true)

  const label = chosen.length === 1 && chosen[0].id === 'app' ? 'Restart to update' : chosen.length ? `Update ${chosen.length}` : 'Update'
  return (
    <Dialog title="Updates" close={close}>
      <p className="updates-lead">
        {open.length
          ? 'Pick what to update. A server waits until its bots are done, then restarts into the new version. This app restarts last.'
          : items.some((item) => item.waiting)
            ? 'A new version waits until the bots are done. Start now does not wait for them; what they have done so far is kept.'
            : Object.values(told).some((note) => !note.error)
              ? 'Asked. Each one goes on by itself from here, and this window can be closed.'
              : 'Nothing to update right now.'}
      </p>
      <ul className="updates-list" aria-label="What there is to update">
        {items.map((item) => {
          // What one asked said it will do, until it runs the newest version.
          const note = told[item.id]?.error || !item.newest ? told[item.id] : undefined
          const offer = item.offered && !asked(item)
          const text = (
            <span className="updates-text">
              <strong>
                {item.name}
                {item.version && (
                  <span className="set-version">
                    {item.version}
                    {item.next && item.next !== item.version && <> → <em>{item.next}</em></>}
                  </span>
                )}
              </strong>
              <span className="updates-about">{item.about}</span>
              {(note || item.status) && <span className={`updates-status ${note?.error ? 'error' : ''}`} role={note ? 'status' : undefined}>{note?.text ?? item.status}</span>}
            </span>
          )
          return (
            <li key={item.id} className="updates-item" data-id={item.id}>
              {offer ? (
                <label className="updates-pick">
                  <input type="checkbox" disabled={busy} checked={!skipped.has(item.id)} onChange={(e) => tick(item.id, e.target.checked)} />
                  {text}
                </label>
              ) : (
                <div className="updates-pick">
                  <span className="updates-box" aria-hidden />
                  {text}
                </div>
              )}
              {item.newest && <span className="updates-newest">Up to date</span>}
              {!!item.waiting && <button className="small" disabled={busy} onClick={() => startNow(item)}>Start now</button>}
            </li>
          )
        })}
      </ul>
      <div className="updates-foot">
        <small className="grow">
          {/* It is asked again every few seconds while open: only the first time is said. */}
          {now.at ? `Asked ${ago(now.at)}.` : now.looking ? 'Asking the servers…' : ''}{' '}
          <button className="link" onClick={() => (void lookAtServers(true), void desktop.checkForUpdate?.())}>Check again</button>
        </small>
        <button className="ghost" onClick={close}>{open.length ? 'Cancel' : 'Close'}</button>
        <button className="primary" disabled={busy || !chosen.length} onClick={() => void update()}>{busy ? 'Updating…' : label}</button>
      </div>
    </Dialog>
  )
}
