// What the window may ask of the app behind it (the contract is in packages/shared/src/desktop.ts).
// This runs inside the window before its page does, and is the only way from one to the other.
import { contextBridge, ipcRenderer } from 'electron'
import type { DesktopBridge, DesktopState } from '@openkumi/shared/desktop'
import type { TemplateRequest } from '@openkumi/shared/templates'
import type { DictationEvent } from '@openkumi/shared/dictation'

// Asked for before the page starts, so the first thing it draws is already right. The app only
// answers its own pages; anything else that ends up in a window gets nothing.
const initial: DesktopState | null = ipcRenderer.sendSync('desktop:initial')

// Listened to from now, not from when the page asks: a change that happens while the page is
// still loading (the local environment finishing its start, say) is kept and handed over then.
let latest = initial
const listeners = new Set<(state: DesktopState) => void>()
ipcRenderer.on('desktop:state', (_event, state: DesktopState) => {
  latest = state
  listeners.forEach((listener) => listener(state))
})

// The way back from a sign-in in this computer's browser, kept until the page is there to take it.
let returned: string | null = null
const returns = new Set<(url: string) => void>()
ipcRenderer.on('desktop:sign-in', (_event, url: string) => {
  if (returns.size) returns.forEach((listener) => listener(url))
  else returned = url
})

// A template can arrive while the user is still setting up their first environment.
let pendingTemplate: TemplateRequest | undefined
const previews = new Set<(request: TemplateRequest) => void>()
ipcRenderer.on('desktop:template', (_event, request: TemplateRequest) => {
  if (previews.size) previews.forEach((listener) => listener(request))
  else pendingTemplate = request
})

// A notification that was clicked, kept until the page is there to show what it was about.
let clicked: [string, string?] | null = null
const notices = new Set<(id: string, threadId?: string) => void>()
ipcRenderer.on('desktop:notice', (_event, id: string, threadId?: string) => {
  if (notices.size) notices.forEach((listener) => listener(id, threadId))
  else clicked = [id, threadId]
})

// ⌘K, or Search… in the menu bar (apps/desktop/src/main.ts).
const searches = new Set<() => void>()
ipcRenderer.on('desktop:palette', () => searches.forEach((listener) => listener()))

const heard = new Set<(event: DictationEvent) => void>()
// Another draft can start before a previous session's last event reaches this window.
let dictationId = 0
ipcRenderer.on('desktop:dictation', (_event, event: DictationEvent, id: number) => {
  if (id === dictationId) heard.forEach((listener) => listener(event))
})

const bridge: DesktopBridge | null = initial && {
  initial,
  screen: {
    open: (botId) => ipcRenderer.invoke('screen:open', botId),
    shortcut: (key) => ipcRenderer.invoke('screen:shortcut', key),
    snapshot: () => ipcRenderer.invoke('screen:snapshot'),
    ready: () => ipcRenderer.send('screen:ready'),
    float: (x, y, width, height) => ipcRenderer.send('screen:float', { x, y, width, height }),
    chat: (botId, threadId) => ipcRenderer.send('screen:chat', botId, threadId),
  },
  onState(listener) {
    listeners.add(listener)
    if (latest && latest !== initial) queueMicrotask(() => listeners.has(listener) && listener(latest!))
    return () => void listeners.delete(listener)
  },
  statuses: () => ipcRenderer.invoke('desktop:statuses'),
  open: (id, person) => ipcRenderer.invoke('desktop:open', id, person),
  setLocal: (on, name) => ipcRenderer.invoke('desktop:set-local', on, name),
  people: {
    add: (name) => ipcRenderer.invoke('desktop:people-add', name),
    rename: (name, to) => ipcRenderer.invoke('desktop:people-rename', name, to),
    remove: (name) => ipcRenderer.invoke('desktop:people-remove', name),
  },
  retry: () => ipcRenderer.invoke('desktop:retry'),
  add: (input) => ipcRenderer.invoke('desktop:add', input),
  connect: {
    signIn: () => ipcRenderer.invoke('desktop:connect-sign-in'),
    forget: (id) => ipcRenderer.invoke('desktop:connect-forget', id),
  },
  update: (id, patch) => ipcRenderer.invoke('desktop:update', id, patch),
  remove: (id) => ipcRenderer.invoke('desktop:remove', id),
  addAddress: (id, address) => ipcRenderer.invoke('desktop:add-address', id, address),
  removeAddress: (id, url) => ipcRenderer.invoke('desktop:remove-address', id, url),
  learn: (id, learned) => ipcRenderer.invoke('desktop:learn', id, learned),
  updateEnvironment: (id, now) => ipcRenderer.invoke('desktop:update-environment', id, now),
  serverUpdates: () => ipcRenderer.invoke('desktop:server-updates'),
  checkForUpdate: () => ipcRenderer.invoke('desktop:check-for-update'),
  installUpdate: () => ipcRenderer.invoke('desktop:install-update'),
  setLanguage: (language) => ipcRenderer.invoke('desktop:set-language', language),
  setLoginItem: (on) => ipcRenderer.invoke('desktop:set-login-item', on),
  setEnvironmentLoginItem: (id, on) => ipcRenderer.invoke('desktop:set-environment-login-item', id, on),
  openLoginItems: () => ipcRenderer.invoke('desktop:open-login-items'),
  showPage: (html) => ipcRenderer.invoke('desktop:page', html),
  chooseFolder: () => ipcRenderer.invoke('desktop:choose-folder'),
  startFile: (folder, name) => ipcRenderer.invoke('desktop:start-file', folder, name),
  writeFile: (id, data) => ipcRenderer.invoke('desktop:write-file', id, data),
  endFile: (id, ok) => ipcRenderer.invoke('desktop:end-file', id, ok),
  dictation: {
    available: () => ipcRenderer.invoke('desktop:can-dictate'),
    start: (locale) => ipcRenderer.invoke('desktop:dictate', ++dictationId, locale),
    stop: () => ipcRenderer.invoke('desktop:dictate-stop', dictationId),
    cancel: () => ipcRenderer.invoke('desktop:dictate-cancel', dictationId),
    onEvent(listener) {
      heard.add(listener)
      return () => void heard.delete(listener)
    },
    openMicrophoneSettings: () => ipcRenderer.invoke('desktop:microphone-settings'),
  },
  microphone: () => ipcRenderer.invoke('desktop:microphone'),
  attention: (count, notices) => ipcRenderer.invoke('desktop:attention', count, notices),
  onNotice(listener) {
    notices.add(listener)
    if (clicked) {
      const target = clicked
      clicked = null
      queueMicrotask(() => listener(...target))
    }
    return () => void notices.delete(listener)
  },
  onTemplate(listener) {
    previews.add(listener)
    if (pendingTemplate) {
      listener(pendingTemplate)
      pendingTemplate = undefined
    }
    return () => void previews.delete(listener)
  },
  onPalette(listener) {
    searches.add(listener)
    return () => void searches.delete(listener)
  },
  listenForSignIn: (expect) => ipcRenderer.invoke('desktop:listen-sign-in', expect),
  onSignIn(listener) {
    returns.add(listener)
    if (returned) {
      const url = returned
      returned = null
      queueMicrotask(() => listener(url))
    }
    return () => void returns.delete(listener)
  },
}

if (bridge) contextBridge.exposeInMainWorld('openkumiDesktop', bridge)
