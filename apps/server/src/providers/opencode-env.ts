import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { HOME } from '../config.ts'
import type { TurnRequest } from './types.ts'

/** Variables passed through to OpenCode; everything else (endpoints, OPENCODE_*, Node/LD hooks and unknown secrets) is dropped. */
const POSIX_ENV = new Set(['PATH', 'LANG', 'LANGUAGE', 'LC_ALL', 'LC_CTYPE', 'LC_MESSAGES', 'TZ'])

/** Explicit known model-provider API key variables. No wildcard, endpoint or tool-provider keys are inherited. */
const PROVIDER_API_KEYS = new Set([
  'AI_GATEWAY_API_KEY',
  'ALIBABA_API_KEY',
  'ANTHROPIC_API_KEY',
  'ARK_API_KEY',
  'BASETEN_API_KEY',
  'BYTEPLUS_API_KEY',
  'CEREBRAS_API_KEY',
  'DASHSCOPE_API_KEY',
  'DEEPINFRA_API_KEY',
  'DEEPSEEK_API_KEY',
  'FIREWORKS_API_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'GOOGLE_GENERATIVE_AI_API_KEY',
  'GROQ_API_KEY',
  'META_API_KEY',
  'MINIMAX_API_KEY',
  'MISTRAL_API_KEY',
  'MOONSHOTAI_API_KEY',
  'MOONSHOT_API_KEY',
  'OPENAI_API_KEY',
  'OPENCODE_API_KEY',
  'OPENROUTER_API_KEY',
  'TOGETHER_AI_API_KEY',
  'TOGETHER_API_KEY',
  'VENICE_API_KEY',
  'XAI_API_KEY',
  'ZAI_API_KEY',
])
const WINDOWS_ENV = new Set([
  'path',
  'pathext',
  'systemroot',
  'systemdrive',
  'comspec',
  'windir',
  'number_of_processors',
  'processor_architecture',
  'os',
  'lang',
  'language',
  'lc_all',
  'lc_ctype',
  'lc_messages',
  'tz',
])

const CONFIG_FILE = 'opencode.json'
const CONFIG_DIR = 'opencode'

// Forward only the HTTPS proxy, bypass list and trusted certificate paths.
const NETWORK_ENV = new Set(['HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE'])

export function hasProviderKey(env: NodeJS.ProcessEnv): boolean {
  return Object.entries(env).some(([key, value]) => PROVIDER_API_KEYS.has(process.platform === 'win32' ? key.toUpperCase() : key) && !!value?.trim())
}

function filteredOpenCodeEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  const windows = process.platform === 'win32'
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue
    const allowed = windows ? WINDOWS_ENV.has(key.toLowerCase()) : POSIX_ENV.has(key)
    const providerKey = windows ? key.toUpperCase() : key
    if (allowed || NETWORK_ENV.has(providerKey) || PROVIDER_API_KEYS.has(providerKey)) env[key] = value
  }
  return env
}

/**
 * Share the user's existing OpenCode data root so
 * stored login credentials, including logout/revocation, stay authoritative without copying them.
 * Only an absolute XDG_DATA_HOME is used; a relative value is ignored per the XDG spec.
 */
function sharedDataHome(): string {
  const given = process.env.XDG_DATA_HOME
  if (given && path.isAbsolute(given)) return path.resolve(given)
  return path.join(os.homedir(), '.local', 'share')
}

/** Makes one directory for this OpenCode instance owner-only, refusing to follow an existing symlink. */
export function ensurePrivateDir(dir: string): void {
  let stat: fs.Stats | undefined
  try {
    stat = fs.lstatSync(dir)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  if (stat) {
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`${dir} is not a directory, so OpenCode cannot use it privately`)
  } else {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  }
  const made = fs.lstatSync(dir)
  if (!made.isDirectory() || made.isSymbolicLink()) throw new Error(`${dir} is not a private directory`)
  fs.chmodSync(dir, 0o700)
}

/** Writes the generated config beside its destination and replaces the old file atomically. */
function writeAtomic(file: string, contents: string): void {
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${crypto.randomBytes(8).toString('hex')}.tmp`)
  let descriptor: number | undefined
  try {
    descriptor = fs.openSync(temporary, 'wx', 0o600)
    fs.fchmodSync(descriptor, 0o600)
    fs.writeFileSync(descriptor, contents, 'utf8')
    fs.fsyncSync(descriptor)
    fs.closeSync(descriptor)
    descriptor = undefined
    fs.renameSync(temporary, file)
  } catch (error) {
    if (descriptor !== undefined) {
      try {
        fs.closeSync(descriptor)
      } catch {
        // The original error is the useful one.
      }
    }
    try {
      fs.rmSync(temporary, { force: true })
    } catch {
      // Same: report the write or rename failure, not cleanup noise.
    }
    throw error
  }
}

export function generatedConfig(webSearch: boolean, hasInstructions = false) {
  return {
    $schema: 'https://opencode.ai/config.json',
    update: 'disable',
    share: 'disabled',
    instructions: [],
    skills: [],
    plugins: [],
    mcp: {},
    // OpenCode persists changes to `instructions` as conversation parts. The build system
    // prompt is rebuilt each turn, and file substitution keeps embedded {env:…}/{file:…} literal.
    agents: hasInstructions ? { build: { system: '{file:../instructions.md}' } } : {},
    commands: {},
    formatter: false,
    lsp: false,
    snapshots: false,
    permissions: [
      { action: '*', resource: '*', effect: 'deny' },
      { action: 'openkumi_*', resource: '*', effect: 'ask' },
      ...(webSearch ? [{ action: 'websearch', resource: '*', effect: 'ask' }] : []),
    ],
  }
}

function configHome(root: string, webSearch: boolean): string {
  return path.join(root, 'config', webSearch ? 'websearch-on' : 'websearch-off')
}

function launchEnv(root: string, activeConfigHome: string): NodeJS.ProcessEnv {
  const tmp = path.join(root, 'tmp')
  return {
    ...filteredOpenCodeEnv(),
    HOME: path.join(root, 'home'),
    XDG_CONFIG_HOME: activeConfigHome,
    XDG_DATA_HOME: sharedDataHome(),
    XDG_STATE_HOME: path.join(root, 'state'),
    XDG_CACHE_HOME: path.join(root, 'cache'),
    TMPDIR: tmp,
    TMP: tmp,
    TEMP: tmp,
    OPENCODE_CONFIG_PROJECT_DISABLE: '1',
    OPENCODE_DISABLE_PROJECT_CONFIG: '1',
    OPENCODE_DISABLE_AUTOUPDATE: '1',
    // OpenCode offers free models to everyone, signed in or not, and some of them train on what they are
    // sent. With "Default", OpenCode chooses the model itself, so a bot could land on one unasked.
    OPENCODE_DISABLE_FREE_MODELS: '1',
    OPENCODE_DISABLE_CLAUDE_CODE: '1',
    OPENCODE_DISABLE_CLAUDE_CODE_PROMPT: '1',
    OPENCODE_DISABLE_CLAUDE_CODE_SKILLS: '1',
  }
}

function prepareRoot(root: string): void {
  ensurePrivateDir(path.dirname(root))
  ensurePrivateDir(root)
  ensurePrivateDir(path.join(root, 'home'))
  ensurePrivateDir(path.join(root, 'config'))
  ensurePrivateDir(path.join(root, 'state'))
  ensurePrivateDir(path.join(root, 'cache'))
  ensurePrivateDir(path.join(root, 'tmp'))
}

function configure(root: string, home: string, webSearch: boolean, hasInstructions = false): NodeJS.ProcessEnv {
  const configDir = path.join(home, CONFIG_DIR)
  ensurePrivateDir(configDir)
  writeAtomic(path.join(configDir, CONFIG_FILE), JSON.stringify(generatedConfig(webSearch, hasInstructions), null, 2) + '\n')
  return launchEnv(root, home)
}

/** Removes what turns left behind when the server stopped in the middle of one: each holds a copy of the instructions. */
function sweepTurns(config: string): void {
  const old = Date.now() - 24 * 60 * 60_000
  for (const name of fs.readdirSync(config)) {
    if (!name.startsWith('turn-')) continue
    const dir = path.join(config, name)
    try {
      if (fs.lstatSync(dir).mtimeMs < old) fs.rmSync(dir, { recursive: true, force: true })
    } catch {}
  }
}

/** Keep cwd and session storage stable, but isolate instructions even across simultaneous asks. */
export async function prepare(req: TurnRequest) {
  const cwd = path.resolve(req.cwd, '..', 'private', 'opencode')
  prepareRoot(cwd)
  sweepTurns(path.join(cwd, 'config'))
  const home = fs.mkdtempSync(path.join(cwd, 'config', 'turn-'))
  const cleanup = () => fs.rmSync(home, { recursive: true, force: true })
  try {
    const file = req.instructions ? path.join(home, 'instructions.md') : undefined
    if (file) fs.writeFileSync(file, req.instructions, { flag: 'wx', mode: 0o600 })
    return { cwd, env: configure(cwd, home, req.webSearch, !!file), cleanup }
  } catch (error) {
    cleanup()
    throw error
  }
}

/**
 * Environment for standalone OpenCode discovery, authentication and model commands.
 * Uses a stable private directory and the same shared OpenCode data root as `prepare`.
 */
export async function discoveryEnv(webSearch = false): Promise<NodeJS.ProcessEnv> {
  const root = path.join(HOME, 'private', 'opencode-discovery')
  prepareRoot(root)
  const home = configHome(root, webSearch)
  ensurePrivateDir(home)
  return configure(root, home, webSearch)
}
