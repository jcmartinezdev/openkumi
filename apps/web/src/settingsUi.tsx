// The building blocks of the settings pages: a page is a column of sections, a section is a bold
// title over a card, and a card is a list of rows with a name and description on the left and a
// control on the right, with a short note at its foot (as macOS System Settings lays them out). A
// setting is saved the moment it is changed; there are no Save buttons.
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'
import type { Settings } from '@openkumi/shared'
import qrcode from 'qrcode-generator'
import { t } from '@openkumi/client/i18n'
import { desktopState } from './desktop'
import { Icon } from './Icon'
import { PREF_DEFAULTS, type Prefs, setPrefs, usePrefs } from './prefs'
import { saveSettings, useStore } from './store'

/** A page of settings. `rail` lists its sections, by id and title, down its right side when the window is wide enough: for a long page. */
export function Page({ children, wide, rail }: { children: ReactNode; wide?: boolean; rail?: [string, string][] }) {
  const scroller = useRef<HTMLDivElement>(null)
  return (
    <div className={`set-scroll ${rail ? 'has-rail' : ''}`} ref={scroller}>
      <div className={`set-column ${wide ? 'wide' : ''}`}>{children}</div>
      {rail && <OnThisPage sections={rail} scroller={scroller} />}
    </div>
  )
}

/** The sections of a long page, the one in view marked; a click scrolls to one. */
function OnThisPage({ sections, scroller }: { sections: [string, string][]; scroller: RefObject<HTMLDivElement | null> }) {
  const [current, setCurrent] = useState<string | undefined>(sections[0]?.[0])
  const ids = sections.map(([id]) => id).join()
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const mark = () => {
      const top = el.getBoundingClientRect().top
      let found: string | undefined = sections[0]?.[0]
      for (const [id] of sections) {
        const section = document.getElementById(id)
        if (section && section.getBoundingClientRect().top - top <= 80) found = id
      }
      // At the foot of the page the last section is the one being read, however short it is.
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 4) found = sections.at(-1)?.[0]
      setCurrent(found)
    }
    mark()
    el.addEventListener('scroll', mark, { passive: true })
    return () => el.removeEventListener('scroll', mark)
  }, [ids])
  const go = (id: string) => {
    const el = scroller.current
    const section = document.getElementById(id)
    if (el && section) el.scrollTo({ top: el.scrollTop + section.getBoundingClientRect().top - el.getBoundingClientRect().top - 20, behavior: 'smooth' })
  }
  return (
    <nav className="set-rail" aria-label={t('On this page')}>
      <h3>{t('On this page')}</h3>
      {sections.map(([id, title]) => (
        <button key={id} className={id === current ? 'on' : ''} aria-current={id === current ? 'location' : undefined} onClick={() => go(id)}>{title}</button>
      ))}
    </nav>
  )
}

/**
 * A titled card of rows. `note` is a line or two at the foot of the card, about the whole section,
 * with `noteAction` beside it (a button). A section without a title is a card on its own, such as
 * one with a single button to delete something.
 */
export function Section({ id, title, action, note, noteAction, children }: { id?: string; title?: string; action?: ReactNode; note?: ReactNode; noteAction?: ReactNode; children: ReactNode }) {
  return (
    <section className="set-section" id={id}>
      {(title || action) && (
        <div className="set-section-head">
          {title && <h2>{title}</h2>}
          {action}
        </div>
      )}
      <div className="set-group">
        {children}
        {(note || noteAction) && (
          <div className="set-note">
            <p>{note}</p>
            {noteAction}
          </div>
        )}
      </div>
    </section>
  )
}

/** A row that opens a page of its own: its name, what it holds (`value`, in a capsule when it is a `count`), and a chevron. */
export function LinkRow({ id, href, title, description, value, count }: { id?: string; href: string; title: ReactNode; description?: ReactNode; value?: ReactNode; count?: boolean }) {
  return (
    <a className="set-row set-link" id={id} href={href}>
      <div className="set-row-main">
        <div className="set-row-text">
          <h3>{title}</h3>
          {description && <p>{description}</p>}
        </div>
        {value !== undefined && value !== null && <span className={`set-value ${count ? 'count' : ''}`}>{value}</span>}
        <Icon name="chevron" size={14} />
      </div>
    </a>
  )
}

/** The row a search result points at, so that row can show itself when its page opens. */
let wanted: string | null = null
export function pointAt(id: string | null) {
  wanted = id
}

interface RowProps {
  /** Lets the search in the sidebar bring this row into view. */
  id?: string
  title: ReactNode
  description?: ReactNode
  /** A line under the description for what is true right now, such as where a program was found. */
  status?: ReactNode
  /** Given when the value differs from its default: puts it back. */
  reset?: () => void
  control?: ReactNode
  /** Anything that needs the full width, shown under the row. */
  children?: ReactNode
  /** A row about the one above it, set in under it. */
  sub?: boolean
}

export function Row({ id, title, description, status, reset, control, children, sub }: RowProps) {
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!id || wanted !== id) return
    wanted = null
    row.current?.scrollIntoView({ block: 'center' })
    row.current?.classList.add('found')
  }, [id])
  return (
    <div className={`set-row ${sub ? 'sub' : ''}`} id={id} ref={row}>
      <div className="set-row-main">
        <div className="set-row-text">
          <h3>
            {title}
            {reset && (
              <button className="icon set-reset" title={t('Reset to default')} aria-label={t('Reset to default')} onClick={reset}>
                <Icon name="undo" size={12} />
              </button>
            )}
          </h3>
          {description && <p>{description}</p>}
          {status && <p className="set-status">{status}</p>}
        </div>
        {control && <div className="set-control">{control}</div>}
      </div>
      {children}
    </div>
  )
}

// ---- controls

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  return <input type="checkbox" role="switch" className="switch" aria-label={label} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
}

export function Pick<T extends string | number>({ value, options, onChange, label, disabled }: { value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void; label: string; disabled?: boolean }) {
  return (
    <select
      className="set-select"
      aria-label={label}
      value={String(value)}
      disabled={disabled}
      onChange={(e) => onChange(options.find(([v]) => String(v) === e.target.value)![0])}
    >
      {options.map(([v, text]) => <option key={String(v)} value={String(v)}>{text}</option>)}
    </select>
  )
}

interface FieldProps {
  value: string
  /** Called when the field is left or Enter is pressed, if the text changed. */
  onCommit: (value: string) => void | Promise<unknown>
  label: string
  placeholder?: string
  type?: 'text' | 'password' | 'number'
  /** For long text: a box of this many rows instead of one line. */
  rows?: number
  className?: string
}

/** A text box that keeps what is typed to itself until the field is left, then hands it over once. */
export function Field({ value, onCommit, label, placeholder, type = 'text', rows, className }: FieldProps) {
  const [draft, setDraft] = useState(value)
  const [error, setError] = useState('')
  // What is shown follows the saved value, except while it is being edited.
  const editing = useRef(false)
  useEffect(() => {
    if (!editing.current) setDraft(value)
  }, [value])
  const commit = async () => {
    editing.current = false
    if (draft === value) return
    setError('')
    try {
      await onCommit(draft)
    } catch (e: any) {
      setError(e.message)
    }
  }
  const shared = {
    className: className ?? 'set-input',
    'aria-label': label,
    value: draft,
    placeholder,
    spellCheck: false,
    onChange: (e: { target: { value: string } }) => ((editing.current = true), setDraft(e.target.value)),
    onBlur: commit,
  }
  return (
    <>
      {rows ? (
        <textarea {...shared} rows={rows} spellCheck />
      ) : (
        <input {...shared} type={type} autoCapitalize="off" onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
      )}
      {error && <small className="err">{error}</small>}
    </>
  )
}

// ---- reading and changing a setting

type Bind<T> = { value: T; set: (value: T) => void; reset: (() => void) | undefined }

/** One app-wide setting (kept on the server): its value, a way to change it, and a way back to the default when it differs. */
export function useSetting<K extends keyof Settings>(key: K): Bind<Settings[K]> {
  const value = useStore((s) => s.settings[key])
  const initial = useStore((s) => s.defaults[key])
  const set = (next: Settings[K]) => void saveSettings({ [key]: next }).catch((e) => alert(e.message))
  return { value, set, reset: JSON.stringify(value) === JSON.stringify(initial) ? undefined : () => set(initial) }
}

/** One preference of this device (kept by the app, not the environment). */
export function usePref<K extends keyof Prefs>(key: K): Bind<Prefs[K]> {
  const value = usePrefs()[key]
  const set = (next: Prefs[K]) => setPrefs({ [key]: next })
  return { value, set, reset: value === PREF_DEFAULTS[key] ? undefined : () => set(PREF_DEFAULTS[key]) }
}

export function CopyButton({ text, label = t('Copy') }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {}
  }
  return <button onClick={copy}>{copied ? <><Icon name="check" size={14} /> {t('Copied')}</> : <><Icon name="copy" size={14} /> {label}</>}</button>
}

/** A QR code, drawn as squares, dark on light whatever the app's colours, so a camera can always read it. `label` says what it holds. */
export function Qr({ text, label }: { text: string; label: string }) {
  const code = qrcode(0, 'M')
  code.addData(text)
  code.make()
  const size = code.getModuleCount()
  const squares = []
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (code.isDark(y, x)) squares.push(`M${x + 2} ${y + 2}h1v1h-1z`)
  return (
    <svg className="qr" viewBox={`0 0 ${size + 4} ${size + 4}`} role="img" aria-label={label}>
      <rect width="100%" height="100%" fill="#fff" />
      <path d={squares.join('')} fill="#000" />
    </svg>
  )
}

/** True when the environment being shown is on this computer, where sign-ins can finish and folders can be opened. */
export const onServer = () => !!desktopState().connection?.local
