import { type DragEvent, type KeyboardEvent, type MouseEvent as ReactMouseEvent, useEffect, useRef, useState } from 'react'
import type { Bot, BotSort, Thread } from '@openkumi/shared'
import { ALPHA_NOTE } from '@openkumi/shared/alpha'
import { type Attention, MARK_WORDS, attentionOf } from '@openkumi/client/attention'
import { boardName } from '@openkumi/client/dashboards'
import { useWaiting } from '@openkumi/client/briefing'
import { BOT_SORTS, useBotOrder } from '@openkumi/client/bots'
import { decline, join, personName, rowMark, useChannels, useHasChannels, usePeople, useMe } from '@openkumi/client/channels'
import { t, tx } from '@openkumi/client/i18n'
import type { Channel } from '@openkumi/shared'
import { ChannelTile } from './Channel'
import { starterById } from '@openkumi/shared/templates'
import { draftsFor } from './templateDraft'
import type { Modal } from './App'
import { Icon } from './Icon'
import { channelAddress, openDashboard, statsAddress, todayAddress, mainThread, openChannel, openSettings, recentSubagents, rootOf, useStore } from './store'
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
export type Place = 'today' | 'dashboards' | 'automations' | 'stats' | 'settings'

interface Props {
  bot?: Bot
  thread?: Thread
  /** The place showing, if not a bot's conversation or a channel (then the bots' tab is). */
  place?: Place
  /** The bots are listed beside the rail: their tab, or the settings laid over it, is showing. */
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

/** The menu a right-click on a bot's row opens, where it opens. */
interface BotMenuAt {
  bot: Bot
  x: number
  y: number
}

/**
 * What a bot's row offers on a right-click: hiding it from the list, or listing it again, and its
 * settings. The main assistant is always listed.
 */
function BotMenu({ at, main, hidden, hide, settings, close }: { at: BotMenuAt; main: boolean; hidden: boolean; hide: () => void; settings: () => void; close: () => void }) {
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
    <div ref={box} className="sort-menu bot-menu" role="menu" aria-label={at.bot.name} style={style}>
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
    </div>
  )
}

/** A bot being dragged to another place in the list, and the bot it would be put before or after. */
interface Dragging {
  id: string
  over: string | null
  after: boolean
}

/**
 * The sidebar: a rail with the window's three tabs, as the iPhone has them in its tab bar (the bots,
 * Today, the dashboards), and under them the places that are not a tab (automations, stats,
 * settings); whose bots these are is the mark at its top. Beside the rail, while the bots' tab is
 * showing, the bots, one row each: a bot has a single conversation, so there is nothing to pick
 * beneath it. Today and the dashboards have the whole window. The bots their owner hid, ones they
 * use through their other bots, are pinned at the foot of the list under Hidden, folded away unless
 * it is opened (on this device).
 */
export function Sidebar({ bot, thread, place, list, channelId, openModal, openSearch, numbers, open, close }: Props) {
  const { listed: bots, hidden, sort, choosable, hidable, choose, move, hide } = useBotOrder()
  // The main assistant, the first bot as the server sends them, is always listed.
  const mainBotId = useStore((s) => s.bots[0]?.id)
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
  // A server from before dashboards has none to show. The dashboards' tab counts the alerts that are open.
  const boards = useStore((s) => !!s.dashboards)
  const alerts = useStore((s) => s.dashboards?.filter((d) => d.notice).length ?? 0)
  const failed = (e: Error) => alert(e.message)
  // Here, not in the arrow: the settings show an arrow of their own while this one stays put underneath.
  useLookingAtServers()

  // A hidden bot opened from anywhere else (the search, a notification, another bot's answer), or
  // hidden while it is open, unfolds Hidden: its row stays in sight.
  const currentHidden = hidden.some((b) => b.id === currentBotId)
  useEffect(() => {
    if (currentHidden && !getPrefs().hiddenOpen) setPrefs({ hiddenOpen: true })
  }, [currentBotId, currentHidden])
  // Folded, Hidden says when one of its bots needs its owner or has something for them to read now.
  // What else a hidden bot says is mostly to the bots that use it.
  const calling = hidden
    .map((b) => ({ bot: b, attention: attentionOf(b.id, { threads, browsers, queue }) }))
    .sort((a, b) => Number(b.attention.mark === 'needs') - Number(a.attention.mark === 'needs'))
    .find((h) => h.attention.mark === 'needs' || h.attention.mark === 'read')

  const [menu, setMenu] = useState<BotMenuAt | null>(null)
  const closeMenu = useRef(() => setMenu(null)).current
  const openMenu = (e: ReactMouseEvent<HTMLElement>, b: Bot) => {
    // A server from before bots could be hidden has nothing to offer here.
    if (!hidable) return
    e.preventDefault()
    // From the keyboard (the menu key, or Shift+F10) there is no pointer: it opens under the row.
    const box = e.currentTarget.getBoundingClientRect()
    setMenu(e.clientX || e.clientY ? { bot: b, x: e.clientX, y: e.clientY } : { bot: b, x: box.left + 24, y: box.bottom })
  }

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

  const tab = (name: 'bots' | 'today' | 'dashboards', icon: 'message' | 'sun' | 'table', label: string, on: boolean, extra: { href?: string; onClick?: () => void; badge?: number; said?: string; className?: string }) => {
    const body = (
      <>
        <span className="rail-icon">
          <Icon name={icon} size={19} />
          {!!extra.badge && <span className="rail-badge">{extra.badge > 99 ? '99+' : extra.badge}</span>}
        </span>
        <span className="rail-label">{label}</span>
      </>
    )
    const common = {
      className: `rail-tab ${on ? 'on' : ''} ${extra.className ?? ''}`,
      'aria-current': on ? ('page' as const) : undefined,
      'aria-label': extra.badge ? extra.said : label,
      'data-tab': name,
    }
    return extra.href ? <a {...common} href={extra.href} onClick={close}>{body}</a> : <button {...common} onClick={() => (close(), extra.onClick?.())}>{body}</button>
  }

  return (
    <nav className={`sidebar ${open ? 'open' : ''} ${numbers ? 'numbers' : ''} ${list ? 'listing' : ''}`}>
      <div className="rail">
        {/* Whose bots these are, and where: switched here, for everyone on this computer and the other computers. */}
        <Switcher compact picked={close} />
        {/* OpenKumi is an alpha; Settings › About says what that means. */}
        <button className="alpha-badge" title={ALPHA_NOTE} onClick={() => (close(), openSettings('about'))}>{t('Alpha')}</button>
        <div className="rail-tabs" role="group" aria-label={t('Tabs')}>
          {tab('bots', 'message', t('Bots'), !place, { href: botsHref })}
          {tab('today', 'sun', t('Today'), place === 'today', { href: todayAddress, badge: waiting, said: t('{tab}, {count} waiting', { tab: t('Today'), count: waiting }), className: 'side-today' })}
          {boards && tab('dashboards', 'table', boardName(), place === 'dashboards', { onClick: () => openDashboard(), badge: alerts, said: t('{tab}, {count} alerts', { tab: boardName(), count: alerts }) })}
        </div>
        <span className="grow" />
        <SidebarFoot place={place === 'automations' || place === 'stats' || place === 'settings' ? place : undefined} openUpdates={() => openModal({ kind: 'updates' })} close={close} />
      </div>
      {list && (
        <div className="panel">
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
            <Channels current={channelId} openModal={openModal} close={close} />
          </div>
          <ArchivedChannels current={channelId} close={close} />
          {hidden.length > 0 && (
            <div className="hidden-bots">
              <button
                className="hidden-head"
                aria-expanded={hiddenOpen}
                title={hiddenOpen ? t('Fold the bots you hid') : t('Show the bots you hid: ones you use through your other bots')}
                onClick={() => setPrefs({ hiddenOpen: !hiddenOpen })}
              >
                <Icon name="chevron" size={12} />
                <span>{t('Hidden')}</span>
                <span className="hidden-count">{hidden.length}</span>
                <span className="grow" />
                {!hiddenOpen && calling && (
                  <span className={`pill mark ${calling.attention.mark === 'needs' ? 'warn' : 'new'}`} title={`${calling.bot.name}: ${calling.attention.reason}`}>
                    {MARK_WORDS[calling.attention.mark!]}
                  </span>
                )}
              </button>
              {hiddenOpen && <div className="hidden-list">{hidden.map((b) => row(b, -1, true))}</div>}
            </div>
          )}
        </div>
      )}
      {menu && (
        <BotMenu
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
 * where people and their bots post. An invitation is answered from its row. The archived ones fold
 * away at the foot of the sidebar.
 */
function Channels({ current, openModal, close }: { current?: string; openModal: (m: Modal) => void; close: () => void }) {
  const channels = useChannels()
  const has = useHasChannels()
  // A server from before channels has none to show, and nowhere to make one.
  if (!has) return null
  const shown = channels.filter((c) => !c.archivedAt)
  return (
    <div className="side-channels">
      <div className="side-caption in-scroll">
        <span className="grow">{t('Channels')}</span>
        <button className="icon small" title={t('New channel')} aria-label={t('New channel')} onClick={() => (close(), openModal({ kind: 'new-channel' }))}>
          <Icon name="plus" size={14} />
        </button>
      </div>
      {shown.map((c) => (c.me === 'invited' ? <InvitationRow key={c.id} channel={c} current={c.id === current} close={close} /> : <ChannelRow key={c.id} channel={c} current={c.id === current} close={close} />))}
      {!shown.length && (
        <button className="row side-empty" onClick={() => (close(), openModal({ kind: 'new-channel' }))}>
          <span className="grow">{t('Make a channel to share with others here')}</span>
        </button>
      )}
    </div>
  )
}

/** A channel's row: its name, and an @ when something unread names you, how many are unread, or when it was last posted in. */
function ChannelRow({ channel, current, close, tucked }: { channel: Channel; current: boolean; close: () => void; tucked?: boolean }) {
  const mark = rowMark(channel)
  return (
    <a
      className={`row channel ${mark.kind && mark.kind !== 'invited' ? 'unread' : ''} ${tucked ? 'tucked' : ''} ${current ? 'active' : ''}`}
      href={channelAddress(channel.id)}
      aria-current={current ? 'page' : undefined}
      title={channel.purpose || undefined}
      onClick={close}
    >
      <ChannelTile />
      <span className="grow name">{channel.name}</span>
      <span className="meta">
        {mark.kind === 'mention' ? (
          <span className="ch-at" aria-label={t('{count} unread, one names you', { count: mark.count })}>@</span>
        ) : mark.kind === 'count' ? (
          <span className="ch-count" aria-label={t('{count} unread', { count: mark.count })}>{mark.count > 99 ? '99+' : mark.count}</span>
        ) : (
          <span className="time">{ago(channel.last?.at ?? channel.createdAt)}</span>
        )}
      </span>
    </a>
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
function ArchivedChannels({ current, close }: { current?: string; close: () => void }) {
  const archived = useChannels().filter((c) => c.archivedAt && c.me === 'joined')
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
      {archivedOpen && <div className="hidden-list">{archived.map((c) => <ChannelRow key={c.id} channel={c} current={c.id === current} close={close} tucked />)}</div>}
    </div>
  )
}

/**
 * The places that are not a bot's or a tab, as icons, and the arrow once something has a newer
 * version: at the foot of the sidebar's rail, one under the other, and of the settings' sections
 * when the rail is out of sight (a narrow window).
 */
export function SidebarFoot({ place, openUpdates, close }: { place?: 'automations' | 'stats' | 'settings'; openUpdates: () => void; close?: () => void }) {
  const automationCount = useStore((s) => s.automations.filter((a) => a.enabled).length)
  const runsGoing = useStore((s) => s.threads.some((t) => t.kind === 'automation' && t.status === 'running'))
  const connected = useStore((s) => s.providers.some((p) => p.connected))
  // Said in full where the line of icons only shows a number, or a ring turning.
  const automationsLabel = runsGoing ? t('Automations: one is running') : automationCount ? t('Automations: {count} on', { count: automationCount }) : t('Automations')
  const settingsLabel = connected ? t('Settings') : t('Settings: connect a model')
  const at = (here: typeof place) => (place === here ? { className: 'side-link on', 'aria-current': 'page' as const } : { className: 'side-link' })
  return (
    <div className="side-foot">
      <a {...at('automations')} href="#/automations" aria-label={automationsLabel} title={automationsLabel} onClick={close}>
        <span className="side-icon">
          <Icon name="clock" />
          {runsGoing && <span className="side-spin" aria-hidden />}
        </span>
        {automationCount > 0 && <span className="time">{automationCount}</span>}
      </a>
      <a {...at('stats')} href={statsAddress()} aria-label={t('Stats')} title={t('Stats')} onClick={close}>
        <Icon name="chart" />
      </a>
      {/* In the settings already, it stays on the page that is open, unless a model is still to be connected. */}
      <button {...at('settings')} aria-label={settingsLabel} title={settingsLabel} onClick={() => (place !== 'settings' || !connected) && (close?.(), openSettings(connected ? 'general' : 'providers'))}>
        <span className="side-icon">
          <Icon name="sliders" />
          {!connected && <span className="side-dot warn" />}
        </span>
      </button>
      <span className="grow" />
      <UpdateArrow open={openUpdates} />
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
