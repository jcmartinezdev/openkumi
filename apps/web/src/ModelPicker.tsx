// Choosing what a bot runs on, from the composer. Every provider the environment has is down the
// side and the models of the one picked are beside it, by the names and versions the provider gives
// them and with what each is for. The bot's own model opens up to show its reasoning levels, as on
// the phone. Typing searches the models of every provider, and picking a model of another provider
// moves the bot to that provider. A click keeps the picker open, so a model and its reasoning can be
// picked in one go; Enter and Command (Control elsewhere) with a number pick and close it.
//
// An automation's page uses the same picker for what its runs work on (`own`). Nothing about the
// bot changes there: what is picked goes to the page, for its Save, and the first choice is to
// run on whatever the bot runs on. Away from the composer, the popup opens below its button.
import { Fragment, useEffect, useRef, useState } from 'react'
import type { Bot, Effort, ModelInfo, RunsOn } from '@openkumi/shared'
import { Icon } from './Icon'
import { t } from '@openkumi/client/i18n'
import { type Choice, EFFORT_LABEL, choicesOf, effortsOf, loadModels, modelOf, switchTo, useModelLists } from '@openkumi/client/models'
import { setPrefs, usePrefs } from './prefs'
import { ProviderIcon } from './ProviderIcon'
import { api, openSettings, useStore } from './store'

/** Shortcuts are shown, and read, the way this kind of computer writes them. */
const mac = navigator.platform.startsWith('Mac')

/** What an automation's runs work on, chosen with the picker: null is what its bot runs on. */
interface Own {
  value: RunsOn | null
  onChange: (value: RunsOn | null) => void
}

/** `opened` opens the picker each time it goes up (the window's search asks for it). */
export function ModelPicker({ bot: stored, own, opened = 0 }: { bot: Bot; own?: Own; opened?: number }) {
  // Only providers that are on are offered: found, and not switched off in Settings. The one the bot
  // is on stays when it was not found, so that it says what is the matter with it.
  const providers = useStore((s) => s.providers).filter((p) => p.enabled !== false || (!p.connected && (p.id === stored.provider || p.id === own?.value?.provider)))
  const favorites = usePrefs().favoriteModels
  const [open, setOpen] = useState(false)
  // Only when it goes up: a picker that comes back (after dictation, say) does not open by itself.
  const asked = useRef(opened)
  useEffect(() => void (opened !== asked.current && ((asked.current = opened), setOpen(true))), [opened])
  /** An automation that runs on what its bot runs on: no model in the list is its own. */
  const follows = !!own && !own.value
  const [chosenTab, setTab] = useState<string>(own?.value?.provider ?? stored.provider)
  const [query, setQuery] = useState('')
  /** The row lit by the arrow keys or the pointer. Null until one of them is used: then the bot's own model is lit. */
  const [active, setActive] = useState<number | null>(null)
  const [more, setMore] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  /** Where the pointer last was. A list that changes under a pointer at rest must not take the lit row from the keyboard. */
  const pointer = useRef('')
  /** What was just picked, shown at once instead of when the server has said so. */
  const [picked, setPicked] = useState<Partial<Bot> | null>(null)
  // The server's word replaces what was shown in the meantime.
  useEffect(() => setPicked(null), [stored])
  // A model picked for an automation that followed its bot starts at that model's own level of reasoning, not the bot's.
  const bot: Bot = own ? { ...stored, ...(own.value ?? { effort: '' }) } : { ...stored, ...picked }

  // A provider that is no longer listed (it was switched off, or the bot left it) gives way to the first that is.
  const tab = chosenTab === 'favorites' || providers.some((p) => p.id === chosenTab) ? chosenTab : (providers[0]?.id ?? '')
  const current = providers.find((p) => p.id === bot.provider)
  const ready = providers.filter((p) => p.connected)
  // Closed, only the bot's own provider is needed (for the button). Open, all of them.
  const lists = useModelLists(open ? ready.map((p) => p.id) : current?.connected ? [current.id] : [])
  const all = ready.flatMap((p) => choicesOf(p, lists.get(p.id) ?? [], bot))
  // A provider's first model is kept as "" when it is picked here; a bot that named it for an automation keeps it by its id.
  const isCurrent = (c: Choice) => !follows && c.provider.id === bot.provider && (c.model === bot.model || (c.isDefault && c.info.id === bot.model))
  const chosen = all.find(isCurrent)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const searching = words.length > 0
  const inTab = all.filter((c) => (tab === 'favorites' ? favorites.includes(c.key) : c.provider.id === tab))
  // Earlier models stay folded away until asked for, except the one the bot is on.
  const folded = tab === 'favorites' || more ? [] : inTab.filter((c) => c.info.older && !isCurrent(c))
  const shown = searching ? all.filter((c) => words.every((word) => `${c.info.name} ${c.info.id} ${c.provider.name}`.toLowerCase().includes(word))) : inTab.filter((c) => !folded.includes(c))
  const viewed = providers.find((p) => p.id === tab)
  // The row that is lit: the one last pointed at, kept inside the list as it is now, else the bot's own model.
  // While an automation follows its bot no model is its own, so none is lit, and Enter picks nothing.
  const lit = active === null ? (follows ? -1 : Math.max(0, shown.findIndex(isCurrent))) : Math.min(active, shown.length - 1)
  /** Shows other models. Whatever was lit belonged to the list that is being left. */
  const show = (change: () => void) => (change(), setActive(null), search.current?.focus())

  const save = (patch: Partial<Bot>) => {
    if (own) return own.onChange({ provider: bot.provider, model: bot.model, effort: bot.effort, ...patch })
    setPicked((before) => ({ ...before, ...patch }))
    api('PATCH', `/api/bots/${bot.id}`, patch).catch((e) => (setPicked(null), alert(e.message)))
  }
  /** Puts the bot on a model. The keyboard's pick is final and closes the picker; a click leaves it open for the reasoning. */
  const choose = (choice: Choice, close: boolean) => {
    if (close) setOpen(false)
    if (!isCurrent(choice)) save(switchTo(bot, choice))
  }
  const star = (choice: Choice) => setPrefs({ favoriteModels: favorites.includes(choice.key) ? favorites.filter((k) => k !== choice.key) : [...favorites, choice.key] })

  useEffect(() => {
    if (!open) return
    // Starts on the bot's own provider, with the models asked for afresh: one may have been added since.
    setTab(bot.provider)
    if (own) root.current?.querySelector('.model-pop')?.scrollIntoView({ block: 'nearest' })
    setQuery('')
    setMore(false)
    setActive(null)
    for (const p of ready) void loadModels(p.id, true)
    search.current?.focus()
    const outside = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener('mousedown', outside)
    return () => window.removeEventListener('mousedown', outside)
  }, [open])
  useEffect(() => {
    // Braces matter: newer browsers return a promise from scrollIntoView, which is not an effect cleanup.
    root.current?.querySelector('.model-row.active')?.scrollIntoView({ block: 'nearest' })
  }, [lit, open])

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') return (e.stopPropagation(), setOpen(false))
    // Command (Control elsewhere) with a number takes the model in that place.
    if ((mac ? e.metaKey : e.ctrlKey) && /^[1-9]$/.test(e.key) && shown[Number(e.key) - 1]) return (e.preventDefault(), choose(shown[Number(e.key) - 1], true))
    // The arrows and Enter move through the list from the search box. On the reasoning levels they are the buttons' own.
    if (e.target !== search.current) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') (e.preventDefault(), setActive(lit < 0 ? (e.key === 'ArrowDown' ? 0 : Math.max(0, shown.length - 1)) : (shown.length ? lit + (e.key === 'ArrowDown' ? 1 : shown.length - 1) : 0) % Math.max(1, shown.length)))
    else if (e.key === 'Enter' && shown[lit]) (e.preventDefault(), choose(shown[lit], true))
  }

  // The button says what the bot runs on now, and how hard it is set to think when that was chosen.
  const name = follows ? t('Same as {name}', { name: stored.name }) : (chosen?.info.name ?? (bot.model || t('Default')))
  // What the bot itself runs on, for the choice that follows it.
  const botsOwn = modelOf(stored, lists.get(stored.provider) ?? [])
  const botsModel = botsOwn && botsOwn.name !== 'Default' ? botsOwn.name : stored.model || t('{provider} default', { provider: providers.find((p) => p.id === stored.provider)?.name ?? stored.provider })
  return (
    <div className={`model-picker ${own ? 'own' : ''}`} ref={root}>
      <button type="button" className="model-button" aria-label={t('Model')} aria-haspopup="dialog" aria-expanded={open} title={follows ? `${name} · ${botsModel}` : current ? `${current.name} · ${name}` : name} onClick={() => setOpen(!open)}>
        {current && <ProviderIcon provider={current} size={15} />}
        <span className="model-button-name">{name}</span>
        {!follows && bot.effort && <span className="model-button-effort">{t(EFFORT_LABEL[bot.effort])}</span>}
        <Icon name="chevron" size={11} />
      </button>
      {open && (
        <div className="model-pop" role="dialog" aria-label={t('Choose a model')} onKeyDown={onKey}>
          <div className="model-cols">
            <div className="model-rail" role="tablist" aria-label={t('Providers')} aria-orientation="vertical">
              <button role="tab" aria-selected={tab === 'favorites'} aria-label={t('Favorites')} title={t('Favorites')} className={`star ${tab === 'favorites' ? 'active' : ''}`} onClick={() => show(() => (setTab('favorites'), setQuery('')))}><Icon name="star" size={19} /></button>
              <hr />
              {providers.map((p) => (
                <button key={p.id} role="tab" aria-selected={tab === p.id} aria-label={p.name} title={p.connected ? p.name : `${p.name}: ${p.detail}`} className={`${tab === p.id && !searching ? 'active' : ''} ${p.connected ? '' : 'off'}`} onClick={() => show(() => (setTab(p.id), setQuery(''), setMore(false)))}>
                  <ProviderIcon provider={p} size={21} />
                </button>
              ))}
            </div>

            <div className="model-main">
              <label className="model-search">
                <Icon name="search" size={16} />
                <input ref={search} value={query} placeholder={t('Search models…')} aria-label={t('Search models')} spellCheck={false} onChange={(e) => show(() => setQuery(e.target.value))} />
              </label>
              <div className="model-list" role="listbox" aria-label={t('Models')}>
                {/* For an automation, the first choice is no model of its own. It is a button, so the keyboard reaches it with Tab. */}
                {own && !searching && (
                  <button type="button" role="option" aria-selected={follows} title={t('Runs on whatever {name} runs on at the time', { name: stored.name })} className="model-row model-same" onMouseDown={(e) => e.preventDefault()} onClick={() => own.onChange(null)}>
                    {current && <ProviderIcon provider={providers.find((p) => p.id === stored.provider) ?? current} size={18} />}
                    <span className="model-text">
                      <span className="model-line"><span className="model-name">{t('Same as {name}', { name: stored.name })}</span></span>
                      <span className="model-desc">{t('Follows {name}’s model: {model} now', { name: stored.name, model: botsModel })}</span>
                    </span>
                    {follows && <Icon name="check" size={16} />}
                  </button>
                )}
                {shown.map((choice, i) => (
                  <Fragment key={choice.key}>
                    <div
                      role="option"
                      aria-selected={isCurrent(choice)}
                      title={choice.info.description}
                      className={`model-row ${i === lit ? 'active' : ''}`}
                      onMouseMove={(e) => pointer.current !== `${e.clientX},${e.clientY}` && ((pointer.current = `${e.clientX},${e.clientY}`), setActive(i))}
                      // Typing goes on searching after a click.
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => choose(choice, false)}
                    >
                      <ProviderIcon provider={choice.provider} size={18} />
                      <span className="model-text">
                        <span className="model-line">
                          <span className="model-name">{choice.info.name}</span>
                          {choice.isDefault && choice.info.name !== 'Default' && <span className="model-tag">{t('Default')}</span>}
                          {(searching || tab === 'favorites') && <span className="model-of">{choice.provider.name}</span>}
                        </span>
                        {choice.info.description && <span className="model-desc">{choice.info.description}</span>}
                      </span>
                      {isCurrent(choice) && <Icon name="check" size={16} />}
                      <button
                        type="button"
                        className={`icon model-star ${favorites.includes(choice.key) ? 'on' : ''}`}
                        aria-label={favorites.includes(choice.key) ? t('Remove {name} from favorites', { name: choice.info.name }) : t('Add {name} to favorites', { name: choice.info.name })}
                        aria-pressed={favorites.includes(choice.key)}
                        onClick={(e) => (e.stopPropagation(), star(choice))}
                      >
                        <Icon name="star" size={14} />
                      </button>
                      {i < 9 && <kbd>{mac ? '⌘' : 'Ctrl '}{i + 1}</kbd>}
                    </div>
                    {/* The reasoning levels belong to the model, so they are shown with it. */}
                    {isCurrent(choice) && <Reasoning model={choice.info} effort={bot.effort} set={(effort) => save({ effort })} />}
                  </Fragment>
                ))}
                {!searching && (folded.length > 0 || (more && inTab.some((c) => c.info.older))) && (
                  <button type="button" className="model-more" onClick={() => show(() => setMore(!more))}>{more ? t('Show fewer') : t('Show more')}</button>
                )}
                {!shown.length && (
                  <div className="model-empty">
                    {searching ? t('No model matches.')
                      : tab === 'favorites' ? t('Star a model to keep it here.')
                      : !viewed?.connected ? (
                        <>
                          <p>{viewed?.hint ?? t('{name} is not connected.', { name: viewed?.name })}</p>
                          <button type="button" onClick={() => (setOpen(false), openSettings('providers', tab))}>{t('Open provider settings')}</button>
                        </>
                      )
                      : lists.has(tab) ? t('This provider lists no models.') : t('Loading models…')}
                  </div>
                )}
              </div>
            </div>
          </div>

          <footer className="model-foot">
            <span className="model-foot-status">
              {viewed ? <><ProviderIcon provider={viewed} size={14} />{viewed.name} · {viewed.detail}</> : tab === 'favorites' ? t('Your starred models') : null}
            </span>
            <button type="button" className="ghost" onClick={() => (setOpen(false), openSettings('providers', ...(viewed ? [viewed.id] : [])))}><Icon name="sliders" size={14} /> {t('Manage providers')}</button>
          </footer>
        </div>
      )}
    </div>
  )
}

/** The reasoning levels the bot's model takes, under it. Picking the one it uses by itself leaves the choice to the model. */
function Reasoning({ model, effort, set }: { model: ModelInfo; effort: Effort; set: (effort: Effort) => void }) {
  const levels = effortsOf(model)
  const usual = model.defaultEffort
  // With no level chosen the model uses its own; that is the one shown as picked, when it is known.
  const selected = effort || usual || ''
  if (!levels.length) return <p className="model-reasoning faint">{t('This model has no reasoning setting.')}</p>
  const level = (value: Effort, label: string) => (
    <button key={value || 'auto'} type="button" role="radio" aria-checked={selected === value} className={selected === value ? 'active' : ''} onClick={() => selected !== value && set(value === usual ? '' : value)}>
      {label}
    </button>
  )
  return (
    // Like a row, a click here leaves typing in the search box.
    <div className="model-reasoning" onMouseDown={(e) => e.preventDefault()}>
      <span className="model-reasoning-head">{t('Reasoning')}{usual ? ` · ${t('{level} by default', { level: t(EFFORT_LABEL[usual]) })}` : ''}</span>
      <div className="segmented" role="radiogroup" aria-label={t('Reasoning')}>
        {!usual && level('', t('Auto'))}
        {levels.map((value) => level(value, t(EFFORT_LABEL[value])))}
      </div>
    </div>
  )
}
