// OpenKumi Connect on a computer (src/connect/): registering it with a code, with no account
// signed in on it; the part that keeps in touch with the service and carries out the little the
// service can ask; and a device getting in by signing in, which each person's own server decides.
// The service is a stand-in on this computer (fixtures/connect-service.mjs), which checks every
// signature as the real one does.
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { after, before, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { startConnect } from './fixtures/connect-service.mjs'

const PORT = 7000 + Math.floor(Math.random() * 40) * 10
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-connect-'))
const plain = { ...process.env, OPENKUMI_HOME: home, OPENKUMI_PORT: String(PORT), OPENKUMI_HOOKS_PORT: String(PORT + 5), OPENKUMI_MOCK: '1', OPENKUMI_RUNTIME: '', OPENKUMI_COMPUTER_NAME: 'Mac mini', OPENKUMI_NAME: 'juan', OPENKUMI_LAN: '' }
delete plain.OPENKUMI_CONNECT_URL
let service
/** What everything here is started with once the setting names the service. */
let env

const running = new Set()
/** The processes of servers the first person's server started itself, for people the service asked for. */
const started = new Set()
before(async () => {
  service = await startConnect()
  env = { ...plain, OPENKUMI_CONNECT_URL: service.address }
})
/** Whether a process is still there. */
const alive = (pid) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
/** Resolves once every process of `all` has gone, or after `ms` at most. */
const allGone = (all, ms) => Promise.race([Promise.all(all.map((one) => new Promise((resolve) => (one.exitCode !== null || one.signalCode !== null ? resolve() : one.once('exit', resolve))))), new Promise((resolve) => setTimeout(resolve, ms))])
/** Closes a stand-in server, and resolves once it has closed (at once when it had already). */
const closed = (server) => new Promise((resolve) => (server.closeAllConnections(), server.close(() => resolve())))
after(async () => {
  // Nothing of this is left running when the file ends: each is waited for, the ones that had to be killed too.
  const all = [...running]
  for (const server of all) server.kill('SIGTERM')
  await allGone(all, 8000)
  for (const server of all) server.kill('SIGKILL')
  await allGone(all, 5000)
  for (const pid of started) {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // Stopped with the server that started it.
    }
  }
  for (const end = Date.now() + 5000; Date.now() < end && [...started].some(alive); ) await new Promise((resolve) => setTimeout(resolve, 50))
  await service.close()
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
})

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
/** Waits until `fn` gives something, and gives it; fails saying `what` when it does not in time. */
async function until(fn, what, ms = 20_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
    const got = await fn()
    if (got) return got
  }
  assert.fail(`Waited ${ms / 1000} s for ${what}`)
}

/** The `openkumi` command, as run from the repository. Not waited for with everything else stopped: the stand-in service is part of this process. */
function openkumi(surroundings, ...args) {
  const ran = spawn(process.execPath, ['src/cli.ts', ...args], { env: surroundings, stdio: ['ignore', 'pipe', 'pipe'] })
  let said = ''
  ran.stdout.on('data', (d) => (said += d))
  ran.stderr.on('data', (d) => (said += d))
  return new Promise((resolve) => ran.on('exit', (code) => resolve({ code, said })))
}
const folder = (who, ...parts) => path.join(home, 'people', who, ...parts)
const listed = () => JSON.parse(fs.readFileSync(path.join(home, 'people.json'), 'utf8'))
const kept = () => JSON.parse(fs.readFileSync(path.join(home, 'connect.json'), 'utf8'))
/** Changes what the computer keeps, under the lock the servers here take (kept.ts: a folder with its holder's file in it, put in its place in one step), so that none of them writes over it. */
async function changeKept(change) {
  const lock = path.join(home, 'connect.json.lock')
  const beside = `${lock}.the-test`
  fs.mkdirSync(beside, { recursive: true })
  await until(() => {
    fs.writeFileSync(path.join(beside, 'the-test'), '')
    try {
      fs.renameSync(beside, lock)
      return true
    } catch {
      return false
    }
  }, 'what the computer keeps to be free to change')
  try {
    fs.writeFileSync(path.join(home, 'connect.json'), JSON.stringify(change(kept()), null, 2) + '\n', { mode: 0o600 })
  } finally {
    fs.rmSync(path.join(lock, 'the-test'))
    fs.rmdirSync(lock)
  }
}
const codeOf = (who) => JSON.parse(fs.readFileSync(folder(who, 'auth.json'), 'utf8')).accessToken
const call = async (port, method, url, body, key) => {
  const res = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  return { status: res.status, ...(await res.json().catch(() => ({}))) }
}

/** Starts the first person's server: the one of this file's computer, or of another that is kept in `where` and answers at `port`. */
async function start(surroundings, where = home, port = PORT) {
  const server = spawn(process.execPath, ['src/index.ts'], { env: surroundings, stdio: ['ignore', 'pipe', 'pipe'] })
  const exited = new Promise((resolve) => server.on('exit', resolve))
  running.add(server)
  void exited.then(() => running.delete(server))
  let printed = ''
  server.stderr.on('data', (d) => (printed += d))
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => {
      printed += d
      if (/running at http:\/\/127\.0\.0\.1:\d+/.test(printed)) resolve()
    })
    exited.then((code) => reject(new Error(`server exited with ${code}: ${printed}`)))
  })
  const me = JSON.parse(fs.readFileSync(path.join(where, 'people.json'), 'utf8'))[0].name
  const code = () => JSON.parse(fs.readFileSync(path.join(where, 'people', me, 'auth.json'), 'utf8')).accessToken
  const api = (method, url, body, key = code()) => call(port, method, url, body, key)
  return { api, me, exited, printed: () => printed, stop: () => (server.kill('SIGTERM'), exited) }
}

/** The computer as the stand-in knows it, once it has been told of it `times` times or more. */
const reported = (computer, times = 1) => until(() => (computer.reports ?? 0) >= times && computer.report, 'the computer to report')
/** Asks the computer for something, as the service does, and gives what it answered. */
async function ask(server, computer, command) {
  const id = service.ask(computer, command)
  // The computer asks every few seconds; told to look now, it does.
  await server.api('POST', '/api/connect/wake')
  return until(() => computer.answers.find((a) => a.id === id), `an answer to ${command.kind}`, 60_000)
}

test('with no setting that names the service, nothing of Connect is there', async () => {
  const help = await openkumi(plain, 'help')
  assert.doesNotMatch(help.said, /connect/i, 'no command in the help')
  const asked = await openkumi(plain, 'connect', 'status')
  assert.equal(asked.code, 1)
  assert.match(asked.said, /“connect” is not something openkumi does/)
  assert.doesNotMatch(asked.said, /connect register/)

  const server = await start(plain)
  const state = await server.api('GET', '/api/state')
  assert.equal(state.about.connect, undefined, 'the app is not told of a page to show')
  assert.equal((await server.api('GET', '/api/connect')).status, 404)
  assert.equal((await server.api('POST', '/api/connect/registration', { claims: null })).status, 404)
  assert.equal((await server.api('POST', '/api/connect/wake')).status, 404)
  // The doors a device signs in at are not there either: what is asked there is asked for a key, like anything else.
  assert.equal((await call(PORT, 'POST', '/api/connect/hello', { nonce: crypto.randomBytes(16).toString('base64url') })).status, 401)
  assert.equal((await call(PORT, 'POST', '/api/connect/sign-in', { token: 'x', name: 'A phone' })).status, 401)
  await server.stop()
  assert.equal(fs.existsSync(path.join(home, 'connect.json')), false)
  assert.deepEqual(service.calls, [], 'and nothing was asked of any service')
})

/** The apps' own code for signing in (packages/client/src/connect.ts), as a device runs it. */
let apps
async function clientCode() {
  const bundle = path.join(home, 'connect-client.mjs')
  if (!apps) await build({ entryPoints: [path.join(import.meta.dirname, '../../../packages/client/src/connect.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning' })
  return (apps ??= await import(bundle))
}

test('what a computer keeps is changed by one program at a time, also when several find a lock that was left behind', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-connect-lock-'))
  try {
    const file = path.join(base, 'connect.json')
    fs.writeFileSync(file, JSON.stringify({ service: 'https://connect.example', key: { public: 'a', private: 'b' }, web: 'https://connect.example', poll: 30, auth: { issuer: 'https://id.example/', audience: 'x', appClientId: 'y', webClientId: 'z' }, state: 'registered', touchedAt: 0 }))
    // Left by a program that stopped while it held the lock, a minute ago: every one of them finds it, at the same moment.
    const left = path.join(`${file}.lock`, '999-left')
    fs.mkdirSync(path.dirname(left))
    fs.writeFileSync(left, '')
    const aMinuteAgo = new Date(Date.now() - 60_000)
    fs.utimesSync(left, aMinuteAgo, aMinuteAgo)
    // The first start in a folder moves what lay loose in it into the first person's folder (config.ts). What belongs to Connect stays where it is, a lock included: it is not moved from under whoever holds it.
    const first = spawnSync(process.execPath, ['--input-type=module', '-e', `await import('./src/connect/kept.ts')`], { env: { ...plain, OPENKUMI_HOME: base }, encoding: 'utf8' })
    assert.equal(first.status, 0, first.stderr)
    assert.ok(fs.existsSync(left) && fs.existsSync(path.join(base, 'people.json')), 'the folder is set up, and the lock is where it was')
    // Each adds one, many times over. One that waited its five seconds for the lock tries again: nothing is lost by that either.
    const adding = `
      const { keep } = await import('./src/connect/kept.ts')
      for (let n = 0; n < 150; n++) {
        for (;;) {
          try {
            keep((now) => ({ ...now, touchedAt: now.touchedAt + 1 }))
            break
          } catch (e) {
            if (!/being changed/.test(e.message)) throw e
          }
        }
      }`
    const programs = Array.from({ length: 6 }, () => {
      const program = spawn(process.execPath, ['--input-type=module', '-e', adding], { env: { ...plain, OPENKUMI_HOME: base }, stdio: ['ignore', 'ignore', 'pipe'] })
      let said = ''
      program.stderr.on('data', (d) => (said += d))
      return new Promise((resolve) => program.on('exit', (code) => resolve({ code, said })))
    })
    for (const ended of await Promise.all(programs)) assert.equal(ended.code, 0, ended.said)
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).touchedAt, 6 * 150, 'every change counts: no two were made at once')
    assert.deepEqual(fs.readdirSync(base).filter((name) => name.startsWith('connect.json.')), [], 'and no lock is left, nor anything one was made from')
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('a device and a computer work out the same thing from a sign-in’s key: the example the protocol gives', async () => {
  const example = {
    seed: '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f',
    key: 'A6EHv_POEL4dcN0Y50vAmWfk1jCbpQ1fHdyGZBJVMbg',
    nonce: 'Vkdap1RjR0wChd9dvyvKtz2mUTWIOem3dIGy6rEHcIw',
    computer: 'Kay64UG8yvCyLhqU000LxzYeUm0L_hLIl5S8kyKWbdc',
    value: 'QEFCQ0RFRkdISUpLTE1OT1BRUlNUVVZXWFlaW1xdXl8',
    proof: '5bVcb4cP1QfKy_RLD86MbFXi0e_lvBk7v8k7bkoTFukXrB0HRyPMmeR1rdk_W07XXiV61s2uK6XFPiaY6HQEDg',
  }
  // The device's side.
  const device = await clientCode()
  const key = device.deviceKey(Uint8Array.from(Buffer.from(example.seed, 'hex')))
  assert.equal(key.public, example.key)
  assert.equal(device.nonceFor(key.public), example.nonce)
  assert.equal(device.proofFor(key, example.computer, example.value), example.proof)
  // The computer's side.
  const computer = await import('../src/connect/device.ts')
  const shown = computer.keyOf(example.key)
  assert.equal(computer.nonceFor(shown), example.nonce)
  assert.equal(computer.proofHolds(shown, example.computer, example.value, example.proof), true)
  // For another computer, for another value, or by another key, it does not hold.
  assert.equal(computer.proofHolds(shown, example.key, example.value, example.proof), false)
  assert.equal(computer.proofHolds(shown, example.computer, example.nonce, example.proof), false)
  assert.equal(computer.proofHolds(computer.keyOf(example.computer), example.computer, example.value, example.proof), false)
  assert.equal(computer.keyOf('not-a-key'), null)
})

test('a computer registers with a code typed on the web page, keeps in touch, does what the service may ask, and lets a device in that signed in', async (t) => {
  const juan = { sub: 'auth0|juan', email: 'juan@martinez.example' }
  const ana = { sub: 'auth0|ana', email: 'ana@estudio.example' }
  let server = await start(env)
  const { me } = server
  assert.equal((await server.api('GET', '/api/state')).about.connect, true)
  assert.deepEqual(await server.api('GET', '/api/connect'), { status: 200, state: 'unregistered' })
  assert.match((await openkumi(env, 'help')).said, /openkumi connect register/)

  // ---- registering, in a terminal: who is registering is asked first, then a code is shown
  const command = spawn(process.execPath, ['src/cli.ts', 'connect', 'register'], { env, stdio: ['pipe', 'pipe', 'pipe'] })
  let said = ''
  command.stdout.on('data', (d) => (said += d))
  command.stderr.on('data', (d) => (said += d))
  const ended = new Promise((resolve) => command.on('exit', resolve))
  // Stopped with everything else, should this end before it does.
  running.add(command)
  void ended.then(() => running.delete(command))
  await until(() => /Which person here is the one registering\?/.test(said), 'the question who is registering')
  assert.match(said, new RegExp(`1\\) ${me}\\n\\s+2\\) nobody here`))
  command.stdin.write('1\n')
  const code = (await until(() => /\n\s+([A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4})\s/.exec(said), 'the code'))[1]
  assert.match(said, new RegExp(`sign in at\\s+${service.address}`))
  const asking = service.registrations.values().next().value
  assert.deepEqual(asking.info, { name: 'Mac mini', platform: process.platform, version: asking.info.version, people: [{ name: me, display: 'Juan' }], claims: me }, 'what the admin is shown before saying yes')
  assert.equal((await server.api('GET', '/api/connect')).code, code, 'the app at this computer shows the same code')

  // The service says the code was typed by someone else than the identity provider signed: the computer shows whom the provider signed.
  const computer = service.approve(code, juan)
  service.registrations.values().next().value.approvedBy.email = 'someone-else@example.com'
  await until(() => /typed the code\. Tie/.test(said), 'the question whether that account is this person')
  assert.match(said, new RegExp(`${juan.email} typed the code\\. Tie ${me}’s bots here to this account\\?`))
  assert.doesNotMatch(said, /someone-else/)
  assert.equal(fs.existsSync(folder(me, 'account.json')), false, 'nobody is tied before the yes at the computer')
  // The yes is to one question. An answer to another, from a window that still shows the one before, ties nobody.
  const question = (await server.api('GET', '/api/connect')).claim
  assert.deepEqual([question.person, question.email, typeof question.id], [me, juan.email, 'string'])
  const stale = await server.api('POST', '/api/connect/claim', { yes: true, id: 'the-question-before' })
  assert.equal(stale.status, 409, JSON.stringify(stale))
  assert.equal((await server.api('POST', '/api/connect/claim', { yes: true })).status, 409)
  assert.equal(fs.existsSync(folder(me, 'account.json')), false, 'and the question is still there to answer')
  command.stdin.write('y\n')
  assert.equal(await ended, 0, said)
  assert.match(said, /This computer is “Mac mini” in Casa Martinez, added by juan@martinez\.example/)
  assert.match(said, /No account is signed in on this computer/)
  const tied = JSON.parse(fs.readFileSync(folder(me, 'account.json'), 'utf8'))
  assert.deepEqual([tied.issuer, tied.sub, tied.email], [service.issuer, juan.sub, juan.email])

  // ---- what the computer keeps: a key of its own and what the service said of signing in. No account's token, ever.
  const mine = kept()
  assert.deepEqual(Object.keys(mine).sort(), ['auth', 'by', 'computer', 'group', 'key', 'known', 'poll', 'registeredAt', 'service', 'state', 'touchedAt', 'web'].filter((k) => k in mine).sort())
  assert.equal(mine.state, 'registered')
  assert.equal(mine.key.public, computer.key)
  assert.deepEqual(mine.auth, { issuer: service.issuer, audience: service.audience, appClientId: service.appClientId, webClientId: service.webClientId })
  assert.doesNotMatch(JSON.stringify(mine), /eyJ/, 'no token is kept')
  assert.equal(fs.statSync(path.join(home, 'connect.json')).mode & 0o777, 0o600, 'only its own account reads the key')

  // ---- the service is told who has bots here, and nothing else
  let report = await until(async () => (await reported(computer)).people[0].account && computer.report, 'a report with the account')
  assert.deepEqual(Object.keys(report).sort(), ['addresses', 'people', 'platform', 'version'])
  assert.deepEqual(report.people, [{ name: me, display: 'Juan', port: PORT, state: 'active', account: { sub: juan.sub }, devices: [] }])
  assert.ok(report.addresses.every((a) => /^\d+\.\d+\.\d+\.\d+$/.test(a)), 'addresses without ports')
  assert.deepEqual(service.refused, [], 'every call was signed right')
  const status = await openkumi(env, 'connect', 'status')
  assert.match(status.said, /This computer is “Mac mini” in Casa Martinez/)
  assert.match(status.said, new RegExp(`${me}\\s+signs in as ${juan.email}`))

  // A device paired with a code is told of, as one that got in with a code.
  const { code: pairing } = await server.api('POST', '/api/pairing')
  assert.ok(pairing)
  const plainCode = pairing.replace(/-/g, '')
  const nonce = crypto.randomBytes(16).toString('hex')
  const begun = await call(PORT, 'POST', '/api/pair/begin', { nonce })
  const paired = await call(PORT, 'POST', '/api/pair/finish', { nonce, serverNonce: begun.nonce, proof: crypto.createHmac('sha256', plainCode).update(`computer:${nonce}:${begun.nonce}`).digest('hex'), name: 'Juan’s laptop' })
  assert.equal(paired.status, 200)
  report = await until(() => computer.report.people[0].devices.length && computer.report, 'the device in a report')
  assert.deepEqual(report.people[0].devices.map((d) => [d.id, d.name, d.via]), [[paired.id, 'Juan’s laptop', 'code']])

  // ---- an empty person for an account. The first answer never arrives, so the service asks again: she is made once, and not found "in use" by her own making.
  service.loseAnswers = 1
  const making = { kind: 'create-person', name: 'ana-garcia', display: 'Ana García', account: ana }
  const made = await ask(server, computer, making)
  assert.deepEqual([made.ok, made.error], [true, undefined], JSON.stringify(made))
  assert.equal(service.loseAnswers, 0, 'the answer was lost once')
  const anaHere = listed().find((p) => p.name === 'ana-garcia')
  assert.equal(anaHere.display, 'Ana García')
  assert.equal(listed().filter((p) => p.name === 'ana-garcia').length, 1)
  const hersTied = JSON.parse(fs.readFileSync(folder('ana-garcia', 'account.json'), 'utf8'))
  assert.deepEqual([hersTied.issuer, hersTied.sub, hersTied.made], [service.issuer, ana.sub, made.id], 'tied to the account from the start, by the command that made her')
  assert.deepEqual(kept().done.map((d) => d.id), [made.id], 'what was done is noted')
  // The note of it lost too (the server stopped before writing it): the same command asked again goes on from the folder it made. Any other command for that name finds it in use.
  await changeKept((now) => ({ ...now, done: [] }))
  computer.answers = computer.answers.filter((a) => a.id !== made.id)
  service.ask(computer, making, made.id)
  await server.api('POST', '/api/connect/wake')
  assert.equal((await until(() => computer.answers.find((a) => a.id === made.id), 'the same command to be answered again', 60_000)).ok, true)
  assert.equal(listed().filter((p) => p.name === 'ana-garcia').length, 1)
  assert.equal((await ask(server, computer, making)).error, 'name-in-use', 'the same asked as another command')
  const hers = await until(async () => (await fetch(`http://localhost:${anaHere.port}/api/hello`).then((r) => r.json()).catch(() => null)), 'her server to answer')
  started.add(hers.pid)
  report = await until(() => computer.report.people.length === 2 && computer.report, 'her in a report')
  assert.deepEqual(report.people[1], { name: 'ana-garcia', display: 'Ana García', port: anaHere.port, state: 'active', account: { sub: ana.sub }, devices: [] })
  // Only ever an empty person: a name that has a folder here is refused, whoever left it.
  assert.equal((await ask(server, computer, { kind: 'create-person', name: 'ana-garcia', display: 'Ana', account: juan })).error, 'name-in-use')
  fs.mkdirSync(folder('marco', 'bots'), { recursive: true })
  assert.equal((await ask(server, computer, { kind: 'create-person', name: 'marco', display: 'Marco', account: ana })).error, 'name-in-use')
  assert.equal(fs.existsSync(folder('marco', 'account.json')), false, 'a folder that was there is not handed to an account')
  // A folder left by a local person reopens only at the computer.
  assert.equal((await ask(server, computer, { kind: 'restore-person', name: 'marco', account: { sub: ana.sub } })).error, 'not-the-same-account')
  assert.equal((await ask(server, computer, { kind: 'restore-person', name: 'nobody', account: { sub: ana.sub } })).error, 'no-such-person')
  assert.equal((await ask(server, computer, { kind: 'make-pairing-code', person: me })).error, 'unknown-command', 'the service has no way to a pairing code')
  // What could not be done is answered the same when it is asked again, its answer lost: it is not tried a second time, when it might go another way.
  fs.mkdirSync(folder('pia', 'bots'), { recursive: true })
  service.loseAnswers = 1
  const refusing = { kind: 'create-person', name: 'pia', display: 'Pia', account: ana }
  const refused = await ask(server, computer, refusing)
  assert.deepEqual([refused.error, service.loseAnswers], ['name-in-use', 0], 'the answer was lost once, and given again')
  assert.equal(kept().done.find((d) => d.id === refused.id).error, 'name-in-use', 'why not is noted with it')
  // The folder gone meanwhile: carried out now, the same command would make her.
  fs.rmSync(folder('pia'), { recursive: true })
  computer.answers = computer.answers.filter((a) => a.id !== refused.id)
  service.ask(computer, refusing, refused.id)
  await server.api('POST', '/api/connect/wake')
  assert.equal((await until(() => computer.answers.find((a) => a.id === refused.id), 'the same answer again', 60_000)).error, 'name-in-use')
  assert.deepEqual([listed().some((p) => p.name === 'pia'), fs.existsSync(folder('pia'))], [false, false], 'and nobody was made')

  // ---- a device signs in: the computer shows who it is first, then checks the sign-in itself
  const at = `http://127.0.0.1:${anaHere.port}`
  const made1 = crypto.randomBytes(24).toString('base64url')
  const shown = await fetch(`${at}/api/connect/hello`, { method: 'POST', body: JSON.stringify({ nonce: made1 }) }).then((r) => r.json())
  assert.equal(shown.key, computer.key)
  assert.equal(shown.person, 'ana-garcia')
  assert.ok(crypto.verify(null, Buffer.from(['openkumi-connect:v1:device', made1, shown.server, 'ana-garcia'].join('\n')), crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: computer.key }, format: 'jwk' }), Buffer.from(shown.signature, 'base64url')), 'signed with the key the service knows the computer by')
  assert.match(shown.value, /^[\w-]{22,}$/, 'with a value of its own, for the device’s answer')
  // A device that signed in: a key of its own, made for that sign-in, and the ID token that names it.
  const nonceOf = (key) => crypto.createHash('sha256').update(Buffer.from(key, 'base64url')).digest('base64url')
  const deviceOf = (account, more = {}) => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519')
    const key = publicKey.export({ format: 'jwk' }).x
    return { key, privateKey, nonce: nonceOf(key), token: service.idToken(account, nonceOf(key), more) }
  }
  const hello = (port) => call(port, 'POST', '/api/connect/hello', { nonce: crypto.randomBytes(24).toString('base64url') })
  const proofOf = (device, computerKey, value) => crypto.sign(null, Buffer.from(['openkumi-connect:v1:device', computerKey, value].join('\n')), device.privateKey).toString('base64url')
  /** What a device shows: its token, its key, and its signature over the computer's key and the value the computer just made up. */
  const shownBy = (device, said) => ({ token: device.token, device: device.key, proof: proofOf(device, said.key, said.value), value: said.value, name: 'Ana’s iPhone' })
  const signIn = async (device, port = anaHere.port, change = (all) => all) => call(port, 'POST', '/api/connect/sign-in', change(shownBy(device, await hello(port))))
  const before = service.calls.length
  const anasPhone = deviceOf(ana)
  const another = deviceOf(ana)
  // Not her account, forged, or run out: nobody gets in.
  assert.equal((await signIn(deviceOf(juan))).status, 403)
  assert.equal((await signIn(deviceOf(ana, { forged: true }))).status, 401)
  assert.equal((await signIn(deviceOf(ana, { expiresIn: -120 }))).status, 401)
  // Made for something else: what the service takes is not taken here, nor what its web page was given, nor a token for the apps and more.
  assert.equal((await signIn({ ...anasPhone, token: service.accessToken(ana, { nonce: anasPhone.nonce }) })).status, 401)
  assert.equal((await signIn({ ...anasPhone, token: service.token({ sub: ana.sub, aud: service.webClientId, nonce: anasPhone.nonce }) })).status, 401)
  assert.equal((await signIn({ ...anasPhone, token: service.token({ sub: ana.sub, aud: [service.appClientId, service.audience], nonce: anasPhone.nonce }) })).status, 401)
  assert.equal((await signIn({ ...anasPhone, token: service.idToken(ana, anasPhone.nonce, { azp: service.webClientId }) })).status, 401)
  // Her sign-in, shown by something that does not hold the key it names: with another key, with no key named in it, or signed by another.
  assert.equal((await signIn({ ...another, token: anasPhone.token })).status, 401)
  assert.equal((await signIn({ ...anasPhone, token: service.idToken(ana) })).status, 401)
  assert.equal((await signIn({ ...anasPhone, privateKey: another.privateKey })).status, 401)
  // Signed for another computer, or for a value this server never made up.
  assert.equal((await signIn(anasPhone, anaHere.port, (all) => ({ ...all, proof: proofOf(anasPhone, another.key, all.value) }))).status, 401)
  const madeUp = crypto.randomBytes(40).toString('base64url')
  assert.equal((await signIn(anasPhone, anaHere.port, (all) => ({ ...all, value: madeUp, proof: proofOf(anasPhone, computer.key, madeUp) }))).status, 401)
  assert.equal((await signIn(anasPhone, anaHere.port, (all) => ({ ...all, token: 'not a token' }))).status, 400)
  assert.equal((await signIn(anasPhone, anaHere.port, (all) => ({ ...all, device: 'not a key' }))).status, 400)
  // Her own sign-in at someone else's server here opens nothing there.
  assert.equal((await signIn(anasPhone, PORT)).status, 403)
  let sent
  const phone = await signIn(anasPhone, anaHere.port, (all) => (sent = all))
  assert.equal(phone.status, 200, JSON.stringify(phone))
  // What to call this server comes with the key, as it does with a pairing: whose it is, by their folder's name, where several people have one here.
  assert.deepEqual([phone.server, phone.person, phone.name], [shown.server, 'ana-garcia', 'Ana Garcia on Mac mini'])
  // What got her in does so once: shown again as it was, it opens nothing.
  assert.equal((await call(anaHere.port, 'POST', '/api/connect/sign-in', sent)).status, 401)
  assert.equal(service.calls.length, before, 'the service was asked nothing about any of these')
  // From here on it is a paired device like any other, and never this computer itself: it cannot let another device in.
  assert.equal((await call(anaHere.port, 'GET', '/api/state', undefined, phone.key)).status, 200)
  assert.equal((await call(anaHere.port, 'POST', '/api/pairing', undefined, phone.key)).status, 403)
  assert.equal((await call(anaHere.port, 'POST', '/api/connect/registration', { claims: null }, phone.key)).status, 403)
  const devices = (await call(anaHere.port, 'GET', '/api/access', undefined, codeOf('ana-garcia'))).computers
  assert.deepEqual(devices.map((d) => [d.id, d.name, d.via]), [[phone.id, 'Ana’s iPhone', 'sign-in']])
  report = await until(() => computer.report.people[1].devices.length && computer.report, 'her phone in a report')
  assert.deepEqual(report.people[1].devices.map((d) => [d.id, d.via]), [[phone.id, 'sign-in']])
  assert.doesNotMatch(JSON.stringify(report), new RegExp(phone.key), 'a device’s key is never told')

  // ---- the same with the apps' own code (packages/client/src/connect.ts): sign in at the provider, ask where the bots are, get in
  const device = await clientCode()
  const random = (n) => crypto.randomBytes(n)
  const found = await device.findService(service.address)
  assert.deepEqual([found.web, found.issuer, found.clientId], [service.address, service.issuer, service.appClientId])
  // The browser is sent to the provider, which sends it back with something only this device can exchange.
  const signInAs = async (account) => {
    service.account = account
    const redirect = 'http://127.0.0.1:49999/callback'
    const request = device.signInRequest(found, redirect, random)
    const back = new URL((await fetch(request.url, { redirect: 'manual' })).headers.get('location'))
    assert.equal(back.searchParams.get('state'), request.state)
    assert.equal(new URL(request.url).searchParams.get('nonce'), device.nonceFor(request.key.public), 'the sign-in is asked to name this device’s key')
    await assert.rejects(device.signedIn(found, { code: back.searchParams.get('code'), verifier: 'not-the-one-it-was-asked-with', redirect, key: request.key }), /did not finish/, 'what came back is of no use to anything else')
    // A sign-in that names another key than this device's is not taken up: no computer would take it from this device.
    const other = new URL((await fetch(request.url, { redirect: 'manual' })).headers.get('location'))
    await assert.rejects(device.signedIn(found, { code: other.searchParams.get('code'), verifier: request.verifier, redirect, key: device.deviceKey(random(32)) }), /did not finish/)
    const again = new URL((await fetch(request.url, { redirect: 'manual' })).headers.get('location'))
    return device.signedIn(found, { code: again.searchParams.get('code'), verifier: request.verifier, redirect, key: request.key })
  }
  const anas = await signInAs(ana)
  assert.equal(anas.email, ana.email)
  assert.ok(anas.refresh, 'with what renews it, for a computer that is not reachable yet')
  assert.ok(anas.expires > Date.now() + 9 * 60 * 60_000 && device.goodUntil(anas, Date.now()) === anas.expires, 'and it knows until when it gets in anywhere')
  assert.notEqual(anas.id, anas.access)
  // The service only says where to look: each person tied to this account, on any computer.
  service.addresses = ['127.0.0.1']
  const places = await device.whereBotsAre(found, anas)
  assert.deepEqual(places, [{ computer: { id: computer.id, name: 'Mac mini', key: computer.key }, group: { id: 'grp_1', name: 'Casa Martinez' }, person: { name: 'ana-garcia', display: 'Ana García', port: anaHere.port }, addresses: ['127.0.0.1'] }])
  assert.equal(device.placeName(places[0]), 'Ana García on Mac mini')
  const laptop = await device.getIn(places[0], anas, 'Ana’s laptop', random)
  assert.deepEqual([laptop.url, laptop.serverId], [at, shown.server])
  assert.equal((await call(anaHere.port, 'GET', '/api/state', undefined, laptop.key)).status, 200)
  // Something else at the address, which does not have the computer's key, is never shown the sign-in.
  const heard = []
  const impostor = http.createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    heard.push(`${req.url} ${body}`)
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ...shown, server: 's_impostor', key: computer.key }))
  })
  t.after(() => closed(impostor))
  await new Promise((resolve) => impostor.listen(0, '127.0.0.1', resolve))
  assert.equal(await device.getIn({ ...places[0], person: { ...places[0].person, port: impostor.address().port } }, anas, 'Ana’s laptop', random), null, 'it waits, as for a computer that is not there')
  assert.ok(heard.length && heard.every((line) => line.startsWith('/api/connect/hello') && !line.includes(anas.id) && !line.includes(anas.access)), 'and nothing of the sign-in was sent')
  await new Promise((resolve) => impostor.close(resolve))

  // Something on the network between the device and the computer, which passes on what each says and reads all of it.
  // It sees what the computer hands the device, as it would with a pairing; what it saw of the sign-in opens nothing, here or anywhere.
  const passed = []
  const between = http.createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    const answer = await fetch(`${at}${req.url}`, { method: req.method, headers: { 'Content-Type': 'application/json' }, body })
    const said = await answer.text()
    passed.push({ url: req.url, body, said })
    res.writeHead(answer.status, { 'Content-Type': 'application/json' }).end(said)
  })
  t.after(() => closed(between))
  await new Promise((resolve) => between.listen(0, '127.0.0.1', resolve))
  const tablet = await device.getIn({ ...places[0], person: { ...places[0].person, port: between.address().port } }, anas, 'Ana’s tablet', random)
  assert.equal(tablet.serverId, shown.server)
  const overheard = JSON.parse(passed.find((one) => one.url === '/api/connect/sign-in').body)
  assert.deepEqual(Object.keys(overheard).sort(), ['device', 'name', 'proof', 'token', 'value'])
  assert.ok(!JSON.stringify(passed).includes(anas.access) && !JSON.stringify(passed).includes(anas.key.private) && !JSON.stringify(passed).includes(anas.refresh), 'what the service takes, what renews it and the device’s own key never crossed the network')
  // Shown again as it was, to the same server; and with a new value from it, which only the device could sign.
  assert.equal((await call(anaHere.port, 'POST', '/api/connect/sign-in', overheard)).status, 401)
  assert.equal((await call(anaHere.port, 'POST', '/api/connect/sign-in', { ...overheard, value: (await hello(anaHere.port)).value })).status, 401)
  // The service does not take what a computer is shown.
  const asDevice = await fetch(`${service.address}/api/device/environments`, { headers: { Authorization: `Bearer ${overheard.token}` } })
  assert.equal(asDevice.status, 401)
  assert.deepEqual(service.refused.splice(0), ['GET /api/device/environments bad-token'])
  await new Promise((resolve) => between.close(resolve))

  // Nothing at any address: it waits too. What the service is shown is made fresh when it is asked again; what a computer is shown stays the sign-in's own.
  assert.equal(await device.getIn({ ...places[0], addresses: [] }, anas, 'Ana’s laptop', random), null)
  const fresh = await device.renewed(found, anas)
  assert.ok(fresh.access && fresh.access !== anas.id && fresh.refresh === anas.refresh && fresh.email === ana.email)
  assert.deepEqual([fresh.id, fresh.key, fresh.expires], [anas.id, anas.key, anas.expires])
  assert.equal(service.refreshed, 1)
  // The provider asked too much at once is not the end of a sign-in; its own no to what renews it is.
  service.busy = 1
  await assert.rejects(device.renewed(found, anas), (e) => !(e instanceof device.SignInOver))
  await assert.rejects(device.renewed(found, { ...anas, refresh: 'taken-back' }), (e) => e instanceof device.SignInOver)
  // Someone else's sign-in is told of no bots here by the service, and is refused by the computer if it tries all the same.
  const juans = await signInAs(juan)
  assert.deepEqual((await device.whereBotsAre(found, juans)).map((p) => p.person.name), [me])
  await assert.rejects(device.getIn(places[0], juans, 'Juan’s laptop', random), /do not belong to the account that signed in/)
  assert.equal((await ask(server, computer, { kind: 'remove-device', person: 'ana-garcia', device: laptop.key && (await call(anaHere.port, 'GET', '/api/access', undefined, codeOf('ana-garcia'))).computers.find((d) => d.name === 'Ana’s laptop').id })).ok, true)

  // ---- shutting a device out
  assert.equal((await ask(server, computer, { kind: 'remove-device', person: 'ana-garcia', device: phone.id })).ok, true)
  assert.equal((await call(anaHere.port, 'GET', '/api/state', undefined, phone.key)).status, 401)
  assert.equal((await ask(server, computer, { kind: 'remove-device', person: 'ana-garcia', device: phone.id })).error, 'no-such-device')
  assert.equal((await ask(server, computer, { kind: 'remove-device', person: 'nobody', device: phone.id })).error, 'no-such-person')

  // ---- removing someone stops their server, and keeps their folder for their account
  assert.equal((await ask(server, computer, { kind: 'remove-person', name: me })).error, 'first-person')
  assert.equal((await ask(server, computer, { kind: 'remove-person', name: 'nobody' })).error, 'no-such-person')
  const gone = await ask(server, computer, { kind: 'remove-person', name: 'ana-garcia' })
  assert.equal(gone.ok, true, JSON.stringify(gone))
  assert.deepEqual(listed().map((p) => p.name), [me])
  assert.equal(await fetch(`${at}/api/hello`).then(() => true, () => false), false, 'her server has stopped')
  assert.ok(fs.existsSync(folder('ana-garcia', 'openkumi.db')), 'nothing of hers is deleted')
  report = await until(() => computer.report.people.some((p) => p.state === 'removed' && p.name === 'ana-garcia') && computer.report, 'her as removed in a report')
  assert.deepEqual(report.people.filter((p) => p.state === 'removed'), [
    { name: 'ana-garcia', display: 'Ana García', port: anaHere.port, state: 'removed', account: { sub: ana.sub }, devices: [] },
    { name: 'marco', display: 'Marco', port: null, state: 'removed', account: null, devices: [] },
  ])
  // Her folder reopens for her account and no other.
  assert.equal((await ask(server, computer, { kind: 'restore-person', name: 'ana-garcia', account: { sub: juan.sub } })).error, 'not-the-same-account')
  assert.equal((await ask(server, computer, { kind: 'create-person', name: 'ana-garcia', display: 'Ana', account: juan })).error, 'name-in-use')
  assert.equal(JSON.parse(fs.readFileSync(folder('ana-garcia', 'account.json'), 'utf8')).sub, ana.sub)
  const back = await ask(server, computer, { kind: 'restore-person', name: 'ana-garcia', account: { sub: ana.sub } })
  assert.equal(back.ok, true, JSON.stringify(back))
  const again = listed().find((p) => p.name === 'ana-garcia')
  assert.equal(again.display, 'Ana García')
  const helloOf = (port) => fetch(`http://localhost:${port}/api/hello`).then((r) => r.json()).catch(() => null)
  started.add((await until(() => helloOf(again.port), 'her server to answer again')).pid)
  assert.equal((await signIn(deviceOf(ana), again.port)).status, 200, 'and she signs in again')
  assert.deepEqual(service.refused, [])

  // ---- only so many sign-ins a minute are looked at from one address, and one that keeps trying keeps nobody else out
  // What is not a sign-in at all is refused before it is counted, a token of three empty parts too: more of those than are looked at in a minute use up nothing.
  const none = []
  for (let n = 0; n < 40; n++) none.push((await signIn(deviceOf(juan), again.port, (all) => ({ ...all, token: '..' }))).status)
  assert.ok(none.every((status) => status === 400), none.join(' '))
  const tried = []
  while (tried.length < 40 && tried.at(-1) !== 429) tried.push((await signIn(deviceOf(juan), again.port)).status)
  assert.deepEqual([tried.at(-1), tried.slice(0, -1).every((status) => status === 403), tried.length <= 30, tried.length > 20], [429, true, true, true], tried.join(' '))
  // Her server takes connections from the home network, so it is also reached at this computer's address there: another address to it.
  const lan = Object.values(os.networkInterfaces()).flat().find((one) => one.family === 'IPv4' && !one.internal)?.address
  const elsewhere = lan && (await fetch(`http://${lan}:${again.port}/api/connect/hello`, { method: 'POST', body: JSON.stringify({ nonce: crypto.randomBytes(24).toString('base64url') }), signal: AbortSignal.timeout(3000) }).then((r) => r.json()).catch(() => null))
  if (elsewhere?.value) {
    const fromThere = await fetch(`http://${lan}:${again.port}/api/connect/sign-in`, { method: 'POST', body: JSON.stringify(shownBy(deviceOf(juan), elsewhere)) })
    assert.equal(fromThere.status, 403, 'looked at, and refused for what it is')
  }

  // ---- the servers the first person's server started by hand stop with it. Stopped for good, it notes nothing, and starts none of them when it is next started: whoever starts it says what runs
  await server.stop()
  await until(async () => !(await helloOf(again.port)), 'her server to stop with the first person’s')
  assert.equal(kept().again, undefined)
  server = await start(env)
  // Longer than it waits before it looks what to start again.
  await sleep(18_000)
  assert.equal(await helloOf(again.port), null, 'a server that was stopped stays stopped')
  // Stopped to be started again, as it is to update, it notes which servers it had started, and starts those again.
  await server.stop()
  fs.writeFileSync(path.join(home, 'connect.json'), JSON.stringify({ ...kept(), again: ['ana-garcia', 'marco', 'nobody'] }))
  server = await start(env)
  started.add((await until(() => helloOf(again.port), 'her server to be started again', 60_000)).pid)
  assert.equal(kept().again, undefined, 'noted for the one start')

  // ---- taking the computer out, at the computer, with no sign-in
  assert.equal((await call(PORT, 'DELETE', '/api/connect', undefined, paired.key)).status, 403, 'not by a device that was let in')
  const out = await openkumi(env, 'connect', 'unregister')
  assert.equal(out.code, 0, out.said)
  assert.equal(service.left, 1, `${out.said}\n${service.refused.join('\n')}\n${service.calls.slice(-6).join('\n')}`)
  assert.equal(fs.existsSync(path.join(home, 'connect.json')), false, 'its key is forgotten')
  assert.equal(JSON.parse(fs.readFileSync(folder(me, 'account.json'), 'utf8')).sub, juan.sub, 'folders stay tied to their accounts')
  assert.equal((await call(PORT, 'GET', '/api/state', undefined, paired.key)).status, 200, 'and devices stay paired')
  assert.equal((await signIn(deviceOf(ana), again.port)).status, 404, 'nobody gets in by signing in any more')
  await sleep(6500)
  const quiet = service.calls.length
  await sleep(6500)
  assert.equal(service.calls.length, quiet, 'and nothing is asked of the service')

  // ---- registering at the window, for someone who only looks after the computer
  const begun2 = await server.api('POST', '/api/connect/registration', { claims: null })
  assert.equal(begun2.state, 'asking')
  const next = service.approve(begun2.code, ana)
  const now = await until(async () => ((await server.api('GET', '/api/connect')).state === 'registered' ? server.api('GET', '/api/connect') : null), 'the window to see it registered')
  assert.deepEqual([now.computer, now.group, now.by, now.claim], ['Mac mini', 'Casa Martinez', ana.email, undefined], 'with nobody to tie')
  assert.notEqual(next.key, computer.key, 'with a new key')
  await reported(next)
  // ---- a computer the service forgot stops asking, and says so
  service.retire(next)
  await server.api('POST', '/api/connect/wake')
  const forgotten = await until(async () => ((await server.api('GET', '/api/connect')).state === 'gone' ? server.api('GET', '/api/connect') : null), 'the computer to notice')
  assert.equal(forgotten.why, 'forgotten')
  await sleep(6500)
  const after = service.calls.length
  await sleep(6500)
  assert.equal(service.calls.length, after)
  // It can register again; a sign-in the provider did not sign ties nobody.
  const third = await server.api('POST', '/api/connect/registration', { claims: me })
  service.approve(third.code, ana, { idToken: service.token({ sub: ana.sub, email: ana.email, aud: service.webClientId, forged: true }) })
  const unchecked = await until(async () => ((await server.api('GET', '/api/connect')).state === 'registered' ? server.api('GET', '/api/connect') : null), 'the window to see it registered again')
  assert.deepEqual([unchecked.claim, unchecked.unchecked, unchecked.by], [undefined, me, undefined])
  assert.equal(JSON.parse(fs.readFileSync(folder(me, 'account.json'), 'utf8')).sub, juan.sub, 'whom the service names is tied to nobody')
  await server.stop()
})

test('a first server that stops to update notes the servers it had started; a person’s server that stops with it leaves the note alone, and so does a second stop before it was read; the start that follows starts them again', { skip: process.platform === 'win32' }, async () => {
  // A computer of its own, installed: only an installed server updates itself. Its "installed" version is this repository, and the version it updates to is a stand-in that is never started.
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-connect-update-'))
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-connect-runtime-'))
  const port = PORT + 500
  // Names nobody on the computer that runs this has: an installed server looks whether a background service by its person's name is set up here.
  const tag = crypto.randomBytes(3).toString('hex')
  const [first, her] = [`first-${tag}`, `ana-${tag}`]
  const version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version
  fs.mkdirSync(path.join(runtime, 'versions', version), { recursive: true })
  fs.symlinkSync(process.execPath, path.join(runtime, 'versions', version, 'node'))
  fs.symlinkSync(path.join(import.meta.dirname, '..'), path.join(runtime, 'versions', version, 'server'))
  /** What is started next, as the update itself points at it. */
  const pointAt = (at) => {
    fs.rmSync(path.join(runtime, 'current'), { force: true })
    fs.symlinkSync(path.join('versions', at), path.join(runtime, 'current'))
  }
  pointAt(version)
  // The release it updates to: just enough of one to be tried and pointed at (as in update.test.mjs). Not there until the test says so.
  const made = path.join(runtime, 'made')
  fs.mkdirSync(path.join(made, 'server', 'src'), { recursive: true })
  fs.symlinkSync(process.execPath, path.join(made, 'node'))
  fs.writeFileSync(path.join(made, 'server', 'package.json'), JSON.stringify({ version: '9.9.9', type: 'module' }))
  fs.copyFileSync('src/cli.ts', path.join(made, 'server', 'src', 'cli.ts'))
  const file = `openkumi-server-${process.platform}-${process.arch}.tar.gz`
  execFileSync('tar', ['-czf', path.join(made, file), '-C', made, 'node', 'server'])
  const archive = fs.readFileSync(path.join(made, file))
  let published = false
  const releases = http.createServer((req, res) => {
    if (!published) return res.writeHead(503).end()
    if (req.url === '/latest/download/openkumi-server.json') return res.end(JSON.stringify({ version: '9.9.9', archives: { [`${process.platform}-${process.arch}`]: { file, sha256: crypto.createHash('sha256').update(archive).digest('hex') } } }))
    if (req.url === `/download/v9.9.9/${file}`) return res.end(archive)
    res.writeHead(404).end()
  })
  await new Promise((resolve) => releases.listen(0, '127.0.0.1', resolve))
  const installed = { ...env, OPENKUMI_HOME: base, OPENKUMI_PORT: String(port), OPENKUMI_HOOKS_PORT: String(port + 5), OPENKUMI_NAME: first, OPENKUMI_RUNTIME: runtime, OPENKUMI_RELEASES_URL: `http://127.0.0.1:${releases.address().port}` }
  const noted = () => JSON.parse(fs.readFileSync(path.join(base, 'connect.json'), 'utf8')).again
  const helloOf = (at) => fetch(`http://localhost:${at}/api/hello`).then((r) => r.json()).catch(() => null)
  /** Stops to start the new version, as it does when one is put in place, and gives what it ended with. */
  const update = async (server) => {
    const asked = await server.api('POST', '/api/update', { now: true })
    assert.deepEqual([asked.state, asked.staged], ['ready', '9.9.9'], JSON.stringify(asked))
    return Promise.race([server.exited, sleep(20_000).then(() => 'still running')])
  }
  let server
  try {
    // ---- registered, and the service has someone made: the first person's server starts hers itself, since nothing else runs the servers here
    server = await start(installed, base, port)
    const begun = await server.api('POST', '/api/connect/registration', { claims: null })
    const computer = service.approve(begun.code, { sub: 'auth0|admin', email: 'admin@estudio.example' })
    await until(async () => (await server.api('GET', '/api/connect')).state === 'registered', 'the computer to be registered')
    await reported(computer)
    const answer = await ask(server, computer, { kind: 'create-person', name: her, display: 'Ana', account: { sub: `auth0|${her}`, email: 'ana@estudio.example' } })
    assert.equal(answer.ok, true, JSON.stringify(answer))
    const hers = JSON.parse(fs.readFileSync(path.join(base, 'people.json'), 'utf8')).find((p) => p.name === her).port
    const running1 = await until(() => helloOf(hers), 'her server to answer', 60_000)
    started.add(running1.pid)

    // ---- it stops to update. Her server stops with it, and is noted. Her server's own stopping does not take the note off again.
    published = true
    assert.equal(await update(server), 75, server.printed())
    await until(async () => !(await helloOf(hers)) && !alive(running1.pid), 'her server to stop with the first person’s', 30_000)
    assert.deepEqual(noted(), [her], 'which servers to start again is noted, and still is once they have all stopped')

    // ---- started, and stopped to update once more before it looked what to start: what was noted is still owed
    server = await start(installed, base, port)
    assert.equal(await update(server), 75, server.printed())
    assert.deepEqual(noted(), [her], 'the note it had not read yet is kept')
    assert.equal(await helloOf(hers), null)

    // ---- the start that follows starts her server again, and the note is used up
    published = false
    pointAt(version)
    server = await start(installed, base, port)
    started.add((await until(() => helloOf(hers), 'her server to be started again', 60_000)).pid)
    assert.equal(noted(), undefined, 'noted for the one start')
    await server.stop()
    await until(async () => !(await helloOf(hers)), 'her server to stop with the first person’s')
    assert.equal(noted(), undefined, 'stopped for good, nothing is noted')
  } finally {
    await closed(releases)
    // Whatever is still running here stops before its folders go: the file's end would stop it too, after them.
    const left = [...running]
    for (const one of left) one.kill('SIGTERM')
    await allGone(left, 15_000)
    for (const dir of [base, runtime]) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
})

test('a person whose removal does not go through, because their server takes too long to stop, has a server again once it has stopped', { skip: process.platform === 'win32' }, async () => {
  // A computer of its own, its servers started by hand. Her server is slow to stop while the test says so (fixtures/slow-stop.mjs), as one is whose bots' browsers take long to close.
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-connect-slow-'))
  const port = PORT + 600
  // Names nobody on the computer that runs this has: stopping someone's server looks whether a background service by their name is set up here.
  const tag = crypto.randomBytes(3).toString('hex')
  const [first, her] = [`first-${tag}`, `ana-${tag}`]
  const slow = path.join(base, 'slow-to-stop')
  const shim = pathToFileURL(path.join(import.meta.dirname, 'fixtures', 'slow-stop.mjs')).href
  const byHand = { ...env, OPENKUMI_HOME: base, OPENKUMI_PORT: String(port), OPENKUMI_HOOKS_PORT: String(port + 5), OPENKUMI_NAME: first, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${shim}`.trim(), OPENKUMI_TEST_SLOW_STOP: slow }
  const helloOf = (at) => fetch(`http://localhost:${at}/api/hello`).then((r) => r.json()).catch(() => null)
  const here = () => JSON.parse(fs.readFileSync(path.join(base, 'people.json'), 'utf8')).map((p) => p.name)
  try {
    const server = await start(byHand, base, port)
    const begun = await server.api('POST', '/api/connect/registration', { claims: null })
    const computer = service.approve(begun.code, { sub: 'auth0|admin', email: 'admin@estudio.example' })
    await until(async () => (await server.api('GET', '/api/connect')).state === 'registered', 'the computer to be registered')
    await reported(computer)
    const made = await ask(server, computer, { kind: 'create-person', name: her, display: 'Ana', account: { sub: `auth0|${her}`, email: 'ana@estudio.example' } })
    assert.equal(made.ok, true, JSON.stringify(made))
    const hers = JSON.parse(fs.readFileSync(path.join(base, 'people.json'), 'utf8')).find((p) => p.name === her).port
    const before = await until(() => helloOf(hers), 'her server to answer', 60_000)
    started.add(before.pid)

    // ---- asked to remove her while her server takes longer to stop than is waited for: it is refused, and she stays
    fs.writeFileSync(slow, '')
    const refused = await ask(server, computer, { kind: 'remove-person', name: her })
    assert.deepEqual([refused.ok, refused.error], [false, 'failed'], JSON.stringify(refused))
    assert.deepEqual(here(), [first, her])
    assert.ok(alive(before.pid), 'her server was told to stop, and has not yet')

    // ---- once it has stopped, it is started again: she is not left on the list with no server
    fs.rmSync(slow)
    await until(() => !alive(before.pid), 'her server to stop at last', 30_000)
    const again = await until(async () => {
      const now = await helloOf(hers)
      return now && now.pid !== before.pid ? now : null
    }, 'her server to be started again', 60_000)
    started.add(again.pid)

    // ---- asked again, with a server that stops as it should: she is removed, and her server stays stopped
    const gone = await ask(server, computer, { kind: 'remove-person', name: her })
    assert.equal(gone.ok, true, JSON.stringify(gone))
    assert.deepEqual(here(), [first])
    await sleep(3000)
    assert.deepEqual([await helloOf(hers), alive(again.pid)], [null, false], 'nothing starts it again')
    assert.ok(fs.existsSync(path.join(base, 'people', her, 'openkumi.db')), 'nothing of hers is deleted')
  } finally {
    fs.rmSync(slow, { force: true })
    const left = [...running]
    for (const one of left) one.kill('SIGTERM')
    await allGone(left, 15_000)
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
})
