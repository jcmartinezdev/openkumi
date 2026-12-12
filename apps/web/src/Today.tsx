import { useMemo, useState } from 'react'
import { momentFromToday } from '@openkumi/client/automations'
import { type Briefing, type Reader, repeats, topics, useBriefing, useBriefingForm, useReading, words } from '@openkumi/client/briefing'
import { locale, t } from '@openkumi/client/i18n'
import { morning } from '@openkumi/client/morning'
import { Icon } from './Icon'
import { FaceHead } from './Mascot'
import { Dialog } from './Modals'
import { useAppearance } from './prefs'
import { Switch } from './settingsUi'
import { openAutomations, useStore } from './store'
import { useInFront } from './useInFront'

const voice = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
const reader: Reader = {
  get: async (key) => localStorage.getItem(key),
  put: async (key, value) => localStorage.setItem(key, value),
  speak(text, end) {
    const line = new SpeechSynthesisUtterance(text)
    line.lang = locale('en-US') ?? 'en-US'
    line.onend = () => end()
    line.onerror = () => end(true)
    window.speechSynthesis.speak(line)
    return () => {
      line.onend = line.onerror = null
      window.speechSynthesis.cancel()
    }
  },
}

interface Props {
  openNav: () => void
  covered: boolean
  openChat: (botId: string, threadId?: string, item?: number) => void
}

export function Today({ openNav, covered, openChat }: Props) {
  const view = useBriefing()
  const { main, hello, date, rows, runs, lead, now, summary, note, supported, canGenerate } = view
  const dark = useAppearance() === 'dark'
  const art = useMemo(() => {
    const { color, bg, svg } = morning(main?.look, dark)
    return { color, bg, src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) }
  }, [main?.look, dark])
  const [dialog, setDialog] = useState<'customize' | 'generate' | null>(null)
  const visible = useInFront()
  const reading = useReading(reader, view.speech, voice && visible && !covered && !dialog)
  const close = () => setDialog(null)
  return (
    <div className="parts">
      <header>
        <button className="icon menu" aria-label={t('Menu')} onClick={openNav}><Icon name="menu" size={18} /></button>
        <div className="heading"><span className="title">{t('Today')}</span></div>
        {supported && main && <button className="ghost" onClick={() => setDialog('customize')}><Icon name="sliders" />{words.customize}</button>}
      </header>
      <div className="scroller today">
        <div className="column">
          <div className="today-label"><Icon name="sun" size={17} />{words.title}</div>
          <div className="today-art" style={{ backgroundColor: art.bg, color: art.color }}>
            <img src={art.src} alt="" />
            <div className="today-hello">
              <div>{date}</div>
              <h1>{hello}</h1>
              {voice && <button disabled={!reading.ready} onClick={reading.toggle}><Icon name={reading.playing ? 'stop' : 'play'} size={15} />{reading.playing ? words.stop : words.listen}</button>}
            </div>
          </div>
          {reading.error && <div role="alert" className="danger">{words.speechError}</div>}
          <div className="today-intro">
            <div className="today-lead">{lead}</div>
            {summary?.text && <div className="today-links">
              <span>{words.schedule} · {momentFromToday(summary.at, now)}</span>
              {summary.sources.map(({ botId, threadId, item }) => (
                <button key={threadId} onClick={() => openChat(botId, threadId, item)}>{view.listed.find((b) => b.id === botId)?.name}<Icon name="external" size={12} /></button>
              ))}
            </div>}
            {note && <div role="status" className="muted">{note}</div>}
          </div>
          {!!rows.length && <section>
            <div className="today-label">{words.live}</div>
            {rows.map(({ bot, threadId, item, at, kind, action, text }) => (
              <div className="today-update" key={threadId}>
                <FaceHead bot={bot} size={32} />
                <div>
                  <div className="today-by">
                    <button onClick={() => openChat(bot.id, threadId, item)}>{bot.name}<Icon name="external" size={12} /></button>
                    {kind === 'new' && <span className="dot new" />}
                    <span>{momentFromToday(at, now)}</span>
                  </div>
                  <div className="today-preview">{text}</div>
                </div>
                <button className={kind === 'needs' ? 'primary' : ''} onClick={() => openChat(bot.id, threadId, item)}>{action}</button>
              </div>
            ))}
          </section>}
          {!!runs.length && <section>
            <div className="today-label">{t('Automations')}</div>
            {runs.map(({ bot, automation, trouble, when }) => (
              <button key={automation.id} className="today-run" onClick={() => openAutomations(automation.id)}>
                <Icon name="clock" /><span className="grow">{automation.title} <span className="muted"> · {bot.name}</span></span>
                <span className={trouble ? 'danger' : 'muted'}>{when}</span><Icon name="arrow" size={14} />
              </button>
            ))}
          </section>}
          {main && <div className="actions">
            {canGenerate && <button onClick={() => setDialog('generate')}><Icon name="sun" />{words.generate}</button>}
            <button className="ghost" onClick={() => openChat(main.id)}>{t('Message {name}', { name: main.name })}<Icon name="arrow" size={15} /></button>
          </div>}
        </div>
      </div>
      {dialog === 'customize' && <Customize view={view} reading={reading} close={close} />}
      {dialog === 'generate' && main && <Dialog title={words.schedule} close={close}>
        <div className="form">
          <div>{words.disclose(main.name)}</div>
          <div className="actions">
            <button className="primary" disabled={!canGenerate} onClick={() => { close(); void view.generate() }}>{words.generate}</button>
            <button onClick={close}>{t('Cancel')}</button>
          </div>
        </div>
      </Dialog>}
    </div>
  )
}

function Customize({ view, reading, close }: { view: Briefing; reading: ReturnType<typeof useReading>; close: () => void }) {
  const { draft, change, bot, topic, picked, valid, busy, error, save } = useBriefingForm(view.plan, view.listed)
  const zone = useStore((s) => s.about.timeZone)
  const [spoken, setSpoken] = useState<boolean>()
  return (
    <Dialog title={words.customize} close={close}>
      <div className="form today-form">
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
        {view.main && <div className="muted">{words.disclose(view.main.name)}</div>}
        {view.summary?.text && <div className="muted">{words.clears}</div>}
        {voice && <div className="today-spoken">
          <div className="grow"><strong>{words.spoken}</strong><div className="muted">{words.automatic}</div></div>
          <Switch label={words.spoken} checked={spoken ?? !!reading.auto} disabled={reading.auto === undefined} onChange={setSpoken} />
        </div>}
        {(error || !valid) && <div role="alert" className="danger">{error || words.select}</div>}
        <div className="actions">
          <button className="primary" disabled={!valid || busy || !view.connected} onClick={() => void save(() => {
            if (spoken !== undefined && spoken !== reading.auto) reading.automatic(spoken)
            close()
          })}>{t('Save')}</button>
          <button onClick={close}>{t('Cancel')}</button>
        </div>
      </div>
    </Dialog>
  )
}
