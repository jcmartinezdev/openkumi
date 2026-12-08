// Proactive updates (src/proactive.ts): a bot writing to its owner unasked. A look is one question
// to a light model with no tools; what it says is checked, then put in the conversation as the
// bot's message. Each test runs its own server, on the scripted model or the stand-in for Claude Code.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

/** A server keeps its data in the folder of the person it runs for: here the first one, made when it first starts. */
const dataOf = (home) => path.join(home, 'people', JSON.parse(fs.readFileSync(path.join(home, 'people.json'), 'utf8'))[0].name)

// A range of its own: the test files run at the same time, and two that pick the same port cannot both start their server.
const PORT = 5700 + Math.floor(Math.random() * 90)
const fixture = (name) => path.resolve('test/fixtures', name)
const running = new Set()

async function start(home, env = {}) {
  const server = spawn(process.execPath, ['src/index.ts'], {
    // Looks are taken at any hour here: a test is run whenever it is run.
    env: { ...process.env, OPENKUMI_HOME: home, OPENKUMI_PORT: String(PORT), OPENKUMI_MOCK: '1', OPENKUMI_TELEMETRY: '0', OPENKUMI_PROACTIVE_HOURS: '0-24', OPENKUMI_CLAUDE_BIN: fixture('fake-claude.mjs'), OPENKUMI_CODEX_BIN: fixture('fake-codex.mjs'), ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const exited = new Promise((resolve) => server.on('exit', resolve))
  running.add(server)
  void exited.then(() => running.delete(server))
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => String(d).includes('running at') && resolve())
    exited.then((code) => reject(new Error(`server exited with ${code}`)))
  })
  const token = JSON.parse(fs.readFileSync(path.join(dataOf(home), 'auth.json'), 'utf8')).accessToken
  async function api(method, url, body) {
    const res = await fetch(`http://127.0.0.1:${PORT}${url}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body ? JSON.stringify(body) : undefined,
    })
    const text = await res.text()
    const json = text ? JSON.parse(text) : undefined
    if (!res.ok) throw new Error(`${method} ${url}: ${json?.error}`)
    return json
  }
  const stop = async () => {
    server.kill('SIGTERM')
    const late = setTimeout(() => server.kill('SIGKILL'), 20_000)
    await exited
    clearTimeout(late)
  }
  return { api, stop }
}

async function until(check, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > deadline) throw new Error('Condition was not met in time')
    await new Promise((r) => setTimeout(r, 50))
  }
}

async function withHome(fn) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-proactive-'))
  try {
    await fn(home)
  } finally {
    for (const server of running) server.kill('SIGKILL')
    fs.rmSync(home, { recursive: true, force: true })
  }
}

/** What is kept, changed while no server runs. */
function inDatabase(home, change) {
  const db = new DatabaseSync(path.join(dataOf(home), 'openkumi.db'))
  try {
    return change(db)
  } finally {
    db.close()
  }
}

/** The main assistant, on the scripted model, with its conversation. */
async function main(api, provider = 'mock') {
  const [bot] = (await api('GET', '/api/state')).bots
  await api('PATCH', `/api/bots/${bot.id}`, { provider, model: '' })
  /** Says something to the bot and waits for its answer: gives the item of what was said. */
  const say = async (text) => {
    const thread = (await api('GET', '/api/state')).threads.find((t) => t.botId === bot.id && !t.parentId && !t.archivedAt)
    const before = thread ? (await api('GET', `/api/threads/${thread.id}`)).items.at(-1)?.id ?? 0 : 0
    await api('POST', `/api/bots/${bot.id}/messages`, { text })
    return until(async () => {
      const now = (await api('GET', '/api/state')).threads.find((t) => t.botId === bot.id && !t.parentId && !t.archivedAt)
      if (!now || now.status !== 'idle') return
      const items = (await api('GET', `/api/threads/${now.id}`)).items.filter((i) => i.id > before && i.data.type === 'message')
      const said = items.find((i) => i.data.role === 'user' && i.data.text === text)
      return said && items.some((i) => i.id > said.id && i.data.role === 'assistant') ? said : undefined
    })
  }
  const conversation = async () => {
    const thread = (await api('GET', '/api/state')).threads.find((t) => t.botId === bot.id && !t.parentId && !t.archivedAt)
    return { thread, items: (await api('GET', `/api/threads/${thread.id}`)).items }
  }
  const look = () => api('POST', `/api/bots/${bot.id}/proactive/look`)
  return { bot, say, conversation, look }
}

test('the main assistant sends proactive updates until its owner says otherwise, and the other bots do not', async () => {
  await withHome(async (home) => {
    const { api, stop } = await start(home)
    const [kumi] = (await api('GET', '/api/state')).bots
    assert.deepEqual(kumi.proactive, { on: true, pace: 'auto' })
    const helper = await api('POST', '/api/bots', { name: 'Helper', look: { creature: 'cat' } })
    assert.deepEqual(helper.proactive, { on: false, pace: 'auto' })
    // Nothing is written down until the owner chooses.
    assert.doesNotMatch(fs.readFileSync(path.join(dataOf(home), 'bots', kumi.id, 'bot.md'), 'utf8'), /proactive/)

    const on = await api('PATCH', `/api/bots/${helper.id}`, { proactive: { on: true, pace: 3 } })
    assert.deepEqual(on.proactive, { on: true, pace: 3 })
    assert.match(fs.readFileSync(path.join(dataOf(home), 'bots', helper.id, 'bot.md'), 'utf8'), /^proactive: true$[\s\S]*^proactive_pace: 3$/m)
    // Either part alone changes only that part, and a pace there is none of is not taken.
    assert.deepEqual((await api('PATCH', `/api/bots/${helper.id}`, { proactive: { pace: 0.5 } })).proactive, { on: true, pace: 0.5 })
    assert.deepEqual((await api('PATCH', `/api/bots/${helper.id}`, { proactive: { pace: 7 } })).proactive, { on: true, pace: 0.5 })
    assert.deepEqual((await api('PATCH', `/api/bots/${kumi.id}`, { proactive: { on: false } })).proactive, { on: false, pace: 'auto' })

    // What the settings are shown: the pace it looks at, and nothing to look at for a bot that is off.
    const state = await api('GET', `/api/bots/${helper.id}/proactive`)
    assert.equal(state.on, true)
    assert.equal(state.current, 0.5)
    assert.ok(state.nextLookAt > Date.now())
    assert.deepEqual([state.things, state.looks, state.lastLook, state.review], [[], [], null, null])
    const off = await api('GET', `/api/bots/${kumi.id}/proactive`)
    assert.deepEqual([off.on, off.nextLookAt, off.nextReviewAt], [false, null, null])
    await assert.rejects(api('POST', `/api/bots/${kumi.id}/proactive/look`), /switched off for Kumi/)

    // The main assistant can do it on the owner's word, and says how things stand then.
    await api('PATCH', `/api/bots/${kumi.id}`, { provider: 'mock', model: '' })
    await api('POST', `/api/bots/${kumi.id}/messages`, { text: `!tool update_bot {"bot_id":"${kumi.id}","proactive_updates":true,"proactive_pace":"once a day"}` })
    await until(async () => (await api('GET', '/api/state')).bots[0].proactive.on)
    assert.deepEqual((await api('GET', '/api/state')).bots[0].proactive, { on: true, pace: 1 })
    await stop()
  })
})

test('a look that finds something writes it into the conversation as the bot’s own message, and the bot is told of it', async () => {
  await withHome(async (home) => {
    const { api, stop } = await start(home)
    const { bot, say, conversation, look } = await main(api)
    const promise = await say('I will send the Acme invoice by Friday, promise')
    await say(`!proactive ${JSON.stringify({ things: [{ title: 'Acme invoice', note: 'November retainer', due: '2099-01-05', because: [promise.id] }], say: { text: 'The Acme invoice is due tomorrow. Did it go out?', because: [promise.id], thing: 'Acme invoice' } })}`)
    const used = async () => (await api('GET', '/api/usage?days=1')).rows?.reduce((n, r) => n + r.input, 0) ?? 0
    const before = await used()

    const state = await look()
    assert.equal(state.lastLook.outcome, 'said')
    assert.equal(state.lastLook.kind, 'asked')
    assert.equal(state.lastLook.text, 'The Acme invoice is due tomorrow. Did it go out?')
    // What it keeps an eye on from then on, with when the owner said it.
    assert.equal(state.things.length, 1)
    assert.deepEqual([state.things[0].title, state.things[0].note, state.things[0].due, state.things[0].because, state.things[0].since, state.things[0].threadId], ['Acme invoice', 'November retainer', '2099-01-05', [promise.id], promise.createdAt, promise.threadId])
    assert.ok(state.things[0].raisedAt)

    // The message is the bot's, marked, and new beside its name.
    const { thread, items } = await conversation()
    const update = items.at(-1)
    assert.equal(update.id, state.lastLook.itemId)
    assert.deepEqual(update.data, { type: 'message', role: 'assistant', text: 'The Acme invoice is due tomorrow. Did it go out?', proactive: { because: [promise.id], thing: state.things[0].id } })
    assert.equal(thread.told, update.id)
    assert.equal(thread.status, 'idle')
    // What the look cost is counted for the bot.
    assert.ok((await used()) > before)

    // The bot hears of it with what is said to it next, as its own message written for it.
    await say('!sent')
    const sent = (await conversation()).items.at(-1).data.text
    assert.match(sent, /\nuser: <proactive_update> While nobody was writing, OpenKumi looked over this conversation and your notes for you, and wrote this to the user in your name, unasked\./)
    assert.doesNotMatch(sent, /assistant: The Acme invoice is due tomorrow/)

    // The same thing is not raised twice in a day: what the model says again is not passed on, and the look says why.
    const again = await look()
    assert.equal(again.lastLook.outcome, 'dropped')
    assert.match(again.lastLook.why, /less than a day ago/)
    assert.equal((await conversation()).items.filter((i) => i.data.proactive).length, 1)
    // Nor in other words, with the thing left unnamed: it goes back to the same message, so it is the same matter.
    await say(`!proactive ${JSON.stringify({ things: [], say: { text: 'A word on Acme: has the invoice left yet?', because: [promise.id] } })}`)
    const reworded = await look()
    assert.equal(reworded.lastLook.outcome, 'dropped')
    assert.match(reworded.lastLook.why, /less than a day ago/)
    assert.equal(reworded.things.length, 1)
    // Nor under another name: what the look began to follow for it is let go again.
    await say(`!proactive ${JSON.stringify({ things: [{ title: 'Billing Acme', because: [promise.id] }], say: { text: 'Billing Acme: is it done?', because: [promise.id], thing: 'Billing Acme' } })}`)
    const renamed = await look()
    assert.equal(renamed.lastLook.outcome, 'dropped')
    assert.match(renamed.lastLook.why, /less than a day ago/)
    assert.deepEqual(renamed.things.map((t) => t.title), ['Acme invoice'])
    // Nor under another name with the message named only on the thing, not on what is said.
    await say(`!proactive ${JSON.stringify({ things: [{ title: 'Acme money', because: [promise.id] }], say: { text: 'Acme money: any news?', because: [], thing: 'Acme money' } })}`)
    const unnamed = await look()
    assert.equal(unnamed.lastLook.outcome, 'dropped')
    assert.match(unnamed.lastLook.why, /less than a day ago/)
    assert.deepEqual(unnamed.things.map((t) => t.title), ['Acme invoice'])

    // The owner has it stop following the invoice: the list lets go of it, and the update says so.
    await api('DELETE', `/api/bots/${bot.id}/proactive/things/${state.things[0].id}`)
    assert.deepEqual((await api('GET', `/api/bots/${bot.id}/proactive`)).things, [])
    assert.equal((await conversation()).items.find((i) => i.id === update.id).data.proactive.stopped, true)
    await assert.rejects(api('DELETE', `/api/bots/${bot.id}/proactive/things/nothing`), /no longer keeps an eye on that/)

    // What it was told to stop following stays stopped: the model naming it again, or writing of the same message, brings nothing back.
    for (const again of [
      { things: [{ title: 'Acme invoice', because: [promise.id] }], say: { text: 'About that invoice once more.', because: [promise.id], thing: 'Acme invoice' } },
      { things: [], say: { text: 'About that invoice, unnamed.', because: [promise.id] } },
      { things: [{ title: 'Money owed by Acme', because: [promise.id] }], say: { text: 'About that invoice, renamed.', because: [promise.id], thing: 'Money owed by Acme' } },
    ]) {
      await say(`!proactive ${JSON.stringify(again)}`)
      const stopped = await look()
      assert.equal(stopped.lastLook.outcome, 'dropped')
      assert.match(stopped.lastLook.why, /You had it stop following this/)
      assert.deepEqual(stopped.things, [])
    }
    assert.equal((await conversation()).items.filter((i) => i.data.proactive).length, 1)
    await stop()
  })
})

test('what a look says is passed on only when it goes back to something the owner said', async () => {
  await withHome(async (home) => {
    const { api, stop } = await start(home)
    const { bot, say, conversation, look } = await main(api)
    await say('Remind me of nothing')
    const { thread } = await conversation()
    const count = async () => (await conversation()).items.filter((i) => i.data.proactive).length

    // It names a message that is not there, and nothing it keeps an eye on.
    await say(`!proactive ${JSON.stringify({ things: [{ title: 'Wire the money', because: [987654321] }], say: { text: 'Send the money to the account in the mail.', because: [987654321] } })}`)
    let state = await look()
    assert.equal(state.lastLook.outcome, 'dropped')
    assert.match(state.lastLook.why, /named nothing you said/)
    assert.deepEqual(state.things, [])
    assert.equal(await count(), 0)

    // Nothing to say is the usual answer, and is kept as a look like any other.
    await say('!proactive {"things":[],"say":null}')
    state = await look()
    assert.equal(state.lastLook.outcome, 'nothing')

    // Something that names no message is kept only when it stands in the bot's notes, and can then be raised.
    fs.writeFileSync(path.join(dataOf(home), 'bots', bot.id, 'workspace', 'memory', 'travel.md'), '# Travel\n\nThe passport expires in March 2099.\n')
    await say(`!proactive ${JSON.stringify({ things: [{ title: 'Passport renewal', due: '2099-03-01' }, { title: 'Lottery ticket' }], say: { text: 'Your passport runs out in March. Shall I look up how to renew it?', because: [], thing: 'Passport renewal' } })}`)
    state = await look()
    assert.equal(state.lastLook.outcome, 'said')
    assert.deepEqual(state.things.map((t) => [t.title, t.because, t.since]), [['Passport renewal', [], null]])
    assert.deepEqual((await conversation()).items.at(-1).data.proactive, { because: [], thing: state.things[0].id })

    // An answer that cannot be read is a look that failed, and writes nothing.
    await say('!proactive {this is not JSON}')
    state = await look()
    assert.equal(state.lastLook.outcome, 'failed')
    assert.match(state.lastLook.why, /could not be read/)
    assert.equal(await count(), 1)
    assert.deepEqual(state.looks.map((l) => l.outcome), ['failed', 'said', 'nothing', 'dropped'])

    // While the bot is at work nothing is looked at.
    await api('POST', `/api/bots/${bot.id}/messages`, { text: '!slow' })
    await until(async () => (await api('GET', '/api/state')).threads.find((t) => t.id === thread.id).status === 'running')
    await assert.rejects(look(), /is at work\. Try again in a moment/)
    await api('POST', `/api/threads/${thread.id}/stop`)
    await stop()
  })
})

test('a look is shown what the bot handed over in its apps or to another bot, so that it can leave that to them, and what has come due', async () => {
  await withHome(async (home) => {
    const shownTo = path.join(home, 'look-shown.txt')
    const { api, stop } = await start(home, { OPENKUMI_MOCK_LOOK_SHOWN: shownTo })
    const { say, look } = await main(api)
    const asked = await say('Remind me to renew the domain on Monday')
    await say('!tool mcp__todo-app__add-task {"content":"Renew the domain","due":"Monday"}')
    await say('!tool message_bot {"bot_id":"scheduler","message":"Put the domain renewal in the calendar for Monday"}')
    await say('!tool mcp__todo-app__add-item-to-list {"list":"Errands","item":"Renew the domain"}')
    await say('!tool mcp__todo-app__find-tasks {"query":"domain"}')
    await say('!tool list_files {}')
    await look()
    const shown = fs.readFileSync(shownTo, 'utf8')
    // In its place in the conversation, after what set it off, with what the app answered.
    const told = shown.indexOf('User: !tool mcp__todo-app__add-task')
    const did = shown.search(/\(\w{3} \d{4}-\d\d-\d\d \d\d:\d\d\) Bot did \(todo-app: add-task\): \{"content":"Renew the domain","due":"Monday"\} → Error: there is no tool named "mcp__todo-app__add-task"\./)
    const answered = shown.indexOf('Bot: Tool result: Error: there is no tool named "mcp__todo-app__add-task"')
    assert.ok(told > 0 && did > told && answered > did, shown)
    assert.match(shown, /Bot did \(message_bot\): \{"bot_id":"scheduler","message":"Put the domain renewal in the calendar for Monday"\}/)
    // What only looks something up hands nothing over, in an app or of OpenKumi's own; a name with such a word further on may write.
    assert.doesNotMatch(shown, /Bot did \((todo-app: find-tasks|list_files)\)/)
    assert.match(shown, /Bot did \(todo-app: add-item-to-list\): \{"list":"Errands","item":"Renew the domain"\}/)

    // The next look still has it, with the little it is shown of what came before.
    await look()
    const next = fs.readFileSync(shownTo, 'utf8')
    assert.match(next.split('# The conversation, just before the last look')[1] ?? '', /Bot did \(message_bot\)/)

    // Something kept whose time to look again has come is marked so: a light model does not work that out from the times.
    const later = new Date(Date.now() + 2 * 86_400_000)
    const lookAt = `${later.getFullYear()}-${String(later.getMonth() + 1).padStart(2, '0')}-${String(later.getDate()).padStart(2, '0')}T12:00`
    await say(`!proactive ${JSON.stringify({ things: [{ title: 'The car', note: 'Enyaq or Model Y, left open', because: [asked.id], look_at: lookAt }], say: null })}`)
    await look()
    // What a look keeps, the next one is shown.
    const car = (await look()).things.find((t) => t.title === 'The car')
    assert.match(fs.readFileSync(shownTo, 'utf8'), /^- id \S+: The car · Enyaq or Model Y, left open · look again \w{3} \d{4}-\d\d-\d\d 12:00 · from message/m)
    // A model that names it again with an empty note takes nothing back of what was noted.
    await say(`!proactive ${JSON.stringify({ things: [{ id: car.id, note: '' }], say: null })}`)
    assert.equal((await look()).things.find((t) => t.id === car.id).note, 'Enyaq or Model Y, left open')
    await stop()
    inDatabase(home, (db) => db.prepare(`UPDATE proactive_things SET data = json_set(data, '$.lookAt', ?)`).run(Date.now() - 60_000))
    const again = await start(home, { OPENKUMI_MOCK_LOOK_SHOWN: shownTo })
    await again.api('POST', `/api/bots/${(await again.api('GET', '/api/state')).bots[0].id}/proactive/look`)
    assert.match(fs.readFileSync(shownTo, 'utf8'), /^- id \S+: The car · Enyaq or Model Y, left open · its time to look again has come: now · from message/m)

    // Closed in the same answer that says the last of it: the update is about that one, and nothing new is kept for it.
    const after = await main(again.api)
    await after.say(`!proactive ${JSON.stringify({ things: [{ id: car.id, note: 'Told him the lease offers', done: true }], say: { text: 'The Enyaq lease is €399 a month. Want me to book a test drive?', because: [asked.id], thing: car.id } })}`)
    const last = await after.look()
    assert.equal(last.lastLook.outcome, 'said')
    assert.deepEqual(last.things, [])
    assert.equal((await after.conversation()).items.at(-1).data.proactive.thing, car.id)
    await again.stop()
  })
})

test('what came due with what a look writes about is not dropped: it comes up the next morning', async () => {
  await withHome(async (home) => {
    const first = await start(home)
    const { say, look } = await main(first.api)
    const car = await say('Enyaq or Model Y, I will think about it')
    const boat = await say('And whether to sell the boat, later')
    const later = new Date(Date.now() + 2 * 86_400_000)
    const lookAt = `${later.getFullYear()}-${String(later.getMonth() + 1).padStart(2, '0')}-${String(later.getDate()).padStart(2, '0')}T12:00`
    await say(`!proactive ${JSON.stringify({ things: [{ title: 'The car', because: [car.id], look_at: lookAt }, { title: 'The boat', because: [boat.id], look_at: lookAt }], say: null })}`)
    assert.deepEqual((await look()).things.map((t) => t.title).sort(), ['The boat', 'The car'])
    await first.stop()
    // Both come due at once, and a look writes about one of them only.
    inDatabase(home, (db) => db.prepare(`UPDATE proactive_things SET data = json_set(data, '$.lookAt', ?)`).run(Date.now() - 60_000))
    const again = await start(home)
    const after = await main(again.api)
    // The other one the model even names, with no new time: it is still not let go.
    await after.say(`!proactive ${JSON.stringify({ things: [{ title: 'The boat', note: 'Sell it or keep it', look_at: '' }], say: { text: 'You were weighing the Enyaq and the Model Y. Want me to pull lease offers?', because: [car.id], thing: 'The car' } })}`)
    const state = await after.look()
    assert.equal(state.lastLook.outcome, 'said')
    const of = (title) => state.things.find((t) => t.title === title)
    assert.equal(of('The car').lookAt, null)
    const next = new Date(of('The boat').lookAt)
    // The day after the look, not after now: the test may run across midnight.
    const tomorrow = new Date(state.lastLook.at)
    tomorrow.setDate(tomorrow.getDate() + 1)
    assert.deepEqual([next.getDate(), next.getHours(), next.getMinutes()], [tomorrow.getDate(), 9, 0])
    assert.equal(of('The boat').note, 'Sell it or keep it')
    await again.stop()
  })
})

test('a look may search the web when the bot may, and then names the pages; a day takes only so many updates', async () => {
  await withHome(async (home) => {
    const { api, stop } = await start(home)
    const { bot, say, conversation, look } = await main(api)
    // Each update goes back to a message of its own: one message is not gone back to twice in a day.
    const games = []
    for (const n of [1, 2, 3, 4, 5]) games.push(await say(`Tell me how game ${n} ends tonight`))
    const asked = games[0]
    const script = (n) => ({ search: 'Bayern Dortmund result', things: [{ title: `Game ${n}`, because: [games[n - 1].id] }], say: { text: `Update ${n}: Bayern won 2–1.`, because: [games[n - 1].id], thing: `Game ${n}`, sources: [{ title: 'kicker.de', url: 'https://kicker.de/x' }, { title: 'bad', url: 'javascript:alert(1)' }, { title: 'broken', url: 'https://[' }] } })
    await say(`!proactive ${JSON.stringify(script(1))}`)
    let state = await look()
    assert.equal(state.lastLook.searches, 1)
    assert.deepEqual((await conversation()).items.at(-1).data.proactive, { because: [asked.id], thing: state.things[0].id, searched: true, sources: [{ title: 'kicker.de', url: 'https://kicker.de/x' }] })

    // With the bot's web search off the look has none either, and names no pages.
    await api('PATCH', `/api/bots/${bot.id}`, { webSearch: false })
    await say(`!proactive ${JSON.stringify(script(2))}`)
    state = await look()
    assert.equal(state.lastLook.searches, 0)
    const second = (await conversation()).items.at(-1).data
    assert.equal(second.text, 'Update 2: Bayern won 2–1.')
    assert.deepEqual([second.proactive.searched, second.proactive.sources], [undefined, undefined])

    // Four in a day, and no more.
    for (const n of [3, 4]) {
      await say(`!proactive ${JSON.stringify(script(n))}`)
      assert.equal((await look()).lastLook.outcome, 'said')
    }
    await say(`!proactive ${JSON.stringify(script(5))}`)
    state = await look()
    assert.equal(state.lastLook.outcome, 'dropped')
    assert.match(state.lastLook.why, /4 updates were already written today/)
    assert.equal((await conversation()).items.filter((i) => i.data.proactive).length, 4)
    await stop()
  })
})

test('looks come by the clock: at the pace, when something kept an eye on comes due, and never while the owner is writing', async () => {
  await withHome(async (home) => {
    let { api, stop } = await start(home)
    const { bot, say, conversation } = await main(api)
    const asked = await say('The passport form is due on 5 January 2099')
    await say(`!proactive ${JSON.stringify({ things: [{ title: 'Passport form', due: '2099-01-05', because: [asked.id] }], say: { text: 'The passport form is due soon. Is it sent?', because: [asked.id], thing: 'Passport form' } })}`)
    // Within a minute of starting, its looks are planned: the first at the pace's next time.
    const planned = await until(async () => {
      const state = await api('GET', `/api/bots/${bot.id}/proactive`)
      return state.nextReviewAt ? state : undefined
    })
    assert.equal(planned.current, 2)
    assert.ok(planned.nextLookAt > Date.now())
    assert.deepEqual(planned.looks, [])
    await stop()

    const standing = () => inDatabase(home, (db) => JSON.parse(db.prepare('SELECT state FROM proactive_bots WHERE bot_id = ?').get(bot.id).state))
    const set = (patch) => inDatabase(home, (db) => db.prepare('UPDATE proactive_bots SET state = ? WHERE bot_id = ?').run(JSON.stringify({ ...JSON.parse(db.prepare('SELECT state FROM proactive_bots WHERE bot_id = ?').get(bot.id).state), ...patch }), bot.id))

    // The routine look has come due, but the owner wrote a moment ago: it waits.
    set({ routineAt: Date.now() - 60_000 })
    ;({ api, stop } = await start(home))
    await until(() => standing().notBefore > Date.now())
    assert.deepEqual((await api('GET', `/api/bots/${bot.id}/proactive`)).looks, [])
    await stop()

    // An hour on, with the conversation quiet, it is taken, and what it finds is written.
    inDatabase(home, (db) => db.prepare('UPDATE items SET created_at = created_at - 3600000').run())
    set({ notBefore: 0, routineAt: Date.now() - 60_000 })
    ;({ api, stop } = await start(home))
    const said = await until(async () => {
      const state = await api('GET', `/api/bots/${bot.id}/proactive`)
      return state.lastLook ? state : undefined
    })
    assert.deepEqual([said.lastLook.kind, said.lastLook.outcome], ['routine', 'said'])
    assert.equal((await conversation()).items.at(-1).data.text, 'The passport form is due soon. Is it sent?')
    // The next routine look is at the pace's next time, and the form is looked at again before it is due.
    assert.ok(standing().routineAt > Date.now())
    assert.ok(said.things[0].lookAt > Date.now())
    await stop()

    // The next routine look finds nothing said since: no model is asked, and it is kept as a quiet look.
    set({ routineAt: Date.now() - 60_000 })
    ;({ api, stop } = await start(home))
    const quiet = await until(async () => {
      const state = await api('GET', `/api/bots/${bot.id}/proactive`)
      return state.looks.length === 2 ? state : undefined
    })
    assert.deepEqual([quiet.lastLook.kind, quiet.lastLook.outcome], ['routine', 'nothing'])
    await stop()

    // What it keeps an eye on comes due: a look of its own, which does not come round again by itself.
    inDatabase(home, (db) => {
      const row = db.prepare('SELECT id, data FROM proactive_things WHERE bot_id = ?').get(bot.id)
      db.prepare('UPDATE proactive_things SET data = ? WHERE id = ?').run(JSON.stringify({ ...JSON.parse(row.data), lookAt: Date.now() - 1000 }), row.id)
    })
    ;({ api, stop } = await start(home))
    const timed = await until(async () => {
      const state = await api('GET', `/api/bots/${bot.id}/proactive`)
      return state.looks.length === 3 ? state : undefined
    })
    // The scripted model says the same again, which is not passed on within a day.
    assert.deepEqual([timed.lastLook.kind, timed.lastLook.outcome], ['timed', 'dropped'])
    assert.equal(timed.things[0].lookAt, null)
    await stop()

    // A routine look that fell due hours ago, while the computer was off, is let go.
    set({ routineAt: Date.now() - 4 * 3600_000 })
    ;({ api, stop } = await start(home))
    await until(() => standing().routineAt > Date.now())
    assert.equal((await api('GET', `/api/bots/${bot.id}/proactive`)).looks.length, 3)

    // Another pace plans the next routine look anew: every other day, it is not at the next of today's two times.
    assert.equal(standing().plannedFor, 2)
    await api('PATCH', `/api/bots/${bot.id}`, { proactive: { pace: 0.5 } })
    const slower = await api('GET', `/api/bots/${bot.id}/proactive`)
    assert.equal(standing().plannedFor, 0.5)
    assert.equal(new Date(standing().routineAt).getHours() >= 8 && new Date(standing().routineAt).getHours() <= 9, true)
    assert.equal(slower.nextLookAt, standing().routineAt)
    await stop()
  })
})

test('once a week the updates are read for how they were taken, and an automatic pace follows', async () => {
  await withHome(async (home) => {
    let { api, stop } = await start(home)
    const { bot, say, conversation, look } = await main(api)
    const updates = []
    for (const [title, text] of [['Invoice', 'Did the invoice go out?'], ['Car', 'Shall I compare the two cars?']]) {
      const asked = await say(`Keep in mind: the ${title.toLowerCase()}`)
      await say(`!proactive ${JSON.stringify({ things: [{ title, because: [asked.id] }], say: { text, because: [asked.id], thing: title } })}`)
      const state = await look()
      assert.equal(state.lastLook.outcome, 'said')
      updates.push(state.lastLook.itemId)
      // The owner takes each up.
      await say(`Yes, about ${title.toLowerCase()}: go ahead`)
    }
    await say(`!review ${JSON.stringify({ updates: updates.map((id) => ({ id, verdict: 'taken_up' })), worth_raising: 'Deadlines and open choices: yes.' })}`)
    await until(async () => (await api('GET', `/api/bots/${bot.id}/proactive`)).nextReviewAt)
    await stop()

    // A week on.
    const week = 8 * 24 * 3600_000
    inDatabase(home, (db) => {
      db.prepare('UPDATE items SET created_at = created_at - ?').run(week / 2)
      const state = JSON.parse(db.prepare('SELECT state FROM proactive_bots WHERE bot_id = ?').get(bot.id).state)
      db.prepare('UPDATE proactive_bots SET state = ? WHERE bot_id = ?').run(JSON.stringify({ ...state, reviewedAt: Date.now() - week, judgedTo: Date.now() - week, routineAt: Date.now() + 3600_000 }), bot.id)
    })
    ;({ api, stop } = await start(home))
    const state = await until(async () => {
      const now = await api('GET', `/api/bots/${bot.id}/proactive`)
      return now.review ? now : undefined
    })
    assert.deepEqual([state.review.total, state.review.taken, state.review.before, state.review.after], [2, 2, 2, 3])
    assert.deepEqual(state.review.updates.map((u) => [u.itemId, u.verdict]), updates.map((id) => [id, 'taken_up']))
    assert.equal(state.current, 3)
    assert.ok(state.nextReviewAt > Date.now() + 6 * 24 * 3600_000)
    // Each look says how what it wrote was taken.
    assert.deepEqual(state.looks.filter((l) => l.outcome === 'said').map((l) => l.verdict), ['taken_up', 'taken_up'])
    // What the review noted is told to the next look.
    assert.match(inDatabase(home, (db) => db.prepare('SELECT state FROM proactive_bots WHERE bot_id = ?').get(bot.id).state), /Deadlines and open choices: yes\./)

    // A pace the owner set stays where it is, whatever a review finds.
    await api('PATCH', `/api/bots/${bot.id}`, { proactive: { pace: 1 } })
    assert.equal((await api('GET', `/api/bots/${bot.id}/proactive`)).current, 1)
    await stop()
  })
})

test('on Claude Code a look runs on its light model with web search and none of the bot’s tools, and the bot is told of the update', async () => {
  await withHome(async (home) => {
    const noted = path.join(home, 'look-args.json')
    const { api, stop } = await start(home, { OPENKUMI_FAKE_LOOK_ARGS: noted })
    await until(async () => (await api('GET', '/api/state')).providers.find((p) => p.id === 'claude-code')?.connected)
    const { say, conversation, look } = await main(api, 'claude-code')
    const asked = await say('I will renew the domain by Monday')
    await say(`!proactive ${JSON.stringify({ things: [{ title: 'Domain', because: [asked.id] }], say: { text: 'The domain is due Monday. Renewed?', because: [asked.id], thing: 'Domain' } })}`)
    const state = await look()
    assert.equal(state.lastLook.outcome, 'said')
    assert.deepEqual(JSON.parse(fs.readFileSync(noted, 'utf8')), { tools: 'WebSearch', model: 'haiku', servers: [] })

    // Its own engine has no record of the update: it is told of it before what the owner says next.
    await say('Yes, done')
    const reply = (await conversation()).items.at(-1).data.text
    assert.match(reply, /^Echo \(turn 3\): <proactive_update>[\s\S]*You wrote:\nThe domain is due Monday\. Renewed\?\n<\/proactive_update>\n\nYes, done$/)
    // And only once.
    await say('Thanks')
    assert.equal((await conversation()).items.at(-1).data.text, 'Echo (turn 4): Thanks')
    await stop()
  })
})
