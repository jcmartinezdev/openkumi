import type React from 'react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import type { Bot, BrowserInput, BrowserTab, BrowserWindow, LoginOffer } from '@openkumi/shared'
import { answerLoginOffer, control, driverOf, hostOf, loginOfferText, sessionName } from '@openkumi/client/browser'
import { t } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { isCommand } from './shortcuts'

/** Keys that are held down while others are pressed. */
const MODIFIERS = ['Meta', 'Control', 'Alt', 'Shift']
import { api, send, useStore, watch } from './store'

/**
 * A live picture of one tab of a bot's browser. Only while `drive` is on does what is done to it
 * (clicks, keys, scrolling, typing on a touch screen) reach the page; otherwise it is only watched.
 */
export function PageView({ bot, tab, drive, onPress, children }: { bot: Bot; tab: BrowserTab | undefined; drive: boolean; onPress?: () => void; children?: ReactNode }) {
  const connected = useStore((s) => s.connected)
  const [hasFrame, setHasFrame] = useState(false)
  const img = useRef<HTMLCanvasElement>(null)
  const view = useRef<HTMLDivElement>(null)
  const size = useRef({ width: 1280, height: 800 })
  const tabId = tab?.id

  // The pictures of the page never pass through here: the connection's thread draws them onto the
  // canvas, and only says when the first one is showing and when the page changes size.
  useEffect(() => {
    if (!tabId || !img.current) return
    setHasFrame(false)
    return watch(`${bot.id}:${tabId}`, img.current, (page) => {
      size.current = page
      setHasFrame(true)
    })
  }, [bot.id, tabId])

  useEffect(() => {
    if (!tabId || !connected) return
    send({ type: 'browser.subscribe', botId: bot.id, tabId })
    return () => send({ type: 'browser.unsubscribe', botId: bot.id, tabId })
  }, [bot.id, tabId, connected])

  // Taking control puts the keyboard on the page at once.
  useEffect(() => {
    if (drive) view.current?.focus()
  }, [drive])

  const input = (event: BrowserInput) => drive && tabId && send({ type: 'browser.input', botId: bot.id, tabId, input: event })
  // The modifiers held down on the page. They are let go of there when the keyboard leaves the view
  // with them still down (⌘K opens the window's search, ⌘1–9 another bot), or the page would go on
  // holding them.
  const held = useRef(new Set<string>())
  const release = () => {
    for (const key of held.current) input({ kind: 'keyup', key })
    held.current.clear()
  }
  const releaseNow = useRef(release)
  releaseNow.current = release
  useEffect(() => () => releaseNow.current(), [])

  const point = (e: { clientX: number; clientY: number }) => {
    const rect = img.current!.getBoundingClientRect()
    return {
      x: Math.round(((e.clientX - rect.left) * size.current.width) / rect.width),
      y: Math.round(((e.clientY - rect.top) * size.current.height) / rect.height),
    }
  }
  const button = (e: React.MouseEvent) => (['left', 'middle', 'right'] as const)[e.button] ?? 'left'

  // React attaches wheel listeners passively, which would let the pane scroll instead of the page.
  useEffect(() => {
    const el = view.current
    if (!el || !drive) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      input({ kind: 'wheel', ...point(e), dx: e.deltaX, dy: e.deltaY })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })

  const lastMove = useRef(0)
  // Touch screens: dragging scrolls the page, and a text box stands in for the missing keyboard.
  const touch = useRef<{ x: number; y: number } | null>(null)
  const [typed, setTyped] = useState('')
  // The text box only takes up room once the user has touched the page.
  const [typing, setTyping] = useState(false)
  const tap = useRef<{ x: number; y: number; x0: number; y0: number } | null>(null)
  // Browsers replay a touch as mouse events afterwards; those must not click the page a second time.
  const lastTouch = useRef(-1e9)
  const fromTouch = () => performance.now() - lastTouch.current < 1000
  const press = (key: string) => {
    input({ kind: 'keydown', key })
    input({ kind: 'keyup', key })
  }

  return (
    <>
      <div
        className={`view ${drive ? 'driving' : ''} ${onPress ? 'pressable' : ''}`}
        ref={view}
        tabIndex={drive ? 0 : -1}
        onClick={onPress}
        onKeyDown={(e) => {
          // Only keys typed on the page view itself are forwarded, not ones for buttons inside it.
          if (!drive || e.target !== e.currentTarget) return
          // Keys go to the page, so Shift+Escape is the way back out for keyboard users.
          if (e.key === 'Escape' && e.shiftKey) return e.currentTarget.blur()
          // Let the browser deliver the clipboard through the paste event instead.
          if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v') return
          // ⌘1–9 (Ctrl+1–9) open a bot from anywhere in the window, this page included (shortcuts.ts).
          if (isCommand(e.nativeEvent) && /^[1-9]$/.test(e.key)) return
          e.preventDefault()
          e.stopPropagation()
          input({ kind: 'keydown', key: e.key === ' ' ? 'Space' : e.key })
          if (MODIFIERS.includes(e.key)) held.current.add(e.key)
        }}
        onKeyUp={(e) => {
          if (!drive || e.target !== e.currentTarget) return
          e.preventDefault()
          input({ kind: 'keyup', key: e.key === ' ' ? 'Space' : e.key })
          held.current.delete(e.key)
        }}
        onBlur={(e) => e.target === e.currentTarget && release()}
        onPaste={(e) => {
          if (!drive) return
          e.preventDefault()
          input({ kind: 'text', text: e.clipboardData.getData('text') })
        }}
        onTouchStart={(e) => {
          if (!drive) return
          const t = e.touches[0]
          touch.current = { x: t.clientX, y: t.clientY }
          // Where the tap lands in the page, worked out before anything changes the layout.
          tap.current = img.current ? { ...point(t), x0: t.clientX, y0: t.clientY } : null
        }}
        onTouchMove={(e) => {
          const t = e.touches[0]
          const last = touch.current
          if (!last || !img.current) return
          const scale = size.current.width / img.current.getBoundingClientRect().width
          input({ kind: 'wheel', ...point(t), dx: (last.x - t.clientX) * scale, dy: (last.y - t.clientY) * scale })
          touch.current = { x: t.clientX, y: t.clientY }
          // Fingers wobble a few pixels during a tap; only a real drag cancels it.
          if (tap.current && Math.hypot(t.clientX - tap.current.x0, t.clientY - tap.current.y0) > 10) tap.current = null
        }}
        onTouchEnd={() => {
          touch.current = null
          lastTouch.current = performance.now()
          const at = tap.current
          tap.current = null
          if (!at) return
          input({ kind: 'down', x: at.x, y: at.y, button: 'left' })
          input({ kind: 'up', x: at.x, y: at.y, button: 'left' })
          // A tap is how a field gets chosen, so that is when the text box appears.
          setTyping(true)
        }}
      >
        {/* A canvas can be handed to the connection's thread only once, so each tab gets its own. */}
        <canvas
          key={tabId ?? 'none'}
          ref={img}
          aria-label={tab ? t('The page {name}', { name: tab.title || hostOf(tab.url) }) : undefined}
          style={{ visibility: hasFrame && tab ? 'visible' : 'hidden' }}
          onMouseDown={(e) => {
            if (!drive || fromTouch()) return
            view.current?.focus()
            input({ kind: 'down', ...point(e), button: button(e) })
          }}
          onMouseUp={(e) => drive && !fromTouch() && input({ kind: 'up', ...point(e), button: button(e) })}
          onMouseMove={(e) => {
            if (!drive || fromTouch()) return
            const now = performance.now()
            if (now - lastMove.current < 30) return
            lastMove.current = now
            input({ kind: 'move', ...point(e) })
          }}
          onContextMenu={(e) => drive && e.preventDefault()}
        />
        {children ?? (tab && !hasFrame && <div className="view-wait"><span className="spinner" /> {t('Loading page')}</div>)}
      </div>
      {drive && (
        <form
          className={`typebar ${typing ? 'show' : ''}`}
          onSubmit={(e) => {
            e.preventDefault()
            if (typed) input({ kind: 'text', text: typed })
            setTyped('')
          }}
        >
          <input
            value={typed}
            placeholder={t('Tap a field above, then type here')}
            aria-label={t('Text to type into the page')}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => setTyped(e.target.value)}
          />
          <button type="button" className="icon" title={t('Backspace')} aria-label={t('Backspace')} onClick={() => press('Backspace')}><Icon name="backspace" /></button>
          <button type="submit" className="icon" title={t('Type it')} aria-label={t('Type it')} onClick={(e) => { if (!typed) { e.preventDefault(); press('Enter') } }}><Icon name="enter" /></button>
        </form>
      )}
    </>
  )
}

/**
 * The owner signed in by hand in this window: whether what they typed is kept as the bot's login,
 * so that the bot signs in by itself the next time. The user name is as it was read from the
 * form, and theirs to correct.
 */
function LoginOfferBar({ bot, win, offer }: { bot: Bot; win: BrowserWindow; offer: LoginOffer }) {
  const [user, setUser] = useState(offer.user)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const answer = (save: boolean) => {
    setBusy(true)
    setError('')
    answerLoginOffer(bot.id, win.id, offer, save, user)
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false))
  }
  return (
    <form className="control-bar offer" role="status" onSubmit={(e) => (e.preventDefault(), user.trim() && !busy && answer(true))}>
      <span className="grow">
        <strong>{loginOfferText(offer, bot.name)}</strong> {error ? <span className="err">{error}</span> : t('The password is kept encrypted, and the bot never sees it.')}
      </span>
      <input className="set-input" autoComplete="off" autoCapitalize="off" spellCheck={false} aria-label={t('User name of the login')} placeholder={t('User name')} value={user} disabled={busy || !!offer.replaces} onChange={(e) => setUser(e.target.value)} />
      <button type="button" disabled={busy} onClick={() => answer(false)}>{t('Not now')}</button>
      <button type="submit" className="primary" disabled={busy || !user.trim()}>{offer.replaces ? t('Update') : t('Save login')}</button>
    </form>
  )
}

/** Who has the window, what the bot asked for, and the button that changes hands. */
function ControlBar({ bot, win }: { bot: Bot; win: BrowserWindow }) {
  const driver = driverOf(win)
  const act = (action: 'take' | 'give' | 'decline') => control(bot.id, win.id, action)
  if (driver === 'you') {
    return (
      <div className="control-bar you" role="status">
        <span className="grow">
          <strong>{t('You have control.')}</strong> {win.request ? t('{request}, then hand back to {name}.', { request: win.request, name: bot.name }) : t('{name} can’t act here until you hand it back.', { name: bot.name })}
        </span>
        <button className="primary" onClick={() => act('give')}>{t('Hand back')}</button>
      </div>
    )
  }
  if (win.request) {
    return (
      <div className="control-bar asking" role="status">
        <span className="grow"><strong>{t('{name} needs you:', { name: bot.name })}</strong> {win.request}</span>
        {driver === 'bot' && <button onClick={() => act('decline')}>{t('Not now')}</button>}
        <button className="primary" onClick={() => act('take')}>{driver === 'elsewhere' ? t('Take control here') : t('Take control')}</button>
      </div>
    )
  }
  return (
    <div className="control-bar" role="status">
      <span className="grow faint">{driver === 'elsewhere' ? t('You have control on another device.') : t('{name} has control.', { name: bot.name })}</span>
      <button onClick={() => act('take')}>{driver === 'elsewhere' ? t('Take control here') : t('Take control')}</button>
    </div>
  )
}

interface PaneProps {
  bot: Bot
  /** The thread whose window is shown; undefined while the bot's conversation has not begun. */
  threadId: string | undefined
  /** Shown instead of the chat's own window (one docked from picture in picture): its name is shown. */
  other: boolean
  full: boolean
  setFull: (full: boolean) => void
  /** Makes the window float in picture in picture instead. */
  popOut: () => void
  close: () => void
  setWidth: (px: number) => void
  autoStart: boolean
  clearAutoStart: () => void
}

/**
 * The window a thread of the bot browses in, live: docked next to the conversation (beside it on
 * wide screens, above it on narrow ones) so the chat stays visible, or filling the app's window. It
 * is watched until the owner takes control; then they use the page, and the bot can only read it.
 */
export function BrowserPane({ bot, threadId, other, full, setFull, popOut, close, setWidth, autoStart, clearAutoStart }: PaneProps) {
  const browser = useStore((s) => s.browsers[bot.id])
  const threads = useStore((s) => s.threads)
  const [chosen, setChosen] = useState<string | null>(null)
  const [address, setAddress] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [opening, setOpening] = useState(false)

  const running = !!browser?.running
  const win = running && threadId ? (browser.windows ?? []).find((w) => w.threadId === threadId) : undefined
  const tabs = win ? browser.tabs.filter((t) => t.windowId === win.id) : []
  // The tab that was picked; otherwise the one the bot works in.
  const tab = tabs.find((t) => t.id === chosen) ?? tabs.find((t) => t.id === win?.activeTab) ?? tabs[0]
  const tabId = tab?.id
  const drive = driverOf(win) === 'you'

  const act = async (action: string, body?: Record<string, unknown>) => {
    setError('')
    try {
      return await api('POST', `/api/bots/${bot.id}/browser/${action}`, { tabId, ...body })
    } catch (e: any) {
      setError(e.message)
    }
  }

  // Starts the browser if need be, and opens the thread's window.
  const open = async () => {
    setOpening(true)
    await act('open', { threadId })
    setOpening(false)
  }
  // The user opened the pane to use the browser, so open the window without a second step.
  useEffect(() => {
    if (autoStart && !win) open()
    // One-shot: coming back to this bot later must not start a browser that was quit since.
    clearAutoStart()
  }, [])

  // Control is handed back when this view stops showing the window. (The server ignores a hand-back
  // from a view that no longer has control, so losing it some other way needs no care here.)
  const windowId = win?.id
  useEffect(() => {
    if (!drive || !windowId) return
    return () => control(bot.id, windowId, 'give')
  }, [bot.id, drive, windowId])
  useEffect(() => setChosen(null), [windowId])

  // Escape leaves full screen, unless the keys are going to the page, or it closes the settings, which put it away while they are open.
  useEffect(() => {
    if (!full) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.set-view') && setFull(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [full])

  // Keep the selected tab in sight when there are more tabs than fit.
  const activeTab = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Braces matter: newer browsers return a promise from scrollIntoView, which is not an effect cleanup.
    activeTab.current?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [tabId, tabs.length])

  const resize = (e: React.PointerEvent) => {
    e.preventDefault()
    // The split lives on the chat grid, which also keeps a minimum width for the conversation.
    const chat = e.currentTarget.closest('.chat')!.getBoundingClientRect()
    let width = 0
    const move = (m: PointerEvent) => {
      // Same limits as the grid, so the handle never drifts away from the pointer.
      width = Math.round(Math.min(Math.max(chat.right - m.clientX, 340), chat.width - 320, chat.width * 0.62))
      setWidth(width)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      document.body.classList.remove('resizing')
      try {
        if (width) localStorage.setItem('openkumi.paneWidth', String(width))
      } catch {
        // Storage can be unavailable (private windows); the width just won't be remembered.
      }
    }
    document.body.classList.add('resizing')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return (
    <aside className={`pane ${full ? 'full' : ''}`} aria-label={t('{name}’s browser', { name: bot.name })}>
      {!full && <div className="pane-resize" onPointerDown={resize} />}
      <form
        className="pane-bar"
        onSubmit={(e) => {
          e.preventDefault()
          if (address?.trim()) act('navigate', { url: address })
          setAddress(null)
        }}
      >
        <button type="button" className="icon" title={t('Back')} aria-label={t('Back')} disabled={!drive} onClick={() => act('back')}><Icon name="back" /></button>
        <button type="button" className="icon" title={t('Reload')} aria-label={t('Reload')} disabled={!drive} onClick={() => act('reload')}><Icon name="reload" size={15} /></button>
        {(other || full) && win && <span className="pane-session" title={`${bot.name} · ${sessionName(threads, threadId)}`}>{sessionName(threads, threadId)}</span>}
        <input
          className="address"
          value={address ?? (tab?.url === 'about:blank' ? '' : (tab?.url ?? ''))}
          placeholder={drive ? t('Search or enter address') : ''}
          aria-label={t('Address')}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          readOnly={!drive}
          disabled={!tab}
          onChange={(e) => setAddress(e.target.value)}
          onFocus={(e) => drive && e.target.select()}
          onBlur={() => setAddress(null)}
        />
        <button type="button" className="icon" title={t('Picture in picture')} aria-label={t('Picture in picture')} disabled={!win} onClick={popOut}><Icon name="pip" size={17} /></button>
        <button type="button" className="icon" title={full ? t('Leave full screen') : t('Full screen')} aria-label={full ? t('Leave full screen') : t('Full screen')} onClick={() => setFull(!full)}>
          <Icon name={full ? 'shrink' : 'expand'} size={15} />
        </button>
        <button type="button" className="icon" title={t('Hide browser')} aria-label={t('Hide browser')} onClick={close}><Icon name="x" /></button>
      </form>
      {tabs.length > 1 && (
        <div className="tabs">
          {tabs.map((each) => (
            <div key={each.id} ref={each.id === tabId ? activeTab : undefined} className={`tab ${each.id === tabId ? 'active' : ''}`} title={each.url}>
              <button
                aria-current={each.id === tabId ? 'true' : undefined}
                className="tab-main"
                onClick={() => {
                  setChosen(each.id)
                  setAddress(null)
                  // In control, the tab picked is where the bot carries on once it has the window back.
                  if (drive) act('focus-tab', { tabId: each.id })
                }}
              >
                <span className="title">{each.title || hostOf(each.url) || t('New tab')}</span>
              </button>
              {drive && (
                <button className="icon" title={t('Close tab')} aria-label={t('Close tab')} onClick={() => act('close-tab', { tabId: each.id })}>
                  <Icon name="x" size={12} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {error && <div className="notice error">{error}</div>}
      <PageView bot={bot} tab={tab} drive={drive}>
        {!win ? (
          <div className="view-wait">
            {opening ? (
              <><span className="spinner" /> {t('Opening {name}’s browser', { name: bot.name })}</>
            ) : (
              <button className="primary" onClick={open}>{t('Open browser')}</button>
            )}
          </div>
        ) : undefined}
      </PageView>
      {/* A new offer is a new question: what was typed into the last one does not carry over. */}
      {win?.offer && <LoginOfferBar key={win.offer.id} bot={bot} win={win} offer={win.offer} />}
      {win && <ControlBar bot={bot} win={win} />}
    </aside>
  )
}

/**
 * A small live view of a window that floats over the chat while the bot browses, from where it can
 * be docked beside the chat, made to fill the window, or closed. It is only watched; taking control
 * docks it first.
 */
export function BrowserPip({ bot, threadId, dock, close }: { bot: Bot; threadId: string; dock: (full: boolean, take?: string) => void; close: () => void }) {
  const browser = useStore((s) => s.browsers[bot.id])
  const threads = useStore((s) => s.threads)
  const win = (browser?.windows ?? []).find((w) => w.threadId === threadId)
  if (!browser?.running || !win) return null
  const tab = browser.tabs.find((t) => t.id === win.activeTab)
  const name = sessionName(threads, threadId)
  return (
    <div className="pip" role="region" aria-label={t('{name}’s browser, {session}', { name: bot.name, session: name })}>
      <div className="pip-head">
        <span className="pip-title" title={tab?.url}>{name}{tab && tab.url !== 'about:blank' ? ` · ${tab.title || hostOf(tab.url)}` : ''}</span>
        <button className="icon" title={t('Beside the chat')} aria-label={t('Dock beside the chat')} onClick={() => dock(false)}><Icon name="dock" size={15} /></button>
        <button className="icon" title={t('Full screen')} aria-label={t('Full screen')} onClick={() => dock(true)}><Icon name="expand" size={14} /></button>
        <button className="icon" title={t('Close')} aria-label={t('Close picture in picture')} onClick={close}><Icon name="x" size={14} /></button>
      </div>
      <PageView bot={bot} tab={tab} drive={false} onPress={() => dock(false)} />
      {win.request && driverOf(win) !== 'you' && (
        <div className="pip-ask">
          <span className="grow"><strong>{t('{name} needs you:', { name: bot.name })}</strong> {win.request}</span>
          <button className="primary" onClick={() => dock(false, win.id)}>{t('Take control')}</button>
        </div>
      )}
    </div>
  )
}
