import { useMemo, useState } from 'react'
import { type Briefing, type Entry, type Filter, filters, sourceLabel, repeats, topics, useBriefing, useBriefingForm, words } from '@openkumi/client/briefing'
import { t } from '@openkumi/client/i18n'
import { morning } from '@openkumi/client/morning'
import { Icon } from './Icon'
import { FaceHead } from './Mascot'
import { Dialog } from './Modals'
import { useAppearance } from './prefs'
import { Switch } from './settingsUi'
import { openAutomations, useStore } from './store'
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
          {!sections.length && !model.hasDay && !runs.length && !note && !view.unavailable && <div className="muted">{words.empty}</div>}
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
            <div className="today-label">{words.automate}</div>
            {runs.map(({ bot, automation, trouble, when }) => (
              <button key={automation.id} className="today-run" onClick={() => openAutomations(automation.id)}>
                <span className={trouble ? 'danger' : 'muted'}>{when}</span><FaceHead bot={bot} size={26} />
                <span className="grow">{automation.title} <span className="muted"> · {bot.name}</span></span><Icon name="arrow" size={14} />
              </button>
            ))}
          </section>}
        </>}
      </div>
    </div>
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
