// A single still, on the display where the question was asked. Only the window created
// for that still can claim it. It becomes a small, movable answer after Send.
import { BrowserWindow, app, desktopCapturer, dialog, globalShortcut, ipcMain, screen, shell, systemPreferences, type Display, type IpcMainEvent, type Rectangle, type WebContents } from 'electron'
import { SCREEN_KEYS, type Link, type ScreenKey } from '@openkumi/shared/desktop'
import { t } from '@openkumi/shared/i18n'
import { handOffDictation } from './dictation.ts'
import { config, save } from './environments.ts'
import { HIDDEN, PRELOAD } from './paths.ts'
import { APP_URL } from './protocol.ts'

interface Selection {
  window: BrowserWindow
  display: Display
  target: Link
  botId: string
  picture?: Buffer
  floating: boolean
}

let current: Selection | undefined
let generation = 0
let trigger: (() => void) | undefined
let attempted: ScreenKey = ''
let registered: ScreenKey = ''
const shortcut = () => config.screenKey ?? (process.platform === 'darwin' ? 'Alt+Space' : 'CommandOrControl+Shift+Space')
export const screenKey = () => ({ key: shortcut(), taken: !!attempted && !registered })
export const screenOwner = (contents: WebContents | null) => current?.window.webContents === contents ? { botId: current.botId } : undefined

export function closeSelection() {
  generation++
  current?.window.destroy()
}

function sameTarget(a: Link, b: Link | null) {
  return a.id === b?.id && a.person === b.person && a.token === b.token && (!a.serverId || !b.serverId || a.serverId === b.serverId)
}

export function checkSelection(link: Link | null) {
  registerShortcut(link)
  if (!current) return
  if (!link || !sameTarget(current.target, link)) return closeSelection()
  // An environment can acquire another address while this window is open.
  current.target = { ...link, serverId: link.serverId ?? current.target.serverId }
  return current.window.webContents
}

function registerShortcut(link: Link | null) {
  // Leave the key free while the app has no environment to ask.
  const key = link ? shortcut() : ''
  if (HIDDEN || !trigger || key === attempted) return
  if (registered) globalShortcut.unregister(registered)
  attempted = key
  registered = ''
  if (!key) return
  try {
    if (globalShortcut.register(key, trigger)) registered = key
  } catch { /* The View menu remains available. */ }
}

function cursorDisplay() {
  try {
    return screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  } catch {
    // Wayland lets the user choose a display through the system picker.
    return screen.getPrimaryDisplay()
  }
}

async function capture(display: Display) {
  const size = display.size
  const ratio = Math.min(display.scaleFactor, 5120 / Math.max(size.width, size.height))
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: Math.round(size.width * ratio), height: Math.round(size.height * ratio) },
  })
  const source = sources.find((s) => s.display_id === String(display.id)) ?? (sources.length === 1 ? sources[0] : null)
  if (!source || source.thumbnail.isEmpty()) throw new Error('No display')
  return source.thumbnail.toPNG()
}

async function unavailable() {
  const mac = process.platform === 'darwin'
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    message: t('Could not capture the screen.'),
    detail: mac ? t('Allow OpenKumi to record the screen in System Settings, then reopen the app.') : t('Check screen sharing permissions and try again.'),
    buttons: mac ? [t('Open System Settings'), t('Cancel')] : [t('OK')],
    cancelId: mac ? 1 : 0,
  })
  if (mac && response === 0) void shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture')
}

export function startScreenAsk(main: () => BrowserWindow | null, connection: () => Link | null, announce: () => void, showChat: (id: string, threadId?: string) => void) {
  let opening = false
  let hidden = false
  // An in-app request is about the window underneath. Keep it visible through
  // follow-ups and another selection, then restore the chat we put away.
  function restore() {
    if (!hidden || opening || current) return
    hidden = false
    const parent = main()
    if (parent && !parent.isDestroyed() && !parent.isVisible()) parent.show()
  }
  async function open(fromMain: boolean, botId?: string) {
    if (opening) return
    opening = true
    try {
      await select(fromMain, botId)
    } finally {
      opening = false
      restore()
    }
  }
  async function select(fromMain: boolean, botId?: string) {
    const target = connection()
    const parent = main()
    if (!parent || !target) return
    if (current && !current.floating) return current.window.focus()
    if (!botId) {
      const hash = new URL(parent.webContents.getURL() || APP_URL).hash
      try { botId = decodeURIComponent(hash.split('/')[1] ?? '') } catch { botId = '' }
    }
    const previous = current
    closeSelection()
    const request = generation
    // Neither a hidden chat nor its frozen image has usable microphone controls.
    handOffDictation(parent.webContents)
    if (fromMain && parent.isVisible() && !parent.isMinimized()) {
      hidden = true
      parent.hide()
    }
    // Let the compositor remove our own windows from the still.
    if (previous || hidden) await new Promise((resolve) => setTimeout(resolve, 120))
    if (request !== generation) return
    const display = cursorDisplay()
    let picture: Buffer
    try {
      picture = await capture(display)
      if (!HIDDEN && process.platform === 'darwin' && systemPreferences.getMediaAccessStatus('screen') !== 'granted') throw new Error('Screen recording is off')
    } catch {
      if (request === generation) await unavailable()
      return
    }
    if (request !== generation || !sameTarget(target, connection()) || parent.isDestroyed()) return
    const window = new BrowserWindow({
      ...display.bounds, show: false, frame: false, transparent: true, hasShadow: false,
      ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
      resizable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true,
      enableLargerThanScreen: true,
      webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, backgroundThrottling: false },
    })
    current = { window, display, target, botId: botId ?? '', picture, floating: false }
    window.setMenuBarVisibility(false)
    window.setAlwaysOnTop(true, 'screen-saver')
    if (process.platform === 'darwin') window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    window.setBounds(display.bounds)
    const pages = window.webContents
    pages.setWindowOpenHandler(({ url }) => {
      if (/^https?:/.test(url)) void shell.openExternal(url)
      return { action: 'deny' }
    })
    pages.on('will-navigate', (event) => event.preventDefault())
    pages.on('render-process-gone', () => window.destroy())
    window.on('closed', () => {
      if (current?.window === window) current = undefined
      restore()
    })
    try {
      await window.loadURL(APP_URL)
    } catch {
      if (!window.isDestroyed()) window.destroy()
    }
  }

  trigger = () => void open(false)
  registerShortcut(connection())
  app.on('will-quit', () => { if (registered) globalShortcut.unregister(registered) })
  screen.on('display-removed', (_, display) => { if (current?.display.id === display.id) closeSelection() })
  screen.on('display-metrics-changed', (_, display, changed) => {
    if (current?.display.id === display.id && changed.some((c) => c !== 'workArea')) closeSelection()
  })

  const trusted = (event: Pick<IpcMainEvent, 'sender' | 'senderFrame'>) =>
    event.senderFrame === event.sender.mainFrame && event.senderFrame.url.startsWith(APP_URL)
  const owner = (event: Pick<IpcMainEvent, 'sender' | 'senderFrame'>) =>
    trusted(event) && current?.window.webContents === event.sender ? current : undefined
  ipcMain.handle('screen:open', (event, id) => {
    if (!trusted(event) || (event.sender !== main()?.webContents && !owner(event)?.floating)) return
    void open(event.sender === main()?.webContents, typeof id === 'string' ? id : undefined)
  })
  ipcMain.handle('screen:shortcut', (event, key: ScreenKey) => {
    if (!trusted(event) || event.sender !== main()?.webContents || !SCREEN_KEYS.includes(key)) return
    save({ ...config, screenKey: key })
    config.screenKey = key
    announce()
  })
  ipcMain.handle('screen:snapshot', (event) => {
    const s = owner(event)
    if (!s?.picture) throw new Error('No selection')
    const picture = s.picture
    s.picture = undefined
    return picture
  })
  ipcMain.on('screen:ready', (event) => {
    const s = owner(event)
    if (!s || HIDDEN) return
    s.window.show()
    s.window.focus()
  })
  ipcMain.on('screen:chat', (event, id, threadId) => {
    if (!owner(event) || typeof id !== 'string' || (threadId !== undefined && typeof threadId !== 'string')) return
    hidden = false
    closeSelection()
    showChat(id, threadId)
  })
  ipcMain.on('screen:float', (event, rect: Rectangle) => {
    const s = owner(event)
    if (!s || !rect || ![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite)) return
    // Keep a reply where it was dragged, even if it is now on a different display.
    const previous = s.window.getBounds()
    if (s.floating) s.display = screen.getDisplayMatching(previous)
    const { bounds, workArea } = s.display
    const zoom = event.sender.getZoomFactor()
    const width = Math.min(Math.ceil(rect.width * zoom), workArea.width)
    const height = Math.min(Math.ceil(rect.height * zoom), workArea.height)
    if (width <= 0 || height <= 0) return
    const left = s.floating ? previous.x : bounds.x + Math.round(rect.x * zoom)
    const top = s.floating ? previous.y : bounds.y + Math.round(rect.y * zoom)
    const x = Math.max(workArea.x, Math.min(left, workArea.x + workArea.width - width))
    const y = Math.max(workArea.y, Math.min(top, workArea.y + workArea.height - height))
    if (!s.floating) s.window.setAlwaysOnTop(true, 'floating')
    s.floating = true
    s.window.setBounds({ x, y, width, height })
  })
  return () => void open(true)
}
