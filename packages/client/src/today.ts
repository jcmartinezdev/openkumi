// The phone's first screen in what it says: a greeting, the bots that wait for their owner, the
// automation that runs next, and beside each bot the last thing it said. What a bot waits with comes out of the list
// and stands on top, so the screen opens on what there is to do rather than on who there is.
import type { Approval, Automation, Bot, Thread } from '@openkumi/shared'
import { t, tx } from '@openkumi/shared/i18n'
import { openApprovals } from './approvals'
import { type Attention, type Standing, attentionOf } from './attention'
import { momentFromToday, onHome } from './automations'
import { reportPreview } from './reports'

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * The name to greet someone by: the first word of the name they chose to be shown by. None when
 * that is only the name of their account here ("jcmartinezdev"), which is no way to greet anyone.
 */
export function greetingName(display: string, account: string): string {
  const plain = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  const name = display.trim()
  return !name || plain(name) === plain(account) ? '' : name.split(/\s+/)[0]
}

/** The greeting at the top, by the hour: morning from five, afternoon from noon, evening from six. */
export function greeting(name: string, now = new Date()): string {
  const hour = now.getHours()
  if (hour >= 5 && hour < 12) return name ? t('Good morning, {name}', { name }) : t('Good morning')
  if (hour >= 12 && hour < 18) return name ? t('Good afternoon, {name}', { name }) : t('Good afternoon')
  return name ? t('Good evening, {name}', { name }) : t('Good evening')
}

/** A bot that waits for its owner, or has something for them to read now. */
export interface Waiting {
  bot: Bot
  attention: Attention
  thread: Thread
  /**
   * What it waits for its owner's yes to, when that is what it waits with: it can be answered
   * where the bot is shown, without opening the conversation. Not a question of the service's own,
   * which has more answers than yes.
   */
  approval?: Approval
}

/**
 * The bots that wait, as the top of the screen shows them: the ones that need their owner before
 * the ones with something to read, each kind in the order the bots are given in. A hidden bot
 * that waits is among them: it is its owner it waits for.
 */
export function waitingBots(bots: Bot[], standing: Standing): Waiting[] {
  const waiting: Waiting[] = []
  for (const bot of bots) {
    const attention = attentionOf(bot.id, standing)
    if (attention.mark !== 'needs' && attention.mark !== 'read') continue
    const thread = standing.threads.find((t) => t.botId === bot.id && !t.parentId && !t.archivedAt)
    if (!thread) continue
    // The mark is about what it waits for a yes to only when nothing came before that (its browser, a question).
    const asked = attention.mark === 'needs' && thread.flag?.approval && thread.flag.reason === attention.reason ? openApprovals(thread).find((a) => a.id === thread.flag?.approval) : undefined
    waiting.push({ bot, attention, thread, ...(asked && !asked.asks ? { approval: asked } : {}) })
  }
  return [...waiting.filter((w) => w.attention.mark === 'needs'), ...waiting.filter((w) => w.attention.mark === 'read')]
}

/** How many bots that wait are shown each as a card of its own; more than that fold into one card, a line each. */
export const WHOLE_CARDS = 2

/** An automation that is running, or runs next. */
export interface Coming {
  automation: Automation
  running: boolean
  /** When it runs: "Now", "17:00", "Tomorrow 08:00". */
  when: string
}

/**
 * The automations at work and the ones that run next, soonest first, of those the screen names
 * (`onHome`). It names the first and counts the rest.
 */
export function upNext(automations: Automation[], now = Date.now()): Coming[] {
  const named = automations.filter(onHome)
  const running = named.filter((a) => a.lastStatus === 'running')
  const next = named.filter((a) => a.enabled && a.nextRunAt && a.lastStatus !== 'running').sort((a, b) => a.nextRunAt! - b.nextRunAt!)
  return [
    ...running.map((automation) => ({ automation, running: true, when: tx('an automation is running', 'Now') })),
    ...next.map((automation) => ({ automation, running: false, when: upper(momentFromToday(automation.nextRunAt!, now)) })),
  ]
}

/**
 * How many automations the screen does not name and that are still at work: running, to run again,
 * or waiting for an app to call. Counted beside the one it names, so that they are not forgotten.
 */
export const offHome = (automations: Automation[]) =>
  automations.filter((a) => !onHome(a) && (a.lastStatus === 'running' || (a.enabled && (!!a.nextRunAt || a.trigger?.kind === 'hook')))).length

/** What a bot's row says under its name, and how it is said. */
export interface RowLine {
  text: string
  /** 'new' is something to read or to answer; 'working' and 'failed' say how the bot stands rather than what it said. */
  tone: 'plain' | 'new' | 'working' | 'failed'
}

/**
 * What a bot's row says under its name: why it needs its owner or what there is to read, in its
 * own few words; that it is at work, or failed; otherwise the first line of the last thing it said. Empty when it
 * has said nothing, and with a server from before conversations said how they left off.
 */
export function rowLine(attention: Attention, thread: Thread | undefined): RowLine {
  if (attention.mark === 'working') return { text: t('Working…'), tone: 'working' }
  if (attention.mark === 'failed') return { text: t('Stopped with an error'), tone: 'failed' }
  if (attention.reason) return { text: attention.reason, tone: 'new' }
  return { text: reportPreview(thread?.last ?? ''), tone: attention.mark === 'new' ? 'new' : 'plain' }
}
