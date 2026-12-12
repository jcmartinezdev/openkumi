// What the window shows while it has no environment to show: the welcome while there is none at
// all, then while OpenKumi starts on this computer, and when the environment cannot be reached.
import { shownName } from '@openkumi/shared/people'
import { t } from '@openkumi/client/i18n'
import { desktop, useDesktop } from './desktop'
import { EnvironmentList } from './Settings'
import { Section } from './settingsUi'
import { useStore } from './store'
import { AppUpdateRow } from './Updates'
import { Welcome } from './Welcome'

export function Gate({ starter }: { starter?: string }) {
  const app = useDesktop()
  const failures = useStore((s) => s.failures)
  const refused = useStore((s) => s.refused)
  const outdated = useStore((s) => s.outdated)
  const newer = useStore((s) => s.newer)
  const connected = useStore((s) => s.connected)
  const { local } = app
  const name = app.current === 'local' ? t('This computer') : (app.environments.find((e) => e.id === app.current)?.name ?? t('The environment'))
  // The first time the app is opened, and again once no environment is left.
  if (!app.current && !local.enabled && !app.environments.length) return <Welcome starter={starter} />

  /** What is going on, and whether there is anything for the person to decide. */
  let lead: string
  let waiting = false
  /** Someone else's bots on this computer were picked, and their server does not answer (yet). */
  const someoneElse = app.current === 'local' && local.state === 'running' && !app.connection && !!local.person && local.person !== local.first
  if (!app.current) {
    lead = t('No environment is turned on. Turn one on, or add one.')
  } else if (app.current === 'local' && local.state !== 'running') {
    // Turned on and not running: it is starting, it failed, or the app is on its way out.
    waiting = local.state !== 'failed'
    lead = local.state === 'starting' ? t('Starting OpenKumi on this computer…') : local.state === 'off' ? t('Stopping OpenKumi on this computer…') : t('OpenKumi could not start on this computer.')
  } else if (someoneElse) {
    // Their server starts after the first person's, or is starting again under a new name.
    waiting = true
    lead = t('Waiting for {name}’s bots on this computer…', { name: shownName(local.person!) })
  } else if (refused && app.current !== 'local') {
    // (On this computer the app reads the new code by itself, so there is nothing to ask for.)
    lead = t('{name} no longer lets this computer in. Pair them again: “Add environment” below, with a new code from its Settings.', { name })
  } else if (outdated && app.current !== 'local') {
    lead = t('{name} runs an older OpenKumi than this app can work with. Update it (“Update it” below, or “openkumi update” on that computer); this connects by itself once it is.', { name })
  } else if (newer && app.current !== 'local') {
    lead = t('{name} runs a newer OpenKumi than this app can work with. Update this app; it connects by itself once it is.', { name })
  } else if (failures >= 2) {
    lead = t('{name} cannot be reached. Still trying…', { name })
  } else {
    waiting = true
    lead = connected ? t('Loading…') : t('Connecting to {name}…', { name })
  }

  return (
    <div className="gate">
      <div className="gate-bar" />
      <div className="set-scroll">
        <div className="set-column">
          <div className="gate-head">
            <h1>OpenKumi <span className="alpha-badge">{t('Alpha')}</span></h1>
            <p role="status">{waiting && <span className="spinner" />}{lead}</p>
            {someoneElse && local.first && <button onClick={() => void desktop.open('local', local.first).catch(() => {})}>{t('Show {name}’s bots instead', { name: shownName(local.first) })}</button>}
          </div>
          {/* The settings cannot be opened from here, and updating this app is what there is to do. */}
          {newer && app.current !== 'local' && <Section title={t('Updates')}><AppUpdateRow /></Section>}
          {!waiting && <EnvironmentList />}
        </div>
      </div>
    </div>
  )
}
