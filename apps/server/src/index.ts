// First of all, before the database is opened: there is one server for a person's data.
import './alone.ts'
import fs from 'node:fs'
import path from 'node:path'
import * as agent from './agent.ts'
import { createBot, importLegacyBots, listBots, moveOffChatGPTSignIn, settleEngines } from './bots.ts'
import { closeIdleBrowsers, stopAllBrowsers } from './browser.ts'
import { currentCall, endCalls } from './calls.ts'
import { workspaceDir } from './config.ts'
import { closeAll } from './mcp.ts'
import * as db from './db.ts'
import { closeHooks, listen as openHooks } from './hooks.ts'
import { settleMailSignature } from './mail/line.ts'
import { startServer } from './http.ts'
import { onProvidersChanged, refreshProviders } from './providers/index.ts'
import { enabledSuperpowers, moveToSuperpowers } from './superpowers.ts'
import { crashed, engineName, failed, startTelemetry, stopTelemetry } from './telemetry.ts'
import { listComputers } from './clients.ts'
import { settings } from './settings.ts'
import { startArtifacts } from './artifacts.ts'
import { startAutomations } from './automations.ts'
import { startBriefing, stopBriefing } from './briefing.ts'
import { startProactive, stopProactive } from './proactive.ts'
import { startChannels, stopChannels } from './channels.ts'
import { resume as resumeUploads } from './google/uploads.ts'
import { resume as resumeFollows } from './follow.ts'
import { settleAfterRestart } from './channel-runs.ts'
import { RESTART, startUpdates } from './update.ts'
import { commit, scaffold } from './workspace.ts'
import { startPiece, stopPiece } from './connect/piece.ts'

// Bots used to live in the database; write them out as folders once.
const legacy = db.legacyBots()
if (legacy) {
  await importLegacyBots(legacy)
  db.retireLegacyBots()
}

moveOffChatGPTSignIn()
moveToSuperpowers()
// The line at the end of the mail bots write became one setting for every mailbox: off for someone who had emptied it.
settleMailSignature()

for (const bot of listBots()) {
  // A bot folder made by hand may have nothing but bot.md in it.
  if (!fs.existsSync(path.join(workspaceDir(bot.id), 'AGENTS.md'))) await scaffold(bot.id, bot.name)
  // Edits made while the server was not running are the owner's.
  else await commit(bot.id, 'you', 'Changes made outside OpenKumi')
}

if (!listBots().length) {
  await createBot({
    name: 'Kumi',
    emoji: '🤖',
    description: 'Everyday questions and tasks, and the first stop for anything new.',
    look: { creature: 'bear', color: 'sky', hat: 'headphones', extra: 'none', clothes: 'orange' },
    purpose: 'A capable general-purpose assistant. Concise, and researches before answering when facts matter.',
  }, 'server')
}

const server = startServer()

// Automations start once the server is up, since a bot on an engine reaches its tools through it.
startAutomations()
const stopArtifacts = startArtifacts()
// So do the looks bots take for something to tell their owner unasked.
startProactive()
startBriefing()
// And the door for webhooks, when any is set up.
openHooks()
// So do the bots that had messages waiting for them when the server last stopped.
agent.resumeQueues()
// And the videos that were going up to YouTube.
resumeUploads()
// And the work in apps the bots were following, such as threads in T3 Code.
resumeFollows()
// And noticing what the other people's servers here post in the channels they share.
startChannels()
// Work asked in a channel that a stop of the server cut off is finished as stopped, for its owner's record.
settleAfterRestart()
// A bot's browser that nobody has used for a while is closed, to give back its memory.
const stopIdleBrowsers = closeIdleBrowsers(agent.isRunning)
// And, in the first person's server on a computer registered with OpenKumi Connect, keeping in touch with it. Nothing, while no setting names that service.
startPiece()

// Whether Claude Code and Codex are installed and signed in; found out in the background. The main
// assistant, made above before any of that was known, moves to a provider that is ready if its own
// is not and it has never answered, and so do bots made while there was no model at all; again
// whenever the providers change, such as after a sign-in.
onProvidersChanged(settleEngines)
void refreshProviders()

// What its makers are told of how it is used, once its owner has agreed (telemetry.ts): counts, never names.
startTelemetry({
  summary: () => {
    const bots = listBots()
    const automations = db.listAutomations()
    const started = (kind: string) => automations.filter((a) => a.trigger.kind === kind).length
    return {
      bots: bots.length,
      conversations: db.listThreads().filter((t) => t.kind === 'chat').length,
      automations_time: started('time'),
      automations_watch: started('watch'),
      automations_hook: started('hook'),
      superpowers: [...new Set(bots.flatMap((bot) => enabledSuperpowers(bot.id)))].sort(),
      engines: [...new Set(bots.map((bot) => engineName(bot.provider)))].sort(),
      paired: listComputers().length,
      lan: settings().lan,
      public_address: !!settings().hookAddress,
      language: settings().language || 'unset',
    }
  },
})

let closing = false
/** Stops cleanly. `code` is what the process ends with: RESTART asks whatever runs it to start it again. */
async function shutdown(code = 0) {
  if (closing) return
  closing = true
  server.close()
  closeHooks()
  stopArtifacts()
  stopProactive()
  stopBriefing()
  // A call is hung up, and what was said on it kept, while the database is still open.
  endCalls()
  // Replies being written are stopped first, so that what they had is saved before the database closes.
  await agent.stopAll()
  stopChannels()
  stopIdleBrowsers()
  stopPiece(code === RESTART)
  await Promise.all([stopAllBrowsers(), closeAll(), stopTelemetry()])
  db.closeDb()
  process.exit(code)
}
process.on('SIGINT', () => shutdown())
process.on('SIGTERM', () => shutdown())
// Its terminal was closed: that ends it either way, and this way it has closed its data and its bots' browsers first.
process.on('SIGHUP', () => shutdown())

// A server installed on its own keeps itself up to date (update.ts). A call counts as work: a new
// version started then would cut it off, though its bot may be doing nothing but listen.
startUpdates({ working: () => agent.working() + (currentCall() ? 1 : 0), restart: () => void shutdown(RESTART) })

// A failed tool or a browser that went away must not take the whole server down.
process.on('unhandledRejection', (e) => {
  console.error('Unhandled rejection:', e)
  failed(e, 'background')
})
// An error nothing caught ends the server, as it would have without this. Where it happened is
// written down first, to be reported the next time the server starts.
process.on('uncaughtException', (e) => {
  console.error(e)
  crashed(e)
  process.exit(1)
})
