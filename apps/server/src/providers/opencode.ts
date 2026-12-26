// OpenCode as an engine. OpenKumi starts the user's installed `opencode acp` for each turn and
// serves the bot's tools over MCP. Discovery asks read-only standalone commands what is usable;
// it never reads or prints credentials.
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { ModelInfo, ProviderInfo } from '@openkumi/shared'
import { BASE } from '../config.ts'
import { settings } from '../settings.ts'
import { findBinary, launcher } from './cli.ts'
import { discoveryEnv, ensurePrivateDir, generatedConfig, hasProviderKey } from './opencode-env.ts'
import type { Provider, TurnRequest } from './types.ts'

/** The oldest OpenCode release whose ACP, MCP and session features are tested with OpenKumi. */
export const MIN_VERSION = '2.6.6'
/** How long the model list from `opencode models` is kept before it is asked for again. */
export const MODEL_CACHE_MS = 10 * 60_000

const base = { id: 'opencode', name: 'OpenCode', kind: 'cli' as const }
const SIGN_IN = 'Run “opencode auth login” in a terminal on this computer.'
const INSTALL = 'Install OpenCode on this computer (https://opencode.ai/docs/), then run “opencode auth login” in a terminal.'

const chosenPath = () => process.env.OPENKUMI_OPENCODE_BIN || settings().opencodePath || ''
const bin = () => findBinary('opencode', 'OPENKUMI_OPENCODE_BIN', settings().opencodePath)

let info: ProviderInfo = { ...base, connected: false, detail: 'Checking…' }
let models: ModelInfo[] = [{ id: 'default', name: 'Default' }]
let modelsAt = 0
let modelsFrom = ''
/** Incremented for every discovery, so an older in-flight refresh cannot overwrite a newer one. */
let generation = 0
/** The latest discovery still in progress, which turns wait for before using the checked program. */
let pendingRefresh: Promise<void> | null = null
/** The program and version that passed discovery, or null when no usable program was verified. */
let checked: { path: string; version: string; signature: string } | null = null

export interface ParsedVersion {
  text: string
  major: number
  minor: number
  patch: number
  pre: string
}

/** A semver such as `opencode v2.6.6` or `2.6.6-beta.1`, from a version command's output. */
export function parseVersion(text: string): ParsedVersion | null {
  const m = /\bv?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/.exec(text)
  if (!m) return null
  const version = { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre: m[4] ?? '' }
  return { text: `${version.major}.${version.minor}.${version.patch}${version.pre ? `-${version.pre}` : ''}`, ...version }
}

/** Whether `version` is at least `minimum`, comparing pre-releases as older than their release. */
export function versionAtLeast(version: ParsedVersion, minimum: ParsedVersion): boolean {
  for (const part of ['major', 'minor', 'patch'] as const) {
    if (version[part] !== minimum[part]) return version[part] > minimum[part]
  }
  return !version.pre || (!!minimum.pre && version.pre >= minimum.pre)
}

export interface AuthProvider {
  id: string
  name: string
  /** It has a stored login, not only an environment variable. */
  stored: boolean
}

export interface AuthSummary {
  providers: AuthProvider[]
  /** Environment variable names the CLI reports as configured, never their values. */
  envKeys: string[]
}

/**
 * `opencode auth list --format json`: the model-provider integrations that are configured.
 * `mcp_*` entries are MCP OAuth logins (such as context7), not model providers, and are left out.
 * Returns null when the output is not the JSON array the caller expects.
 */
export function parseAuthList(text: string): AuthSummary | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }
  if (!Array.isArray(parsed)) return null
  const providers = new Map<string, AuthProvider>()
  const envKeys = new Set<string>()
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue
    const raw = item as Record<string, unknown>
    const id = typeof raw.id === 'string' ? raw.id.trim() : ''
    if (!id || id.startsWith('mcp_')) continue
    const connections = Array.isArray(raw.connections) ? raw.connections : []
    let stored = false
    let environment = false
    for (const connection of connections) {
      const c = connection && typeof connection === 'object' ? (connection as Record<string, unknown>) : null
      if (c?.type === 'env') {
        // Only expose plausible variable names, and never anything from a connection except these.
        if (typeof c.name === 'string' && hasProviderKey({ [c.name]: 'recognized' })) {
          envKeys.add(c.name)
          environment = true
        }
      } else if (c?.type === 'credential' && typeof c.id === 'string' && /^cred_[a-zA-Z0-9]+$/.test(c.id)
        && (c.method === 'oauth' || c.method === 'key')) stored = true
    }
    if (!stored && !environment) continue
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 100) : id
    const earlier = providers.get(id)
    if (earlier) earlier.stored ||= stored
    else providers.set(id, { id, name, stored })
  }
  return { providers: [...providers.values()], envKeys: [...envKeys] }
}

/** How a model listed as `provider/model` is shown until ACP supplies its own display name. */
export function modelName(id: string): string {
  const slash = id.indexOf('/')
  return slash > 0 ? `${id.slice(0, slash)} / ${id.slice(slash + 1)}` : id
}

/** The models `opencode models` lists, one `provider/model` per line, with virtual `default` first. */
export function listedModels(text: string): ModelInfo[] {
  const found: ModelInfo[] = []
  const seen = new Set<string>()
  for (const raw of text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').split(/\r?\n/)) {
    const id = raw.trim()
    const slash = id.indexOf('/')
    if (!id || seen.has(id) || /\s/.test(id) || slash <= 0 || slash === id.length - 1) continue
    seen.add(id)
    found.push({ id, name: modelName(id) })
  }
  return [{ id: 'default', name: 'Default' }, ...found]
}

/** The status for an installed OpenCode that answered its version, auth and model commands. */
export function classifyStatus(program: string, version: string, auth: AuthSummary, modelCount: number, env = process.env): ProviderInfo {
  const at = { ...base, path: program, version }
  const keys = auth.envKeys.filter(key => hasProviderKey({ [key]: env[key] }))
  const stored = auth.providers.some(provider => provider.stored)
  if (!stored && !keys.length) return { ...at, connected: false, detail: 'Installed, not signed in', hint: SIGN_IN }
  if (!modelCount) {
    return { ...at, connected: false, detail: 'No models available', hint: 'OpenCode reported no models. Check “opencode auth login” and your provider settings.' }
  }
  if (!stored) {
    const detail = `Using ${keys.join(', ')} environment key`
    return { ...at, connected: true, detail, hint: `${detail}.` }
  }
  const names = auth.providers.filter(provider => provider.stored || keys.length).map(provider => provider.name)
  const extra = keys.length ? ` Environment key: ${keys.join(', ')}.` : ''
  return { ...at, connected: true, detail: `Signed in with ${names.join(', ')}`, hint: `${modelCount} models available.${extra}` }
}

function disconnected(detail: string, hint: string, path?: string, version?: string) {
  info = { ...base, connected: false, detail, hint, ...(path ? { path } : {}), ...(version ? { version } : {}) }
}

function clearModels() {
  models = [{ id: 'default', name: 'Default' }]
  modelsAt = 0
  modelsFrom = ''
  return models
}

interface RunResult {
  code: number
  stdout: string
}

/** Runs a bounded standalone OpenCode command from the private discovery environment. Never throws. */
function run(program: string, args: string[], env: NodeJS.ProcessEnv): Promise<RunResult> {
  return new Promise((resolve) => {
    let invoked: string[]
    try {
      invoked = launcher(program)
    } catch {
      return resolve({ code: -1, stdout: '' })
    }
    execFile(
      invoked[0],
      [...invoked.slice(1), '--standalone', ...args],
      { cwd: env.HOME!, env, timeout: 20_000, maxBuffer: 1024 * 1024, windowsHide: true },
      (error, stdout) => {
        const code = error ? (typeof (error as { code?: unknown }).code === 'number' ? (error as { code: number }).code : -1) : 0
        resolve({ code, stdout: String(stdout) })
      },
    )
  })
}

/** Asks the CLI for its models once, without changing the cache until the caller commits it. */
async function loadModels(program: string, env: NodeJS.ProcessEnv): Promise<{ list: ModelInfo[] | null; code: number }> {
  const result = await run(program, ['models'], env)
  if (result.code !== 0) return { list: null, code: result.code }
  return { list: listedModels(result.stdout), code: 0 }
}

const POLICY_ERROR = 'OpenCode could not confirm safe build permissions. Update OpenCode and refresh providers.'

// Compare the effective suffix after the last catch-all, including the two
// browser restrictions appended by OpenCode 2.6.6 on some installations.
export function verifiedBuild(text: string, webSearch: boolean): boolean {
  let agents
  try { agents = JSON.parse(text) } catch { return false }
  if (!Array.isArray(agents)) return false
  const build = agents.filter(agent => agent?.id === 'build')
  if (build.length !== 1 || build[0].mode !== 'primary') return false
  const rules = build[0].permissions
  if (!Array.isArray(rules)) return false
  const tuples = []
  for (const rule of rules) {
    if (!rule || Object.keys(rule).length !== 3 || typeof rule.action !== 'string' || typeof rule.resource !== 'string'
      || !['allow', 'ask', 'deny'].includes(rule.effect)) return false
    tuples.push([rule.action, rule.resource, rule.effect])
  }
  const last = tuples.findLastIndex(([action, resource]) => action === '*' && resource === '*')
  if (last < 0) return false
  const suffix = JSON.stringify(tuples.slice(last))
  const expected = [['*', '*', 'deny'], ['openkumi_*', '*', 'ask']]
  if (webSearch) expected.push(['websearch', '*', 'ask'])
  return suffix === JSON.stringify(expected)
    || suffix === JSON.stringify([...expected, ['browser', '*', 'deny'], ['skill', 'browser', 'deny']])
}

function signature(program: string) {
  const stat = fs.statSync(program, { throwIfNoEntry: false })
  return stat ? JSON.stringify([stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs, generatedConfig(false).permissions, generatedConfig(true).permissions]) : ''
}

async function discover(mine: number, program: string | null) {
  if (!program) {
    const wanted = chosenPath()
    if (wanted) disconnected('Not found', `There is no program at ${wanted}. Correct the path, or clear it to have OpenCode looked up.`)
    else disconnected('Not installed', INSTALL)
    return
  }
  let env: NodeJS.ProcessEnv
  try {
    env = await discoveryEnv()
  } catch {
    if (mine !== generation) return
    disconnected('Not answering', 'OpenCode’s private discovery environment could not be prepared.', program)
    return
  }
  if (mine !== generation) return

  const before = signature(program)
  const said = await run(program, ['--version'], env)
  if (mine !== generation) return
  const parsed = said.code === 0 ? parseVersion(said.stdout) : null
  if (!parsed) {
    disconnected(
      'Not answering',
      said.code === 0 ? 'OpenCode did not report a version.' : `OpenCode could not report its version (exit code ${said.code}). Check the program path in Settings, under Providers.`,
      program,
    )
    return
  }
  if (!versionAtLeast(parsed, parseVersion(MIN_VERSION)!)) {
    disconnected('Version too old', `OpenCode v${MIN_VERSION} or later is required; this is v${parsed.text}. Update OpenCode on this computer.`, program, parsed.text)
    return
  }

  // Initialize fresh OpenCode data profiles before inspecting effective agents.
  const authRun = await run(program, ['auth', 'list', '--format', 'json'], env)
  if (mine !== generation) return
  const auth = authRun.code === 0 ? parseAuthList(authRun.stdout) : null
  if (!auth) {
    disconnected(
      'Not answering',
      authRun.code !== 0 ? `OpenCode could not check which accounts are configured (exit code ${authRun.code}).` : 'OpenCode returned account information OpenKumi could not read.',
      program,
      parsed.text,
    )
    return
  }
  for (const webSearch of [false, true]) {
    const profile = webSearch ? await discoveryEnv(true).catch(() => null) : env
    const result = profile && await run(program, ['debug', 'agents'], profile)
    if (mine !== generation) return
    if (!result || result.code !== 0 || !verifiedBuild(result.stdout, webSearch)) {
      disconnected('Incompatible permissions', POLICY_ERROR, program, parsed.text)
      return
    }
  }
  const modelRun = await loadModels(program, env)
  if (mine !== generation) return
  if (!modelRun.list) {
    disconnected('Not answering', `OpenCode could not list its models (exit code ${modelRun.code}).`, program, parsed.text)
    return
  }
  models = modelRun.list
  modelsAt = Date.now()
  modelsFrom = program
  if (!before || before !== signature(program)) {
    disconnected('Program changed', 'Refresh providers to check the new OpenCode program.', program)
    return
  }
  info = classifyStatus(program, parsed.text, auth, modelRun.list.length - 1, env)
  if (info.connected) checked = { path: program, version: parsed.text, signature: before }
}

function refresh(): Promise<void> {
  const mine = ++generation
  checked = null
  clearModels()
  const program = bin()
  const task = discover(mine, program).finally(() => {
    if (pendingRefresh === task) pendingRefresh = null
  })
  pendingRefresh = task
  return task
}

/** Waits for discovery already under way, and on first use starts it if startup has not yet. */
async function waitForDiscovery() {
  while (pendingRefresh) await pendingRefresh
  if (!checked && info.detail === 'Checking…') {
    await refresh()
    while (pendingRefresh) await pendingRefresh
  }
}

async function listModels(): Promise<ModelInfo[]> {
  await waitForDiscovery()
  const mine = generation
  const program = bin()
  if (!program) return clearModels()
  if (modelsFrom !== program) clearModels()
  if (modelsAt && Date.now() - modelsAt < MODEL_CACHE_MS) return models
  let env: NodeJS.ProcessEnv
  try {
    env = await discoveryEnv()
  } catch {
    if (generation !== mine) {
      await waitForDiscovery()
      return models
    }
    return clearModels()
  }
  if (generation !== mine) {
    await waitForDiscovery()
    return models
  }
  const loaded = await loadModels(program, env)
  if (generation !== mine) {
    await waitForDiscovery()
    return models
  }
  if (!loaded.list) return clearModels()
  models = loaded.list
  modelsAt = Date.now()
  modelsFrom = program
  return models
}

// OpenCode keeps sessions alongside the user's login. Only resume an ID we
// received from session/new in this bot's private directory. The marker has
// no conversation content; hashing the bot and session IDs also makes a copied marker
// unusable in another bot and keeps arbitrary IDs out of filesystem paths.
function sessionOwner({ cwd: workspace, botId, session }: TurnRequest) {
  const root = path.resolve(workspace, '..', 'private', 'opencode')
  // A bot's address (botId) can itself be renamed by moveFolder. Keep a
  // private identity that moves with the bot, even when its old address is reused.
  ensurePrivateDir(path.dirname(root))
  ensurePrivateDir(root)
  const ownerFile = path.join(root, '.owner')
  const existing = fs.lstatSync(ownerFile, { throwIfNoEntry: false })
  if (!existing) {
    if (session !== null || !botId) throw new Error('This OpenCode conversation is unavailable for this bot.')
    fs.writeFileSync(ownerFile, JSON.stringify([botId, crypto.randomUUID()]), { flag: 'wx', mode: 0o600 })
  } else if (!existing.isFile()) throw new Error('This OpenCode conversation is unavailable for this bot.')
  const owner = fs.readFileSync(ownerFile, 'utf8')
  // ACP binds sessions to an absolute directory. Keep only an empty working
  // directory outside the movable person tree; config and markers move with it.
  const parent = path.resolve(BASE, 'private', 'opencode-sessions')
  const cwd = path.join(parent, crypto.createHash('sha256').update(owner).digest('hex'))
  ensurePrivateDir(path.dirname(parent))
  ensurePrivateDir(parent)
  ensurePrivateDir(cwd)
  function sessionMarker(id: string) {
    const key = crypto.createHash('sha256').update(JSON.stringify([owner, id])).digest('hex')
    return path.join(root, `.session-${key}`)
  }
  return { cwd, sessionMarker }
}

async function* runTurn(req: TurnRequest) {
  await waitForDiscovery()
  const program = bin()
  if (!program) {
    const wanted = chosenPath()
    throw new Error(wanted ? `There is no OpenCode program at ${wanted}.` : 'OpenCode is not installed.')
  }
  if (checked?.path === program && checked.signature !== signature(program)) {
    await refresh()
    await waitForDiscovery()
  }
  if (checked?.path !== program) {
    clearModels()
    if (info.path === program && info.detail === 'Version too old') {
      throw new Error(`OpenCode v${MIN_VERSION} or later is required; found v${info.version ?? 'unknown'}.`)
    }
    if (info.path === program && info.hint) throw new Error(info.hint)
    throw new Error(`OpenCode at ${program} has not been checked. Refresh providers before using it.`)
  }
  const existing = req.session === null ? undefined : sessionOwner(req)
  if (existing && (!req.session || !fs.lstatSync(existing.sessionMarker(req.session), { throwIfNoEntry: false })?.isFile())) {
    throw new Error('This OpenCode conversation is unavailable for this bot.')
  }
  // A stored login can disappear between discovery and a previously enabled turn.
  const approved = checked
  const env = await discoveryEnv()
  const result = await run(program, ['auth', 'list', '--format', 'json'], env)
  const auth = result.code === 0 ? parseAuthList(result.stdout) : null
  if (checked !== approved || bin() !== program || approved.signature !== signature(program)) {
    throw new Error('OpenCode changed during verification. Refresh providers and try again.')
  }
  if (!auth || !classifyStatus(program, approved.version, auth, 1, env).connected) {
    checked = null
    disconnected(auth ? 'Installed, not signed in' : 'Not answering', SIGN_IN, program, approved.version)
    throw new Error(SIGN_IN)
  }
  const { cwd, sessionMarker } = existing ?? sessionOwner(req)
  // Attachment handling in ACP imports the provider registry through the workspace.
  const { turn } = await import('./opencode-acp.ts')
  for await (const event of turn(program, req, cwd)) {
    if (event.type === 'session' && req.session === null) {
      fs.writeFileSync(sessionMarker(event.id), '', { flag: 'wx', mode: 0o600 })
    }
    yield event
  }
}

export const opencode: Provider = {
  id: base.id,
  info: () => info,
  sees: { pictures: true },
  models: listModels,
  turn: runTurn,
  refresh,
}
