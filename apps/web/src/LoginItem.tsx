// Whether OpenKumi opens when someone logs in to a computer, so that the bots there carry on after
// a restart (apps/desktop/src/loginItem.ts). It is asked on the computer that runs the bots: in the
// welcome (Welcome.tsx), or, on a computer set up before, once the next time the app opens there.
// Then it is in Settings › Environments, under this computer and under each other one: each
// computer keeps its own, and another computer's is changed through its server.
import { type MouseEvent, useEffect, useState } from 'react'
import type { ServerLoginItem } from '@openkumi/shared'
import type { EnvironmentReport, LoginItem, RemoteEnvironment } from '@openkumi/shared/desktop'
import { t } from '@openkumi/client/i18n'
import { desktop, reason, useDesktop } from './desktop'
import { Icon } from './Icon'
import { Dialog } from './Modals'
import { Row, Switch } from './settingsUi'
import { useTelemetryAsking } from './Telemetry'

/** What it means that a Mac does not log in by itself after a restart: it opens only once someone does. */
const waitsForLogin = (item: LoginItem) =>
  item.fileVault ? t('FileVault is on, so after a restart it opens once someone logs in to this Mac.') : t('This Mac doesn’t log in by itself, so after a restart it opens once someone logs in.')

/**
 * The two answers, as the welcome shows its ways to start: open at login, or not. `choose` is
 * given the one picked. In the welcome they take the place of the ways to start, where a
 * double-click on one of those would land its second click on an answer: only a first click counts.
 */
export function LoginChoices({ item, choose, busy }: { item: LoginItem; choose: (on: boolean) => void; busy: boolean }) {
  const pick = (on: boolean) => (e: MouseEvent) => e.detail <= 1 && choose(on)
  return (
    <section className="welcome-starts login-choices">
      <h2>{t('When you log in to {computer}', { computer: item.computer })}</h2>
      <button type="button" className="welcome-start" disabled={busy} onClick={pick(true)}>
        <span className="welcome-start-icon"><Icon name="login" size={22} /></span>
        <span className="grow">
          <strong>{t('Open OpenKumi')}</strong>
          <span>{t('It opens with its window put away, and your bots carry on.')}</span>
          {item.needsLogin && <span className="login-note">{item.fileVault && <Icon name="lock" size={12} />}{waitsForLogin(item)}</span>}
        </span>
        <Icon name="chevron" size={16} />
      </button>
      <button type="button" className="welcome-start" disabled={busy} onClick={pick(false)}>
        <span className="welcome-start-icon"><Icon name="hand" size={22} /></span>
        <span className="grow">
          <strong>{t('Don’t open it')}</strong>
          <span>{t('Your bots stop when you quit OpenKumi or restart this computer, until you open it again.')}</span>
        </span>
        <Icon name="chevron" size={16} />
      </button>
      <p className="login-later">{t('You can change this in Settings › Environments, here or from another computer.')}</p>
    </section>
  )
}

/**
 * The question, put once on a computer whose bots this app ran before it asked: the welcome asks
 * everyone else. Closing it is an answer too, the one that changes nothing.
 */
export function LoginQuestion() {
  const app = useDesktop()
  const item = app.loginItem
  // The question the server has for its owner goes first, while it is up (Telemetry.tsx).
  const serverAsks = useTelemetryAsking()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  /** An answer was given and did not go through: the question stays, with why, though it counts as asked. */
  const [held, setHeld] = useState(false)
  const { local } = app
  if (!item?.can || !desktop.setLoginItem) return null
  if (!held && (item.asked || item.on || serverAsks || !local.enabled || !local.startedHere || local.state !== 'running')) return null
  const choose = (on: boolean) => {
    setBusy(true)
    setError('')
    setHeld(true)
    desktop.setLoginItem!(on).then(
      () => setHeld(false),
      (e) => (setError(reason(e)), setBusy(false)),
    )
  }
  // Closed, it is the answer that changes nothing; one that failed before is let go.
  const close = () => (held ? setHeld(false) : choose(false))
  return (
    <Dialog title={t('Keep your crew working after a restart?')} close={close}>
      <div className="form login-question">
        <p>{t('Your bots run on {computer}, and only while OpenKumi is open on it.', { computer: item.computer })}</p>
        {error && <div className="notice error">{error}</div>}
        <LoginChoices item={item} choose={choose} busy={busy} />
      </div>
    </Dialog>
  )
}

/** Under the local environment in Settings › Environments: whether the app opens at login on this computer. */
export function LoginRow({ startedHere }: { startedHere: boolean }) {
  const item = useDesktop().loginItem
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!item || !desktop.setLoginItem) return null
  const set = (on: boolean) => {
    setBusy(true)
    setError('')
    desktop
      .setLoginItem!(on)
      .catch((e) => setError(reason(e)))
      .finally(() => setBusy(false))
  }
  const status = error ? (
    <span className="err">{error}</span>
  ) : !item.can ? (
    t('Only the installed app can open at login. This copy runs from its code.')
  ) : item.blocked ? (
    t('Switched off in System Settings › General › Login Items. Switch it on there.')
  ) : item.on && item.needsLogin ? (
    waitsForLogin(item)
  ) : !startedHere ? (
    t('Your bots here were started outside this app, so they don’t wait for it to open.')
  ) : undefined
  return (
    <Row
      sub
      id="login-item"
      title={t('Open at login')}
      description={t('When you log in to {computer}, OpenKumi opens with its window put away, and your bots carry on.', { computer: item.computer })}
      status={status}
      control={
        <>
          {item.blocked && desktop.openLoginItems && <button onClick={() => void desktop.openLoginItems!()}>{t('Open Login Items')}</button>}
          <Switch label={t('Open at login')} checked={item.on} disabled={!item.can || !!item.blocked || busy} onChange={set} />
        </>
      }
    />
  )
}

/**
 * Under another computer in Settings › Environments: whether OpenKumi opens at login there, as its
 * server says, and changed through it. `refresh` asks every environment again afterwards.
 */
export function RemoteLoginRow({ environment, report, refresh }: { environment: RemoteEnvironment; report: EnvironmentReport; refresh: () => void }) {
  const [changed, setChanged] = useState<ServerLoginItem>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // What the environment says when asked again takes the place of what the change answered.
  useEffect(() => setChanged(undefined), [JSON.stringify(report.loginItem)])
  const name = environment.name
  const said = changed ?? report.loginItem
  const item = said?.how === 'app' ? said.item : undefined
  const set = (on: boolean) => {
    setBusy(true)
    setError('')
    desktop
      .setEnvironmentLoginItem!(environment.id, on)
      .then(setChanged, (e) => setError(reason(e)))
      .finally(() => (setBusy(false), refresh()))
  }
  let description = t('When someone logs in to {name}, OpenKumi opens there, and your bots carry on.', { name })
  let status: string | undefined
  if (said === null) status = t('{name} runs an older OpenKumi. Update it to change this from here.', { name })
  else if (!said) status = t('{name} didn’t answer just now. Look again in a moment.', { name })
  else if (said.how === 'service') description = t('OpenKumi runs as a service there, so it starts whenever someone logs in to {name}.', { name })
  else if (said.how === 'installed') status = t('OpenKumi was started by hand there. “openkumi service install” on {name} keeps it running, also after a restart.', { name })
  else if (said.how === 'source' || item?.can === false) status = t('OpenKumi there runs from its code, so it can’t open at login.')
  else if (!item) status = t('OpenKumi there has only just started. Look again in a moment.')
  else if (item.blocked) status = t('Switched off in System Settings on {name}. Only that Mac can switch it on again.', { name })
  else if (item.on && item.needsLogin) status = item.fileVault ? t('FileVault is on there, so after a restart someone has to log in first.') : t('{name} doesn’t log in by itself, so after a restart someone has to log in first.', { name })
  return (
    <Row
      sub
      title={t('Open at login')}
      description={description}
      status={error ? <span className="err">{error}</span> : status}
      control={
        said?.how === 'service' ? (
          <span className="set-fact">{t('Always')}</span>
        ) : (
          <Switch label={t('Open at login on {name}', { name })} checked={!!item?.on} disabled={!item?.can || !!item.blocked || busy} onChange={set} />
        )
      }
    />
  )
}
