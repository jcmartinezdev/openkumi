// How the owner and their bots worked together, for the apps' Stats page (Team View): who wrote to
// whom and when, the automations that ran, the subagents bots sent out, the owner's calls, the
// questions bots put to the owner, and which superpowers each bot used. It is read from what the
// conversations already keep, when the page asks, and only who, when and how much: never what
// anyone wrote. Nothing is counted or kept for it in between.
import type { Team, TeamBot, TeamEvent } from '@openkumi/shared'
import { findBot, listBots } from './bots.ts'
import * as db from './db.ts'
import { lookFrom } from './look.ts'
import { superpowerName } from './superpowers.ts'

const DAY = 24 * 60 * 60_000
/** The most events sent: the latest ones. A page shows a month or three, which is far fewer for nearly everyone. */
const MOST = 20_000

const dayOf = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' })

/** Where `days` days of this computer's calendar begin, today being the last; one day is the last 24 hours, as on the usage page. */
function since(days: number, now: number): number {
  if (days <= 1) return now - DAY
  const [y, m, d] = dayOf.format(now).split('-').map(Number)
  return new Date(y, m - 1, d - (days - 1)).getTime()
}

/** What a tool call used, as one name for all of a superpower's tools, or the browser or the web; null when it was neither. */
function powerOf(item: db.TeamItem): string | null {
  if (item.type === 'web_search_call') return 'web-search'
  if (item.type !== 'function_call' || !item.name) return null
  if (item.name.startsWith('browser_')) return 'browser'
  if (item.name === 'web_fetch') return 'web-pages'
  return item.name.match(/^mcp__(.+?)__/)?.[1] ?? null
}

/** How the owner and their bots worked together over the last `days` days. */
export function team(days: number, now = Date.now()): Team {
  const from = since(days, now)
  const bots = listBots()
  // A deleted bot is known by the id messages went to and the name it had when they did; the last name wins.
  const gone = new Map<string, { name: string; at: number; first: number }>()
  // Finding a bot reads its folder, so each id is looked up once.
  const found = new Map<string, string | null>()
  const who = (id: string, name: string | null, at: number): string => {
    if (!found.has(id)) found.set(id, findBot(id)?.id ?? null)
    const bot = found.get(id)
    if (bot) return bot
    const known = gone.get(id)
    if (!known) gone.set(id, { name: name || id, at, first: at })
    else if (name && at >= known.at) gone.set(id, { ...known, name, at })
    return id
  }

  const events: TeamEvent[] = []
  const powers = new Map<string, number>()
  for (const item of db.teamItems(from)) {
    const bot = who(item.bot, null, item.at)
    if (item.type === 'sent' && item.toId) events.push({ at: item.at, kind: 'message', from: bot, to: who(item.toId, item.toName, item.at), ask: !!item.ask })
    else if (item.type === 'message' && item.role === 'user' && item.source === 'user') events.push({ at: item.at, kind: 'mine', to: bot })
    else if (item.type === 'call') events.push({ at: item.at, kind: 'call', bot })
    else if (item.type === 'function_call' && item.name === 'ask_user') events.push({ at: item.at, kind: 'question', from: bot })
    const power = powerOf(item)
    if (power) powers.set(`${bot}\n${power}`, (powers.get(`${bot}\n${power}`) ?? 0) + 1)
  }
  for (const thread of db.teamThreads(from)) {
    const bot = who(thread.bot, null, thread.at)
    events.push(thread.kind === 'automation' ? { at: thread.at, kind: 'run', bot, title: thread.title } : { at: thread.at, kind: 'helper', bot })
  }

  // A bot whose id changed before ids were kept (Bot.formerIds) is found by the name it had last:
  // the bot with that name now, or else one deleted bot for all the ids that went by that name.
  const into = new Map<string, string>()
  const byName = new Map<string, string>()
  for (const [id, { name, at }] of [...gone].sort((a, b) => b[1].at - a[1].at)) {
    const same = bots.find((bot) => bot.name === name)?.id ?? byName.get(name)
    if (same) into.set(id, same)
    else byName.set(name, id)
  }
  const as = (id: string) => into.get(id) ?? id
  for (const event of events) {
    if ('from' in event) event.from = as(event.from)
    if ('to' in event) event.to = as(event.to)
    if ('bot' in event) event.bot = as(event.bot)
  }
  events.sort((a, b) => a.at - b.at)

  const team: TeamBot[] = bots.map((bot) => ({ id: bot.id, name: bot.name, emoji: bot.emoji, look: bot.look, joined: bot.createdAt }))
  for (const [id, { name, first }] of gone) {
    if (into.has(id)) continue
    const firstSeen = Math.min(first, ...[...gone].filter(([other]) => into.get(other) === id).map(([, g]) => g.first))
    team.push({ id, name, emoji: '🤖', look: lookFrom(id), joined: firstSeen, gone: true })
  }
  const used = new Map<string, number>()
  for (const [key, uses] of powers) {
    const [bot, power] = key.split('\n')
    const moved = `${as(bot)}\n${power}`
    used.set(moved, (used.get(moved) ?? 0) + uses)
  }
  return {
    from,
    to: now,
    bots: team,
    events: events.slice(-MOST),
    powers: [...used].map(([key, uses]) => {
      const [bot, power] = key.split('\n')
      const name = superpowerName(power)
      return { bot, power, ...(name !== power ? { name } : {}), uses }
    }).sort((a, b) => b.uses - a.uses),
  }
}
