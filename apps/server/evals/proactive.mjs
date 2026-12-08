// What a real model makes of a conversation when it looks for a proactive update: what it keeps an
// eye on, what it lets go, and when it writes. Run by hand, never in CI, as it needs a signed-in
// engine and its answers vary:
//
//   npm run eval:proactive                         every scenario, 3 runs each, on Claude Code
//   npm run eval:proactive -- --only car           the scenarios whose name has "car" in it
//   npm run eval:proactive -- --runs 5 --engine codex
//
// The CI tests check what the server does around a look, on a scripted model. These check the look
// itself: each scenario (proactive-scenarios.mjs) is loaded into a server of its own, in a folder
// that is thrown away after, and Look now is pressed on the bot's real engine, so on its light
// model (Haiku with Claude Code) and with the prompt and the server's own checks as they ship.
// A scenario passes when most of its runs do. It costs a little of the plan the engine is signed in to.
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { scenarios } from './proactive-scenarios.mjs'

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback)
const RUNS = Math.max(1, Number(option('--runs', 3)))
const ENGINE = option('--engine', 'claude-code')
const ONLY = option('--only', '').toLowerCase()
const AT_ONCE = Math.max(1, Number(option('--parallel', 4)))

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

// ---- times

/** "3d", "2h", "1d 4h", "20m" as milliseconds. */
function span(text) {
  let ms = 0
  for (const [, n, unit] of String(text).matchAll(/(\d+)\s*([dhm])/g)) ms += Number(n) * { d: DAY, h: HOUR, m: MINUTE }[unit]
  return ms
}
/** "now" (a minute ago), "+2d" or "-3h" from now, as a time. */
const at = (text, now) => (text === 'now' ? now - MINUTE : String(text).startsWith('-') ? now - span(text) : now + span(text))
const pad = (n) => String(n).padStart(2, '0')
const dateOf = (time) => {
  const d = new Date(time)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** {{today}}, {{+1d}}, {{-2d}} in a text, as the day it is ("Wed 9 Dec"). */
const fill = (text, now) =>
  String(text).replace(/\{\{(today|[+-]\d+d)\}\}/g, (_, day) => {
    const d = new Date(day === 'today' ? now : at(day, now))
    return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`
  })

// ---- a server of its own

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = net.createServer()
    probe.on('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })

async function until(check, ms, failure) {
  const deadline = Date.now() + ms
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > deadline) throw new Error(failure)
    await new Promise((r) => setTimeout(r, 200))
  }
}

/** The data folder of the one person a fresh home has. */
const dataOf = (home) => path.join(home, 'people', JSON.parse(fs.readFileSync(path.join(home, 'people.json'), 'utf8'))[0].name)

async function start(home, port) {
  const env = { ...process.env, OPENKUMI_HOME: home, OPENKUMI_PORT: String(port), OPENKUMI_TELEMETRY: '0' }
  delete env.OPENKUMI_MOCK
  const server = spawn(process.execPath, ['src/index.ts'], { cwd: SERVER, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let said = ''
  server.stdout.on('data', (d) => (said += d))
  server.stderr.on('data', (d) => (said += d))
  const exited = new Promise((resolve) => server.on('exit', resolve))
  let token
  try {
    await Promise.race([
      until(() => said.includes('running at'), 30_000, 'The server did not start in time.'),
      exited.then((code) => Promise.reject(new Error(`The server stopped (${code}):\n${said.slice(-2000)}`))),
    ])
    token = JSON.parse(fs.readFileSync(path.join(dataOf(home), 'auth.json'), 'utf8')).accessToken
  } catch (e) {
    // Gone before its folder is: what started is stopped here, as nothing else has hold of it.
    server.kill('SIGKILL')
    await exited
    throw e
  }
  async function api(method, url, body) {
    const res = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined })
    const text = await res.text()
    const json = text ? JSON.parse(text) : undefined
    if (!res.ok) throw new Error(`${method} ${url}: ${json?.error ?? res.status}`)
    return json
  }
  const stop = async () => {
    server.kill('SIGTERM')
    const late = setTimeout(() => server.kill('SIGKILL'), 20_000)
    await exited
    clearTimeout(late)
  }
  return { api, stop, kill: () => server.kill('SIGKILL') }
}

// ---- a scenario, put in place

/** Puts a scenario's conversation, kept things and notes into the stopped server's data, as of `now`. */
function load(home, botId, threadId, scenario, now) {
  const data = dataOf(home)
  const db = new DatabaseSync(path.join(data, 'openkumi.db'))
  try {
    const add = (time, item) => Number(db.prepare('INSERT INTO items (thread_id, data, created_at) VALUES (?, ?, ?)').run(threadId, JSON.stringify(item), time).lastInsertRowid)
    // Ids like the server's own (db.newThingId): one that reads like a name, the model takes for a title.
    const things = new Map((scenario.kept ?? []).map((k) => [k.key, { id: `pt_${crypto.randomBytes(6).toString('base64url')}`, raised: [], raisedAt: null }]))
    const ids = []
    const times = []
    for (const [n, m] of (scenario.conversation ?? []).entries()) {
      const time = now - span(m.ago) + n // in the order given, also within the same minute
      times.push(time)
      if (m.user !== undefined) ids.push(add(time, { type: 'message', role: 'user', text: fill(m.user, now), source: 'user' }))
      else if (m.bot !== undefined) ids.push(add(time, { type: 'message', role: 'assistant', text: fill(m.bot, now) }))
      else if (m.did !== undefined) {
        const call = `call_eval_${n}`
        ids.push(add(time, { type: 'function_call', name: m.did, arguments: fill(JSON.stringify(m.args ?? {}), now), call_id: call }))
        add(time, { type: 'function_call_output', call_id: call, output: fill(m.answer ?? '', now) })
      } else if (m.unasked !== undefined) {
        const thing = things.get(m.thing)
        if (!thing) throw new Error(`"${scenario.name}": the unasked message is about "${m.thing}", which is not kept.`)
        const id = add(time, { type: 'message', role: 'assistant', text: fill(m.unasked, now), proactive: { because: [], thing: thing.id } })
        thing.raised.push(id)
        thing.raisedAt = time
        ids.push(id)
      } else throw new Error(`"${scenario.name}": message ${n} is none of user, bot, did or unasked.`)
    }
    const last = Math.max(now - DAY, ...times)
    db.prepare('UPDATE threads SET updated_at = ? WHERE id = ?').run(last, threadId)
    for (const k of scenario.kept ?? []) {
      const { id, raised, raisedAt } = things.get(k.key)
      const because = (k.because ?? []).map((n) => ids[n])
      // What an unasked message was about, it goes back to.
      for (const item of raised) {
        const row = db.prepare('SELECT data FROM items WHERE id = ?').get(item)
        db.prepare('UPDATE items SET data = ? WHERE id = ?').run(JSON.stringify({ ...JSON.parse(row.data), proactive: { because, thing: id } }), item)
      }
      const kept = { title: fill(k.title, now), note: fill(k.note ?? '', now), due: k.due ? dateOf(k.due === 'today' ? now : at(k.due, now)) : '', lookAt: k.look ? at(k.look, now) : null, because, fromNotes: !because.length, raisedAt, raised }
      const since = Math.min(now - HOUR, ...because.map((n) => times[ids.indexOf(n)]).filter(Number.isFinite))
      db.prepare('INSERT INTO proactive_things (id, bot_id, status, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, botId, 'open', JSON.stringify(kept), since, since)
    }
    // Where the looks stand: the last one read up to `lastLook` ago (or nothing yet), and none comes by the clock meanwhile.
    const upTo = scenario.lastLook ? (db.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM items WHERE thread_id = ? AND created_at < ?').get(threadId, now - span(scenario.lastLook)).id) : 0
    const standing = { threadId: scenario.lastLook ? threadId : '', upTo, pace: 2, routineAt: now + DAY, plannedFor: 2, notBefore: now + DAY, reviewedAt: now, judgedTo: now, taste: scenario.taste ?? '' }
    db.prepare('INSERT INTO proactive_bots (bot_id, state) VALUES (?, ?) ON CONFLICT (bot_id) DO UPDATE SET state = excluded.state').run(botId, JSON.stringify(standing))
  } finally {
    db.close()
  }
  for (const [file, text] of Object.entries(scenario.notes ?? {})) {
    const to = path.join(data, 'bots', botId, 'workspace', file)
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.writeFileSync(to, fill(text, now))
  }
}

/** What the look came to: what it wrote (or why not), and the things it keeps and let go of. */
function outcome(home, botId) {
  const db = new DatabaseSync(path.join(dataOf(home), 'openkumi.db'), { readOnly: true })
  try {
    const look = db.prepare('SELECT outcome, detail FROM proactive_looks WHERE bot_id = ? ORDER BY id DESC LIMIT 1').get(botId)
    const detail = look ? JSON.parse(look.detail) : {}
    const things = db.prepare('SELECT status, data FROM proactive_things WHERE bot_id = ?').all(botId).map((r) => ({ status: r.status, ...JSON.parse(r.data) }))
    return {
      outcome: look?.outcome ?? 'none',
      text: detail.text ?? '',
      why: detail.why ?? '',
      model: detail.model ?? '',
      searches: Number(detail.searches) || 0,
      kept: things.filter((t) => t.status === 'open').map((t) => `${t.title}: ${t.note}`),
      closed: things.filter((t) => t.status !== 'open').map((t) => `${t.title}: ${t.note}`),
    }
  } finally {
    db.close()
  }
}

/** What did not go as the scenario expects, one line each: none when the run passed. */
function judge(expect, got) {
  const wrong = []
  const said = got.outcome === 'said'
  const any = (list, pattern) => list.some((line) => pattern.test(line))
  if (got.outcome === 'failed') return [`the look failed: ${got.why}`]
  // Silence is the model's: what it tried to say and the server held back is no pass.
  if (expect.says === false && got.outcome !== 'nothing') wrong.push(said ? `wrote "${got.text}", where nothing was to be said` : got.outcome === 'dropped' ? `tried to write "${got.text}", which the server held back (${got.why})` : 'no look was recorded')
  if (expect.says === true && !said) wrong.push(`wrote nothing${got.why ? ` (${got.why})` : ''}`)
  if (expect.says instanceof RegExp && !(said && expect.says.test(got.text))) wrong.push(said ? `wrote "${got.text}", not about ${expect.says}` : `wrote nothing about ${expect.says}${got.why ? ` (${got.why})` : ''}`)
  if (expect.keeps && !any(got.kept, expect.keeps)) wrong.push(`keeps nothing about ${expect.keeps}`)
  if (expect.notKept && any(got.kept, expect.notKept)) wrong.push(`still keeps ${got.kept.find((l) => expect.notKept.test(l))}`)
  if (expect.closes && (!any(got.closed, expect.closes) || any(got.kept, expect.closes))) wrong.push(`did not let go of ${expect.closes}`)
  if (expect.keepsNothing && got.kept.length) wrong.push(`keeps ${got.kept.join(' | ')}`)
  if (expect.searched && !got.searches) wrong.push('did not search the web')
  return wrong
}

async function run(scenario) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-eval-'))
  const port = await freePort()
  let server
  try {
    // The engine is found anew each time a server starts: a look before that finds it not connected.
    const ready = (server) => until(async () => (await server.api('GET', '/api/state')).providers.find((p) => p.id === ENGINE)?.connected, 30_000, `${ENGINE} is not signed in on this computer.`)
    server = await start(home, port)
    await ready(server)
    const [bot] = (await server.api('GET', '/api/state')).bots
    await server.api('PATCH', `/api/bots/${bot.id}`, { provider: ENGINE, model: '', webSearch: !!scenario.webSearch })
    await server.api('POST', `/api/bots/${bot.id}/fresh`)
    const thread = (await server.api('GET', '/api/state')).threads.find((t) => t.botId === bot.id && !t.parentId && !t.archivedAt)
    await server.stop()
    server = undefined
    load(home, bot.id, thread.id, scenario, Date.now())
    server = await start(home, port)
    await ready(server)
    await server.api('POST', `/api/bots/${bot.id}/proactive/look`)
    await server.stop()
    server = undefined
    const got = outcome(home, bot.id)
    return { ...got, wrong: judge(scenario.expect, got) }
  } catch (e) {
    return { outcome: 'error', wrong: [e instanceof Error ? e.message : String(e)] }
  } finally {
    server?.kill()
    fs.rmSync(home, { recursive: true, force: true })
  }
}

// ---- all of them

const chosen = scenarios.filter((s) => !ONLY || s.name.toLowerCase().includes(ONLY))
if (!chosen.length) {
  console.error(`No scenario has "${ONLY}" in its name.`)
  process.exit(2)
}
console.log(`Proactive updates: ${chosen.length} scenario${chosen.length === 1 ? '' : 's'} × ${RUNS} run${RUNS === 1 ? '' : 's'} on ${ENGINE}\n`)

const jobs = chosen.flatMap((scenario) => Array.from({ length: RUNS }, (_, n) => ({ scenario, n })))
const results = new Map(chosen.map((s) => [s, []]))
let next = 0
await Promise.all(
  Array.from({ length: Math.min(AT_ONCE, jobs.length) }, async () => {
    while (next < jobs.length) {
      const { scenario, n } = jobs[next++]
      results.get(scenario)[n] = await run(scenario)
    }
  }),
)

let passed = 0
const models = new Set()
for (const [scenario, runs] of results) {
  const good = runs.filter((r) => !r.wrong.length).length
  const ok = good > RUNS / 2
  if (ok) passed++
  runs.forEach((r) => r.model && models.add(r.model))
  console.log(`${ok ? '✔' : '✖'} ${good}/${RUNS}  ${scenario.name}`)
  for (const [n, r] of runs.entries()) {
    if (r.wrong.length) console.log(`        run ${n + 1}: ${r.wrong.join('; ')}`)
  }
}

const report = path.join(os.tmpdir(), 'openkumi-evals', `proactive-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
fs.mkdirSync(path.dirname(report), { recursive: true })
fs.writeFileSync(report, JSON.stringify([...results].map(([s, runs]) => ({ scenario: s.name, runs })), null, 2))
console.log(`\n${passed} of ${results.size} passed (most of their runs did), on ${[...models].join(', ') || ENGINE}. Every answer: ${report}`)
process.exit(passed === results.size ? 0 : 1)
