// The automations, in the conversation's place: every automation, one line each under the bot that
// does it, and a page to make or change one, which lists its runs. Each run is a thread beneath the
// bot's conversation and opens like any other. Unlike the settings, an automation is a form: it is saved when it is whole.
// One starts at a time, when something it watches changes, or when one of the bot's apps calls. The
// form makes watches on web pages; a watch on one of a bot's apps is set up by the bot, which knows
// its tools, and can be changed here. An app that calls is offered once its webhook is set up, on
// the app's page under Superpowers. Its runs work on what its bot runs on, or on a model chosen for
// it here with the picker the conversation has.
import { useState } from 'react'
import type { Automation, Between, Bot, RunsOn, Schedule, Thread, Trigger, Watch } from '@openkumi/shared'
import { runsOnLabel, useModelLists } from '@openkumi/client/models'
import { DAY_LETTERS, DAY_NAMES, type HomeTrigger, WEEK, botCount, bySoonest, groupByBot, homeToSend, hoursLabel, hoursTrouble, lastRun, localZone, lookLabel, madeBy, moment, needsLook, nextRun, onHomeByRule, overview, problem, runStatus, runTime, triggerLabel, trouble, upcoming, useRuns, watchLabel } from '@openkumi/client/automations'
import { useBotOrder } from '@openkumi/client/bots'
import { richText, t, tx } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { Page, Pick, Row, Section, Switch } from './settingsUi'
import { api, openAutomations, useStore, useSuperpowers } from './store'
import { setPrefs, usePrefs } from './prefs'
import { BotHead, FaceHead } from './Mascot'
import { ModelPicker } from './ModelPicker'

export function Automations({ path, openNav }: { path: string[]; openNav: () => void }) {
  const id = path[0] ?? ''
  const automation = useStore((s) => s.automations.find((a) => a.id === id))
  const editing = id === 'new' || !!automation
  return (
    <div className="parts">
      <header>
        <button className="icon menu" aria-label={t('Menu')} onClick={openNav}><Icon name="menu" size={18} /></button>
        {editing && <button className="icon" title={t('All automations')} aria-label={t('All automations')} onClick={() => openAutomations()}><Icon name="back" /></button>}
        <div className="heading"><span className="title">{id === 'new' ? t('New automation') : (automation?.title ?? t('Automations'))}</span></div>
        {!editing && <button onClick={() => openAutomations('new')}><Icon name="plus" size={14} /> {t('New automation')}</button>}
      </header>
      <div className="automations-body">{editing ? <Editor key={path.join('/')} automation={automation} botId={id === 'new' ? path[1] : undefined} /> : <AutomationList />}</div>
    </div>
  )
}

// ---- every automation, under the bot that does it

function AutomationList() {
  const automations = useStore((s) => s.automations)
  const main = useStore((s) => s.bots[0])
  const zone = useStore((s) => s.about.timeZone)
  // In the sidebar's order, so each bot is where the owner looks for it.
  const { bots } = useBotOrder()
  const { foldedBots } = usePrefs()
  const groups = groupByBot(automations, bots)
  const attention = automations.filter(needsLook).sort(bySoonest)
  const fold = (botId: string) => setPrefs({ foldedBots: foldedBots.includes(botId) ? foldedBots.filter((id) => id !== botId) : [...foldedBots, botId] })
  const intro = (
    <p className="set-intro">
      {main
        ? t('An automation gives a bot a prompt without you asking: at set times, or when something it watches changes. Each run happens in the background, beneath the bot’s conversation, and the bot tells you what came of it. Bots make automations too, only for themselves, and change only the ones they made. {emoji} {name}, your first bot, is the main assistant: it can make, change and delete automations for every bot.', { emoji: main.emoji, name: main.name })
        : t('An automation gives a bot a prompt without you asking: at set times, or when something it watches changes. Each run happens in the background, beneath the bot’s conversation, and the bot tells you what came of it. Bots make automations too, only for themselves, and change only the ones they made.')}
    </p>
  )
  return (
    <Page>
      {/* With nothing to list, what automations are comes first; once there are some, how many and what is next. */}
      {automations.length ? <p className="set-intro automations-summary">{overview(automations).join(' · ')}</p> : intro}
      {zone && zone !== localZone() && <p className="set-intro">{t('Times of day are kept in {zone}, the time zone of the computer running OpenKumi.', { zone })}</p>}
      {attention.length > 0 && (
        <section className="set-section">
          <div className="set-section-head"><h2>{t('Needs a look')}</h2></div>
          <div className="set-group">{attention.map((automation) => <AutomationRow key={automation.id} automation={automation} attention />)}</div>
        </section>
      )}
      {groups.map(({ botId, bot, automations: own }) => {
        const folded = foldedBots.includes(botId)
        const name = bot?.name ?? botId
        // Folded, the bot's next run by the clock shows beside it (a watch's next look may start nothing).
        const next = own.find((a) => a.enabled && a.nextRunAt && a.trigger.kind !== 'watch')
        return (
          <section key={botId} className={`set-section automations-bot ${folded ? 'folded' : ''}`}>
            <div className="automations-bot-head">
              <button className="automations-fold" aria-expanded={!folded} title={folded ? t('Show {name}’s automations', { name }) : t('Fold {name}’s automations away', { name })} onClick={() => fold(botId)}>
                <Icon name="chevron" size={12} />
                {bot ? <FaceHead bot={bot} size={30} /> : <span className="avatar">🤖</span>}
                <h2>{name}</h2>
              </button>
              <span className="faint grow">{botCount(own)}{folded && next && ` · ${t('next {when}', { when: moment(next.nextRunAt!) })}`}</span>
              {bot && <button className="ghost automations-new" aria-label={t('New automation for {name}', { name })} onClick={() => openAutomations('new', botId)}><Icon name="plus" size={13} /> {tx('new automation', 'New')}</button>}
            </div>
            {!folded && <div className="set-group">{own.map((automation) => <AutomationRow key={automation.id} automation={automation} />)}</div>}
          </section>
        )
      })}
      {!automations.length && (
        <section className="set-section">
          <div className="set-group">
            <Row title={t('No automations yet')} description={t('Make one with New automation, or ask a bot, for example “every weekday at 8, send me a short news brief” or “tell me when a new issue is assigned to me”.')} />
          </div>
        </section>
      )}
      {automations.length > 0 && intro}
    </Page>
  )
}

/**
 * One bot's automations, as a tab of its settings: the same lines as under the bot on the
 * Automations page, with New automation for this bot. Each opens on the Automations page.
 */
export function BotAutomations({ bot }: { bot: Bot }) {
  const own = useStore((s) => s.automations).filter((a) => a.botId === bot.id).sort(bySoonest)
  const zone = useStore((s) => s.about.timeZone)
  // How many, how often and what is next, as the Automations page says it for all of them; it is one bot, so not "from 1 bot".
  const [, ...rest] = overview(own)
  return (
    <Page>
      <p className="set-intro">
        {own.length ? `${[t('{count, plural, one {# automation} other {# automations}}', { count: own.length }), ...rest].join(' · ')}.` : t('An automation gives {name} a prompt without you asking: at set times, or when something it watches changes.', { name: bot.name })}
        {' '}{richText('Every bot’s automations are together under <a>Automations</a>, at the bottom of the sidebar.', { a: (s) => <a href="#/automations">{s}</a> })}
      </p>
      {zone && zone !== localZone() && <p className="set-intro">{t('Times of day are kept in {zone}, the time zone of the computer running OpenKumi.', { zone })}</p>}
      <Section title={t('Automations')} action={<button onClick={() => openAutomations('new', bot.id)}><Icon name="plus" size={14} /> {t('New automation')}</button>}>
        {own.map((automation) => <AutomationRow key={automation.id} automation={automation} />)}
        {!own.length && <Row title={t('No automations yet')} description={t('Make one with New automation, or ask {name}, for example “every weekday at 8, send me a short news brief”.', { name: bot.name })} />}
      </Section>
    </Page>
  )
}

function RunRow({ run, automation }: { run: Thread; automation: Automation }) {
  return (
    <a className="automation-run" href={`#/${encodeURIComponent(run.botId)}/${encodeURIComponent(run.id)}`}>
      {run.status === 'running' ? <span className="spinner" aria-label={t('Running')} /> : <span className={`dot ${run.status === 'error' ? 'error' : ''}`} />}
      <span className="grow">{runTime(run)}</span>
      <span className="faint">{runStatus(run, automation)}</span>
      <Icon name="chevron" size={12} />
    </a>
  )
}

/**
 * One automation, in one line: what it is and when it runs, then when it runs next and how its last
 * run went. Run now shows when the pointer is on it. Under "Needs a look" it says whose it is and
 * what is wrong instead of when it runs.
 */
function AutomationRow({ automation, attention = false }: { automation: Automation; attention?: boolean }) {
  const bot = useStore((s) => s.bots.find((b) => b.id === automation.botId))
  const zone = useStore((s) => s.about.timeZone)
  const providers = useStore((s) => s.providers)
  const lists = useModelLists(automation.runsOn ? [automation.runsOn.provider] : [])
  const [error, setError] = useState('')
  // For whether the last run found nothing, which only its thread knows.
  const { runs } = useRuns(automation.id)
  const last = lastRun(automation, runs)
  const act = (fn: () => Promise<unknown>) => fn().then(() => setError(''), (e) => setError(e.message))
  return (
    <div className={`automation-row ${attention ? 'attention' : ''}`}>
      <div className="automation-line">
        <a className="automation-open" href={`#/automations/${encodeURIComponent(automation.id)}`}>
          {attention && (bot ? <BotHead bot={bot} /> : <span className="avatar">🤖</span>)}
          <span className="automation-text">
            <h3>{automation.title}</h3>
            {attention ? (
              <p className="automation-when-line">{`${bot?.name ?? automation.botId} ·`}<span className="automation-problem">{problem(automation)}</span></p>
            ) : (
              <p className="automation-when-line">
                {triggerLabel(automation.trigger, zone)}
                {automation.runsOn && <span className="pill" title={t('Its runs work on {model}', { model: runsOnLabel(automation.runsOn, lists, providers) })}>{runsOnLabel(automation.runsOn, lists, providers)}</span>}
                {automation.onlyNews && <span className="pill">{t('Only when there’s news')}</span>}
              </p>
            )}
          </span>
          <span className="automation-status">
            <span className="automation-next">{upcoming(automation)}</span>
            <span className="automation-last">
              {last.tone === 'running' ? <span className="spinner" aria-hidden /> : last.tone !== 'none' && <span className={`dot ${last.tone}`} aria-hidden />}
              {last.text}
            </span>
          </span>
        </a>
        <button className="icon automation-play" title={t('Run now')} aria-label={t('Run {title} now', { title: automation.title })} disabled={automation.lastStatus === 'running'} onClick={() => act(() => api('POST', `/api/automations/${automation.id}/run`))}>
          <Icon name="play" size={14} />
        </button>
        <Switch label={t('{title} is on', { title: automation.title })} checked={automation.enabled} onChange={(enabled) => act(() => api('PATCH', `/api/automations/${automation.id}`, { enabled }))} />
      </div>
      {error && <p className="err">{error}</p>}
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
  /** Whether the iPhone's first screen names it when it runs next, as chosen or as saved; null to follow the rule for what starts it. */
  onHome: boolean | null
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
    onHome: automation?.onHome ?? null,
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
/** What starts it, as far as the rule for the iPhone's first screen reads it. */
const homeTrigger = (d: Draft): HomeTrigger =>
  d.kind.startsWith('hook:') ? { kind: 'hook' }
  : d.kind === 'page' || d.kind === 'app' ? { kind: 'watch' }
  : { kind: 'time', schedule: { type: d.kind as Schedule['type'], minutes: d.kind === 'interval' ? minutesOf(d) : undefined } }
/** Whether the iPhone's first screen names it, as the switch shows it: as chosen, else by the rule. */
const shownOnHome = (d: Draft) => d.onHome ?? onHomeByRule(homeTrigger(d))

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
  return { botId: d.botId, title: d.title.trim(), prompt: d.prompt.trim(), runsOn: d.runsOn, onlyNews: d.onlyNews, onHome: d.onHome, enabled: d.enabled, trigger }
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
    const sure = bot
      ? t('Delete “{title}”? Its earlier runs stay beneath {bot}’s conversation.', { title: automation?.title, bot: bot.name })
      : t('Delete “{title}”? Its earlier runs stay beneath the bot’s conversation.', { title: automation?.title })
    if (!automation || !confirm(sure)) return
    void run(async () => {
      await api('DELETE', `/api/automations/${automation.id}`)
      openAutomations()
    })
  }
  const toggleDay = (day: number) => change({ days: draft.days.includes(day) ? draft.days.filter((d) => d !== day) : [...draft.days, day].sort((a, b) => a - b) })
  const days = (
    <Row
      title={t('Days')}
      description={draft.days.length ? undefined : t('Every day. Choose days to run on those only.')}
      control={
        <div className="days" role="group" aria-label={t('Days')}>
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
    ['daily', t('At a time of day')], ['interval', t('Every so often')], ['once', t('Once')], ['page', t('When a web page changes')],
    ...(draft.app ? [['app', t('When {app} changes', { app: draft.app.app })] as const] : []),
    ...calling.map((p) => [`hook:${p.id}`, t('When {app} calls', { app: p.name })] as const),
  ]
  const toggleEvent = (id: string) => change({ events: draft.events.includes(id) ? draft.events.filter((e) => e !== id) : (caller?.hooks?.events ?? []).map((e) => e.id).filter((e) => e === id || draft.events.includes(e)) })

  return (
    <Page>
      {/* An automation that exists is mostly looked at for what it did, so that comes before the form. */}
      {automation && (
        <Section title={t('Status')}>
          <Row title={t('Made by')} description={automation.createdBy === 'user' ? t('You.') : t('{bot}, with its tools. Only it and the main assistant can change it; you can change any automation.', { bot: madeBy(automation, bots) })} />
          <Row title={automation.trigger.kind === 'watch' ? t('Next look') : t('Next run')} description={nextRun(automation)} status={trouble(automation)} />
          {looked && <Row title={t('Last look')} description={`${lookLabel(looked)}.${looked.detail && looked.outcome !== 'failed' ? ` ${looked.detail.replace(/\n/g, ' · ')}` : ''}`} />}
        </Section>
      )}
      {automation && (
        <section className="set-section">
          <div className="set-section-head"><h2>{t('Runs')}</h2></div>
          <div className="set-group">
            {runs.map((r) => <RunRow key={r.id} run={r} automation={automation} />)}
            {!runs.length && !runsError && <Row title={t('No runs yet')} description={t('Each run will be listed here, and opens like a conversation.')} />}
            {runsError && <Row title={t('The runs could not be fetched')} status={runsError} />}
            {more && <button className="automation-run automation-more" onClick={showOlder}>{t('Show older runs')}</button>}
          </div>
        </section>
      )}
      <Section title={t('Automation')}>
        <Row title={t('Bot')} description={t('The bot that does it.')} control={<Pick label={t('Bot')} value={draft.botId} options={bots.map((b) => [b.id, `${b.emoji} ${b.name}`] as const)} onChange={(botId) => change({ botId })} />} />
        <Row title={t('Name')} control={<input className="set-input" aria-label={t('Name')} value={draft.title} placeholder={t('Morning brief')} onChange={(e) => change({ title: e.target.value })} />} />
        <Row title={t('Prompt')} description={t('What the bot does each time. A run sees nothing of the conversation, so say everything it needs, and what to tell you.')}>
          <textarea
            className="set-input set-area"
            aria-label={t('Prompt')}
            rows={5}
            value={draft.prompt}
            placeholder={t('Read the main headlines on a few news sites and give me the five that matter most, with a line on each.')}
            onChange={(e) => change({ prompt: e.target.value })}
          />
        </Row>
        {/* An environment that has not been updated yet runs every automation on its bot's model, and says nothing of it. */}
        {bot && (!automation || automation.runsOn !== undefined) && (
          <Row
            title={t('Model')}
            description={draft.runsOn ? t('What each run works on. What came of a run is still told to you by {name}, on its own model.', { name: bot.name }) : t('What each run works on. It follows {name}: change the bot’s model and its automations run on that. A run can have a model of its own instead, such as a lighter one for a simple check.', { name: bot.name })}
            control={<ModelPicker key={bot.id} bot={bot} own={{ value: draft.runsOn, onChange: (runsOn) => change({ runsOn }) }} />}
          />
        )}
        {/* An environment that has not been updated yet passes on every run. */}
        {(!automation || automation.onlyNews !== undefined) && (
          <Row
            title={t('Only when there’s news')}
            description={bot ? t('When a run finds nothing worth telling you, it stays among this automation’s runs and {bot} says nothing. A failed run is always passed on.', { bot: bot.name }) : t('When a run finds nothing worth telling you, it stays among this automation’s runs and the bot says nothing. A failed run is always passed on.')}
            control={<Switch label={t('Only when there’s news')} checked={draft.onlyNews} onChange={(onlyNews) => change({ onlyNews })} />}
          />
        )}
        {/* An environment that has not been updated yet lists whatever the rule says in Today. */}
        {(!automation || automation.onHome !== undefined) && (
          <Row
            title={t('Show in Today')}
            description={t('Shown in Today, here on its line of the day and on your iPhone under Automations today. It runs either way. Watches, app calls and anything that runs more than once an hour start off.')}
            control={<Switch label={t('Show in Today')} checked={shownOnHome(draft)} onChange={(shown) => change({ onHome: homeToSend(shown, homeTrigger(draft)) })} />}
          />
        )}
      </Section>

      <Section title={t('When')}>
        <Row
          title={t('Starts')}
          description={calling.length || !bot ? undefined : t('An app such as Linear can also start it the moment something happens there, once its webhook is set up for {name}: on the app’s page, under Superpowers.', { name: bot.name })}
          control={<Pick label={t('Starts')} value={draft.kind} options={starts} onChange={(kind) => change({ kind, events: [] })} />}
        />
        {draft.kind === 'once' && <Row title={t('Date and time')} control={<input type="datetime-local" className="set-input" aria-label={t('Date and time')} value={draft.at} onChange={(e) => change({ at: e.target.value })} />} />}
        {draft.kind === 'daily' && (
          <>
            <Row
              title={t('Time')}
              description={otherZone ? t('In {zone}, the time zone of the computer running OpenKumi.', { zone }) : undefined}
              control={<input type="time" className="set-input time" aria-label={t('Time')} value={draft.time} onChange={(e) => change({ time: e.target.value })} />}
            />
            {days}
          </>
        )}
        {draft.kind === 'interval' && (
          <Row
            title={t('Every')}
            description={hours ? t('Counted from the start of the hours below.') : t('Counted from when it is turned on, or from the run before.')}
            control={
              <>
                <input type="number" className="set-input number" aria-label={t('How many')} min={1} value={draft.every} onChange={(e) => change({ every: Number(e.target.value) })} />
                <Pick label={t('Unit')} value={draft.unit} options={[['minutes', t('minutes')], ['hours', t('hours')]] as const} onChange={(unit) => change({ unit })} />
              </>
            }
          />
        )}
        {draft.kind === 'interval' && keepsHours && (
          <Row
            title={t('Only between')}
            description={
              !hours ? t('It runs at all hours. Switch this on to keep it to some hours of the day.')
              : hoursWrong ? <span className="err">{hoursWrong}</span>
              : t('{hours}, then waits until {from}.', { hours: hoursLabel(minutesOf(draft), hoursOf(draft)), from: draft.from })
            }
            status={hours && otherZone ? t('In {zone}, the time zone of the computer running OpenKumi.', { zone }) : undefined}
            control={
              <>
                {hours && (
                  <>
                    <input type="time" className="set-input time" aria-label={t('From')} value={draft.from} onChange={(e) => change({ from: e.target.value })} />
                    <span className="faint">{t('and')}</span>
                    <input type="time" className="set-input time" aria-label={t('Until')} value={draft.until} onChange={(e) => change({ until: e.target.value })} />
                  </>
                )}
                <Switch label={t('Only between')} checked={draft.hours} onChange={(on) => change({ hours: on })} />
              </>
            }
          />
        )}
        {hours && keepsHours && days}
        {draft.kind === 'page' && (
          <Row title={t('Address')} description={t('A public page, read without a sign-in. OpenKumi looks at it itself and starts a run only when it changed, so nothing is spent while it stays the same.')}>
            <input className="set-input" aria-label={t('Address')} type="url" value={draft.url} placeholder="https://example.com/prices" onChange={(e) => change({ url: e.target.value })} />
          </Row>
        )}
        {draft.kind === 'app' && draft.app && (
          <Row
            title={t('Watches')}
            description={[
              Object.keys(draft.app.arguments).length ? t('{watch}, with {arguments}.', { watch: watchLabel(draft.app), arguments: JSON.stringify(draft.app.arguments) }) : `${watchLabel(draft.app)}.`,
              t('OpenKumi makes this call itself and starts a run only when what comes back changed.'),
              bot ? t('To watch something else in {app}, ask {bot}.', { app: draft.app.app, bot: bot.name }) : t('To watch something else in {app}, ask the bot.', { app: draft.app.app }),
            ].join(' ')}
          />
        )}
        {caller?.hooks && (
          <>
            <Row
              title={tx('webhook automation', 'Runs on')}
              description={`${draft.events.length ? t('Only what is switched on.') : t('Everything {app} calls about.', { app: caller.name })} ${t('A run is told what happened by id alone, and reads the rest in {app} itself. Calls that come within five minutes of a run are answered together, in the next.', { app: caller.name })}`}
            />
            {caller.hooks.events.map((event) => (
              <Row key={event.id} title={event.name} control={<Switch label={event.name} checked={draft.events.includes(event.id)} onChange={() => toggleEvent(event.id)} />} />
            ))}
          </>
        )}
        {watching && (
          <>
            <Row
              title={t('Tracked fields')}
              description={t('For JSON that lists items: the field that tells items apart, then the fields that matter, with commas between them (id, price). The run is told which items are new, updated or gone. Left empty, any change starts a run.')}
              control={<input className="set-input" aria-label={t('Tracked fields')} value={draft.track} placeholder={t('None')} onChange={(e) => change({ track: e.target.value })} />}
            />
            <Row
              title={t('Looks every')}
              description={t('Minutes, 5 at the least.')}
              control={<input type="number" className="set-input number" aria-label={t('Looks every')} min={5} max={1440} value={draft.look} onChange={(e) => change({ look: Number(e.target.value) })} />}
            />
          </>
        )}
        <Row title={t('Turned on')} description={t('An automation that is off does not run by itself, and can still be run by hand.')} control={<Switch label={t('Turned on')} checked={draft.enabled} onChange={(enabled) => change({ enabled })} />} />
      </Section>

      {/* Next to the buttons, which are what fail. */}
      {error && <div className="notice error">{error}</div>}
      <div className="automation-actions">
        <button className="primary" disabled={busy || !ready || (!!automation && !changed.length)} onClick={save}>{automation ? (changed.length ? t('Save') : t('Saved')) : t('Create automation')}</button>
        {automation && (
          <button disabled={busy || automation.lastStatus === 'running'} onClick={() => run(() => api('POST', `/api/automations/${automation.id}/run`))}>
            <Icon name="play" size={13} /> {t('Run now')}
          </button>
        )}
        {automation?.trigger.kind === 'watch' && (
          <button title={t('Look at what it watches now, and run if it changed')} disabled={busy || automation.lastStatus === 'running'} onClick={() => run(() => api('POST', `/api/automations/${automation.id}/look`))}>
            <Icon name="search" size={13} /> {t('Look now')}
          </button>
        )}
        <span className="grow" />
        {automation && <button className="danger" disabled={busy} onClick={remove}><Icon name="trash" size={14} /> {t('Delete')}</button>}
      </div>

    </Page>
  )
}
