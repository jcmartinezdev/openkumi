import { type DragEvent, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import type { Bot, BotSort, Thread } from '@openkumi/shared'
import { type Attention, MARK_WORDS, attentionOf } from '@openkumi/client/attention'
import { useWaiting } from '@openkumi/client/briefing'
import { BOT_SORTS, useBotOrder } from '@openkumi/client/bots'
import { decline, hideChannel, join, personName, rowMark, useChannelLists, useHasChannels, usePeople, useMe } from '@openkumi/client/channels'
import { t, tx } from '@openkumi/client/i18n'
import type { Channel } from '@openkumi/shared'
import { ChannelTile } from './Channel'
import { starterById } from '@openkumi/shared/templates'
import { draftsFor } from './templateDraft'
import type { Modal } from './App'
import { Icon } from './Icon'
import { channelAddress, openArtifact, statsAddress, todayAddress, mainThread, openChannel, openSettings, recentSubagents, rootOf, useStore } from './store'
import { BotHead } from './Mascot'
import { getPrefs, setPrefs, usePrefs } from './prefs'
import { mac, withCommand } from './shortcuts'
import { Switcher } from './Switcher'
import { UpdateArrow, useLookingAtServers } from './Updates'

export function StatusDot({ thread }: { thread: Thread }) {
  if (thread.status === 'running') return <span className="spinner" aria-label={t('Working')} />
  if (thread.status === 'error') return <span className="dot error" aria-label={t('Failed')} />
  return null
}

/**
 * What a bot has for its owner, at the end of its row (@openkumi/client/attention): that it needs
 * them or has something to be read now, in words; that it is at work or failed; or when something
 * last happened in its conversation, with a dot before it when that is still to be read.
 */
export function BotMark({ attention, at }: { attention: Attention; at?: number }) {
  switch (attention.mark) {
    case 'needs':
      return <span className="pill mark warn">{MARK_WORDS.needs}</span>
    case 'read':
      return <span className="pill mark new">{MARK_WORDS.read}</span>
    case 'working':
      return <span className="spinner" aria-label={MARK_WORDS.working} />
    case 'failed':
      return <span className="dot error" aria-label={MARK_WORDS.failed} />
    default:
      return at === undefined ? null : (
        <>
          {attention.mark === 'new' && <span className="dot new" aria-label={MARK_WORDS.new} />}
          <span className="time">{ago(at)}</span>
        </>
      )
  }
}

export function ago(time: number): string {
  const minutes = Math.floor((Date.now() - time) / 60_000)
  if (minutes < 1) return t('now')
  if (minutes < 60) return t('{count}m', { count: minutes })
  if (minutes < 60 * 24) return t('{count}h', { count: Math.floor(minutes / 60) })
  return t('{count}d', { count: Math.floor(minutes / (60 * 24)) })
}

/** A place in the window that is not a bot's conversation or a channel: lit on the rail while it shows. */
export type Place = 'today' | 'artifacts' | 'automations' | 'stats' | 'settings'

interface Props {
  bot?: Bot
  thread?: Thread
  /** The place showing, if not a bot's conversation or a channel (then the bots' tab is). */
  place?: Place
  /** The bots are listed beside the rail: their tab is showing, perhaps under the settings, which then take the list's place. */
  list: boolean
  /** The channel showing, if one is. */
  channelId?: string
  openModal: (m: Modal) => void
  /** Opens the window's search (Palette.tsx). */
  openSearch: () => void
  /** ⌘ is held: each of the first nine bots shows the number that opens it (shortcuts.ts). */
  numbers: boolean
  /** Drawer state on narrow screens. */
  open: boolean
  /** The settings are open in the list's place: the list under them is out of reach of the keyboard, as of the pointer, and the rail beside them is not. */
  covered: boolean
  close: () => void
}

/** What each order of the bots does, said under its name where it is chosen. */
const SORT_HINTS: Record<BotSort, string> = {
  created: t('The oldest bot first'),
  recent: t('The one you last talked with first'),
  manual: t('Drag the bots into place'),
}

/** The button over the list of bots that chooses their order. */
function SortMenu({ sort, choose }: { sort: BotSort; choose: (sort: BotSort) => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  // A click anywhere else closes it.
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  return (
    <div className="sort" ref={box} onKeyDown={(e) => e.key === 'Escape' && open && (e.stopPropagation(), setOpen(false))}>
      <button className="icon small" title={t('Order of the bots')} aria-label={t('Order of the bots')} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="sort" size={14} />
      </button>
      {open && (
        <div className="sort-menu" role="menu" aria-label={t('Order of the bots')}>
          <h4>{t('Order of the bots')}</h4>
          {BOT_SORTS.map(([value, label]) => (
            <button key={value} role="menuitemradio" aria-checked={sort === value} className="sort-item" onClick={() => (setOpen(false), choose(value))}>
              <span className="grow">
                {label}
                <small>{SORT_HINTS[value]}</small>
              </span>
              {sort === value && <Icon name="check" size={14} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Where a row's menu opens. */
interface Spot {
  x: number
  y: number
}

/** Where to open a row's menu: at the pointer, or, from the keyboard (the menu key, or Shift+F10) and from a button, under what was pressed. */
function spotOf(e: ReactMouseEvent<HTMLElement>): Spot {
  const box = e.currentTarget.getBoundingClientRect()
  return e.type === 'contextmenu' && (e.clientX || e.clientY) ? { x: e.clientX, y: e.clientY } : { x: box.left + (e.type === 'contextmenu' ? 24 : 0), y: box.bottom }
}

/** The menu of a row in the sidebar, whose items are its `children`. Escape, or a press anywhere else, closes it. */
function RowMenu({ at, label, close, children }: { at: Spot; label: string; close: () => void; children: ReactNode }) {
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
  // Kept inside the window.
  const style = { left: Math.max(4, Math.min(at.x, window.innerWidth - 244)), top: Math.max(4, Math.min(at.y, window.innerHeight - 112)) }
  return (
    <div ref={box} className="sort-menu bot-menu" role="menu" aria-label={label} style={style}>
      {children}
    </div>
  )
}

/**
 * What a bot's row offers on a right-click: hiding it from the list, or listing it again, and its
 * settings. The main assistant is always listed.
 */
function BotMenu({ bot, at, main, hidden, hide, settings, close }: { bot: Bot; at: Spot; main: boolean; hidden: boolean; hide: () => void; settings: () => void; close: () => void }) {
  return (
    <RowMenu at={at} label={bot.name} close={close}>
      <button role="menuitem" className="sort-item" disabled={main} onClick={() => (close(), hide())}>
        <Icon name={hidden ? 'eye' : 'eyeOff'} size={15} />
        <span className="grow">
          {hidden ? t('Show in the sidebar') : t('Hide from the sidebar')}
          <small>{main ? t('Your main assistant is always listed') : hidden ? t('Back among your bots, where it was') : t('For a bot you use through your other bots')}</small>
        </span>
      </button>
      <button role="menuitem" className="sort-item" onClick={() => (close(), settings())}>
        <Icon name="sliders" size={15} />
        <span className="grow">{t('Bot settings')}</span>
      </button>
    </RowMenu>
  )
}

/** What a channel's row offers, on a right-click or from its button: hiding it from the list, or listing it again, and who is in it. */
function ChannelMenu({ channel, at, hidden, hidable, hide, members, close }: { channel: Channel; at: Spot; hidden: boolean; hidable: boolean; hide: () => void; members: () => void; close: () => void }) {
  return (
    <RowMenu at={at} label={`#${channel.name}`} close={close}>
      {hidable && (
        <button role="menuitem" className="sort-item" onClick={() => (close(), hide())}>
          <Icon name={hidden ? 'eye' : 'eyeOff'} size={15} />
          <span className="grow">
            {hidden ? t('Show in the sidebar') : t('Hide from the sidebar')}
            <small>{hidden ? t('Back among your channels') : t('For a channel your bots use between them')}</small>
          </span>
        </button>
      )}
      <button role="menuitem" className="sort-item" onClick={() => (close(), members())}>
        <Icon name="people" size={15} />
        <span className="grow">{t('Members')}</span>
      </button>
    </RowMenu>
  )
}

/** A bot being dragged to another place in the list, and the bot it would be put before or after. */
interface Dragging {
  id: string
  over: string | null
  after: boolean
}

/**
 * The sidebar: a rail with the window's tabs (the bots, Today, the artifacts, as the iPhone has them
 * in its tab bar, then the automations and the stats), with Settings alone at its foot; whose bots
 * these are is the mark at its top. Beside the rail, while the bots' tab is showing, the bots, one
 * row each: a bot has a single conversation, so there is nothing to pick beneath it. The other tabs
 * have the whole window, and the settings are laid over all of it, rail included. What the owner
 * hid, bots they use through their other bots and channels their bots use between them, is pinned
 * at the foot of the list under Hidden, folded away unless it is opened (on this device).
 */
export function Sidebar({ bot, thread, place, list, channelId, openModal, openSearch, numbers, open, covered, close }: Props) {
  const { listed: bots, hidden, sort, choosable, hidable, choose, move, hide } = useBotOrder()
  // The main assistant, the first bot as the server sends them, is always listed.
  const mainBotId = useStore((s) => s.bots[0]?.id)
  const { listed: channels, hidden: hiddenChannels, archived, hidable: channelsHidable } = useChannelLists()
  const { hiddenOpen } = usePrefs()
  const threads = useStore((s) => s.threads)
  const browsers = useStore((s) => s.browsers)
  const queue = useStore((s) => s.queue)
  const root = thread && rootOf(threads, thread)
  // A subagent may run as another bot; the conversation it belongs to decides which bot is current.
  const currentBotId = root?.botId ?? bot?.id
  // The bots' tab goes back to the bot that was open last, else to the first.
  const lastBot = useRef<string | undefined>(undefined)
  if (currentBotId) lastBot.current = currentBotId
  const botsHref = `#/${lastBot.current ?? bots[0]?.id ?? hidden[0]?.id ?? ''}`
  // Today counts the bots that wait for their owner, as many as it shows first.
  const waiting = useWaiting().length
  const available = useStore((s) => !!s.artifacts)
  const failed = (e: Error) => alert(e.message)
  // Here, not in the arrow: the settings show an arrow of their own while this one stays put underneath.
  useLookingAtServers()

  // A hidden bot or channel opened from anywhere else (the search, a notification, another bot's
  // answer), or hidden while it is open, unfolds Hidden: its row stays in sight.
  const currentHidden = channelId ? hiddenChannels.some((c) => c.id === channelId) : hidden.some((b) => b.id === currentBotId)
  useEffect(() => {
    if (currentHidden && !getPrefs().hiddenOpen) setPrefs({ hiddenOpen: true })
  }, [currentBotId, channelId, currentHidden])
  // Folded, Hidden says when one of its bots needs its owner or has something for them to read now.
  // What else a hidden bot says is mostly to the bots that use it. So does a channel where someone names them.
  const mentioned = hiddenChannels.find((c) => c.mentioned)
  const calling = hidden
    .map((b) => ({ bot: b, attention: attentionOf(b.id, { threads, browsers, queue }) }))
    .sort((a, b) => Number(b.attention.mark === 'needs') - Number(a.attention.mark === 'needs'))
    .find((h) => h.attention.mark === 'needs' || h.attention.mark === 'read')

  const [menu, setMenu] = useState<(Spot & { bot: Bot }) | (Spot & { channel: Channel }) | null>(null)
  const closeMenu = useRef(() => setMenu(null)).current
  const openMenu = (e: ReactMouseEvent<HTMLElement>, b: Bot) => {
    // A server from before bots could be hidden has nothing to offer here.
    if (!hidable) return
    e.preventDefault()
    setMenu({ bot: b, ...spotOf(e) })
  }
  const openChannelMenu = (e: ReactMouseEvent<HTMLElement>, channel: Channel) => (e.preventDefault(), setMenu({ channel, ...spotOf(e) }))

  // In the owner's own order a bot is dragged to its place, or moved a place with Alt and an arrow.
  const manual = sort === 'manual' && bots.length > 1
  const [drag, setDrag] = useState<Dragging | null>(null)
  const over = (id: string, after: boolean) => drag && (drag.over !== id || drag.after !== after) && setDrag({ ...drag, over: id, after })
  const drop = (e: DragEvent) => {
    if (!drag) return
    e.preventDefault()
    setDrag(null)
    if (!drag.over || drag.over === drag.id) return
    const rest = bots.filter((b) => b.id !== drag.id)
    void move(drag.id, rest.findIndex((b) => b.id === drag.over) + (drag.after ? 1 : 0)).catch(failed)
  }
  const nudge = (e: KeyboardEvent, id: string, place: number) => {
    if (!manual || !e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
    e.preventDefault()
    const to = place + (e.key === 'ArrowUp' ? -1 : 1)
    if (to < 0 || to >= bots.length) return
    void move(id, to).catch(failed)
    // The row is put elsewhere in the page, which can take the keyboard away from it.
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`.sidebar a[data-bot="${CSS.escape(id)}"]`)?.focus())
  }

  /** A bot's row, with its subagents beneath it while it is the one open. A hidden one is not dragged or numbered. */
  const row = (b: Bot, place: number, tucked = false) => {
    const main = mainThread(threads, b.id)
    const current = b.id === currentBotId
    // What its subagents are doing shows under the bot being looked at, and in the mark of every bot.
    const subagents = main ? recentSubagents(threads, main) : []
    const attention = attentionOf(b.id, { threads, browsers, queue })
    const dragged = manual && !tucked
    return (
      <section
        key={b.id}
        className={`group ${drag?.id === b.id ? 'dragging' : drag?.over === b.id ? (drag.after ? 'drop-after' : 'drop-before') : ''}`}
        onDragOver={drag && !tucked ? (e) => {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          // Measured on the bot's own row: over the subagents listed beneath it is after it.
          const box = e.currentTarget.firstElementChild!.getBoundingClientRect()
          over(b.id, e.clientY > box.top + box.height / 2)
        } : undefined}
      >
        <div
          className="item"
          draggable={dragged}
          onContextMenu={(e) => openMenu(e, b)}
          onDragStart={dragged ? (e) => {
            e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer.setData('text/plain', b.name)
            // A frame later, so that what is carried is drawn as the row was.
            requestAnimationFrame(() => setDrag({ id: b.id, over: null, after: false }))
          } : undefined}
          onDragEnd={() => setDrag(null)}
        >
          <a
            data-bot={b.id}
            // The row is what is dragged, not its address.
            draggable={dragged ? false : undefined}
            aria-keyshortcuts={dragged ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
            onKeyDown={(e) => !tucked && nudge(e, b.id, place)}
            // Lit for its conversation and its earlier ones; a subagent listed beneath it is lit instead.
            className={`row bot ${tucked ? 'tucked' : ''} ${current && !subagents.some((t) => t.id === thread?.id) ? 'active' : ''}`}
            href={`#/${b.id}`}
            aria-current={current ? 'page' : undefined}
            // Why it needs its owner, or what there is to read, in the bot's own few words.
            title={attention.reason ? `${MARK_WORDS[attention.mark!]}: ${attention.reason}` : undefined}
            onClick={close}
          >
            <BotHead bot={b} />
            <span className="grow name">{b.name}</span>
            <span className="meta">{numbers && !tucked && place < 9 ? <kbd className="bot-number">{withCommand(String(place + 1))}</kbd> : <BotMark attention={attention} at={main?.updatedAt} />}</span>
          </a>
          {tucked ? (
            <span className="reveals">
              <button className="icon" title={t('Show in the sidebar')} aria-label={t('Show {name} in the sidebar', { name: b.name })} onClick={() => void hide(b.id, false).catch(failed)}>
                <Icon name="eye" size={15} />
              </button>
              <button className="icon" title={t('Bot settings')} aria-label={t('Settings for {name}', { name: b.name })} onClick={() => (close(), openSettings('bots', b.id))}>
                <Icon name="more" />
              </button>
            </span>
          ) : (
            <button className="icon reveal" title={t('Bot settings')} aria-label={t('Settings for {name}', { name: b.name })} onClick={() => (close(), openSettings('bots', b.id))}>
              <Icon name="more" />
            </button>
          )}
        </div>
        {current && subagents.map((t) => (
          <a
            key={t.id}
            className={`row thread sub ${t.id === thread?.id ? 'active' : ''}`}
            href={`#/${t.botId}/${t.id}`}
            aria-current={t.id === thread?.id ? 'page' : undefined}
            onClick={close}
          >
            <Icon name={t.kind === 'automation' ? 'clock' : t.kind === 'channel' ? 'hash' : 'agents'} size={13} />
            <span className="grow title">{t.title}</span>
            <span className="meta"><StatusDot thread={t} /></span>
          </a>
        ))}
      </section>
    )
  }

  return (
    <nav className={`sidebar ${open ? 'open' : ''} ${numbers ? 'numbers' : ''} ${list ? 'listing' : ''}`}>
      <div className="rail">
        {/* Whose bots these are, and on which computer, by name: switched here, for everyone on this computer and the other computers. */}
        <Switcher compact picked={close} />
        <div className="rail-tabs" role="group" aria-label={t('Tabs')}>
          <RailTab name="bots" icon="message" label={t('Bots')} on={!place} href={botsHref} close={close} />
          <RailTab name="today" icon="sun" label={t('Today')} on={place === 'today'} href={todayAddress} badge={waiting} said={waiting ? t('{tab}, {count} waiting', { tab: t('Today'), count: waiting }) : undefined} className="side-today" close={close} />
          {available && <RailTab name="artifacts" icon="layers" label={t('Artifacts')} on={place === 'artifacts'} onClick={() => openArtifact()} close={close} />}
          <AutomationsTab on={place === 'automations'} close={close} />
          <RailTab name="stats" icon="chart" label={t('Stats')} on={place === 'stats'} href={statsAddress()} close={close} />
        </div>
        <span className="grow" />
        <RailFoot on={place === 'settings'} openUpdates={() => openModal({ kind: 'updates' })} close={close} />
      </div>
      {list && (
        <div className="panel" inert={covered}>
          <div className="panel-head">
            <span className="panel-title">{t('Bots')}</span>
            <span className="grow" />
            {/* With more than one bot, of any kind, their order is chosen here. */}
            {choosable && bots.length + hidden.length > 1 && <SortMenu sort={sort} choose={(next) => void choose(next).catch(failed)} />}
            {/* The window's search, which ⌘K opens from anywhere: said where the pointer rests on it. */}
            <button
              className="icon side-search"
              title={`${t('Search')}  ${withCommand('K')}`}
              aria-label={t('Search')}
              aria-keyshortcuts={mac ? 'Meta+K' : 'Control+K'}
              onClick={() => (close(), openSearch())}
            >
              <Icon name="search" size={16} />
            </button>
            <button className="icon" title={t('New bot')} aria-label={t('New bot')} onClick={() => openModal({ kind: 'new-bot' })}>
              <Icon name="plus" size={17} />
            </button>
          </div>
          <div
            className="side-scroll"
            // Below the last bot is the end of the list.
            onDragOver={drag ? (e) => (e.preventDefault(), e.target === e.currentTarget && over(bots[bots.length - 1].id, true)) : undefined}
            onDrop={drop}
          >
            {bots.map((b, i) => row(b, i))}
            <PendingTemplates openModal={openModal} />
            <Channels listed={channels} none={!channels.length && !hiddenChannels.length} current={channelId} openModal={openModal} openMenu={openChannelMenu} close={close} />
          </div>
          <ArchivedChannels archived={archived} current={channelId} close={close} />
          {hidden.length + hiddenChannels.length > 0 && (
            <div className="hidden-bots">
              <button
                className="hidden-head"
                aria-expanded={hiddenOpen}
                title={hiddenOpen ? t('Fold the bots and channels you hid') : t('Show the bots and channels you hid')}
                onClick={() => setPrefs({ hiddenOpen: !hiddenOpen })}
              >
                <Icon name="chevron" size={12} />
                <span>{t('Hidden')}</span>
                <span className="hidden-count">{hidden.length + hiddenChannels.length}</span>
                <span className="grow" />
                {!hiddenOpen && mentioned && <span className="ch-at" title={`#${mentioned.name}`} aria-label={t('Someone mentions you in #{channel}', { channel: mentioned.name })}>@</span>}
                {!hiddenOpen && calling && (
                  <span className={`pill mark ${calling.attention.mark === 'needs' ? 'warn' : 'new'}`} title={`${calling.bot.name}: ${calling.attention.reason}`}>
                    {MARK_WORDS[calling.attention.mark!]}
                  </span>
                )}
              </button>
              {hiddenOpen && (
                <div className="hidden-list">
                  {hidden.map((b) => row(b, -1, true))}
                  {hiddenChannels.map((c) => <ChannelRow key={c.id} channel={c} current={c.id === channelId} close={close} openMenu={openChannelMenu} hidden />)}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {menu && 'channel' in menu && (
        <ChannelMenu
          channel={menu.channel}
          at={menu}
          hidden={hiddenChannels.some((c) => c.id === menu.channel.id)}
          hidable={channelsHidable}
          hide={() => void hideChannel(menu.channel.id, !hiddenChannels.some((c) => c.id === menu.channel.id)).catch(failed)}
          members={() => (close(), openModal({ kind: 'channel-members', id: menu.channel.id }))}
          close={closeMenu}
        />
      )}
      {menu && 'bot' in menu && (
        <BotMenu
          bot={menu.bot}
          at={menu}
          main={menu.bot.id === mainBotId}
          hidden={hidden.some((b) => b.id === menu.bot.id)}
          hide={() => void hide(menu.bot.id, !hidden.some((b) => b.id === menu.bot.id)).catch(failed)}
          settings={() => (close(), openSettings('bots', menu.bot.id))}
          close={closeMenu}
        />
      )}
    </nav>
  )
}

/**
 * The channels this person is in or is asked to join, under the bots: places on this computer
 * where people and their bots post. An invitation is answered from its row. The ones they hid, and
 * the archived ones, fold away at the foot of the sidebar.
 */
function Channels({ listed, none, current, openModal, openMenu, close }: { listed: Channel[]; /** There is not one yet, hidden or listed. */ none: boolean; current?: string; openModal: (m: Modal) => void; openMenu: OpenChannelMenu; close: () => void }) {
  const has = useHasChannels()
  // A server from before channels has none to show, and nowhere to make one.
  if (!has) return null
  return (
    <div className="side-channels">
      <div className="side-caption in-scroll">
        <span className="grow">{t('Channels')}</span>
        <button className="icon small" title={t('New channel')} aria-label={t('New channel')} onClick={() => (close(), openModal({ kind: 'new-channel' }))}>
          <Icon name="plus" size={14} />
        </button>
      </div>
      {listed.map((c) => (c.me === 'invited' ? <InvitationRow key={c.id} channel={c} current={c.id === current} close={close} /> : <ChannelRow key={c.id} channel={c} current={c.id === current} close={close} openMenu={openMenu} />))}
      {none && (
        <button className="row side-empty" onClick={() => (close(), openModal({ kind: 'new-channel' }))}>
          <span className="grow">{t('Make a channel for your bots to share in')}</span>
        </button>
      )}
    </div>
  )
}

type OpenChannelMenu = (e: ReactMouseEvent<HTMLElement>, channel: Channel) => void

/**
 * A channel's row, slighter than a bot's: a # and its name, in bold while something in it is
 * unread, with how many are, or an @ when one of them names you. A hidden one is not counted. Its
 * menu opens on a right-click or from the button at its end; an archived one has none.
 */
function ChannelRow({ channel, current, close, hidden, openMenu }: { channel: Channel; current: boolean; close: () => void; hidden?: boolean; openMenu?: OpenChannelMenu }) {
  const mark = rowMark(channel, hidden)
  return (
    <div className="item" onContextMenu={openMenu && ((e) => openMenu(e, channel))}>
      <a
        className={`row channel ${mark.kind ? 'unread' : ''} ${current ? 'active' : ''}`}
        href={channelAddress(channel.id)}
        aria-current={current ? 'page' : undefined}
        title={channel.purpose || undefined}
        onClick={close}
      >
        <span className="ch-hash" aria-hidden><Icon name="hash" size={14} /></span>
        <span className="grow name">{channel.name}</span>
        <span className="meta">
          {mark.kind === 'mention' ? (
            <span className="ch-at" aria-label={t('{count} unread, one names you', { count: mark.count })}>@</span>
          ) : mark.kind === 'count' ? (
            <span className="ch-count" aria-label={t('{count} unread', { count: mark.count })}>{mark.count > 99 ? '99+' : mark.count}</span>
          ) : null}
        </span>
      </a>
      {openMenu && (
        <button className="icon reveal" title={t('Options')} aria-label={t('Options for #{channel}', { channel: channel.name })} aria-haspopup="menu" onClick={(e) => openMenu(e, channel)}>
          <Icon name="more" />
        </button>
      )}
    </div>
  )
}

/** A channel this person is asked to join: who asked, and Join or Decline, right there. */
function InvitationRow({ channel, current, close }: { channel: Channel; current: boolean; close: () => void }) {
  const me = useMe()
  const people = usePeople()
  const [busy, setBusy] = useState(false)
  const mine = channel.people.find((p) => p.person === me)
  const by = mine?.invitedBy ? personName(people, mine.invitedBy) : t('Someone')
  const act = (work: () => Promise<unknown>, then?: () => void) => {
    setBusy(true)
    work().then(then, (e) => alert(e.message)).finally(() => setBusy(false))
  }
  return (
    <div className={`side-invite ${current ? 'active' : ''}`}>
      <a className="side-invite-line" href={channelAddress(channel.id)} onClick={close}>
        <ChannelTile />
        <span className="grow name">{channel.name}</span>
      </a>
      <small>{t('{by} invited you', { by })}</small>
      <div className="side-invite-acts">
        <button className="primary small" disabled={busy} onClick={() => act(() => join(channel.id), () => openChannel(channel.id))}>{t('Join')}</button>
        <button className="small" disabled={busy} onClick={() => act(() => decline(channel.id))}>{t('Decline')}</button>
      </div>
    </div>
  )
}

/** The archived channels, folded away at the foot of the sidebar like the hidden bots: read-only, kept whole. */
function ArchivedChannels({ archived, current, close }: { archived: Channel[]; current?: string; close: () => void }) {
  const { archivedOpen } = usePrefs()
  // One opened from anywhere else unfolds them, so its row stays in sight.
  const opened = archived.some((c) => c.id === current)
  useEffect(() => {
    if (opened && !getPrefs().archivedOpen) setPrefs({ archivedOpen: true })
  }, [opened])
  if (!archived.length) return null
  return (
    <div className="hidden-bots">
      <button className="hidden-head" aria-expanded={archivedOpen} title={archivedOpen ? t('Fold the archived channels') : t('Show the archived channels')} onClick={() => setPrefs({ archivedOpen: !archivedOpen })}>
        <Icon name="chevron" size={12} />
        <span>{tx('archived channels', 'Archived')}</span>
        <span className="hidden-count">{archived.length}</span>
      </button>
      {archivedOpen && <div className="hidden-list">{archived.map((c) => <ChannelRow key={c.id} channel={c} current={c.id === current} close={close} />)}</div>}
    </div>
  )
}

/**
 * One of the rail's tabs: an icon, its name under it, and a number on the icon (how many bots wait
 * on Today). `said` is what it is called aloud, and where the pointer rests on it, when the name
 * alone does not say it all; `mark` is drawn over the icon.
 */
function RailTab({ name, icon, label, on, href, onClick, badge, said, className, mark, close }: {
  name: string
  icon: 'message' | 'sun' | 'layers' | 'clock' | 'chart' | 'sliders'
  label: string
  on: boolean
  href?: string
  onClick?: () => void
  badge?: number
  said?: string
  className?: string
  mark?: ReactNode
  close: () => void
}) {
  const body = (
    <>
      <span className="rail-icon">
        <Icon name={icon} size={19} />
        {!!badge && <span className="rail-badge">{badge > 99 ? '99+' : badge}</span>}
        {mark}
      </span>
      <span className="rail-label">{label}</span>
    </>
  )
  const common = {
    className: `rail-tab ${on ? 'on' : ''} ${className ?? ''}`,
    'aria-current': on ? ('page' as const) : undefined,
    'aria-label': said ?? label,
    title: said,
    'data-tab': name,
  }
  return href ? <a {...common} href={href} onClick={close}>{body}</a> : <button {...common} onClick={() => (close(), onClick?.())}>{body}</button>
}

/** The automations' tab: a ring turns round its clock while one runs; how many are on is said where the pointer rests on it. */
function AutomationsTab({ on, close }: { on: boolean; close: () => void }) {
  const count = useStore((s) => s.automations.filter((a) => a.enabled).length)
  const going = useStore((s) => s.threads.some((t) => t.kind === 'automation' && t.status === 'running'))
  const said = going ? t('Automations: one is running') : count ? t('Automations: {count} on', { count }) : undefined
  return <RailTab name="automations" icon="clock" label={t('Automations')} on={on} href="#/automations" said={said} mark={going && <span className="side-spin" aria-hidden />} close={close} />
}

/**
 * The foot of the rail: Settings, alone, with a dot while no model is connected (they open on
 * Providers then), and over it the arrow once something has a newer version.
 */
function RailFoot({ on, openUpdates, close }: { on: boolean; openUpdates: () => void; close: () => void }) {
  const connected = useStore((s) => s.providers.some((p) => p.connected))
  return (
    <div className="rail-foot">
      <UpdateArrow open={openUpdates} />
      <RailTab
        name="settings"
        icon="sliders"
        label={t('Settings')}
        on={on}
        said={connected ? undefined : t('Settings: connect a model')}
        mark={!connected && <span className="side-dot warn" />}
        onClick={() => openSettings(connected ? 'general' : 'providers')}
        close={close}
      />
    </div>
  )
}

function PendingTemplates({ openModal }: Pick<Props, 'openModal'>) {
  const database = useStore((s) => s.database)
  const drafts = draftsFor(database)
  if (!drafts.length) return null
  return <>
    <div className="side-caption">{t('Finish setup')}</div>
    {drafts.map(({ id }) => (
      <button key={id} className="row" onClick={() => openModal({ kind: 'templates', request: { id }, database })}>
        <Icon name="clock" size={15} /><span className="name">{starterById(id)!.name}</span>
      </button>
    ))}
  </>
}
