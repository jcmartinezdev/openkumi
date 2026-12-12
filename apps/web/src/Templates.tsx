import { useState } from 'react'
import type { Bot, Superpower } from '@openkumi/shared'
import { choicesFor, membersOf, packs, starterById, templateById, templates, type Starter, type TemplateRequest } from '@openkumi/shared/templates'
import { DAY_NAMES } from '@openkumi/client/automations'
import { shortStanding } from '@openkumi/client/superpowers'
import { useShowing } from './Switcher'
import { botById } from '@openkumi/client/bots'
import { t } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { Mascot } from './Mascot'
import { Dialog } from './Modals'
import { ActivatePopup, Tile, useCheck } from './Superpowers'
import { api, navigate, stateNow, useStore, useSuperpowers } from './store'
import { botInput, draftsFor, resumeDraft, saveDraft, startDraft, suggestions, type Draft, type Entry } from './templateDraft'
import './templates.css'

function Artwork({ item }: { item: Starter }) {
  return <span className="starter-art" style={{ backgroundColor: 'color' in item ? item.color : item.id === 'workday' ? '#bcbaff' : '#81e3c2' }}>
    {membersOf(item).map(({ id, look, emoji }) => <Mascot key={id} look={look} emoji={emoji} />)}
  </span>
}

function Choices({ entry, update }: { entry: Entry; update: (patch: Partial<Entry>) => void }) {
  const options = Object.entries(choicesFor(entry.id))
  if (!options.length) return null
  return <>
    <label>
      {entry.id === 'chef' ? t('Shopping list') : t('Preferred access in T3 Code')}
      <select value={entry.choice} onChange={(e) => update({ choice: e.target.value })}>
        {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
    {entry.id === 'coder' && <p>{t('Confirm this choice in T3 Code when you pair. Only Supervised lets Coder send work to an agent.')}</p>}
  </>
}

interface Props {
  database: string
  request?: TemplateRequest
  close: () => void
  blank: () => void
}

export function Templates({ database, request, close, blank }: Props) {
  const showing = useShowing()
  const statuses = useStore((s) => s.superpowerStatus)
  const bots = useStore((s) => s.bots)
  const connected = useStore((s) => s.connected)
  const { superpowers, loaded } = useSuperpowers()
  const saved = draftsFor(database)
  const begin = (r: TemplateRequest) => {
    const previous = saved.find((d) => d.id === r.id)
    return previous ? resumeDraft(previous, r, bots) : startDraft(r, bots)
  }
  const [draft, setDraft] = useState<Draft | undefined>(() => request && begin(request))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [activation, setActivation] = useState<{ bot: Bot; power: Superpower }>()
  useCheck(draft?.stage === 'connect' ? draft.entries.flatMap((e) => {
    const target = botById(bots, e.made?.id)
    return target && target.createdAt === e.made?.createdAt && target.superpowers.length ? [target.id] : []
  }) : [])
  const [selected, setSelected] = useState('')
  const [copies, setCopies] = useState(false)
  const open = (id: string) => {
    close()
    navigate(id)
  }

  if (!draft) {
    const card = (item: Starter) => (
      <button key={item.id} className="starter-card" onClick={() => setDraft(begin(item))}>
        <Artwork item={item} />
        <strong>{item.name}</strong>
        <span>{saved.some((d) => d.id === item.id) ? t('Finish setup') : item.line}</span>
      </button>
    )
    return <Dialog wide title={t('Bot templates')} close={close}>
      <div className="form starters">
        <div className="starter-grid">{templates.map(card)}</div>
        <h3>{t('Starter packs')}</h3>
        <div className="starter-grid packs">{packs.map(card)}</div>
        <div className="actions"><button onClick={blank}><Icon name="plus" />{t('Start from scratch')}</button></div>
      </div>
    </Dialog>
  }

  // The sign-in dialog takes the place of this one, so only one dialog handles Escape and focus.
  if (activation) return <ActivatePopup {...activation} mode={activation.bot.superpowers.includes(activation.power.id) ? 'again' : 'activate'} close={() => setActivation(undefined)} />

  const { entries, stage, id } = draft
  const item = starterById(id)!
  const included = entries.filter((entry) => entry.include)
  const started = included.some((entry) => entry.made)
  const existing = (entry: Entry) => bots.find((bot) => bot.templateId === entry.id)
  const made = (entry: Entry) => {
    const bot = botById(bots, entry.made?.id)
    return bot && bot.createdAt === entry.made?.createdAt ? bot : undefined
  }
  const current = included.find((entry) => entry.id === selected) ?? included[0]
  const bot = current && made(current)
  const patch = (entry: Entry, changes: Partial<Entry>) => setDraft({ ...draft, entries: entries.map((e) => e === entry ? { ...e, ...changes } : e) })
  const advance = (stage: Draft['stage']) => setDraft({ ...draft, stage })
  const later = () => {
    if (saveDraft(database, id, draft)) close()
    else setError(t('Could not save this setup on this computer.'))
  }
  const discard = () => {
    saveDraft(database, id)
    close()
  }
  const create = async () => {
    setBusy(true)
    setError('')
    let progress = draft
    try {
      // Checkpoint each member independently. Retrying a partially created pack skips those bots.
      for (const entry of included) {
        if (entry.made) continue
        if (stateNow().database !== database) return
        const { id: botId, createdAt } = await api<Bot>('POST', '/api/bots', botInput(entry))
        progress = { ...progress, entries: progress.entries.map((e) => e.id === entry.id ? { ...e, made: { id: botId, createdAt } } : e) }
        saveDraft(database, id, progress)
        setDraft(progress)
      }
      if (stateNow().database !== database) return
      navigate(progress.entries.find((e) => e.include)!.made!.id)
      progress = { ...progress, stage: 'connect' }
      saveDraft(database, id, progress)
      setDraft(progress)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const valid = included.length > 0 && included.every((e) => e.name.trim() && e.purpose.trim())
  const only = entries.length === 1 && existing(entries[0])
  const duplicate = only && !copies && !started
  const leave = () => {
    if (busy) return
    if (stage === 'connect' && bot) discard()
    else if (stage === 'preview' && !started) close()
    else later()
  }
  const title = stage === 'preview' ? item.name : stage === 'customize' ? t('Make it yours') : stage === 'review' ? t('Review') : t('Finish setup')
  return (
    <Dialog key={stage} wide title={title} close={leave}>
      <div className="form starters">
        {stage !== 'connect' && <small className="starter-place"><Icon name="monitor" size={14} />{showing.name} · {showing.where}</small>}
        {stage === 'preview' && <>
          <div className="starter-cover"><Artwork item={item} /><p>{item.line}</p></div>
          {duplicate && only ? <>
            <h3>{t('{name} is already here.', { name: only.name })}</h3>
            <div className="actions">
              <button onClick={() => setCopies(true)}>{t('Make another copy')}</button>
              <button className="primary" onClick={() => open(only.id)}>{t('Open chat')}</button>
            </div>
          </> : entries.map((entry) => {
            const template = templateById(entry.id)!
            const previous = existing(entry)
            return <div key={entry.id} className="starter-section">
              {entries.length > 1 && <div className="actions">
                <label className="ch-check grow"><input type="checkbox" disabled={!!entry.made} checked={entry.include} onChange={(e) => patch(entry, { include: e.target.checked })} />{template.name}</label>
                {previous && <button className="ghost" onClick={() => open(previous.id)}>{t('Open {name}', { name: previous.name })}</button>}
              </div>}
              <p>{template.prompts[0].text}</p>
              <div className="starter-tags">
                {suggestions(entry).map((key) => {
                  const power = superpowers.find((p) => p.id === key)
                  return <span key={key}>{power ? <><Tile power={power} size="row" />{power.name}</> : key}</span>
                })}
                <span><Icon name="clock" size={14} />{template.routine.title}</span>
              </div>
            </div>
          })}
          {!duplicate && <p>{t('Connections and automations are optional. You choose them after creating the bot.')}</p>}
        </>}

        {stage === 'customize' && included.filter((entry) => !entry.made).map((entry) => (
          <section key={entry.id} className="starter-section">
            <div className="starter-name">
              <Artwork item={templateById(entry.id)!} />
              <label>{t('Name')}<input maxLength={80} value={entry.name} onChange={(e) => patch(entry, { name: e.target.value })} /></label>
            </div>
            <label>{t('Instructions')}<textarea rows={5} value={entry.purpose} maxLength={7700} onChange={(e) => patch(entry, { purpose: e.target.value })} /></label>
            <Choices entry={entry} update={(change) => patch(entry, change)} />
          </section>
        ))}

        {stage === 'review' && <>
          {included.map((entry) => <section key={entry.id} className="starter-section">
            <h3>{entry.name} {entry.made && <Icon name="check" />}</h3>
            <p className="starter-purpose">{botInput(entry).purpose}</p>
            <small>{t('Suggested superpowers')} · {suggestions(entry).map((key) => superpowers.find((p) => p.id === key)?.name ?? key).join(', ')}</small>
          </section>)}
          <p>{t('No accounts will be connected and no schedules will start.')}</p>
        </>}

        {stage === 'connect' && current && <>
          {included.length > 1 && <div className="actions">{included.map((entry) =>
            <button key={entry.id} aria-pressed={entry === current} onClick={() => setSelected(entry.id)}>{entry.name}</button>)}</div>}
          {bot ? <>
            <h3>{t('{name} is now in your sidebar.', { name: bot.name })}</h3>
            <p>{t('Skip any connection and add it later under Superpowers in the bot’s settings.')}</p>
            <h3>{t('Suggested superpowers')}</h3>
            {current.id === 'coder' && <p>{t('Preferred access in T3 Code')} · {choicesFor('coder')[current.choice]}. {t('Confirm this choice in T3 Code when you pair. Only Supervised lets Coder send work to an agent.')}</p>}
            {suggestions(current).map((key) => {
              const power = superpowers.find((p) => p.id === key)
              if (!power) return <p key={key}>{key} · {loaded ? t('Unavailable') : '…'}</p>
              const status = statuses[bot.id]?.[key]
              const active = bot.superpowers.includes(key)
              const standing = shortStanding(power, status)
              return <div key={key} className="starter-power">
                <Tile power={power} />
                <div className="grow">
                  <strong>{power.name}</strong>
                  <p>{power.tagline}</p>
                  <details><summary>{t('What it can do')}</summary><ul>{power.can.map((line) => <li key={line}>{line}</li>)}</ul></details>
                </div>
                {active && status?.state !== 'needs-login' ? <span className={standing.tone === 'ok' ? 'pill good' : 'pill'}>{standing.words}</span>
                  : <button disabled={!connected} onClick={() => setActivation({ bot, power })}>{active ? t('Sign in again') : t('Review access')}</button>}
              </div>
            })}
            <Schedule key={bot.id} bot={bot} entry={current} database={database} change={(schedule) => patch(current, { schedule })} />
          </> : <p>{t('Waiting for this bot. If it was deleted, discard setup and start again.')}</p>}
        </>}

        {error && <div role="alert" className="notice error">{error}</div>}
        <div className="actions">
          {stage === 'preview' && <button className="ghost" onClick={() => { setDraft(undefined); setCopies(false) }}>{t('All templates')}</button>}
          {stage === 'customize' && <button onClick={() => advance('preview')}>{t('Back')}</button>}
          {stage === 'review' && !started && <button onClick={() => advance('customize')}>{t('Back')}</button>}
          {(stage !== 'connect' || !bot) && saved.some((d) => d.id === id) && <button className="ghost" disabled={busy} onClick={discard}>{t('Discard setup')}</button>}
          <span className="grow" />
          {!duplicate && <>
            <button className="ghost" disabled={busy} onClick={later}>{t('Finish later')}</button>
            {stage === 'preview' && <button className="primary" disabled={!included.length} onClick={() => advance(included.every((e) => e.made) ? 'connect' : 'customize')}>{t('Set up')}</button>}
            {stage === 'customize' && <button className="primary" disabled={!valid} onClick={() => advance('review')}>{t('Review')}</button>}
            {stage === 'review' && <button className="primary" disabled={busy || !valid || !connected} onClick={create}>{included.length > 1 ? t('Create bots') : t('Create bot')}</button>}
            {stage === 'connect' && bot && <button className="primary" onClick={() => { discard(); navigate(bot.id) }}>{t('Open chat')}</button>}
          </>}
        </div>
      </div>
    </Dialog>
  )
}

function Schedule({ bot, entry, database, change }: {
  bot: Bot
  entry: Entry
  database: string
  change: (schedule: Entry['schedule']) => void
}) {
  const { routine } = templateById(entry.id)!
  const zone = useStore((s) => s.about.timeZone)
  const connected = useStore((s) => s.connected)
  const existing = useStore((s) => s.automations.find((a) => a.botId === bot.id && a.title === routine.title))
  const fields = entry.schedule ?? { time: routine.time, days: routine.days.join(','), prompt: routine.prompt }
  const { time, days, prompt } = fields
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const status = useStore((s) => routine.needs ? s.superpowerStatus[bot.id]?.[routine.needs] : undefined)
  const missing = !!routine.needs && (!bot.superpowers.includes(routine.needs) || status?.state !== 'connected')
  const schedule = async () => {
    if (database !== stateNow().database || missing || existing) return
    setBusy(true)
    setError('')
    try {
      await api('POST', '/api/automations', {
        botId: bot.id, title: routine.title, prompt: prompt.trim(), enabled: true,
        trigger: { kind: 'time', schedule: { type: 'daily', time, days: days ? days.split(',').map(Number) : [] } },
      })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return <section className="starter-section">
    <h3>{t('Optional automation')}</h3>
    {existing ? <p><Icon name="check" size={14} /> {existing.title} · {t('Automations')}</p> : <details open={!!entry.schedule}>
      <summary>{routine.title}</summary>
      <div className="starter-section">
        <div className="actions">
          <label className="grow">{t('Repeat')}
            <select value={days} onChange={(e) => change({ ...fields, days: e.target.value })}>
              <option value="">{t('Every day')}</option>
              <option value="1,2,3,4,5">{t('Weekdays')}</option>
              {DAY_NAMES.map((day, i) => <option key={i} value={i}>{day}</option>)}
            </select>
          </label>
          <label className="grow">{zone}<input type="time" aria-label={t('Time')} value={time} onChange={(e) => change({ ...fields, time: e.target.value })} /></label>
        </div>
        <label>{t('Prompt')}<textarea rows={3} value={prompt} onChange={(e) => change({ ...fields, prompt: e.target.value })} /></label>
        {missing && <p>{t('Connect {app} first.', { app: routine.needs === 'gmail' ? 'Gmail' : 'T3 Code' })}</p>}
        {error && <div role="alert" className="notice error">{error}</div>}
        <button disabled={!connected || busy || missing || !time || !prompt.trim()} onClick={schedule}>{t('Enable automation')}</button>
      </div>
    </details>}
  </section>
}
