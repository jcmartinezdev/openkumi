// The server's HTTP API and its WebSocket stream of events. There are no pages here: the interface
// is part of the desktop app, which talks to this API directly.
import { execFileSync, spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { WebSocketServer, type WebSocket } from 'ws'
import type { AppState, ClientEvent, Item, ServerEvent } from '@openkumi/shared'
import * as agent from './agent.ts'
import { MAX_FILE, checkWaiting, isMedia, isPicture, kept, stage, typeOf, unstage } from './attachments.ts'
import { announce, createBot, deleteBot, findBot, getBot, listBots, pickLook, updateBot } from './bots.ts'
import { moveBot } from './move.ts'
import { type Frame, browserFor, browserStates, isWebPage, letGo, stopBrowser } from './browser.ts'
import { FIRST, FROM_REPOSITORY, HOME, HOME_LABEL, LAN, PERSON, PORT, PeopleBusy, ROOT, accessToken, botDir, emit, onEvent, people, peopleCards, readSecrets, serverId, setDisplay, shown, writeSecret } from './config.ts'
import { beginPairing, computerWith, finishPairing, listComputers, newPairingCode, proveTo, removeComputer } from './clients.ts'
import { computerName } from './computer.ts'
import { nudge } from './connect/here.ts'
import { connectOn } from './connect/kept.ts'
import * as registration from './connect/register.ts'
import * as signIns from './connect/sign-in.ts'
import * as mcp from './mcp.ts'
import * as db from './db.ts'
import { takeIn } from './outbox.ts'
import { NotOurs, receive } from './parcels.ts'
import { homeAddresses, served, tailscaleAddresses } from './network.ts'
import { announceProviders, callsInfo, getProvider, lookAgain, providerInfos, refreshProviders } from './providers/index.ts'
import * as secrets from './secrets.ts'
import { DEFAULTS, onSettingsChange, settings, updateSettings } from './settings.ts'
import * as offers from './power-offers.ts'
import { announceSuperpowers, enabledSuperpowers, listSuperpowers, passwordOf, setSuperpower, superpowerCategories, superpowerFile, superpowerIcon, superpowerName } from './superpowers.ts'
import * as approvals from './approvals.ts'
import * as reactions from './reactions.ts'
import * as builtin from './builtin.ts'
import * as uploads from './google/uploads.ts'
import * as follows from './follow.ts'
import * as media from './media.ts'
import { factsOf, previewOf } from './previews.ts'
import { exportRows, readBackup } from './artifact-records.ts'
import * as artifacts from './artifacts.ts'
import * as automations from './automations.ts'
import * as calls from './calls.ts'
import * as hooks from './hooks.ts'
import { currentBriefing, makeBriefing } from './briefing.ts'
import { agenda, finishTask } from './agenda.ts'
import * as proactive from './proactive.ts'
import { handleToolEndpoint } from './tool-endpoint.ts'
import { PROTOCOL } from './protocol.ts'
import * as telemetry from './telemetry.ts'
import { loginItemInfo, setLoginItem } from './loginItem.ts'
import { VERSION, updateInfo, updateNow } from './update.ts'
import * as usage from './usage.ts'
import * as team from './team.ts'
import { deleteTheme, pickTheme, putTheme } from './themes.ts'
import { widgetState } from './widgets.ts'
import * as ws from './workspace.ts'
import * as channels from './channels.ts'
import { startFor as startChannelRuns } from './channel-runs.ts'

const SYSTEMS: Record<string, string> = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' }

/** Whether other devices on the network are served: the setting, or the --lan flag. */
const lanOn = () => LAN || settings().lan

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
/** Headers a proxy adds when it passes on a request from somewhere else. */
const FORWARDED = ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'cf-connecting-ip']
/**
 * Whether a request comes from this computer itself. A proxy on this computer (a tunnel, or a web
 * server put in front of OpenKumi) connects from here too, but passes on requests from elsewhere
 * and says so: those are never taken for this computer.
 */
const fromHere = (req: http.IncomingMessage) => LOOPBACK.has(req.socket.remoteAddress ?? '') && !FORWARDED.some((name) => name in req.headers)
/** The names this computer goes by when it talks to itself. */
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]'])
/** The desktop app's own pages, installed and in development: the only pages that may read answers. */
const APP_ORIGINS = new Set(['openkumi://app', 'openkumi-dev://app'])

function tokenMatches(given: string | undefined): boolean {
  const token = Buffer.from(accessToken())
  const value = Buffer.from(given ?? '')
  return value.length === token.length && crypto.timingSafeEqual(value, token)
}

/**
 * This server can drive browsers that hold the user's logins, so every request must carry a key.
 * Nothing is trusted for where it comes from, and there are no cookies, so a web page open in a
 * browser has no way in. On this computer the key is the server's own access code, which is only
 * accepted here. Another computer has the key it was given when it was paired.
 * The key travels in the Authorization header; a WebSocket cannot send one, so it uses the address.
 * Returns who is asking ("owner" or the paired computer's id), or null.
 */
function whoIs(req: http.IncomingMessage, url: URL): string | null {
  const header = req.headers.authorization
  const key = header?.startsWith('Bearer ') ? header.slice(7) : url.pathname === '/ws' ? url.searchParams.get('token') : null
  if (!key) return null
  if (fromHere(req) && tokenMatches(key)) return 'owner'
  return computerWith(key)
}
const isAllowed = (req: http.IncomingMessage, url: URL) => whoIs(req, url) !== null

/** The address a request asks for, or null when it is not one that can be read (such as "//"). */
function addressOf(req: http.IncomingMessage): URL | null {
  try {
    return new URL(req.url ?? '/', 'http://localhost')
  } catch {
    return null
  }
}

/** Lets the desktop app's pages, which are not served from here, read the answers. */
function allowApp(req: http.IncomingMessage, res: http.ServerResponse) {
  const origin = req.headers.origin
  if (!origin || !APP_ORIGINS.has(origin)) return
  res.setHeader('Access-Control-Allow-Origin', origin)
  res.setHeader('Vary', 'Origin')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE')
  res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type')
  res.setHeader('Access-Control-Max-Age', '7200')
}

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function readBody(req: http.IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new HttpError(413, 'Request body too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

async function readJson(req: http.IncomingMessage): Promise<Record<string, any>> {
  const body = await readBody(req, 8_000_000)
  if (!body.length) return {}
  try {
    return JSON.parse(body.toString())
  } catch {
    throw new HttpError(400, 'Invalid JSON body')
  }
}

interface Call {
  url: URL
  req: http.IncomingMessage
  res: http.ServerResponse
}
type Handler = (params: string[], body: Record<string, any>, call: Call) => unknown
/** Returned by a handler that has written the response itself. */
const SENT = Symbol('sent')

/** `raw` routes read the request body themselves instead of receiving it as JSON. */
const routes: [method: string, pattern: RegExp, handler: Handler, raw: boolean][] = []
const route = (method: string, pattern: string, handler: Handler, raw = false) =>
  routes.push([method, new RegExp(`^${pattern.replace(/:\w+/g, '([^/]+)')}$`), handler, raw])

const needBot = (id: string) => getBot(id) ?? fail(404, 'No such bot')
const needThread = (id: string) => db.getThread(id) ?? fail(404, 'No such thread')
const needAutomation = (id: string) => db.getAutomation(id) ?? fail(404, 'No such automation')
function fail(status: number, message: string): never {
  throw new HttpError(status, message)
}

/** A whole number given in the address, or undefined when it is not there. */
function count(url: URL, name: string): number | undefined {
  const value = url.searchParams.get(name)
  if (value === null) return undefined
  const n = Number(value)
  return Number.isSafeInteger(n) && n >= 0 ? n : fail(400, `${name} must be a whole number`)
}

/** Whether the app asked to be sent something apart (`without=superpowers`): it fetches that itself, when it shows it. */
const without = (url: URL, what: string) => url.searchParams.getAll('without').some((value) => value.split(',').includes(what))

route('GET', '/api/state', (_, __, { url }): AppState => {
  // An app that holds the threads up to a change of this database is sent only what came after it.
  const since = url.searchParams.get('db') === db.DATABASE_ID ? count(url, 'since') : undefined
  const changes = since === undefined ? null : db.changesSince(since)
  // The catalog is the largest part, and only its own pages show it: an app that fetches it there is not sent it each time it connects.
  const catalog = without(url, 'superpowers') ? {} : { superpowers: listSuperpowers(), superpowerCategories: superpowerCategories() }
  return {
    bots: listBots(),
    // Not every thread: the ones the apps list. Any other is fetched when it is opened.
    threads: changes ? changes.threads : db.listedThreads(),
    ...(changes ? { removed: changes.removed } : {}),
    database: db.DATABASE_ID,
    seq: db.latestChange(),
    artifacts: db.artifactSummaries(),
    automations: db.listAutomations(),
    hooks: hooks.listHooks(),
    queue: db.allQueued(),
    providers: providerInfos(),
    calls: callsInfo(),
    call: calls.currentCall(),
    browsers: browserStates(),
    ...catalog,
    superpowerStatus: mcp.superpowerStatuses(),
    home: HOME_LABEL,
    briefing: currentBriefing(),
    settings: settings(),
    defaults: DEFAULTS,
    about: { version: VERSION, node: process.version, platform: `${SYSTEMS[process.platform] ?? process.platform} ${os.release()}`, port: PORT, lanForced: LAN, timeZone: automations.TIME_ZONE, hours: true, reactions: true, screenAsk: true, outbox: true, hooksPort: hooks.HOOKS_PORT, protocol: PROTOCOL, telemetry: telemetry.telemetryInfo(), person: PERSON, computer: computerName(), ...(connectOn() ? { connect: true } : {}) },
    update: updateInfo(),
    channels: channels.listChannels(),
    people: peopleCards(),
  }
})

// What a phone's widgets show, asked for by the widgets while the app is closed.
route('GET', '/api/widgets', () => widgetState())

route('POST', '/api/briefing', (_, body) => {
  const { briefing } = settings()
  if (body.team === true && !briefing.team) updateSettings({ briefing: { ...briefing, team: true } })
  void makeBriefing().catch(() => console.warn('Could not start the briefing'))
  return { ok: true }
})

route('GET', '/api/briefing/agenda', () => agenda())
route('POST', '/api/briefing/complete', (_, body) => finishTask(body.ticket, body.confirmed === true))

// ---- settings for the whole app
route('PATCH', '/api/settings', (_, body) => updateSettings(body))

// ---- what this server tells OpenKumi's makers (telemetry.ts)
// Whether it does is one of the settings. These show its owner what was sent, and give it a new id.
route('GET', '/api/telemetry', () => telemetry.report())
route('POST', '/api/telemetry/id', () => telemetry.newIdentity())
// What an app recorded about itself, for this server to check and send (telemetry.fromApp).
route('POST', '/api/telemetry/events', (_, body) => (telemetry.fromApp(body.app, body.events), {}))

// ---- what the bots' models used (usage.ts)
// How many tokens over the last days (7, when none is given), by the day, or over the last 24
// hours by the hour, with what they would have cost as API calls.
route('GET', '/api/usage', (_, __, { url }) => usage.usage(Math.min(366, Math.max(1, count(url, 'days') ?? 7))))
// How much of each provider's plan is used. Asking starts their programs, so an answer is kept for a minute unless `fresh`.
route('GET', '/api/usage/limits', (_, __, { url }) => usage.limits(url.searchParams.has('fresh')))
// How the owner and the bots worked together over the last days (30, when none is given): who wrote to whom, when, and how much (team.ts).
route('GET', '/api/team', (_, __, { url }) => team.team(Math.min(366, Math.max(1, count(url, 'days') ?? 30))))

// ---- this server's own updates (update.ts)
// These two, and /api/hello, are what an app asks of a server it cannot otherwise work with, so
// they stay as they are whatever else changes.
route('GET', '/api/update', () => updateInfo())
// Fetches the newest version and starts it: at once with `now`, else when no bot is working.
route('POST', '/api/update', (_, body) => updateNow(body.now === true).catch((e) => fail(409, e.message)))

// ---- whether OpenKumi opens when someone logs in to this computer (loginItem.ts)
// So that its bots carry on after a restart. Another computer paired with this one changes it from its own Settings.
route('GET', '/api/login-item', () => loginItemInfo())
route('POST', '/api/login-item', (_, body) => setLoginItem(body.on === true).catch((e) => fail(409, e.message)))
// How other computers get in: whether they can reach this one, where, and which ones are paired.
// `moving`: for a moment after `on` changes, the server still listens where it did, and then hangs
// up on everyone to listen where `on` says (startServer). `openkumi lan` waits for that to be done.
route('GET', '/api/access', () => ({ on: lanOn(), moving: moving(), port: PORT, addresses: homeAddresses(), computers: listComputers() }))
// Where the other devices can reach this server on the local network, for them to keep. A device
// learns these while connected. Away from home it uses an https address its owner added by hand.
route('GET', '/api/addresses', () => ({ addresses: lanOn() ? homeAddresses().map((host) => `http://${host}:${PORT}`) : [] }))
// A code for pairing one more computer. It works once, for a few minutes.
// Who gets in is decided at this computer, not by a computer that was let in.
/** What a computer that was just paired calls this server, unless its person names it otherwise: the computer it is on, and whose it is where several people have one there. */
function placeName(): string {
  return people().length > 1 ? `${shown(PERSON)} on ${computerName()}` : computerName()
}
const ownerOnly = ({ req, url }: Call) => whoIs(req, url) === 'owner' || fail(403, 'Computers are paired and removed on the computer running OpenKumi.')
route('POST', '/api/pairing', (_, __, call) => (ownerOnly(call), newPairingCode()))
// Taking a computer's key away also ends whatever it has open.
route('DELETE', '/api/computers/:id', ([id], _, call) => {
  ownerOnly(call)
  if (!removeComputer(id)) fail(404, 'No such computer')
  hangUp(id)
})

// ---- OpenKumi Connect, as this computer stands with it (connect/register.ts)
// Registering, answering whether the account that typed the code is someone here, and taking the
// computer out again are done at the computer, like pairing: never by a device that was let in,
// and never by the service. None of it is here while no setting names the service.
const atComputer = (call: Call) => (connectOn() || fail(404, 'Not found')) && (whoIs(call.req, call.url) === 'owner' || fail(403, 'This computer is registered with OpenKumi Connect, and taken out of it, on the computer itself.'))
const connectFailed = (e: Error) => fail(409, e.message)
// While a code is shown, asking how it stands also asks the service whether it was typed yet.
route('GET', '/api/connect', (_, __, call) => (atComputer(call), registration.check().catch(() => registration.status())))
route('POST', '/api/connect/registration', (_, body, call) => (atComputer(call), registration.register(typeof body.claims === 'string' ? body.claims : null).catch(connectFailed)))
route('POST', '/api/connect/claim', (_, body, call) => {
  atComputer(call)
  try {
    return registration.confirm(body.yes === true, String(body.id ?? ''))
  } catch (e) {
    return connectFailed(e as Error)
  }
})
route('DELETE', '/api/connect', (_, __, call) => (atComputer(call), registration.unregister().then((told) => ({ ...registration.status(), ...told })).catch(connectFailed)))
// Said by a registration made in a terminal or at another person's window here: the part that keeps in touch is in the first person's server (connect/piece.ts).
route('POST', '/api/connect/wake', (_, __, call) => (atComputer(call), void nudge()))
/**
 * The kinds of file "Open on this Mac" hands to the app the computer uses for them: documents,
 * pictures, sound and video, which open in a viewer. Never anything that runs (a script, a
 * .command, an app) or a web page, as a bot can write any file into its workspace.
 * The apps offer it for the same kinds: opensInItsApp in packages/client/src/workspace.ts.
 */
const OPENS_IN_ITS_APP = /\.(pdf|png|jpe?g|gif|webp|heic|heif|tiff?|bmp|txt|md|csv|tsv|rtf|docx|xlsx|pptx|pages|numbers|key|odt|ods|odp|epub|mp3|m4a|aac|wav|mp4|m4v|mov)$/i
/** Whether a file is a Finder alias, which `open` would follow to whatever it points at: its Finder information says so. */
function isFinderAlias(file: string): boolean {
  if (process.platform !== 'darwin') return false
  try {
    const info = execFileSync('xattr', ['-px', 'com.apple.FinderInfo', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).replace(/\s+/g, '')
    return (parseInt(info.slice(16, 18), 16) & 0x80) !== 0
  } catch {
    // No Finder information: not an alias.
    return false
  }
}
const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open'
const launch = (args: string[]) => spawn(opener, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref()
// Opens a folder in the file manager of the computer running OpenKumi, so only that computer may ask.
// With a file of a bot's workspace (`path`), shows that file in its folder, or with `open`, opens it in its app.
route('POST', '/api/reveal', (_, body, { req }) => {
  if (!fromHere(req)) fail(403, 'Folders can only be opened from the computer running OpenKumi.')
  // A file a conversation keeps (`threadId` and `file`) is only opened in its app, and as a copy: its
  // folder is the bot's private one, and what the conversation keeps stays as it was sent, whatever
  // is done to it in Preview or Word.
  if (body.threadId !== undefined) {
    const thread = needThread(String(body.threadId))
    const found = kept(thread.botId, thread.id, String(body.file ?? '')) ?? fail(404, 'No such file')
    const abs = fs.realpathSync(found)
    if (!body.open || !OPENS_IN_ITS_APP.test(abs) || isFinderAlias(abs)) fail(400, `${path.basename(found)} is not a kind of file OpenKumi opens in another app.`)
    // A folder of its own each time, so a copy opened before, and perhaps changed and saved, is never written over.
    fs.mkdirSync(path.join(os.tmpdir(), 'openkumi-opened'), { recursive: true })
    const copy = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-opened', `${thread.id}-`)), path.basename(found))
    fs.copyFileSync(abs, copy, fs.constants.COPYFILE_FICLONE)
    return void launch([copy])
  }
  if (body.path === undefined) return void launch([body.botId ? botDir(needBot(String(body.botId)).id) : HOME])
  const { abs: given, rel } = ws.resolve(needBot(String(body.botId)).id, body.path)
  if (!rel || !fs.existsSync(given) || !fs.statSync(given).isFile()) fail(404, 'No such file')
  // The file itself, not a link to it: a link named like a document could lead to a script.
  const abs = fs.realpathSync(given)
  if (body.open) {
    if (!OPENS_IN_ITS_APP.test(abs) || isFinderAlias(abs)) fail(400, `${path.basename(given)} is not a kind of file OpenKumi opens in another app.`)
    return void launch([abs])
  }
  // Selected in its folder where the file manager can do that; elsewhere, only the folder.
  launch(process.platform === 'darwin' ? ['-R', abs] : process.platform === 'win32' ? [`/select,${abs}`] : [path.dirname(abs)])
})
// Every conversation of every bot, the archived ones too.
route('DELETE', '/api/threads', () => {
  for (const t of db.listThreads().filter((t) => !t.parentId)) {
    agent.stop(t.id)
    db.deleteThread(t.id)
  }
})

// ---- bots
route('POST', '/api/bots', (_, body) => createBot(body))
route('POST', '/api/looks/pick', (_, body) => pickLook(body))
// A colour theme from a few words of its owner's (Settings › Appearance), for an app to save if they keep it.
route('POST', '/api/themes/pick', (_, body) => pickTheme(body))
// One of the person's own themes at a time, so devices adding themes together each keep theirs.
route('PUT', '/api/themes/:id', ([id], body) => {
  try {
    return putTheme(id, body)
  } catch (e) {
    fail(400, (e as Error).message)
  }
})
route('DELETE', '/api/themes/:id', ([id]) => deleteTheme(id))
route('PATCH', '/api/bots/:id', ([id], body) => updateBot(needBot(id).id, body))
// A new id for a bot, from what its owner typed (move.ts). The one it had goes on reaching it.
route('POST', '/api/bots/:id/move', ([id], body) => moveBot(needBot(id).id, body.id).catch((e) => fail(400, e.message)))
// Everything the bot is told in its conversation, for its owner to read.
route('GET', '/api/bots/:id/instructions', ([id]) => ({ text: agent.systemPrompt(needBot(id)) }))
route('DELETE', '/api/bots/:id', async ([id]) => {
  needBot(id)
  const call = calls.currentCall()
  if (call?.botId === id) calls.endCall(call.id)
  for (const t of db.listThreads().filter((t) => t.botId === id)) agent.stop(t.id)
  await stopBrowser(id)
  const had = enabledSuperpowers(id).length
  await mcp.closeBot(id)
  uploads.forget(id)
  follows.forget(id)
  artifacts.forget(id)
  automations.forgetBot(id)
  hooks.forgetBot(id)
  proactive.forgetBot(id)
  db.deleteBotThreads(id)
  deleteBot(id)
  if (had) announceSuperpowers()
})

// ---- proactive updates: what a bot writes to its owner unasked (proactive.ts)

route('GET', '/api/bots/:id/proactive', ([id], _, { url }) => proactive.stateOf(needBot(id), count(url, 'before')))
// The owner asks for a look now.
route('POST', '/api/bots/:id/proactive/look', ([id]) => proactive.lookNow(needBot(id)).catch((e) => fail(409, e.message)))
// The owner has the bot stop following something it keeps an eye on.
route('DELETE', '/api/bots/:id/proactive/things/:thing', ([id, thing]) => unless(() => proactive.stopFollowing(needBot(id), thing)))

// ---- channels: places on this computer where people and their bots post messages and files (channels.ts)
// Everything here is done as this server's person: a channel they are not in is not there for them.
route('GET', '/api/channels', () => channels.listChannels())
// A new channel, with this server's person in it, the people they invite asked to join, and bots of theirs.
route('POST', '/api/channels', (_, body) => {
  const bots = (Array.isArray(body.bots) ? body.bots : []).map((id: unknown) => needBot(String(id)))
  const channel = channels.createChannel(body, bots)
  telemetry.track('channel made', { people: channel.people.length - 1, bots: bots.length })
  return channel
})
route('GET', '/api/channels/:id', ([id]) => channels.getChannel(id))
// Archiving makes it read-only for everyone, and keeps everything; `archived: false` brings it back.
route('PATCH', '/api/channels/:id', ([id], body) => {
  // One change, whole or not at all.
  return channels.changeChannel(id, { archived: typeof body.archived === 'boolean' ? body.archived : undefined, purpose: body.purpose })
})
route('POST', '/api/channels/:id/join', ([id]) => channels.answerInvitation(id, true))
route('POST', '/api/channels/:id/decline', ([id]) => (channels.answerInvitation(id, false), {}))
route('POST', '/api/channels/:id/leave', ([id]) => {
  channels.leave(id)
  // Asked back later, they find it among their channels again.
  const { hiddenChannels } = settings()
  if (hiddenChannels.includes(id)) updateSettings({ hiddenChannels: hiddenChannels.filter((other) => other !== id) })
})
route('POST', '/api/channels/:id/invite', ([id], body) => channels.invite(id, String(body.person ?? '')))
// Only a bot's owner adds it to a channel, or takes it out.
route('PUT', '/api/channels/:id/bots/:bot', ([id, bot]) => channels.addBot(id, needBot(bot)))
route('DELETE', '/api/channels/:id/bots/:bot', ([id, bot]) => channels.removeBot(id, needBot(bot).id))
// A page of messages: the newest, those `before` a message, or those `after` one.
route('GET', '/api/channels/:id/messages', ([id], _, { url }) => channels.messagesOf(id, { before: count(url, 'before'), after: count(url, 'after'), limit: count(url, 'limit') }))
// A message of this server's person. Their own bots it mentions go to work (channel-runs.ts).
route('POST', '/api/channels/:id/messages', ([id], body) => {
  const message = channels.post(id, body)
  startChannelRuns([{ message }])
  return message
})
route('POST', '/api/channels/:id/seen', ([id], body) => channels.markSeen(id, Number(body.upTo) || 0))
route('GET', '/api/channels/:id/files', ([id]) => channels.listFiles(id).then((entries) => ({ entries })))
route('GET', '/api/channels/:id/file/versions', ([id], _, { url }) => channels.fileVersions(id, filePath(url)).then((versions) => ({ versions })))
// A file of a channel, as it is or at a `version`: pictures, PDFs, sound and video say what they are; anything else is only bytes.
route('GET', '/api/channels/:id/file', async ([id], _, { url, res }) => {
  const { data, path: rel } = await channels.readFile(id, filePath(url), url.searchParams.get('version') ?? undefined)
  const type = typeOf(rel)
  // Text is shown as text, never as a page: a web page in a channel's files is only bytes.
  const shows = isPicture(type) || isMedia(type) || type === 'application/pdf' || (type.startsWith('text/') && type !== 'text/html')
  res.writeHead(200, {
    'Content-Type': shows ? (type.startsWith('text/') ? `${type}; charset=utf-8` : type) : 'application/octet-stream',
    'Content-Length': data.length,
    'Content-Disposition': `${url.searchParams.has('download') ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(path.basename(rel))}`,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox",
  })
  res.end(data)
  return SENT
})
// A file shared from an app, put in the channel's files at `path`: a new version when one is there.
route('POST', '/api/channels/:id/files', async ([id], _, { url, req }) => channels.personAddFile(id, filePath(url), await readBody(req, channels.MAX_FILE)), true)

// ---- the people on this computer, as channels show them
route('GET', '/api/people', () => peopleCards())
// The name this server's person is shown by. Empty goes back to their name.
route('PATCH', '/api/people/me', (_, body) => {
  let list: ReturnType<typeof setDisplay>
  try {
    list = setDisplay(String(body.display ?? ''))
  } catch (e) {
    if (e instanceof PeopleBusy) throw new HttpError(503, e.message)
    throw e
  }
  emit({ type: 'people', people: list })
  return list
})

// ---- superpowers: what a bot can do beyond its own tools. Only the owner switches one on, for one bot at a time.
route('GET', '/api/superpowers', () => listSuperpowers())
// The catalog as an app's pages show it: every superpower, and the groups in their order.
route('GET', '/api/superpowers/catalog', () => ({ superpowers: listSuperpowers(), categories: superpowerCategories() }))
// Its icon alone, for the cards in a conversation: the catalog is much more than they need.
route('GET', '/api/superpowers/:id/icon', ([id]) => {
  try {
    return { icon: superpowerIcon(id) }
  } catch (e: any) {
    fail(404, e.message)
  }
})
// What a superpower gives a bot to read, which its owner can read too (and never change).
route('GET', '/api/superpowers/:id/file', ([id], _, { url }) => {
  try {
    return superpowerFile(id, filePath(url))
  } catch (e: any) {
    fail(404, e.message)
  }
})
route('PUT', '/api/bots/:id/superpowers/:power', async ([id, power], body) => {
  const bot = needBot(id)
  await setSuperpower(bot.id, power, !!body.on).catch((e) => fail(400, e.message))
  announceSuperpowers()
  return announce(id)
})
// Nothing connects until it is needed, so a view that shows how a bot's services stand asks for this first.
route('POST', '/api/bots/:id/superpowers/check', ([id]) => mcp.checkServices(needBot(id).id))
// A superpower with an app becomes active by signing the bot in to it: in the owner's own browser
// ("app"), whose way back the desktop app passes on, or in the bot's browser, from any device.
// For a service the owner runs themselves, `address` says where it is.
route('POST', '/api/bots/:id/superpowers/:power/login', ([id, power], body) => {
  const bot = needBot(id)
  if (passwordOf(power)) fail(400, `${superpowerName(power)} is activated with an app-specific password. Update OpenKumi on this device to activate it.`)
  // With a Google Account, in the owner's own browser, which comes back to the app on the computer they are at (`redirect`).
  if (builtin.worksInGoogle(power)) {
    try {
      return mcp.loginWithGoogle(bot.id, power, body.via === 'app' ? body.redirect : undefined)
    } catch (e: any) {
      fail(400, e.message)
    }
  }
  const said = (value: unknown) => (typeof value === 'string' ? value : undefined)
  return mcp.login(bot.id, power, bot.headless, body.via === 'app' ? 'app' : 'bot', said(body.address), said(body.redirect)).catch((e) => fail(400, e.message))
})
// A superpower activated with an app-specific password: the owner gives the account and password,
// which are tried and kept, and is shown what the account has to choose from before it is active.
route('POST', '/api/bots/:id/superpowers/:power/password', async ([id, power], body) => {
  const bot = needBot(id)
  const view = await builtin.givePassword(bot.id, power, body).catch((e) => fail(400, e.message))
  // A password that replaces one that was turned down is tried again at once, so the app stops asking for a new one.
  if (getBot(bot.id)?.superpowers.includes(power)) mcp.recheck(bot.id, power)
  return view
})
// A mailbox that can be at any provider: what is found out about the one of an address, before its password is asked for.
route('POST', '/api/bots/:id/superpowers/:power/find', ([id, power], body) => (needBot(id), builtin.findMail(power, body?.address).catch((e) => fail(400, e.message))))
route('DELETE', '/api/bots/:id/superpowers/:power/password', ([id, power]) => builtin.giveUp(needBot(id).id, power))
// How a bot may use one of its superpowers: each action on its own, only once the owner says yes,
// or never, and what else the superpower has to set. `fresh` looks again at the account first.
route('GET', '/api/bots/:id/superpowers/:power/settings', ([id, power], _, { url }) => builtin.view(needBot(id).id, power, url.searchParams.has('fresh')).catch((e) => fail(400, e.message)))
route('PATCH', '/api/bots/:id/superpowers/:power/settings', ([id, power], body) => {
  const bot = needBot(id)
  try {
    builtin.changeSettings(bot.id, power, body ?? {})
  } catch (e: any) {
    fail(400, e.message)
  }
  return builtin.view(bot.id, power)
})
// What the service asks its owner itself before a bot reads what other people sent or made (Google):
// its questions, put to the owner ahead of time, one at a time, each answered with one of its choices.
route('POST', '/api/bots/:id/superpowers/:power/reading', ([id, power], body) => {
  const bot = needBot(id)
  const next = body?.token === undefined ? builtin.askAboutReading(bot.id, power) : builtin.answerAboutReading(bot.id, power, body.token, body.option)
  return next.catch((e) => fail(400, e.message))
})
route('DELETE', '/api/bots/:id/superpowers/:power/login', ([id, power]) => mcp.cancelLogin(needBot(id).id, power))
// A video going up to YouTube, stopped by the owner before it is there.
route('POST', '/api/bots/:id/uploads/:upload/stop', ([id, upload]) => {
  try {
    uploads.stop(needBot(id).id, upload)
  } catch (e: any) {
    fail(409, e.message)
  }
})
// Work in an app the bot follows (a T3 Code thread), no longer followed at the owner's word, from its card.
route('POST', '/api/bots/:id/follows/:follow/stop', ([id, follow]) => {
  try {
    follows.stop(needBot(id).id, follow, 'owner')
  } catch (e: any) {
    fail(409, e.message)
  }
})
// A superpower a bot offered its owner on a card (activate_superpower, deactivate_superpower), by
// its conversation and call: as the server took it (the bot and the superpower it is for), which
// its buttons wait for, and the owner's "Not now". Doing what it offers is done with the routes
// above, as from settings.
route('GET', '/api/threads/:id/superpower-offers/:call', ([id, call]) => offers.pending(id, call) ?? fail(404, 'No card waits for this.'))
route('POST', '/api/threads/:id/superpower-offers/:call', ([id, call], body) => {
  if (body?.declined !== true) fail(400, 'Activate or deactivate it for the bot; only “Not now” is answered here.')
  try {
    offers.decline(id, call)
  } catch (e: any) {
    fail(409, e.message)
  }
})
route('POST', '/api/superpowers/return', (_, body) => mcp.finishAppSignIn(String(body.url ?? '')).catch((e) => fail(400, e.message)))

// ---- files: the bot's workspace, as its owner sees it
const filePath = (url: URL) => url.searchParams.get('path') ?? ''
route('GET', '/api/bots/:id/files', ([id]) => ({ entries: ws.tree(needBot(id).id) }))
route('GET', '/api/bots/:id/file', ([id], _, { url, res }) => {
  needBot(id)
  if (!url.searchParams.has('download')) return ws.open(id, filePath(url))
  const { abs } = ws.resolve(id, filePath(url))
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) fail(404, 'No such file')
  // Pictures, PDFs, sound and video say what they are, so the apps can show and play them; anything else is only bytes.
  const type = typeOf(abs)
  res.writeHead(200, {
    'Content-Type': isPicture(type) || isMedia(type) || type === 'application/pdf' ? type : 'application/octet-stream',
    'Content-Length': fs.statSync(abs).size,
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(abs))}`,
    'X-Content-Type-Options': 'nosniff',
  })
  fs.createReadStream(abs).pipe(res)
  return SENT
})
// What the bot reads of a PDF, for its owner to see beside the pages.
route('GET', '/api/bots/:id/file/text', ([id], _, { url }) => ws.pdfReading(needBot(id).id, filePath(url)).catch((e) => fail(400, e.message)))
// An address a player streams a sound or video file from, which it can fetch without the access code (media.ts).
route('POST', '/api/bots/:id/media', ([id], _, { url }) => {
  try {
    return { address: media.addressFor(needBot(id).id, filePath(url)) }
  } catch (e: any) {
    fail(400, e.message)
  }
})
route('PUT', '/api/bots/:id/file', async ([id], body, { url }) => {
  needBot(id)
  if (typeof body.content !== 'string') fail(400, 'File content is required')
  const saved = ws.write(id, filePath(url), body.content)
  await ws.commit(id, 'you', `Edit ${saved}`)
})
route('DELETE', '/api/bots/:id/file', async ([id], _, { url }) => {
  const removed = ws.remove(needBot(id).id, filePath(url))
  await ws.commit(id, 'you', `Delete ${removed}`)
})
// A file from the owner's device, put in files/ under a name of its own.
route('POST', '/api/bots/:id/upload', async ([id], _, { url, req }) => {
  needBot(id)
  const data = await readBody(req, 100_000_000)
  return { path: ws.write(id, ws.incoming(id, url.searchParams.get('name') ?? 'upload', 'files'), data) }
}, true)
// A file picked to go with a message. It waits, out of the bot's sight, until the message is sent,
// and is thrown away if it is taken out of the message first.
route('POST', '/api/bots/:id/attachments', async ([id], _, { url, req }) => stage(needBot(id).id, url.searchParams.get('name') ?? 'file', await readBody(req, MAX_FILE)), true)
route('DELETE', '/api/bots/:id/attachments/:file', ([id, file]) => unstage(needBot(id).id, file))
route('GET', '/api/bots/:id/history', ([id], _, { url }) => ws.history(needBot(id).id, Number(url.searchParams.get('skip')) || 0))
route('GET', '/api/bots/:id/history/:change', async ([id, change]) => ({ diff: await ws.diff(needBot(id).id, change) }))
route('POST', '/api/bots/:id/history/:change/undo', ([id, change]) => ws.undo(needBot(id).id, change))

// ---- a bot's conversation: one that goes on, and the earlier ones that were set aside
/** What the owner said, and the ids of the files they sent with it, which are waiting to go. Either may be left out, not both. */
function message(botId: string, body: Record<string, any>) {
  const text = typeof body.text === 'string' ? body.text.trim() : ''
  let files
  try {
    files = checkWaiting(botId, body.attachments)
  } catch (e: any) {
    fail(400, e.message)
  }
  if (!text && !files.length) fail(400, 'Message text is required')
  const artifactId = body.artifactId
  if (artifactId !== undefined && (!text || typeof artifactId !== 'string' || (artifactId !== 'new' && db.artifact(artifactId)?.botId !== botId)))
    fail(400, 'Check the artifact and prompt.')
  const screenAskId = typeof body.screenAskId === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(body.screenAskId) ? body.screenAskId : undefined
  return { text, files, artifactId, screenAskId }
}
// What the bot itself refuses (it is still working, the conversation is archived) is for the owner to put right.
const unless = <T>(act: () => T): T => {
  try {
    return act()
  } catch (e: any) {
    fail(409, e.message)
  }
}
route('POST', '/api/bots/:id/messages', ([id], body) => {
  const { text, files, artifactId, screenAskId } = message(needBot(id).id, body)
  const thread = agent.conversation(id)
  unless(() => agent.postMessage(thread.id, { source: 'user', text, artifactId, screenAskId }, { files }))
  return db.getThread(thread.id)
})
route('POST', '/api/bots/:id/fresh', ([id]) => unless(() => agent.startFresh(needBot(id).id)))
route('GET', '/api/bots/:id/search', ([id], _, { url }) => ({ matches: db.searchMessages(needBot(id).id, url.searchParams.get('q') ?? '') }))
// The window's search (⌘K): what was said, through every bot's conversations or one bot's, and the
// threads whose title has the words, older ones included.
route('GET', '/api/search', (_, __, { url }) => {
  const q = url.searchParams.get('q') ?? ''
  const bot = url.searchParams.get('bot') ? needBot(url.searchParams.get('bot')!).id : null
  return { matches: db.searchMessages(bot, q, 20), threads: db.searchThreadTitles(bot, q) }
})
route('POST', '/api/threads/:id/resume', ([id]) => unless(() => agent.resume(needThread(id))))

// ---- automations: the owner may make, change, run and delete any of them
// What the owner asked for that cannot be done (a time that has passed, a name left empty, a page
// that cannot be watched) is theirs to put right.
const checked = async <T>(act: () => T | Promise<T>): Promise<T> => {
  try {
    return await act()
  } catch (e: any) {
    fail(400, e.message)
  }
}
// Only a prompted chat tool can write a design. Record changes go through the authenticated app.
route('GET', '/api/artifacts/:id', ([id]) => checked(() => artifacts.view(id)))
route('GET', '/api/artifacts/:id/backups/:date', ([id, date]) => checked(() => readBackup(artifacts.get(id).id, date)))
route('GET', '/api/artifacts/:id/draft/:item', ([id, item]) => {
  const card = db.getItem(Number(item))?.data
  if (card?.type !== 'artifact' || card.artifactId !== id || !card.draft) return fail(404, 'Draft unavailable.')
  return card.draft
})
route('GET', '/api/artifacts/:id/export/:collection/:format', ([id, name, format], _, { res }) => checked(() => {
  const collection = artifacts.get(id).collections?.find(c => c.name === name)
  if (!collection) throw new Error('Unknown collection.')
  const data = exportRows(id, collection, format)
  res.writeHead(200, {
    'Content-Type': format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json',
    'Content-Disposition': 'attachment; filename="' + collection.name + '.' + format + '"',
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  })
  res.end(data)
  return SENT
}))
route('POST', '/api/artifacts/:id/records', ([id], body) => checked(() => artifacts.editRecord(id, body as Parameters<typeof artifacts.editRecord>[1])))
route('DELETE', '/api/artifacts/:id', ([id], body) => checked(() => artifacts.eraseArtifact(id, body.revision, body.version)))
route('POST', '/api/artifacts/:id/refresh', ([id]) => checked(() => artifacts.refresh(id)))

route('GET', '/api/automations', () => db.listAutomations())
route('POST', '/api/automations', (_, body) => checked(() => automations.createAutomation(body, 'user')))
route('PATCH', '/api/automations/:id', ([id], body) => checked(() => automations.updateAutomation(needAutomation(id), body)))
route('DELETE', '/api/automations/:id', ([id]) => automations.deleteAutomation(needAutomation(id)))
route('POST', '/api/automations/:id/run', ([id]) => unless(() => automations.runNow(needAutomation(id))))
// A look at what a watch watches, now instead of when it is due; a run starts if it changed.
route('POST', '/api/automations/:id/look', async ([id]) => {
  try {
    return await automations.check(needAutomation(id), true)
  } catch (e: any) {
    fail(e instanceof HttpError ? e.status : 409, e.message)
  }
})
// An automation's runs, a page at a time, newest first: `before` is when the oldest one an app has started.
// The runs of an automation that was deleted are still there.
route('GET', '/api/automations/:id/runs', ([id], _, { url }) => db.runsOf(id, { before: count(url, 'before') }))

// ---- webhooks: the owner sets one up for a bot's app, gives it its secret, and removes it
// An address to suggest for them: this computer's name on Tailscale, which is where Tailscale Funnel lets the internet in.
route('GET', '/api/hooks/address', async () => {
  const name = (await tailscaleAddresses()).find((address) => /[a-z]/i.test(address))
  return { port: hooks.HOOKS_PORT, suggestion: name ? `https://${name}` : null }
})
route('PUT', '/api/bots/:id/hooks/:power', ([id, power], body) => checked(() => hooks.setUp(needBot(id).id, power, body)))
route('DELETE', '/api/bots/:id/hooks/:power', ([id, power]) => hooks.remove(needBot(id).id, power))

// ---- secrets: what a bot keeps in its vault, as its owner looks after it. A value comes in here and is never sent out again,
// except to be read on the computer that runs OpenKumi.
/** A secret's name as it stands in an address. */
const secretNamed = (given: string) => {
  try {
    return decodeURIComponent(given)
  } catch {
    return fail(400, 'That is not a name a secret can have.')
  }
}
route('GET', '/api/bots/:id/secrets', ([id]) => secrets.list(needBot(id).id))
// Adds one. A name that is taken is said to be: what is kept under it is never written over by adding.
route('POST', '/api/bots/:id/secrets', ([id], body) => {
  const botId = needBot(id).id
  return checked(() => {
    const sites = secrets.sitesOf(body.sites)
    const user = secrets.userOf(body.user)
    // A login needs no name of its own: it is called after its site.
    const name = user && !String(body.name ?? '').trim() ? secrets.nameFor(botId, sites[0]) : secrets.nameOf(body.name)
    return secrets.save(botId, { name, sites, value: body.value, what: body.what || (user ? `Login for ${sites[0].replace(/^www\./, '')}` : ''), by: 'owner', ...(user ? { user, page: body.page } : {}) })
  })
})
// Changes what one is, where it may go, or its value.
route('PUT', '/api/bots/:id/secrets/:name', ([id, given], body) => {
  const botId = needBot(id).id
  return checked(() => secrets.change(botId, secretNamed(given), body))
})
route('DELETE', '/api/bots/:id/secrets/:name', ([id, name]) => secrets.remove(needBot(id).id, secretNamed(name)))
route('GET', '/api/bots/:id/secrets/:name/value', ([id, name], _, call) => {
  if (whoIs(call.req, call.url) !== 'owner') fail(403, 'A secret is only shown on the computer running OpenKumi.')
  const botId = needBot(id).id
  return checked(() => ({ value: secrets.reveal(botId, secretNamed(name)) }))
})
// The owner's answer to a bot that asked for one (ask_secret): the value typed into its card, or no.
route('POST', '/api/secret-requests/:call', ([call], body) => checked(() => secrets.answer(call, body)))

// ---- threads
// A thread, and its newest page of items (see db.PAGE); `before` asks for the page before that
// item instead, `from` for everything back to that item, and `after` for what came after it.
route('GET', '/api/threads/:id', ([id], _, { url }) => {
  const thread = needThread(id)
  const after = count(url, 'after')
  const items = after === undefined ? db.pageOf(id, { before: count(url, 'before'), from: count(url, 'from') }) : db.itemsAfter(id, after)
  return { thread, ...items, partial: agent.partialOf(id) }
})
route('POST', '/api/threads/:id/messages', ([id], body) => {
  const thread = needThread(id)
  const { text, files, artifactId, screenAskId } = message(thread.botId, body)
  if (artifactId && artifactId !== thread.flag?.artifactId) fail(400, 'This question is no longer waiting for an answer.')
  unless(() => agent.postMessage(thread.id, { source: 'user', text, artifactId, screenAskId }, { files }))
})

// What an app kept for its owner until it could reach this server: to a bot, a thread or a channel (outbox.ts).
route('POST', '/api/outbox', (_, body) => checked(() => ({ results: takeIn(body) })))

// ---- what waits for a bot: each message is read in its turn, unless the owner takes it back or has it read now
const needQueued = (id: string) => db.getQueued(Number(id)) ?? fail(404, 'That message is no longer waiting')
route('DELETE', '/api/queue/:id', ([id]) => unless(() => agent.takeBack(needQueued(id).id)))
// Has the bot read it now, as it works, rather than when its turn comes.
route('POST', '/api/queue/:id/now', ([id]) => unless(() => agent.sendNow(needQueued(id).id)))
// Lets a bot that was stopped, or failed, go on with what was held back for it.
route('POST', '/api/threads/:id/queue/go', ([id]) => agent.letGo(needThread(id).id))
// Where a message between bots is: the sender's record of it, and the message as the other bot got it (not there while it still waits),
// and whether that bot is answering it now.
route('GET', '/api/messages/:key', ([key]) => {
  const found = db.itemsWithKey(key)
  const place = (item?: { threadId: string; id: number }) => (item ? { botId: db.getThread(item.threadId)?.botId, threadId: item.threadId, itemId: item.id } : null)
  const received = found.find((i) => i.data.type === 'message')
  // Whether the other bot is at work on this very message now, which its conversation being at work does not say.
  // One a run of an automation sent is recorded in the run too: the conversation's record is the one to show.
  const sent = found.filter((i) => i.data.type === 'sent')
  return { sent: place(sent.find((i) => i.data.type === 'sent' && i.data.run) ?? sent[0]), received: place(received), answering: !!received && agent.isAnswering(received.threadId, received.id) }
})
/** How many items of the asked bot's turn are looked through for its steps. */
const WORK_SHOWN = 400
// What the bot that was asked did before it wrote back: the steps of its turn, from its own conversation, for the asker's
// conversation to show under its answer. Up to its reply; while it has not written back, up to the next thing said to it.
route('GET', '/api/messages/:key/work', ([key]) => {
  const received = db.itemsWithKey(key).find((i) => i.data.type === 'message')
  if (!received) return { items: [] }
  const answer = db.answerTo(key)
  const reply = answer?.data.type === 'message' && answer.data.role === 'user' && answer.data.key ? db.itemsWithKey(answer.data.key).find((i) => i.data.type === 'sent' && i.threadId === received.threadId) : undefined
  const items: Item[] = []
  for (const item of db.itemsBetween(received.threadId, received.id, reply?.id, WORK_SHOWN)) {
    const { data } = item
    if (!reply && data.type === 'message' && data.role === 'user') break
    // What it did, not what it said in its own conversation, and nothing a model keeps for itself.
    if (data.type === 'function_call' || data.type === 'function_call_output' || data.type === 'web_search_call') items.push(item)
    else if (data.type === 'reasoning' && data.summary) items.push({ ...item, data: { type: 'reasoning', summary: data.summary } })
  }
  return { items }
})
// A file the owner sent in a thread, as the conversation keeps it.
route('GET', '/api/threads/:id/attachments/:file', ([id, file], _, { res }) => {
  const thread = needThread(id)
  const found = kept(thread.botId, thread.id, file) ?? fail(404, 'No such file')
  const type = typeOf(found)
  res.writeHead(200, {
    // Pictures, PDFs, sound and video say what they are, so the apps can show and play them; anything else is only bytes.
    'Content-Type': isPicture(type) || isMedia(type) || type === 'application/pdf' ? type : 'application/octet-stream',
    'Content-Length': fs.statSync(found).size,
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(found))}`,
    'X-Content-Type-Options': 'nosniff',
  })
  fs.createReadStream(found).pipe(res)
  return SENT
})
// A small picture of a photo or video a conversation keeps, for a gallery's tile (previews.ts). 404 where none can be made: the app then shows the photo itself.
route('GET', '/api/threads/:id/attachments/:file/preview', async ([id, file], _, { res }) => {
  const thread = needThread(id)
  const found = kept(thread.botId, thread.id, file) ?? fail(404, 'No such file')
  const preview = (await previewOf(thread.botId, thread.id, file, found)) ?? fail(404, 'No preview')
  res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': fs.statSync(preview).size, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' })
  fs.createReadStream(preview).pipe(res)
  return SENT
})
// What a card says of a file a conversation keeps besides its name: pages, length, a sound's wave, what a ZIP holds (previews.ts).
route('GET', '/api/threads/:id/attachments/:file/about', async ([id, file]) => {
  const thread = needThread(id)
  const found = kept(thread.botId, thread.id, file) ?? fail(404, 'No such file')
  return factsOf(thread.botId, thread.id, file, found)
})
// What the bot reads of a PDF a conversation keeps, for its owner to see beside the pages.
route('GET', '/api/threads/:id/attachments/:file/text', async ([id, file]) => {
  const thread = needThread(id)
  const found = kept(thread.botId, thread.id, file) ?? fail(404, 'No such file')
  if (!/\.pdf$/i.test(found)) fail(400, `${path.basename(found)} is not a PDF.`)
  return ws.pdfReadingOf(found).catch((e) => fail(400, e.message))
})
// An address that plays a video (or sound) a conversation keeps, for a player that cannot send the access code (media.ts).
route('POST', '/api/threads/:id/attachments/:file/media', ([id, file]) => {
  const thread = needThread(id)
  const found = kept(thread.botId, thread.id, file) ?? fail(404, 'No such file')
  try {
    return { address: media.addressOf(found, path.basename(found)) }
  } catch (e: any) {
    fail(400, e.message)
  }
})
// ---- what a bot has for its owner (agent.ts): how far they have read, and what the bot raised for them
// An app says so when a conversation is in front of the owner, up to the last item it shows.
route('POST', '/api/threads/:id/seen', ([id], body) => {
  const upTo = Number(body.upTo)
  if (!Number.isSafeInteger(upTo) || upTo < 0) fail(400, 'upTo must be the id of an item')
  agent.seen(needThread(id), upTo)
})
route('DELETE', '/api/threads/:id/flag', ([id]) => agent.unflag(needThread(id)))
// The owner puts an emoji on a reply of the bot's ({on: its id, emoji}), or takes theirs off it with an empty one. The bot is told with what it is said next.
route('POST', '/api/threads/:id/reactions', ([id], body) => {
  const thread = needThread(id)
  try {
    reactions.ownerReacts(thread, body?.on, body?.emoji)
  } catch (e: any) {
    fail(400, e.message)
  }
})
// The owner answers something a bot waits for their yes to: "allow", "draft" (a mail kept as a draft instead) or "decline".
route('POST', '/api/threads/:id/approvals/:approval', ([id, approval], body) => approvals.answer(needThread(id).id, approval, body ?? {}).catch((e) => fail(409, e.message)))
route('POST', '/api/threads/:id/stop', ([id]) => agent.stop(needThread(id).id))
// The owner hides a subagent or run that is done from the tray at the foot of the conversation (Thread.settled).
route('POST', '/api/threads/:id/settle', ([id]) => agent.settle(needThread(id).id))
route('DELETE', '/api/threads/:id', ([id]) => {
  agent.stop(needThread(id).id)
  db.deleteThread(id)
})

// ---- calls: the owner talks with a bot out loud (calls.ts)
// What cannot be done (no Codex, a plan that does not allow it) is for the owner to put right.
const called = async <T>(act: () => Promise<T>): Promise<T> => {
  try {
    return await act()
  } catch (e: any) {
    // What was refused for a reason of its own (a bot that is gone) is passed on as it is.
    if (e instanceof HttpError) throw e
    fail(e instanceof calls.CallError ? 409 : 500, e.message)
  }
}
// The app sends its half of the connection and gets back the other half; sound never comes through here.
route('POST', '/api/bots/:id/call', ([id], body) => called(() => calls.startCall(needBot(id).id, body.sdp)))
// The app on the call says it is still there, every few seconds: a call whose app is gone is ended.
route('POST', '/api/calls/:id/alive', ([id]) => (calls.alive(id) ? undefined : fail(404, 'That call is over.')))
// The call's sound has got through to the app: the voice speaks first.
route('POST', '/api/calls/:id/through', ([id]) => (calls.through(id) ? undefined : fail(404, 'That call is over.')))
route('DELETE', '/api/calls/:id', ([id]) => calls.endCall(id))
route('GET', '/api/calls/voices', () => called(() => calls.voices()))
// A voice is tried out like a call in small: the app's half of a connection goes in, the other half comes back,
// and once the sound can reach the app it asks for the voice's one line.
route('POST', '/api/bots/:id/voice-sample', ([id], body) => called(() => calls.startSample(needBot(id).id, body.voice ?? '', body.sdp)))
route('POST', '/api/calls/samples/:id/say', ([id]) => called(() => calls.saySample(id)))
route('DELETE', '/api/calls/samples/:id', ([id]) => calls.endSample(id))

// ---- providers
route('GET', '/api/providers/:id/models', async ([id]) => getProvider(id).models())
// Claude Code and Codex are programs on this computer; this looks again at whether they are installed and signed in. With `provider`, only at that one.
route('POST', '/api/providers/check', (_, body) => (typeof body.provider === 'string' ? lookAgain(body.provider) : refreshProviders()))
route('PUT', '/api/providers/openai-compatible', (_, body) => {
  const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : ''
  if (baseUrl && !/^https?:\/\//.test(baseUrl)) fail(400, 'Base URL must start with http:// or https://')
  // An empty key keeps the stored one, so the URL can be edited without retyping the key.
  const apiKey = String(body.apiKey ?? '') || (readSecrets().compat?.apiKey ?? '')
  writeSecret('compat', baseUrl ? { baseUrl, apiKey } : null)
  announceProviders()
})

// ---- browser
route('POST', '/api/bots/:id/browser/:action', async ([id, action], body) => {
  const bot = needBot(id)
  const browser = browserFor(id)
  if (action === 'stop') return void (await browser.stop())
  // The owner's answer to "keep this login?", about what they typed into a sign-in form in one of its windows.
  if (action === 'login-offer') return void (await checked(() => browser.answerOffer(String(body.windowId), String(body.offerId), { save: body.save === true, user: body.user })))
  await browser.start(bot.headless)
  // The window of one of the bot's threads, opened if it has none: the conversation's unless another
  // thread is named. ("start" is what apps from before windows ask for.) An earlier conversation's
  // window went to the current one when it was set aside.
  if (action === 'open' || action === 'start') {
    const named = body.threadId ? db.getThread(String(body.threadId)) : undefined
    if (body.threadId && named?.botId !== id) fail(404, 'No such thread')
    const thread = named && !named.archivedAt ? named : agent.conversation(id)
    return { windowId: (await browser.windowFor(thread.id)).id }
  }
  const tab = browser.tab(String(body.tabId))
  // The owner uses a page only once they have taken control of its window, so they and the bot never act at once.
  if (!tab.win.controller) fail(409, 'Take control of the browser first.')
  // A bot's browser is for the web. Files on this computer stay out of it, whoever is driving.
  const web = (url: string) => (isWebPage(url) ? url : fail(400, 'Only web addresses can be opened in a bot’s browser.'))
  const { page } = tab
  const nav = { waitUntil: 'commit', timeout: 30_000 } as const
  if (action === 'navigate') {
    const raw = String(body.url ?? '').trim()
    const url = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : raw.includes('.') && !raw.includes(' ') ? `https://${raw}` : `https://www.google.com/search?q=${encodeURIComponent(raw)}`
    await page.goto(web(url), nav)
  } else if (action === 'back') await page.goBack(nav)
  else if (action === 'forward') await page.goForward(nav)
  else if (action === 'reload') await page.reload(nav)
  else if (action === 'close-tab') await page.close()
  else if (action === 'focus-tab') browser.focus(tab)
  else fail(404, 'Unknown browser action')
})

/** Ends the connections a paired computer has open. Set once the server exists. */
let hangUp = (_who: string) => {}
/** Whether it has yet to listen at the address the network setting asks for. Set once it listens (startServer). */
let moving = () => false

/** What someone sees who opens the server's address in a browser. */
const NOTE = `This is an OpenKumi server. It has no page of its own.

To use it, open the OpenKumi desktop app, go to Settings > Environments,
choose "Add environment" and paste the link you were given.
`

function createServer() {
  const server = http.createServer(async (req, res) => {
    const url = addressOf(req)
    if (!url) return void res.writeHead(400).end()
    allowApp(req, res)
    if (req.method === 'OPTIONS') return void res.writeHead(204).end()
    // An engine fetching the tools of the turn it is running. Only programs on this computer may,
    // and the address itself is the secret: it is made for one turn and stops working after it.
    const tools = url.pathname.match(/^\/mcp\/([\w-]+)$/)
    if (tools) {
      if (!fromHere(req)) return void res.writeHead(403).end()
      return handleToolEndpoint(req, res, tools[1])
    }
    if (!url.pathname.startsWith('/api/')) return void res.writeHead(url.pathname === '/' ? 200 : 404, { 'Content-Type': 'text/plain; charset=utf-8' }).end(NOTE)
    // Sound or video played as it streams, at an address made for that one file (media.ts): the address is the key.
    const played = url.pathname.match(/^\/api\/media\/([\w-]{32})$/)
    if (played && (req.method === 'GET' || req.method === 'HEAD')) return media.play(req, res, played[1])
    const json = (status: number, body: unknown) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))
    // Who is here: lets the desktop app tell an OpenKumi server from anything else at an address,
    // and whether the access code it holds is still the right one.
    if (url.pathname === '/api/hello') {
      // The app on this computer reads the access code from the data folder, so it is told where
      // that is (and which process this is, for what runs the servers here to stop one). A web page
      // that has had its own name pointed at this computer is not: it would arrive from this
      // computer too, but asking for that other name.
      const local = fromHere(req) && LOCAL.has((req.headers.host ?? '').replace(/:\d+$/, ''))
      // Before the app sends the code it read there, it wants to know that this really is the
      // server the code belongs to, and not something else that got to the port first. So it sends
      // a value of its own choosing, and gets back that value signed with the code.
      const challenge = url.searchParams.get('challenge')
      const proof = local && challenge ? { proof: crypto.createHmac('sha256', accessToken()).update(challenge).digest('hex') } : {}
      // A paired computer asks the same before it sends its key to an address, naming itself by a
      // tag instead of the key (see clients.ts).
      const tag = url.searchParams.get('device')
      const signed = challenge && tag && /^[0-9a-f]{16,128}$/.test(challenge) && /^[0-9a-f]{64}$/.test(tag) ? proveTo(tag, challenge, serverId()) : undefined
      const device = signed === undefined ? {} : { device: signed ? { known: true, proof: signed } : { known: false } }
      return void json(200, { app: 'openkumi', version: VERSION, protocol: PROTOCOL, id: serverId(), authorized: isAllowed(req, url), ...(local ? { home: HOME, pid: process.pid } : {}), ...proof, ...device })
    }
    try {
      // Pairing: a computer that has no key yet shows that it was given the code (see clients.ts).
      if (req.method === 'POST' && url.pathname === '/api/pair/begin') {
        const begun = beginPairing(String((await readJson(req)).nonce ?? ''))
        return void (begun ? json(200, begun) : json(403, { error: 'There is no pairing code to use right now. Make a new one on the other computer.' }))
      }
      if (req.method === 'POST' && url.pathname === '/api/pair/finish') {
        const body = await readJson(req)
        const paired = finishPairing(String(body.nonce ?? ''), String(body.serverNonce ?? ''), String(body.proof ?? ''), String(body.name ?? ''))
        // With its key, the computer is told what to call this server: whose it is, where several people have one here.
        return void (paired ? json(200, { ...paired, name: placeName() }) : json(403, { error: 'The pairing code was not right, or it has run out. Make a new one on the other computer.' }))
      }
      // What a phone's share sheet sends comes without the phone's key: what it is sealed with says whose it is (parcels.ts).
      if (req.method === 'POST' && url.pathname === '/api/parcel') {
        return void json(200, { results: [await receive(url.searchParams.get('device') ?? '', url.searchParams.get('id') ?? '', req)] })
      }
      // Signing in to OpenKumi Connect: a device that has no key yet is shown that this is the
      // computer the service told it of, then shows its sign-in and that the sign-in is its own,
      // which this server checks itself (connect/sign-in.ts). It gets in as a pairing does, never
      // as this computer. There is nothing here while no setting names the service and this
      // computer never registered.
      if (req.method === 'POST' && url.pathname === '/api/connect/hello' && connectOn()) return void json(200, signIns.proof(String((await readJson(req)).nonce ?? '')))
      if (req.method === 'POST' && url.pathname === '/api/connect/sign-in' && connectOn()) {
        const body = await readJson(req)
        const shown = { token: String(body.token ?? ''), device: String(body.device ?? ''), proof: String(body.proof ?? ''), value: String(body.value ?? ''), name: String(body.name ?? '') }
        return void json(200, { ...(await signIns.signIn(shown, req.socket.remoteAddress ?? '')), name: placeName(), person: PERSON })
      }
    } catch (e: any) {
      if (e instanceof NotOurs) return void json(401, { error: 'The access code was not accepted.' })
      return void json(e instanceof HttpError || channels.isChannelError(e) || e instanceof signIns.Refused ? e.status : 500, { error: String(e?.message ?? e).split('\n')[0] })
    }
    if (url.pathname.startsWith('/api/artifacts/')) res.setHeader('Cache-Control', 'no-store')
    if (!isAllowed(req, url)) return void json(401, { error: 'The access code was not accepted.' })
    try {
      for (const [method, pattern, handler, raw] of routes) {
        const match = req.method === method && url.pathname.match(pattern)
        if (!match) continue
        const body = method === 'GET' || raw ? {} : await readJson(req)
        const params = match.slice(1).map(decodeURIComponent)
        // An app that has not heard yet that a bot's id changed still reaches it by the one it had.
        if (url.pathname.startsWith('/api/bots/') && params.length) params[0] = findBot(params[0])?.id ?? params[0]
        const result = await handler(params, body, { url, req, res })
        if (result === SENT) return
        return void json(200, result ?? { ok: true })
      }
      throw new HttpError(404, 'Not found')
    } catch (e: any) {
      json(e instanceof HttpError || channels.isChannelError(e) ? e.status : 500, { error: String(e?.message ?? e).split('\n')[0] })
    }
  })
  // A hundred megabytes from a phone take a while over a slow line: as long as iOS is given for what
  // is shared (Kept.swift in apps/mobile/modules/share). Node would hang up after five minutes.
  server.requestTimeout = 30 * 60_000
  // Only this computer and the local network are served. Anywhere else, Tailscale included, a
  // device's key goes only over https, through an address put in front of this server, which
  // connects from this computer. So a connection straight from there is closed before anything is
  // read from it.
  server.on('connection', (socket) => {
    if (!served(socket.remoteAddress ?? '')) socket.destroy()
  })

  const wss = new WebSocketServer({ noServer: true })
  /** Who opened each connection: "owner", or a paired computer's id. */
  const owners = new WeakMap<WebSocket, string>()
  /** The connections of apps that fetch the superpower catalog themselves: they are told it changed, not sent it. */
  const lean = new WeakSet<WebSocket>()
  server.on('upgrade', (req, socket, head) => {
    const url = addressOf(req)
    const who = url?.pathname === '/ws' ? whoIs(req, url) : null
    if (!who) return socket.destroy()
    wss.handleUpgrade(req, socket, head, (ws) => {
      owners.set(ws, who)
      if (without(url!, 'superpowers')) lean.add(ws)
      // An app says which app it is as it connects, to be counted (telemetry.ts).
      telemetry.appConnected(who, { app: url!.searchParams.get('app'), version: url!.searchParams.get('appVersion'), os: url!.searchParams.get('os') }, who === 'owner')
      wss.emit('connection', ws)
    })
  })

  /**
   * A picture of a bot's browser, sent as bytes rather than as text inside an event, so that the
   * app can hand it to a worker without reading it: one byte saying what this is (1, a picture),
   * the picture's width and height (two bytes each), the length of the view's name (two bytes),
   * the name ("<bot>:<tab>"), then the JPEG itself.
   */
  const sendFrame = (ws: WebSocket, key: string, frame: Frame) => {
    // A slow connection gets fewer pictures instead of a growing queue of old ones.
    if (ws.readyState !== ws.OPEN || ws.bufferedAmount > 1_500_000) return
    const name = Buffer.from(key)
    const head = Buffer.alloc(7)
    head.writeUInt8(1, 0)
    head.writeUInt16BE(frame.width, 1)
    head.writeUInt16BE(frame.height, 3)
    head.writeUInt16BE(name.length, 5)
    ws.send(Buffer.concat([head, name, Buffer.from(frame.data, 'base64')]), { binary: true })
  }
  onEvent((event) => {
    // Written out once for every connection, not once for each.
    const text = JSON.stringify(event)
    const short = event.type === 'superpowers' ? JSON.stringify({ type: 'superpowers.changed' } satisfies ServerEvent) : text
    wss.clients.forEach((ws) => ws.readyState === ws.OPEN && ws.send(lean.has(ws) ? short : text))
  })

  // ---- the heartbeat
  // A connection can die without closing: a phone put away, a computer that slept, a network that
  // changed. Every 20 seconds each one is sent a ping the app can read, so an app that hears nothing
  // for a while knows to ask, and one at the protocol's level, which the app's socket answers by
  // itself. A connection that has not answered two in a row is ended: what would be sent to it
  // would only pile up here.
  const PING = JSON.stringify({ type: 'ping' } satisfies ServerEvent)
  /** How many of the last protocol pings each connection has left unanswered. */
  const unanswered = new WeakMap<WebSocket, number>()
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.readyState !== ws.OPEN) continue
      const missed = unanswered.get(ws) ?? 0
      if (missed >= 2) {
        ws.terminate()
        continue
      }
      unanswered.set(ws, missed + 1)
      ws.ping()
      ws.send(PING)
    }
  }, 20_000)
  beat.unref()

  wss.on('connection', (ws) => {
    ws.on('pong', () => unanswered.set(ws, 0))
    // At once, which also tells the app that this server sends them.
    ws.send(PING)
    // Live browser views this socket is watching, keyed by bot and tab.
    const views = new Map<string, Promise<() => void>>()
    const drop = (key: string) => {
      views.get(key)?.then((unsubscribe) => unsubscribe()).catch(() => {})
      views.delete(key)
    }
    // The views of the app that have taken control of a window over this socket.
    const viewers = new Set<string>()
    ws.on('message', (raw) => {
      let msg: ClientEvent
      try {
        msg = JSON.parse(String(raw))
      } catch {
        return
      }
      if (msg.type === 'ping') return void ws.send(PING)
      const browser = browserFor(findBot(msg.botId)?.id ?? msg.botId)
      if (msg.type === 'browser.control') {
        const viewer = String(msg.viewer)
        if (msg.action === 'take') {
          viewers.add(viewer)
          browser.take(msg.windowId, viewer)
        } else if (msg.action === 'give') browser.give(msg.windowId, viewer)
        else if (msg.action === 'decline') browser.decline(msg.windowId)
        return
      }
      const key = `${msg.botId}:${msg.tabId}`
      if (msg.type === 'browser.subscribe') {
        if (views.has(key)) return
        const { botId, tabId } = msg
        const view = browser.subscribe(tabId, (f) => sendFrame(ws, `${botId}:${tabId}`, f))
        views.set(key, view)
        view.catch(() => views.delete(key))
      } else if (msg.type === 'browser.unsubscribe') {
        drop(key)
      } else if (msg.type === 'browser.input') {
        // Watching is not driving: the page only takes input from the view that took control.
        if (viewers.has(browser.controllerOf(msg.tabId) ?? '')) browser.input(msg.tabId, msg.input)
      }
    })
    ws.on('close', () => {
      ;[...views.keys()].forEach(drop)
      viewers.forEach(letGo)
    })
  })

  /** Ends every open connection, so the server can stop listening at once. Also when it only moves to another address: the heartbeat goes on. */
  const hangUpAll = () => {
    wss.clients.forEach((ws) => ws.terminate())
    server.closeAllConnections()
  }
  hangUp = (who) => wss.clients.forEach((ws) => owners.get(ws) === who && ws.terminate())
  return { server, hangUp: hangUpAll }
}

/** The app that started this server, when one did: the desktop app runs it as a process of its own. */
const parent = (process as { parentPort?: { postMessage(message: unknown): void } }).parentPort

/**
 * Starts serving. Only this computer is served unless network access is on; switching that on or
 * off in Settings means listening on a different address, which is done here without a restart.
 */
export function startServer(): http.Server {
  const { server, hangUp } = createServer()
  const wanted = () => (lanOn() ? '0.0.0.0' : '127.0.0.1')
  let host = wanted()
  /** The address it listens at: none between hanging up on one and listening at the next. */
  let bound: string | null = null
  moving = () => bound !== wanted()
  const describe = () => {
    // Run by the desktop app, what is printed goes into a log file, and the app shows the link itself.
    if (host === '127.0.0.1' || parent) return
    console.log(`  Other computers on your network can reach it at ${homeAddresses().map((ip) => `http://${ip}:${PORT}`).join(' or ')}`)
    console.log(`  To let one in, run "${FIRST ? 'npm run pair' : `openkumi pair --for ${PERSON}`}" here and enter the code it prints in the app there.\n`)
  }
  server.on('error', (e: NodeJS.ErrnoException) => {
    console.error(e.code !== 'EADDRINUSE' ? e : `Port ${PORT} is already in use. ${FIRST ? 'Set OPENKUMI_PORT to use another.' : `Is ${PERSON}’s server running already?`}`)
    process.exit(1)
  })
  server.listen(PORT, host, () => {
    bound = host
    // Made now rather than at the first request, so the app on this computer can read it.
    accessToken()
    console.log(`\n  The OpenKumi server is running at http://127.0.0.1:${PORT}`)
    if (FROM_REPOSITORY) console.log(`  Run from the repository, with its data in ${HOME_LABEL}.`)
    console.log('  It has no page of its own: open the OpenKumi desktop app to use it.\n')
    describe()
    parent?.postMessage({ type: 'ready', port: PORT })
    process.send?.({ type: 'ready', port: PORT })
  })
  onSettingsChange(() => {
    if (wanted() === host) return
    host = wanted()
    // The request that changed the setting is answered first; then everyone is moved over.
    setTimeout(() => {
      bound = null
      server.close(() =>
        server.listen(PORT, host, () => {
          bound = host
          console.log(host === '127.0.0.1' ? '  Network access is off: only this computer is served.\n' : '  Network access is on.')
          describe()
        }),
      )
      hangUp()
    }, 150)
  })
  return server
}
