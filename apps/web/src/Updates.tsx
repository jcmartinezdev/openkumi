// Keeping OpenKumi up to date, as the window shows it. There are two things to update, and they
// do it apart: this app (apps/desktop/src/updates.ts), and the server of the environment the
// window shows (apps/server/src/update.ts). The server on this computer is part of the app and
// comes with it. One on another computer can be told to update from here: one installed alone
// does it itself, and one inside the desktop app there has that app update and restart.
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { ServerUpdate } from '@openkumi/shared'
import type { AppUpdate, DesktopState, EnvironmentReport } from '@openkumi/shared/desktop'
import { toldOfUpdate } from '@openkumi/shared/update'
import { t } from '@openkumi/client/i18n'
import { desktop, reason, useDesktop } from './desktop'
import { Icon } from './Icon'
import { Dialog } from './Modals'
import { Row, Section, Switch, useSetting } from './settingsUi'
import { api, useStore } from './store'

const ago = (at: number) => {
  const minutes = Math.round((Date.now() - at) / 60_000)
  return minutes < 1
    ? t('just now')
    : minutes < 60
      ? t('{minutes} min ago', { minutes })
      : minutes < 48 * 60
        ? t('{hours} h ago', { hours: Math.round(minutes / 60) })
        : t('{days} days ago', { days: Math.round(minutes / 1440) })
}

/** A server's new version is in place (`inApp`: downloaded, for the app it is part of), and starts once `working` bots are done, or now. */
const readyNote = (inApp: boolean, version: string | null | undefined, working: number | undefined) =>
  inApp
    ? working
      ? t('OpenKumi {version} is downloaded there, and the app restarts into it once {count, plural, one {# bot is} other {# bots are}} done working.', { version: String(version), count: working })
      : t('OpenKumi {version} is downloaded there. The app is restarting into it.', { version: String(version) })
    : working
      ? t('OpenKumi {version} is in place, and starts once {count, plural, one {# bot is} other {# bots are}} done working.', { version: String(version), count: working })
      : t('OpenKumi {version} is in place and is starting.', { version: String(version) })

/** How a server came to be run, when it is OpenKumi on this computer started outside this app, before how it is updated. */
const startedOutside = (how: string) => t('It was started outside this app, so it is updated on its own. {how}', { how })

/**
 * What a server asked to update answers, or, once it has had as long as the app gives one it asks
 * itself (apps/desktop/src/environments.ts), that it did not answer. The question is neither taken
 * back nor asked again: the server may still be at it, and how it gets on is heard as it goes.
 */
function inTime<T>(answer: Promise<T>, name: string, ms = 120_000): Promise<T> {
  let late: ReturnType<typeof setTimeout> | undefined
  const gaveUp = new Promise<never>((_, reject) => (late = setTimeout(() => reject(new Error(t('{name} did not answer.', { name }))), ms)))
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
  none: (u) => (u.checkedAt ? t('This is the newest version. Looked {when}.', { when: ago(u.checkedAt) }) : t('Looks for a newer version by itself, and downloads it in the background.')),
  checking: () => t('Looking for a newer version…'),
  downloading: (u) => t('Downloading OpenKumi {version}… {progress}%', { version: String(u.version), progress: String(u.progress) }),
  ready: (u) => t('OpenKumi {version} is downloaded. It takes this version’s place when you restart the app, or the next time you quit it.', { version: String(u.version) }),
  failed: (u) => u.error,
  unsupported: () => t('This copy of the app does not update itself: it runs from the repository, or was installed in a way the system looks after.'),
}

const HOW: Record<ServerUpdate['how'], string> = {
  app: t('It is part of the desktop app on that computer, and is updated with the app.'),
  source: t('It runs from its source, and is updated there with git.'),
  installed: t('It was installed on its own, and keeps itself up to date.'),
}
/** A server inside a desktop app that updates itself: asking it to update has that app restart into its new version. */
const IN_APP = t('It is part of the desktop app on that computer. Updating it has that app restart into the new version once no bot there is working.')

/** How this app stands with its own updates, and the button for what there is to do about it. */
export function AppUpdateRow() {
  const app = useDesktop()
  const restart = useRestartForUpdate()
  const mine = app.update
  if (!mine) return null
  return (
    <Row
      id="app-update"
      title={<>{t('This app')}<span className="set-version">{app.version}</span></>}
      description={APP_STATE[mine.state](mine)}
      control={
        mine.state === 'ready' ? (
          <button className="primary" onClick={restart}>{t('Restart to update')}</button>
        ) : mine.state !== 'unsupported' ? (
          <button disabled={mine.state === 'checking' || mine.state === 'downloading'} onClick={() => void desktop.checkForUpdate?.()}>{t('Check for updates')}</button>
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
  const name = here ? t('This computer') : (app.environments.find((e) => e.id === app.current)?.name ?? t('The environment'))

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
      ? t('Looking for a newer version…')
      : update.state === 'downloading'
        ? t('Downloading OpenKumi {version}…', { version: String(update.latest) })
        : update.state === 'ready'
          ? readyNote(inApp, update.staged ?? update.latest, update.working)
          : update.state === 'failed'
            ? update.error
            : out
              ? t('OpenKumi {version} is out.', { version: String(update.latest) })
              : update.checkedAt
                ? t('This is the newest version. Looked {when}.', { when: ago(update.checkedAt) })
                : undefined

  return (
    <Section title={t('Updates')}>
      <AppUpdateRow />
      {/* The server on this computer, run by this app, has nothing of its own to say: it is the app's. */}
      {!(here && app.local.startedHere) && !!about.version && (
        <>
          <Row
            id="server-update"
            title={<>{here ? t('OpenKumi on this computer') : name}<span className="set-version">{about.version}</span></>}
            description={here ? startedOutside(inApp && askable ? IN_APP : HOW[update.how]) : inApp && askable ? IN_APP : HOW[update.how]}
            status={error || serverStatus}
            control={
              askable &&
              (update.state === 'ready' && update.working ? (
                <button disabled={asking} onClick={() => confirm(t('{count, plural, one {# bot is} other {# bots are}} working {where, select, app {on that computer} other {there}}. Starting the new version now stops them; what they have done so far is kept. Start it now?', { count: update.working, where: inApp ? 'app' : 'other' })) && void updateServer(true)}>{t('Start it now')}</button>
              ) : (
                <button disabled={asking || update.state === 'checking' || update.state === 'downloading' || update.state === 'ready'} onClick={() => void updateServer(false)}>{out ? t('Update') : t('Check for updates')}</button>
              ))
            }
          />
          {update.how === 'installed' && (
            <Row
              id="server-auto-update"
              title={t('Update by itself')}
              description={t('It fetches a new version when one is out, and starts it once no bot is working. Off, it only updates when you ask.')}
              reset={auto.reset}
              control={<Switch label={t('Update by itself')} checked={auto.value} onChange={auto.set} />}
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
  const base = { id: 'app', name: t('This app'), version: app.version, offered: false }
  const comes = (about: string) => (app.local.enabled && app.local.startedHere ? t('{about} OpenKumi on this computer comes with it.', { about }) : about)
  switch (mine.state) {
    case 'ready':
      return { ...base, next: mine.version ?? undefined, offered: true, about: comes(t('Downloaded. Restarting the app puts it in place, and stops the bots at work on this computer for that moment.')) }
    case 'none':
      return { ...base, newest: !!mine.checkedAt, about: comes(t('Looks for a newer version by itself, and downloads it in the background.')) }
    case 'unsupported':
      return { ...base, about: APP_STATE.unsupported(mine) }
    default:
      return { ...base, next: mine.version ?? undefined, about: comes(t('Looks for a newer version by itself, and downloads it in the background.')), status: APP_STATE[mine.state](mine) }
  }
}

function serverItem(id: string, name: string, report: EnvironmentReport | undefined, looking: boolean): UpdateItem {
  const base = { id, name, version: report?.version, offered: false }
  if (!report) return { ...base, about: looking ? t('Asking…') : t('Not asked yet.') }
  switch (report.status) {
    case 'unreachable':
      return { ...base, about: t('Not reachable right now.') }
    case 'refused':
      return { ...base, about: t('No longer lets this computer in.') }
    case 'newer':
      return { ...base, about: t('Runs a newer OpenKumi than this app can work with. Update this app.') }
    case 'outdated': {
      // When it says how it is updated, only one that can be asked is offered; one already under
      // way (or waiting on its bots, to be started now) is shown as it says, below.
      const said = report.update
      if (said && (said.state === 'checking' || said.state === 'downloading' || said.state === 'ready')) break
      return report.canUpdate && (!said || (said.updatable ?? said.how === 'installed'))
        ? { ...base, offered: true, about: t('Runs an older OpenKumi, which this app cannot work with until it is updated.') }
        : { ...base, about: t('Runs an OpenKumi this app cannot work with, and that cannot be updated from here. Update it on that computer.') }
    }
  }
  const update = report.update
  if (!update) return { ...base, about: t('Did not say how it stands with its updates.') }
  const askable = update.updatable ?? update.how === 'installed'
  const inApp = update.how === 'app'
  const out = !!update.latest && !!report.version && newer(update.latest, report.version)
  // One installed alone with a newer version waiting was set not to update by itself.
  const how = inApp && askable ? IN_APP : out && update.how === 'installed' ? t('It was installed on its own. Updating fetches the new version and starts it once no bot there is working.') : HOW[update.how]
  const about = id === 'local' ? startedOutside(how) : how
  const next = out ? update.latest! : undefined
  switch (update.state) {
    case 'checking':
      return { ...base, about, status: t('Looking for a newer version…') }
    case 'downloading':
      return { ...base, about, next: update.latest ?? undefined, status: t('Downloading OpenKumi {version}…', { version: String(update.latest) }) }
    case 'ready': {
      const staged = update.staged ?? update.latest ?? undefined
      const status = readyNote(inApp, staged, update.working)
      return { ...base, about, next: staged, status, waiting: askable && update.working ? update.working : undefined }
    }
    case 'failed':
      return { ...base, about, next, offered: askable && out, status: update.error }
  }
  if (out) return { ...base, about, next, offered: askable, status: askable ? undefined : t('OpenKumi {version} is out.', { version: String(update.latest) }) }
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
  const servers = [...(outsideHere(app) ? [{ id: 'local', name: t('OpenKumi on this computer') }] : []), ...app.environments.filter((e) => e.enabled)]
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
    <button className="update-arrow" title={t('Update: {what}', { what })} aria-label={t('Update: {what}', { what })} onClick={open}>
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
    confirm(t('{count, plural, one {# bot is} other {# bots are}} working on {name}. Starting the new version now stops them; what they have done so far is kept. Start it now?', { count: item.waiting!, name: item.name })) && void askServer(item, true)

  const label = chosen.length === 1 && chosen[0].id === 'app' ? t('Restart to update') : chosen.length ? t('Update {count}', { count: chosen.length }) : t('Update')
  return (
    <Dialog title={t('Updates')} close={close}>
      <p className="updates-lead">
        {open.length
          ? t('Pick what to update. A server waits until its bots are done, then restarts into the new version. This app restarts last.')
          : items.some((item) => item.waiting)
            ? t('A new version waits until the bots are done. Start now does not wait for them; what they have done so far is kept.')
            : Object.values(told).some((note) => !note.error)
              ? t('Asked. Each one goes on by itself from here, and this window can be closed.')
              : t('Nothing to update right now.')}
      </p>
      <ul className="updates-list" aria-label={t('What there is to update')}>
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
              {item.newest && <span className="updates-newest">{t('Up to date')}</span>}
              {!!item.waiting && <button className="small" disabled={busy} onClick={() => startNow(item)}>{t('Start now')}</button>}
            </li>
          )
        })}
      </ul>
      <div className="updates-foot">
        <small className="grow">
          {/* It is asked again every few seconds while open: only the first time is said. */}
          {now.at ? t('Asked {when}.', { when: ago(now.at) }) : now.looking ? t('Asking the servers…') : ''}{' '}
          <button className="link" onClick={() => (void lookAtServers(true), void desktop.checkForUpdate?.())}>{t('Check again')}</button>
        </small>
        <button className="ghost" onClick={close}>{open.length ? t('Cancel') : t('Close')}</button>
        <button className="primary" disabled={busy || !chosen.length} onClick={() => void update()}>{busy ? t('Updating…') : label}</button>
      </div>
    </Dialog>
  )
}
