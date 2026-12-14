// Whether the app opens when someone logs in to this computer. The servers it runs start with it,
// so this is what keeps the bots here working after a restart (LoginItem in
// packages/shared/src/desktop.ts). The welcome asks on the computer that will run the bots, and a
// computer set up before asks once, the next time the app opens there. Settings › Environments
// changes it, on this computer, or on another one through that computer's server: the server
// passes it on to the app it runs in (apps/server/src/loginItem.ts), which does it here.
//
// A Mac and Windows keep it themselves (Electron's login item settings); on Linux it is a file in
// ~/.config/autostart. A copy run from the repository never sets it, since that would open the copy
// at every login; tests keep it in a file of their own instead (OPENKUMI_FAKE_LOGIN_ITEM).
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { app, shell } from 'electron'
import type { FromServer, LoginItem, ToServer } from '@openkumi/shared/desktop'
import { t } from '@openkumi/shared/i18n'
import { config, save } from './environments.ts'
import { FAKE_LOGIN_ITEM } from './paths.ts'

const mac = process.platform === 'darwin'
const windows = process.platform === 'win32'
const linux = process.platform === 'linux'

/**
 * What the app is opened with at login on Windows and Linux, whose systems do not say why it was
 * opened. A Mac does (`wasOpenedAtLogin`).
 */
const AT_LOGIN = '--opened-at-login'

/** Whether this start of the app was the system opening it at login. Asked once, as the app starts. */
export function openedAtLogin(): boolean {
  if (FAKE_LOGIN_ITEM) return false
  if (mac) return app.getLoginItemSettings().wasOpenedAtLogin
  return process.argv.includes(AT_LOGIN)
}

// ---- Linux: a file in the autostart folder, which the desktop opens at login

const AUTOSTART = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'autostart', 'openkumi.desktop')
/** The program to open: the AppImage itself, not the copy of it unpacked for this start. */
const program = () => process.env.APPIMAGE || process.execPath
/**
 * An argument as an Exec line takes it: in double quotes, with what the quotes would read as their
 * own escaped, and a % doubled, which would otherwise start a field code.
 */
const quoted = (arg: string) => `"${arg.replace(/(["`$\\])/g, '\\$1')}"`.replace(/%/g, '%%')
/** The Exec line is a string of the file too, whose own escaping of a backslash comes on top of the quotes'. */
const ENTRY = () => `[Desktop Entry]\nType=Application\nName=OpenKumi\nExec=${`${quoted(program())} ${AT_LOGIN}`.replace(/\\/g, '\\\\')}\nX-GNOME-Autostart-enabled=true\n`
/** Whether the entry is there and not switched off: a desktop's own settings switch it off in the file rather than remove it. */
function autostartOn() {
  try {
    const entry = fs.readFileSync(AUTOSTART, 'utf8')
    return !/^\s*Hidden\s*=\s*true\s*$/im.test(entry) && !/^\s*X-GNOME-Autostart-enabled\s*=\s*false\s*$/im.test(entry)
  } catch {
    return false
  }
}

// ---- how it stands

/** What the computer is called in place of its own name, for tests and pictures (the server reads it too). */
const NAMED = process.env.OPENKUMI_COMPUTER_NAME?.trim()
/** What the computer says of itself, which only changes when someone changes its settings: looked at again now and then. */
let facts: Pick<LoginItem, 'computer' | 'needsLogin' | 'fileVault'> = { computer: NAMED || os.hostname().split('.')[0] || 'OpenKumi' }

const run = (program: string, args: string[]) =>
  new Promise<{ ok: boolean; out: string }>((resolve) => execFile(program, args, { timeout: 4000 }, (error, out) => resolve({ ok: !error, out: String(out ?? '').trim() })))

/**
 * On a Mac: its name as its owner gave it, and whether it logs in by itself after a restart. It
 * never does with FileVault on, which asks for the password before the disk can be read; without
 * it, only when automatic login is set in System Settings.
 */
async function lookAround() {
  if (!mac) return
  const [name, vault, auto] = await Promise.all([
    run('scutil', ['--get', 'ComputerName']),
    run('fdesetup', ['status']),
    run('defaults', ['read', '/Library/Preferences/com.apple.loginwindow', 'autoLoginUser']),
  ])
  const fileVault = vault.ok && /FileVault is On/i.test(vault.out)
  facts = { computer: NAMED || (name.ok && name.out) || facts.computer, fileVault, needsLogin: fileVault || !auto.ok || !auto.out }
}

/** What a test keeps in place of the system's login items. */
function fake(): { on?: boolean; blocked?: boolean; needsLogin?: boolean; fileVault?: boolean } {
  try {
    return JSON.parse(fs.readFileSync(FAKE_LOGIN_ITEM, 'utf8'))
  } catch {
    return {}
  }
}

/** Whether it can be changed here at all. */
const can = () => !!FAKE_LOGIN_ITEM || (app.isPackaged && (mac || windows || linux))

/** How it stands now, as the system says. */
function read(): LoginItem {
  const asked = config.loginItemAsked === true
  if (FAKE_LOGIN_ITEM) {
    const { on = false, blocked, needsLogin, fileVault } = fake()
    return { can: true, on, asked, computer: facts.computer, ...(blocked ? { blocked } : {}), ...(needsLogin ? { needsLogin } : {}), ...(fileVault ? { fileVault } : {}) }
  }
  if (!can()) return { can: false, on: false, asked, computer: facts.computer }
  if (linux) return { can: true, on: autostartOn(), asked, computer: facts.computer }
  const settings = app.getLoginItemSettings(windows ? { args: [AT_LOGIN] } : undefined)
  // Switched off in System Settings, a Mac asks for it to be allowed there again.
  const blocked = mac && settings.status === 'requires-approval'
  // Windows keeps its entry when it is switched off in Task Manager, and only says it will not open it.
  const on = windows ? settings.executableWillLaunchAtLogin : settings.openAtLogin && !blocked
  return { can: true, on, asked, ...facts, ...(blocked ? { blocked } : {}) }
}

/** How it stood when last read: the window is told it with every change of the app's state, and the system is not asked each time. */
let known: LoginItem | null = null
/** How it stands, as last read from the system (`lookAtLoginItem` reads it again). */
export const loginItem = (): LoginItem => (known ??= read())

// ---- changing it

const listeners = new Set<() => void>()
/** `fn` is called whenever how it stands changes: here, or in the computer's settings, as found when looked at again. */
export function onLoginItemChange(fn: () => void) {
  listeners.add(fn)
}
/** Reads it again, and says so to whoever listens if it changed. */
function changed() {
  const before = JSON.stringify(known)
  known = read()
  if (JSON.stringify(known) !== before) listeners.forEach((fn) => fn())
}

/**
 * Looks again at how it stands, and at what the computer says of itself: someone may have changed
 * either in the computer's settings meanwhile. Called as the app starts and whenever its window
 * comes to the front.
 */
export async function lookAtLoginItem() {
  await lookAround()
  changed()
}

/**
 * Has the app open at login, or not, and notes that the question was answered on this computer.
 * Gives back how it stands then. Throws when the system would not do it, unless it waits for the
 * person to allow it in its settings (`blocked`).
 */
export function setLoginItem(on: boolean): LoginItem {
  if (!can()) throw new Error(t('Only the installed OpenKumi can open at login. This copy runs from its code.'))
  if (FAKE_LOGIN_ITEM) fs.writeFileSync(FAKE_LOGIN_ITEM, JSON.stringify({ ...fake(), on }))
  else if (linux) {
    if (on) {
      fs.mkdirSync(path.dirname(AUTOSTART), { recursive: true })
      fs.writeFileSync(AUTOSTART, ENTRY())
    } else fs.rmSync(AUTOSTART, { force: true })
  } else app.setLoginItemSettings({ openAtLogin: on, ...(windows ? { args: [AT_LOGIN] } : {}) })
  config.loginItemAsked = true
  save()
  changed()
  const now = loginItem()
  if (now.on !== on && !now.blocked) throw new Error(on ? t('The computer did not let OpenKumi open at login.') : t('The computer did not let OpenKumi stop opening at login.'))
  return now
}

/** Opens System Settings at Login Items, where a Mac lets an app open at login again. */
export async function openLoginItems() {
  if (mac) await shell.openExternal('x-apple.systempreferences:com.apple.LoginItems-Settings.extension')
}

// ---- the servers this app runs
// Each is told how it stands, and passes on a request from another computer to change it.

interface Parts<Server> {
  servers: () => Server[]
  tell: (server: Server, message: ToServer) => void
  onMessage: (fn: (server: Server, message: FromServer | { type: 'gone' }) => void) => void
}

/** Called once, as the app starts, before its servers do. */
export function startLoginItems<Server>({ servers, tell, onMessage }: Parts<Server>) {
  onMessage((server, message) => {
    if (message?.type === 'ready') return tell(server, { type: 'login-item', item: loginItem() })
    if (message?.type !== 'login-item' || !Number.isInteger(message.id)) return
    try {
      tell(server, { type: 'login-item', item: setLoginItem(message.on === true), id: message.id })
    } catch (e) {
      tell(server, { type: 'login-item', item: loginItem(), id: message.id, error: (e as Error).message })
    }
  })
  onLoginItemChange(() => servers().forEach((server) => tell(server, { type: 'login-item', item: loginItem() })))
  void lookAtLoginItem()
}
