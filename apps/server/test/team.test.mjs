// What Stats › Team View is told (src/team.ts): who wrote to whom and when, the automations that
// ran, the subagents bots sent out, the questions bots put to the owner and the superpowers they
// used, and never what anyone wrote. The test runs its own server on the scripted model.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, test } from 'node:test'

const dataOf = (home) => path.join(home, 'people', JSON.parse(fs.readFileSync(path.join(home, 'people.json'), 'utf8'))[0].name)
const PORT = 5390 + Math.floor(Math.random() * 90)
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-team-'))

// A page for web_fetch to read: a tool a bot used, counted as "web pages".
const page = http.createServer((_, res) => res.writeHead(200, { 'Content-Type': 'text/plain' }).end('A page.'))
await new Promise((resolve) => page.listen(0, '127.0.0.1', resolve))

const server = spawn(process.execPath, ['src/index.ts'], {
  env: { ...process.env, OPENKUMI_HOME: home, OPENKUMI_PORT: String(PORT), OPENKUMI_MOCK: '1', OPENKUMI_TELEMETRY: '0', OPENKUMI_PRICES_URL: '' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const exited = new Promise((resolve) => server.on('exit', resolve))
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => String(d).includes('running at') && resolve())
  exited.then((code) => reject(new Error(`server exited with ${code}`)))
})
const token = JSON.parse(fs.readFileSync(path.join(dataOf(home), 'auth.json'), 'utf8')).accessToken
after(async () => {
  server.kill('SIGTERM')
  await exited
  page.close()
  fs.rmSync(home, { recursive: true, force: true })
})

async function api(method, url, body) {
  const res = await fetch(`http://127.0.0.1:${PORT}${url}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined })
  const json = await res.json()
  if (!res.ok) throw new Error(`${method} ${url}: ${json.error}`)
  return json
}
async function until(check, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > deadline) throw new Error('Condition was not met in time')
    await new Promise((r) => setTimeout(r, 50))
  }
}
async function settle(threadId) {
  return until(async () => {
    const { thread } = await api('GET', `/api/threads/${threadId}`)
    return thread.status !== 'running'
  })
}
const fresh = async (botId) => (await api('POST', `/api/bots/${botId}/fresh`)).id
async function say(threadId, text) {
  await api('POST', `/api/threads/${threadId}/messages`, { text })
  await settle(threadId)
}
const quiet = async () => until(async () => !(await api('GET', '/api/state')).threads.some((t) => t.status === 'running'))

test('the team: who wrote to whom and how often, what ran, and nothing anyone wrote', async () => {
  const before = await api('GET', '/api/team')
  const kumi = before.bots[0]
  assert.equal(kumi.name, 'Kumi')
  assert.ok(kumi.look?.creature && kumi.joined > 0)
  assert.ok(before.to - before.from >= 29 * 24 * 3600e3, 'thirty days when none are asked for')

  const planner = await api('POST', '/api/bots', { name: 'Planner', provider: 'mock' })
  const writer = await api('POST', '/api/bots', { name: 'Writer', provider: 'mock' })
  const scout = await api('POST', '/api/bots', { name: 'Scout', provider: 'mock' })
  const id = await fresh(planner.id)
  await say(id, `!tool message_bot ${JSON.stringify({ bot_id: writer.id, message: '!say The secret plan is ready.', reply_wanted: true })}`)
  await say(id, `!tool message_bot ${JSON.stringify({ bot_id: scout.id, message: 'Look around for us.' })}`)
  await say(id, `!tool ask_user ${JSON.stringify({ questions: [{ question: 'Which colour?', options: ['Red', 'Blue'] }] })}`)
  await say(id, '!tool spawn_subagent {"name":"Look","task":"!say done"}')
  await say(id, `!tool web_fetch ${JSON.stringify({ url: `http://127.0.0.1:${page.address().port}/` })}`)
  const run = await api('POST', '/api/automations', { botId: writer.id, title: 'Morning draft', prompt: `!tool message_bot ${JSON.stringify({ bot_id: scout.id, message: '!say Seen.', reply_wanted: true })}`, trigger: { kind: 'time', schedule: { type: 'daily', time: '09:00', days: [] } } })
  await api('POST', `/api/automations/${run.id}/run`)
  await quiet()

  // An answer to an approval card is posted as the owner's, but it is not a message they wrote.
  const db = new DatabaseSync(path.join(dataOf(home), 'openkumi.db'))
  db.prepare('INSERT INTO items (thread_id, data, created_at) VALUES (?, ?, ?)').run(id, JSON.stringify({ type: 'message', role: 'user', source: 'user', text: 'Approved.', approval: { answer: 'yes' } }), Date.now())
  db.close()

  const got = await api('GET', '/api/team?days=7')
  const of = (kind) => got.events.filter((e) => e.kind === kind)
  assert.equal(of('mine').filter((e) => e.to === planner.id).length, 5, 'each message the owner wrote the planner')
  assert.deepEqual(of('message').map((e) => [e.from, e.to, e.ask]), [[planner.id, writer.id, true], [planner.id, scout.id, false], [writer.id, scout.id, true]], 'what a run sent counts once')
  assert.deepEqual(of('question').map((e) => e.from), [planner.id])
  assert.deepEqual(of('helper').map((e) => e.bot), [planner.id])
  assert.deepEqual(of('run').map((e) => [e.bot, e.title]), [[writer.id, 'Morning draft']])
  assert.deepEqual(got.powers.filter((p) => p.bot === planner.id).map((p) => [p.power, p.uses]), [['web-pages', 1]])
  assert.deepEqual(got.events.map((e) => e.at), got.events.map((e) => e.at).toSorted((a, b) => a - b), 'oldest first')
  assert.ok(got.bots.some((b) => b.id === writer.id && b.name === 'Writer' && !b.gone))
  const words = JSON.stringify(got)
  for (const said of ['secret plan', 'Look around', 'Which colour', 'Drafted', 'done']) assert.ok(!words.includes(said), `"${said}" is not sent`)

  // A bot whose id changes keeps what it did, under its new id.
  await api('POST', `/api/bots/${scout.id}/move`, { id: 'ranger' })
  // A deleted bot stays, by the name it had, with what was written to it.
  await api('DELETE', `/api/bots/${writer.id}`)
  const later = await api('GET', '/api/team')
  assert.deepEqual(later.events.filter((e) => e.kind === 'message').map((e) => e.to), [writer.id, 'ranger'])
  const gone = later.bots.find((b) => b.id === writer.id)
  assert.equal(gone?.gone, true)
  assert.equal(gone?.name, 'Writer')
  assert.ok(gone.look?.creature, 'drawn with a look of its own')
  assert.ok(!later.bots.some((b) => b.id === scout.id), 'the old id is not a bot of its own')

  // One day is the last 24 hours.
  const day = await api('GET', '/api/team?days=1')
  assert.ok(Math.abs(day.to - day.from - 24 * 3600e3) < 1000)
})
