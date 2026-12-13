// Today, the rail's second tab: the bots that wait for their owner first (the tab counts them),
// then the day (events and to-dos), the summary of what the bots said, and the automations that run
// today. A right-click on one of those offers to leave it out of Today (it keeps running), its
// settings, or all of them.
import { type MouseEvent as ReactMouseEvent, useEffect, useMemo, useRef, useState } from 'react'
import type { Automation } from '@openkumi/shared'
import { yesLabel } from '@openkumi/client/actionCards'
import { answerApproval } from '@openkumi/client/approvals'
import { MARK_WORDS } from '@openkumi/client/attention'
import { type Briefing, type Entry, type Filter, filters, sourceLabel, repeats, topics, useBriefing, useBriefingForm, words } from '@openkumi/client/briefing'
import { t, tx } from '@openkumi/client/i18n'
import { morning } from '@openkumi/client/morning'
import type { Waiting } from '@openkumi/client/today'
import { Icon } from './Icon'
import { FaceHead } from './Mascot'
import { Dialog } from './Modals'
import { useAppearance } from './prefs'
import { Switch } from './settingsUi'
import { api, openAutomations, useStore } from './store'
import { useInFront } from './useInFront'

interface Props {
  openNav: () => void
  covered: boolean
  openChat: (botId: string, threadId?: string, item?: number) => void
}

export function Today({ openNav, covered, openChat }: Props) {
  const view = useBriefing(useInFront() && !covered)
  const { main, hello, date, model, sections, runs, note, supported, art: { time, hold } } = view
  const dark = useAppearance() === 'dark'
  const art = useMemo(() => {
    const { color, bg, svg } = morning(main?.look, dark, { time, hold })
    return { color, bg, src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) }
  }, [main?.look, dark, time, hold])
  const [dialog, setDialog] = useState<'customize' | 'generate' | Entry | null>(null)
  /** The menu of one of today's automations, where it was opened. */
  const [menu, setMenu] = useState<{ x: number; y: number; automation: Automation } | null>(null)
  const closeMenu = useRef(() => setMenu(null)).current
  const openMenu = (e: ReactMouseEvent<HTMLElement>, automation: Automation) => {
    e.preventDefault()
    // From the keyboard (the menu key, or Shift+F10) there is no pointer: it opens under the row.
    const box = e.currentTarget.getBoundingClientRect()
    setMenu(e.clientX || e.clientY ? { x: e.clientX, y: e.clientY, automation } : { x: box.left + 24, y: box.bottom, automation })
  }
  // No longer listed while its menu is open (it ran, or was deleted): the menu goes with it.
  if (menu && !runs.some((r) => r.automation.id === menu.automation.id)) setMenu(null)
  const [filter, setFilter] = useState<Filter>()
  const close = () => setDialog(null)
  const generate = () => view.needsConsent ? setDialog('generate') : void view.generate()
  const dayRow = (entry: Entry, index: number) => {
    const { title, bot, detail, event, time, end, ticket } = entry
    const action = () => {
      if (bot) openChat(bot.id, entry.threadId, entry.item)
      else if (ticket && !entry.ask) void view.complete(entry)
      else setDialog(entry)
    }
    return <button key={index} className={'today-entry' + (entry.past ? ' past' : '')} onClick={action}
      aria-label={[ticket ? words.complete : '', title, detail].filter(Boolean).join(' · ')}
      disabled={!!ticket && (!view.connected || !!view.completing)}>
      {event ? <time style={{ borderColor: entry.color }}>{time || words.allDay}<small>{end}</small></time>
        : bot ? <FaceHead bot={bot} size={26} /> : <span className={ticket ? 'today-box' : 'muted'}>{ticket ? '' : '–'}</span>}
      <span className="grow">{title}<small className={entry.late ? 'danger' : ''}>{detail}</small></span>
      {bot && event && <FaceHead bot={bot} size={24} />}
      {!ticket && <Icon name="chevron" size={13} />}
    </button>
  }
  return <div className="parts">
    <header>
      <button className="icon menu" aria-label={t('Menu')} onClick={openNav}><Icon name="menu" size={18} /></button>
      {filter && <button className="ghost" onClick={() => setFilter(undefined)}><Icon name="back" />{t('Today')}</button>}
      <div className="heading"><span className="title">{filter ? model.title : t('Today')}</span></div>
      {supported && main && <button className="ghost" onClick={() => setDialog('customize')}><Icon name="sliders" />{words.customize}</button>}
    </header>
    <div key={filter ?? 'brief'} className="scroller today">
      <div className="column">
        {filter ? <>
          <div className="today-picks">{filters.map(([id,label]) => <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}</div>
          {filter !== 'tasks' && <section><div className="today-label">{words.events} · {model.events.length}</div>{model.events.map(dayRow)}</section>}
          {filter !== 'events' && <section><div className="today-label">{words.tasks} · {model.tasks.length}</div>{model.tasks.map(dayRow)}</section>}
        </> : <>
          <div className="today-art" style={{ backgroundColor: art.bg, color: art.color }}>
            <img src={art.src} alt="" />
            <div className="today-hello"><div>{date}</div><h1>{hello}</h1></div>
          </div>
          <WaitingBots waiting={view.waiting} openChat={openChat} />
          {model.hasDay && <section className="today-day">
            <button className="today-open" onClick={() => setFilter('all')}><strong>{model.title}</strong><span>{model.counts}</span><Icon name="chevron" size={14} /></button>
            {model.nowLine && <div className="today-now">{model.clock}</div>}
            {model.preview.map(dayRow)}
          </section>}
        </>}
        {filter !== 'events' && !!model.carry.length && <section><div className="today-label">{words.today}</div>{model.carry.map(dayRow)}</section>}
        {view.unavailable && <div className="today-summary" role="status">{words.unavailable}<button onClick={view.reload}>{words.update}</button></div>}
        {note && <div role="status" className="muted">{note}</div>}
        {!filter && <>
          {(view.stamped || view.canGenerate) && <div className="today-summary">
            <span>{view.stamped && words.schedule + ' · ' + view.stamped}</span>
            {view.canGenerate && <button onClick={generate}><Icon name="reload" size={15} />{view.stamped ? words.update : words.generate}</button>}
          </div>}
          {!view.waiting.length && !sections.length && !model.hasDay && !runs.length && !note && !view.unavailable && <div className="muted">{words.empty}</div>}
          {sections.map(({ title, points, more }) => <section key={title}>
            <div className="today-label">{title}{more && <button onClick={() => view.setExpanded(!view.expanded)}>{more}</button>}</div>
            {points.map(({ bot, threadId, item, text, action, answered }, i) => (
              <button key={threadId + ':' + i} className={'today-update' + (answered ? ' past' : '')} title={bot.name}
                onClick={() => openChat(bot.id, threadId, item)}>
                <FaceHead bot={bot} size={31} />
                <span className="grow">{answered && '✓ '}{text}</span>
                {action && <span className="today-action">{action} <Icon name="arrow" size={14} /></span>}
              </button>
            ))}
          </section>)}
          {!!runs.length && <section>
            <div className="today-label">{words.automate}<button onClick={() => openAutomations()}>{tx('every automation', 'All')}</button></div>
            {runs.map(({ bot, automation, trouble, when }) => (
              <button key={automation.id} className="today-run" onClick={() => openAutomations(automation.id)} onContextMenu={(e) => openMenu(e, automation)}>
                <span className={trouble ? 'danger' : 'muted'}>{when}</span><FaceHead bot={bot} size={26} />
                <span className="grow">{automation.title} <span className="muted"> · {bot.name}</span></span><Icon name="arrow" size={14} />
              </button>
            ))}
          </section>}
        </>}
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

/**
 * The bots that wait for their owner, first on Today, as the iPhone shows them: what each waits
 * for, in its own few words, and a yes right there when that is all it waits for (not a question of
 * the service's own, which has more answers than yes). Nothing when none waits. They are left out
 * of the summary's Needs you (useBriefing), so nothing is said twice.
 */
function WaitingBots({ waiting, openChat }: { waiting: Waiting[]; openChat: Props['openChat'] }) {
  if (!waiting.length) return null
  return (
    <section className="today-waiting" aria-label={t('Waiting for you')}>
      {waiting.map((w) => <WaitingCard key={w.bot.id} waiting={w} open={() => openChat(w.bot.id, w.thread.id, w.item)} />)}
    </section>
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
 * The menu of one of today's automations: the bots' menu (Sidebar.tsx), with what fits here. Left
 * out of Today, an automation still runs: it is only not listed here or on the phone.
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
