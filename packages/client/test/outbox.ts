// Run by outbox.test.mjs, in a process of its own for each start of the app (the store is one per
// app), against a real server behind a connection this can cut. What the phone keeps is in files.
// Arguments: which scenario, the server's data folder, its port, and a folder for what is kept.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { useRandom } from '../src/addresses'
import { addFiles, sent } from '../src/attachments'
import { createConnection } from '../src/connection'
import { type Shelf as CopyShelf, keepCopies, saveCopyNow } from '../src/copies'
import { keepFiles, write as putDown, writingAt } from '../src/drafts'
import { beginChange, deleteKept, endChange, handIn, keepToSend, moveTo, outboxAt, saveChange, seenOf, tryAgain } from '../src/outbox'
import { pair } from '../src/pair'
import { type State, follow, mainThread, onState, openThread, receive, useTransport } from '../src/store'
import { botPlace, changePlace, channelPlace, keepUnsent, saveUnsentNow } from '../src/unsent'

const [mode, home, port, dir] = process.argv.slice(2)
const real = `http://127.0.0.1:${port}`
const [{ name: person }] = JSON.parse(fs.readFileSync(path.join(home, 'people.json'), 'utf8'))
const owner = JSON.parse(fs.readFileSync(path.join(home, 'people', person, 'auth.json'), 'utf8')).accessToken
const askServer = globalThis.fetch
/** The server, asked past the connection the app has. */
const http = async (method: string, url: string, body?: unknown) => {
  const res = await askServer(real + url, { method, headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  const json = await res.json()
  if (!res.ok) throw new Error(`${method} ${url}: ${json.error}`)
  return json
}

// ---- the connection: everything between the app and the server goes through here
const sockets = new Set<net.Socket>()
let cut = false
const line = net.createServer((from) => {
  if (cut) return void from.destroy()
  const to = net.connect(Number(port), '127.0.0.1')
  for (const s of [from, to]) {
    sockets.add(s)
    s.on('error', () => {}).on('close', () => (sockets.delete(s), from.destroy(), to.destroy()))
  }
  from.pipe(to).pipe(from)
})
await new Promise<void>((resolve) => line.listen(0, '127.0.0.1', resolve))
const base = `http://127.0.0.1:${(line.address() as net.AddressInfo).port}`
const goAway = async () => {
  cut = true
  sockets.forEach((s) => s.destroy())
  await until(() => now && !now.connected)
}
const comeBack = async () => {
  cut = false
  await until(() => now.connected && !now.syncing)
}
/** What the app asks for, and what becomes of it. `lose` has the server take a request and its answer never arrive, `drop` has the request never arrive, `deny` has the server not know of it. */
const asked: string[] = []
let lose: ((what: string) => boolean) | null = null
let drop: ((what: string) => boolean) | null = null
let deny: ((what: string) => boolean) | null = null
/** Has something in front of the server answer in its place, as when it starts again. */
let trouble: ((what: string) => boolean) | null = null
let older = false
globalThis.fetch = async (input, init) => {
  const what = `${init?.method ?? 'GET'} ${String(input).replace(/^https?:\/\/[^/]+/, '').replace(/\?.*/, '')}`
  asked.push(what)
  if ((older && what === 'POST /api/outbox') || deny?.(what)) return new Response('{"error":"Not found"}', { status: 404 })
  if (trouble?.(what)) return new Response('<html>Bad gateway</html>', { status: 502 })
  if (drop?.(what)) throw new TypeError('Network request failed')
  const res = await askServer(input, init)
  if (lose?.(what)) {
    await res.text()
    throw new TypeError('Network request failed')
  }
  if (older && what === 'GET /api/state') {
    const state = await res.json()
    delete state.about.outbox
    return new Response(JSON.stringify(state), { status: res.status, headers: { 'Content-Type': 'application/json' } })
  }
  return res
}

// ---- what the phone keeps
const jsonFile = (name: string) => {
  const file = path.join(dir, name)
  const held: Record<string, string> = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
  return { held, write: () => fs.writeFileSync(file, JSON.stringify(held)) }
}
const copy = jsonFile('copy.json')
const copyShelf: CopyShelf = {
  get: async (keys) => keys.map((k) => copy.held[k] ?? null),
  async set(entries) {
    for (const [k, v] of entries) v === null ? delete copy.held[k] : (copy.held[k] = v)
    copy.write()
  },
  async clear(prefix) {
    for (const k of Object.keys(copy.held)) if (k.startsWith(prefix)) delete copy.held[k]
  },
  keys: async (prefix) => Object.keys(copy.held).filter((k) => k.startsWith(prefix)),
}
keepCopies(copyShelf)
const unsent = jsonFile('unsent.json')
/** The phone's storage is full. */
let full = false
keepUnsent({
  all: (environment) => Object.entries(unsent.held).filter(([k]) => k.startsWith(`${environment} `)).map(([k, v]) => [k.slice(environment.length + 1), v]),
  set(environment, key, value) {
    if (full) throw new Error('database or disk is full')
    if (value === null) delete unsent.held[`${environment} ${key}`]
    else unsent.held[`${environment} ${key}`] = value
    unsent.write()
  },
  clear: () => {},
  environments: () => [],
})
const photos = path.join(dir, 'photos')
fs.mkdirSync(photos, { recursive: true })
keepFiles({
  // As on the phone, one that is there is not written over.
  keep: (uri, name) => fs.copyFileSync(uri, path.join(photos, name), fs.constants.COPYFILE_EXCL),
  uri: (name) => (fs.existsSync(path.join(photos, name)) ? `data:image/jpeg;base64,${fs.readFileSync(path.join(photos, name)).toString('base64')}` : null),
  remove: (name) => fs.rmSync(path.join(photos, name), { force: true }),
})
const keptPhotos = () => fs.readdirSync(photos).length

// ---- the app
let now: State
onState((s) => (now = s))
useTransport(createConnection(receive, () => {}))
const random = () => crypto.getRandomValues(new Uint8Array(16))
useRandom(random)
async function until(check: () => unknown, what = 'it', ms = 20_000) {
  const end = Date.now() + ms
  for (;;) {
    if (await check()) return
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`)
    await new Promise((r) => setTimeout(r, 20))
  }
}
async function start() {
  const link = path.join(dir, 'link.json')
  if (!fs.existsSync(link)) {
    // One code at a time holds, and the scenarios run side by side.
    const turn = path.join(home, 'pairing')
    await until(() => {
      try {
        return fs.mkdirSync(turn), true
      } catch {
        return false
      }
    })
    const { code } = await http('POST', '/api/pairing')
    const { key, serverId } = await pair(base, code, `Phone ${mode}`, random)
    fs.rmdirSync(turn)
    fs.writeFileSync(link, JSON.stringify({ token: key, serverId }))
  }
  follow({ id: 'paired', name: 'Mini', addresses: [base], local: false, ...JSON.parse(fs.readFileSync(link, 'utf8')) })
  if (!cut) await comeBack()
}
const newBot = async (name = `Chef ${mode}`) => {
  const bot = await http('POST', '/api/bots', { name, provider: 'mock', emoji: '🍲', look: { creature: 'bear', color: 'coral' } })
  await until(() => now.bots.some((b) => b.id === bot.id))
  return bot.id as string
}
const write = (botId: string, text: string, files: any[] = []) => keepToSend(botPlace(botId), 'Chef', { text, files, seen: seenOf(mainThread(now.threads, botId)) })
/** What the conversation holds by the server's word, once the bot is done. */
async function said(botId: string): Promise<string[]> {
  let items: any[] = []
  await until(async () => {
    const { threads, queue } = await http('GET', '/api/state')
    const thread = threads.find((t: any) => t.botId === botId && !t.parentId && !t.archivedAt)
    if (!thread || thread.status === 'running' || queue.some((w: any) => w.threadId === thread.id)) return false
    items = (await http('GET', `/api/threads/${thread.id}`)).items
    return true
  }, 'the bot to be done')
  return items.filter((i) => i.data.type === 'message').map((i) => i.data.text)
}
/** Under what it is kept on the phone, while it is. */
const kept = (place: string) => unsent.held[Object.keys(unsent.held).find((k) => k.endsWith(` outbox/${place}`)) ?? ''] ?? ''
/** What is shown of what is still kept. What arrived is shown a moment longer, until the conversation has it. */
const left = (place: string) => outboxAt(place).filter((s) => kept(place).includes(s.message.id))
const standing = (place: string) => left(place).map((s) => s.standing)
const empty = (place: string) => until(() => !kept(place), 'everything to have arrived')
const photo = (name = 'fridge.jpg') => {
  const file = path.join(dir, name)
  fs.writeFileSync(file, 'the fridge')
  return { name, type: 'image/jpeg', preview: file, read: async () => ({ body: new Blob(['the fridge']), name, uri: file }) }
}

if (mode === 'away') {
  await start()
  const chef = await newBot()
  const place = botPlace(chef)
  // In reach: at once, and shown as any message from the moment it is sent until the conversation has it.
  write(chef, 'hello')
  assert.deepEqual(standing(place), ['going'])
  await until(() => mainThread(now.threads, chef))
  await openThread(mainThread(now.threads, chef)!.id)
  await empty(place)
  assert.deepEqual(await said(chef), ['hello', 'Echo: hello'])
  const thread = mainThread(now.threads, chef)!.id
  await until(() => now.items[thread]?.length === 2)
  assert.deepEqual(outboxAt(place), [], 'the conversation has it')

  await goAway()
  write(chef, 'Dinner for six')
  write(chef, 'We are eight now')
  assert.deepEqual(standing(place), ['waiting', 'waiting'])
  await new Promise((r) => setTimeout(r, 400))
  assert.deepEqual(standing(place), ['waiting', 'waiting'])
  const before = asked.length
  await comeBack()
  await empty(place)
  assert.deepEqual((await said(chef)).slice(2), ['Dinner for six', 'We are eight now', 'Echo: We are eight now'])
  assert.equal(asked.slice(before).filter((a) => a === 'POST /api/outbox').length, 1, 'in one go')
  // Not in the conversation yet, which this has not been asked for again: still shown, as on their way.
  assert.deepEqual(outboxAt(place).map((s) => s.standing), ['going', 'going'])
  await openThread(thread)
  assert.deepEqual(outboxAt(place), [])
}

if (mode === 'closing') {
  await start()
  const chef = await newBot()
  write(chef, 'hello')
  await said(chef)
  fs.writeFileSync(path.join(dir, 'chef'), chef)
  await until(() => now.threads.some((t) => t.botId === chef))
  await saveCopyNow()
  await goAway()
  addFiles(botPlace(chef), chef, [photo()])
  await until(() => keptPhotos() === 1, 'the phone to have its own copy')
  write(chef, 'What can we cook?', writingAt(botPlace(chef)).files)
  // Closed in the middle of changing it, too: it is as it was, and what was added goes.
  beginChange(botPlace(chef), outboxAt(botPlace(chef)).at(-1)!.message.id)
  addFiles(changePlace(botPlace(chef)), chef, [photo('shelf.jpg')])
  await until(() => keptPhotos() === 2)
  saveUnsentNow()
  // The draft is as good as gone; nothing else is called before the app is closed.
  process.exit(0)
}
if (mode === 'reopened') {
  const chef = fs.readFileSync(path.join(dir, 'chef'), 'utf8')
  const place = botPlace(chef)
  // Opened with the computer out of reach: it is there to see.
  cut = true
  await start()
  await until(() => now?.loaded, 'the copy to be shown')
  assert.deepEqual(standing(place), ['waiting'])
  const [{ message }] = outboxAt(place)
  assert.equal(message.text, 'What can we cook?')
  assert.match(message.files[0].preview!, /^data:/)
  assert.equal(writingAt(changePlace(place)).text, '')
  assert.equal(keptPhotos(), 1)
  await comeBack()
  await empty(place)
  assert.deepEqual((await said(chef)).slice(2, 3), ['What can we cook?'])
  const conv = (await http('GET', '/api/state')).threads.find((t: any) => t.botId === chef)
  const { items } = await http('GET', `/api/threads/${conv.id}`)
  assert.equal(items.find((i: any) => i.data.text === 'What can we cook?').data.attachments[0].name, 'fridge.jpg')
  assert.equal(keptPhotos(), 0, 'the phone lets go of its copy')
  assert.ok(!Object.keys(unsent.held).some((k) => k.includes('outbox/')), 'and of the message')
}

if (mode === 'lost' || mode === 'older') {
  older = mode === 'older'
  await start()
  assert.equal(now.about.outbox, older ? undefined : true)
  const chef = await newBot()
  const place = botPlace(chef)
  let times = 0
  lose = (what) => what.startsWith('POST /api/') && /outbox$|messages$/.test(what) && times++ === 0
  write(chef, 'Dinner for six')
  await until(() => times > 0)
  await until(() => standing(place)[0] === 'waiting', 'it to be said that it has not arrived')
  await empty(place)
  assert.ok(older ? times === 1 : times === 2, `asked ${times} times`)
  assert.deepEqual(await said(chef), ['Dinner for six', 'Echo: Dinner for six'])
  // Several, which an older server is sent one by one.
  await goAway()
  write(chef, 'one')
  write(chef, 'two')
  await comeBack()
  await empty(place)
  assert.deepEqual((await said(chef)).slice(2), older ? ['one', 'Echo: one', 'two', 'Echo: two'] : ['one', 'two', 'Echo: two'])
  if (older) {
    // Its files are gone there after a day, and its bot with them: each is said as it is.
    await http('DELETE', `/api/bots/${chef}`).catch(() => {})
    keepToSend('bot:nobody', 'Nobody', { text: 'anyone?', files: [] })
    await until(() => standing('bot:nobody')[0] === 'refused')
    assert.deepEqual(outboxAt('bot:nobody')[0].message.refused, { why: 'gone', reason: 'No such bot' })
  }
}

/** Has the next message that is sent get there without its answer, and the connection go with it. */
async function sendUnanswered(send: () => void) {
  let took = false
  lose = (what) => /^POST .*(outbox|messages)$/.test(what) && !took && (took = true)
  send()
  await until(() => took, 'it to be sent')
  await goAway()
  lose = null
}

if (mode === 'looked') {
  // An older server is looked through for one it never answered, however much came after it.
  older = true
  await start()
  const chef = await newBot()
  const place = botPlace(chef)
  const times = async (text: string) => (await said(chef)).filter((s) => s === text).length
  await sendUnanswered(() => write(chef, 'Dinner for six'))
  await said(chef)
  // More than comes in one page: the newest of it says nothing of what came first.
  for (let n = 0; n < 4; n++) {
    await http('POST', `/api/bots/${chef}/messages`, { text: `${n} ${'x'.repeat(600_000)}` })
    await said(chef)
  }
  const conv = (await http('GET', '/api/state')).threads.find((t: any) => t.botId === chef)
  assert.equal((await http('GET', `/api/threads/${conv.id}?after=0`)).gap, true)
  await comeBack()
  await empty(place)
  const whole = (await http('GET', `/api/threads/${conv.id}?from=0`)).items
  assert.equal(whole.filter((i: any) => i.data.text === 'Dinner for six').length, 1)

  // One that never got there is sent, whatever waited with the same words by then and was read since.
  const pantry = await newBot('Pantry')
  write(pantry, '!slow')
  await until(() => mainThread(now.threads, pantry)?.status === 'running')
  write(pantry, 'Hello?')
  await until(() => now.queue.some((w) => w.message.text === 'Hello?'))
  let tries = 0
  drop = (what) => what.endsWith('messages') && what.startsWith('POST') && tries++ === 0
  write(pantry, 'Hello?')
  await until(() => tries > 0)
  await goAway()
  await said(pantry)
  await comeBack()
  await empty(botPlace(pantry))
  assert.deepEqual((await said(pantry)).filter((s) => s === 'Hello?').length, 2)

  // Nor is a photo taken for another one that was sent before it, which the bot is at, when neither has more of its own to tell it by.
  const larder = await newBot('Larder')
  const shelves = botPlace(larder)
  const show = async (name: string) => {
    addFiles(shelves, larder, [photo(name)])
    await until(() => writingAt(shelves).files[0]?.staged)
    write(larder, '!slow', writingAt(shelves).files)
    sent(shelves, writingAt(shelves).files.map((f) => f.id))
  }
  await show('top.jpg')
  await until(() => mainThread(now.threads, larder)?.status === 'running' && !kept(shelves))
  tries = 0
  await show('bottom.jpg')
  await until(() => tries > 0)
  await goAway()
  await comeBack()
  await empty(shelves)
  await said(larder)
  const shown = (await http('GET', `/api/threads/${mainThread(now.threads, larder)!.id}`)).items.flatMap((i: any) => i.data.role === 'user' ? i.data.attachments.map((a: any) => a.name) : [])
  assert.deepEqual(shown, ['top.jpg', 'bottom.jpg'])

  // In a channel too; and when the channel is not its owner's to see by then, it says so instead of trying for ever.
  await http('POST', '/api/channels', { name: 'pages', purpose: '', bots: [] })
  await until(() => now.channels.some((c) => c.id === 'pages'))
  const channel = channelPlace('pages')
  const post = (text: string) => keepToSend(channel, 'pages', { text, files: [], mentions: [] })
  tries = 0
  post('Dinner at eight')
  await until(() => tries > 0)
  await goAway()
  // Found among what came since, and not on its first page.
  for (const text of [...Array.from({ length: 120 }, (_, n) => `post ${n}`), 'Dinner at eight']) await http('POST', '/api/channels/pages/messages', { text })
  await comeBack()
  await empty(channel)
  const all = [...(await http('GET', '/api/channels/pages/messages?after=0')).messages, ...(await http('GET', '/api/channels/pages/messages')).messages]
  assert.equal(new Set(all.filter((m: any) => m.text === 'Dinner at eight').map((m: any) => m.id)).size, 1)
  await sendUnanswered(() => post('Anyone?'))
  deny = (what) => what === 'GET /api/channels/pages/messages'
  await comeBack()
  await until(() => standing(channel)[0] === 'refused', 'it to be said')
  assert.deepEqual(outboxAt(channel)[0].message.refused, { why: 'gone', reason: 'Not found' })
}

if (mode === 'unanswered') {
  // Sent with a photo and never answered; by the next start the photo waits nowhere any more.
  await start()
  const chef = await newBot()
  const place = botPlace(chef)
  addFiles(place, chef, [photo()])
  await until(() => writingAt(place).files[0]?.staged)
  await saveCopyNow()
  await sendUnanswered(() => write(chef, 'What can we cook?', writingAt(place).files))
  write(chef, 'We are eight', [])
  fs.writeFileSync(path.join(dir, 'chef'), chef)
  saveUnsentNow()
  for (const [key, value] of Object.entries(unsent.held)) unsent.held[key] = value.replace(/"stagedAt":\d+/g, '"stagedAt":1')
  unsent.write()
  fs.rmSync(photos, { recursive: true })
  process.exit(0)
}
if (mode === 'asking') {
  const chef = fs.readFileSync(path.join(dir, 'chef'), 'utf8')
  cut = true
  await start()
  await until(() => now?.loaded, 'the copy to be shown')
  assert.equal(outboxAt(botPlace(chef))[0].message.files[0].lost, true)
  await comeBack()
  await empty(botPlace(chef))
  assert.ok(!asked.some((a) => a.includes('attachments')), 'no file is sent again')
  const all = (await said(chef)).filter((s) => !s.startsWith('Echo'))
  assert.deepEqual(all, ['What can we cook?', 'We are eight'])
}

if (mode === 'trouble') {
  // Whatever stands in front of the server is in trouble as a photo goes up: nothing was said about the photo, so it waits, and what was written after it too.
  await start()
  const chef = await newBot()
  const place = botPlace(chef)
  await goAway()
  addFiles(place, chef, [photo()])
  await until(() => keptPhotos() === 1)
  write(chef, 'What can we cook?', writingAt(place).files)
  write(chef, 'We are eight')
  trouble = (what) => what.endsWith('/attachments')
  await comeBack()
  await new Promise((r) => setTimeout(r, 500))
  assert.ok(asked.some((a) => a.endsWith('/attachments')))
  assert.deepEqual(standing(place), ['waiting', 'waiting'])
  // A new connection is a new chance, without waiting any longer.
  trouble = null
  await goAway()
  await comeBack()
  await empty(place)
  assert.deepEqual((await said(chef)).filter((s) => !s.startsWith('Echo')), ['What can we cook?', 'We are eight'])
}

if (mode === 'rewritten') {
  // Changed after it may have got there: the other words are a message of their own, and never dropped as one that is there.
  await start()
  const chef = await newBot()
  const place = botPlace(chef)
  await sendUnanswered(() => write(chef, 'Dinner for six'))
  const [{ message }] = left(place)
  beginChange(place, message.id)
  saveChange(place, { text: 'Dinner for six', files: [] })
  assert.equal(left(place)[0].message.id, message.id, 'nothing was changed')
  beginChange(place, message.id)
  saveChange(place, { text: 'Dinner for eight', files: [] })
  assert.notEqual(left(place)[0].message.id, message.id)
  await comeBack()
  await empty(place)
  assert.deepEqual((await said(chef)).filter((s) => !s.startsWith('Echo')), ['Dinner for six', 'Dinner for eight'])

  // A file that did not go up stays to be seen to, as when a message is sent.
  await goAway()
  addFiles(place, chef, [photo(), photo('shelf.jpg')])
  await until(() => keptPhotos() === 2)
  const both = writingAt(place).files
  putDown(place, { text: 'something else', files: [] })
  write(chef, 'What can we cook?', both)
  beginChange(place, left(place)[0].message.id)
  const [good, bad] = writingAt(changePlace(place)).files
  putDown(changePlace(place), { files: [good, { ...bad, error: 'Too big' }] })
  saveChange(place, { text: 'What can we cook tonight?', files: [good] })
  assert.deepEqual(left(place)[0].message.files.map((f) => f.name), ['fridge.jpg'])
  assert.deepEqual([writingAt(place).text, writingAt(place).files.map((f) => [f.name, f.error])], ['something else', [['shelf.jpg', 'Too big']]])
  assert.equal(writingAt(changePlace(place)).files.length, 0)
  assert.equal(keptPhotos(), 2, 'the phone still has both')
}

if (mode === 'change') {
  await start()
  const chef = await newBot()
  const place = botPlace(chef)
  await goAway()
  for (const text of ['first', 'second', 'third', 'fourth']) write(chef, text)
  const [, second, third] = outboxAt(place).map((s) => s.message)
  deleteKept(place, third.id)
  // What else is being written there is left alone.
  assert.equal(beginChange(place, second.id)?.text, 'second')
  assert.equal(writingAt(place).text, '')
  addFiles(changePlace(place), chef, [photo()])
  await until(() => keptPhotos() === 1)
  endChange(place)
  assert.equal(keptPhotos(), 0, 'left as it was, what was added to it goes')
  assert.equal(outboxAt(place)[1].message.text, 'second')
  beginChange(place, second.id)
  await comeBack()
  await until(() => left(place).length === 2, 'the first to go')
  assert.deepEqual(left(place).map((s) => [s.message.text, s.standing, s.changing]), [['second', 'waiting', true], ['fourth', 'waiting', false]])
  addFiles(changePlace(place), chef, [photo('shelf.jpg')])
  await until(() => writingAt(changePlace(place)).files[0]?.staged)
  saveChange(place, { text: 'second, changed', files: writingAt(changePlace(place)).files })
  await empty(place)
  const all = await said(chef)
  assert.deepEqual(all.filter((s) => !s.startsWith('Echo')), ['first', 'second, changed', 'fourth'])
  assert.equal(writingAt(changePlace(place)).text, '')
  assert.equal(keptPhotos(), 0)
}

if (mode === 'refused') {
  await start()
  const chef = await newBot()
  const other = await newBot('Pantry')
  const place = botPlace(chef)
  await goAway()
  addFiles(place, chef, [photo()])
  await until(() => keptPhotos() === 1)
  write(chef, 'Dinner for six', writingAt(place).files)
  await http('DELETE', `/api/bots/${chef}`)
  await comeBack()
  await until(() => standing(place)[0] === 'refused', 'it to be refused')
  const [{ message }] = outboxAt(place)
  assert.equal(message.refused!.why, 'gone')
  // Tried again, it is asked again.
  tryAgain(place, message.id)
  assert.notEqual(standing(place)[0], 'refused')
  await until(() => standing(place)[0] === 'refused')
  moveTo(place, message.id, other)
  assert.deepEqual(outboxAt(place), [])
  const moved = writingAt(botPlace(other))
  assert.equal(moved.text, 'Dinner for six')
  assert.equal(moved.files[0].botId, other)
  assert.equal(keptPhotos(), 1, 'its photo goes along')

  // One that is no good says no to all that is sent with it: the others go all the same, in their order.
  const pantry = botPlace(other)
  await goAway()
  keepToSend(pantry, 'Pantry', { text: 'flour', files: [] })
  handIn({ id: 'short', to: { kind: 'bot', id: other, name: 'Pantry' }, text: 'no name to speak of', files: [], writtenAt: Date.now() })
  keepToSend(pantry, 'Pantry', { text: 'eggs', files: [] })
  await comeBack()
  await until(() => left(pantry).length === 1, 'the good ones to go')
  assert.deepEqual(left(pantry).map((s) => [s.message.text, s.standing, s.message.refused!.why]), [['no name to speak of', 'refused', 'other']])
  assert.deepEqual((await said(other)).filter((s) => !s.startsWith('Echo')), ['flour', 'eggs'])
}

if (mode === 'full') {
  await start()
  const chef = await newBot()
  const place = botPlace(chef)
  write(chef, '!slow')
  await until(() => mainThread(now.threads, chef)?.status === 'running')
  await goAway()
  const many = Array.from({ length: 13 }, (_, n) => `message ${n + 1}`)
  many.forEach((text) => write(chef, text))
  await comeBack()
  await until(() => standing(place).includes('full'), 'the queue to be full')
  await empty(place)
  assert.deepEqual((await said(chef)).filter((s) => s.startsWith('message')), many)

  // Its model gone, a message waits for it, which is not a failure.
  await http('PATCH', `/api/bots/${chef}`, { provider: 'nowhere' })
  await until(() => now.bots.find((b) => b.id === chef)?.provider === 'nowhere')
  write(chef, 'hello?')
  assert.deepEqual(standing(place), ['model'])
  await new Promise((r) => setTimeout(r, 300))
  assert.deepEqual(standing(place), ['model'])
  await http('PATCH', `/api/bots/${chef}`, { provider: 'mock' })
  await empty(place)
  assert.ok((await said(chef)).includes('hello?'))
}

if (mode === 'channel') {
  await start()
  const chef = await newBot()
  await http('POST', '/api/channels', { name: 'kitchen', purpose: '', bots: [chef] })
  await until(() => now.channels.some((c) => c.id === 'kitchen'))
  const place = channelPlace('kitchen')
  await goAway()
  addFiles(place, '', [photo()])
  await until(() => keptPhotos() === 1)
  keepToSend(place, 'kitchen', { text: '@Chef look', files: writingAt(place).files, mentions: [{ kind: 'bot', owner: person, botId: chef }] })
  keepToSend(place, 'kitchen', { text: 'Back at seven', files: [], mentions: [] })
  await comeBack()
  await empty(place)
  const { messages } = await http('GET', '/api/channels/kitchen/messages')
  const own = messages.filter((m: any) => m.author.kind === 'person')
  assert.deepEqual(own.map((m: any) => [m.text, m.files.map((f: any) => f.path)]), [['@Chef look', ['fridge.jpg']], ['Back at seven', []]])
  await until(async () => (await http('GET', '/api/state')).threads.some((t: any) => t.kind === 'channel' && t.botId === chef), 'the bot to be set to work')
  await goAway()
  keepToSend(place, 'kitchen', { text: 'too late', files: [], mentions: [] })
  await http('PATCH', '/api/channels/kitchen', { archived: true })
  await comeBack()
  await until(() => standing(place)[0] === 'refused')
  assert.equal(outboxAt(place)[0].message.refused!.why, 'archived')
}

if (mode === 'handed') {
  await start()
  const chef = await newBot()
  const place = botPlace(chef)
  const file = path.join(dir, 'shared.jpg')
  fs.writeFileSync(file, 'shared')
  const id = crypto.randomUUID()
  const given = { id, to: { kind: 'bot' as const, id: chef, name: 'Chef' }, text: 'from Photos', files: [{ uri: file, name: 'shared.jpg', type: 'image/jpeg' }], writtenAt: Date.now() - 60 * 60_000 }
  await goAway()
  // A copy is left from when the app was ended before it had written the message down.
  fs.writeFileSync(path.join(photos, `${id}-0.jpg`), 'half of it')
  assert.equal(handIn(given), true)
  assert.equal(handIn(given), true)
  assert.equal(outboxAt(place).length, 1)
  fs.rmSync(file)
  await comeBack()
  await empty(place)
  // Under the name it came with: one that got there before, without its app hearing, is not there twice, and its files do not go up again.
  fs.writeFileSync(file, 'shared')
  asked.length = 0
  handIn(given)
  await empty(place)
  assert.ok(!asked.some((a) => a.includes('attachments')))
  assert.deepEqual((await said(chef)).filter((s) => !s.startsWith('Echo')), ['from Photos'])
  const conv = (await http('GET', '/api/state')).threads.find((t: any) => t.botId === chef)
  const [first] = (await http('GET', `/api/threads/${conv.id}`)).items
  assert.equal(first.data.sentId, id)
  assert.ok(Math.abs(first.data.late.sent - first.data.late.written - 60 * 60_000) < 60_000)
  // One whose file is gone is not taken, and nothing of it stays.
  assert.equal(handIn({ ...given, id: crypto.randomUUID(), files: [{ uri: path.join(dir, 'none.jpg'), name: 'none.jpg', type: 'image/jpeg' }] }), false)
  assert.equal(kept(place), '')

  // With no room to write it down, whoever handed it in keeps it, until there is.
  await goAway()
  const later = { ...given, id: crypto.randomUUID(), text: 'no room yet', files: [] }
  full = true
  assert.equal(handIn(later), false)
  assert.equal(handIn(later), false)
  assert.equal(outboxAt(place).filter((s) => s.message.id === later.id).length, 1)
  full = false
  assert.equal(handIn(later), true)
  assert.ok(kept(place).includes(later.id))
  await comeBack()
  await empty(place)
  // It goes from memory as well, and handed in once more after that it is still there once.
  const never = { ...given, id: crypto.randomUUID(), text: 'never any room', files: [] }
  await goAway()
  full = true
  assert.equal(handIn(never), false)
  await comeBack()
  await until(async () => (await said(chef)).includes(never.text))
  full = false
  assert.equal(handIn(never), true)
  await empty(place)
  assert.deepEqual((await said(chef)).filter((s) => !s.startsWith('Echo')), ['from Photos', 'no room yet', 'never any room'])
}
saveUnsentNow()
process.exit(0)
