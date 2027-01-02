// What a phone's share sheet sends, sealed and in one piece (src/parcels.ts): it arrives with its
// files, once however often it is sent, and nothing of it is taken when it is not whole or not
// from a phone that is paired. The model is the scripted one.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-parcels-'))
const keys = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-keys-'))
/** Where the server holds what is not all there yet. */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-tmp-'))
const freePort = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = s.address()
    s.close(() => resolve(port))
  })
})

let server
let base
let token
let person
let bot
/** The phone's key, as the computer gave it when they were paired. */
let key

before(async () => {
  const port = await freePort()
  base = `http://127.0.0.1:${port}`
  const env = { ...process.env, OPENKUMI_HOME: home, OPENKUMI_PORT: String(port), OPENKUMI_HOOKS_PORT: String(await freePort()), OPENKUMI_MOCK: '1', OPENKUMI_RUNTIME: '', OPENKUMI_VAULT_KEYS: keys, TMPDIR: tmp }
  server = spawn(process.execPath, ['src/index.ts'], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  let printed = ''
  server.stderr.on('data', (d) => (printed += d))
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => (printed += d) && /running at/.test(printed) && resolve())
    server.on('exit', (code) => reject(new Error(`server exited with ${code}: ${printed}`)))
  })
  ;[{ name: person }] = JSON.parse(fs.readFileSync(path.join(home, 'people.json'), 'utf8'))
  token = JSON.parse(fs.readFileSync(path.join(home, 'people', person, 'auth.json'), 'utf8')).accessToken
  key = (await pair('Phone')).key
  bot = await api('POST', '/api/bots', { name: 'Travel', provider: 'mock' })
})
after(() => {
  server?.kill('SIGKILL')
  for (const dir of [home, keys, tmp]) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
})

async function api(method, url, body, auth = token) {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const json = await res.json()
  if (res.status >= 400) throw new Error(`${method} ${url}: ${res.status} ${json?.error}`)
  return json
}

async function pair(name) {
  const { code } = await api('POST', '/api/pairing')
  const nonce = crypto.randomBytes(16).toString('hex')
  const { nonce: serverNonce } = await api('POST', '/api/pair/begin', { nonce }, null)
  const proof = crypto.createHmac('sha256', code.replaceAll('-', '')).update(`computer:${nonce}:${serverNonce}`).digest('hex')
  return api('POST', '/api/pair/finish', { nonce, serverNonce, proof, name }, null)
}

// ---- the phone's side, as apps/mobile/modules/share/extension/Parcel.swift does it

const PIECE = 1_000_000
const hashOf = (k) => crypto.createHash('sha256').update(k).digest('hex')
const tagOf = (k) => crypto.createHash('sha256').update(`device:${hashOf(k)}`).digest('hex')

function seal(k, id, plain, piece = PIECE) {
  const secret = crypto.createHmac('sha256', hashOf(k)).update(`parcel:${id}`).digest()
  const out = []
  for (let number = 0, at = 0; ; number++) {
    const part = plain.subarray(at, at + piece)
    at += part.length
    const nonce = Buffer.alloc(12)
    nonce[0] = at >= plain.length ? 1 : 0
    nonce.writeUInt32BE(number, 8)
    const cipher = crypto.createCipheriv('aes-256-gcm', secret, nonce)
    out.push(cipher.update(part), cipher.final(), cipher.getAuthTag())
    if (at >= plain.length) return Buffer.concat(out)
  }
}
function pack(header, files = []) {
  const text = Buffer.from(JSON.stringify(header))
  const length = Buffer.alloc(4)
  length.writeUInt32BE(text.length)
  return Buffer.concat([length, text, ...files.map((f) => f.data)])
}
const parcel = (to, id, text, files = [], more = {}) => pack({ to, message: { id, text, age: 0, ...more }, files: files.map(({ name, data }) => ({ name, size: data.length })) }, files)
async function post(body, id, k = key) {
  const res = await fetch(`${base}/api/parcel?device=${tagOf(k)}&id=${id}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body })
  const json = await res.json()
  const { receipt, ...result } = json.results?.[0] ?? {}
  // Only the phone's own computer can say that it has it.
  assert.equal(receipt, result.state === 'taken' ? crypto.createHmac('sha256', hashOf(k)).update(`taken:${id}`).digest('hex') : undefined)
  return { status: res.status, result: json.results ? result : undefined, error: json.error }
}
/** Sends one of which the end only comes once `meanwhile` is over, which starts when the server has its first file. */
async function slowly(body, id, meanwhile, k = key) {
  let goOn
  const over = new Promise((resolve) => (goOn = resolve))
  const parts = (async function* () {
    yield body.subarray(0, 2_100_000)
    await over
    yield body.subarray(2_100_000)
  })()
  const sent = fetch(`${base}/api/parcel?device=${tagOf(k)}&id=${id}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: parts, duplex: 'half' })
  const held = () => waitingFiles().length || fs.readdirSync(tmp, { recursive: true }).some((f) => /openkumi-parcel-[^/]+\/0$/.test(String(f)))
  const deadline = Date.now() + 15_000
  while (!held() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20))
  assert.ok(held())
  await meanwhile()
  goOn()
  const res = await sent
  return { status: res.status, state: (await res.json()).results?.[0].state }
}

const named = () => crypto.randomUUID()
const toBot = () => ({ kind: 'bot', id: bot.id })
/** The messages of these names the bot was told, once it has read all that waited for it. */
async function told(...ids) {
  const deadline = Date.now() + 15_000
  for (;;) {
    const { threads, queue } = await api('GET', '/api/state')
    const thread = threads.find((t) => t.botId === bot.id && !t.parentId)
    if (!thread) return []
    if (!queue.some((q) => q.threadId === thread.id) || Date.now() > deadline) {
      const { items } = await api('GET', `/api/threads/${thread.id}`)
      return items.map((i) => ({ ...i.data, threadId: thread.id })).filter((m) => ids.includes(m.sentId))
    }
    await new Promise((r) => setTimeout(r, 40))
  }
}
const waitingFiles = () => {
  const dir = path.join(home, 'people', person)
  return fs.readdirSync(dir, { recursive: true }).filter((f) => /attachments\/waiting\/[^/]+\/./.test(String(f)))
}

test('a share arrives with its files, byte for byte, and once however often it is sent', async () => {
  const id = named()
  // Over the edge of a piece, and one that ends right on it.
  const video = crypto.randomBytes(2_300_000)
  const note = Buffer.from('Two bedrooms, a wood stove')
  const files = [{ name: 'Cabin.mov', data: video }, { name: 'note.txt', data: note }, { name: 'empty.txt', data: Buffer.alloc(0) }]
  const sealed = seal(key, id, parcel(toBot(), id, 'Is it free? Zoë asks 🏔️', files))
  assert.deepEqual(await post(sealed, id), { status: 200, result: { id, state: 'taken' }, error: undefined })
  assert.deepEqual((await post(sealed, id)).result, { id, state: 'taken' })
  const mine = await told(id)
  assert.equal(mine.length, 1)
  assert.equal(mine[0].text, 'Is it free? Zoë asks 🏔️')
  assert.deepEqual(mine[0].attachments.map((a) => [a.name, a.size]), [['Cabin.mov', video.length], ['note.txt', note.length], ['empty.txt', 0]])
  const kept = await fetch(`${base}/api/threads/${mine[0].threadId}/attachments/${mine[0].attachments[0].id}`, { headers: { Authorization: `Bearer ${token}` } })
  assert.ok(Buffer.from(await kept.arrayBuffer()).equals(video))
  assert.deepEqual(waitingFiles(), [])
  // What the app hands over later is known to be here as well.
  assert.deepEqual((await api('POST', '/api/outbox', { to: toBot(), messages: [{ id, text: 'again', age: 0 }] })).results[0].state, 'taken')
})

test('one the phone brings itself while its parcel is still on its way is here once, and the files of the parcel are not kept', async () => {
  const channel = await api('POST', '/api/channels', { name: 'late' })
  for (const to of [toBot(), { kind: 'channel', id: channel.id }]) {
    const id = named()
    const sealed = seal(key, id, parcel(to, id, 'twice', [1, 2].map((n) => ({ name: `${n}.bin`, data: crypto.randomBytes(1_200_000) }))))
    const bring = async () => assert.equal((await api('POST', '/api/outbox', { to, messages: [{ id, text: 'twice', age: 0 }] })).results[0].state, 'taken')
    assert.deepEqual(await slowly(sealed, id, bring), { status: 200, state: 'taken' })
    if (to.kind === 'bot') assert.equal((await told(id)).length, 1)
    else assert.equal((await api('GET', `/api/channels/${channel.id}/messages`)).messages.length, 1)
  }
  assert.deepEqual(waitingFiles(), [])
  assert.deepEqual((await api('GET', `/api/channels/${channel.id}/files`)).entries, [])
})

test('nothing of one is taken when the phone is shut out before all of it has come', async () => {
  const channel = await api('POST', '/api/channels', { name: 'shut' })
  for (const to of [toBot(), { kind: 'channel', id: channel.id }]) {
    const { key: lost } = await pair('Lost phone')
    const id = named()
    const sealed = seal(lost, id, parcel(to, id, 'let me in', [1, 2].map((n) => ({ name: `${n}.bin`, data: crypto.randomBytes(1_200_000) }))))
    const shutOut = async () => api('DELETE', `/api/computers/${(await api('GET', '/api/access')).computers.find((c) => c.name === 'Lost phone').id}`)
    assert.deepEqual(await slowly(sealed, id, shutOut, lost), { status: 401, state: undefined })
    assert.deepEqual(await told(id), [])
  }
  assert.deepEqual(waitingFiles(), [])
  assert.deepEqual((await api('GET', `/api/channels/${channel.id}/messages`)).messages, [])
  assert.deepEqual((await api('GET', `/api/channels/${channel.id}/files`)).entries, [])
})

test('what the bot asked stays asked: who shares from another app has not seen it', async () => {
  const asker = await api('POST', '/api/bots', { name: 'Asker', provider: 'mock' })
  const thread = async () => (await api('GET', '/api/state')).threads.find((t) => t.botId === asker.id && !t.parentId)
  await api('POST', `/api/bots/${asker.id}/messages`, { text: `!tool ask_user ${JSON.stringify({ questions: [{ question: 'Fish or meat?', options: ['Fish', 'Meat'] }] })}` })
  const deadline = Date.now() + 15_000
  while (!(await thread())?.flag && Date.now() < deadline) await new Promise((r) => setTimeout(r, 40))
  const { flag } = await thread()
  assert.ok(flag)
  const id = named()
  assert.equal((await post(seal(key, id, parcel({ kind: 'bot', id: asker.id }, id, 'https://example.com')), id)).result.state, 'taken')
  assert.deepEqual((await thread()).flag, flag)
})

test('a parcel that fills its pieces to the edge is read to its end', async () => {
  const id = named()
  const bare = parcel(toBot(), id, 'edge', [{ name: 'a.bin', data: Buffer.alloc(0) }])
  // The size of the file is in the header, so the filling is found by trying.
  let plain
  for (let size = 2 * PIECE - bare.length; ; size--) {
    plain = parcel(toBot(), id, 'edge', [{ name: 'a.bin', data: Buffer.alloc(size, 7) }])
    if (plain.length <= 2 * PIECE) break
  }
  plain = plain.length === 2 * PIECE ? plain : parcel(toBot(), id, `edge${'!'.repeat(2 * PIECE - plain.length)}`, [{ name: 'a.bin', data: Buffer.alloc(Number(JSON.parse(plain.subarray(4, 4 + plain.readUInt32BE(0))).files[0].size), 7) }])
  assert.equal(plain.length, 2 * PIECE)
  assert.equal((await post(seal(key, id, plain), id)).result.state, 'taken')
})

test('only a paired phone can send one, and only as it was sealed', async () => {
  const id = named()
  const good = seal(key, id, parcel(toBot(), id, 'hello', [{ name: 'a.bin', data: crypto.randomBytes(1_500_000) }]))
  const not = async (body, as = id, k = key) => assert.equal((await post(body, as, k)).status, 401)
  await not(good, id, 'a key of nobody')
  await not(good, named())
  await not(Buffer.alloc(0))
  const bent = Buffer.from(good)
  bent[bent.length - 20] ^= 1
  await not(bent)
  // Cut off after its first piece, and with its pieces in another order.
  await not(good.subarray(0, PIECE + 16))
  await not(Buffer.concat([good.subarray(PIECE + 16), good.subarray(0, PIECE + 16)]))
  await not(Buffer.concat([good, Buffer.from('more')]))
  // Sealed by a phone that is no longer let in.
  const other = await pair('Old phone')
  const old = (await api('GET', '/api/access')).computers.find((c) => c.name === 'Old phone')
  const theirs = named()
  const sealed = seal(other.key, theirs, parcel(toBot(), theirs, 'still here?'))
  await api('DELETE', `/api/computers/${old.id}`)
  await not(sealed, theirs, other.key)
  assert.deepEqual(await told(id, theirs), [])
  assert.deepEqual(waitingFiles(), [], 'nothing of them is left behind')
  // Nothing else is let in without a key.
  assert.equal((await fetch(`${base}/api/state?device=${tagOf(key)}`)).status, 401)
})

test('what does not add up is refused, and its files do not stay', async () => {
  const wrong = async (plain, id) => {
    const { status, error } = await post(seal(key, id, plain), id)
    assert.ok(status >= 400 && status !== 401, `${status}`)
    assert.ok(error)
  }
  const a = { name: 'a.txt', data: Buffer.from('aaa') }
  let id = named()
  await wrong(parcel(toBot(), named(), 'another name inside'), id)
  await wrong(Buffer.from([255, 255, 255, 255]), (id = named()))
  await wrong(pack({ to: toBot(), message: { id: (id = named()), text: 'less', age: 0 }, files: [{ name: 'a.txt', size: 9 }] }, [a]), id)
  await wrong(pack({ to: toBot(), message: { id: (id = named()), text: 'more', age: 0 }, files: [{ name: 'a.txt', size: 1 }] }, [a]), id)
  await wrong(pack({ to: toBot(), message: { id: (id = named()), text: 'large', age: 0 }, files: [{ name: 'a.txt', size: 100_000_001 }] }, [a]), id)
  await wrong(parcel(toBot(), (id = named()), 'eleven', Array(11).fill(a)), id)
  assert.deepEqual(waitingFiles(), [])
  id = named()
  const gone = (await post(seal(key, id, parcel({ kind: 'bot', id: 'nobody' }, id, 'hello', [a])), id)).result
  assert.deepEqual([gone.state, gone.why], ['refused', 'gone'])
})

test('a share to a channel puts its files there, and a bot it names starts', async () => {
  const channel = await api('POST', '/api/channels', { name: 'trips' })
  await api('PUT', `/api/channels/${channel.id}/bots/${bot.id}`)
  const id = named()
  const photo = crypto.randomBytes(5000)
  const mentions = [{ kind: 'bot', owner: person, botId: bot.id }]
  const sealed = seal(key, id, parcel({ kind: 'channel', id: channel.id }, id, '@Travel is it free?', [{ name: 'Cabin.jpg', data: photo }], { mentions }))
  assert.equal((await post(sealed, id)).result.state, 'taken')
  assert.equal((await post(sealed, id)).result.state, 'taken')
  const { messages } = await api('GET', `/api/channels/${channel.id}/messages`)
  const mine = messages.filter((m) => m.author.kind === 'person')
  assert.equal(mine.length, 1)
  assert.deepEqual([mine[0].text, mine[0].files.map((f) => [f.path, f.size]), mine[0].mentions], ['@Travel is it free?', [['Cabin.jpg', photo.length]], mentions])
  // As it was shared, whatever is shared under its name later.
  assert.ok(mine[0].files[0].version)
  // The bot it names was asked once, and answers there.
  const answers = async () => (await api('GET', `/api/channels/${channel.id}/messages`)).messages.filter((m) => m.author.kind === 'bot')
  const deadline = Date.now() + 15_000
  while (!(await answers()).length && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50))
  assert.equal((await answers()).length, 1)

  await api('PATCH', `/api/channels/${channel.id}`, { archived: true })
  const late = named()
  const refused = (await post(seal(key, late, parcel({ kind: 'channel', id: channel.id }, late, 'too late', [{ name: 'b.jpg', data: photo }])), late)).result
  assert.deepEqual([refused.state, refused.why], ['refused', 'archived'])
  const { entries } = await api('GET', `/api/channels/${channel.id}/files`)
  assert.deepEqual(entries.map((e) => e.path), ['Cabin.jpg'])
})
