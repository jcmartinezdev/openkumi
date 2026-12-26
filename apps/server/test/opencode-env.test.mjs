import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kumi-opencode-env-'))
const originalEnv = { ...process.env }
const sharedData = path.join(root, 'shared-data')
fs.mkdirSync(sharedData, { recursive: true, mode: 0o700 })
process.env.OPENKUMI_HOME = path.join(root, 'kumi-home')
process.env.XDG_DATA_HOME = sharedData

const { prepare, discoveryEnv } = await import('../src/providers/opencode-env.ts')
const { HOME: personHome } = await import('../src/config.ts')

after(() => {
  for (const key of Object.keys(process.env)) {
    if (!Object.hasOwn(originalEnv, key)) delete process.env[key]
  }
  for (const [key, value] of Object.entries(originalEnv)) process.env[key] = value
  fs.rmSync(root, { recursive: true, force: true })
})

const posix = process.platform !== 'win32'
const mode = (file) => fs.statSync(file).mode & 0o777
const providerKeys = [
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
]
const request = (cwd, webSearch = false) => ({
  model: 'default',
  instructions: '',
  input: 'hello',
  files: [],
  session: null,
  cwd,
  toolsUrl: '',
  effort: '',
  webSearch,
  signal: new AbortController().signal,
})

function readConfig(env) {
  return JSON.parse(fs.readFileSync(path.join(env.XDG_CONFIG_HOME, 'opencode', 'opencode.json'), 'utf8'))
}

async function withEnv(values, fn) {
  const before = new Map()
  for (const [key, value] of Object.entries(values)) {
    before.set(key, process.env[key])
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  try {
    return await fn()
  } finally {
    for (const [key, value] of before) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

test('prepare creates a private per-bot layout and strict default-deny config', async () => {
  const workspace = path.join(root, 'bots', 'one', 'workspace')
  fs.mkdirSync(workspace, { recursive: true })
  const expectedRoot = path.resolve(workspace, '..', 'private', 'opencode')

  const { cwd, env } = await prepare(request(workspace, false))
  assert.equal(cwd, expectedRoot)
  assert.deepEqual(fs.readdirSync(cwd).sort(), ['cache', 'config', 'home', 'state', 'tmp'])
  assert.equal(env.HOME, path.join(cwd, 'home'))
  assert.equal(path.dirname(env.XDG_CONFIG_HOME), path.join(cwd, 'config'))
  assert.equal(env.XDG_STATE_HOME, path.join(cwd, 'state'))
  assert.equal(env.XDG_CACHE_HOME, path.join(cwd, 'cache'))
  assert.equal(env.TMPDIR, path.join(cwd, 'tmp'))
  assert.equal(env.TMP, path.join(cwd, 'tmp'))
  assert.equal(env.TEMP, path.join(cwd, 'tmp'))
  assert.equal(env.XDG_DATA_HOME, sharedData)
  assert.equal(env.OPENCODE_CONFIG_PROJECT_DISABLE, '1')
  assert.equal(env.OPENCODE_DISABLE_PROJECT_CONFIG, '1')
  assert.equal(env.OPENCODE_DISABLE_AUTOUPDATE, '1')
  assert.equal(env.OPENCODE_DISABLE_FREE_MODELS, '1')
  assert.equal(env.OPENCODE_DISABLE_CLAUDE_CODE, '1')
  assert.equal(env.OPENCODE_DISABLE_CLAUDE_CODE_PROMPT, '1')
  assert.equal(env.OPENCODE_DISABLE_CLAUDE_CODE_SKILLS, '1')

  assert.deepEqual(readConfig(env), {
    $schema: 'https://opencode.ai/config.json',
    update: 'disable',
    share: 'disabled',
    instructions: [],
    skills: [],
    plugins: [],
    mcp: {},
    agents: {},
    commands: {},
    formatter: false,
    lsp: false,
    snapshots: false,
    permissions: [
      { action: '*', resource: '*', effect: 'deny' },
      { action: 'openkumi_*', resource: '*', effect: 'ask' },
    ],
  })

  if (posix) {
    for (const dir of [cwd, path.join(cwd, 'config'), env.HOME, env.XDG_CONFIG_HOME, path.join(env.XDG_CONFIG_HOME, 'opencode'), env.XDG_STATE_HOME, env.XDG_CACHE_HOME, env.TMPDIR]) {
      assert.equal(mode(dir), 0o700, `${dir} should be owner-only`)
    }
    assert.equal(mode(path.join(env.XDG_CONFIG_HOME, 'opencode', 'opencode.json')), 0o600)
  }
  assert.deepEqual(fs.readdirSync(path.join(env.XDG_CONFIG_HOME, 'opencode')), ['opencode.json'])
  assert.equal(fs.existsSync(path.join(cwd, 'data')), false)
  assert.equal(fs.existsSync(path.join(sharedData, 'opencode')), false)
})

test('websearch config variants are isolated and a new turn leaves a symlink target untouched', async () => {
  const workspace = path.join(root, 'bots', 'two', 'workspace')
  const botRoot = path.resolve(workspace, '..', 'private', 'opencode')
  const [enabled, disabled] = await Promise.all([prepare(request(workspace, true)), prepare(request(workspace, false))])

  assert.notEqual(enabled.env.XDG_CONFIG_HOME, disabled.env.XDG_CONFIG_HOME)
  assert.equal(fs.readdirSync(path.join(botRoot, 'config')).length, 2)
  assert.deepEqual(readConfig(enabled.env).permissions, [
    { action: '*', resource: '*', effect: 'deny' },
    { action: 'openkumi_*', resource: '*', effect: 'ask' },
    { action: 'websearch', resource: '*', effect: 'ask' },
  ])
  assert.deepEqual(readConfig(disabled.env).permissions, [
    { action: '*', resource: '*', effect: 'deny' },
    { action: 'openkumi_*', resource: '*', effect: 'ask' },
  ])

  const configPath = path.join(enabled.env.XDG_CONFIG_HOME, 'opencode', 'opencode.json')
  if (posix) {
    fs.chmodSync(configPath, 0o644)
    const outside = path.join(root, 'outside-secret.txt')
    fs.writeFileSync(outside, 'do not overwrite\n')
    fs.rmSync(configPath)
    fs.symlinkSync(outside, configPath)

    const replaced = await prepare(request(workspace, true))
    assert.equal(fs.lstatSync(configPath).isSymbolicLink(), true)
    assert.equal(fs.readFileSync(outside, 'utf8'), 'do not overwrite\n')
    assert.deepEqual(readConfig(replaced.env).permissions, [
      { action: '*', resource: '*', effect: 'deny' },
      { action: 'openkumi_*', resource: '*', effect: 'ask' },
      { action: 'websearch', resource: '*', effect: 'ask' },
    ])
    assert.equal(mode(path.join(replaced.env.XDG_CONFIG_HOME, 'opencode', 'opencode.json')), 0o600)
    assert.deepEqual(fs.readdirSync(path.dirname(configPath)), ['opencode.json'])
  } else {
    await prepare(request(workspace, true))
  }
  assert.deepEqual(readConfig(disabled.env).permissions, [
    { action: '*', resource: '*', effect: 'deny' },
    { action: 'openkumi_*', resource: '*', effect: 'ask' },
  ])
})

test('prepare refuses a symlinked private root instead of changing data outside it', async (t) => {
  if (!posix) return t.skip('symlink permissions differ on Windows')
  const bot = path.join(root, 'bots', 'symlinked')
  const workspace = path.join(bot, 'workspace')
  const outside = path.join(root, 'outside-dir')
  fs.mkdirSync(workspace, { recursive: true })
  fs.mkdirSync(path.join(bot, 'private'), { recursive: true })
  fs.mkdirSync(outside, { mode: 0o755 })
  fs.symlinkSync(outside, path.join(bot, 'private', 'opencode'))

  await assert.rejects(prepare(request(workspace, false)), /not a directory/)
  assert.equal(mode(outside), 0o755)
  assert.deepEqual(fs.readdirSync(outside), [])
})

test('prepare and discovery inherit only allowlisted provider API keys and network settings and redirect all private path variables', async () => {
  const knownKeys = {
    ...Object.fromEntries(providerKeys.map((key) => [key, `test-${key}`])),
    HTTPS_PROXY: 'https://dummy:proxy-secret@example.invalid:8443',
    NO_PROXY: 'localhost,127.0.0.1,.internal',
    NODE_EXTRA_CA_CERTS: '/extra certs/ca.pem',
    SSL_CERT_FILE: '/trusted/ca.pem',
  }
  const blocked = [
    'OPENCODE_CONFIG',
    'OPENCODE_CONFIG_CONTENT',
    'OPENCODE_CONFIG_DIR',
    'OPENCODE_DB',
    'OPENCODE_MODELS_URL',
    'OPENCODE_DISABLE_PERMISSIONS',
    'OPENCODE_SERVER',
    'UNKNOWN_API_KEY',
    'TAVILY_API_KEY',
    'EXA_API_KEY',
    'OPENAI_BASE_URL',
    'ANTHROPIC_BASE_URL',
    'HTTP_PROXY',
    'ALL_PROXY',
    'NODE_OPTIONS',
    'LD_PRELOAD',
    'BASH_ENV',
  ]
  const dangerous = {
    ...knownKeys,
    ...Object.fromEntries(blocked.map((key) => [key, 'must-not-pass'])),
    HOME: '/host/personal-home',
    XDG_CONFIG_HOME: '/host/personal-config',
    XDG_STATE_HOME: '/host/personal-state',
    XDG_CACHE_HOME: '/host/personal-cache',
    TMPDIR: '/host/personal-tmp',
    PATH: '/test/bin:/usr/bin',
    LANG: 'C.UTF-8',
    LC_ALL: 'C.UTF-8',
    TZ: 'UTC',
  }
  await withEnv(dangerous, async () => {
    const botRoot = path.join(root, 'bots', 'env', 'private', 'opencode')
    const { env } = await prepare(request(path.join(root, 'bots', 'env', 'workspace'), false))
    const keys = Object.keys(env)
    const pathKey = keys.find((key) => key.toLowerCase() === 'path')
    assert.equal(pathKey && env[pathKey], '/test/bin:/usr/bin')
    assert.equal(env.LANG, 'C.UTF-8')
    assert.equal(env.LC_ALL, 'C.UTF-8')
    assert.equal(env.TZ, 'UTC')
    assert.equal(env.HOME, path.join(botRoot, 'home'))
    assert.equal(path.dirname(env.XDG_CONFIG_HOME), path.join(botRoot, 'config'))
    assert.equal(env.XDG_STATE_HOME, path.join(botRoot, 'state'))
    assert.equal(env.XDG_CACHE_HOME, path.join(botRoot, 'cache'))
    assert.equal(env.TMPDIR, path.join(botRoot, 'tmp'))
    assert.equal(env.XDG_DATA_HOME, sharedData)

    const allowed = new Set([
      'path', 'lang', 'language', 'lc_all', 'lc_ctype', 'lc_messages', 'tz', 'pathext', 'systemroot', 'systemdrive',
      'comspec', 'windir', 'number_of_processors', 'processor_architecture', 'os', 'home', 'xdg_config_home',
      'xdg_data_home', 'xdg_state_home', 'xdg_cache_home', 'tmpdir', 'tmp', 'temp', 'opencode_config_project_disable',
      'opencode_disable_project_config', 'opencode_disable_autoupdate', 'opencode_disable_free_models', 'opencode_disable_claude_code',
      'opencode_disable_claude_code_prompt', 'opencode_disable_claude_code_skills', ...Object.keys(knownKeys).map((key) => key.toLowerCase()),
    ])
    const discovery = await discoveryEnv()
    for (const child of [env, discovery]) {
      for (const key of Object.keys(child)) assert.ok(allowed.has(key.toLowerCase()), `unexpected variable ${key}`)
      for (const [key, value] of Object.entries(knownKeys)) assert.equal(child[key], value, `${key} should pass through`)
    }
  })
})

test('discoveryEnv is stable, private, shares data storage, and has no websearch rule', async () => {
  const first = await discoveryEnv()
  const second = await discoveryEnv()
  assert.deepEqual(first, second)
  const discoveryRoot = path.join(personHome, 'private', 'opencode-discovery')
  assert.equal(first.HOME, path.join(discoveryRoot, 'home'))
  assert.equal(first.XDG_CONFIG_HOME, path.join(discoveryRoot, 'config', 'websearch-off'))
  assert.equal(first.XDG_STATE_HOME, path.join(discoveryRoot, 'state'))
  assert.equal(first.XDG_CACHE_HOME, path.join(discoveryRoot, 'cache'))
  assert.equal(first.TMPDIR, path.join(discoveryRoot, 'tmp'))
  assert.equal(first.XDG_DATA_HOME, sharedData)
  assert.equal(first.OPENCODE_CONFIG_PROJECT_DISABLE, '1')
  assert.equal(first.OPENCODE_DISABLE_PROJECT_CONFIG, '1')
  assert.equal(first.OPENCODE_DISABLE_CLAUDE_CODE, '1')
  assert.equal(first.OPENCODE_DISABLE_CLAUDE_CODE_PROMPT, '1')
  assert.equal(first.OPENCODE_DISABLE_CLAUDE_CODE_SKILLS, '1')
  assert.deepEqual(readConfig(first).permissions, [
    { action: '*', resource: '*', effect: 'deny' },
    { action: 'openkumi_*', resource: '*', effect: 'ask' },
  ])
  if (posix) {
    assert.equal(mode(discoveryRoot), 0o700)
    assert.equal(mode(path.join(first.XDG_CONFIG_HOME, 'opencode', 'opencode.json')), 0o600)
  }
  assert.deepEqual(fs.readdirSync(path.join(discoveryRoot, 'config')), ['websearch-off'])
  assert.deepEqual(fs.readdirSync(path.join(first.XDG_CONFIG_HOME, 'opencode')), ['opencode.json'])
})

test('only an absolute XDG_DATA_HOME is shared; otherwise the user data-home default is used without creating it', async (t) => {
  if (!posix) return t.skip('HOME-based fallback is POSIX-specific')
  const fakeHome = path.join(root, 'fake-os-home')
  await withEnv({ HOME: fakeHome, XDG_DATA_HOME: 'relative/data' }, async () => {
    const { env } = await prepare(request(path.join(root, 'bots', 'fallback', 'workspace'), false))
    assert.equal(env.XDG_DATA_HOME, path.join(fakeHome, '.local', 'share'))
    const discovery = await discoveryEnv()
    assert.equal(discovery.XDG_DATA_HOME, path.join(fakeHome, '.local', 'share'))
  })
  await withEnv({ HOME: fakeHome, XDG_DATA_HOME: undefined }, async () => {
    const { env } = await prepare(request(path.join(root, 'bots', 'fallback-two', 'workspace'), false))
    assert.equal(env.XDG_DATA_HOME, path.join(fakeHome, '.local', 'share'))
  })
  assert.equal(fs.existsSync(fakeHome), false)
})

test('configuration failure after writing instructions removes only the failed turn', async (t) => {
  const req = { ...request(path.join(root, 'bots', 'failure', 'workspace')), instructions: 'private' }
  const active = await prepare(req)
  const parent = path.dirname(active.env.XDG_CONFIG_HOME)
  t.mock.method(fs, 'renameSync', () => { throw new Error('config write failed') })
  await assert.rejects(prepare(req), /config write failed/)
  assert.deepEqual(fs.readdirSync(parent), [path.basename(active.env.XDG_CONFIG_HOME)])
  assert.equal(fs.readFileSync(path.join(active.env.XDG_CONFIG_HOME, 'instructions.md'), 'utf8'), req.instructions)
  active.cleanup()
  assert.deepEqual(fs.readdirSync(parent), [])
})

test('a turn’s folder left behind by a stopped server is removed a day later, and a running turn’s is kept', async () => {
  const req = { ...request(path.join(root, 'bots', 'leftover', 'workspace')), instructions: 'private' }
  const running = await prepare(req)
  const parent = path.dirname(running.env.XDG_CONFIG_HOME)
  const stale = path.join(parent, 'turn-stale')
  fs.mkdirSync(stale)
  fs.writeFileSync(path.join(stale, 'instructions.md'), 'old instructions')
  const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60_000)
  fs.utimesSync(stale, twoDaysAgo, twoDaysAgo)
  const next = await prepare(req)
  assert.deepEqual(fs.readdirSync(parent).sort(), [running.env.XDG_CONFIG_HOME, next.env.XDG_CONFIG_HOME].map((dir) => path.basename(dir)).sort())
  running.cleanup()
  next.cleanup()
})

test('build system references a private file without interpolating literal placeholders or changing permissions', async () => {
  const instructions = 'keep {env:OPENAI_API_KEY} and {file:../dummy.txt} literal'
  for (const webSearch of [false, true]) {
    const req = request(path.join(root, 'bots', 'literal', 'workspace'), webSearch)
    const active = await prepare({ ...req, instructions })
    try {
      const config = readConfig(active.env)
      assert.deepEqual(config.instructions, [])
      assert.deepEqual(config.agents, { build: { system: '{file:../instructions.md}' } })
      assert.deepEqual(config.permissions, readConfig(await discoveryEnv(webSearch)).permissions)
      assert.equal(fs.readFileSync(path.join(active.env.XDG_CONFIG_HOME, 'instructions.md'), 'utf8'), instructions)
    } finally {
      active.cleanup()
    }
  }
})
