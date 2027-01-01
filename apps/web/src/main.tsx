// First, so that everything after it is in the window's language.
import './language'
import { createRoot } from 'react-dom/client'
import type { DesktopState } from '@openkumi/shared/desktop'
import { keepCopies, keepOnlyCopies, saveCopyNow } from '@openkumi/client/copies'
import { language, t } from '@openkumi/client/i18n'
import { note, wentWrong } from '@openkumi/client/telemetry'
import { keepOnlyUnsent, keepUnsent, saveUnsentNow } from '@openkumi/client/unsent'
import { deviceLanguage } from '@openkumi/shared/i18n'
import { App } from './App'
import { watchAttention } from './attention'
import { desktop, desktopState, inDesktopApp, onDesktopState } from './desktop'
import { systemTags } from './language'
import { shelf } from './shelf'
import { passSignIn } from './signIn'
import { unsent } from './unsent'
import { checkConnection, follow, onLearn, recheck } from './store'
import './styles.css'
// The rounded font messages can be written in (Settings › Appearance); its files load only when it is picked.
import '@fontsource-variable/nunito'
// Puts the colour theme picked in Settings › Appearance on the window, before it is drawn.
import './paint'

const root = document.getElementById('root')!
if (!inDesktopApp) {
  // The interface is part of the desktop app; a browser has no app behind it to say where the bots run.
  root.textContent = t('OpenKumi is a desktop app. Start it with {command}.', { command: '“npm start”' })
} else if (desktop.initial.screenAsk) {
  // A separate, short-lived view of the same environment. No copies, navigation or notifications.
  follow(desktopState().connection)
  onDesktopState(({ connection }) => follow(connection))
  const { botId } = desktop.initial.screenAsk
  void import('./ScreenAsk').then(({ ScreenAsk }) => createRoot(root).render(<ScreenAsk initialBot={botId} />)).catch(() => window.close())
} else {
  const chrome = (state = desktopState()) => {
    document.documentElement.dataset.platform = state.platform
    // On a Mac the window's buttons sit on top of the interface, except in full screen.
    document.documentElement.toggleAttribute('data-inset', state.platform === 'darwin' && !state.fullScreen)
  }
  chrome()
  // What the window learns about the environment it shows (its server's id, where else it can be
  // reached) is kept by the app, with the environment.
  onLearn((id, learned) => void desktop.learn(id, learned).catch(() => {}))
  // Coming back to the window, or onto a network, the environment's addresses are asked again:
  // home may answer again, or the one in use may be gone.
  addEventListener('online', recheck)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && recheck())
  // A window that stayed in view while another app was in front is not shown again, only focused:
  // its connection is asked whether it is still there (a network that changed meanwhile).
  addEventListener('focus', checkConnection)
  // A copy of what each environment on another computer sent is kept, to show at once next time and
  // while it cannot be reached. It is written now when the window is hidden or goes, rather than
  // within the next few seconds; a removed environment's copy goes with it.
  keepCopies(shelf)
  // What was written in this window and not sent is kept too, apart from that copy (@openkumi/client/unsent).
  keepUnsent(unsent)
  const leaving = () => {
    saveUnsentNow()
    void saveCopyNow()
  }
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && leaving())
  addEventListener('pagehide', leaving)
  let environments = ''
  const tidy = (state: DesktopState) => {
    const ids = state.environments.map((e) => e.id)
    if (ids.join() !== environments) {
      void keepOnlyCopies(ids).catch(() => {})
      keepOnlyUnsent(ids)
    }
    environments = ids.join()
  }
  tidy(desktopState())
  follow(desktopState().connection)
  onDesktopState((state) => {
    chrome(state)
    // Followed first: leaving an environment writes what changed of it, and a removed one's copy goes after that.
    follow(state.connection)
    tidy(state)
  })
  // What the app records about itself, for the server it reaches to send if its owner agrees
  // (@openkumi/client/telemetry): that it was opened, in which language on a computer set to which,
  // and what goes wrong in this window.
  let first = false
  try {
    first = !localStorage.getItem('openkumi.opened')
    localStorage.setItem('openkumi.opened', '1')
  } catch {
    // Nowhere to note it: every opening would look like the first, so none is called that.
  }
  note({ event: 'app opened', first, language: language(), device_language: deviceLanguage(systemTags()) })
  addEventListener('error', (e) => wentWrong(e.error))
  addEventListener('unhandledrejection', (e) => wentWrong(e.reason))
  // A superpower's sign-in in this computer's own browser comes back by way of the app.
  desktop.onSignIn?.(passSignIn)
  // What the bots have for their owner shows outside the window too: on the app's icon, and as notifications.
  watchAttention()
  createRoot(root).render(<App />)
}
