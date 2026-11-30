// The automations, in the conversation's place: every automation of every bot with its runs beneath
// it, and a page to make or change one. Each run is a thread beneath the bot's conversation and
// opens like any other. Unlike the settings, an automation is a form: it is saved when it is whole.
// One starts at a time, when something it watches changes, or when one of the bot's apps calls. The
// form makes watches on web pages; a watch on one of a bot's apps is set up by the bot, which knows
// its tools, and can be changed here. An app that calls is offered once its webhook is set up, on
// the app's page under Superpowers. Its runs work on what its bot runs on, or on a model chosen for
// it here with the picker the conversation has.
import { useState } from 'react'
import type { Automation, Between, Bot, RunsOn, Schedule, Thread, Trigger, Watch } from '@openkumi/shared'
import { runsOnLabel, useModelLists } from '@openkumi/client/models'
import { DAY_LETTERS, DAY_NAMES, WEEK, hoursLabel, hoursTrouble, localZone, lookLabel, madeBy, nextRun, runStatus, runTime, standing, triggerLabel, trouble, useRuns, watchLabel } from '@openkumi/client/automations'
import { Icon } from './Icon'
import { Page, Pick, Row, Section, Switch } from './settingsUi'
import { api, openAutomations, useStore, useSuperpowers } from './store'
import { BotHead } from './Mascot'
import { ModelPicker } from './ModelPicker'

export function Automations({ path, openNav }: { path: string[]; openNav: () => void }) {
  const id = path[0] ?? ''
  const automation = useStore((s) => s.automations.find((a) => a.id === id))
  const editing = id === 'new' || !!automation
  return (
    <div className="parts">
      <header>
        <button className="icon menu" aria-label="Menu" onClick={openNav}><Icon name="menu" size={18} /></button>
        {editing && <button className="icon" title="All automations" aria-label="All automations" onClick={() => openAutomations()}><Icon name="back" /></button>}
        <div className="heading"><span className="title">{id === 'new' ? 'New automation' : (automation?.title ?? 'Automations')}</span></div>
        {!editing && <button onClick={() => openAutomations('new')}><Icon name="plus" size={14} /> New automation</button>}
      </header>
      <div className="automations-body">{editing ? <Editor key={path.join('/')} automation={automation} botId={id === 'new' ? path[1] : undefined} /> : <AutomationList />}</div>
    </div>
  )
}

// ---- every automation

function AutomationList() {
  const automations = useStore((s) => s.automations)
  const bots = useStore((s) => s.bots)
  const zone = useStore((s) => s.about.timeZone)
  const main = bots[0]
  // What runs (or looks) soonest first; what will not run again last.
  const sorted = [...automations].sort((a, b) => (a.nextRunAt ?? Infinity) - (b.nextRunAt ?? Infinity) || a.title.localeCompare(b.title))
  return (
    <Page>
      <p className="set-intro">
        An automation gives a bot a prompt without you asking: at set times, or when something it watches changes. Each run happens in the background,
        beneath the bot’s conversation, and the bot tells you what came of it. Bots make automations too, only for themselves, and change only the ones
        they made
        {main && <>. {main.emoji} {main.name}, your first bot, is the main assistant: it can make, change and delete automations for every bot</>}.
      </p>
      {zone && zone !== localZone() && <p className="set-intro">Times of day are kept in {zone}, the time zone of the computer running OpenKumi.</p>}
      <section className="set-section">
        <div className="set-section-head"><h2>Automations</h2></div>
        {sorted.map((automation) => <AutomationCard key={automation.id} automation={automation} />)}
        {!sorted.length && (
          <div className="set-group">
            <Row title="No automations yet" description="Make one with New automation, or ask a bot, for example “every weekday at 8, send me a short news brief” or “tell me when a new issue is assigned to me”." />
          </div>
        )}
      </section>
    </Page>
  )
}

function RunRow({ run, automation }: { run: Thread; automation: Automation }) {
  return (
    <a className="automation-run" href={`#/${encodeURIComponent(run.botId)}/${encodeURIComponent(run.id)}`}>
      {run.status === 'running' ? <span className="spinner" aria-label="Running" /> : <span className={`dot ${run.status === 'error' ? 'error' : ''}`} />}
      <span className="grow">{runTime(run)}</span>
      <span className="faint">{runStatus(run, automation)}</span>
      <Icon name="chevron" size={12} />
    </a>
  )
}

function AutomationCard({ automation }: { automation: Automation }) {
  const bots = useStore((s) => s.bots)
  const zone = useStore((s) => s.about.timeZone)
  const [error, setError] = useState('')
  const bot = bots.find((b) => b.id === automation.botId)
  const providers = useStore((s) => s.providers)
  const lists = useModelLists(automation.runsOn ? [automation.runsOn.provider] : [])
  const { runs } = useRuns(automation.id)
  const act = (fn: () => Promise<unknown>) => fn().then(() => setError(''), (e) => setError(e.message))
  const running = automation.lastStatus === 'running'
  return (
    <div className="set-group automation-card">
      <div className="set-row automation-head">
        <div className="set-row-main">
          <a className="automation-open" href={`#/automations/${encodeURIComponent(automation.id)}`}>
            {bot ? <BotHead bot={bot} /> : <span className="avatar">🤖</span>}
            <span className="set-row-text">
              <h3>{automation.title}</h3>
              <p>{triggerLabel(automation.trigger, zone)} · {bot?.name ?? automation.botId}{automation.runsOn && ` on ${runsOnLabel(automation.runsOn, lists, providers)}`} · made by {madeBy(automation, bots)}{automation.onlyNews && ' · only when there’s news'}</p>
              <p className="set-status">{standing(automation)}</p>
            </span>
          </a>
          <div className="set-control">
            <button className="icon" title="Run now" aria-label={`Run ${automation.title} now`} disabled={running} onClick={() => act(() => api('POST', `/api/automations/${automation.id}/run`))}>
              <Icon name="play" size={15} />
            </button>
            <Switch label={`${automation.title} is on`} checked={automation.enabled} onChange={(enabled) => act(() => api('PATCH', `/api/automations/${automation.id}`, { enabled }))} />
          </div>
        </div>
        {error && <p className="err">{error}</p>}
      </div>
      {runs.slice(0, 3).map((run) => <RunRow key={run.id} run={run} automation={automation} />)}
      {runs.length > 3 && <a className="automation-run automation-more" href={`#/automations/${encodeURIComponent(automation.id)}`}>All runs</a>}
    </div>
  )
}

// ---- one automation, as a form

interface Draft {
  botId: string
  title: string
  prompt: string
  /** What its runs work on, or null for what its bot runs on. */
  runsOn: RunsOn | null
  /** Whether a run that finds nothing stays among its runs, and is not passed on. */
  onlyNews: boolean
  enabled: boolean
  /** How it goes by the clock, what it watches (a web page, or one of the bot's apps, which only a bot sets up), or the app whose calls start it. */
  kind: Schedule['type'] | 'page' | 'app' | `hook:${string}`
  /** For "once": a date and time as a datetime-local field holds it, on this device's clock. */
  at: string
  time: string
  /** For "daily", and for "interval" when it keeps to hours. */
  days: number[]
  every: number
  unit: 'minutes' | 'hours'
  /** For "interval": whether it runs only between two times of day, and which. */
  hours: boolean
  from: string
  until: string
  /** For a watch on a page: its address. */
  url: string
  /** For a watch: the tracked fields as typed, with commas between them. */
  track: string
  /** For a watch: how many minutes apart it looks. */
  look: number
  /** For a watch on an app: the tool and arguments the bot gave, which stay as they are. */
  app: Extract<Watch, { on: 'tool' }> | null
  /** For an app that calls: what to run on. None means everything it calls about. */
  events: string[]
}

const pad = (n: number) => String(n).padStart(2, '0')
const fieldTime = (time: number) => {
  const d = new Date(time)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function draftOf(automation: Automation | undefined, botId: string): Draft {
  const trigger = automation?.trigger
  const s = trigger?.kind === 'time' ? trigger.schedule : undefined
  const watch = trigger?.kind === 'watch' ? trigger.watch : undefined
  const nextHour = new Date()
  nextHour.setHours(nextHour.getHours() + 1, 0, 0, 0)
  const hourly = s?.type === 'interval' && s.minutes % 60 === 0
  const between = s?.type === 'interval' ? s.between : undefined
  return {
    botId: automation?.botId ?? botId,
    title: automation?.title ?? '',
    prompt: automation?.prompt ?? '',
    runsOn: automation?.runsOn ?? null,
    onlyNews: automation?.onlyNews ?? false,
    enabled: automation?.enabled ?? true,
    kind: trigger?.kind === 'hook' ? `hook:${trigger.hook.power}` : watch ? (watch.on === 'tool' ? 'app' : 'page') : (s?.type ?? 'daily'),
    at: fieldTime(s?.type === 'once' ? s.at : nextHour.getTime()),
    time: s?.type === 'daily' ? s.time : '08:00',
    days: s?.type === 'daily' ? s.days : (between?.days ?? []),
    every: s?.type === 'interval' ? (hourly ? s.minutes / 60 : s.minutes) : 1,
    unit: s?.type === 'interval' && !hourly ? 'minutes' : 'hours',
    hours: !!between,
    from: between?.from ?? '07:00',
    until: between?.until ?? '21:00',
    url: watch?.on === 'page' ? watch.url : '',
    track: watch?.track.join(', ') ?? '',
    look: watch?.every ?? 15,
    app: watch?.on === 'tool' ? watch : null,
    events: trigger?.kind === 'hook' ? trigger.hook.events : [],
  }
}

const minutesOf = (d: Draft) => d.every * (d.unit === 'hours' ? 60 : 1)
/** All seven days is every day, which the server keeps as none: so a saved automation matches its form. */
const daysOf = (d: Draft) => (d.days.length === 7 ? [] : d.days)
const hoursOf = (d: Draft): Between => ({ from: d.from, until: d.until, days: daysOf(d) })

/** What the server is sent for a draft. */
function bodyOf(d: Draft) {
  const track = d.track.split(',').map((f) => f.trim()).filter(Boolean)
  // The server fills in the app's name, so it is not part of what is sent or compared. An interval
  // is sent with its hours, or with null for none: one sent without them keeps the ones it had.
  const trigger: Trigger | { kind: 'hook'; hook: { power: string; events: string[] } } | { kind: 'time'; schedule: Schedule | { type: 'interval'; minutes: number; between: Between | null } } =
    d.kind.startsWith('hook:') ? { kind: 'hook', hook: { power: d.kind.slice(5), events: d.events } }
    : d.kind === 'page' ? { kind: 'watch', watch: { on: 'page', url: d.url.trim(), track, every: d.look } }
    : d.kind === 'app' && d.app ? { kind: 'watch', watch: { ...d.app, track, every: d.look } }
    : {
        kind: 'time',
        schedule:
          d.kind === 'once' ? { type: 'once', at: new Date(d.at).getTime() }
          : d.kind === 'daily' ? { type: 'daily', time: d.time, days: daysOf(d) }
          : { type: 'interval', minutes: minutesOf(d), between: d.hours ? hoursOf(d) : null },
      }
  return { botId: d.botId, title: d.title.trim(), prompt: d.prompt.trim(), runsOn: d.runsOn, onlyNews: d.onlyNews, enabled: d.enabled, trigger }
}

/** `botId` is the bot a new automation is for, when it was made from that bot's settings. */
function Editor({ automation, botId }: { automation?: Automation; botId?: string }) {
  const bots = useStore((s) => s.bots)
  const zone = useStore((s) => s.about.timeZone)
  // A server from before there were hours would drop them.
  const keepsHours = useStore((s) => !!s.about.hours)
  const hooks = useStore((s) => s.hooks)
  // The apps that can start an automation with a call.
  const { superpowers } = useSuperpowers()
  const [draft, setDraft] = useState(() => draftOf(automation, botId && bots.some((b) => b.id === botId) ? botId : (bots[0]?.id ?? '')))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const change = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }))
  const bot: Bot | undefined = bots.find((b) => b.id === draft.botId)
  const watching = draft.kind === 'page' || draft.kind === 'app'
  const hours = draft.kind === 'interval' && draft.hours
  const hoursWrong = hours ? hoursTrouble(minutesOf(draft), hoursOf(draft)) : null
  const otherZone = !!zone && zone !== localZone()

  // Only what was changed is sent, so that an automation's schedule is not started over by renaming it.
  const body = bodyOf(draft)
  const saved = automation && bodyOf(draftOf(automation, automation.botId))
  const changed = saved ? (Object.keys(body) as (keyof typeof body)[]).filter((k) => JSON.stringify(body[k]) !== JSON.stringify(saved[k])) : []
  const ready = !!body.title && !!body.prompt && !!bot && (draft.kind !== 'page' || !!draft.url.trim()) && !hoursWrong

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const save = () =>
    run(async () => {
      if (automation) await api('PATCH', `/api/automations/${automation.id}`, Object.fromEntries(changed.map((k) => [k, body[k]])))
      else {
        await api('POST', '/api/automations', body)
        openAutomations()
      }
    })
  const remove = () => {
    if (!automation || !confirm(`Delete “${automation.title}”? Its earlier runs stay beneath ${bot?.name ?? 'the bot'}’s conversation.`)) return
    void run(async () => {
      await api('DELETE', `/api/automations/${automation.id}`)
      openAutomations()
    })
  }
  const toggleDay = (day: number) => change({ days: draft.days.includes(day) ? draft.days.filter((d) => d !== day) : [...draft.days, day].sort((a, b) => a - b) })
  const days = (
    <Row
      title="Days"
      description={draft.days.length ? undefined : 'Every day. Choose days to run on those only.'}
      control={
        <div className="days" role="group" aria-label="Days">
          {WEEK.map((d) => (
            <button key={d} className={`day ${draft.days.includes(d) ? 'on' : ''}`} title={DAY_NAMES[d]} aria-label={DAY_NAMES[d]} aria-pressed={draft.days.includes(d)} onClick={() => toggleDay(d)}>
              {DAY_LETTERS[d]}
            </button>
          ))}
        </div>
      }
    />
  )
  const { runs, more, showOlder, error: runsError } = useRuns(automation?.id)
  const looked = automation?.trigger.kind === 'watch' ? automation.lastCheck : null
  // The apps that call this bot: the ones whose webhook is set up, and the one this automation starts on even if that is gone.
  const calling = superpowers.filter((p) => p.hooks && (draft.kind === `hook:${p.id}` || hooks.some((h) => h.botId === draft.botId && h.power === p.id && h.secret)))
  const caller = superpowers.find((p) => draft.kind === `hook:${p.id}`)
  // What a bot's app is watched for can only be chosen by the bot, so it is offered only where it is already so.
  const starts: (readonly [Draft['kind'], string])[] = [
    ['daily', 'At a time of day'], ['interval', 'Every so often'], ['once', 'Once'], ['page', 'When a web page changes'],
    ...(draft.app ? [['app', `When ${draft.app.app} changes`] as const] : []),
    ...calling.map((p) => [`hook:${p.id}`, `When ${p.name} calls`] as const),
  ]
  const toggleEvent = (id: string) => change({ events: draft.events.includes(id) ? draft.events.filter((e) => e !== id) : (caller?.hooks?.events ?? []).map((e) => e.id).filter((e) => e === id || draft.events.includes(e)) })

  return (
    <Page>
      {/* An automation that exists is mostly looked at for what it did, so that comes before the form. */}
      {automation && (
        <Section title="Status">
          <Row title="Made by" description={automation.createdBy === 'user' ? 'You.' : `${madeBy(automation, bots)}, with its tools. Only it and the main assistant can change it; you can change any automation.`} />
          <Row title={automation.trigger.kind === 'watch' ? 'Next look' : 'Next run'} description={nextRun(automation)} status={trouble(automation)} />
          {looked && <Row title="Last look" description={`${lookLabel(looked)}.${looked.detail && looked.outcome !== 'failed' ? ` ${looked.detail.replace(/\n/g, ' · ')}` : ''}`} />}
        </Section>
      )}
      {automation && (
        <section className="set-section">
          <div className="set-section-head"><h2>Runs</h2></div>
          <div className="set-group">
            {runs.map((r) => <RunRow key={r.id} run={r} automation={automation} />)}
            {!runs.length && !runsError && <Row title="No runs yet" description="Each run will be listed here, and opens like a conversation." />}
            {runsError && <Row title="The runs could not be fetched" status={runsError} />}
            {more && <button className="automation-run automation-more" onClick={showOlder}>Show older runs</button>}
          </div>
        </section>
      )}
      <Section title="Automation">
        <Row title="Bot" description="The bot that does it." control={<Pick label="Bot" value={draft.botId} options={bots.map((b) => [b.id, `${b.emoji} ${b.name}`] as const)} onChange={(botId) => change({ botId })} />} />
        <Row title="Name" control={<input className="set-input" aria-label="Name" value={draft.title} placeholder="Morning brief" onChange={(e) => change({ title: e.target.value })} />} />
        <Row title="Prompt" description="What the bot does each time. A run sees nothing of the conversation, so say everything it needs, and what to tell you.">
          <textarea
            className="set-input set-area"
            aria-label="Prompt"
            rows={5}
            value={draft.prompt}
            placeholder="Read the main headlines on a few news sites and give me the five that matter most, with a line on each."
            onChange={(e) => change({ prompt: e.target.value })}
          />
        </Row>
        {/* An environment that has not been updated yet runs every automation on its bot's model, and says nothing of it. */}
        {bot && (!automation || automation.runsOn !== undefined) && (
          <Row
            title="Model"
            description={draft.runsOn ? `What each run works on. What came of a run is still told to you by ${bot.name}, on its own model.` : `What each run works on. It follows ${bot.name}: change the bot’s model and its automations run on that. A run can have a model of its own instead, such as a lighter one for a simple check.`}
            control={<ModelPicker key={bot.id} bot={bot} own={{ value: draft.runsOn, onChange: (runsOn) => change({ runsOn }) }} />}
          />
        )}
        {/* An environment that has not been updated yet passes on every run. */}
        {(!automation || automation.onlyNews !== undefined) && (
          <Row
            title="Only when there’s news"
            description={`When a run finds nothing worth telling you, it stays among this automation’s runs and ${bot?.name ?? 'the bot'} says nothing. A failed run is always passed on.`}
            control={<Switch label="Only when there’s news" checked={draft.onlyNews} onChange={(onlyNews) => change({ onlyNews })} />}
          />
        )}
      </Section>

      <Section title="When">
        <Row
          title="Starts"
          description={calling.length || !bot ? undefined : `An app such as Linear can also start it the moment something happens there, once its webhook is set up for ${bot.name}: on the app’s page, under Superpowers.`}
          control={<Pick label="Starts" value={draft.kind} options={starts} onChange={(kind) => change({ kind, events: [] })} />}
        />
        {draft.kind === 'once' && <Row title="Date and time" control={<input type="datetime-local" className="set-input" aria-label="Date and time" value={draft.at} onChange={(e) => change({ at: e.target.value })} />} />}
        {draft.kind === 'daily' && (
          <>
            <Row
              title="Time"
              description={otherZone ? `In ${zone}, the time zone of the computer running OpenKumi.` : undefined}
              control={<input type="time" className="set-input time" aria-label="Time" value={draft.time} onChange={(e) => change({ time: e.target.value })} />}
            />
            {days}
          </>
        )}
        {draft.kind === 'interval' && (
          <Row
            title="Every"
            description={hours ? 'Counted from the start of the hours below.' : 'Counted from when it is turned on, or from the run before.'}
            control={
              <>
                <input type="number" className="set-input number" aria-label="How many" min={1} value={draft.every} onChange={(e) => change({ every: Number(e.target.value) })} />
                <Pick label="Unit" value={draft.unit} options={[['minutes', 'minutes'], ['hours', 'hours']] as const} onChange={(unit) => change({ unit })} />
              </>
            }
          />
        )}
        {draft.kind === 'interval' && keepsHours && (
          <Row
            title="Only between"
            description={
              !hours ? 'It runs at all hours. Switch this on to keep it to some hours of the day.'
              : hoursWrong ? <span className="err">{hoursWrong}</span>
              : `${hoursLabel(minutesOf(draft), hoursOf(draft))}, then waits until ${draft.from}.`
            }
            status={hours && otherZone ? `In ${zone}, the time zone of the computer running OpenKumi.` : undefined}
            control={
              <>
                {hours && (
                  <>
                    <input type="time" className="set-input time" aria-label="From" value={draft.from} onChange={(e) => change({ from: e.target.value })} />
                    <span className="faint">and</span>
                    <input type="time" className="set-input time" aria-label="Until" value={draft.until} onChange={(e) => change({ until: e.target.value })} />
                  </>
                )}
                <Switch label="Only between" checked={draft.hours} onChange={(on) => change({ hours: on })} />
              </>
            }
          />
        )}
        {hours && keepsHours && days}
        {draft.kind === 'page' && (
          <Row title="Address" description="A public page, read without a sign-in. OpenKumi looks at it itself and starts a run only when it changed, so nothing is spent while it stays the same.">
            <input className="set-input" aria-label="Address" type="url" value={draft.url} placeholder="https://example.com/prices" onChange={(e) => change({ url: e.target.value })} />
          </Row>
        )}
        {draft.kind === 'app' && draft.app && (
          <Row
            title="Watches"
            description={`${watchLabel(draft.app)}${Object.keys(draft.app.arguments).length ? `, with ${JSON.stringify(draft.app.arguments)}` : ''}. OpenKumi makes this call itself and starts a run only when what comes back changed. To watch something else in ${draft.app.app}, ask ${bot?.name ?? 'the bot'}.`}
          />
        )}
        {caller?.hooks && (
          <>
            <Row
              title="Runs on"
              description={`${draft.events.length ? 'Only what is switched on.' : `Everything ${caller.name} calls about.`} A run is told what happened by id alone, and reads the rest in ${caller.name} itself. Calls that come within five minutes of a run are answered together, in the next.`}
            />
            {caller.hooks.events.map((event) => (
              <Row key={event.id} title={event.name} control={<Switch label={event.name} checked={draft.events.includes(event.id)} onChange={() => toggleEvent(event.id)} />} />
            ))}
          </>
        )}
        {watching && (
          <>
            <Row
              title="Tracked fields"
              description="For JSON that lists items: the field that tells items apart, then the fields that matter, with commas between them (id, price). The run is told which items are new, updated or gone. Left empty, any change starts a run."
              control={<input className="set-input" aria-label="Tracked fields" value={draft.track} placeholder="None" onChange={(e) => change({ track: e.target.value })} />}
            />
            <Row
              title="Looks every"
              description="Minutes, 5 at the least."
              control={<input type="number" className="set-input number" aria-label="Looks every" min={5} max={1440} value={draft.look} onChange={(e) => change({ look: Number(e.target.value) })} />}
            />
          </>
        )}
        <Row title="Turned on" description="An automation that is off does not run by itself, and can still be run by hand." control={<Switch label="Turned on" checked={draft.enabled} onChange={(enabled) => change({ enabled })} />} />
      </Section>

      {/* Next to the buttons, which are what fail. */}
      {error && <div className="notice error">{error}</div>}
      <div className="automation-actions">
        <button className="primary" disabled={busy || !ready || (!!automation && !changed.length)} onClick={save}>{automation ? (changed.length ? 'Save' : 'Saved') : 'Create automation'}</button>
        {automation && (
          <button disabled={busy || automation.lastStatus === 'running'} onClick={() => run(() => api('POST', `/api/automations/${automation.id}/run`))}>
            <Icon name="play" size={13} /> Run now
          </button>
        )}
        {automation?.trigger.kind === 'watch' && (
          <button title="Look at what it watches now, and run if it changed" disabled={busy || automation.lastStatus === 'running'} onClick={() => run(() => api('POST', `/api/automations/${automation.id}/look`))}>
            <Icon name="search" size={13} /> Look now
          </button>
        )}
        <span className="grow" />
        {automation && <button className="danger" disabled={busy} onClick={remove}><Icon name="trash" size={14} /> Delete</button>}
      </div>

    </Page>
  )
}
