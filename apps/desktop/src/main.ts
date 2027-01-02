// The desktop app. Its work is split over separate processes and threads, so that none of it can
// hold up another part:
//   - this process: the window, the menu, the list of environments. It does no work of its own.
//   - the local environment (local.ts): OpenKumi's server, in a process of its own.
//   - the window (apps/web): the interface, loaded from the app itself, talking straight to the
//     environment it shows; its connection and the drawing of a bot's browser run on a worker thread.
import { BrowserWindow, Menu, type MenuItemConstructorOptions, Notification, app, dialog, ipcMain, nativeTheme, shell } from 'electron'
import type { DesktopState, EnvironmentReport, Link, Notice } from '@openkumi/shared/desktop'
import { type Language, isLanguage, language, pickLanguage, startLanguage, t, tx } from '@openkumi/shared/i18n'
import { shownName } from '@openkumi/shared/people'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { checkNew, ordered, refusal, withFound } from '@openkumi/client/addresses'
import { pair, parseAddress } from '@openkumi/client/pair'
import { TRANSLATIONS as CLIENT_SPANISH } from '@openkumi/client/es'
import { TRANSLATIONS as CLIENT_GERMAN } from '@openkumi/client/de'
import { TRANSLATIONS as CLIENT_FRENCH } from '@openkumi/client/fr'
import { TRANSLATIONS as CLIENT_PORTUGUESE } from '@openkumi/client/pt'
import { canDictate, cancelDictation, microphone, openMicrophoneSettings, startDictation, stopDictation } from './dictation.ts'
import { connectState, forget as forgetWaiting, signIn, startConnect } from './connect.ts'
import { askServer, askToUpdate, config, find, hello, nameOf, save, setLoginItemOf, showing, statuses, turnedOn, updateOf } from './environments.ts'
import { TRANSLATIONS as GERMAN } from './de.ts'
import { TRANSLATIONS as SPANISH } from './es.ts'
import { TRANSLATIONS as FRENCH } from './fr.ts'
import { TRANSLATIONS as PORTUGUESE } from './pt.ts'
import { lookAtLoginItem, loginItem, onLoginItemChange, openLoginItems, openedAtLogin, setLoginItem, startLoginItems } from './loginItem.ts'
import { local, managing, me, onLocalChange, onServerMessage, peopleHere, retryLocal, runningHere, serverOf, shows, startLocal, stopLocal, tell, workingIn, workingInApp } from './local.ts'
import { ASSUME_YES, CATCH_SIGN_INS, FAKE_MICROPHONE, HIDDEN, LANGUAGE, PRELOAD } from './paths.ts'
import { addPerson, people, removePerson, renamePerson } from './people.ts'
import { readTemplateLink, type TemplateRequest } from '@openkumi/shared/templates'
import { APP_URL, keepPage, serveInterface } from './protocol.ts'
import { checkSelection, closeSelection, screenKey, screenOwner, startScreenAsk } from './screenAsk.ts'
import { startUpdateRequests } from './updateAsked.ts'
import { checkForUpdate, installUpdate, onUpdateChange, startUpdates, updateState } from './updates.ts'

let win: BrowserWindow | null = null
let askScreen: () => void

// ---- the language
// The app is in the language chosen in Settings, or else in the first of the computer's it is
// written in, else English. The menus change at once; the window loads again in it.

/** The computer's languages, most wanted first; or the one OPENKUMI_LANGUAGE says to take for them (the tests, the screenshots). */
const systemLanguages = () => (isLanguage(LANGUAGE) ? [LANGUAGE] : app.getPreferredSystemLanguages())

/** Puts the app's own words (menus, dialogs, notifications) in its language. Called once the app is ready, and on a change. */
function speak() {
  startLanguage(config.language ?? pickLanguage(systemLanguages()), [CLIENT_SPANISH, CLIENT_GERMAN, CLIENT_FRENCH, CLIENT_PORTUGUESE, SPANISH, GERMAN, FRENCH, PORTUGUESE], systemLanguages())
}

function setLanguage(chosen: Language | null) {
  if (chosen === null) delete config.language
  else config.language = chosen
  save()
  speak()
  announce()
}

// ---- sign-ins in this computer's own browser
// A superpower's sign-in can happen in the browser on this computer, where the person's accounts
// already are. The service then sends that browser back to an openkumi:// address, which the
// computer opens with this app, and the app hands it to the window to pass on to its environment.

/** The way back from a sign-in (the server's APP_RETURN, apps/server/src/mcp.ts). */
const SIGN_IN_RETURN = 'openkumi://sign-in/callback?'
/** This app is what the computer opens that address with. Only an installed app can be. */
let catchesSignIns = CATCH_SIGN_INS
/** A way back that arrived before the window could take it. */
let waitingReturn: string | null = null

let waitingTemplate: TemplateRequest | undefined

function openLink(url: string) {
  if (url.startsWith(SIGN_IN_RETURN)) return handBack(url)
  const request = readTemplateLink(url)
  if (!request) return
  if (win && !win.isDestroyed() && !win.webContents.isLoading()) win.webContents.send('desktop:template', request)
  else waitingTemplate = request
  if (!HIDDEN && app.isReady()) {
    if (win?.isMinimized()) win.restore()
    win?.show()
    app.focus({ steal: true })
  }
}

/** Gives the window a way back from a sign-in, to pass on to its environment, and brings the person back to the app. */
function handBack(url: string) {
  if (win && !win.isDestroyed() && !win.webContents.isLoading()) win.webContents.send('desktop:sign-in', url)
  else waitingReturn = url
  // The person was in their browser; they carry on here.
  if (win?.isMinimized()) win.restore()
  win?.show()
  app.focus({ steal: true })
}

// ---- sign-ins that come back to this computer itself
// Some services (Google) send a browser back from their sign-in only to the computer the browser
// is on, at a port the app picks. So the app waits there for a while, hands what arrives to the
// window like any other way back, and tells the person in their browser to return to OpenKumi.
// Anything on this computer can knock there, so only what carries the value of a sign-in the window
// said it started is taken; whether it is good is then for the environment to tell.

/** Where the app waits for a sign-in to come back, while one may, and the values (`state`) of the sign-ins it waits for. */
let waitingHere: { server: http.Server; address: string; timer: ReturnType<typeof setTimeout>; expected: Set<string> } | null = null
/** How long it waits. */
const WAITS_FOR = 15 * 60_000

const backPage = (allowed: boolean) =>
  `<!doctype html><meta charset="utf-8"><title>OpenKumi</title><meta name="viewport" content="width=device-width"><body style="font: 16px/1.5 -apple-system, system-ui, sans-serif; margin: 12vh auto; max-width: 26em; padding: 0 1.5em; color: #18181b"><h1 style="font-size: 20px">${allowed ? t('Back to OpenKumi') : t('Not signed in')}</h1><p>${allowed ? t('You can close this tab. OpenKumi finishes signing in and shows you the rest.') : t('The sign-in was not completed. Go back to OpenKumi and start it again.')}</p></body>`

function stopWaitingHere() {
  if (!waitingHere) return
  clearTimeout(waitingHere.timer)
  waitingHere.server.close()
  waitingHere = null
}

/**
 * Starts waiting for a sign-in to come back to this computer, and gives where to. Asked again while
 * it waits, it waits on at the same address. `expect` is the value of a sign-in the window started
 * (its `state`): only a way back that carries one of those is passed on.
 */
async function listenForSignIn(expect?: unknown): Promise<string> {
  if (!waitingHere) {
    const server = http.createServer((req, res) => {
      const here = waitingHere
      let url: URL | null = null
      try {
        url = new URL(req.url ?? '/', 'http://127.0.0.1')
      } catch {
        // Not an address at all.
      }
      // Only what a sign-in the window started comes back with: its own page, with that sign-in's value. Each is taken once.
      const state = url?.searchParams.get('state') ?? ''
      if (!here || !url || req.method !== 'GET' || url.pathname !== '/' || !here.expected.delete(state)) return void res.writeHead(404).end()
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }).end(backPage(url.searchParams.has('code')))
      handBack(`${here.address}${url.search}`)
    })
    // On this computer alone: nothing on the network can reach it.
    await new Promise<void>((done, fail) => server.once('error', fail).listen(0, '127.0.0.1', done))
    const { port } = server.address() as { port: number }
    waitingHere = { server, address: `http://127.0.0.1:${port}/`, timer: setTimeout(stopWaitingHere, WAITS_FOR), expected: new Set() }
  }
  clearTimeout(waitingHere.timer)
  waitingHere.timer = setTimeout(stopWaitingHere, WAITS_FOR)
  if (typeof expect === 'string' && expect.length >= 16 && expect.length <= 200 && waitingHere.expected.size < 20) waitingHere.expected.add(expect)
  return waitingHere.address
}

// ---- what the bots have for their owner, outside the window
// The window works out which bots need their owner, or have something for them to read now
// (@openkumi/client/attention), and says so here: a count on the app's icon, and a notification for
// each such bot while the window is not in front. Clicking one brings the window forward at that bot.

/** The notification of each bot the window named last: what it said, and the one on screen, if it was shown. */
const noticed = new Map<string, { said: string; shown: Notification | null }>()
/** A notification clicked while there was no window to tell. */
let waitingNotice: [string, string?] | null = null
/**
 * Tests run the app with its window off the screen, where it is never in front and nobody would
 * want its notifications: what it would have shown is only noted, for them to read.
 */
const noted: { count: number; shown: Notice[]; click: (id: string) => void } = { count: 0, shown: [], click: (id) => openNotice(id) }
if (HIDDEN) (globalThis as { attention?: typeof noted }).attention = noted

const inFront = () => !!win && !win.isDestroyed() && win.isVisible() && !win.isMinimized() && win.isFocused()

function openNotice(id: string, threadId?: string) {
  if (!win) {
    waitingNotice = [id, threadId]
    createWindow()
  } else {
    if (win.isMinimized()) win.restore()
    win.show()
    win.webContents.send('desktop:notice', id, threadId)
  }
  app.focus({ steal: true })
}

function notify(notice: Notice): Notification | null {
  if (HIDDEN) {
    noted.shown.push(notice)
    return null
  }
  if (!Notification.isSupported()) return null
  const shown = new Notification({ title: notice.title, body: notice.body })
  shown.on('click', () => openNotice(notice.id))
  shown.show()
  return shown
}

function attention(count: unknown, notices: unknown) {
  noted.count = typeof count === 'number' && count > 0 ? Math.min(Math.floor(count), 999) : 0
  // On a Mac the Dock's icon, on Linux the launcher's where it has one; Windows shows none.
  app.setBadgeCount(noted.count)
  const now = new Map<string, Notice>()
  for (const given of Array.isArray(notices) ? notices.slice(0, 50) : []) {
    if (typeof given?.id !== 'string' || typeof given.title !== 'string' || typeof given.body !== 'string') continue
    now.set(given.id, { id: given.id, title: given.title.slice(0, 120), body: given.body.slice(0, 240) })
  }
  // The bot no longer waits, or waits for something else: what was shown about it is taken back.
  for (const [id, was] of noticed) {
    const notice = now.get(id)
    if (notice && `${notice.title}\n${notice.body}` === was.said) continue
    was.shown?.close()
    noticed.delete(id)
  }
  // One the window is in front for is not shown, now or later: its owner is looking at the list it is in.
  for (const [id, notice] of now) if (!noticed.has(id)) noticed.set(id, { said: `${notice.title}\n${notice.body}`, shown: inFront() ? null : notify(notice) })
}

// ---- whose bots the window shows on this computer
// Each person here has a server of their own (local.ts). The window shows one of them at a time:
// the first person's, which is the local environment's own server, or someone else's, picked at the
// top of the settings or of the sidebar. Anyone at this computer can pick anyone here; their data
// is this computer user's to read in any case.

/**
 * The person picked while they are being renamed: the window waits for their server under the new
 * name, rather than showing the first person's bots meanwhile.
 */
let renaming: string | null = null

/** Whose bots the window shows on this computer: the one picked while they still have bots here, else the first person's. */
function picked(): string {
  const chosen = config.local.person
  return chosen && (chosen === renaming || peopleHere().some((p) => p.name === chosen)) ? chosen : me()
}

/** The server of the person picked, when that is not the first person: found once it has shown it is theirs. */
let theirs: { name: string; port: number; token: string } | null = null
/** Counts the looks for it, so that only the newest one's answer is kept. */
let looks = 0
let lookAgain: ReturnType<typeof setTimeout> | undefined

/** Looks for the server of the person picked, and tells the window. Asked again by itself while it does not answer. */
async function findTheirs() {
  const look = ++looks
  clearTimeout(lookAgain)
  const who = local.state === 'running' ? picked() : ''
  const found = who && who !== me() ? await serverOf(who) : null
  if (look !== looks) return
  const before = JSON.stringify(theirs)
  theirs = found && { name: who, ...found }
  if (JSON.stringify(theirs) !== before) announce()
  // Their server may be starting, or may come back: the window waits for it meanwhile.
  if (who && who !== me() && !found && config.current === 'local') lookAgain = setTimeout(() => void findTheirs(), 3000)
}

// ---- what the window is told

/** How the window reaches the environment it shows, once there is something to reach. */
function connection(): Link | null {
  const id = showing()
  if (id === 'local') {
    if (local.state !== 'running') return null
    const who = picked()
    // A server from before people had names has no list of them.
    const person = peopleHere().length ? who : undefined
    if (who === me()) return { id, name: nameOf(id), addresses: [`http://127.0.0.1:${local.port}`], token: local.token, local: true, person }
    return theirs?.name === who ? { id, name: nameOf(id), addresses: [`http://127.0.0.1:${theirs.port}`], token: theirs.token, local: true, person } : null
  }
  const environment = find(id)
  return environment ? { id: environment.id, name: environment.name, addresses: ordered(environment.addresses), token: environment.token, local: false, serverId: environment.serverId } : null
}

/**
 * What the first person here would be called, while nobody has bots on this computer yet: the
 * name of their account on it, made to fit. Undefined once someone has.
 */
function nobodyYet(): string | undefined {
  if (fs.existsSync(path.join(process.env.OPENKUMI_HOME ?? path.join(os.homedir(), '.openkumi'), 'people.json'))) return undefined
  let name = ''
  try {
    name = os.userInfo().username.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '')
  } catch {
    // An account without a name.
  }
  return name || 'me'
}

/** Who has bots on this computer, whose the window shows, and who came first: known while the local environment runs. */
function whoIsHere(): { people?: string[]; person?: string; first?: string } {
  const everyone = config.local.enabled && local.state === 'running' ? peopleHere().map((p) => p.name) : []
  return everyone.length ? { people: everyone, person: picked(), first: me() } : {}
}

function state(link = connection()): DesktopState {
  return {
    version: app.getVersion(),
    screenKey: screenKey(),
    update: updateState(),
    platform: process.platform,
    fullScreen: !!win?.isFullScreen(),
    local: { enabled: config.local.enabled, state: config.local.enabled ? local.state : 'off', error: local.error, startedHere: !!local.child, nobodyYet: local.state === 'running' ? undefined : nobodyYet(), ...whoIsHere() },
    environments: config.environments.map(({ id, name, addresses, enabled, person, signedIn }) => ({ id, name, addresses, enabled, person, ...(signedIn ? { signedIn: { email: signedIn.email, at: signedIn.at, place: signedIn.place } } : {}) })),
    current: showing(),
    connection: link,
    catchesSignIns,
    listensForSignIns: true,
    language: { now: language(), chosen: !!config.language, system: systemLanguages() },
    loginItem: loginItem(),
    ...(connectState() ? { connect: connectState() } : {}),
  }
}

/** Tells the window how things stand now. Called after anything changes. */
function announce() {
  const link = connection()
  const picker = checkSelection(link)
  buildMenu()
  if (win && !win.isDestroyed()) {
    const next = state(link)
    win.webContents.send('desktop:state', next)
    if (picker) picker.send('desktop:state', next)
  }
}

// The person picked may be found, or lost, with any change to the servers here.
onLocalChange(() => (announce(), void findTheirs()))
onUpdateChange(announce)
onLoginItemChange(announce)

/** Saves a change to the environments and tells the window. */
function changed() {
  save()
  announce()
}

// ---- changes to the environments

function open(id: string, person?: unknown) {
  if (!turnedOn().includes(id)) return
  config.current = id
  if (id === 'local' && typeof person === 'string' && peopleHere().some((p) => p.name === person)) config.local.person = person === me() ? undefined : person
  changed()
  if (id === 'local') void findTheirs()
}

/** Shows the bots of someone who was just added: the next thing is to pair their devices, or set up their bots. */
async function addSomeone(name: unknown) {
  const before = peopleHere().map((p) => p.name)
  const now = await addPerson(name)
  const added = now.find((p) => !before.includes(p.name))
  if (added) open('local', added.name)
  return now
}

/** Another name for someone here. When the window shows their bots, it goes on showing them under the new name. */
async function renameSomeone(name: unknown, to: unknown) {
  const before = peopleHere().map((p) => p.name)
  if (typeof name === 'string' && config.local.person === name) renaming = name
  let now
  try {
    now = await renamePerson(name, to)
  } finally {
    renaming = null
  }
  const renamed = now.find((p) => !before.includes(p.name))
  if (renamed && config.local.person === name) {
    config.local.person = renamed.name
    changed()
    void findTheirs()
  }
  return now
}

/** Takes someone off this computer, once the person at it has said so. The window goes back to the first person's bots if it showed theirs. */
async function removeSomeone(name: unknown) {
  if (!(await confirmed(t('Remove {name}?', { name: shownName(String(name)) }), t('Their server stops, and the computers and phones paired with it lose it. What it held is kept on this computer.'), t('Remove')))) return people()
  const now = await removePerson(name)
  if (config.local.person === name) {
    config.local.person = undefined
    changed()
    void findTheirs()
  }
  return now
}

/**
 * Looks again at the server the window shows on this computer. Someone else's is not started from
 * here: it may be stopped on purpose, for another name, and two servers must never share a folder.
 */
async function retry() {
  await retryLocal()
  await findTheirs()
}

/** Asks the person at the computer, in a dialog of the app itself. */
async function confirmed(message: string, detail: string, action: string) {
  if (ASSUME_YES || !win) return true
  const { response } = await dialog.showMessageBox(win, { type: 'question', buttons: [action, t('Cancel')], defaultId: 0, cancelId: 1, message, detail })
  return response === 0
}

/**
 * Turns the local environment on (the server runs on this computer) or off (it does not). `name`
 * is what the first person here is called, when this start makes them.
 */
async function setLocal(on: boolean, name = '') {
  if (on) {
    config.local.enabled = true
    changed()
    await startLocal(name)
    return
  }
  if (!config.local.enabled) return
  const detail = local.child
    ? t('OpenKumi on this computer stops, and so do the bots that live here, until you turn it on again. Nothing is deleted.')
    : t('This app stops using OpenKumi on this computer. It was started outside this app, so it keeps running.')
  if (!(await confirmed(t('Turn off the local environment?'), detail, t('Turn Off')))) return
  config.local.enabled = false
  changed()
  await stopLocal()
}

async function add(input: { address?: unknown; code?: unknown; name?: unknown }) {
  const url = parseAddress(input?.address)
  const refused = refusal(url)
  if (refused) throw new Error(refused)
  // Listed there by this computer's name, without the network's part ("mac-mini", not "mac-mini.fritz.box").
  const { key, serverId, called } = await pair(url, input?.code, os.hostname().split('.')[0] || 'Computer')
  // Pairing again with a computer that is already listed replaces the key it gave before, and the
  // address is added to the ones it had. An older server has no id: then it is known by the address.
  const listed =
    (serverId && config.environments.find((e) => e.serverId === serverId)) || config.environments.find((e) => !e.serverId && e.addresses.some((a) => a.url === url))
  // Called what the person typed, or what it was called before, or what the server says it is: the computer it is on, and whose it is there.
  const name = String(input?.name ?? '').trim().slice(0, 60) || listed?.name || called || new URL(url).hostname
  const id = listed?.id ?? `remote-${Date.now().toString(36)}`
  const addresses = listed?.addresses.some((a) => a.url === url) ? listed.addresses : [...(listed?.addresses ?? []), { url }]
  config.environments = [...config.environments.filter((e) => e.id !== id), { id, name, addresses, token: key, enabled: true, serverId: serverId ?? listed?.serverId }]
  // With nothing else to look at, the new environment is shown at once.
  if (!showing()) config.current = id
  changed()
}

// ---- an environment's addresses
// Who gets an environment's key is decided by who shows they are its server, not by an address:
// one can be added, or taken away, at any time. An address is only kept once whatever answers
// there has shown it is the environment (or nothing answers yet), and only ever sent the key after.

async function addAddress(id: string, address: unknown) {
  const environment = find(id)
  if (!environment) throw new Error(t('That environment is not here any more.'))
  const url = parseAddress(address)
  if (environment.addresses.some((a) => a.url === url)) return { checked: true }
  const { checked, serverId } = await checkNew(url, environment.token, environment)
  environment.serverId ??= serverId
  // Asking takes a moment, in which it may have been added already.
  if (environment.addresses.some((a) => a.url === url)) return { checked }
  environment.addresses = [...environment.addresses, { url }]
  changed()
  return { checked }
}

function removeAddress(id: string, url: string) {
  const environment = find(id)
  if (!environment) return
  const typed = environment.addresses.find((a) => a.url === url && !a.found)
  // The server's own come back by themselves while it reports them.
  if (!typed) throw new Error(t('That address is one the other computer reports itself, so it stays while it has it.'))
  if (environment.addresses.length === 1) throw new Error(t('This is its only address. Add another first, or remove the environment.'))
  environment.addresses = environment.addresses.filter((a) => a !== typed)
  changed()
}

/** What the window learned about an environment: its server's id, the addresses the server reports, and whose bots it holds. */
function learn(id: string, learned: { serverId?: unknown; addresses?: unknown; person?: unknown }) {
  const environment = find(id)
  if (!environment) return
  const before = JSON.stringify(environment)
  if (typeof learned?.serverId === 'string') environment.serverId ??= learned.serverId
  // A name as people have one on a computer: small letters, digits and dashes.
  if (typeof learned?.person === 'string' && /^[a-z0-9][a-z0-9-]{0,29}$/.test(learned.person)) environment.person = learned.person
  if (Array.isArray(learned?.addresses)) environment.addresses = withFound(environment.addresses, learned.addresses)
  if (JSON.stringify(environment) !== before) changed()
}

function update(id: string, patch: { name?: unknown; enabled?: unknown }) {
  const environment = find(id)
  if (!environment) return
  if (typeof patch?.name === 'string' && patch.name.trim()) environment.name = patch.name.trim().slice(0, 60)
  if (typeof patch?.enabled === 'boolean') environment.enabled = patch.enabled
  changed()
}

async function remove(id: string) {
  const environment = find(id)
  if (!environment || !(await confirmed(t('Remove “{name}”?', { name: environment.name }), t('This app forgets the environment and the key it was given. Nothing on that computer is deleted.'), t('Remove')))) return
  config.environments = config.environments.filter((e) => e.id !== id)
  changed()
}

/**
 * The key OpenKumi Connect knows this computer by, when it is registered there (its server says:
 * GET /api/connect). What a sign-in finds on this computer is the local environment already.
 */
async function ownConnectKey(): Promise<string | null> {
  if (!config.local.enabled || local.state !== 'running') return null
  const res = await fetch(`http://127.0.0.1:${local.port}/api/connect`, { headers: { Authorization: `Bearer ${local.token}` }, signal: AbortSignal.timeout(5000) }).catch(() => null)
  const said = res?.ok ? await res.json().catch(() => null) : null
  return said?.state === 'registered' && typeof said.key === 'string' ? said.key : null
}

/**
 * OpenKumi on this computer when it was started outside this app, which updates itself apart from
 * the app, once what answers at its port has shown it is that server: null otherwise.
 */
async function outsideServer() {
  const { port, token } = local
  if (!config.local.enabled || local.state !== 'running' || local.child || !port || !(await shows(port, token))) return null
  return { url: `http://127.0.0.1:${port}`, token }
}

/**
 * Asks a server this app does not run to update itself: a remote environment, or "local" for
 * OpenKumi on this computer started outside this app. `now` starts the new version before its bots are done.
 */
async function updateEnvironment(id: string, now: boolean) {
  if (id === 'local') {
    const server = await outsideServer()
    if (!server) throw new Error(local.child ? t('OpenKumi on this computer is part of this app, and is updated with it.') : t('OpenKumi on this computer cannot be reached right now.'))
    return askServer({ ...server, name: t('OpenKumi on this computer'), version: (await hello(server.url, 3000))?.version }, now)
  }
  const environment = find(id)
  if (!environment) throw new Error(t('That environment is not here any more.'))
  return askToUpdate(environment, now)
}

/** Has OpenKumi on another computer open at login there, or not (DesktopBridge.setEnvironmentLoginItem). */
function setEnvironmentLoginItem(id: string, on: boolean) {
  const environment = find(id)
  if (!environment) throw new Error(t('That environment is not here any more.'))
  return setLoginItemOf(environment, on)
}

/** How every server this app does not run stands with its updates (DesktopBridge.serverUpdates). */
async function serverUpdates(): Promise<Record<string, EnvironmentReport>> {
  const outside = config.local.enabled && local.state === 'running' && !local.child
  const [remote, here] = await Promise.all([
    statuses(true),
    outside &&
      (async (): Promise<EnvironmentReport> => {
        const server = await outsideServer()
        const said = server && (await hello(server.url, 3000))
        if (!server || !said) return { status: 'unreachable', addresses: {} }
        return { status: 'connected', addresses: {}, version: said.version, update: await updateOf(server.url, server.token) }
      })(),
  ])
  const found = Object.fromEntries(Object.entries(remote).filter(([, report]) => report.status !== 'off'))
  return here ? { ...found, local: here } : found
}

/** The server this app started is stopped (see the end of this file). */
let stopped = false
/** The app is quitting, so its window really closes (on a Mac it is otherwise only put away; see createWindow). */
let quitting = false

/**
 * Puts the downloaded version of the app in place and opens it. Quitting stops the server this
 * app runs, and the bots at work in it, whichever environment the window happens to show: so the
 * person is asked first when there are any, and the server is stopped cleanly, so their work is saved.
 */
async function restartForUpdate() {
  if (updateState().state !== 'ready') return
  const working = workingInApp()
  const asked =
    working === null ? t('Bots may be working on this computer.') : working ? t('{count, plural, one {# bot is working on this computer.} other {# bots are working on this computer.}}', { count: working }) : ''
  if (asked && !(await confirmed(asked, t('Restarting stops them. What they have done so far is kept.'), t('Restart')))) return
  await restartIntoUpdate()
}

/**
 * Stops the servers this app runs, cleanly, and opens the downloaded version in this one's place.
 * Also what a server here asks for, from a computer paired with it (updateAsked.ts): nobody here
 * is asked then, and it only happens before the bots are done when whoever asked said so.
 */
async function restartIntoUpdate() {
  if (updateState().state !== 'ready') return
  if (managing()) await stopLocal()
  // A look for updates that ran meanwhile may have found a still newer version, which is being
  // fetched now: there is nothing to install yet, so the server is started again and the app stays.
  if (updateState().state !== 'ready') {
    if (config.local.enabled) void startLocal().catch(() => {})
    return
  }
  stopped = true
  // Installing closes the window before the app is told it quits.
  quitting = true
  installUpdate()
}

// ---- what the window may ask for (see preload.ts)
// Only the app's own page is answered: it is the one page that is given access codes.

const fromApp = (event: { senderFrame: { url: string } | null }) => !!event.senderFrame?.url.startsWith(APP_URL)

function answer(channel: string, handler: (...args: any[]) => unknown) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!fromApp(event)) throw new Error('Not allowed.')
    return handler(...args)
  })
}

ipcMain.on('desktop:initial', (event) => (event.returnValue = fromApp(event) ? { ...state(), screenAsk: screenOwner(event.sender) } : null))
answer('desktop:statuses', () => statuses())
answer('desktop:open', (id, person) => open(String(id), person))
answer('desktop:set-local', (on, name) => setLocal(!!on, typeof name === 'string' ? name.slice(0, 60) : ''))
// The people with bots on this computer (people.ts): asked of the app, never of a server over the network.
answer('desktop:people-add', (name) => addSomeone(name))
answer('desktop:people-rename', (name, to) => renameSomeone(name, to))
answer('desktop:people-remove', (name) => removeSomeone(name))
answer('desktop:retry', () => retry())
answer('desktop:add', (input) => add(input))
answer('desktop:connect-sign-in', () => signIn())
answer('desktop:connect-forget', (id) => forgetWaiting(String(id)))
answer('desktop:update', (id, patch) => update(String(id), patch))
answer('desktop:remove', (id) => remove(String(id)))
answer('desktop:add-address', (id, address) => addAddress(String(id), address))
answer('desktop:remove-address', (id, url) => removeAddress(String(id), String(url)))
answer('desktop:learn', (id, learned) => learn(String(id), learned))
answer('desktop:update-environment', (id, now) => updateEnvironment(String(id), now === true))
answer('desktop:server-updates', () => serverUpdates())
answer('desktop:check-for-update', () => checkForUpdate())
answer('desktop:install-update', () => restartForUpdate())
answer('desktop:set-language', (chosen) => setLanguage(isLanguage(chosen) ? chosen : null))
answer('desktop:set-login-item', (on) => setLoginItem(on === true))
answer('desktop:set-environment-login-item', (id, on) => setEnvironmentLoginItem(String(id), on === true))
answer('desktop:open-login-items', () => openLoginItems())
answer('desktop:can-dictate', () => canDictate())
ipcMain.handle('desktop:dictate-stop', (event, id) => { if (fromApp(event)) stopDictation(event.sender, id) })
ipcMain.handle('desktop:dictate-cancel', (event, id) => { if (fromApp(event)) cancelDictation(event.sender, id) })
answer('desktop:microphone-settings', () => openMicrophoneSettings())
// Before a call: the person is asked, the first time, whether the app may use the microphone.
answer('desktop:microphone', () => FAKE_MICROPHONE || microphone())
answer('desktop:attention', (count, notices) => attention(count, notices))
answer('desktop:listen-sign-in', (expect) => listenForSignIn(expect))
// What is said goes back to the window that asked to listen.
ipcMain.handle('desktop:dictate', (event, id, locale) => {
  if (!fromApp(event) || !Number.isSafeInteger(id)) throw new Error('Not allowed.')
  return startDictation(event.sender, id, typeof locale === 'string' ? locale : undefined)
})
answer('desktop:page', (html) => {
  if (typeof html !== 'string' || html.length > 8_000_000) throw new Error('Not a page.')
  return keepPage(html)
})
// Files the person downloads together (a gallery's photos) go into a folder they pick here. The window
// is given an id for it, never its path, and can only add files to it, by name, never over one.
const folders = new Map<string, string>()
answer('desktop:choose-folder', async () => {
  const options = { title: t('Choose a folder for the files'), buttonLabel: t('Save Here'), properties: ['openDirectory' as const, 'createDirectory' as const] }
  const { canceled, filePaths } = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (canceled || !filePaths[0]) return null
  const id = crypto.randomUUID()
  folders.set(id, filePaths[0])
  return { id, name: path.basename(filePaths[0]) }
})
// A file is written a part at a time, so a large video never has to be held whole.
const writing = new Map<string, { handle: fs.promises.FileHandle; file: string }>()
answer('desktop:start-file', async (folder, name) => {
  const dir = folders.get(String(folder))
  if (!dir) throw new Error('Pick a folder first.')
  // Only a name: whatever came before a slash is dropped, and a name taken gets a number.
  const base = path.basename(String(name).replace(/\\/g, '/')).replace(/^\.+/, '').slice(0, 200) || 'file'
  const ext = path.extname(base)
  const stem = base.slice(0, base.length - ext.length)
  for (let n = 1; ; n++) {
    const named = n === 1 ? base : `${stem} ${n}${ext}`
    const file = path.join(dir, named)
    try {
      const handle = await fs.promises.open(file, 'wx')
      const id = crypto.randomUUID()
      writing.set(id, { handle, file })
      return { id, name: named }
    } catch (e: any) {
      if (e?.code !== 'EEXIST') throw new Error(e?.message ?? String(e))
    }
  }
})
answer('desktop:write-file', async (id, data) => {
  const open = writing.get(String(id))
  if (!open) throw new Error('That file is not being written.')
  if (!(data instanceof Uint8Array)) throw new Error('Not part of a file.')
  // A write can take less than it was given: the rest goes after it.
  for (let at = 0; at < data.length; ) at += (await open.handle.write(data, at, data.length - at)).bytesWritten
})
answer('desktop:end-file', async (id, ok) => {
  const open = writing.get(String(id))
  if (!open) return
  writing.delete(String(id))
  await open.handle.close()
  if (ok !== true) await fs.promises.rm(open.file, { force: true })
})

// ---- the window

/**
 * Opens the window. `putAway` when the app was opened at login: the window is made, since it is
 * what works out what the bots have for their owner, but it is not shown. On a Mac it is as if it
 * had been closed, and comes back from the Dock; elsewhere, with no Dock to wait in, it starts minimised.
 */
function createWindow(putAway = false) {
  const mac = process.platform === 'darwin'
  win = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 400,
    minHeight: 560,
    title: 'OpenKumi',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0c0c0d' : '#ffffff',
    show: false,
    // On a Mac the interface runs to the top of the window, with the window's buttons over it.
    ...(mac ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 18, y: 17 } } : {}),
    // A window that is not on the screen (tests) would otherwise be slowed down.
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, backgroundThrottling: !HIDDEN },
  })
  const created = win
  if (!HIDDEN) created.once('ready-to-show', () => (!putAway ? created.show() : mac ? undefined : created.minimize()))
  // On a Mac, closing the window leaves the app in the Dock, with the bots at work. The window is
  // then only put away: it is what works out what the bots have for their owner, so the count on
  // the icon and the notifications go on. It comes back from the Dock, or from a notification.
  created.on('close', (event) => {
    if (quitting || !mac) return
    event.preventDefault()
    if (!created.isFullScreen()) return created.hide()
    created.once('leave-full-screen', () => created.hide())
    created.setFullScreen(false)
  })
  created.on('closed', () => {
    if (win !== created) return
    closeSelection()
    win = null
    // Nothing keeps the count on the icon true without a window.
    attention(0, [])
  })
  created.webContents.on('did-finish-load', () => {
    if (waitingNotice) created.webContents.send('desktop:notice', ...waitingNotice)
    waitingNotice = null
    if (waitingTemplate) created.webContents.send('desktop:template', waitingTemplate)
    waitingTemplate = undefined
    if (!waitingReturn) return
    created.webContents.send('desktop:sign-in', waitingReturn)
    waitingReturn = null
  })
  created.on('enter-full-screen', announce)
  created.on('leave-full-screen', announce)

  const pages = created.webContents
  // ⌘K (Ctrl+K elsewhere) opens the window's search wherever the keyboard is, a bot's browser
  // included, whose keys otherwise go to its page. Taken here, before the page and the menu see it,
  // so it is handled once.
  pages.on('before-input-event', (event, input) => {
    const command = mac ? input.meta && !input.control : input.control && !input.meta
    if (input.type !== 'keyDown' || input.key.toLowerCase() !== 'k' || !command || input.shift || input.alt) return
    event.preventDefault()
    // Held down, it opens once.
    if (input.isAutoRepeat) return
    pages.send('desktop:palette')
  })
  // The window only ever shows the app's own page. Links go to the computer's browser.
  const outside = (url: string) => void (/^https?:/.test(url) && shell.openExternal(url))
  pages.on('will-navigate', (event, url) => {
    if (url.startsWith(APP_URL)) return
    event.preventDefault()
    outside(url)
  })
  pages.setWindowOpenHandler(({ url }) => {
    outside(url)
    return { action: 'deny' }
  })
  // The interface asks for two things: copying to the clipboard, and the microphone for a call
  // (never the camera). Pages in it get nothing.
  pages.session.setPermissionRequestHandler((contents, permission, allow, details) => {
    const own = 'requestingUrl' in details && details.requestingUrl.startsWith(APP_URL)
    const sound = permission === 'media' && 'mediaTypes' in details && details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'audio'
    const copy = permission === 'clipboard-sanitized-write' && (contents === pages || !!screenOwner(contents))
    allow(own && (copy || (contents === pages && sound)))
  })
  void created.loadURL(APP_URL)
}

/** Sends the window to a page of its settings. */
const goTo = (page: string) => void win?.webContents.executeJavaScript(`location.hash = '/settings/${page}'`).catch(() => {})

function buildMenu() {
  const mac = process.platform === 'darwin'
  const settings: MenuItemConstructorOptions = { label: t('Settings…'), accelerator: 'CmdOrCtrl+,', click: () => goTo('general') }
  // The window's search. Its keys are taken before the menu sees them (createWindow); a click comes here.
  const search: MenuItemConstructorOptions = { label: t('Search…'), accelerator: 'CmdOrCtrl+K', click: () => win?.webContents.send('desktop:palette') }
  // What it finds is shown on the About page, so that is where this goes.
  const updates: MenuItemConstructorOptions[] =
    updateState().state === 'unsupported' ? [] : [{ label: updateState().state === 'ready' ? t('Restart to Update…') : t('Check for Updates…'), click: () => (goTo('about'), void checkForUpdate()) }]
  // Electron names the items it makes (the roles) in English whatever the language, so each is
  // named here, as it is in English on a Mac. The Edit and Window menus are Electron's own, item by item.
  const name = app.name
  const appMenu: MenuItemConstructorOptions[] = mac
    ? [
        {
          label: name,
          submenu: [
            { role: 'about', label: t('About {app}', { app: name }) },
            ...updates,
            { type: 'separator' },
            settings,
            { type: 'separator' },
            { role: 'services', label: t('Services') },
            { type: 'separator' },
            { role: 'hide', label: t('Hide {app}', { app: name }) },
            { role: 'hideOthers', label: t('Hide Others') },
            { role: 'unhide', label: t('Show All') },
            { type: 'separator' },
            { role: 'quit', label: t('Quit {app}', { app: name }) },
          ],
        },
      ]
    : []
  const editMenu: MenuItemConstructorOptions = {
    role: 'editMenu',
    label: tx('menu', 'Edit'),
    submenu: [
      { role: 'undo', label: t('Undo') },
      { role: 'redo', label: t('Redo') },
      { type: 'separator' },
      { role: 'cut', label: t('Cut') },
      { role: 'copy', label: t('Copy') },
      { role: 'paste', label: t('Paste') },
      ...(mac
        ? ([
            { role: 'pasteAndMatchStyle', label: t('Paste and Match Style') },
            { role: 'delete', label: t('Delete') },
            { role: 'selectAll', label: t('Select All') },
            { type: 'separator' },
            { label: t('Speech'), submenu: [{ role: 'startSpeaking', label: t('Start Speaking') }, { role: 'stopSpeaking', label: t('Stop Speaking') }] },
          ] satisfies MenuItemConstructorOptions[])
        : ([{ role: 'delete', label: t('Delete') }, { type: 'separator' }, { role: 'selectAll', label: t('Select All') }] satisfies MenuItemConstructorOptions[])),
    ],
  }
  const windowMenu: MenuItemConstructorOptions = {
    role: 'windowMenu',
    label: tx('menu', 'Window'),
    submenu: [
      { role: 'minimize', label: t('Minimize') },
      { role: 'zoom', label: t('Zoom') },
      ...(mac ? ([{ type: 'separator' }, { role: 'front', label: t('Bring All to Front') }] satisfies MenuItemConstructorOptions[]) : ([{ role: 'close', label: t('Close') }] satisfies MenuItemConstructorOptions[])),
    ],
  }
  // Whose bots to show: each person on this computer, then the other computers.
  const { people: here = [], person } = whoIsHere()
  const radio = (label: string, checked: boolean, click: () => void): MenuItemConstructorOptions => ({ label, type: 'radio', checked, click })
  const onThisComputer = here.length
    ? here.map((name) => radio(shownName(name), config.current === 'local' && name === person, () => open('local', name)))
    : config.local.enabled ? [radio(nameOf('local'), config.current === 'local', () => open('local'))] : []
  const elsewhere = config.environments.filter((e) => e.enabled).map((e) => radio(e.name, config.current === e.id, () => open(e.id)))
  const groups = [onThisComputer, elsewhere].filter((group) => group.length)
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...appMenu,
      {
        label: t('People'),
        submenu: [...groups.flatMap((group) => [...group, { type: 'separator' } as const]), { label: t('Manage Environments…'), click: () => goTo('environments') }, ...(mac ? [] : [{ type: 'separator' } as const, settings, ...updates])],
      },
      editMenu,
      {
        label: tx('menu', 'View'),
        submenu: [
          search,
          { label: t('Ask about the screen…'), enabled: !!connection(), accelerator: screenKey().taken ? undefined : screenKey().key || undefined, registerAccelerator: false, click: askScreen },
          { type: 'separator' },
          { role: 'reload', label: t('Reload') },
          { role: 'forceReload', label: t('Force Reload') },
          { role: 'toggleDevTools', label: t('Toggle Developer Tools') },
          { type: 'separator' },
          { role: 'resetZoom', label: t('Actual Size') },
          { role: 'zoomIn', label: t('Zoom In') },
          { role: 'zoomOut', label: t('Zoom Out') },
          { type: 'separator' },
          { role: 'togglefullscreen', label: t('Toggle Full Screen') },
        ],
      },
      windowMenu,
    ]),
  )
}

// ---- the app

if (!app.requestSingleInstanceLock()) app.quit()
else {
  // A Mac hands the app the addresses it opens with it; Windows and Linux start it again with one.
  app.on('open-url', (event, url) => {
    event.preventDefault()
    openLink(url)
  })
  app.on('second-instance', (_event, argv) => {
    if (win?.isMinimized()) win.restore()
    win?.show()
    win?.focus()
    const url = argv.find((arg) => arg.startsWith(SIGN_IN_RETURN) || readTemplateLink(arg))
    if (url) openLink(url)
  })
  void app.whenReady().then(() => {
    if (app.isPackaged) catchesSignIns = app.setAsDefaultProtocolClient('openkumi')
    const started = process.argv.find((arg) => arg.startsWith(SIGN_IN_RETURN))
    if (started) waitingReturn = started
    waitingTemplate ??= process.argv.map(readTemplateLink).find(Boolean)
    // Tests run the app without a window, so it should not sit in the Dock either.
    if (HIDDEN) app.dock?.hide()
    serveInterface()
    speak()
    askScreen = startScreenAsk(() => quitting ? null : win, connection, announce, openNotice)
    buildMenu()
    // Before the servers start: a server here can be asked to update, which is the app's to do.
    startUpdateRequests({
      state: updateState,
      check: checkForUpdate,
      onChange: onUpdateChange,
      servers: runningHere,
      workingIn,
      tell,
      onMessage: onServerMessage,
      restart: () => void restartIntoUpdate(),
    })
    // Before the servers start too: each is told whether the app opens at login, and can be asked to change that.
    startLoginItems({ servers: runningHere, tell, onMessage: onServerMessage })
    // The local environment runs whenever it is turned on, whichever environment the window shows.
    // It starts alongside the window, not after it; the window is told when it is ready.
    if (config.local.enabled) void startLocal().catch(() => {})
    // Signing in to OpenKumi Connect, where a setting names it: what a sign-in from before still waits for is looked for again.
    startConnect({ changed, here: ownConnectKey, page: backPage })
    createWindow(openedAtLogin())
    startUpdates()
    // Whether the app opens at login can be changed in the computer's settings too: looked at again whenever the window comes to the front.
    app.on('browser-window-focus', () => void lookAtLoginItem())
    app.on('activate', () => {
      const focused = BrowserWindow.getFocusedWindow()
      if (focused && screenOwner(focused.webContents)) return
      // A window that was put away comes back.
      if (win) win.show()
      else createWindow()
    })
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  // The servers this app started end with it, everyone's; bots that are still working are stopped cleanly.
  app.on('before-quit', (event) => {
    quitting = true
    closeSelection()
    if (stopped || !managing()) return
    event.preventDefault()
    void stopLocal().then(() => {
      stopped = true
      app.quit()
    })
  })
}
