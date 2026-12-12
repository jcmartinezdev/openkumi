// What the bots have for their owner, shown outside the window by the app behind it: how many of
// them want the owner, as a count on the app's icon, and a notification for each bot that needs
// them or has something to be read now (see @openkumi/client/attention). A channel where someone
// mentions its person counts and is notified the same way (@openkumi/client/channels). The app shows a
// notification only while the window is not in front, and takes it back when the bot no longer waits.
import { attentionOf, noticeOf, wantsOwner } from '@openkumi/client/attention'
import { botById, hiddenIds } from '@openkumi/client/bots'
import { channelNotices } from '@openkumi/client/channels'
import type { Notice } from '@openkumi/shared/desktop'
import { desktop } from './desktop'
import { getPrefs, onPrefs } from './prefs'
import { type State, navigate, onState, openChannel, openDashboard, stateNow } from './store'

/** What the marks were last read from, and what the app was last told: most changes to the state change neither. */
let read: unknown[] = []
let told = ''
// A dashboard crossing has a durable ID. Keep the current notice while the app is running,
// but do not notify a second time when this window is reopened or changes environments.
const delivered = 'openkumi.dashboard-notices'
let previous = new Set<string>()
try {
  previous = new Set(JSON.parse(localStorage.getItem(delivered) ?? '[]'))
} catch {}
const visible = new Set<string>()

function tell(state: State) {
  const from = [state.loaded, state.bots, state.threads, state.browsers, state.queue, state.settings.hiddenBots, getPrefs().notifications, state.channels, state.people, state.dashboards]
  if (from.every((part, i) => part === read[i])) return
  read = from
  let count = 0
  const notices: Notice[] = []
  const hidden = hiddenIds(state.bots, state.settings.hiddenBots)
  // An environment that has not answered yet says nothing about its bots.
  for (const bot of state.loaded ? state.bots : []) {
    const attention = attentionOf(bot.id, state)
    if (wantsOwner(attention.mark, hidden.has(bot.id))) count++
    const notice = getPrefs().notifications ? noticeOf(bot, attention) : null
    if (notice) notices.push({ id: bot.id, ...notice })
  }
  // A channel whose unread messages name its person counts too, with a notification of its own: only for a mention.
  const mentions = state.loaded ? channelNotices(state.channels, state.about?.person ?? '', state.people) : []
  count += mentions.length
  if (getPrefs().notifications) notices.push(...mentions)
  for (const d of state.loaded ? state.dashboards ?? [] : []) {
    if (!d.notice) continue
    count++
    const id = 'dashboard:' + d.id + ':' + d.notice.id
    if (getPrefs().notifications && (!previous.has(id) || visible.has(id))) {
      notices.push({ id, title: d.title, body: d.notice.body })
      if (!previous.has(id)) {
        previous.add(id)
        visible.add(id)
        previous = new Set([...previous].slice(-256))
        try { localStorage.setItem(delivered, JSON.stringify([...previous])) } catch {}
      }
    }
  }
  for (const id of visible) if (!notices.some(n => n.id === id)) visible.delete(id)
  const next = JSON.stringify([count, notices])
  if (next === told) return
  told = next
  void desktop.attention?.(count, notices).catch(() => {})
}

/**
 * Tells the app a moment after the state changed, once for all that changes in that moment. What
 * a bot says to someone looking at its conversation is new only until the window has said it was
 * read, which is at once: the icon should not count it in between.
 */
let soon: ReturnType<typeof setTimeout> | undefined
function later() {
  soon ??= setTimeout(() => {
    soon = undefined
    tell(stateNow())
  }, 200)
}

/** Keeps the app told, from now on, and opens the bot a clicked notification was about. */
export function watchAttention() {
  onState(later)
  onPrefs(later)
  later()
  desktop.onNotice?.((id) => {
    // A mention in a channel opens the channel.
    if (id.startsWith('dashboard:')) return openDashboard(id.split(':')[1])
    if (id.startsWith('channel:')) return openChannel(id.slice('channel:'.length))
    // Its id may have changed since the notification was shown.
    const bot = botById(stateNow().bots, id)
    if (bot) navigate(bot.id)
  })
}
