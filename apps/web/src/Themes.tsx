// The parts of Settings › Appearance about colours: light or dark, the theme, the person's own
// themes and the editor they are made in, and a conversation to see them in.
import { type CSSProperties, type KeyboardEvent, useId, useMemo, useState } from 'react'
import type { Bot, CustomTheme } from '@openkumi/shared'
import { BODY_COLORS, UNDECIDED, drawJelly } from '@openkumi/client/mascot'
import { DEFAULT_THEME, type Mode, PALETTES, type Palette, findPalette, newThemeId, paletteFrom, swatchColor, themeColors } from '@openkumi/client/themes'
import { t } from '@openkumi/client/i18n'
import { Dialog } from './Modals'
import { Icon } from './Icon'
import { BotHead } from './Mascot'
import { botTokens, tokens, useOwnThemes } from './paint'
import { FONTS, type Font, type Prefs, getPrefs, setPrefs, useAppearance, usePrefs } from './prefs'
import { api, useStore } from './store'

const MODES: Prefs['theme'][] = ['system', 'light', 'dark']
const MODE_NAMES = { system: t('System'), light: t('Light'), dark: t('Dark') }

/**
 * Arrow keys move the choice along a group of radio buttons, as a radio group's do, with
 * `tabStop` leaving one Tab stop in the group: put it on the group as onKeyDown.
 */
export function radioKeys(e: KeyboardEvent<HTMLElement>) {
  const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key]
  if (!step) return
  const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)')]
  const at = radios.indexOf(document.activeElement as HTMLElement)
  if (at < 0) return
  e.preventDefault()
  const next = radios[(at + step + radios.length) % radios.length]
  next.focus()
  next.click()
}

/** Tab reaches a radio group at the one picked, or at its first when none is. */
export const tabStop = (on: boolean, first: boolean, none = false) => (on || (first && none) ? 0 : -1)

/** The theme this window wears, drawn again when it changes. */
function useWorn(): Palette {
  const palette = usePrefs().palette
  const own = useOwnThemes()
  return useMemo(() => findPalette(palette, own), [palette, own])
}

/** A jelly drop in a theme's colour: its swatch. */
function Jelly({ color, size }: { color: string; size: number }) {
  const id = useId()
  const { viewBox, body } = drawJelly(color, { id: `jelly-${id.replace(/:/g, '')}` })
  return <svg className="jelly" width={size} height={size * 1.09} viewBox={viewBox} aria-hidden dangerouslySetInnerHTML={{ __html: body }} />
}

/** A little OpenKumi window in a theme's colours: bots down the side, a reply, a message of the owner's and the box to write in. */
function MiniWindow({ palette, mode }: { palette: Palette; mode: Mode }) {
  return (
    <div className="mini" style={tokens(themeColors(palette, mode))}>
      <div className="mini-side">
        {[BODY_COLORS.sky.hex, BODY_COLORS.grape.hex, BODY_COLORS.tangerine.hex].map((color, i) => (
          <div key={color} className={`mini-row ${i ? '' : 'on'}`}><i style={{ background: color }} /><b style={{ flexGrow: [1, 0.7, 0.85][i] }} /></div>
        ))}
      </div>
      <div className="mini-main">
        <div className="mini-msg"><i /><span><b /><b style={{ width: '70%' }} /></span></div>
        <div className="mini-bubble"><b /></div>
        <div className="mini-composer"><i /></div>
      </div>
    </div>
  )
}

/** System, light or dark, each as a little window in the theme worn; System both, split on a slant. */
export function ModePicker() {
  const prefs = usePrefs()
  const palette = useWorn()
  return (
    <div className="modes" role="radiogroup" aria-label={t('Light or dark')} onKeyDown={radioKeys}>
      {MODES.map((mode) => (
        <button key={mode} role="radio" aria-checked={prefs.theme === mode} tabIndex={tabStop(prefs.theme === mode, false)} className={`mode ${prefs.theme === mode ? 'on' : ''}`} onClick={() => setPrefs({ theme: mode })}>
          <span className={`mode-thumb ${mode === 'system' ? 'both' : ''}`}>
            {mode === 'system' ? (
              <>
                <MiniWindow palette={palette} mode="light" />
                <MiniWindow palette={palette} mode="dark" />
              </>
            ) : (
              <MiniWindow palette={palette} mode={mode} />
            )}
          </span>
          <span className="mode-label"><i className="radio" />{MODE_NAMES[mode]}</span>
        </button>
      ))}
    </div>
  )
}

/** What the editor starts from: a copy of a theme, or a new one. */
type Draft = Omit<CustomTheme, 'id'> & { id?: string }

const draftOf = (p: Palette, name: string): Draft => ({
  name,
  color: p.color,
  background: p.tint >= 0.025 ? 'more' : p.tint > 0 ? 'touch' : 'plain',
  buttons: p.plainButtons ? 'plain' : 'accent',
})

/** The built-in themes and the person's own, as tiles to pick from: each light and dark, with a jelly in its colour. */
export function ThemePicker({ edit }: { edit: (draft: Draft) => void }) {
  const own = useOwnThemes()
  const worn = useWorn()
  const tile = (p: Palette, mine?: CustomTheme) => (
    <div key={p.id} className="theme-cell">
      <button
        role="radio"
        aria-checked={worn.id === p.id}
        tabIndex={tabStop(worn.id === p.id, false)}
        className={`theme-tile ${worn.id === p.id ? 'on' : ''}`}
        onClick={() => setPrefs({ palette: p.id, ownPalette: mine ?? null })}
      >
        <span className="theme-swatch">
          {(['light', 'dark'] as const).map((mode) => (
            <span key={mode} className="theme-half" style={{ background: themeColors(p, mode).setPage }}><Jelly color={swatchColor(p, mode)} size={38} /></span>
          ))}
        </span>
        <span className="theme-name">
          <span>{p.name}</span>
          {worn.id === p.id && <span className="theme-tick"><Icon name="check" size={10} /></span>}
        </span>
      </button>
      <button
        className="icon theme-act"
        title={mine ? t('Change this theme') : t('Make a copy to change')}
        aria-label={mine ? t('Change {name}', { name: p.name }) : t('Make a copy of {name}', { name: p.name })}
        onClick={() => edit(mine ? { ...mine } : draftOf(p, t('{name} copy', { name: p.name })))}
      >
        <Icon name={mine ? 'compose' : 'copy'} size={13} />
      </button>
    </div>
  )
  return (
    <div className="themes" role="radiogroup" aria-label={t('Theme')} onKeyDown={radioKeys}>
      <div className="theme-grid">{PALETTES.map((p) => tile(p))}</div>
      {own.length > 0 && (
        <>
          <h4 className="theme-caption">{t('Yours')}</h4>
          <div className="theme-grid">{own.map((theme) => tile(paletteFrom(theme), theme))}</div>
        </>
      )}
    </div>
  )
}

/** A new theme to start the editor with. */
export const newDraft = (): Draft => ({ name: t('My theme'), color: BODY_COLORS.periwinkle.hex, background: 'touch', buttons: 'accent' })

/**
 * Makes or changes one of the person's own themes: from a few words the main assistant picks a
 * colour for, or a colour picked here, with how much the backgrounds take of it and the buttons.
 * Saved with their environment, so their other devices offer it too; this device wears it at once.
 */
export function ThemeEditor({ start, close }: { start: Draft; close: () => void }) {
  const [draft, setDraft] = useState(start)
  const [words, setWords] = useState('')
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const main = useStore((s) => s.bots[0]) as Bot | undefined
  const connected = useStore((s) => s.connected)
  const palette = paletteFrom(draft)
  const change = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }))
  const known = Object.values(BODY_COLORS).some((c) => c.hex === draft.color)

  const ask = async () => {
    if (!words.trim() || asking) return
    setAsking(true)
    setError('')
    try {
      change(await api<Pick<CustomTheme, 'name' | 'color' | 'background'>>('POST', '/api/themes/pick', { words }))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setAsking(false)
    }
  }
  // Kept by the environment one theme at a time, so two devices making themes together each keep theirs.
  const store = async (send: () => Promise<unknown>, then: () => void) => {
    setSaving(true)
    setError('')
    try {
      await send()
      then()
      close()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  const save = () => {
    const theme: CustomTheme = { ...draft, id: draft.id ?? newThemeId(), name: draft.name.trim() || t('My theme') }
    const { id, ...rest } = theme
    void store(() => api('PUT', `/api/themes/${encodeURIComponent(id)}`, rest), () => setPrefs({ palette: id, ownPalette: theme }))
  }
  const remove = () => {
    const id = draft.id
    if (!id) return
    void store(
      () => api('DELETE', `/api/themes/${encodeURIComponent(id)}`),
      () => getPrefs().palette === id && setPrefs({ palette: DEFAULT_THEME, ownPalette: null }),
    )
  }

  return (
    <Dialog title={draft.id ? t('Change theme') : t('New theme')} close={close} wide>
      <div className="form theme-editor">
        <p className="muted">{t('Pick a colour, or say what you would like and {name} picks one.', { name: main?.name ?? 'Kumi' })}</p>
        <div className={`theme-ask ${asking ? 'busy' : ''}`}>
          <BotHead bot={main ?? { look: UNDECIDED, emoji: '🤖' }} className={asking ? 'bob' : ''} />
          <input
            aria-label={t('What the theme should be like')}
            placeholder={t('A calm forest at dusk, a cosy coffee shop…')}
            value={words}
            disabled={asking}
            onChange={(e) => setWords(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void ask()}
          />
          <button onClick={() => void ask()} disabled={asking || !words.trim() || !connected}>{asking ? t('Picking…') : t('Ask {name}', { name: main?.name ?? 'Kumi' })}</button>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="theme-or">{t('or pick it yourself')}</div>
        {/* Kept still while the main assistant picks, so its answer never undoes what was changed meanwhile. */}
        <fieldset className="theme-fields" disabled={asking}>
          <label htmlFor="theme-name">{t('Name')}</label>
          <input id="theme-name" value={draft.name} maxLength={40} onChange={(e) => change({ name: e.target.value })} />
          <span>{t('Colour')}</span>
          <div className="theme-colors" role="radiogroup" aria-label={t('Colour')} onKeyDown={radioKeys}>
            {Object.values(BODY_COLORS).map(({ name, hex }, i) => (
              <button key={hex} role="radio" aria-checked={draft.color === hex} tabIndex={tabStop(draft.color === hex, i === 0, !known)} aria-label={name} title={name} className={`theme-color ${draft.color === hex ? 'on' : ''}`} style={{ background: hex }} onClick={() => change({ color: hex })} />
            ))}
            <label className={`theme-color any ${known ? '' : 'on'}`} title={t('Any colour')}>
              <input type="color" aria-label={t('Any colour')} value={draft.color} onChange={(e) => change({ color: e.target.value })} />
            </label>
          </div>
          <span>{t('Background')}</span>
          <div className="segmented" role="radiogroup" aria-label={t('Background')} onKeyDown={radioKeys}>
            {([['plain', t('Plain')], ['touch', t('A touch of colour')], ['more', t('More colour')]] as const).map(([value, label]) => (
              <button key={value} role="radio" aria-checked={draft.background === value} tabIndex={tabStop(draft.background === value, false)} className={draft.background === value ? 'active' : ''} onClick={() => change({ background: value })}>{label}</button>
            ))}
          </div>
          <span>{t('Buttons')}</span>
          <div className="segmented" role="radiogroup" aria-label={t('Buttons')} onKeyDown={radioKeys}>
            {([['accent', t('In the colour')], ['plain', t('Black and white')]] as const).map(([value, label]) => (
              <button key={value} role="radio" aria-checked={draft.buttons === value} tabIndex={tabStop(draft.buttons === value, false)} className={draft.buttons === value ? 'active' : ''} onClick={() => change({ buttons: value })}>{label}</button>
            ))}
          </div>
        </fieldset>
        <div className="theme-previews">
          {(['light', 'dark'] as const).map((mode) => (
            <figure key={mode}>
              <span className="mode-thumb"><MiniWindow palette={palette} mode={mode} /></span>
              <figcaption>{MODE_NAMES[mode]}</figcaption>
            </figure>
          ))}
        </div>
        <div className="actions">
          {draft.id && <button className="danger" onClick={remove} disabled={saving}>{t('Delete')}</button>}
          <span className="grow" />
          <button onClick={close}>{t('Cancel')}</button>
          <button className="primary" onClick={save} disabled={saving || asking || !connected}>{draft.id ? t('Save') : t('Add theme')}</button>
        </div>
      </div>
    </Dialog>
  )
}

/** A short conversation with the main assistant, in the theme, font and text size picked. */
export function ConversationSample() {
  const prefs = usePrefs()
  const mode = useAppearance()
  const main = useStore((s) => s.bots[0]) as Bot | undefined
  const bot = main ?? { name: 'Kumi', look: UNDECIDED, emoji: '🤖' }
  return (
    <div className="conversation-sample" style={botTokens(bot, mode, prefs.botColors) as CSSProperties}>
      <div className="sample-reply">
        <BotHead bot={bot} />
        <div>
          <b>{bot.name}</b>
          <p>{t('Your flight to Lisbon leaves at 9:40 tomorrow. Check-in opens in an hour. Shall I do it for you?')}</p>
        </div>
      </div>
      <p className="msg user">{t('Yes please, an aisle seat')}</p>
      <div className="sample-composer"><span className="grow">{t('Message {name}', { name: bot.name })}</span><span className="sample-send"><Icon name="up" size={14} /></span></div>
    </div>
  )
}

/** The fonts messages can be in, each shown as "Aa" written in it. */
export function FontPicker() {
  const font = usePrefs().font
  const names: Record<Font, string> = { default: t('Default'), rounded: t('Rounded'), serif: t('Serif'), mono: t('Mono') }
  return (
    <div className="fonts" role="radiogroup" aria-label={t('Font')} onKeyDown={radioKeys}>
      {(Object.keys(FONTS) as Font[]).map((key) => (
        <button key={key} role="radio" aria-checked={font === key} tabIndex={tabStop(font === key, false)} className={`font ${font === key ? 'on' : ''}`} onClick={() => setPrefs({ font: key })}>
          <b style={{ fontFamily: FONTS[key] }}>Aa</b>
          <span>{names[key]}</span>
        </button>
      ))}
    </div>
  )
}
