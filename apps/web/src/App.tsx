import type React from 'react'
import { useEffect, useRef, useState } from 'react'
import { botById, useBotOrder } from '@openkumi/client/bots'
import { browsingThread, control, windowOf } from '@openkumi/client/browser'
import { SYNC_WORDS, useSync } from '@openkumi/client/sync'
import { t } from '@openkumi/client/i18n'
import { screen } from '@openkumi/client/telemetry'
import { BrowserPane, BrowserPip } from './BrowserPane'
import { CallPanel } from './Call'
import { ChannelMembers, ChannelView, NewChannel } from './Channel'
import { Chat } from './Chat'
import { desktop, useDesktop } from './desktop'
import { Gate } from './Gate'
import { Icon } from './Icon'
import { starterById, type TemplateRequest } from '@openkumi/shared/templates'
import { Templates } from './Templates'
import { NewBot } from './Modals'
import { Palette } from './Palette'
import { botTokens } from './paint'
import { useAppearance, usePrefs } from './prefs'
import { SettingsView } from './Settings'
import { isCommand, useBotNumbers } from './shortcuts'
import { Today } from './Today'
import { Sidebar } from './Sidebar'
import { LoginQuestion } from './LoginItem'
import { TelemetryQuestion } from './Telemetry'
import { Artifacts } from './Artifacts'
import { Automations } from './Automations'
import { Stats } from './Stats'
import { UpdatesDialog } from './Updates'
import { type Route, loadThread, mainThread, navigate, openSettings, useRoute, useStore } from './store'

export type Modal = { kind: 'templates'; request?: TemplateRequest; database: string } | { kind: 'new-bot' } | { kind: 'updates' } | { kind: 'new-channel' } | { kind: 'channel-members'; id: string } | null

/** How a bot's browser is showing: beside the chat or filling the window, and whose window (null: the chat's own). */
interface PaneState {
  full: boolean
  threadId: string | null
}

function savedPaneWidth(): number {
  try {
    return Number(localStorage.getItem('openkumi.paneWidth')) || 0
  } catch {
    return 0
  }
}

export function App() {
  const current = useRoute()
  // The settings are laid over the chat that was showing, which stays as it was underneath.
  const lastChat = useRef<Route>(current)
  if (!current.settings) lastChat.current = current
  const route = current.settings ? lastChat.current : current
  // A page that shows in the conversation's place.
  const page = route.today || !!route.artifacts || !!route.automations || !!route.stats || !!route.channel
  const prefs = usePrefs()
  const autoPip = prefs.autoOpenBrowser
  const mode = useAppearance()
  const bots = useStore((s) => s.bots)
  const threads = useStore((s) => s.threads)
  const loaded = useStore((s) => s.loaded)
  const connected = useStore((s) => s.connected)
  const refused = useStore((s) => s.refused)
  // The server and this app cannot work together until one of them is updated (see @openkumi/shared/protocol).
  const unfit = useStore((s) => s.outdated || s.newer)
  const failures = useStore((s) => s.failures)
  const app = useDesktop()
  // OpenKumi on this computer stopped answering, or has a new access code: the app looks again by
  // itself, which starts it if it is gone and reads the code again if it is there.
  const stale = app.current === 'local' && app.local.state === 'running' && (refused || failures >= 2)
  useEffect(() => {
    if (stale) void desktop.retry().catch(() => {})
  }, [stale])
  const browsers = useStore((s) => s.browsers)
  // Which bots have their browser pane showing, and how. Each bot's pane is independent.
  const [panes, setPanes] = useState<Record<string, PaneState | undefined>>({})
  /** Brings a bot's conversation out from under its browser, when that fills the window. */
  const reveal = (botId: string) => setPanes((all) => (all[botId]?.full ? { ...all, [botId]: { ...all[botId]!, full: false } } : all))
  // The thread whose window floats over each bot's chat, in picture in picture.
  const [pips, setPips] = useState<Record<string, string | undefined>>({})
  // Threads whose floating window was closed: they stay closed until the bot asks for help in them.
  const dismissed = useRef(new Set<string>())
  const [paneWidth, setPaneWidth] = useState(savedPaneWidth)
  // The bot whose pane the user just opened by hand; only that one starts its browser by itself.
  const [autoStart, setAutoStart] = useState<string | null>(null)
  const [modal, setModal] = useState<Modal>(null)
  // Which screen is showing, by its name and never by what it shows, for the app's own telemetry.
  const showing = current.settings ? `settings/${current.settings[0] ?? 'general'}` : current.today ? 'today' : current.artifacts ? 'artifacts' : current.automations ? 'automations' : current.stats ? current.stats : current.channel ? 'channel' : 'chat'
  useEffect(() => {
    if (loaded) screen(showing)
  }, [loaded, showing])
  // The window's search (Palette.tsx): ⌘K wherever the keyboard is, Search… in the menu bar, or Search in the sidebar.
  const [searching, setSearching] = useState(false)
  const showable = useRef(false)
  showable.current = loaded && !refused && !unfit
  useEffect(() => {
    // Not over a dialog, which has the keyboard; nor before there is anything to search.
    const toggle = () => setSearching((open) => (open ? false : showable.current && !document.querySelector('.backdrop')))
    // The app passes ⌘K on, taken before the window or the menu could see it, and Search… from its menu.
    const stop = desktop?.onPalette?.(toggle)
    // A ⌘K that reaches the window all the same (from an app that does not pass it on) is taken here,
    // first, so that a bot's browser does not get it too.
    const key = (e: KeyboardEvent) => {
      if (!isCommand(e) || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      e.stopPropagation()
      // Held down, it opens once.
      if (!e.repeat) toggle()
    }
    window.addEventListener('keydown', key, true)
    return () => (stop?.(), window.removeEventListener('keydown', key, true))
  }, [])
  // ⌘1–9 open the first nine bots listed from anywhere (not the hidden ones); holding ⌘ shows their numbers in the sidebar.
  const order = useBotOrder().listed
  const numbers = useBotNumbers(order.map((b) => b.id), loaded && !refused && !unfit, (botId) => (setSearching(false), reveal(botId)))
  // The sidebar is a slide-out drawer on narrow screens.
  const [navOpen, setNavOpen] = useState(false)
  // A narrow window's drawer closes as what shows changes, and as the settings open over it (the drawer would stay in reach of the keyboard under them).
  useEffect(() => setNavOpen(false), [route.botId, route.threadId, route.today, route.stats, route.channel?.id, !!current.settings])

  // A bot's address shows its conversation; a longer one shows a subagent's thread or an earlier conversation.
  // An address from before the bot's id changed names it by the one it had, until it is changed (useRoute).
  const routeBot = botById(bots, route.botId)
  const thread = threads.find((t) => t.id === route.threadId) ?? mainThread(threads, routeBot?.id ?? route.botId)
  // A subagent or run older than what the list holds is fetched, which puts it in the list.
  const missing = !!route.threadId && !threads.some((t) => t.id === route.threadId)
  useEffect(() => {
    if (missing && connected) loadThread(route.threadId).catch(() => {})
  }, [missing, connected, route.threadId])
  const bot = thread ? botById(bots, thread.botId) : routeBot
  // Reconnecting, or catching up on what changed while the connection was away, in the chat on screen too.
  const sync = useSync(thread?.id)

  // Land on the first bot, as the sidebar lists them, when the URL names nothing that exists.
  const first = order[0]?.id
  useEffect(() => {
    // Not while the settings are showing: they may have been opened directly, with no chat underneath yet.
    if (loaded && !current.settings && !page && !bot && first) navigate(first)
  }, [loaded, bot, first, current.settings, page])

  const pane = bot && !page ? panes[bot.id] : undefined
  // The pane shows the window of the thread the chat shows, unless one was docked from picture in picture.
  const chatBrowsing = browsingThread(threads, thread)?.id
  const paneThread = pane?.threadId ?? chatBrowsing

  // A window docked from picture in picture gives way to the chat's own when another chat is opened.
  useEffect(() => {
    if (bot) setPanes((all) => (all[bot.id]?.threadId ? { ...all, [bot.id]: { ...all[bot.id]!, threadId: null } } : all))
  }, [thread?.id])

  // A window the bot starts using floats over the chat, small; one where it asks for help always does.
  const previous = useRef<typeof browsers | null>(null)
  useEffect(() => {
    // Another environment starts from its own baseline.
    if (!loaded) return void (previous.current = null)
    // What windows were doing when the environment loaded is the baseline, not a reason to show one.
    const before = previous.current
    previous.current = browsers
    if (!before) return
    for (const [botId, browser] of Object.entries(browsers)) {
      for (const win of browser.windows ?? []) {
        if (!win.threadId) continue
        const was = before[botId]?.windows?.find((w) => w.id === win.id)
        const asked = !!win.request && win.request !== was?.request
        const used = win.usedAt > (was?.usedAt ?? 0)
        // One showing beside the chat or filling the window is in view already.
        const docked = (id: string | undefined) => !!pane && botId === bot?.id && id === paneThread
        if (docked(win.threadId)) continue
        if (asked) dismissed.current.delete(win.threadId)
        else if (!used || !autoPip || dismissed.current.has(win.threadId)) continue
        const thread = win.threadId
        // One that is floating already stays, unless the bot asks for help in another.
        setPips((all) => (all[botId] && !asked && windowOf(browser, all[botId]) && !docked(all[botId]) ? all : { ...all, [botId]: thread }))
      }
    }
  }, [browsers, loaded])

  // Keep the latest preview through Welcome, without interrupting an existing setup or sign-in.
  const [preview, setPreview] = useState<TemplateRequest>()
  useEffect(() => desktop?.onTemplate?.(setPreview), [])
  const database = useStore((s) => s.database)
  useEffect(() => {
    if (modal?.kind === 'templates' && modal.database !== database) setModal(null)
    if (!preview || !database || !loaded || refused || unfit || modal || searching) return
    // Sign-ins, among others, open their own dialog outside the main modal switch.
    const show = () => {
      if (document.querySelector('.backdrop')) return
      observer.disconnect()
      setModal({ kind: 'templates', request: preview, database })
      setPreview(undefined)
      setNavOpen(false)
    }
    const observer = new MutationObserver(show)
    observer.observe(document.body, { childList: true, subtree: true })
    show()
    return () => observer.disconnect()
  }, [preview, database, loaded, refused, unfit, modal, searching])

  // Nothing to show: no environment is chosen, the one chosen has not answered, or it has stopped
  // accepting the access code or is a version this app cannot work with, in which case nothing on
  // screen would work any more.
  if (!loaded || refused || unfit) return <Gate starter={starterById(preview?.id)?.name} />

  const showPane = !!pane
  const setPane = (botId: string, next: PaneState | undefined) => setPanes((all) => ({ ...all, [botId]: next }))
  const toggleBrowser = () => {
    if (!bot) return
    setPane(bot.id, showPane ? undefined : { full: false, threadId: null })
    setAutoStart(showPane ? null : bot.id)
    if (!showPane) screen('browser')
  }
  const pipThread = bot && !page ? pips[bot.id] : undefined
  const showPip = !!bot && !!pipThread && !(pane && paneThread === pipThread) && !!windowOf(browsers[bot.id], pipThread)
  /** Moves the floating window into the pane, optionally taking control of it on the way. */
  const dock = (full: boolean, take?: string) => {
    if (!bot || !pipThread) return
    setPane(bot.id, { full, threadId: pipThread === chatBrowsing ? null : pipThread })
    setPips((all) => ({ ...all, [bot.id]: undefined }))
    if (take) control(bot.id, take, 'take')
  }

  return (
    <div className="app">
      <Sidebar
        bot={page ? undefined : bot}
        thread={page ? undefined : thread}
        // The settings are laid over whatever was showing, beside the rail, where Settings is then lit.
        place={current.settings ? 'settings' : route.today ? 'today' : route.artifacts ? 'artifacts' : route.automations ? 'automations' : route.stats ? 'stats' : undefined}
        list={!route.today && !route.artifacts && !route.automations && !route.stats}
        channelId={route.channel?.id}
        openModal={(m) => (setNavOpen(false), setModal(m))}
        openSearch={() => setSearching(true)}
        numbers={numbers && !searching}
        open={navOpen}
        covered={!!current.settings}
        close={() => setNavOpen(false)}
      />
      {navOpen && <div className="scrim" onClick={() => setNavOpen(false)} />}
      {/* Under the settings, out of reach of the keyboard, which goes from the rail to them. */}
      <main
        inert={!!current.settings}
        className={`chat ${pane && !pane.full ? 'with-pane' : ''}`}
        style={{
          ...(pane && !pane.full && paneWidth ? { '--pane-width': `${paneWidth}px` } : undefined),
          // A bot's conversation in its mascot's colour, when the person has bots in their own colour.
          ...(bot && !page ? botTokens(bot, mode, prefs.botColors) : undefined),
        } as React.CSSProperties}
      >
        {route.today ? (
          <Today key={database} openNav={() => setNavOpen(true)} covered={!!current.settings || searching || !!modal || navOpen}
            openChat={(botId, threadId, itemId) => (navigate(botId, threadId, itemId), reveal(botId))} />
        ) : route.artifacts ? (
          <Artifacts path={route.artifacts} openNav={() => setNavOpen(true)} />
        ) : route.automations ? (
          <Automations path={route.automations} openNav={() => setNavOpen(true)} />
        ) : route.stats ? (
          <Stats tab={route.stats} openNav={() => setNavOpen(true)} />
        ) : route.channel ? (
          <ChannelView key={route.channel.id} id={route.channel.id} files={route.channel.files} path={route.channel.path} openNav={() => setNavOpen(true)} covered={!!current.settings} />
        ) : bot ? (
          <>
            <Chat
              // A bot's own conversation is one view, whichever thread holds it at the moment.
              key={`chat:${thread && thread.id !== mainThread(threads, bot.id)?.id ? thread.id : bot.id}`}
              bot={bot}
              thread={thread}
              focus={thread?.id === route.threadId ? route.itemId : 0}
              browserOpen={showPane}
              toggleBrowser={toggleBrowser}
              openNav={() => setNavOpen(true)}
              covered={!!current.settings || !!pane?.full}
            />
            {/* Outside the keyed Chat so switching chats does not reload the browser view. */}
            {pane && (
              <BrowserPane
                key={`browser:${bot.id}`}
                bot={bot}
                threadId={paneThread}
                other={paneThread !== chatBrowsing}
                full={pane.full}
                setFull={(full) => setPane(bot.id, { ...pane, full })}
                popOut={() => {
                  if (!paneThread) return
                  dismissed.current.delete(paneThread)
                  setPips((all) => ({ ...all, [bot.id]: paneThread }))
                  setPane(bot.id, undefined)
                }}
                close={() => setPane(bot.id, undefined)}
                setWidth={setPaneWidth}
                autoStart={autoStart === bot.id}
                clearAutoStart={() => setAutoStart(null)}
              />
            )}
            {showPip && (
              <BrowserPip
                key={`pip:${pipThread}`}
                bot={bot}
                threadId={pipThread}
                dock={dock}
                close={() => {
                  dismissed.current.add(pipThread)
                  setPips((all) => ({ ...all, [bot.id]: undefined }))
                }}
              />
            )}
          </>
        ) : (
          <div className="parts">
            <header>
              <button className="icon menu" aria-label={t('Menu')} onClick={() => setNavOpen(true)}><Icon name="menu" size={18} /></button>
            </header>
            <div className="scroller"><div className="empty"><p>{t('Create a bot to get started.')}</p></div></div>
          </div>
        )}
      </main>
      {current.settings && <SettingsView path={current.settings} newBot={() => setModal({ kind: 'new-bot' })} openUpdates={() => setModal({ kind: 'updates' })} />}
      {/* A bot made from the settings is opened there, ready to be set up; otherwise its chat opens. */}
      {modal?.kind === 'templates' && modal.database === database && <Templates request={modal.request} database={database} close={() => setModal(null)} blank={() => setModal({ kind: 'new-bot' })} />}
      {modal?.kind === 'new-bot' && <NewBot browse={() => setModal({ kind: 'templates', database })} close={() => setModal(null)} created={(made) => ((current.settings ? openSettings('bots', made.id) : navigate(made.id)), setModal(null))} />}
      {modal?.kind === 'new-channel' && <NewChannel close={() => setModal(null)} />}
      {modal?.kind === 'channel-members' && <ChannelMembers id={modal.id} close={() => setModal(null)} />}
      {/* Everything there is to update, opened from the arrow at the foot of the sidebar. */}
      {modal?.kind === 'updates' && <UpdatesDialog close={() => setModal(null)} />}
      {searching && (
        <Palette
          close={() => setSearching(false)}
          // The chat in view: not under the settings, a page in its place, or its browser filling the window.
          current={page || current.settings || pane?.full ? undefined : bot}
          browserOpen={showPane}
          openBrowser={(botId) => {
            if (botId !== bot?.id || page || current.settings) navigate(botId)
            setPane(botId, { full: false, threadId: null })
            setAutoStart(botId)
            screen('browser')
          }}
          openChat={(botId, threadId, itemId) => (navigate(botId, threadId, itemId), reveal(botId))}
          newBot={() => setModal({ kind: 'new-bot' })}
        />
      )}
      {/* The one question a server has for its owner, put once (see Telemetry.tsx). */}
      {!modal && <TelemetryQuestion />}
      {/* And the one this computer has, put once where the welcome did not ask it (see LoginItem.tsx). */}
      {!modal && <LoginQuestion />}
      {/* A call goes on whatever the window shows. */}
      <CallPanel />
      {sync && <div className="toast" role="status"><span className="spinner" aria-hidden />{t(SYNC_WORDS[sync])}</div>}
    </div>
  )
}
