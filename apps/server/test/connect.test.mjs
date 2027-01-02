// OpenKumi Connect on a computer (src/connect/): registering it with a code, with no account
// signed in on it; the part that keeps in touch with the service and carries out the little the
// service can ask; and a device getting in by signing in, which each person's own server decides.
// The service is a stand-in on this computer (fixtures/connect-service.mjs), which checks every
// signature as the real one does.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { after, before, test } from 'node:test'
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
after(async () => {
  for (const server of running) server.kill('SIGTERM')
  await Promise.race([Promise.all([...running].map((server) => new Promise((resolve) => server.once('exit', resolve)))), new Promise((resolve) => setTimeout(resolve, 8000))])
  for (const server of running) server.kill('SIGKILL')
  for (const pid of started) {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // Stopped with the server that started it.
    }
  }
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
const codeOf = (who) => JSON.parse(fs.readFileSync(folder(who, 'auth.json'), 'utf8')).accessToken
const call = async (port, method, url, body, key) => {
  const res = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  return { status: res.status, ...(await res.json().catch(() => ({}))) }
}

/** Starts the first person's server. */
async function start(surroundings) {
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
  const me = listed()[0].name
  const api = (method, url, body, key = codeOf(me)) => call(PORT, method, url, body, key)
  return { api, me, printed: () => printed, stop: () => (server.kill('SIGTERM'), exited) }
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

test('a computer registers with a code typed on the web page, keeps in touch, does what the service may ask, and lets a device in that signed in', async () => {
  const juan = { sub: 'auth0|juan', email: 'juan@martinez.example' }
  const ana = { sub: 'auth0|ana', email: 'ana@estudio.example' }
  const server = await start(env)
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

  // ---- an empty person for an account
  const made = await ask(server, computer, { kind: 'create-person', name: 'ana-garcia', display: 'Ana García', account: ana })
  assert.deepEqual([made.ok, made.error], [true, undefined], JSON.stringify(made))
  const anaHere = listed().find((p) => p.name === 'ana-garcia')
  assert.equal(anaHere.display, 'Ana García')
  assert.deepEqual(JSON.parse(fs.readFileSync(folder('ana-garcia', 'account.json'), 'utf8')).sub, ana.sub, 'tied to the account from the start')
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

  // ---- a device signs in: the computer shows who it is first, then checks the sign-in itself
  const at = `http://127.0.0.1:${anaHere.port}`
  const made1 = crypto.randomBytes(24).toString('base64url')
  const shown = await fetch(`${at}/api/connect/hello`, { method: 'POST', body: JSON.stringify({ nonce: made1 }) }).then((r) => r.json())
  assert.equal(shown.key, computer.key)
  assert.equal(shown.person, 'ana-garcia')
  assert.ok(crypto.verify(null, Buffer.from(['openkumi-connect:v1:device', made1, shown.server, 'ana-garcia'].join('\n')), crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: computer.key }, format: 'jwk' }), Buffer.from(shown.signature, 'base64url')), 'signed with the key the service knows the computer by')
  const signIn = (token, port = anaHere.port) => call(port, 'POST', '/api/connect/sign-in', { token, name: 'Ana’s iPhone' })
  const before = service.calls.length
  // Not her account, forged, made for something else, or run out: nobody gets in.
  assert.equal((await signIn(service.accessToken(juan))).status, 403)
  assert.equal((await signIn(service.accessToken(ana, { forged: true }))).status, 401)
  assert.equal((await signIn(service.token({ sub: ana.sub, aud: service.webClientId }))).status, 401)
  assert.equal((await signIn(service.accessToken(ana, { expiresIn: -120 }))).status, 401)
  assert.equal((await signIn('not a token')).status, 401)
  // Her own sign-in at someone else's server here opens nothing there.
  assert.equal((await signIn(service.accessToken(ana), PORT)).status, 403)
  const phone = await signIn(service.accessToken(ana))
  assert.equal(phone.status, 200, JSON.stringify(phone))
  assert.deepEqual([phone.server, phone.person, phone.name], [shown.server, 'ana-garcia', 'Ana García on Mac mini'].map((v, i) => (i === 2 ? phone.name : v)))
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
  const bundle = path.join(home, 'connect-client.mjs')
  await build({ entryPoints: [path.join(import.meta.dirname, '../../../packages/client/src/connect.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning' })
  const device = await import(bundle)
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
    await assert.rejects(device.signedIn(found, { code: back.searchParams.get('code'), verifier: 'not-the-one-it-was-asked-with', redirect }), /did not finish/, 'what came back is of no use to anything else')
    const again = new URL((await fetch(device.signInRequest(found, redirect, random).url.replace(/state=[^&]+/, `state=${request.state}`).replace(/code_challenge=[^&]+/, `code_challenge=${new URL(request.url).searchParams.get('code_challenge')}`), { redirect: 'manual' })).headers.get('location'))
    return device.signedIn(found, { code: again.searchParams.get('code'), verifier: request.verifier, redirect })
  }
  const anas = await signInAs(ana)
  assert.equal(anas.email, ana.email)
  assert.ok(anas.refresh, 'with what renews it, for a computer that is not reachable yet')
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
  await new Promise((resolve) => impostor.listen(0, '127.0.0.1', resolve))
  assert.equal(await device.getIn({ ...places[0], person: { ...places[0].person, port: impostor.address().port } }, anas, 'Ana’s laptop', random), null, 'it waits, as for a computer that is not there')
  assert.ok(heard.length && heard.every((line) => line.startsWith('/api/connect/hello') && !line.includes(anas.access)), 'and the sign-in was not sent')
  await new Promise((resolve) => impostor.close(resolve))
  // Nothing at any address: it waits too. The sign-in is renewed when it is tried again.
  assert.equal(await device.getIn({ ...places[0], addresses: [] }, anas, 'Ana’s laptop', random), null)
  const fresh = await device.renewed(found, anas)
  assert.ok(fresh.access && fresh.access !== '' && fresh.refresh === anas.refresh && fresh.email === ana.email)
  assert.equal(service.refreshed, 1)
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
  started.add((await until(async () => (await fetch(`http://localhost:${again.port}/api/hello`).then((r) => r.json()).catch(() => null)), 'her server to answer again')).pid)
  assert.equal((await signIn(service.accessToken(ana), again.port)).status, 200, 'and she signs in again')
  assert.deepEqual(service.refused, [])

  // ---- taking the computer out, at the computer, with no sign-in
  assert.equal((await call(PORT, 'DELETE', '/api/connect', undefined, paired.key)).status, 403, 'not by a device that was let in')
  const out = await openkumi(env, 'connect', 'unregister')
  assert.equal(out.code, 0, out.said)
  assert.equal(service.left, 1, `${out.said}\n${service.refused.join('\n')}\n${service.calls.slice(-6).join('\n')}`)
  assert.equal(fs.existsSync(path.join(home, 'connect.json')), false, 'its key is forgotten')
  assert.equal(JSON.parse(fs.readFileSync(folder(me, 'account.json'), 'utf8')).sub, juan.sub, 'folders stay tied to their accounts')
  assert.equal((await call(PORT, 'GET', '/api/state', undefined, paired.key)).status, 200, 'and devices stay paired')
  assert.equal((await signIn(service.accessToken(ana), again.port)).status, 404, 'nobody gets in by signing in any more')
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
