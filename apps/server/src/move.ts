// A bot's id changing. The id is made from the name a bot was given first, and is the name of its
// folder and what everything about it is filed under: its conversations, automations, webhooks and
// usage here, and its vault, whose values are sealed to it. All of that moves to the new id. The
// one it leaves stays the bot's (Bot.formerIds): other bots' notes, automations and links from
// before still reach it, and no other bot can take it.
import type { Bot, Call } from '@openkumi/shared'
import * as accounts from './accounts.ts'
import * as agent from './agent.ts'
import { lookingFor } from './automations.ts'
import { getBot, idFrom, moveFolder } from './bots.ts'
import { stopBrowser } from './browser.ts'
import { emit } from './config.ts'
import * as db from './db.ts'
import * as mcp from './mcp.ts'
import * as proactive from './proactive.ts'
import * as secrets from './secrets.ts'
import { settings, updateSettings } from './settings.ts'

/** Two sets of sealed things moved as one: written, and put back, together. */
const both = (...parts: { write: () => void; undo: () => void }[]) => ({
  write: () => parts.forEach((part) => part.write()),
  undo: () => parts.forEach((part) => part.undo()),
})

/** Why a bot cannot move right now, if it cannot: something is at work in its folder, or with its records. */
function busy(bot: Bot, call: Call | null): string | undefined {
  const later = 'Its id can change once that is over.'
  if (agent.atWork(bot.id)) return `${bot.name} is at work. Its id can change once it has finished.`
  if (call?.botId === bot.id) return `You are on a call with ${bot.name}. ${later}`
  if (bot.choosingLook) return `${bot.name} is still choosing its look. ${later}`
  if (mcp.signingIn(bot.id)) return `${bot.name} is being signed in to an app. ${later}`
  if (lookingFor(bot.id)) return `One of ${bot.name}’s watches is being looked at right now. Try again in a moment.`
  if (proactive.lookingFor(bot.id)) return `${bot.name} is looking for something to tell you right now. Try again in a moment.`
}

/** Gives the bot `from` the id the owner asked for (`given`, which is made into one: "Trip Planner" is "trip-planner"). */
export async function moveBot(from: string, given: unknown): Promise<Bot> {
  const bot = getBot(from)
  if (!bot) throw new Error(`No bot with id ${from}.`)
  const to = idFrom(given, bot)
  if (to === bot.id) return bot
  // Loaded here rather than with this file: calls.ts needs agent.ts loaded first, and tools.ts, which agent.ts loads, loads this.
  const { currentCall } = await import('./calls.ts')
  // Loaded now, so that once the folder has moved nothing is waited for before its uploads go on under the new id.
  const uploads = await import('./google/uploads.ts')
  const follows = await import('./follow.ts')
  const refused = busy(bot, currentCall())
  if (refused) throw new Error(refused)

  // What holds the folder open lets go of it first. Each starts again by itself when it is next needed.
  await stopBrowser(from)
  await mcp.closeBot(from)
  // Something may have started meanwhile. From here on nothing is waited for, so nothing else can start.
  const now = getBot(from)
  if (!now) throw new Error(`No bot with id ${from}.`)
  const still = busy(now, currentCall())
  if (still) throw new Error(still)
  // Taken meanwhile, it is refused as it would have been at first.
  idFrom(given, now)

  // A vault that cannot be opened stops it here, before anything moved.
  const vault = both(secrets.resealed(from, to), accounts.resealed(from, to))
  const back = moveFolder(from, to)
  let announce: () => void
  try {
    vault.write()
    announce = db.moveBotRecords(from, to)
  } catch (e) {
    // The folder goes back even when the vault could not be put back as it was.
    try {
      vault.undo()
    } catch (undo) {
      console.error(`The vault of ${from} could not be put back as it was:`, undo)
    }
    back()
    throw e
  }
  // Moved: nothing after this puts it back. Videos it has going up to YouTube go on under the new id, and so does the work it follows.
  uploads.moved(from, to)
  follows.moved(from, to)
  const { botOrder, hiddenBots, briefing } = settings()
  const renamed = (ids: string[]) => ids.map((id) => (id === from ? to : id))
  if (botOrder.includes(from) || hiddenBots.includes(from) || briefing.bots?.includes(from)) {
    updateSettings({ botOrder: renamed(botOrder), hiddenBots: renamed(hiddenBots), briefing: { ...briefing, bots: briefing.bots && renamed(briefing.bots) } })
  }

  const moved = getBot(to)!
  announce()
  emit({ type: 'bot.move', from, bot: moved })
  // What an app from before bot.move understands: a bot gone, and one come.
  emit({ type: 'bot.delete', id: from })
  emit({ type: 'bot.upsert', bot: moved })
  return moved
}
