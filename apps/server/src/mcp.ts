// The services superpowers bring, such as Notion, reached over MCP. Every bot that has one gets a
// connection of its own and, for services that need an account, a sign-in of its own, so two bots
// can use two different accounts. Signing a bot in to a service is what activates the superpower.
// It happens in the owner's own browser (the desktop app catches the way back, at APP_RETURN) or
// in the bot's browser, which works from any device (see browser.ts). A service that refuses the
// app's address is signed in to in the bot's browser alone (`botBrowserOnly`), unless it takes a
// way back to a port of the owner's own computer (`loopback`), where the desktop app waits for it.
// A service each owner runs themselves, such as Home Assistant, is at an address the owner gives
// for each bot when activating it. It is kept with the bot's sign-in, and a new address means a new
// sign-in.
import crypto from 'node:crypto'
import dns from 'node:dns/promises'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import {
  Client,
  InsufficientScopeError,
  SSEClientTransport,
  StreamableHTTPClientTransport,
  UnauthorizedError,
  auth,
  type CallToolResult,
  type OAuthClientProvider,
  type OAuthDiscoveryState,
  type StoredOAuthClientInformation,
  type StoredOAuthTokens,
} from '@modelcontextprotocol/client'
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/client/stdio'
import type { SuperpowerStatus } from '@openkumi/shared'
import { type PlannedTool, guarded, lookUpWith, orAsk } from './approvals.ts'
import * as builtin from './builtin.ts'
import { SIGN_IN_RETURN, browserFor } from './browser.ts'
import { VERSION, emit, privateDir, workspaceDir } from './config.ts'
import * as google from './google/account.ts'
import { served } from './network.ts'
import { type Service, actionsOf, allowanceOf, builtinOf, enabledSuperpowers, postsOf, serviceOf, signedIn, superpowerName } from './superpowers.ts'
import { draftTool } from './typefully.ts'
import type { Tool, ToolContext } from './tools.ts'

/** A bot's account with a service has lapsed, or does not allow what was asked: the owner has to sign it in again. */
export class NeedsSignIn extends Error {}

/** A service's tool, with what a watch needs of it (watch.ts): whether it only reads, and its result as the service gave it. */
export interface ServiceTool extends Tool {
  /** The service it belongs to, by name. */
  app: string
  /** The service's own name for it. */
  own: string
  /** It only reads: the service marks it so, or the superpower's manifest lists it. */
  readOnly: boolean
  call(args: Record<string, unknown>, signal?: AbortSignal): Promise<CallToolResult>
  /** Calendar reads for Today, with the same visibility limits as find_events. */
  agenda?: (calendarId: string, start: Date, end: Date, signal: AbortSignal) => Promise<{
    uid?: string; title?: string; location?: string; start: { date?: string; at?: string }; end: { date?: string; at?: string }
  }[]>
  /** For one whose calls are actions the owner decides about (approvals.ts). */
  plan?: PlannedTool['plan']
  power?: string
}

/** The superpowers switched on for a bot that bring a service over MCP. */
const services = (botId: string) => enabledSuperpowers(botId).filter((id) => serviceOf(id))
/** The superpowers switched on for a bot whose service OpenKumi speaks to itself (builtin.ts). */
const builtins = (botId: string) => enabledSuperpowers(botId).filter((id) => builtinOf(id))

/**
 * Nothing answered at the service's address: the connection was refused, as it is when an app on
 * this computer is not open, or there was no way to it. Node's fetch says only "fetch failed"; why
 * is in its cause.
 */
const GONE = new Set(['ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH'])
function refused(e: unknown): boolean {
  for (let at: any = e, depth = 0; at && depth < 6; at = at.cause, depth++) {
    if (GONE.has(at.code) || /ECONNREFUSED/.test(String(at.message))) return true
  }
  return false
}

/** What to say about a service that could not be reached: what its superpower says for that, or what went wrong. */
const unreachable = (service: Service, e: any) => (service.unreachable && refused(e) ? service.unreachable : String(e?.message ?? e).split('\n')[0].slice(0, 300))

function needService(id: string): Service {
  const service = serviceOf(id)
  if (!service) throw new Error('That superpower has nothing to sign in to.')
  return service
}

// ---- sign-in

/**
 * Where a service sends the owner's own browser back to. The OpenKumi app on that computer is what
 * opens it, and passes it on (apps/desktop/src/main.ts).
 */
const APP_RETURN = 'openkumi://sign-in/callback'
/** Where a service is, as a sign-in is bound to it: its address without the options asked of it there. */
const placeOf = (url: string) => (URL.canParse(url) ? `${new URL(url).origin}${new URL(url).pathname}` : url)
/** Which browser a sign-in happens in: the owner's own ('app'), or the bot's ('bot'). */
type Via = 'app' | 'bot'

/**
 * A sign-in in the owner's own browser that comes back to a port of their computer: that way back,
 * and what the sign-in keeps of its own until it is done (the client registered for it, its PKCE
 * verifier, what was found out about the service). Only then does it become the bot's, so nothing
 * the bot does meanwhile, such as its own connection trying to sign in again, gets in its way.
 */
interface Loop {
  back: string
  client?: StoredOAuthClientInformation
  verifier?: string
  discovery?: OAuthDiscoveryState
}

/** Sign-ins waiting for the browser to come back, by the `state` value sent with them. */
const pending = new Map<string, { botId: string; id: string; via: Via; url?: string; loop?: Loop; at: number }>()

/** A way back to a port of the owner's own computer, where the desktop app waits for the browser (apps/desktop/src/main.ts). */
const LOOPBACK = /^http:\/\/127\.0\.0\.1:\d{2,5}\/$/
/** How long a sign-in that was started may take to come back. */
const SIGN_IN_TIME = 15 * 60_000

interface Saved {
  connectionId?: string
  client?: StoredOAuthClientInformation
  tokens?: StoredOAuthTokens
  verifier?: string
  discovery?: OAuthDiscoveryState
  /** The service's address when these were saved: an app on this computer can move, and none of it holds at a new address. */
  url?: string
}

const savedFile = (botId: string, id: string) => path.join(privateDir(botId), 'superpowers', `${id}.json`)
function readSaved(file: string): Saved {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return {}
  }
}

/**
 * Where a bot's service is: the superpower's own address, or, for a service each owner runs
 * themselves, the one the owner gave for this bot. Undefined until there is one.
 */
function urlOf(botId: string, id: string): string | undefined {
  const service = serviceOf(id)
  if (!service?.address) return service?.url
  const { url } = readSaved(savedFile(botId, id))
  return typeof url === 'string' && URL.canParse(url) ? url : undefined
}

/**
 * Whether plain http is used with this host: only an address written out as numbers, of this
 * computer or of the local network. A name is not taken for where it leads (the vault's rule, see
 * secrets.ts): what the bot's account sends would go wherever the name led that day.
 */
const plainAllowed = (hostname: string) => {
  const host = hostname.replace(/^\[|\]$/g, '')
  return net.isIP(host) !== 0 && served(host)
}

/** The address an owner gave for a service they run themselves, checked, without anything after its port. */
export async function givenAddress(service: Service, said: string): Promise<string> {
  const { example } = service.address!
  let text = said.trim()
  if (!text) throw new Error(`Enter the address of your ${service.name}, like ${example}.`)
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    // Written without http:// or https://: numbers and names of the home network are plain http, any other name is https.
    const host = text.split(/[/:?#]/)[0]
    text = `${net.isIP(host) || !host.includes('.') || /\.(local|lan|home|internal)$/i.test(host) ? 'http' : 'https'}://${text}`
  }
  let at: URL
  try {
    at = new URL(text)
  } catch {
    throw new Error(`That is not an address. It looks like ${example}.`)
  }
  if (!/^https?:$/.test(at.protocol) || !at.hostname || at.username || at.password) throw new Error(`That is not an address OpenKumi can use. It looks like ${example}.`)
  if (at.protocol === 'http:' && !plainAllowed(at.hostname)) {
    // Where the name leads right now is offered, for the owner to enter instead.
    const found = await dns.lookup(at.hostname, { family: 4 }).catch(() => null)
    const numbers = found && served(found.address) ? ` Right now ${at.hostname} is at http://${found.address}${at.port ? `:${at.port}` : ''}.` : ''
    throw new Error(`An address that starts with http:// has to be the numbers of a device at home, like ${example}, because a name can lead somewhere else.${numbers} A name works when the address starts with https://.`)
  }
  return at.origin
}

/** Where the service is at the address an owner gave: the first of its superpower's paths that is there. */
async function locate(service: Service, origin: string): Promise<string> {
  const nothing = `Nothing answered at ${origin}. Check the address, and that ${service.name} is on and can be reached from the computer that runs your bots.`
  for (const at of service.address!.paths) {
    const answer = await fetch(origin + at, { redirect: 'manual', signal: AbortSignal.timeout(10_000) }).catch((e) => {
      const why = String(e?.cause?.message ?? e?.message ?? e).split('\n')[0]
      throw new Error(
        refused(e) || e?.name === 'TimeoutError'
          ? nothing
          : `Could not connect to ${origin}: ${why}`,
      )
    })
    await answer.body?.cancel().catch(() => {})
    // Something in front of the service answered for it, and the service did not.
    if ([502, 503, 504].includes(answer.status)) throw new Error(nothing)
    if (answer.status !== 404) return origin + at
  }
  throw new Error(service.address!.missing ?? `There is no ${service.name} for a bot at ${origin}.`)
}

/** Refreshing tokens keeps this ID. Signing in again requires a new dashboard preview. */
export function connectionId(botId: string, id: string) {
  const saved = readSaved(savedFile(botId, id))
  return saved.tokens && enabledSuperpowers(botId).includes(id) ? saved.connectionId ?? 'original' : undefined
}

/** One bot's account with one service, kept in the bot's private folder where the bot cannot read it. */
class Credentials implements OAuthClientProvider {
  private file: string
  private botId: string
  private id: string
  private via: Via
  /** The service's address this sign-in is for, read once: an app on this computer can move while it goes on. */
  private url?: string
  /** Where the user has to go to sign in, once the service has asked for that. */
  authUrl: URL | null = null
  /** For a sign-in that comes back to a port of the owner's computer: nothing the bot has is used or changed until it is done. */
  private loop?: Loop

  constructor(botId: string, id: string, via: Via = 'bot', url = urlOf(botId, id), loop?: Loop) {
    this.botId = botId
    this.id = id
    this.via = via
    this.url = url
    this.loop = loop
    this.file = savedFile(botId, id)
  }

  private load(): Saved {
    return readSaved(this.file)
  }

  private save(patch: Partial<Saved>) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    fs.writeFileSync(this.file, JSON.stringify({ ...this.load(), ...patch }, null, 2), { mode: 0o600 })
    fs.chmodSync(this.file, 0o600)
  }

  clear() {
    fs.rmSync(this.file, { force: true })
  }

  newConnection() {
    this.save({ connectionId: crypto.randomUUID() })
  }

  hasTokens() {
    return !!this.load().tokens
  }

  // The owner's own browser comes back to the app, at its address or a port of their computer; the bot's browser catches its address on the way.
  get redirectUrl() {
    return this.loop?.back ?? (this.via === 'app' ? APP_RETURN : SIGN_IN_RETURN)
  }

  get clientMetadata() {
    return {
      client_name: 'OpenKumi',
      // Both, so a bot can be signed in either way with the one registration; the bot's alone where the service refuses the app's.
      // A port of the owner's computer is a new one each time, so a sign-in that comes back there registers for it, and for the bot's.
      redirect_uris: this.loop ? [SIGN_IN_RETURN, this.loop.back] : serviceOf(this.id)?.botBrowserOnly ? [SIGN_IN_RETURN] : [SIGN_IN_RETURN, APP_RETURN],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }
  }

  state() {
    const now = Date.now()
    for (const [key, p] of pending) if (now - p.at > SIGN_IN_TIME) pending.delete(key)
    const state = crypto.randomBytes(18).toString('base64url')
    pending.set(state, { botId: this.botId, id: this.id, via: this.via, url: this.url, ...(this.loop && { loop: this.loop }), at: now })
    return state
  }

  /** Writes down where the service is, for one the owner gave the address of, before there is a sign-in to keep it with. */
  at(url: string) {
    this.save({ url })
  }

  // A service that goes by the way back's own address is never registered with: that address, as a page's, is who the bot says it is.
  // What is kept of it is only what the sign-in itself notes beside it, such as who gave the tokens out.
  // A sign-in that comes back to a port of the owner's computer keeps all this of its own, and it becomes the bot's with the tokens.
  clientInformation = () =>
    serviceOf(this.id)?.client === 'return-address' ? { ...this.load().client, client_id: `${new URL(SIGN_IN_RETURN).origin}/` } : this.loop ? this.loop.client : this.load().client
  saveClientInformation = (client: StoredOAuthClientInformation) => (this.loop ? void (this.loop.client = client) : this.save({ client }))
  tokens = () => (this.loop ? undefined : this.load().tokens)
  saveTokens = (tokens: StoredOAuthTokens) => this.save({ tokens, url: this.url, ...(this.loop && { client: this.loop.client, discovery: this.loop.discovery }) })
  saveCodeVerifier = (verifier: string) => (this.loop ? void (this.loop.verifier = verifier) : this.save({ verifier }))
  discoveryState = () => (this.loop ? this.loop.discovery : this.load().discovery)
  saveDiscoveryState = (discovery: OAuthDiscoveryState) => (this.loop ? void (this.loop.discovery = discovery) : this.save({ discovery, url: this.url }))

  /** What was saved was for another address than `url`. Options asked of the service at the same address (PostHog's ?split_writes) are no other address. */
  savedFor = (url: string) => placeOf(this.load().url ?? url) !== placeOf(url)

  codeVerifier() {
    const verifier = this.loop ? this.loop.verifier : this.load().verifier
    if (!verifier) throw new Error('No sign-in is in progress')
    return verifier
  }

  redirectToAuthorization(url: URL) {
    this.authUrl = url
  }

  invalidateCredentials(scope: 'all' | 'client' | 'tokens' | 'verifier' | 'discovery') {
    // What the bot has stays as it was while a sign-in of its own is under way.
    if (this.loop) {
      if (scope === 'all') Object.assign(this.loop, { client: undefined, verifier: undefined, discovery: undefined })
      else if (scope !== 'tokens') this.loop[scope] = undefined
    } else if (scope === 'all') this.clear()
    else this.save({ [scope]: undefined })
  }
}

/**
 * What a sign-in to a superpower's service is done with: its address, and what the bot asks for
 * there. For a service each owner runs themselves the address is the one just `given`, looked for
 * there, or else the one the bot has.
 */
async function signInTo(botId: string, id: string, given?: string) {
  const service = needService(id)
  let serverUrl = service.url
  if (service.address) {
    serverUrl = given?.trim() ? await locate(service, await givenAddress(service, given)) : urlOf(botId, id)
    if (!serverUrl) throw new Error(`Enter the address of your ${service.name}, like ${service.address.example}.`)
  }
  if (!serverUrl) throw new Error('That superpower has nothing to sign in to.')
  return { serverUrl, scope: service.scopes?.join(' ') }
}

/**
 * Starts signing a bot in to a superpower's service, which activates the superpower once it is
 * done. In the owner's own browser, the page to open there is given back; in the bot's browser, the
 * window it opened in, which the owner then uses from whichever device they are on. `done` when the
 * account the bot has still works, except in the owner's browser by way of a port of their computer
 * (`redirect`), which always signs in anew. `address` is where the service is, for one the owner
 * runs themselves: given the first time and to change it, and otherwise the one the bot has.
 */
export async function login(botId: string, id: string, headless: boolean, via: Via, address?: string, redirect?: string): Promise<{ url?: string; windowId?: string; done?: true; address?: string }> {
  const service = needService(id)
  // Where the desktop app waits on the owner's computer for their browser, for a service that sends it back only to such a port.
  const back = via === 'app' && service.loopback && redirect !== undefined ? redirect : undefined
  if (back !== undefined && !LOOPBACK.test(back)) throw new Error('That is not a way back to this computer.')
  if (via === 'app' && service.botBrowserOnly && !back) {
    throw new Error(
      service.loopback
        ? `${service.name} can be signed in to with your browser only from the OpenKumi app on the computer that browser is on. Update the app, or sign in inside the bot’s browser.`
        : `${service.name} can be signed in to only inside the bot’s browser.`,
    )
  }
  // Looking for the service at an address takes a while. An attempt that another has overtaken by then gives way to it.
  const attempt = (attempts.get(key(botId, id)) ?? 0) + 1
  attempts.set(key(botId, id), attempt)
  const signIn = await signInTo(botId, id, address)
  if (attempts.get(key(botId, id)) !== attempt) throw new Error('Another sign-in was started after this one.')
  // Activating starts afresh: whatever an earlier attempt left behind is of no use. So does a
  // sign-in to an app that has moved since, or that the owner gave another address for.
  const before = new Credentials(botId, id)
  const active = enabledSuperpowers(botId).includes(id)
  if (!active || before.savedFor(signIn.serverUrl)) {
    before.clear()
    if (service.address) {
      before.at(signIn.serverUrl)
      // The connection it had was to the address before.
      if (active) await signedOut(botId, id)
    }
  }
  const creds = new Credentials(botId, id, via, signIn.serverUrl, back ? { back } : undefined)
  const result = await auth(creds, signIn).catch((e) => {
    throw service.unreachable && refused(e) ? new Error(service.unreachable) : e
  })
  if (result === 'AUTHORIZED') {
    creds.newConnection()
    signedIn(botId, id)
    await reconnect(botId, id)
    return { done: true }
  }
  // The page is opened in a browser, so it must be a web address and nothing else.
  if (!creds.authUrl || !/^https?:$/.test(creds.authUrl.protocol)) throw new Error('The service did not offer a sign-in page.')
  if (via === 'app') return { url: String(creds.authUrl) }
  // For a service the owner gave the address of, the address as it was taken: the app waits for the bot to be connected there.
  return { ...(service.address && { address: new URL(signIn.serverUrl).origin }), windowId: await browserFor(botId).signIn(id, String(creds.authUrl), headless, async (back) => void (await finishLogin(back.searchParams, 'bot', botId))) }
}

/**
 * Finishes a sign-in with what the service sent the browser back with, and activates the superpower.
 * `back` is the port of the owner's computer it came back to, for one that was to come back there.
 */
async function finishLogin(params: URLSearchParams, via: Via, botId?: string, back?: string): Promise<{ botId: string; id: string }> {
  const state = params.get('state') ?? ''
  const waiting = pending.get(state)
  // Only a sign-in that was started here, the way it came back, for that bot, and only once.
  const where = (waiting?.loop?.back ?? '') === (back ?? '')
  if (!waiting || waiting.via !== via || !where || (botId && waiting.botId !== botId) || Date.now() - waiting.at > SIGN_IN_TIME) throw new Error('This sign-in has expired. Start it again from the bot’s Superpowers.')
  pending.delete(state)
  const code = params.get('code')
  if (!code) throw new Error(params.get('error_description') || 'The sign-in was not completed.')
  // At the address the sign-in began at: if the app has moved since, the bot is asked to sign in again there.
  const signIn = { ...(await signInTo(waiting.botId, waiting.id)), ...(waiting.url && { serverUrl: waiting.url }) }
  finishing.add(waiting)
  try {
    const credentials = new Credentials(waiting.botId, waiting.id, via, signIn.serverUrl, waiting.loop)
    await auth(credentials, { ...signIn, authorizationCode: code, iss: params.get('iss') ?? undefined })
    credentials.newConnection()
    signedIn(waiting.botId, waiting.id)
    await reconnect(waiting.botId, waiting.id)
  } finally {
    finishing.delete(waiting)
  }
  return { botId: waiting.botId, id: waiting.id }
}

/** The owner's own browser came back to the app with `address`, which the app passed on. */
export async function finishAppSignIn(address: string): Promise<{ botId: string; id: string }> {
  // To a port of the owner's computer, as a service's sign-in started here asked: the app waited there for it.
  const state = URL.canParse(address) ? (new URL(address).searchParams.get('state') ?? '') : ''
  const back = pending.get(state)?.loop?.back
  if (back && address.startsWith(`${back}?`)) return finishLogin(new URL(address).searchParams, 'app', undefined, back)
  // From Google it comes back to the computer the browser is on, where the app waited for it.
  if (google.returned(address)) {
    const done = await google.finish(address, (botId, id) => enabledSuperpowers(botId).includes(id))
    try {
      await builtin.signedInWithGoogle(done.botId, done.id)
    } finally {
      // One that is active is tried again at once, so the app stops asking for a sign-in.
      if (enabledSuperpowers(done.botId).includes(done.id)) recheck(done.botId, done.id)
    }
    return done
  }
  if (!address.startsWith(`${APP_RETURN}?`)) throw new Error('That is not the way back from a sign-in.')
  return finishLogin(new URL(address).searchParams, 'app')
}

/**
 * Starts signing a bot in with the owner's Google Account, for a superpower that works in Google:
 * gives the page to open in their browser. `redirect` is where the OpenKumi app on the computer
 * they are at waits for Google to send that browser back.
 */
export function loginWithGoogle(botId: string, id: string, redirect: unknown): { url: string } {
  if (typeof redirect !== 'string') throw new Error(`${superpowerName(id)} is activated from the OpenKumi app on a computer, which opens Google’s sign-in in your browser. Update the app there if it does not offer that.`)
  return { url: google.begin(botId, id, builtin.googleScopes(id), redirect) }
}

/** How many sign-ins have been started for each bot and superpower, so that one started earlier does not undo a later one. */
const attempts = new Map<string, number>()

/** Sign-ins that have come back and whose keys are being fetched and kept. */
const finishing = new Set<{ botId: string }>()

/** Whether one of a bot's sign-ins is under way: what it brings back is kept in the bot's folder. */
export const signingIn = (botId: string) =>
  [...pending.values()].some((p) => p.botId === botId && Date.now() - p.at <= SIGN_IN_TIME) || [...finishing].some((p) => p.botId === botId) || google.signingIn(botId)

/** The owner gave up on a sign-in. A superpower that was being activated is left as it was, with nothing kept. */
export function cancelLogin(botId: string, id: string) {
  // One with Google that was being activated goes with what was kept for it; one that is active stays signed in as it was.
  if (builtin.worksInGoogle(id)) return builtin.giveUp(botId, id)
  browserFor(botId).endSignIn(id)
  for (const [state, p] of pending) if (p.botId === botId && p.id === id) pending.delete(state)
  if (!enabledSuperpowers(botId).includes(id)) new Credentials(botId, id).clear()
}

// ---- live connections

interface Live {
  client: Client
  tools: ServiceTool[]
}

const key = (botId: string, id: string) => `${botId}\n${id}`
const live = new Map<string, Promise<Live>>()
const statuses = new Map<string, SuperpowerStatus>()
/** When a connection last failed, so a broken service is not retried on every step of a turn. */
const failed = new Map<string, number>()

function setStatus(botId: string, id: string, status: SuperpowerStatus | null) {
  // For a service the owner gave the address of, where that is, as the owner gave it.
  const at = status && serviceOf(id)?.address ? urlOf(botId, id) : undefined
  if (at) status = { ...status!, address: new URL(at).origin }
  if (status) statuses.set(key(botId, id), status)
  else statuses.delete(key(botId, id))
  emit({ type: 'superpower.status', botId, id, status })
}

export function superpowerStatuses(): Record<string, Record<string, SuperpowerStatus>> {
  const out: Record<string, Record<string, SuperpowerStatus>> = {}
  for (const [k, status] of statuses) {
    const [botId, id] = k.split('\n')
    ;(out[botId] ??= {})[id] = status
  }
  return out
}

/** What a bot calls a service's tool: its superpower's id, then the service's own name for it. */
/** The name a bot calls a service's tool by: its superpower's id, then the service's own name for it. */
export const toolName = (id: string, name: string) => `mcp__${id}__${name}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64)
const lapsed = (service: string) => `you are not signed in to ${service} any more. Ask the user to sign you in again, under Superpowers in your settings.`

/** A tool result as text for the model. Pictures and other attachments are described, not included. */
function resultText(result: CallToolResult): string {
  const parts = (result.content ?? []).map((block) => {
    if (block.type === 'text') return block.text
    if (block.type === 'resource') return 'text' in block.resource ? String(block.resource.text) : `[file: ${block.resource.uri}]`
    if (block.type === 'resource_link') return `[link: ${block.uri}]`
    return `[${block.type} attachment]`
  })
  let text = parts.join('\n').trim()
  if (!text && result.structuredContent) text = JSON.stringify(result.structuredContent, null, 1)
  return result.isError ? `Error: ${text || 'the tool failed'}` : text || '(no output)'
}

async function open(botId: string, id: string): Promise<Live> {
  const service = needService(id)
  const k = key(botId, id)
  const result: Live = { client: null as unknown as Client, tools: [] }

  const toTools = (list: { name: string; description?: string; inputSchema?: unknown; annotations?: { readOnlyHint?: boolean } }[]): ServiceTool[] =>
    // Only those the superpower is for, where it says which.
    list.filter((t) => !service.tools || service.tools.includes(t.name)).map((t) => {
      const call: ServiceTool['call'] = async (args, signal) => {
        const current = await connect(botId, id).catch((e) => {
          throw service.unreachable && refused(e) ? new Error(service.unreachable) : e
        })
        try {
          return (await current.client.callTool({ name: t.name, arguments: args }, { signal, timeout: 120_000 })) as CallToolResult
        } catch (e) {
          if (refused(e)) {
            // The service went away; once it is back, the next use connects afresh.
            await gone(botId, id, e, current)
            throw service.unreachable ? new Error(service.unreachable) : e
          }
          // Some services let a bot connect and list its tools without its account, and
          // only ask for the account when a tool is used, so this is where a lapsed sign-in shows.
          if (!(e instanceof UnauthorizedError || e instanceof InsufficientScopeError)) throw e
          await signedOut(botId, id)
          throw new NeedsSignIn(
            e instanceof UnauthorizedError
              ? lapsed(service.name)
              : `your sign-in to ${service.name} does not allow this. Ask the user to sign you in again, under Superpowers in your settings, and to allow everything ${service.name} asks about.`,
          )
        }
      }
      return {
        // Model APIs accept only these characters in a tool name, and at most 64 of them.
        name: toolName(id, t.name),
        description: `[${service.name}] ${t.description ?? t.name}`.slice(0, 1200),
        parameters: { type: 'object', properties: {}, ...(t.inputSchema as object) },
        app: service.name,
        own: t.name,
        readOnly: t.annotations?.readOnlyHint === true || !!service.reads?.includes(t.name),
        call,
        run: async (args, ctx) => resultText(await call(args, ctx.signal)),
      }
    })

  const make = () =>
    new Client(
      { name: 'openkumi', version: VERSION },
      {
        listChanged: {
          tools: {
            onChanged: (error, tools) => {
              if (error || !tools) return
              result.tools = toTools(tools)
              setStatus(botId, id, { state: 'connected', tools: result.tools.length, signedIn: new Credentials(botId, id).hasTokens() })
            },
          },
        },
      },
    )

  let client = make()
  if (service.command) {
    // A program on this computer: it runs as the user, with the bot's workspace as its working folder.
    const transport = new StdioClientTransport({
      command: service.command,
      args: service.args ?? [],
      env: getDefaultEnvironment(),
      cwd: workspaceDir(botId),
      stderr: 'ignore',
    })
    await client.connect(transport, { timeout: 30_000 })
  } else {
    const at = urlOf(botId, id)
    if (!at) throw new UnauthorizedError(`${service.name} has no address yet.`)
    const url = new URL(at)
    const options = { authProvider: new Credentials(botId, id, 'bot', at) }
    // An app on this computer that moved since the bot signed in knows nothing of that sign-in.
    if (options.authProvider.savedFor(at)) throw new UnauthorizedError(`${service.name} moved to ${url.host} since the bot signed in.`)
    try {
      await client.connect(new StreamableHTTPClientTransport(url, options), { timeout: 30_000 })
    } catch (first) {
      if (first instanceof UnauthorizedError) throw first
      // Older servers speak the earlier SSE transport at the same address.
      await client.close().catch(() => {})
      client = make()
      await client.connect(new SSEClientTransport(url, options), { timeout: 30_000 }).catch((second) => {
        throw second instanceof UnauthorizedError ? second : first
      })
    }
  }
  result.client = client
  // If the service goes away, forget the connection so the next turn makes a new one.
  const mine = live.get(k)
  client.onclose = () => {
    if (live.get(k) === mine) live.delete(k)
  }
  result.tools = toTools((await client.listTools()).tools)
  return result
}

function connect(botId: string, id: string): Promise<Live> {
  const k = key(botId, id)
  const existing = live.get(k)
  if (existing) return existing
  setStatus(botId, id, { state: 'connecting', tools: 0 })
  const attempt = open(botId, id).then(
    (connection) => {
      failed.delete(k)
      setStatus(botId, id, { state: 'connected', tools: connection.tools.length, signedIn: new Credentials(botId, id).hasTokens() })
      return connection
    },
    (e) => {
      if (live.get(k) === attempt) live.delete(k)
      failed.set(k, Date.now())
      const needsLogin = e instanceof UnauthorizedError || /unauthorized|\b401\b/i.test(String(e?.message))
      setStatus(botId, id, needsLogin ? { state: 'needs-login', tools: 0 } : { state: 'error', tools: 0, error: unreachable(needService(id), e) })
      throw e
    },
  )
  live.set(k, attempt)
  return attempt
}

async function drop(botId: string, id: string) {
  const k = key(botId, id)
  const connection = live.get(k)
  live.delete(k)
  failed.delete(k)
  await connection?.then((c) => c.client.close()).catch(() => {})
}

/** A service stopped answering on connection `from`: the app shows why, and it is connected again when next needed. */
async function gone(botId: string, id: string, e: unknown, from: Live) {
  // Unless a newer connection has already taken its place, also while this waited.
  const entry = live.get(key(botId, id))
  if ((await entry?.catch(() => undefined)) !== from || live.get(key(botId, id)) !== entry) return
  // Said first: a connection made while the old one closes reports for itself.
  setStatus(botId, id, { state: 'error', tools: 0, error: unreachable(needService(id), e) })
  await drop(botId, id)
}

/** A bot's account with a service stopped working: the app shows it has to sign in again. */
async function signedOut(botId: string, id: string) {
  await drop(botId, id)
  failed.set(key(botId, id), Date.now())
  setStatus(botId, id, { state: 'needs-login', tools: 0 })
}

async function reconnect(botId: string, id: string) {
  await drop(botId, id)
  if (services(botId).includes(id)) await connect(botId, id).catch(() => {})
}

/** A superpower was just switched on for a bot: connect to its service, so its state shows at once. */
export function wake(botId: string, id: string) {
  if (serviceOf(id)) void connect(botId, id).catch(() => {})
}

/** A superpower was switched off for a bot: the connection ends and the bot's account with the service is forgotten. */
export async function forget(botId: string, id: string) {
  // A check of it still under way says nothing once it is gone.
  checks.set(key(botId, id), (checks.get(key(botId, id)) ?? 0) + 1)
  await drop(botId, id)
  await builtin.close(botId, id)
  new Credentials(botId, id).clear()
  setStatus(botId, id, null)
}

/** Connects (again) every service a bot has; the app asks for this when it shows them. */
export function checkServices(botId: string) {
  for (const id of services(botId)) {
    const status = statuses.get(key(botId, id))
    if (status?.state === 'connected' || status?.state === 'connecting') continue
    failed.delete(key(botId, id))
    void connect(botId, id).catch(() => {})
  }
  // One OpenKumi speaks to itself is checked by signing in to it.
  for (const id of builtins(botId)) if (statuses.get(key(botId, id))?.state !== 'connecting') recheck(botId, id)
}

/** The latest check of each superpower OpenKumi speaks to itself: an earlier one that ends later says nothing. */
const checks = new Map<string, number>()

/** Checks one superpower OpenKumi speaks to itself afresh, as with a password just given; a check under way gives way to it. */
export function recheck(botId: string, id: string) {
  const k = key(botId, id)
  const mine = (checks.get(k) ?? 0) + 1
  checks.set(k, mine)
  setStatus(botId, id, { state: 'connecting', tools: 0 })
  void builtin.status(botId, id).then((status) => checks.get(k) === mine && setStatus(botId, id, status))
}

/** What an argument a tool was called with is, as the owner reads it on a card. */
const shownValue = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value) ?? '').slice(0, 300)

/** A call of a service's tool that is one of its superpower's actions, as the owner is asked about it: the tool, and what it was called with. */
function asAction(tool: ServiceTool, power: string, action: { id: string; name: string } | null): ServiceTool {
  const name = action?.name ?? `Other changes`
  const plan: PlannedTool['plan'] = async (args: Record<string, any>, ctx: ToolContext) => ({
    actions: action ? [action.id] : [],
    // A tool the superpower does not sort into one of its actions, and does not only read, is always asked about.
    ...(action ? {} : { allowance: 'ask' as const, why: `${ctx.bot.name} asks because ${superpowerName(power)} has no setting for ${tool.own}, so it is always asked about.` }),
    what: `${name} in ${superpowerName(power)}${action ? '' : ` (${tool.own})`}`,
    key: JSON.stringify({ tool: tool.own, args }),
    card: () => ({ kind: 'call' as const, question: `${name} in ${superpowerName(power)}?`, lines: [...(action ? [] : [{ label: 'tool', value: tool.own }]), ...Object.entries(args).slice(0, 12).map(([label, value]) => ({ label, value: shownValue(value) }))] }),
    run: async () => {
      const result = await tool.call(args, ctx.signal)
      // What the service says went wrong is a failure, not something done.
      if (result.isError) throw new Error(resultText(result).replace(/^Error: /, ''))
      return resultText(result)
    },
  })
  return { ...tool, power, plan }
}

/**
 * A superpower's tools as the bot gets them, with its owner's settings held to (approvals.ts): those
 * that are an action the bot may never do are left out, and the calls of the others go through
 * the settings. A service's tool is an action when its superpower's manifest says so; one that is
 * in no action and does not only read is asked about, whatever the settings, for a superpower that
 * has actions at all. One OpenKumi speaks to itself says which action each call is, and leaves out
 * what may never be done itself; so do the tools that make and change posts, for a service whose
 * posts OpenKumi knows how to read (typefully.ts).
 */
function withSettings(botId: string, id: string, tools: ServiceTool[]): ServiceTool[] {
  const actions = actionsOf(id)
  // A service that publishes posts (Typefully): the tools that make and change them say themselves which actions each call is.
  const posts = postsOf(id)
    ? {
        botId,
        power: id,
        read: async (name: string, args: Record<string, unknown>, signal?: AbortSignal) => {
          const tool = tools.find((t) => t.own === name)
          if (!tool) throw new Error(`${superpowerName(id)} has no ${name} any more.`)
          return tool.call(args, signal)
        },
        text: resultText,
      }
    : null
  return tools.flatMap((tool): ServiceTool[] => {
    const own = !tool.plan && posts ? draftTool(tool, posts) : undefined
    if (own === null) return []
    let planned = own ?? tool
    if (!planned.plan) {
      const action = actions.find((a) => a.tools.includes(tool.own))
      if (!action && (tool.readOnly || !actions.length)) return [tool]
      if (action && allowanceOf(botId, id, action.id) === 'never') return []
      planned = asAction(tool, id, action ?? null)
    }
    const { run } = guarded(planned as ServiceTool & PlannedTool)
    // Only what reads is watched, so a watch never calls an action, but should one try, it goes through the settings too.
    return [{ ...planned, readOnly: false, run, call: async () => ({ isError: true, content: [{ type: 'text', text: 'This is an action the user decides about, which only the bot itself can call.' }] }) }]
  })
}

/**
 * A superpower OpenKumi speaks to itself, as its tools and how it stands. Each call finds its tool
 * again as the superpower is set up now, so one listed before the owner changed something (a
 * calendar hidden, sending set to drafts, the superpower deactivated) does not act on how it was.
 */
function builtinFor(botId: string, id: string): ServiceTool[] {
  const k = key(botId, id)
  const report = (status: SuperpowerStatus) => setStatus(botId, id, status)
  const tools = builtin.toolsFor(botId, id, report)
  if (!statuses.has(k)) setStatus(botId, id, { state: 'connected', tools: tools.length, signedIn: true })
  const now = (name: string): ServiceTool => {
    const tool = builtins(botId).includes(id) ? builtin.toolsFor(botId, id, report).find((t) => t.name === name) : undefined
    if (!tool) throw new Error(`the user no longer lets you use ${name} as it was: look at your tools again.`)
    return tool
  }
  const current = tools.map(
    (tool): ServiceTool => ({
      ...tool,
      // A question the service itself has for the owner (Google's, before a bot reads what others sent) waits for them like any other.
      run: (args, ctx) => orAsk({ name: tool.name, power: id }, args, ctx, () => now(tool.name).run(args, ctx)),
      call: (args, signal) => now(tool.name).call(args, signal),
      ...(tool.agenda ? { agenda: (...args: Parameters<NonNullable<ServiceTool['agenda']>>) => now(tool.name).agenda!(...args) } : {}),
      ...(tool.plan ? { plan: (args, ctx) => now(tool.name).plan!(args, ctx) } : {}),
    }),
  )
  return withSettings(botId, id, current)
}

/** The tools of a bot's services for one model request, and why any of them cannot be used right now, by superpower. */
export async function serviceTools(botId: string): Promise<{ tools: Tool[]; problems: Record<string, string> }> {
  const tools: Tool[] = []
  const problems: Record<string, string> = {}
  await Promise.all(
    services(botId).map(async (id) => {
      const k = key(botId, id)
      const recentFailure = Date.now() - (failed.get(k) ?? 0) < 60_000
      try {
        if (recentFailure && !live.has(k)) throw new Error('unavailable')
        tools.push(...withSettings(botId, id, (await connect(botId, id)).tools))
      } catch {
        const status = statuses.get(k)
        problems[id] =
          status?.state === 'needs-login'
            ? 'the user has to sign you in first, under Superpowers in your settings'
            : `not reachable right now${status?.error ? ` (${status.error})` : ''}`
      }
    }),
  )
  for (const id of builtins(botId)) {
    try {
      tools.push(...builtinFor(botId, id))
      if (statuses.get(key(botId, id))?.state === 'needs-login') problems[id] = `${superpowerName(id)} did not accept its password last time; if it fails again, the user activates it again with a new ${builtin.mailAnywhere(id) ? 'password' : 'app-specific password'}`
    } catch (e: any) {
      problems[id] = String(e?.message ?? e)
    }
  }
  tools.sort((a, b) => a.name.localeCompare(b.name))
  return { tools, problems }
}

/** The superpower a tool of one of the bot's services belongs to, or undefined for any other tool. */
export const superpowerOfTool = (botId: string, name: string): string | undefined => [...services(botId), ...builtins(botId)].find((id) => name.startsWith(toolName(id, '')))

/**
 * One of a bot's service tools, by the name the bot calls it by, for a watch to call without a
 * model. Undefined when the bot has no such tool; an error when its service cannot be asked.
 */
export async function serviceTool(botId: string, name: string): Promise<ServiceTool | undefined> {
  const own = builtins(botId).find((id) => name.startsWith(toolName(id, '')))
  if (own) return builtinFor(botId, own).find((t) => t.name === name)
  // A tool's name begins with its superpower's, so only that one service is asked.
  const id = services(botId).find((id) => name.startsWith(toolName(id, '')))
  if (!id) return undefined
  try {
    return withSettings(botId, id, (await connect(botId, id)).tools).find((t) => t.name === name)
  } catch (e) {
    const service = needService(id)
    if (statuses.get(key(botId, id))?.state === 'needs-login') throw new NeedsSignIn(lapsed(service.name))
    throw new Error(service.unreachable && refused(e) ? service.unreachable : `${service.name} is not reachable right now.`)
  }
}

// The owner said yes to something a bot asked to do: it is done with the bot's tool as it is now.
lookUpWith(
  async (botId, name) => {
    const tool = (await serviceTool(botId, name)) as (ServiceTool & PlannedTool) | undefined
    return tool?.plan && tool.power ? tool : undefined
  },
  (botId, name) => serviceTool(botId, name),
)

/** Ends a bot's connections, when the bot is deleted. */
export async function closeBot(botId: string) {
  const ids = [...live.keys()].filter((k) => k.startsWith(`${botId}\n`)).map((k) => k.split('\n')[1])
  await Promise.all(ids.map((id) => drop(botId, id)))
  await builtin.closeBot(botId)
  for (const k of [...statuses.keys()]) if (k.startsWith(`${botId}\n`)) statuses.delete(k)
}

export async function closeAll() {
  const all = [...live.values()]
  live.clear()
  await Promise.all([...all.map((c) => c.then((l) => l.client.close()).catch(() => {})), builtin.closeAll()])
}

/** Only the paired owner's explicit tap, scoped to the Todoist account the task came from.
 * This is not a bot tool. Bot-initiated writes always go through withSettings and approvals. */
export async function completeTodoist(botId: string, account: string, task: string, confirmed: boolean) {
  const valid = () => {
    const permission = allowanceOf(botId, 'todoist', 'complete')
    return connectionId(botId, 'todoist') === account && (permission === 'own' || (permission === 'ask' && confirmed))
  }
  if (!valid()) throw new Error('Check Todoist access and refresh Today.')
  const session = await connect(botId, 'todoist')
  const tool = session.tools.find(t => t.own === 'complete-tasks')
  if (!tool || !valid()) throw new Error('Check Todoist access and refresh Today.')
  return tool.call({ ids: [task] }, AbortSignal.timeout(20_000))
}
