// What was sent from the phone and has not arrived yet (src/outbox.ts), against a real server over a
// connection that can be cut: it goes once the server can be reached, once, in order, also after
// the app was closed. Each start of the app is the scenario (outbox.ts) in a process of its own.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'

const SERVER = path.resolve(import.meta.dirname, '../../../apps/server')
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-outbox-'))
const home = path.join(out, 'home')
const bundle = path.join(out, 'scenario.mjs')
const freePort = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = s.address()
    s.close(() => resolve(port))
  })
})
let server
let port

before(async () => {
  fs.mkdirSync(home)
  port = await freePort()
  const env = { ...process.env, OPENKUMI_HOME: home, OPENKUMI_PORT: String(port), OPENKUMI_HOOKS_PORT: String(await freePort()), OPENKUMI_MOCK: '1', OPENKUMI_VAULT_KEYS: path.join(out, 'keys') }
  server = spawn(process.execPath, ['src/index.ts'], { cwd: SERVER, env, stdio: ['ignore', 'pipe', 'inherit'] })
  const started = new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => String(d).includes('running at') && resolve())
    server.on('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
  await Promise.all([started, build({ entryPoints: [path.join(import.meta.dirname, 'outbox.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning' })])
})
after(() => {
  server?.kill('SIGKILL')
  fs.rmSync(out, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
})

/** One start of the app, which keeps what it has in `dir`. */
async function run(scenario, dir = scenario) {
  const folder = path.join(out, dir)
  fs.mkdirSync(folder, { recursive: true })
  const child = spawn(process.execPath, [bundle, scenario, home, String(port), folder], { stdio: ['ignore', 'inherit', 'pipe'] })
  let errors = ''
  child.stderr.on('data', (d) => (errors += d))
  const code = await new Promise((resolve) => child.on('exit', resolve))
  assert.equal(code, 0, errors)
}

// Each has a bot of its own, so they run side by side.
test('outbox', { concurrency: 4 }, async (t) => {
  await Promise.all([
    t.test('messages written out of reach go together once the computer is back, and are shown until the conversation has them', () => run('away')),
    t.test('one with a photo that got there unanswered is asked after by its name, its photo gone from everywhere by then', async () => {
      await run('unanswered', 'unanswered')
      await run('asking', 'unanswered')
    }),
    t.test('an older server is looked through for it to the end, and what it was sent before is not taken for it', () => run('looked')),
    t.test('a photo the server could not take just then waits, with what was written after it', () => run('trouble')),
    t.test('one changed after it may have got there is a message of its own, and a file it cannot take stays with its owner', () => run('rewritten')),
    t.test('they are kept when the app is closed, photos too, and go at its next start', async () => {
      await run('closing', 'closed')
      await run('reopened', 'closed')
    }),
    t.test('one whose answer got lost is there once', () => run('lost')),
    t.test('the same with a server from before it took them together', () => run('older')),
    t.test('one can be changed or deleted before it goes, and the ones after it wait meanwhile', () => run('change')),
    t.test('what the computer says no to stays, says why, and can go to another bot', () => run('refused')),
    t.test('with ten waiting for the bot the rest go as it reads; with its model gone, they wait', () => run('full')),
    t.test('in a channel: the files go to the channel, the mentions set a bot to work', () => run('channel')),
    t.test('a message handed in by another app keeps its name, and is there once', () => run('handed')),
  ])
})
