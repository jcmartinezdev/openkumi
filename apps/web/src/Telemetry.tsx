// What the server tells OpenKumi's makers (apps/server/src/telemetry.ts), as its owner sees it:
// the question, asked once of a server that has not been asked, and the Privacy page of the
// settings, where the answer can be changed and everything that was sent can be read.
// The iPhone has the same two (apps/mobile/src/Telemetry.tsx); keep them alike.
import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react'
import type { TelemetryEvent, TelemetryReport } from '@openkumi/shared'
import { PRIVACY_POLICY_URL, TELEMETRY_ASK, TELEMETRY_CHOICE, TELEMETRY_HOW, TELEMETRY_NEVER, TELEMETRY_SENT, TELEMETRY_TITLE, TELEMETRY_URL } from '@openkumi/shared/telemetry'
import { locale, richText, t, tx } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { Dialog } from './Modals'
import { Page, Row, Section, Switch, useSetting } from './settingsUi'
import { api, saveSettings, useStore } from './store'

/** The servers the question was closed on without an answer: it is not put again until the app is next opened. */
const later = new Set<string>()
/** Told when the question is closed, for what waits for it (LoginItem.tsx). */
const closings = new Set<() => void>()
let timesClosed = 0
const onClosing = (fn: () => void) => (closings.add(fn), () => void closings.delete(fn))

/** Whether the question is up now: the server has not been asked, and it was not closed meanwhile. */
export function useTelemetryAsking(): boolean {
  const can = useStore((s) => s.about.telemetry?.can)
  const answer = useStore((s) => s.settings.telemetry)
  const server = useStore((s) => s.database)
  useSyncExternalStore(onClosing, () => timesClosed)
  return !!can && answer === null && !later.has(server)
}

/**
 * Asks whether the server may send, the first time the app meets one that has not been asked.
 * The box is ticked: leaving it and going on is a yes. Closing the question is no answer, and
 * nothing is sent meanwhile.
 */
export function TelemetryQuestion() {
  const can = useStore((s) => s.about.telemetry?.can)
  const answer = useStore((s) => s.settings.telemetry)
  const server = useStore((s) => s.database)
  const [yes, setYes] = useState(true)
  const [closed, setClosed] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => setClosed(later.has(server)), [server])
  if (!can || answer !== null || closed || later.has(server)) return null
  const close = () => {
    later.add(server)
    timesClosed++
    closings.forEach((fn) => fn())
    setClosed(true)
  }
  const save = () => saveSettings({ telemetry: yes }).catch((e) => setError(e.message))
  return (
    <Dialog title={t(TELEMETRY_TITLE)} close={close}>
      <div className="form telemetry-ask">
        <p>{t(TELEMETRY_ASK)}</p>
        <Lists />
        <p className="faint">{t(TELEMETRY_HOW)} <a href={TELEMETRY_URL} target="_blank" rel="noreferrer">{t('Everything that can be sent')}</a></p>
        <label className="telemetry-choice">
          <input type="checkbox" checked={yes} onChange={(e) => setYes(e.target.checked)} />
          {t(TELEMETRY_CHOICE)}
        </label>
        {error && <div className="notice error">{error}</div>}
        <div className="actions">
          <span className="grow" />
          <button className="primary" autoFocus onClick={save}>{t('Continue')}</button>
        </div>
      </div>
    </Dialog>
  )
}

/** What is sent and what never is, side by side. */
function Lists() {
  return (
    <div className="telemetry-lists">
      <div>
        <h3><Icon name="check" size={14} /> {tx('what is sent, a list', 'Sent')}</h3>
        <ul>{TELEMETRY_SENT.map((line) => <li key={line}>{t(line)}</li>)}</ul>
      </div>
      <div>
        <h3><Icon name="x" size={14} /> {t('Never sent')}</h3>
        <ul>{TELEMETRY_NEVER.map((line) => <li key={line}>{t(line)}</li>)}</ul>
      </div>
    </div>
  )
}

const WHEN = new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' })
/** What an event carried, as "name: value" lines. What PostHog needs for its own bookkeeping begins with "$". */
const carried = (event: TelemetryEvent) => Object.entries(event.properties).filter(([name]) => !name.startsWith('$'))
const shown = (value: unknown) => (Array.isArray(value) ? value.join(', ') || t('none') : String(value))

export function PrivacyPage() {
  const telemetry = useSetting('telemetry')
  const info = useStore((s) => s.about.telemetry)
  const connected = useStore((s) => s.connected)
  const [report, setReport] = useState<TelemetryReport | null>(null)
  const [error, setError] = useState('')
  const load = () => api<TelemetryReport>('GET', '/api/telemetry').then(setReport, (e) => setError(e.message))
  useEffect(() => {
    if (connected && info) void load()
  }, [connected, telemetry.value])
  const on = telemetry.value === true
  const newId = () => api<TelemetryReport>('POST', '/api/telemetry/id').then(setReport, (e) => setError(e.message))
  const policy = (s: ReactNode) => <a href={PRIVACY_POLICY_URL} target="_blank" rel="noreferrer">{s}</a>

  // A server from before any of this sends nothing and has nothing to ask.
  if (!info) {
    return (
      <Page>
        <p className="set-intro">{richText('What OpenKumi does with data is in its <a>privacy policy</a>.', { a: policy })}</p>
        <Section title={t('Usage and errors')}>
          <Row title={t('Nothing is sent')} description={t('The OpenKumi this app is connected to is a version that tells its makers nothing.')} />
        </Section>
      </Page>
    )
  }
  return (
    <Page>
      <p className="set-intro">{richText('This is about the computer that runs your bots, and applies to every app that uses it. What OpenKumi does with data is in its <a>privacy policy</a>.', { a: policy })}</p>
      <Section title={t('Usage and errors')}>
        <Row
          id="telemetry"
          title={t(TELEMETRY_CHOICE)}
          description={<>{t(TELEMETRY_ASK)} <a href={TELEMETRY_URL} target="_blank" rel="noreferrer">{t('Everything that can be sent')}</a></>}
          status={!info.can ? t('Nothing is sent from here whatever this says. {why}', { why: info.why }) : telemetry.value === null ? t('Not answered yet, so nothing is sent.') : undefined}
          control={<Switch label={t(TELEMETRY_CHOICE)} checked={on} onChange={telemetry.set} />}
        >
          <Lists />
        </Row>
        {on && info.can && (
          <Row
            id="telemetry-id"
            title={t('This computer’s id')}
            description={t('A random id, so that what is sent can be told apart from what another computer sends. It says nothing about you. Switching off throws it away; a new one starts afresh.')}
            status={report?.id ? <code>{report.id}</code> : t('Made when something is first sent.')}
            control={<button disabled={!report?.id} onClick={newId}>{t('New id')}</button>}
          />
        )}
      </Section>
      {error && <div className="notice error">{error}</div>}
      {info.can && telemetry.value !== false && (
        <Section title={t('What was sent')} action={<button className="ghost" onClick={load}><Icon name="reload" size={13} /> {t('Refresh')}</button>}>
          {report?.waiting ? <Row title={t('{count} waiting', { count: report.waiting })} description={on ? t('Recorded, and sent within half a minute.') : t('Kept in memory until you answer: sent after a yes, dropped after a no.')} /> : null}
          {report?.sent.length ? (
            <div className="telemetry-sent">
              {report.sent.map((event, i) => (
                <details key={`${event.at}:${i}`}>
                  <summary>
                    <span>{event.event === '$exception' ? 'error' : event.event}</span>
                    <time>{WHEN.format(new Date(event.at))}</time>
                  </summary>
                  <dl>
                    {carried(event).map(([name, value]) => (
                      <div key={name}>
                        <dt>{name}</dt>
                        <dd>{shown(value)}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              ))}
            </div>
          ) : (
            !report?.waiting && <Row title={t('Nothing yet')} description={t('Each thing that is sent shows here, exactly as it went.')} />
          )}
        </Section>
      )}
    </Page>
  )
}
