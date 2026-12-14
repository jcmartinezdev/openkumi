// Speaking instead of typing. What is said is written down on this computer by a small program of
// the app's own (packages/dictation/macos), with the Mac's speech models, and the window puts the
// words into the message being written. No sound leaves the computer; this process only starts the
// program and passes its lines to the window, so it still does no work of its own.
import { type ChildProcess, execFile, spawn } from 'node:child_process'
import fs from 'node:fs'
import readline from 'node:readline'
import { type WebContents, shell, systemPreferences } from 'electron'
import type { DictationEvent } from '@openkumi/shared/dictation'
import { t } from '@openkumi/shared/i18n'
import { DICTATION, RECORDING } from './paths.ts'

let checked: Promise<boolean> | null = null

/** Whether this computer can take dictation: a Mac with macOS 26 or later, with the program built. */
export function canDictate() {
  checked ??= new Promise((resolve) => {
    if (process.platform !== 'darwin' || !fs.existsSync(DICTATION)) return resolve(false)
    execFile(DICTATION, ['--check'], { timeout: 10_000 }, (_error, stdout) => resolve(/"available":\s*true/.test(stdout)))
  })
  return checked
}

interface Session {
  id: number
  to: WebContents
  leave: () => void
  child?: ChildProcess
  /** Given up: nothing more it says is passed on. */
  cancelled?: boolean
  /** It said its last (done, or failed). */
  ended?: boolean
}

let session: Session | null = null

function release(s: Session) {
  if (session === s) session = null
  s.to.off('destroyed', s.leave)
  s.to.off('did-start-loading', s.leave)
}

function tell(s: Session, event: DictationEvent) {
  if (s.cancelled || s.ended) return
  if (event.type === 'done' || event.type === 'failed') s.ended = true
  if (!s.to.isDestroyed()) s.to.send('desktop:dictation', event, s.id)
}

/** Asks the person, the first time, whether the app may use the microphone. Also asked before a call (main.ts). */
export async function microphone() {
  if (process.platform !== 'darwin') return true
  const status = systemPreferences.getMediaAccessStatus('microphone')
  if (status === 'not-determined') return systemPreferences.askForMediaAccess('microphone')
  return status === 'granted'
}

/** Stop listening before another window takes over. Keep the words in the old draft. */
export function handOffDictation(to: WebContents) {
  if (session?.to !== to) return
  tell(session, { type: 'handoff' })
  cancelDictation(to, session.id)
}

export async function startDictation(to: WebContents, id: number, locale?: string) {
  // Within a window its hooks already handed off to the new draft.
  if (session?.to === to) cancelDictation(to, session.id)
  else if (session) handOffDictation(session.to)
  const s: Session = { id, to, leave: () => cancelDictation(to, id) }
  session = s
  // The window can go away while the person is deciding about the microphone.
  to.on('destroyed', s.leave)
  to.on('did-start-loading', s.leave)
  try {
    if (!(await canDictate())) return tell(s, { type: 'failed', code: 'unavailable', message: t('Dictation needs a Mac with macOS 26 or later.') })
    if (session !== s || to.isDestroyed()) return
    if (!RECORDING && !(await microphone())) return tell(s, { type: 'failed', code: 'denied', message: t('OpenKumi is not allowed to use the microphone.') })
    if (session !== s || to.isDestroyed()) return
    s.child = spawn(DICTATION, locale ? [locale] : [], { stdio: ['pipe', 'pipe', 'ignore'] })
  } finally {
    if (!s.child) release(s)
  }
  const child = s.child
  readline.createInterface({ input: child.stdout! }).on('line', (line) => {
    try {
      tell(s, JSON.parse(line))
    } catch {
      // Not one of its events.
    }
  })
  child.stdin!.on('error', () => {})
  const gone = () => {
    release(s)
    tell(s, { type: 'failed', code: 'failed', message: t('Dictation stopped unexpectedly.') })
  }
  // Once its output is all read, so its last words are passed on first.
  child.on('close', gone)
  child.on('error', gone)
}

export function stopDictation(to: WebContents, id: number) {
  const s = session
  if (!s || s.to !== to || s.id !== id) return
  if (s.child) s.child.stdin!.write('stop\n')
  else {
    // Still asking for the microphone: nothing was heard.
    release(s)
    tell(s, { type: 'done', text: '' })
  }
}

export function cancelDictation(to: WebContents, id: number) {
  const s = session
  if (!s || s.to !== to || s.id !== id) return
  release(s)
  s.cancelled = true
  const child = s.child
  if (!child) return
  child.stdin!.end('cancel\n')
  setTimeout(() => child.exitCode === null && child.kill(), 2000).unref()
}

/** Opens the place in System Settings where the app can be allowed to use the microphone. */
export const openMicrophoneSettings = () => shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone')
