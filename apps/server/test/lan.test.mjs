// `openkumi lan on` and then `openkumi pair` at once, as the README has them, one after the other.
// A server moves to its new address a moment after the setting changes, and hangs up on everyone
// for it, also in the middle of an answer (startServer in src/http.ts). `lan` waits until it has
// moved, and an answer cut off is asked for again rather than taken for one (ask in src/cli.ts).
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-lan-'))
const servers = new Set()
after(() => {
  for (const server of servers) server.kill('SIGKILL')
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
})

/** A port nothing listens on right now, from the computer itself: no range of its own to share with other test files. */
const freePort = () =>
  new Promise((resolve) => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })

/** A data folder and ports of its own, for the `openkumi` command and a server. */
async function place() {
  const home = fs.mkdtempSync(path.join(root, 'home-'))
  const port = await freePort()
  const env = { ...process.env, OPENKUMI_HOME: home, OPENKUMI_PORT: String(port), OPENKUMI_HOOKS_PORT: String(await freePort()), OPENKUMI_VAULT_KEYS: path.join(home, 'keys'), OPENKUMI_MOCK: '1', OPENKUMI_RUNTIME: '', OPENKUMI_TELEMETRY: '0' }
  return { home, port, env }
}

/** The `openkumi` command, as run from the repository. Not spawnSync: a server in this process has to answer it meanwhile. */
function openkumi(env, ...args) {
  return new Promise((resolve) => {
    const run = spawn(process.execPath, ['src/cli.ts', ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] })
    let said = ''
    run.stdout.on('data', (d) => (said += d))
    run.stderr.on('data', (d) => (said += d))
    run.on('close', (code) => resolve({ code, said }))
  })
}

const CODE = /Pairing code: {2}[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}/

test('openkumi lan on, then openkumi pair at once: a code every time, and the server is at its new address once lan is done', async () => {
  const { home, port, env } = await place()
  const server = spawn(process.execPath, ['src/index.ts'], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  servers.add(server)
  let printed = ''
  server.stderr.on('data', (d) => (printed += d))
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => ((printed += d), /running at/.test(printed) && resolve()))
    server.on('exit', (code) => reject(new Error(`server exited with ${code}: ${printed}`)))
  })
  const [person] = JSON.parse(fs.readFileSync(path.join(home, 'people.json'), 'utf8'))
  const token = JSON.parse(fs.readFileSync(path.join(home, 'people', person.name, 'auth.json'), 'utf8')).accessToken
  const access = async () => (await fetch(`http://127.0.0.1:${port}/api/access`, { headers: { Authorization: `Bearer ${token}` } })).json()
  // Asked at its address on the home network, where the computer has one, as another computer would.
  const [network] = (await access()).addresses
  const fromNetwork = () => fetch(`http://${network}:${port}/api/hello`, { signal: AbortSignal.timeout(2000) })

  for (let round = 1; round <= 3; round++) {
    const on = await openkumi(env, 'lan', 'on')
    assert.equal(on.code, 0, on.said)
    const opened = await access()
    assert.deepEqual([opened.on, opened.moving], [true, false], `round ${round}: it has moved by the time lan on is done`)
    if (network) assert.equal((await fromNetwork()).status, 200, `round ${round}: another computer reaches it at once`)
    // What used to fail five times out of six: the server hung up on the answer pair was reading.
    const paired = await openkumi(env, 'pair')
    assert.equal(paired.code, 0, `round ${round}: ${paired.said}`)
    assert.match(paired.said, CODE)
    assert.doesNotMatch(paired.said, /Other computers cannot reach this one yet/)

    const off = await openkumi(env, 'lan', 'off')
    assert.equal(off.code, 0, off.said)
    const closed = await access()
    assert.deepEqual([closed.on, closed.moving], [false, false], `round ${round}: it has moved back by the time lan off is done`)
    if (network) await assert.rejects(fromNetwork(), `round ${round}: other computers are shut out at once`)
    const local = await openkumi(env, 'pair')
    assert.equal(local.code, 0, `round ${round}: ${local.said}`)
    assert.match(local.said, /Other computers cannot reach this one yet\. Let them with: openkumi lan on/)
  }
  server.kill('SIGTERM')
})

test('an answer cut off is asked for again, and a server that keeps hanging up is said to, not shown as a crash', async (t) => {
  const { port, env } = await place()
  // Stands in for a server that hangs up in the middle of its answer, as one does when it moves to another address.
  let cuts = 1
  const asked = []
  const fake = http.createServer((req, res) => {
    asked.push(req.url)
    const json = (body) => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))
    if (req.url === '/api/pairing') return json({ code: 'ABCD-EFGH-JKLM', expiresAt: Date.now() + 600_000 })
    if (req.url !== '/api/state') return res.writeHead(404).end()
    if (cuts-- <= 0) return json({ settings: { lan: false }, about: { lanForced: false } })
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.write('{"settings":{"la')
    setTimeout(() => res.socket.destroy(), 50)
  })
  await new Promise((resolve) => fake.listen(port, '127.0.0.1', resolve))
  t.after(() => (fake.closeAllConnections(), fake.close()))

  const paired = await openkumi(env, 'pair')
  assert.equal(paired.code, 0, paired.said)
  assert.match(paired.said, /Pairing code: {2}ABCD-EFGH-JKLM/)
  assert.match(paired.said, /Other computers cannot reach this one yet/, 'what it said the second time was read')
  assert.deepEqual(asked, ['/api/pairing', '/api/state', '/api/state'])

  cuts = Infinity
  const started = Date.now()
  const stuck = await openkumi(env, 'pair')
  assert.equal(stuck.code, 1, stuck.said)
  assert.match(stuck.said, /The OpenKumi server hung up before it had answered, and has not answered since\. See where it stands with “openkumi status”\./)
  assert.doesNotMatch(stuck.said, /TypeError|Pairing code|\n\s+at /, 'no stack trace, and no code without the rest')
  assert.ok(Date.now() - started < 15_000, 'it gives up after a few seconds')

  // Nothing listening is no server, said as before, after a moment's wait for one between two addresses.
  await new Promise((resolve) => (fake.closeAllConnections(), fake.close(resolve)))
  const none = await openkumi(env, 'pair')
  assert.equal(none.code, 1)
  assert.match(none.said, new RegExp(`The OpenKumi server is not running here \\(port ${port}\\)`))
})
