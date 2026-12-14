// Today, the rail's second tab, laid out for a wide window: a banner with the day's counts (each
// takes you to its part), the day as a line (events as blocks, each automation as its bot's face at
// its time, a red line for now), then what the bots said beside the to-dos. A right-click on a run
// offers to leave its automation out of Today (it keeps running), its settings, or all of them.
import { type CSSProperties, type MouseEvent as ReactMouseEvent, type RefObject, Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Automation } from '@openkumi/shared'
import { yesLabel } from '@openkumi/client/actionCards'
import { answerApproval } from '@openkumi/client/approvals'
import { MARK_WORDS } from '@openkumi/client/attention'
import { type Briefing, type Entry, type Mark, type Point, sourceLabel, repeats, topics, useBriefing, useBriefingForm, words } from '@openkumi/client/briefing'
import { HALF_FACE, layLine, minutes } from '@openkumi/client/dayline'
import { t } from '@openkumi/client/i18n'
import { morning } from '@openkumi/client/morning'
import type { Waiting } from '@openkumi/client/today'
import { Icon } from './Icon'
import { FaceHead } from './Mascot'
import { Dialog } from './Modals'
import { setPrefs, useAppearance, usePrefs } from './prefs'
import { Switch } from './settingsUi'
import { api, openAutomations, useStore } from './store'
import { useInFront } from './useInFront'

interface Props {
  openNav: () => void
  covered: boolean
  openChat: (botId: string, threadId?: string, item?: number) => void
}

/** What a run on the line or in a list does when it is clicked, or right-clicked for its menu. */
interface Runs {
  open: (mark: Mark) => void
  menu: (e: ReactMouseEvent<HTMLElement>, automation: Automation) => void
}

export function Today({ openNav, covered, openChat }: Props) {
  const view = useBriefing(useInFront() && !covered)
  const { main, hello, date, model, sections, line, note, supported, art: { time, hold } } = view
  const dark = useAppearance() === 'dark'
  const art = useMemo(() => {
    const { color, bg, svg } = morning(main?.look, dark, { time, hold })
    return { color, bg, src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) }
  }, [main?.look, dark, time, hold])
  const [dialog, setDialog] = useState<'customize' | 'generate' | Entry | null>(null)
  /** The menu of one of the day's runs, where it was opened. */
  const [menu, setMenu] = useState<{ x: number; y: number; automation: Automation } | null>(null)
  const closeMenu = useRef(() => setMenu(null)).current
  const runs: Runs = {
    open: (mark) => openAutomations(mark.automation.id),
    menu: (e, automation) => {
      e.preventDefault()
      // From the keyboard (the menu key, or Shift+F10) there is no pointer: it opens under the run.
      const box = e.currentTarget.getBoundingClientRect()
      setMenu(e.clientX || e.clientY ? { x: e.clientX, y: e.clientY, automation } : { x: box.left + 24, y: box.bottom, automation })
    },
  }
  // No longer shown while its menu is open (it ran, or was deleted): the menu goes with it.
  if (menu && ![...line.on, ...line.off].some((m) => m.automation.id === menu.automation.id)) setMenu(null)
  const close = () => setDialog(null)
  const generate = () => view.needsConsent ? setDialog('generate') : void view.generate()
  /** An event or a to-do: the conversation it came from, completed in Todoist, or its details. */
  const open = (entry: Entry) => {
    if (entry.bot) openChat(entry.bot.id, entry.threadId, entry.item)
    else if (entry.ticket && !entry.ask) void view.complete(entry)
    else setDialog(entry)
  }

  const needsPart = useRef<HTMLElement>(null)
  const dayPart = useRef<HTMLElement>(null)
  const tasksPart = useRef<HTMLElement>(null)
  const needs = sections.find((s) => s.title === words.needs)
  const said = sections.filter((s) => s !== needs)
  const asking = view.waiting.length + (needs?.points.filter((p) => !p.answered).length ?? 0)
  const tasks = model.tasks.length + model.carry.length
  const hasLine = !!(model.events.length || line.on.length || line.off.length)
  const hasTasks = !!tasks || view.unavailable
  const pills: { key: string; text: string; part: RefObject<HTMLElement | null>; warn?: boolean }[] = []
  if (asking) pills.push({ key: 'needs', text: t('{count, plural, one {# needs you} other {# need you}}', { count: asking }), part: needsPart, warn: true })
  if (model.events.length) pills.push({ key: 'events', text: t('{count, plural, one {# event} other {# events}}', { count: model.events.length }), part: dayPart })
  if (tasks) pills.push({ key: 'tasks', text: t('{count, plural, one {# to-do} other {# to-dos}}', { count: tasks }), part: tasksPart })

  const point = ({ bot, threadId, item, text, action, answered }: Point, i: number) => (
    <button key={threadId + ':' + i} className={'today-update' + (answered ? ' past' : '')} title={bot.name} onClick={() => openChat(bot.id, threadId, item)}>
      <FaceHead bot={bot} size={28} />
      <span className="grow">{answered && '✓ '}{text}</span>
      {action && <span className="today-action">{action} <Icon name="arrow" size={14} /></span>}
    </button>
  )
  return <div className="parts">
    <header>
      <button className="icon menu" aria-label={t('Menu')} onClick={openNav}><Icon name="menu" size={18} /></button>
      <div className="heading"><span className="title">{t('Today')}</span></div>
      {supported && main && <button className="ghost" onClick={() => setDialog('customize')}><Icon name="sliders" />{words.customize}</button>}
    </header>
    <div className="scroller today">
      <div className="today-page">
        <div className="today-art" style={{ backgroundColor: art.bg, color: art.color }}>
          <img src={art.src} alt="" />
          <div className="today-hello">
            <div>{date}</div>
            <h1>{hello}</h1>
            {!!pills.length && <div className="today-pills">{pills.map(({ key, text, part, warn }) => (
              <button key={key} className={'today-pill' + (warn ? ' warn' : '')} onClick={() => part.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })}>{text}</button>
            ))}</div>}
          </div>
        </div>
        {hasLine && <DayLine part={dayPart} view={view} open={open} runs={runs} />}
        <div className={'today-cols' + (hasTasks ? '' : ' alone')}>
          <div className="today-feed">
            <div className="today-summary">
              <strong>{t('From your bots')}</strong>
              <span className="grow" />
              {view.stamped && <span>{words.schedule} · {view.stamped}</span>}
              {view.canGenerate && <button onClick={generate}><Icon name="reload" size={15} />{view.stamped ? words.update : words.generate}</button>}
            </div>
            {note && <div role="status" className="muted">{note}</div>}
            {(!!view.waiting.length || !!needs) && <section ref={needsPart} className="today-part">
              <div className="today-label">{words.needs}</div>
              <WaitingBots waiting={view.waiting} openChat={openChat} />
              {needs?.points.map(point)}
            </section>}
            {said.map(({ title, points, more }) => <section key={title} className="today-part">
              <div className="today-label">{title}{more && <button onClick={() => view.setExpanded(!view.expanded)}>{more}</button>}</div>
              {points.map(point)}
            </section>)}
            {!view.waiting.length && !sections.length && !note && <div className="muted today-quiet">{words.empty}</div>}
          </div>
          {hasTasks && <Tasks part={tasksPart} view={view} open={open} />}
        </div>
      </div>
    </div>
    {menu && <RunMenu at={menu} automation={menu.automation} close={closeMenu} />}
    {dialog === 'customize' && <Customize view={view} close={close} />}
    {dialog === 'generate' && <Dialog title={words.schedule} close={close}>
      <div className="form"><div>{view.disclosure}</div><div className="actions">
        {view.offerContext && <button className="primary" disabled={!view.canGenerate} onClick={() => { close(); void view.generate(true) }}>{words.context}</button>}
        {view.hasPreview && <button disabled={!view.canGenerate} onClick={() => { close(); void view.generate() }}>{words.generate}</button>}
        <button onClick={close}>{t('Cancel')}</button>
      </div></div>
    </Dialog>}
    {dialog && typeof dialog === 'object' && <Dialog title={dialog.title} close={close}>
      <div className="form"><div>{[dialog.day, dialog.time, dialog.end, dialog.detail].filter(Boolean).join(' · ')}</div>
        {dialog.ticket && <div className="actions">
          <button className="primary" onClick={() => { close(); void view.complete(dialog) }}>{words.complete}</button>
          <button onClick={close}>{t('Cancel')}</button>
        </div>}
      </div>
    </Dialog>}
  </div>
}

/** The narrowest the line is drawn: a narrower window scrolls it, starting two hours before now. */
const LINE_MIN = 720
/** How tall a lane of events, and a lane of runs, is on the line; and the hours under it. */
const EVENT_LANE = 46
const RUN_LANE = 32
const AXIS = 24

/**
 * The day (tomorrow after 18:00) as a line, or as a list, as its owner last chose on this computer.
 * Runs that Today lists but that are not on this day (trouble from the past day, one still going,
 * tonight's while the line is tomorrow's) are listed under it.
 */
function DayLine({ part, view, open, runs }: { part: RefObject<HTMLElement | null>; view: Briefing; open: (entry: Entry) => void; runs: Runs }) {
  const { model, line } = view
  const { todayList } = usePrefs()
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    // The room inside its padding, where the hours' marks at both ends still fit.
    const measure = () => {
      const { paddingLeft, paddingRight } = getComputedStyle(el)
      setWidth(el.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight))
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [todayList])
  const drawn = Math.max(width, LINE_MIN)
  const timed = model.events.filter((e) => e.time)
  const now = model.evening ? undefined : minutes(model.clock)
  const lay = layLine(
    drawn,
    timed.map((e) => ({ item: e, start: minutes(e.time!), end: e.end ? minutes(e.end) : undefined, label: e.title })),
    // Its words as drawn, for the room they take (the tick of one that ran counts as two characters).
    line.on.map((m) => ({ item: m, at: minutes(m.time), label: [m.state === 'done' ? '✓ ' : '', m.time, ' ', m.automation.title, m.state === 'next' || m.state === 'done' ? '' : ' · ' + m.when].join('') })),
    now,
  )
  // Too narrow for the whole day: it starts two hours before now.
  const narrow = !!width && width < LINE_MIN
  const nowAt = lay.now
  useEffect(() => {
    if (narrow && box.current && nowAt !== undefined) box.current.scrollLeft = Math.max(0, nowAt - (120 * drawn) / (lay.to - lay.from))
    // Only when it becomes narrow, not while it is being read.
  }, [narrow])
  const runsTop = 10 + lay.eventLanes * EVENT_LANE
  const height = runsTop + Math.max(1, lay.pinLanes) * RUN_LANE + AXIS
  const allDay = model.events.filter((e) => !e.time)
  const firstAhead = model.evening ? -1 : model.events.findIndex((e) => e.time && !e.past)
  return (
    <section ref={part} className="today-panel today-line" aria-label={model.title}>
      <div className="today-panel-head">
        <strong>{model.title}</strong>
        <span className="grow" />
        <button className="today-switch" onClick={() => setPrefs({ todayList: !todayList })}>
          <Icon name={todayList ? 'clock' : 'steps'} size={14} />{todayList ? t('As a timeline') : t('As a list')}
        </button>
      </div>
      {todayList ? (
        <div className="today-rows">
          {model.events.map((e, i) => <Fragment key={'e' + i}>
            {i === firstAhead && i > 0 && <div className="today-now">{model.clock}</div>}
            <button className={'today-entry' + (e.past ? ' past' : '')} onClick={() => open(e)} aria-label={[e.title, e.detail].filter(Boolean).join(' · ')}>
              <time style={{ borderColor: e.color }}>{e.time || words.allDay}<small>{e.end}</small></time>
              <span className="grow">{e.title}<small>{e.detail}</small></span>
              {e.bot && <FaceHead bot={e.bot} size={24} />}
              <Icon name="chevron" size={13} />
            </button>
          </Fragment>)}
          {line.on.map((m, i) => <RunRow key={'r' + i} mark={m} runs={runs} />)}
        </div>
      ) : <>
        {allDay.map((e, i) => (
          <button key={i} className={'today-allday' + (e.past ? ' past' : '')} style={{ borderColor: e.color }} onClick={() => open(e)} aria-label={[words.allDay, e.title, e.detail].filter(Boolean).join(' · ')}>
            <strong>{words.allDay}</strong> · {e.title}{e.detail && <span className="muted"> · {e.detail}</span>}
            {e.bot && <FaceHead bot={e.bot} size={20} />}
          </button>
        ))}
        <div ref={box} className="today-track-box">
          <div className="today-track" style={{ width: drawn, height }}>
            {nowAt !== undefined && <div className="today-gone" style={{ width: nowAt, height: height - AXIS }} />}
            {lay.hours.map(({ minute, x }) => (
              <span key={minute} className="today-hour" style={{ left: x }}>
                <i style={{ height: height - AXIS }} />
                {(nowAt === undefined || Math.abs(nowAt - x) > 24) && <small>{String(minute / 60).padStart(2, '0')}</small>}
              </span>
            ))}
            {lay.blocks.map(({ item: e, left, width, lane }, i) => (
              <button key={i} className={'today-block' + (e.past ? ' past' : '')} style={{ left, width, top: 10 + lane * EVENT_LANE, '--c': e.color } as CSSProperties}
                onClick={() => open(e)} title={[e.title, e.detail].filter(Boolean).join(' · ')}>
                <strong>{e.title}</strong>
                <small>{e.end ? `${e.time}–${e.end}` : e.time}</small>
                {e.bot && <FaceHead bot={e.bot} size={18} />}
              </button>
            ))}
            {lay.pins.map(({ item: m, x, left, width, flip, lane }, i) => (
              <button key={i} className={`today-run today-pin ${m.state}${flip ? ' flip' : ''}`} style={{ left: flip ? x + HALF_FACE : left, maxWidth: width, top: runsTop + lane * RUN_LANE }}
                onClick={() => runs.open(m)} onContextMenu={(e) => runs.menu(e, m.automation)}
                title={[m.automation.title, m.bot.name, m.state === 'next' ? m.time : m.when].join(' · ')}>
                <FaceHead bot={m.bot} size={22} />
                <span>{m.state === 'done' && <Icon name="check" size={12} />}<b>{m.time}</b> {m.automation.title}{m.state !== 'next' && m.state !== 'done' && <em> · {m.when}</em>}</span>
              </button>
            ))}
            {nowAt !== undefined && <span className="today-nowline" style={{ left: nowAt, height: height - AXIS + 4 }}><small>{model.clock}</small></span>}
          </div>
        </div>
      </>}
      {!!line.off.length && <div className="today-rows today-off">{line.off.map((m, i) => <RunRow key={i} mark={m} runs={runs} />)}</div>}
    </section>
  )
}

/** A run as a row: when (or how it went), its bot, and what it is. */
function RunRow({ mark, runs }: { mark: Mark; runs: Runs }) {
  const { bot, automation, state, time, when } = mark
  const trouble = state === 'failed' || state === 'missed'
  return (
    <button className={'today-run' + (state === 'done' || state === 'stopped' ? ' past' : '')} onClick={() => runs.open(mark)} onContextMenu={(e) => runs.menu(e, automation)}>
      <span className={'today-when ' + (trouble ? 'danger' : 'muted')}>{state === 'done' && <Icon name="check" size={12} />}{state === 'done' ? time : when}</span>
      <FaceHead bot={bot} size={24} />
      <span className="grow">{automation.title} <span className="muted"> · {bot.name}</span></span>
      <Icon name="arrow" size={14} />
    </button>
  )
}

/**
 * The to-dos, beside what the bots said: overdue first, then today's (in the evening, those still
 * open today, then tomorrow's). Where they come from is said once when it is the same for all.
 */
function Tasks({ part, view, open }: { part: RefObject<HTMLElement | null>; view: Briefing; open: (entry: Entry) => void }) {
  const { model } = view
  const groups: [string, Entry[], boolean][] = model.evening
    ? [[words.today, model.carry, false], [words.tomorrow, model.tasks, false]]
    : [[t('Overdue'), model.tasks.filter((e) => e.late), true], [t('Today'), model.tasks.filter((e) => !e.late), false]]
  const all = [...model.carry, ...model.tasks]
  const origins = new Set(all.map((e) => e.origin))
  const shared = origins.size === 1 ? [...origins][0] : undefined
  return (
    <section ref={part} className="today-panel today-tasks">
      <div className="today-panel-head"><strong>{words.tasks}</strong><span className="grow" /><span className="muted">{[all.length || '', shared].filter(Boolean).join(' · ')}</span></div>
      {groups.filter(([, list]) => list.length).map(([title, list, overdue]) => <div key={title} className="today-rows">
        <div className={'today-group' + (overdue ? ' danger' : '')}>{title}</div>
        {list.map((e, i) => {
          const detail = [e.late ? (overdue ? '' : t('Overdue')) : e.time, e.location, !shared && e.origin].filter(Boolean).join(' · ')
          return (
            <button key={i} className={'today-entry today-task' + (e.past ? ' past' : '')} onClick={() => open(e)}
              aria-label={[e.ticket ? words.complete : '', e.title, detail].filter(Boolean).join(' · ')} disabled={!!e.ticket && (!view.connected || !!view.completing)}>
              {e.ticket ? <span className="today-box" /> : e.bot ? <FaceHead bot={e.bot} size={22} /> : <span className="today-box none">–</span>}
              <span className="grow">{e.title}{detail && <small className={e.late && !overdue ? 'danger' : ''}>{detail}</small>}</span>
            </button>
          )
        })}
      </div>)}
      {view.unavailable && <div className="today-trouble" role="status"><Icon name="info" size={14} /><span className="grow">{words.unavailable}</span><button onClick={view.reload}>{words.update}</button></div>}
    </section>
  )
}

/**
 * The bots that wait for their owner, first under Needs you, as the iPhone shows them: what each
 * waits for, in its own few words, and a yes right there when that is all it waits for (not a
 * question of the service's own, which has more answers than yes). Nothing when none waits. They
 * are left out of the summary's Needs you lines (useBriefing), so nothing is said twice.
 */
function WaitingBots({ waiting, openChat }: { waiting: Waiting[]; openChat: Props['openChat'] }) {
  if (!waiting.length) return null
  return (
    <div className="today-waiting" aria-label={t('Waiting for you')}>
      {waiting.map((w) => <WaitingCard key={w.bot.id} waiting={w} open={() => openChat(w.bot.id, w.thread.id, w.item)} />)}
    </div>
  )
}

function WaitingCard({ waiting, open }: { waiting: Waiting; open: () => void }) {
  const connected = useStore((s) => s.connected)
  const [busy, setBusy] = useState(false)
  const { bot, attention, thread, approval } = waiting
  const needs = attention.mark === 'needs'
  const yes = () => {
    if (!approval) return
    setBusy(true)
    // Once it is answered the card goes by itself: the bot waits for nothing any more. A yes that
    // could not be carried out is answered too, so it is said here; the conversation has it as well.
    answerApproval(thread, approval, 'allow')
      .then(({ answer, outcome }) => answer === 'failed' && alert(outcome))
      .catch((e: Error) => alert(e.message))
      .finally(() => setBusy(false))
  }
  return (
    <div className={`today-wait ${needs ? 'needs' : 'read'}`}>
      <button className="today-wait-open" onClick={open} aria-label={[bot.name, MARK_WORDS[attention.mark!], attention.reason].filter(Boolean).join(', ')}>
        <FaceHead bot={bot} size={30} />
        <strong className="grow">{bot.name}</strong>
        <span className={`pill mark ${needs ? 'warn' : 'new'}`}>{MARK_WORDS[attention.mark!]}</span>
      </button>
      {!!attention.reason && <p>{attention.reason}</p>}
      {approval && (
        <div className="today-wait-acts">
          <button className="primary" disabled={!connected || busy} onClick={yes}>{busy ? <span className="spinner" aria-hidden /> : yesLabel(approval.card)}</button>
          <button onClick={open} title={t('Opens the conversation, where it is shown whole')}>{t('Look first')}</button>
        </div>
      )}
    </div>
  )
}

/**
 * The menu of one of the day's runs: the bots' menu (Sidebar.tsx), with what fits here. Left out
 * of Today, an automation still runs: it is only not shown here or on the phone.
 */
function RunMenu({ at, automation, close }: { at: { x: number; y: number }; automation: Automation; close: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && close()
    const key = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), close())
    document.addEventListener('mousedown', away)
    window.addEventListener('keydown', key, true)
    window.addEventListener('blur', close)
    box.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus()
    return () => {
      document.removeEventListener('mousedown', away)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('blur', close)
    }
  }, [close])
  // A server from before the switch cannot leave an automation out.
  const hidable = automation.onHome !== undefined
  // Kept inside the window.
  const style = { left: Math.max(4, Math.min(at.x, window.innerWidth - 244)), top: Math.max(4, Math.min(at.y, window.innerHeight - (hidable ? 150 : 90))) }
  const go = (id = '') => (close(), openAutomations(id))
  return (
    <div ref={box} className="sort-menu bot-menu" role="menu" aria-label={automation.title} style={style}>
      {hidable && (
        <button role="menuitem" className="sort-item" onClick={() => (close(), void api('PATCH', `/api/automations/${automation.id}`, { onHome: false }).catch((e: Error) => alert(e.message)))}>
          <Icon name="eyeOff" size={15} />
          <span className="grow">
            {t('Hide from Today')}
            <small>{t('It keeps running. It just isn’t listed here.')}</small>
          </span>
        </button>
      )}
      <button role="menuitem" className="sort-item" onClick={() => go(automation.id)}>
        <Icon name="sliders" size={15} />
        <span className="grow">{t('Automation settings')}</span>
      </button>
      <button role="menuitem" className="sort-item" onClick={() => go()}>
        <Icon name="clock" size={15} />
        <span className="grow">{t('All automations')}</span>
      </button>
    </div>
  )
}

function Customize({ view, close }: { view: Briefing; close: () => void }) {
  const { draft, change, bot, topic, picked, exclude, valid, busy, error, save } = useBriefingForm(view.plan, view.listed)
  const zone = useStore((s) => s.about.timeZone)
  return (
    <Dialog title={words.customize} close={close}>
      <div className="form today-form">
        {view.team && <>
          <strong>{words.day}</strong>
          <div className="today-picks">{view.sources.filter(s => picked.includes(s.botId)).map(s =>
            <button key={s.key} aria-pressed={!draft.excluded?.includes(s.key)} onClick={() => exclude(s.key)}>{sourceLabel(s, view.listed)}</button>)}</div>
          <div className="today-choice">{words.tomorrowSetting}<Switch label={words.tomorrowSetting} checked={draft.tomorrow !== false} onChange={tomorrow => change({ tomorrow })} /></div>
          <div className="today-choice">{words.context}<Switch label={words.context} checked={!!draft.team} onChange={team => change({ team })} /></div>
          {draft.team && <div className="today-choice">{words.fromChats}<Switch label={words.fromChats} checked={draft.chatTasks !== false} onChange={chatTasks => change({ chatTasks })} /></div>}
        </>}
        <div>
          <strong>{words.sources}</strong>
          <div className="today-picks">{view.listed.map((b) => (
            <button key={b.id} aria-pressed={picked.includes(b.id)} onClick={() => bot(b.id)}><FaceHead bot={b} size={20} />{b.name}</button>
          ))}</div>
        </div>
        <div>
          <strong>{words.topics}</strong>
          <div className="today-picks">{(Object.keys(topics) as (keyof typeof topics)[]).map((id) => (
            <button key={id} aria-pressed={draft.topics.includes(id)} onClick={() => topic(id)}>{topics[id]}</button>
          ))}</div>
        </div>
        <div className="name-row">
          <label className="grow">{words.schedule}
            <select value={draft.schedule} onChange={(e) => change({ schedule: e.target.value as typeof draft.schedule })}>
              {repeats.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          {draft.schedule !== 'off' && <label>{words.time} · {zone}
            <input type="time" value={draft.time} onChange={(e) => change({ time: e.target.value })} />
          </label>}
        </div>
        <label>{words.focus}
          <input value={draft.focus} maxLength={300} placeholder={words.example} onChange={(e) => change({ focus: e.target.value })} />
        </label>
        {view.main && <div className="muted">{view.disclosure}</div>}
        {view.stamped && <div className="muted">{words.clears}</div>}
        {(error || !valid) && <div role="alert" className="danger">{error || words.select}</div>}
        <div className="actions">
          <button className="primary" disabled={!valid || busy || !view.connected} onClick={() => void save(close)}>{t('Save')}</button>
          <button onClick={close}>{t('Cancel')}</button>
        </div>
      </div>
    </Dialog>
  )
}
