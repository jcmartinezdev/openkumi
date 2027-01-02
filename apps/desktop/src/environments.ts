// The environments the app knows: where bots run. The local one is run by this app on this
// computer, when it is turned on. The others are OpenKumi on other computers, reached over the
// network at one or more addresses. The list is kept in a file of the app's own, with the key each
// remote one gave this computer when the two were paired.
import fs from 'node:fs'
import path from 'node:path'
import { type SavedAddress, isServer, ordered, probe, verdict } from '@openkumi/client/addresses'
import type { BotsAt, DeviceKey } from '@openkumi/client/connect'
import type { ServerLoginItem, ServerUpdate } from '@openkumi/shared'
import { toldOfUpdate } from '@openkumi/shared/update'
import { SCREEN_KEYS, type EnvironmentReport, type ScreenKey } from '@openkumi/shared/desktop'
import { type Language, isLanguage, t } from '@openkumi/shared/i18n'
import { USER_DATA } from './paths.ts'

export interface Environment {
  id: string
  name: string
  /** Where it can be reached: the home network, Tailscale, or an address put in by hand. */
  addresses: SavedAddress[]
  token: string
  enabled: boolean
  /** Its server's own id, once known: another server answering at one of the addresses is not it. */
  serverId?: string
  /** Whose bots it holds, by the name they have on that computer, once it has said. */
  person?: string
  /** It was added by signing in to OpenKumi Connect (connect.ts): which of the account's places it is, as whom, and when. */
  signedIn?: { place: string; email?: string; at: number }
}

/** An environment as an earlier version kept it, with a single address. */
const upgraded = ({ url, ...rest }: Environment & { url?: string }): Environment => ({ ...rest, addresses: rest.addresses ?? (url ? [{ url }] : []) })

interface Config {
  /** `person`: whose bots the window shows on this computer, when it is not the first person's. */
  local: { enabled: boolean; person?: string }
  environments: Environment[]
  /** The environment the window shows: "local" or the id of a remote one. */
  current: string | null
  /** The language chosen in Settings; without one, the app is in the computer's. */
  language?: Language
  /** Whether to open at login was answered on this computer (loginItem.ts), so it is not asked again. */
  loginItemAsked?: boolean
  screenKey?: ScreenKey
  /**
   * A sign-in to OpenKumi Connect, kept for the places it found that could not be reached yet
   * (connect.ts): what gets this app in there (the ID token, the key it names, and when it runs
   * out), what renews the asking where they are, who signed in and when, and those places. It is
   * thrown away once none waits, and when the ID token runs out (30 days at most) whatever still does.
   */
  connect?: { service: string; refresh: string; email?: string; at: number; waiting: BotsAt[]; id: string; key: DeviceKey; expires: number }
}

const FILE = path.join(USER_DATA, 'desktop.json')

function read(): Config {
  try {
    const saved = JSON.parse(fs.readFileSync(FILE, 'utf8'))
    const language = isLanguage(saved.language) ? { language: saved.language } : {}
    if (Array.isArray(saved.servers)) {
      // An earlier version kept one list of "servers", the local one among them.
      return {
        local: { enabled: saved.servers.some((s: { kind: string }) => s.kind === 'local') },
        environments: saved.servers.filter((s: { kind: string }) => s.kind === 'remote').map(({ id, name, url, token }: { id: string; name: string; url: string; token: string }) => ({ id, name, addresses: [{ url }], token, enabled: true })),
        current: saved.current ?? null,
      }
    }
    if (saved.local && Array.isArray(saved.environments)) {
      const local = { enabled: !!saved.local.enabled, ...(typeof saved.local.person === 'string' ? { person: saved.local.person } : {}) }
      const shortcut = SCREEN_KEYS.includes(saved.screenKey) ? { screenKey: saved.screenKey } : {}
      const kept = saved.connect
      const whole = typeof kept?.service === 'string' && typeof kept?.refresh === 'string' && Number.isFinite(kept?.at) && Array.isArray(kept?.waiting)
      const connect = whole && typeof kept.id === 'string' && typeof kept.key?.public === 'string' && typeof kept.key?.private === 'string' && Number.isFinite(kept.expires) ? { connect: kept } : {}
      return { local, ...shortcut, environments: saved.environments.map(upgraded), current: saved.current ?? null, ...language, ...(saved.loginItemAsked === true ? { loginItemAsked: true } : {}), ...connect }
    }
  } catch {
    // First run: nothing chosen yet.
  }
  return { local: { enabled: false }, environments: [], current: null }
}

export const config = read()

export function save(next = config) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true })
  // It holds the access codes of other computers, so only the owner may read it.
  fs.writeFileSync(FILE, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 })
  fs.chmodSync(FILE, 0o600)
}

/** The environments that are turned on, by id, in the order they are offered. */
export const turnedOn = () => [...(config.local.enabled ? ['local'] : []), ...config.environments.filter((e) => e.enabled).map((e) => e.id)]
export const find = (id: string | null) => config.environments.find((e) => e.id === id)
export const nameOf = (id: string) => (id === 'local' ? t('This computer') : (find(id)?.name ?? t('The environment')))

/** What the window should be showing: the one last chosen if it is still turned on, else the first that is. */
export function showing(): string | null {
  const on = turnedOn()
  if (!config.current || !on.includes(config.current)) config.current = on[0] ?? null
  return config.current
}

/**
 * What an OpenKumi server on this computer says about itself, or null when there is none at the
 * address. With a `challenge`, it answers with that value signed with its access code.
 */
export async function hello(url: string, timeoutMs = 6000, challenge = ''): Promise<{ app: string; version: string; protocol?: number; home?: string; proof?: string } | null> {
  try {
    // What answers is what is asked: an answer passed on from somewhere else is none.
    const res = await fetch(`${url}/api/hello${challenge ? `?challenge=${challenge}` : ''}`, { signal: AbortSignal.timeout(timeoutMs), redirect: 'error' })
    const said = res.ok ? await res.json() : null
    return isServer(said) ? said : null
  } catch {
    return null
  }
}

/**
 * What a server says of its updates (GET /api/update), asked with its key: only ever at an address
 * that has shown it is the server. Undefined when it does not say.
 */
export async function updateOf(url: string, token: string): Promise<ServerUpdate | undefined> {
  try {
    const res = await fetch(`${url}/api/update`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000), redirect: 'error' })
    const said = res.ok ? await res.json() : null
    return typeof said?.how === 'string' && typeof said?.state === 'string' ? said : undefined
  } catch {
    return undefined
  }
}

/**
 * Whether OpenKumi at a server's address opens at login there (GET /api/login-item), asked with its
 * key: only ever at an address that has shown it is the server. Null from a server too old to say,
 * which has no such address; undefined when it did not answer just then.
 */
export async function loginItemOf(url: string, token: string): Promise<ServerLoginItem | null | undefined> {
  try {
    const res = await fetch(`${url}/api/login-item`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000), redirect: 'error' })
    if (res.status === 404) return null
    const said = res.ok ? await res.json() : null
    return typeof said?.how === 'string' ? said : undefined
  } catch {
    return undefined
  }
}

/**
 * Has OpenKumi on another computer open at login there, or not: its server passes it to the app it
 * runs in. Each address is asked who it is first, and the key only goes to one that showed it is
 * the environment. Gives back how it stands then.
 */
export async function setLoginItemOf(environment: Environment, on: boolean): Promise<ServerLoginItem> {
  const answers = await Promise.all(ordered(environment.addresses).map((url) => probe(url, environment.token, environment.serverId)))
  const there = answers.find((answer) => answer.answer === 'ok')
  const name = environment.name
  if (!there) throw new Error(t('{name} cannot be reached right now.', { name }))
  const res = await fetch(`${there.url}/api/login-item`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${environment.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ on }),
    signal: AbortSignal.timeout(30_000),
    redirect: 'error',
  }).catch(() => null)
  const said = await res?.json().catch(() => null)
  if (!res?.ok) throw new Error(res?.status === 404 ? t('{name} runs an older OpenKumi. Update it to change this from here.', { name }) : (said?.error ?? t('{name} did not answer.', { name })))
  return said
}

/**
 * How each remote environment stands right now, and what each of its addresses said. Every address
 * is asked who it is, without being sent the key (see packages/client/src/addresses.ts). One that
 * is connected is then asked, with its key, whether it opens at login there; and with `updates`,
 * what it says of its updates.
 */
export async function statuses(updates = false): Promise<Record<string, EnvironmentReport>> {
  // The list as it is now: one may be added or removed while they are asked.
  const asked = [...config.environments]
  const found = await Promise.all(
    asked.map(async (environment): Promise<EnvironmentReport> => {
      if (!environment.enabled) return { status: 'off', addresses: {} }
      const answers = await Promise.all(ordered(environment.addresses).map((url) => probe(url, environment.token, environment.serverId)))
      const status = verdict(answers)
      const said = answers.find((answer) => answer.proven)
      const report: EnvironmentReport = { status, addresses: Object.fromEntries(answers.map((answer) => [answer.url, answer.answer])), version: said?.version, canUpdate: status === 'outdated' && !!said }
      // One too old for this app is asked too, once it has shown it is the server: how it updates decides whether it is offered.
      const there = updates && answers.find((answer) => answer.answer === 'ok' || (answer.answer === 'outdated' && answer.proven))
      if (there) report.update = await updateOf(there.url, environment.token)
      // One that is connected says whether it opens at login there.
      const ok = status === 'connected' && answers.find((answer) => answer.answer === 'ok')
      if (ok) report.loginItem = await loginItemOf(ok.url, environment.token)
      return report
    }),
  )
  return Object.fromEntries(asked.map((environment, i) => [environment.id, found[i]]))
}

/**
 * Asks a remote environment to fetch the newest OpenKumi and start it once its bots are done, or
 * at once (`now`). Each address is asked who it is first, and the key only goes to one that showed
 * it is the environment. Gives back what it said it will do, for the person to read.
 */
export async function askToUpdate(environment: Environment, now = false): Promise<string> {
  const answers = await Promise.all(ordered(environment.addresses).map((url) => probe(url, environment.token, environment.serverId)))
  const there = answers.find((answer) => answer.proven)
  if (!there) throw new Error(t('{name} cannot be reached right now, or is too old to be updated from here. Update OpenKumi on that computer.', { name: environment.name }))
  return askServer({ url: there.url, token: environment.token, name: environment.name, version: there.version }, now)
}

/**
 * Asks the server at `url`, which has shown it is the one `token` is for, to update itself, and
 * says what it will do. `version` is what it runs now, when it said.
 */
export async function askServer(server: { url: string; token: string; name: string; version?: string }, now = false): Promise<string> {
  const { name } = server
  const res = await fetch(`${server.url}/api/update`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${server.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(now ? { now } : {}),
    signal: AbortSignal.timeout(120_000),
    redirect: 'error',
  }).catch(() => null)
  const said = await res?.json().catch(() => null)
  if (!res?.ok) throw new Error(res?.status === 404 ? t('{name} runs a version from before OpenKumi could update itself. Update it on that computer.', { name }) : (said?.error ?? t('{name} did not answer.', { name })))
  return toldOfUpdate(name, said, server.version, now)
}
