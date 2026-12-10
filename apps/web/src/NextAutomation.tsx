// The automation that runs next, as one strip in the sidebar under whose bots these are: the same
// strip as on the phone's first screen (@openkumi/client/today). It names the one running or the
// one that runs next, of those it names at all: watches, those an app's calls start and those that
// run more often than once an hour are counted beside it with an eye instead (Automation.onHome).
// A click opens the automations; a right-click, or the menu key, offers to stop naming that one here,
// its settings, or all of them.
import { type MouseEvent as ReactMouseEvent, useEffect, useRef, useState } from 'react'
import type { Automation } from '@openkumi/shared'
import { offHome, upNext } from '@openkumi/client/today'
import { t, tx } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { BotHead } from './Mascot'
import { api, openAutomations, useStore } from './store'

export function NextAutomation({ close }: { close: () => void }) {
  const automations = useStore((s) => s.automations)
  const bots = useStore((s) => s.bots)
  // When it runs is said by the clock ("Tomorrow 08:00"), which nothing else in the sidebar follows.
  const [, tick] = useState(0)
  useEffect(() => {
    const each = setInterval(() => tick((n) => n + 1), 60_000)
    return () => clearInterval(each)
  }, [])
  /** The menu, where it was opened and for which automation. */
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null)
  const closeMenu = useRef(() => setMenu(null)).current

  const coming = upNext(automations)
  const quiet = offHome(automations)
  const first = coming[0]
  const more = coming.length - 1
  const bot = first && bots.find((b) => b.id === first.automation.botId)
  const said = first && { when: first.when, automation: first.automation.title, bot: bot?.name ?? '' }
  // Another one named meanwhile (a run ended, say): the menu was for the one that was, and closes.
  if (menu && menu.id !== first?.automation.id) setMenu(null)
  const label = !said
    ? quiet
      ? t('Automations. Not named here: {count}', { count: quiet })
      : `${t('Automations')}. ${t('Nothing scheduled')}`
    : quiet
      ? t('Automations. {when}: {automation}, {bot}. Not named here: {count} more', { ...said, count: quiet })
      : more > 0
        ? t('Automations. {when}: {automation}, {bot}, and {count} more', { ...said, count: more })
        : t('Automations. {when}: {automation}, {bot}', said)

  const openMenu = (e: ReactMouseEvent<HTMLElement>) => {
    if (!first) return
    e.preventDefault()
    // From the keyboard (the menu key, or Shift+F10) there is no pointer: it opens under the strip.
    const box = e.currentTarget.getBoundingClientRect()
    const id = first.automation.id
    setMenu(e.clientX || e.clientY ? { x: e.clientX, y: e.clientY, id } : { x: box.left + 24, y: box.bottom, id })
  }
  const eye = quiet > 0 && (
    <span className="side-next-quiet">
      <Icon name="eye" size={13} />
      {quiet}
    </span>
  )
  return (
    <>
      <a className="side-next" href="#/automations" aria-label={label} title={label} onClick={close} onContextMenu={openMenu}>
        {first ? (
          <>
            <span className="side-next-label">{first.running ? first.when : tx('the automation that runs next', 'Next')}</span>
            {first.running ? <span className="spinner" aria-hidden /> : <b className="side-next-time">{first.when}</b>}
            {bot && <BotHead bot={bot} sign={false} className="side-next-head" />}
            <span className="grow side-next-what">{first.automation.title}</span>
            {eye || (more > 0 && <span className="side-next-more">+{more}</span>)}
          </>
        ) : (
          <>
            <span className="side-next-label">{t('Automations')}</span>
            {/* The ones that run without being named are the only ones there are: the count says so, without "Nothing scheduled". */}
            <span className="grow side-next-what">{eye ? '' : t('Nothing scheduled')}</span>
            {eye}
          </>
        )}
        <Icon name="chevron" size={12} />
      </a>
      {menu && first && <StripMenu at={menu} automation={first.automation} leave={close} close={closeMenu} />}
    </>
  )
}

/**
 * The strip's menu, for the automation it names: the bots' menu (Sidebar.tsx), with what fits here.
 * Hidden, an automation still runs: it is only not named here or on the phone.
 */
function StripMenu({ at, automation, leave, close }: { at: { x: number; y: number }; automation: Automation; leave: () => void; close: () => void }) {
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
  // A server from before the switch cannot keep an automation off the strip.
  const hidable = automation.onHome !== undefined
  // Kept inside the window.
  const style = { left: Math.max(4, Math.min(at.x, window.innerWidth - 244)), top: Math.max(4, Math.min(at.y, window.innerHeight - (hidable ? 150 : 90))) }
  const go = (id = '') => (close(), leave(), openAutomations(id))
  return (
    <div ref={box} className="sort-menu bot-menu" role="menu" aria-label={automation.title} style={style}>
      {hidable && (
        <button role="menuitem" className="sort-item" onClick={() => (close(), void api('PATCH', `/api/automations/${automation.id}`, { onHome: false }).catch((e: Error) => alert(e.message)))}>
          <Icon name="eyeOff" size={15} />
          <span className="grow">
            {t('Hide this automation')}
            <small>{t('It keeps running. The next one takes its place here.')}</small>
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
