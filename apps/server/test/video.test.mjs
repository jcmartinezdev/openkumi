// Video Studio (src/video/): the box its programs run in, how its programs are
// fetched, and its tools, against a real server process with the scripted model and the fake
// Claude Code, which reports the pictures a tool gives back.
//
// The box is tried wherever this runs (on Linux it needs bubblewrap). The tools need the real
// programs, downloaded from where their makers publish them, so they are tried only when asked:
//
//   OPENKUMI_VIDEO_E2E=1      ffmpeg (about 60 MB the first time)
//   OPENKUMI_REMOTION_E2E=1   Remotion (about 650 MB the first time)
//
//   OPENKUMI_HYPERFRAMES_E2E=1   HyperFrames, using the same browser and ffmpeg
//   OPENKUMI_VOICE_E2E=1         speech engine and one voice
// All are kept between runs in OPENKUMI_TEST_TOOLS (by default a folder in the system's temp).
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { after, before, test } from 'node:test'

// This process loads parts of the server, which open its data; the server under test has a folder of its own.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-video-'))
const serverHome = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-video-server-'))
process.env.OPENKUMI_HOME = home
const HYPERFRAMES = process.env.OPENKUMI_HYPERFRAMES_E2E === '1'
const VOICE = process.env.OPENKUMI_VOICE_E2E === '1'
const FFMPEG = process.env.OPENKUMI_VIDEO_E2E === '1' || HYPERFRAMES || VOICE
const REMOTION = process.env.OPENKUMI_REMOTION_E2E === '1'
// The default tests start without either program. Activation and project setup must fetch nothing.
const tools = FFMPEG || REMOTION ? (process.env.OPENKUMI_TEST_TOOLS ?? path.join(os.tmpdir(), 'openkumi-test-tools')) : path.join(home, 'tools')

process.env.OPENKUMI_TOOLS = tools
const { boxed, problem } = await import('../src/video/sandbox.ts')
const { fitsHere, kitProblem, unzipOne } = await import('../src/video/kits.ts')
const { madeIn, publish } = await import('../src/video/run.ts')
const { kitSupport } = await import('../src/video/index.ts')
const boxProblem = problem()
// Where the real programs are tried (OPENKUMI_REQUIRE_BOX), a computer that cannot box them in fails rather than skips.
if (process.env.OPENKUMI_REQUIRE_BOX === '1') assert.equal(boxProblem, null, 'this computer was to box programs in')

const PORT = 6400 + Math.floor(Math.random() * 90)
const BASE = `http://127.0.0.1:${PORT}`
const dataOf = (h) => path.join(h, 'people', JSON.parse(fs.readFileSync(path.join(h, 'people.json'), 'utf8'))[0].name)
let server
let token

async function call(method, url, body) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined })
  return { status: res.status, json: await res.json().catch(() => ({})) }
}
async function api(method, url, body) {
  const { status, json } = await call(method, url, body)
  if (status >= 400) throw new Error(`${method} ${url}: ${json.error}`)
  return json
}
async function settle(threadId, timeoutMs = 600_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const { thread, items } = await api('GET', `/api/threads/${threadId}`)
    if (thread.status !== 'running' && !(await api('GET', '/api/state')).queue.some((w) => w.threadId === threadId)) return items.map((i) => i.data)
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('Thread did not settle in time')
}
const conversation = async (bot) => (await api('GET', '/api/state')).threads.find((t) => t.botId === bot.id && !t.parentId && !t.archivedAt)?.id ?? (await api('POST', `/api/bots/${bot.id}/fresh`)).id
/** What a bot's tool gave back, called through the scripted model (OpenKumi's own loop) or an engine. */
async function tool(bot, name, args) {
  const id = await conversation(bot)
  await api('POST', `/api/threads/${id}/messages`, { text: `!tool ${name} ${JSON.stringify(args)}` })
  const items = await settle(id)
  return bot.provider === 'mock' ? items.findLast((d) => d.type === 'function_call_output').output : items.findLast((d) => d.type === 'message' && d.role === 'assistant').text
}
const workspace = (bot) => path.join(dataOf(serverHome), 'bots', bot.id, 'workspace')

before(async () => {
  server = spawn(process.execPath, ['src/index.ts'], {
    env: { ...process.env, OPENKUMI_HOME: serverHome, OPENKUMI_PORT: String(PORT), OPENKUMI_MOCK: '1', OPENKUMI_TELEMETRY: '0', OPENKUMI_TOOLS: tools, OPENKUMI_CLAUDE_BIN: path.resolve('test/fixtures/fake-claude.mjs') },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => String(d).includes('running at') && resolve())
    server.on('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
  token = JSON.parse(fs.readFileSync(path.join(dataOf(serverHome), 'auth.json'), 'utf8')).accessToken
})

after(async () => {
  server.kill('SIGTERM')
  await new Promise((r) => server.on('exit', r))
  for (const dir of [home, serverHome]) fs.rmSync(dir, { recursive: true, force: true })
})

test('a boxed program reads only what it is given, writes only its folder, starts nothing else and has no network', { skip: boxProblem ?? false }, () => {
  const root = fs.mkdtempSync(path.join(home, 'box-'))
  const given = path.join(root, 'given')
  const run = path.join(root, 'run')
  const other = path.join(root, 'other')
  for (const dir of [given, run, other]) fs.mkdirSync(dir)
  fs.writeFileSync(path.join(given, 'a.txt'), 'given')
  fs.writeFileSync(path.join(other, 'b.txt'), 'other')
  const node = fs.realpathSync(process.execPath)
  const probe = `
    const fs = require('fs'), net = require('net'), cp = require('child_process'), os = require('os')
    const [given, run, other] = process.argv.slice(1)
    const t = (f) => { try { f(); return 'yes' } catch { return 'no' } }
    const seen = {
      readGiven: t(() => fs.readFileSync(given + '/a.txt')),
      readOther: t(() => fs.readFileSync(other + '/b.txt')),
      listOther: t(() => fs.readdirSync(other)),
      writeRun: t(() => fs.writeFileSync(run + '/c.txt', 'x')),
      writeGiven: t(() => fs.writeFileSync(given + '/c.txt', 'x')),
      // A program it starts gets out no further: on macOS none starts, on Linux it is in the same box.
      startedReadsOther: t(() => cp.execFileSync('/bin/sh', ['-c', 'cat "$0"', other + '/b.txt'], { stdio: 'pipe' })),
    }
    const s = net.connect(53, '1.1.1.1')
    const done = (net) => { console.log(JSON.stringify({ ...seen, net })); process.exit(0) }
    s.on('connect', () => done('yes')); s.on('error', () => done('no')); setTimeout(() => done('no'), 3000)
  `
  const start = boxed(node, ['-e', probe, given, run, other], { read: [given], write: [run], run: [path.dirname(path.dirname(node))], network: 'none' }, run)
  const ran = spawnSync(start.command, start.args, { cwd: run, env: start.env, encoding: 'utf8', timeout: 30_000 })
  assert.equal(ran.status, 0, ran.stderr)
  assert.deepEqual(JSON.parse(ran.stdout.trim().split('\n').at(-1)), { readGiven: 'yes', readOther: 'no', listOther: 'no', writeRun: 'yes', writeGiven: 'no', startedReadsOther: 'no', net: 'no' })
  fs.rmSync(root, { recursive: true, force: true })
})

test('a render talks on its own two ports of this computer and no other, and its servers cannot be reached from the network', { skip: process.platform === 'darwin' ? (boxProblem ?? false) : 'on Linux a render has a network of its own' }, async () => {
  const lan = Object.values(os.networkInterfaces()).flat().find((a) => a && a.family === 'IPv4' && !a.internal)?.address
  const run = fs.mkdtempSync(path.join(home, 'listen-'))
  const node = fs.realpathSync(process.execPath)
  const loopback = path.resolve('src/video/loopback.mjs')
  // Something else on this computer, as OpenKumi itself or another render's page would be.
  const other = (await import('node:http')).createServer((q, s) => s.end('other')).listen(0, '127.0.0.1')
  await new Promise((resolve) => other.once('listening', resolve))
  const port = 47000 + Math.floor(Math.random() * 900)
  const script = `
    require('http').createServer((q, s) => s.end('served')).listen(${port}, '::', async () => {
      const reach = (p) => fetch('http://127.0.0.1:' + p + '/').then((r) => r.text(), (e) => 'refused')
      console.log(JSON.stringify({ own: await fetch('http://[::1]:${port}/').then((r) => r.text(), () => 'refused'), other: await reach(${other.address().port}) }))
    })`
  const start = boxed(node, ['--import', loopback, '-e', script], { read: [loopback], write: [run], run: [node], code: [path.dirname(path.dirname(node))], network: { loopback: [port] } }, run)
  const server = spawn(start.command, start.args, { cwd: run, env: start.env, stdio: ['ignore', 'pipe', 'inherit'] })
  try {
    const said = await new Promise((resolve, reject) => {
      server.stdout.once('data', (d) => resolve(JSON.parse(String(d))))
      server.once('exit', (code) => reject(new Error(`the boxed server ended with ${code} before it answered`)))
      setTimeout(() => reject(new Error('the boxed server did not answer in 15 seconds')), 15_000).unref()
    })
    assert.deepEqual(said, { own: 'served', other: 'refused' })
    // Asked for every address ("::"), it listens on IPv6's loopback: the network does not reach it.
    if (lan) assert.match(await fetch(`http://${lan}:${port}/`, { signal: AbortSignal.timeout(3000) }).then((r) => r.text(), () => 'refused'), /^refused/)
  } finally {
    server.kill('SIGKILL')
    other.close()
  }
})

test('the desktop app’s own Node, Electron run as Node, starts in a render’s box', async (t) => {
  if (boxProblem) return t.skip(boxProblem)
  let electron
  try {
    electron = (await import('electron')).default
  } catch {
    return t.skip('Electron is not installed here')
  }
  // In the app the server runs in Electron's helper (a utility process), and renders with it.
  const helper = path.join(path.dirname(path.dirname(electron)), 'Frameworks', 'Electron Helper.app', 'Contents', 'MacOS', 'Electron Helper')
  const exe = process.platform === 'darwin' && fs.existsSync(helper) ? helper : electron
  const env = { ELECTRON_RUN_AS_NODE: '1' }
  const said = (ran) => `${ran.status} ${ran.stdout} ${ran.stderr}`.trim()
  const outside = spawnSync(exe, ['-e', 'console.log(process.versions.node)'], { env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60_000 })
  if (outside.status !== 0) return t.skip(`Electron does not run as Node on this computer: ${said(outside).slice(0, 200)}`)
  const { nodeProgram } = await import('../src/video/remotion.ts')
  const node = nodeProgram(exe)
  const run = fs.mkdtempSync(path.join(home, 'electron-'))
  const start = boxed(node.exe, ['-e', 'console.log(process.versions.node)'], { read: [], write: [run], run: [node.exe], code: [node.read], network: { loopback: [] } }, run, { HOME: run, TMPDIR: run, ...env })
  const ran = spawnSync(start.command, start.args, { cwd: run, env: start.env, encoding: 'utf8', timeout: 60_000 })
  assert.equal(ran.status, 0, said(ran))
  assert.equal(ran.stdout.trim(), outside.stdout.trim())
})

test('a folder holds what is inside it, a name that only starts with two dots among them, and nothing outside it', async () => {
  const { holds } = await import('../src/video/remotion.ts')
  assert.ok(holds('/opt/node', '/opt/node'))
  assert.ok(holds('/opt/node', '/opt/node/lib'))
  assert.ok(holds('/opt/node', '/opt/node/..state'), 'a name that starts with ".." is inside')
  assert.ok(holds('/', '/Users/someone'))
  assert.ok(!holds('/opt/node', '/opt'))
  assert.ok(!holds('/opt/node', '/opt/nodes'))
  assert.ok(!holds('/opt/node', '/opt/other/x'))
})

test('the server takes from a run only files it made itself: not a link, nor another name for a file elsewhere', () => {
  const root = fs.mkdtempSync(path.join(home, 'made-'))
  const out = path.join(root, 'run')
  fs.mkdirSync(out)
  fs.writeFileSync(path.join(root, 'secret.txt'), 'not the run’s')
  fs.writeFileSync(path.join(out, 'video.mp4'), 'made')
  fs.symlinkSync(path.join(root, 'secret.txt'), path.join(out, 'link.mp4'))
  fs.linkSync(path.join(root, 'secret.txt'), path.join(out, 'hard.mp4'))
  fs.mkdirSync(path.join(out, 'folder'))
  assert.equal(madeIn(out, path.join(out, 'video.mp4')), path.join(out, 'video.mp4'))
  for (const said of [path.join(out, 'link.mp4'), path.join(out, 'hard.mp4'), path.join(out, 'folder'), path.join(root, 'secret.txt'), path.join(out, '..', 'secret.txt'), path.join(out, 'gone.mp4'), path.join(out, 'folder', '..', '..', 'secret.txt')]) {
    assert.throws(() => madeIn(out, said), /did not make the file it said/, said)
  }
  fs.rmSync(root, { recursive: true, force: true })
})

test('what a run made reaches the workspace only where the bot’s paths may go, and only as a file of the run’s own', () => {
  const botId = 'publisher'
  const space = path.join(dataOf(home), 'bots', botId, 'workspace')
  const out = fs.mkdtempSync(path.join(home, 'out-'))
  const away = fs.mkdtempSync(path.join(home, 'away-'))
  fs.mkdirSync(path.join(space, 'files'), { recursive: true })
  fs.writeFileSync(path.join(out, 'made.mp4'), 'made')
  publish(botId, out, [{ from: path.join(out, 'made.mp4'), to: 'files/videos/made.mp4' }])
  assert.equal(fs.readFileSync(path.join(space, 'files/videos/made.mp4'), 'utf8'), 'made')
  assert.ok(!fs.existsSync(path.join(out, 'made.mp4')))
  // A folder of the workspace that is a link to somewhere else is no way out.
  fs.symlinkSync(away, path.join(space, 'files', 'linked'))
  fs.writeFileSync(path.join(out, 'second.mp4'), 'made')
  assert.throws(() => publish(botId, out, [{ from: path.join(out, 'second.mp4'), to: 'files/linked/second.mp4' }]), /outside your workspace/)
  assert.deepEqual(fs.readdirSync(away), [])
  // Nor is a link the run left in its folder, nor a path out of the workspace.
  fs.symlinkSync(path.join(home, 'people.json'), path.join(out, 'link.mp4'))
  assert.throws(() => publish(botId, out, [{ from: path.join(out, 'link.mp4'), to: 'files/link.mp4' }]), /did not make the file/)
  assert.throws(() => publish(botId, out, [{ from: path.join(out, 'second.mp4'), to: '../second.mp4' }]), /cannot contain "\.\."/)
  assert.ok(!fs.existsSync(path.join(space, 'files/link.mp4')))
})

/** A ZIP archive of these files, one stored as it is and the rest deflated, as a builder of archives writes them. */
function zipOf(files) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const [i, [name, data]] of files.entries()) {
    const packed = i === 0 ? data : zlib.deflateRawSync(data)
    const n = Buffer.from(name)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(i === 0 ? 0 : 8, 8)
    local.writeUInt32LE(packed.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(n.length, 26)
    locals.push(local, n, packed)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(i === 0 ? 0 : 8, 10)
    central.writeUInt32LE(packed.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(n.length, 28)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, n)
    offset += 30 + n.length + packed.length
  }
  const directory = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, directory, end])
}

test('a downloaded program is taken out of its ZIP archive, and a package is fetched only for computers it is made for', () => {
  const big = Buffer.from('ffmpeg '.repeat(5000))
  const zip = zipOf([['README', Buffer.from('read me')], ['ffmpeg', big], ['ffprobe', Buffer.from('probe')]])
  assert.deepEqual(unzipOne(zip, 'ffmpeg'), big)
  assert.equal(unzipOne(zip, 'README').toString(), 'read me')
  assert.equal(unzipOne(zip, 'ffprobe').toString(), 'probe')
  assert.throws(() => unzipOne(zip, 'ffplay'), /has no ffplay/)
  assert.throws(() => unzipOne(Buffer.from('not a zip at all, not one bit'), 'ffmpeg'), /not a ZIP/)

  const glibc = () => 'glibc'
  const musl = () => 'musl'
  assert.ok(fitsHere({}, 'darwin', 'arm64', glibc), 'one for every computer')
  assert.ok(fitsHere({ os: ['darwin'], cpu: ['arm64'] }, 'darwin', 'arm64', glibc))
  assert.ok(!fitsHere({ os: ['darwin'], cpu: ['arm64'] }, 'darwin', 'x64', glibc))
  assert.ok(!fitsHere({ os: ['linux'], cpu: ['x64'] }, 'darwin', 'x64', glibc))
  assert.ok(fitsHere({ os: ['linux'], cpu: ['x64'], libc: ['glibc'] }, 'linux', 'x64', glibc))
  assert.ok(!fitsHere({ os: ['linux'], cpu: ['x64'], libc: ['musl'] }, 'linux', 'x64', glibc))
  assert.ok(fitsHere({ os: ['linux'], cpu: ['x64'], libc: ['musl'] }, 'linux', 'x64', musl))
  assert.ok(!fitsHere({ os: ['!win32'] }, 'win32', 'x64', glibc), 'one that leaves a system out')
  assert.ok(fitsHere({ os: ['!win32'] }, 'darwin', 'arm64', glibc))

  for (const kit of ['remotion', 'hyperframes', 'voice']) {
    const lock = JSON.parse(fs.readFileSync(`src/video/${kit}-kit.lock.json`, 'utf8'))
    const spec = JSON.parse(fs.readFileSync(`src/video/${kit}-kit.json`, 'utf8'))
    assert.deepEqual(lock.packages[''].dependencies, spec.dependencies)
    const named = Object.entries(lock.packages).filter(([key]) => key)
    assert.ok(named.length > 0)
    for (const [key, p] of named) {
      assert.equal(new URL(p.resolved).origin, 'https://registry.npmjs.org', key)
      assert.match(p.integrity, /^sha512-/, key)
    }
  }
})

test('a missing kit leaves the other tools available, and a missing sandbox gives one reason', () => {
  const editing = kitSupport(['ffmpeg', 'remotion', 'ffmpeg'], (kit) => kit === 'remotion' ? 'Cannot render.' : null)
  assert.deepEqual(editing.available, ['ffmpeg'])
  assert.deepEqual(editing.tools.map((t) => t.name), ['video_info', 'ffmpeg', 'look_at_video', 'video_captions', 'video_voiceover', 'video_mix_audio'])
  assert.equal(editing.problem, 'Cannot render.')
  const both = kitSupport(['ffmpeg', 'remotion', 'hyperframes'], () => null)
  assert.equal(new Set(both.tools.map((t) => t.name)).size, both.tools.length)
  const neither = kitSupport(['ffmpeg', 'remotion'], () => 'Cannot box programs in.')
  assert.deepEqual(neither, { available: [], tools: [], problem: 'Cannot box programs in.' })
})

test('Video Studio is one activation for all supported tools and fetches nothing until needed', async () => {
  const listed = await api('GET', '/api/superpowers')
  const power = listed.find((p) => p.id === 'video-studio')
  assert.equal(power.name, 'Video Studio')
  assert.equal(power.signIn, false)
  assert.ok(power.icon)
  assert.deepEqual(power.categories, ['Creative', 'Marketing'])
  for (const lang of ['es', 'de', 'fr', 'pt']) assert.equal(power.translations[lang].can.length, power.can.length)
  for (const file of ['instructions.md', 'editing.md', 'animation.md', 'hyperframes.md', 'sound.md', 'direction.md', 'hyperframes/index.html', 'starter/plan.md', 'starter/src/Scene.tsx']) {
    assert.ok(power.files.includes(file), file)
  }
  assert.match(power.about, /free for individuals and\s+teams of up to three people/)
  assert.ok(!listed.some((p) => ['video-editing', 'remotion'].includes(p.id)))

  const bot = await api('POST', '/api/bots', { name: 'Editor', provider: 'mock' })
  for (const query of ['video editing', 'video creation', 'remotion', 'ffmpeg', 'hyperframes']) {
    const found = JSON.parse(await tool(bot, 'find_superpowers', { query }))
    assert.ok(found.some((p) => p.id === 'video-studio'), query)
  }
  for (const id of ['video-editing', 'remotion']) {
    assert.equal((await call('PUT', `/api/bots/${bot.id}/superpowers/${id}`, { on: true })).status, 400)
  }
  const route = `/api/bots/${bot.id}/superpowers/video-studio`
  const switched = await call('PUT', route, { on: true })
  if (kitProblem('ffmpeg') && kitProblem('remotion')) {
    assert.equal(switched.status, 400)
    assert.match(switched.json.error, /^Video Studio cannot be used on this computer\./)
    return
  }
  assert.equal(switched.status, 200, switched.json.error)
  assert.deepEqual(switched.json.superpowers, ['video-studio'])
  const id = await conversation(bot)
  await api('POST', `/api/threads/${id}/messages`, { text: '!system' })
  const prompt = (await settle(id)).findLast((d) => d.type === 'message' && d.role === 'assistant').text
  assert.match(prompt, /Instructions: superpowers\/video-studio\/instructions\.md\./)
  if (!kitProblem('ffmpeg')) {
    assert.match(prompt, /video_info, ffmpeg, look_at_video/)
    assert.match(await tool(bot, 'ffmpeg', { args: ['-i', '/etc/hosts'], output: 'files/x.mp4' }), /^Error: "\/etc\/hosts" is not a path in your workspace/)
    assert.match(await tool(bot, 'video_info', { path: 'files/nothing.mp4' }), /^Error: There is no file at files\/nothing\.mp4/)
  }
  if (!kitProblem('remotion')) {
    assert.match(prompt, /video_new, video_import, remotion_still, video_render/)
    assert.match(await tool(bot, 'video_render', { project: 'files/videos/x', composition: 'Short' }), /^Error: There is no project folder/)
    assert.match(await tool(bot, 'video_new', { folder: 'files/videos/x' }), /^Made the project files\/videos\/x: plan\.md,/)
  }
  if (!FFMPEG && !REMOTION) assert.deepEqual(fs.existsSync(tools) ? fs.readdirSync(tools) : [], [])
  await api('PUT', route, { on: false })
  for (const name of ['ffmpeg', 'video_new', 'video_import']) {
    assert.equal(await tool(bot, name, {}), `Error: there is no tool named "${name}".`)
  }
})

test('a project imports binary assets under free names and keeps the originals', { skip: kitProblem('remotion') ?? false }, async () => {
  const bot = await api('POST', '/api/bots', { name: 'Producer', provider: 'mock' })
  await api('PUT', `/api/bots/${bot.id}/superpowers/video-studio`, { on: true })
  const project = 'files/videos/promo'
  const source = 'files/demo.mp4'
  const original = Buffer.from([0, 0, 255, 13, 10, 128])
  await tool(bot, 'video_new', { folder: project })
  const space = workspace(bot)
  const assets = path.join(space, project, 'public')
  fs.writeFileSync(path.join(space, source), original)
  fs.writeFileSync(path.join(assets, 'demo.mp4'), 'old')
  const imported = await tool(bot, 'video_import', { project, path: source })
  assert.match(imported, /staticFile\("demo \(2\)\.mp4"\)/)
  assert.deepEqual(fs.readFileSync(path.join(assets, 'demo (2).mp4')), original)
  assert.deepEqual(fs.readFileSync(path.join(space, source)), original)
  assert.equal(fs.readFileSync(path.join(assets, 'demo.mp4'), 'utf8'), 'old')
  assert.match(await tool(bot, 'video_import', { project, path: '../outside' }), /Paths cannot contain/)
  assert.match(await tool(bot, 'video_import', { project, path: 'superpowers/video-studio/instructions.md' }), /Name a file in your workspace/)
  fs.renameSync(assets, assets + '-saved')
  fs.symlinkSync(path.join(space, 'files'), assets, 'dir')
  assert.match(await tool(bot, 'video_import', { project, path: source }), /public\/ folder of its own/)
})

test('Video Studio: ffmpeg makes, measures and looks at a video, boxed in to the bot’s workspace', { skip: boxProblem ?? (FFMPEG ? false : 'set OPENKUMI_VIDEO_E2E=1 to download ffmpeg and try it') }, async () => {
  const bot = await api('POST', '/api/bots', { name: 'Cutter', provider: 'mock' })
  await api('PUT', `/api/bots/${bot.id}/superpowers/video-studio`, { on: true })

  // A clip of its own, from ffmpeg's test pictures and a tone, with a second of silence in the middle.
  const made = await tool(bot, 'ffmpeg', {
    args: ['-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=6', '-f', 'lavfi', '-i', 'sine=f=440:d=6', '-af', "volume='if(between(t,2,3.5),0,1)':eval=frame", '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac'],
    output: 'files/videos/clip.mp4',
  })
  assert.match(made, /^Made it\.\nfiles\/videos\/clip\.mp4: 0:06\.0, .*\nVideo: h264, 1280×720, 30 fps\nSound: aac, mono, 44\.1 kHz/)
  assert.ok(fs.existsSync(path.join(workspace(bot), 'files/videos/clip.mp4')))

  const info = await tool(bot, 'video_info', { path: 'files/videos/clip.mp4' })
  assert.match(info, /Loudness: -?[\d.]+ LUFS, true peak/)
  assert.match(info, /Silent \(under −50 dB for a second or more\): 0:0[12]\.\d–0:0[34]\.\d\./)

  // A Short of it: cut, made tall, at the loudness phones play.
  const short = await tool(bot, 'ffmpeg', {
    args: ['-ss', '1', '-to', '5', '-i', 'files/videos/clip.mp4', '-vf', 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920', '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-ar', '48000', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart'],
    output: 'files/videos/short.mp4',
  })
  assert.match(short, /files\/videos\/short\.mp4: 0:04\.0, .*, mp4\nVideo: h264, 1080×1920, 30 fps\nSound: aac, mono, 48 kHz/)

  // The scripted model is OpenKumi's own loop, whose model is not shown pictures: the sheet is saved instead.
  const looked = await tool(bot, 'look_at_video', { path: 'files/videos/short.mp4', frames: 4 })
  assert.match(looked, /^4 frames of files\/videos\/short\.mp4, at 0:00\.5, 0:01\.5, 0:02\.5, 0:03\.5\. You cannot be shown the picture here; saved as files\/looks\/short-frames\.jpg/)
  const sheet = fs.readFileSync(path.join(workspace(bot), 'files/looks/short-frames.jpg'))
  assert.equal(sheet.subarray(0, 2).toString('hex'), 'ffd8', 'a JPEG')

  // Through Claude Code, the model is shown the sheet with the answer.
  const engine = await api('POST', '/api/bots', { name: 'Seer', provider: 'claude-code' })
  await api('PUT', `/api/bots/${engine.id}/superpowers/video-studio`, { on: true })
  fs.mkdirSync(path.join(workspace(engine), 'files'), { recursive: true })
  fs.copyFileSync(path.join(workspace(bot), 'files/videos/clip.mp4'), path.join(workspace(engine), 'files/clip.mp4'))
  const seen = await tool(engine, 'look_at_video', { path: 'files/clip.mp4' })
  assert.match(seen, /^Tool result: 9 frames of files\/clip\.mp4, at .*They are in the picture that comes with this answer.* \[1 picture\]$/s)

  // What ffmpeg is pointed at outside the workspace, it cannot read, by a relative path either, though the same file inside it reads; and it has no network.
  const picture = 'P3\n1 1\n255\n255 0 0\n'
  fs.writeFileSync(path.join(workspace(bot), '..', 'outside.ppm'), picture)
  fs.writeFileSync(path.join(workspace(bot), 'files', 'inside.ppm'), picture)
  assert.match(await tool(bot, 'ffmpeg', { args: ['-i', 'files/inside.ppm'], output: 'files/inside.png' }), /^Made it\./)
  const outside = await tool(bot, 'ffmpeg', { args: ['-i', '../outside.ppm'], output: 'files/stolen.png' })
  assert.match(outside, /^Error: ffmpeg failed:\n[\s\S]*(Operation not permitted|No such file or directory)/)
  assert.ok(!fs.existsSync(path.join(workspace(bot), 'files/stolen.png')))
  assert.match(await tool(bot, 'ffmpeg', { args: ['-f', 'avfoundation', '-i', ':0', '-t', '5'], output: 'files/room.m4a' }), /^Error: ffmpeg cannot record from a camera, a microphone or the screen here/)
  const away = await tool(bot, 'ffmpeg', { args: ['-i', 'https://example.com/video.mp4'], output: 'files/away.mp4' })
  assert.match(away, /^Error: ffmpeg failed:/)
  // A second output, named among the arguments, cannot be written into the workspace.
  const second = await tool(bot, 'ffmpeg', { args: ['-i', 'files/videos/clip.mp4', '-t', '1', 'files/sneaky.mp4', '-t', '1'], output: 'files/one.mp4' })
  assert.match(second, /^Error: ffmpeg failed:/)
  assert.ok(!fs.existsSync(path.join(workspace(bot), 'files/sneaky.mp4')))
})

test('Remotion: a project from the starter, frames of it to look at, and a render, boxed in to the project', { skip: boxProblem ?? (REMOTION ? false : 'set OPENKUMI_REMOTION_E2E=1 to download Remotion and try it') }, async () => {
  const bot = await api('POST', '/api/bots', { name: 'Animator', provider: 'mock' })
  await api('PUT', `/api/bots/${bot.id}/superpowers/video-studio`, { on: true })

  assert.match(await tool(bot, 'video_new', { folder: 'files/videos/hello' }), /^Made the project files\/videos\/hello: plan\.md, public\/README\.md, src\/Root\.tsx, src\/Scene\.tsx, src\/index\.ts\./)
  assert.match(await tool(bot, 'video_new', { folder: 'files/videos/hello' }), /^Error: files\/videos\/hello is not empty/)

  const stills = await tool(bot, 'remotion_still', { project: 'files/videos/hello', composition: 'Short', frames: [0, 60], props: { title: 'Kumi!', subtitle: 'In a box', background: '#ff5c8a', accent: '#ffffff' } })
  assert.match(stills, /^Short: 1080×1920, 30 fps, 150 frames \(0:05\.0\)\. Frames 0, 60, saved as files\/videos\/hello\/out\/Short-0\.jpg, files\/videos\/hello\/out\/Short-60\.jpg\./)
  assert.ok(fs.existsSync(path.join(workspace(bot), 'files/videos/hello/out/Short-60.jpg')))
  assert.match(await tool(bot, 'remotion_still', { project: 'files/videos/hello', composition: 'Tall' }), /There is no composition "Tall" in the project\. It has: Short, Wide\./)

  const draft = await tool(bot, 'video_render', { project: 'files/videos/hello', composition: 'Wide', draft: true })
  assert.match(draft, /^Rendered files\/videos\/hello\/out\/Wide-draft\.mp4 \(a draft, at half the size\): 960×540, 0:05\.0, [\d.]+ MB/)
  assert.equal(fs.readFileSync(path.join(workspace(bot), 'files/videos/hello/out/Wide-draft.mp4')).subarray(4, 8).toString(), 'ftyp', 'an MP4')

  // Code that reads outside its project, or the network, gets nothing: the render fails and says so.
  const scene = path.join(workspace(bot), 'files/videos/hello/src/Scene.tsx')
  const original = fs.readFileSync(scene, 'utf8')
  // (Used, so that it is not dropped as an import of types.)
  fs.writeFileSync(scene, original.replace("import React from 'react'", "import React from 'react'\nimport secret from '../../../../../superpowers.json'\nexport const leaked = JSON.stringify(secret)"))
  const refused = await tool(bot, 'remotion_still', { project: 'files/videos/hello', composition: 'Short' })
  assert.match(refused, /^Error: The render failed:[\s\S]*superpowers\.json/)
  assert.match(refused, /operation not permitted|EPERM|Can't resolve|No such file/i)
  // Nor does a project run code of its own while it is bundled: a request that names a loader is refused.
  fs.writeFileSync(path.join(path.dirname(scene), 'run-me.cjs'), "module.exports = function () { require('fs').writeFileSync('ran.txt', 'ran'); return 'export default 1' }")
  fs.writeFileSync(scene, original.replace("import React from 'react'", "import React from 'react'\nimport ran from '!!./run-me.cjs!./Root'\nexport const loaded = ran"))
  assert.match(await tool(bot, 'remotion_still', { project: 'files/videos/hello', composition: 'Short' }), /^Error: The render failed:[\s\S]*names a loader; a project imports files and packages only/)
  fs.writeFileSync(scene, original)

  // Through Claude Code, the model is shown the frames.
  const engine = await api('POST', '/api/bots', { name: 'Viewer', provider: 'claude-code' })
  await api('PUT', `/api/bots/${engine.id}/superpowers/video-studio`, { on: true })
  fs.cpSync(path.join(workspace(bot), 'files/videos/hello'), path.join(workspace(engine), 'files/videos/hello'), { recursive: true })
  assert.match(await tool(engine, 'remotion_still', { project: 'files/videos/hello', composition: 'Wide', frames: [30, 90] }), /They are in the pictures that come with this answer\. \[2 pictures\]$/)
})

test('one bot can cut footage, compose it with a title and inspect the rendered file', { skip: boxProblem ?? (FFMPEG && REMOTION ? false : 'needs both video kits') }, async () => {
  const bot = await api('POST', '/api/bots', { name: 'Studio', provider: 'mock' })
  await api('PUT', `/api/bots/${bot.id}/superpowers/video-studio`, { on: true })
  const project = 'files/videos/combined'
  const clip = 'files/take.mp4'
  const output = `${project}/out/teaser.mp4`
  assert.match(await tool(bot, 'ffmpeg', {
    args: ['-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=2', '-ss', '0.5', '-t', '1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p'],
    output: clip,
  }), /^Made it\./)
  await tool(bot, 'video_new', { folder: project })
  assert.match(await tool(bot, 'video_import', { project, path: clip }), /staticFile\("take.mp4"\)/)
  const props = { clip: 'take.mp4', title: 'The first take' }
  const rendered = await tool(bot, 'video_render', { project, composition: 'Short', props, output, frames: [0, 14] })
  assert.match(rendered, /^Rendered .*teaser\.mp4: 1080×1920, 0:00\.5/)
  assert.match(await tool(bot, 'video_info', { path: output }), /Video: h264, 1080×1920, 30 fps/)
  assert.match(await tool(bot, 'look_at_video', { path: output, frames: 2 }), /2 frames of .*teaser\.mp4/)

  // Use the export as artwork in the wide version, this time writing straight into the project.
  assert.match(await tool(bot, 'ffmpeg', { args: ['-i', output, '-frames:v', '1'], output: `${project}/public/poster.jpg` }), /^Made it\./)
  const still = await tool(bot, 'remotion_still', { project, composition: 'Wide', props: { image: 'poster.jpg' }, frames: [149] })
  assert.match(still, /^Wide: 1920×1080, 30 fps, .*Wide-149\.jpg/)
})

test('new projects use the setting unless the request names another renderer', { skip: kitProblem('hyperframes') ?? false }, async () => {
  const bot = await api('POST', '/api/bots', { name: 'Director', provider: 'mock' })
  const route = `/api/bots/${bot.id}/superpowers/video-studio`
  await api('PUT', route, { on: true })
  const settings = `${route}/settings`
  const view = await api('GET', settings)
  assert.deepEqual(view.videoBackends, ['remotion', 'hyperframes'])
  assert.equal(view.settings.videoBackend, 'remotion')
  for (const patch of [{ videoBackend: 'unknown' }, { videoBackend: 'hyperframes', extra: true }]) {
    assert.equal((await call('PATCH', settings, patch)).status, 400)
  }
  assert.equal((await api('PATCH', settings, { videoBackend: 'hyperframes' })).settings.videoBackend, 'hyperframes')
  const id = await conversation(bot)
  await api('POST', `/api/threads/${id}/messages`, { text: '!system' })
  const prompt = (await settle(id)).findLast((d) => d.type === 'message' && d.role === 'assistant').text
  assert.match(prompt, /default to hyperframes/)
  assert.match(await tool(bot, 'video_new', { folder: 'files/one', backend: 'remotion' }), /^Made the project/)
  assert.match(await tool(bot, 'video_new', { folder: 'files/bad', backend: 'arbitrary' }), /Choose an available renderer/)
  assert.match(await tool(bot, 'video_new', { folder: 'files/two' }), /^Made the HyperFrames project/)
  assert.equal((await api('GET', settings)).settings.videoBackend, 'hyperframes')
  assert.ok(fs.existsSync(path.join(workspace(bot), 'files/two/index.html')))
  assert.match(await tool(bot, 'video_import', { project: 'files/two', path: 'files/one/plan.md' }), /Use public\/plan.md/)
  assert.match(await tool(bot, 'video_render', { project: 'files/two', props: { x: 1 } }), /For HyperFrames/)
  await api('PUT', route, { on: false })
  assert.equal((await api('GET', settings)).settings.videoBackend, 'remotion')
})

test('HyperFrames passes both WebRTC restrictions to the browser', { skip: process.platform === 'win32' }, () => {
  // Stand in for the producer and echo the browser arguments without downloading Chrome.
  const kit = fs.mkdtempSync(path.join(home, 'launch-'))
  const producer = path.join(kit, 'node_modules/@hyperframes/producer')
  fs.mkdirSync(path.join(producer, 'dist'), { recursive: true })
  fs.writeFileSync(path.join(producer, 'package.json'), '{"type":"module"}')
  fs.writeFileSync(path.join(producer, 'dist/index.js'), `
    import { spawn } from 'node:child_process'
    import { once } from 'node:events'
    export const createRenderJob = (job) => job
    export const executeRenderJob = () => once(spawn(process.env.PRODUCER_HEADLESS_SHELL_PATH, ['test'], { stdio: 'inherit' }), 'close')
  `)
  const job = path.join(kit, 'job.json')
  fs.writeFileSync(job, JSON.stringify({ kit, browser: '/bin/echo', ffmpeg: kit, out: kit }))
  const ran = spawnSync(process.execPath, ['src/video/hyperframes-render.mjs', job], { encoding: 'utf8', timeout: 30_000 })
  assert.equal(ran.status, 0, ran.stderr || ran.stdout)
  for (const prefix of ['force-', '']) assert.ok(ran.stdout.split(/\s+/).includes(`--${prefix}webrtc-ip-handling-policy=disable_non_proxied_udp`))
})

test('HyperFrames renders the HTML starter with local assets after switching the default', { skip: kitProblem('hyperframes') ?? (HYPERFRAMES ? false : 'needs HyperFrames') }, async () => {
  const bot = await api('POST', '/api/bots', { name: 'Animator', provider: 'mock' })
  const route = `/api/bots/${bot.id}/superpowers/video-studio`
  await api('PUT', route, { on: true })
  const project = 'files/html'
  await api('PATCH', `${route}/settings`, { videoBackend: 'hyperframes' })
  await tool(bot, 'video_new', { folder: project })
  await api('PATCH', `${route}/settings`, { videoBackend: 'remotion' })
  const pathToClip = 'files/sample.mp4'
  await tool(bot, 'ffmpeg', { args: ['-f', 'lavfi', '-i', 'testsrc2=s=160x90:d=1:r=30', '-c:v', 'libx264'], output: pathToClip })
  assert.match(await tool(bot, 'video_import', { project, path: pathToClip }), /Use public\/sample.mp4/)
  const html = path.join(workspace(bot), project, 'index.html')
  fs.mkdirSync(path.join(workspace(bot), project, 'src'))
  fs.writeFileSync(path.join(workspace(bot), project, 'src/index.js'), '// Local script in an HTML project')
  const clip = '<video id="take" class="clip" src="public/sample.mp4" data-start="0" data-duration="1" data-track-index="1" muted playsinline></video>'
  const source = fs.readFileSync(html, 'utf8').replace('1920', '480').replace('1080', '270').replace('duration="5"', 'duration="1"')
  fs.writeFileSync(html, source.replace('</main>', clip + '</main>'))
  assert.match(await tool(bot, 'video_render', { project, draft: true }), /^Rendered .* with HyperFrames/)
  const output = `${project}/out/video-draft.mp4`
  assert.match(await tool(bot, 'video_info', { path: output }), /Video: h264, 480×270, 30 fps/)
  assert.match(await tool(bot, 'look_at_video', { path: output, frames: 2 }), /2 frames/)
})

test('subtitle conversion preserves milliseconds, multiline text and plain text', async () => {
  const { timed, subtitles, parseCaptions } = await import('../src/video/captions.ts')
  const cues = timed([
    { start: 59.9998, end: 62.3, text: 'Fish & chips\n<3' },
    { start: 63, end: 65, text: '2 < 3 and 5 > 4\nLiteral <b> and &amp;' },
  ])
  assert.match(subtitles(cues, false), /Fish & chips\n<3/)
  assert.match(subtitles(cues, true), /Fish &amp; chips\n&lt;3/)
  for (const vtt of [false, true]) assert.deepEqual(parseCaptions(subtitles(cues, vtt)), cues)
  assert.equal(cues[0].start, 60)
  assert.throws(() => timed([...cues, ...cues]), /overlaps/)
  assert.throws(() => timed(cues, -65), /after the offset/)
  assert.throws(() => parseCaptions('1\nxyz --> 00:01.000\nHello'), /Invalid subtitle time/)
})

test('captions and production tools validate inputs before downloads', { skip: kitProblem('ffmpeg') ?? false }, async () => {
  const bot = await api('POST', '/api/bots', { name: 'Subtitles', provider: 'mock' })
  await api('PUT', `/api/bots/${bot.id}/superpowers/video-studio`, { on: true })
  const cues = [{ start: 0.1, end: 1.4, text: 'Welcome!' }]
  const output = 'files/captions.srt'
  assert.match(await tool(bot, 'video_captions', { cues, output }), /Saved 1 caption/)
  assert.match(await tool(bot, 'video_captions', { cues, output }), /already exists/)
  await tool(bot, 'video_captions', { path: output, offset: -0.1, output: 'files/subs.vtt' })
  assert.match(fs.readFileSync(path.join(workspace(bot), 'files/subs.vtt'), 'utf8'), /^WEBVTT\n\n00:00:00.000 --> 00:00:01.300/)
  assert.match(await tool(bot, 'video_voiceover', { text: 'Hello', voice: '__proto__', output: 'files/x.wav' }), /Choose a voice/)
  assert.match(await tool(bot, 'video_mix_audio', { voiceover: '../escape.wav', output: 'files/mix.wav' }), /Paths cannot contain/)
  assert.match(await tool(bot, 'video_mix_audio', { musicGain: '1;bad', output: 'files/mix.wav' }), /musicGain must be/)
})

test('a mix preserves dialogue timing and ignores a muted voiceover extending past the picture', { skip: boxProblem ?? (FFMPEG ? false : 'needs ffmpeg') }, async () => {
  const bot = await api('POST', '/api/bots', { name: 'Sound editor', provider: 'mock' })
  await api('PUT', `/api/bots/${bot.id}/superpowers/video-studio`, { on: true })
  const video = 'files/original.mp4'
  const output = 'files/mix.mp4'
  const args = ['-f', 'lavfi', '-i', 'color=blue:s=96x64:d=3', '-itsoffset', '1.25', '-f', 'lavfi', '-i', 'sine=f=500:d=1.5', '-c:v', 'libx264', '-c:a', 'aac']
  await tool(bot, 'ffmpeg', { args, output: video })
  assert.match(await tool(bot, 'video_mix_audio', { video, voiceover: video, voiceGain: 0, start: 10, output }), /^Mixed/)
  assert.match(await tool(bot, 'video_info', { path: output }), /Silent .*0:00\.0–0:01\.[23]/)
  const cues = [{ start: 0.1, end: 2, text: 'Fish & chips' }]
  assert.match(await tool(bot, 'video_captions', { video: output, cues, output: 'files/titles.mp4' }), /^Saved 1 caption/)
})

test('spoken lines yield synchronized captions and a mix with looping music', { skip: kitProblem('ffmpeg') ?? (VOICE ? false : 'needs speech engine') }, async () => {
  const bot = await api('POST', '/api/bots', { name: 'Narrator', provider: 'mock' })
  await api('PUT', `/api/bots/${bot.id}/superpowers/video-studio`, { on: true })
  const voiceover = 'files/voice.wav'
  const music = 'files/music.wav'
  const video = 'files/video.mp4'
  const captions = 'files/captions.srt'
  const text = 'Welcome.\nEnjoy the show.'
  assert.match(await tool(bot, 'video_voiceover', { text, output: voiceover, captions, speed: 1.1, pause: 0.25 }), /Saved 2 timed captions/)
  const { parseCaptions } = await import('../src/video/captions.ts')
  const lines = parseCaptions(fs.readFileSync(path.join(workspace(bot), captions), 'utf8'))
  assert.deepEqual(lines.map((l) => l.text), text.split('\n'))
  assert.ok(Math.abs(lines[1].start - lines[0].end - 0.25) < 0.002)
  await tool(bot, 'ffmpeg', { args: ['-f', 'lavfi', '-i', 'sine=frequency=250:duration=1'], output: music })
  await tool(bot, 'ffmpeg', { args: ['-f', 'lavfi', '-i', 'color=c=blue:s=480x270:d=5', '-c:v', 'libx264'], output: video })
  assert.match(await tool(bot, 'video_mix_audio', { voiceover, music, output: 'files/audio.wav' }), /^Mixed/)
  const output = 'files/mix.mp4'
  assert.match(await tool(bot, 'video_mix_audio', { video, voiceover, music, output, start: 5 }), /past the video/)
  assert.match(await tool(bot, 'video_mix_audio', { video, voiceover, music, output }), /^Mixed/)
  assert.match(await tool(bot, 'video_captions', { path: captions, video: output, output: 'files/final.mp4' }), /Saved 2 captions/)
  assert.match(await tool(bot, 'video_info', { path: 'files/final.mp4' }), /0:05.0[\s\S]*h264[\s\S]*aac, stereo, 48 kHz/)
})
