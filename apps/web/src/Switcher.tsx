// Whose bots the window shows, and where they are: at the top of the sidebar's rail, the person's
// mark with their name and the computer's under it, so it is always clear whom the app is being
// used for and on which computer. On the computer that runs the bots, everyone with bots there has
// a server of their own, and the app can show any of them; a computer this app was paired with is
// one person's bots on that computer. The list says them by computer, and the people on each.
import { useEffect, useRef, useState } from 'react'
import { shownName, typedName } from '@openkumi/shared/people'
import type { DesktopState, RemoteEnvironment } from '@openkumi/shared/desktop'
import { t } from '@openkumi/client/i18n'
import { desktop, reason, useDesktop } from './desktop'
import { Icon } from './Icon'
import { Dialog } from './Modals'
import { openSettings, useStore } from './store'

/** What a person's mark is made of: the first letter of their name, and a colour of their own. */
export function personMark(name: string): { letter: string; background: string } {
  let hue = 0
  for (const char of name) hue = (hue * 31 + char.charCodeAt(0)) % 360
  return { letter: name.trim()[0]?.toUpperCase() ?? '?', background: `hsl(${hue} 42% 46%)` }
}

/** A person's mark, the same wherever their name is shown. */
export function Avatar({ name, size = 24 }: { name: string; size?: number }) {
  const { letter, background } = personMark(name)
  return <span className="avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.45), background }} aria-hidden>{letter}</span>
}

/** Whose bots the window shows, as they are called, and the computer they are on, by its name. */
export function useShowing(): { name: string; where: string } {
  const app = useDesktop()
  // Said by the server itself; until it has, a computer elsewhere goes by what it said before, or the name it has here.
  const person = useStore((s) => s.about.person)
  const computer = useStore((s) => s.about.computer)
  if (app.current === 'local') return { name: shownName(app.local.person ?? person ?? '') || t('This computer'), where: hereName(app, computer) }
  const environment = app.environments.find((e) => e.id === app.current)
  const whose = person ?? environment?.person
  const label = environment?.name ?? t('Another computer')
  return { name: whose ? shownName(whose) : label, where: whose ? placeOf(label, whose, computer) : label }
}

/**
 * This computer's name: as the app finds it (on a Mac, the one in System Settings), or as its
 * server says while it is the one shown; else only that it is this computer.
 */
function hereName(app: DesktopState, computer?: string): string {
  return app.loginItem?.computer || (app.current === 'local' ? computer : undefined) || t('This computer')
}

/** A computer's name as its host name is made from it, to tell the same computer by either: "Ana’s Mac mini" is anas-mac-mini. */
const hostOf = (name: string) => name.toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')

/**
 * Where a computer elsewhere is, said once whose bots it holds is said beside it. The name pairing
 * gave it, "Ana on mac-mini", names her twice: then it is the computer, as that computer calls
 * itself (`computer`, when it is the one shown). A name it was given here instead is kept as it is.
 */
function placeOf(label: string, whose: string, computer?: string): string {
  // The name pairing gave ends in the computer, whoever it names first: it is kept when she is
  // renamed, so "Ana on mac-mini" can be Bea's. Paired before the computer left the network's
  // part out of its name, it is "mac-mini.fritz.box"; paired before it gave its name as its owner
  // put it, it is its host name, "anas-mac-mini" for "Ana’s Mac mini". A long one is cut to the 60
  // letters a name is kept to, in the middle of the computer's name.
  const on = label.lastIndexOf(' on ')
  const tail = on < 0 ? label : label.slice(on + ' on '.length)
  const own = computer && hostOf(computer)
  const same = (name: string) => !!own && !!hostOf(name) && (hostOf(name) === own || (label.length === 60 && own.startsWith(hostOf(name))))
  if (computer && (same(tail) || same(tail.split('.')[0]))) return computer
  // An older server does not say what its computer is called: only their own name is left out.
  const prefix = `${shownName(whose)} on `
  return label.startsWith(prefix) ? label.slice(prefix.length) : label
}

/**
 * Whose bots an environment holds, and the computer they are on: as its server said, or until it
 * has (it says once it is shown), as the name pairing gave it says, "Ana on mac-mini". A name given
 * otherwise says neither: it is the computer. `computer` is what that computer calls itself, when it is the one shown.
 */
function partsOf(e: RemoteEnvironment, computer?: string): { who?: string; place: string } {
  if (e.person) return { who: shownName(e.person), place: bare(placeOf(e.name, e.person, computer)) }
  const on = e.name.lastIndexOf(' on ')
  return on > 0 ? { who: e.name.slice(0, on), place: bare(e.name.slice(on + ' on '.length)) } : { place: e.name }
}

/** A host name without the network's part, as pairing gave it before it left that out ("mac-mini.fritz.box"); a name with spaces is a name its owner gave, dots and all. */
const bare = (place: string) => (/\s/.test(place) ? place : place.split('.')[0])

interface Place {
  place: string
  /** Whose bots there, by name, where that is known. */
  items: { environment: RemoteEnvironment; who?: string }[]
}

/**
 * The other computers, each once, with whose bots on each: several people's on one computer are
 * under its name together, however each was named when it was paired (by its host name, or by the
 * name its owner gave it). The one shown is called what it calls itself.
 */
function byComputer(environments: RemoteEnvironment[], current: string | null, computer?: string): Place[] {
  const places = new Map<string, Place>()
  for (const environment of environments) {
    const { who, place } = partsOf(environment, environment.id === current ? computer : undefined)
    const key = hostOf(place) || place
    const group = places.get(key) ?? { place, items: [] }
    if (environment.id === current) group.place = place
    group.items.push({ environment, who })
    places.set(key, group)
  }
  return [...places.values()]
}

/** One choice in the list: someone's bots, by their name. */
function Item({ name, current, onClick }: { name: string; current: boolean; onClick: () => void }) {
  return (
    <button role="menuitemradio" aria-checked={current} className="switcher-item" onClick={onClick}>
      <Avatar name={name} />
      <span className="grow">{name}</span>
      {current && <Icon name="check" size={14} />}
    </button>
  )
}

/**
 * The switcher. `picked` is called when something in it was chosen, to close a drawer it is in.
 * `compact` is the sidebar's rail: the person's mark, with their name and the computer's under it
 * (two lines each at most), and the list opens beside the rail. `size` is the mark's.
 */
export function Switcher({ picked, compact = false, size }: { picked?: () => void; compact?: boolean; size?: number }) {
  const app = useDesktop()
  const { local } = app
  const showing = useShowing()
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  // A click anywhere else closes it.
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])

  const people = local.enabled ? (local.people ?? []) : []
  const computer = useStore((s) => s.about.computer)
  const elsewhere = byComputer(app.environments.filter((e) => e.enabled), app.current, computer)
  const here = hereName(app, computer)
  const thisOne = /Mac/.test(navigator.platform) ? t('this Mac') : t('this computer')
  const pick = (id: string, person?: string) => {
    setOpen(false)
    picked?.()
    void desktop.open(id, person).catch(() => {})
  }
  const go = (fn: () => void) => () => (setOpen(false), picked?.(), fn())
  // People are added by the app that runs everyone's servers here (see apps/desktop/src/people.ts).
  const canAdd = local.enabled && local.state === 'running' && local.startedHere && !!desktop.people

  return (
    // Escape closes the list first; only a second one reaches whatever the switcher is in.
    <div className={`switcher ${compact ? 'compact' : ''}`} ref={box} onKeyDown={(e) => e.key === 'Escape' && open && (e.stopPropagation(), setOpen(false))}>
      <button className="switcher-current" aria-haspopup="menu" aria-expanded={open} title={`${showing.name} · ${showing.where}`} aria-label={t('Showing the bots of {name}, {where}. Switch', { name: showing.name, where: showing.where })} onClick={() => setOpen(!open)}>
        <Avatar name={showing.name} size={size ?? (compact ? 32 : 24)} />
        <span className="switcher-text">
          <strong>{showing.name}</strong>
          <small>{showing.where}</small>
        </span>
        <Icon name="chevron" size={12} />
      </button>
      {open && (
        <div className="switcher-menu" role="menu" aria-label={t('Whose bots to show')}>
          {/* This computer first, by its name, with everyone who has bots on it. */}
          {local.enabled && (
            <div className="switcher-group" role="group" aria-label={`${here}, ${thisOne}`}>
              <h4 aria-hidden><Icon name="monitor" size={13} /><span className="switcher-place">{here}</span><span className="switcher-here">· {thisOne}</span></h4>
              {people.map((name) => <Item key={name} name={shownName(name)} current={app.current === 'local' && local.person === name} onClick={() => pick('local', name)} />)}
              {/* While OpenKumi starts here, or one from before people had names runs here. */}
              {!people.length && <Item name={t('This computer')} current={app.current === 'local'} onClick={() => pick('local')} />}
              {canAdd && (
                <button role="menuitem" className="switcher-item add" onClick={go(() => setAdding(true))}>
                  <span className="switcher-plus"><Icon name="plus" size={14} /></span>
                  <span className="grow">{t('Add a person')}</span>
                </button>
              )}
            </div>
          )}
          {/* Then each computer this app is paired with, by its name, and whose bots there it shows; one that has not said whose, by its name alone. */}
          {elsewhere.map(({ place, items }) => (
            <div key={items[0].environment.id} className="switcher-group" role="group" aria-label={place}>
              {items.some((i) => i.who) && <h4 aria-hidden><Icon name="monitor" size={13} /><span className="switcher-place">{place}</span></h4>}
              {items.map(({ environment, who }) => <Item key={environment.id} name={who ?? environment.name} current={app.current === environment.id} onClick={() => pick(environment.id)} />)}
            </div>
          ))}
          <div className="switcher-sep" />
          <button role="menuitem" className="switcher-item add" onClick={go(() => openSettings('environments', 'add'))}>
            <span className="switcher-plus"><Icon name="plus" size={14} /></span>
            <span className="grow">{t('Connect to another computer')}</span>
          </button>
        </div>
      )}
      {adding && <AddPerson close={() => setAdding(false)} added={() => (setAdding(false), openSettings('profile'))} />}
    </div>
  )
}

/**
 * Someone else gets bots of their own on this computer. A name is all it takes: their server starts
 * at once, and the app shows them, on the page where their phone is paired.
 */
function AddPerson({ close, added }: { close: () => void; added: () => void }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ready = name.replace(/-+$/, '')
  const add = async () => {
    setError('')
    setBusy(true)
    try {
      await desktop.people!.add(ready)
      added()
    } catch (e) {
      setError(reason(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog title={t('Add a person')} close={close}>
      <div className="form">
        <p className="muted">{t('They get bots of their own, kept apart from everyone else’s, and use them from their own computer or phone once it is paired. Their bots run on what this computer is signed in to.')}</p>
        <label>
          {t('Their name')}
          <input autoFocus spellCheck={false} autoCapitalize="off" aria-label={t('Name of the person to add')} value={name} placeholder={t('such as ana')} onChange={(e) => setName(typedName(e.target.value))} onKeyDown={(e) => e.key === 'Enter' && ready && !busy && void add()} />
          <small>{t('Small letters, digits and dashes. Their server starts at once, and the app switches to them, ready to pair their phone.')}</small>
        </label>
        {error && <div className="notice error">{error}</div>}
        <div className="actions">
          <span className="grow" />
          <button className="ghost" onClick={close}>{t('Cancel')}</button>
          <button className="primary" disabled={busy || !ready} onClick={() => void add()}>{busy ? t('Adding…') : t('Add')}</button>
        </div>
      </div>
    </Dialog>
  )
}
