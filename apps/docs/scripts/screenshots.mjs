// Takes the pictures of the app in the docs (src/assets/screenshots) again, from the app as it is
// now. The desktop app runs from the source with a home of its own that is thrown away afterwards,
// like the website's pictures (apps/marketing/scripts/screenshots.mjs), and its bots run on the
// same stand-in for the `claude` program (apps/marketing/scripts/stage-engine.mjs). Each scene is
// taken in light and in dark, on a Retina screen, and kept as WebP.
//   npm run screenshots -w @openkumi/docs
//   npm run screenshots -w @openkumi/docs -- queue palette        (only these)
//   npm run screenshots -w @openkumi/docs -- --explore            (set up, then take orders, below)
// With --explore it sets everything up, opens the app and listens on a socket file in its temporary
// folder (printed when it is ready; no network port, so no web page can reach it) for code to run
// with the helpers here in scope, which is how a new scene is worked out:
//   curl -s --unix-socket <socket> http://x -d 'await go("/automations"); return snap("look")'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { _electron } from 'playwright-core'
import qrcode from 'qrcode-generator'
import sharp from 'sharp'

/** A server keeps its data in the folder of the person it runs for: the one named, or the first in its list of people. */
const dataOf = (home, person) => path.join(home, 'people', person ?? JSON.parse(fs.readFileSync(path.join(home, 'people.json'), 'utf8'))[0].name)

const here = path.resolve(import.meta.dirname, '..')
const root = path.resolve(here, '../..')
const desktop = path.join(root, 'apps/desktop')
const SERVER = path.join(root, 'apps/server/src/index.ts')
const CLI = path.join(root, 'apps/server/src/cli.ts')
const STAGE = path.join(root, 'apps/marketing/scripts/stage-engine.mjs')
const OUT = path.join(here, 'src/assets/screenshots')
const args = process.argv.slice(2)
const EXPLORE = args.includes('--explore')
const only = args.filter((a) => !a.startsWith('--'))
/** While exploring, the scenes asked for by name; otherwise those on the command line, or all. */
let forced = null
const wanted = (scene) => (forced ? forced.includes(scene) : !EXPLORE && (!only.length || only.includes(scene)))

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-docs-shots-'))
const home = path.join(tmp, 'home')
/** Whether nothing listens on a port here, so that another session's server is never taken for ours. */
const free = (port) => new Promise((resolve) => {
  const probe = net.createServer().once('error', () => resolve(false))
  probe.listen(port, () => probe.close(() => resolve(true)))
})
/** A port that is free, with the one after it (a server takes its port and the next, for webhooks). */
async function freePair(from) {
  for (let port = from + Math.floor(Math.random() * 400); ; port += 2) if ((await free(port)) && (await free(port + 1))) return port
}
const PORT = await freePair(4900)
// Another computer of Alex's to pair with, for the pictures of environments: a second server here.
const MINI = { home: path.join(tmp, 'mini'), port: await freePair(5400) }
// Someone else with bots on this computer, for the channel the two share: Sam, whose server gets its port when Sam is added.
const SAM = { home, person: 'sam', port: 0 }
const env = {
  ...process.env,
  OPENKUMI_HOME: home,
  OPENKUMI_PORT: String(PORT),
  OPENKUMI_DESKTOP_DATA: path.join(tmp, 'app'),
  OPENKUMI_DESKTOP_HIDDEN: '1',
  OPENKUMI_DESKTOP_YES: '1',
  OPENKUMI_TELEMETRY: '0',
  // The docs are in English, and so are their pictures, whatever this computer's language.
  OPENKUMI_LANGUAGE: 'en',
  // The vault's key in a folder that goes with the rest, and not in this Mac's keychain.
  OPENKUMI_VAULT_KEYS: path.join(tmp, 'keys'),
  // A mailbox in a file stands in for every mail server (apps/server/src/mail/tools.ts), for the mail a bot asks to send.
  OPENKUMI_FAKE_MAILBOX: path.join(tmp, 'mailbox.json'),
  // Whose bots they are: someone, and not whoever runs this.
  OPENKUMI_NAME: 'alex',
  // And the computer they are on, as it is called at the top of the sidebar: Alex's, not this one.
  OPENKUMI_COMPUTER_NAME: 'Alex’s MacBook Air',
  OPENKUMI_CLAUDE_BIN: STAGE,
  // Only Claude Code is there, whatever else is installed here.
  OPENKUMI_CODEX_BIN: path.join(tmp, 'none'),
  OPENKUMI_GROK_BIN: path.join(tmp, 'none'),
  OPENKUMI_AGY_BIN: path.join(tmp, 'none'),
  OPENKUMI_OPENCODE_BIN: path.join(tmp, 'none'),
}
delete env.ELECTRON_RUN_AS_NODE
delete env.OPENKUMI_DEV_URL
delete env.OPENKUMI_MOCK

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function until(check, what, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const found = await check()
    if (found) return found
    if (Date.now() > deadline) throw new Error(`Gave up waiting for ${what}`)
    await sleep(250)
  }
}
const up = () => fetch(`http://127.0.0.1:${PORT}/api/hello`).then((r) => r.ok, () => false)
/** Asks the server, or with `at` another one: the "Mac mini" the app pairs with, or Sam's on this computer. */
async function api(method, url, body, at = { home, port: PORT }) {
  const token = JSON.parse(fs.readFileSync(path.join(dataOf(at.home, at.person), 'auth.json'), 'utf8')).accessToken
  const res = await fetch(`http://127.0.0.1:${at.port}${url}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
  if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${await res.text()}`)
  return res.status === 204 ? null : res.json()
}
const state = () => api('GET', '/api/state')
const itemsOf = async (threadId) => (await api('GET', `/api/threads/${threadId}`)).items.map((item) => item.data)
const idle = () => until(async () => (await state()).threads.every((t) => t.status !== 'running'), 'every bot to finish')
/** Says something to a bot and waits for the answer that has `words` in it. */
async function say(botId, text, words) {
  const thread = await api('POST', `/api/bots/${botId}/messages`, { text })
  await until(async () => (await itemsOf(thread.id)).some((d) => d.type === 'message' && d.role === 'assistant' && d.text.includes(words)), `${botId} to answer "${words}"`)
  await idle()
  return thread
}

// The bots in the pictures: the website's crew.
const CREW = [
  { name: 'Researcher', emoji: '🔬', description: 'Digs into questions, compares options and cites its sources.', look: { creature: 'cat', color: 'periwinkle', hat: 'grad', extra: 'glasses', clothes: 'navy' }, model: '', effort: 'high' },
  { name: 'Inbox', emoji: '📬', description: 'Sorts mail and drafts the replies.', look: { creature: 'bunny', color: 'lemon', hat: 'cap', extra: 'none', clothes: 'teal' }, model: 'sonnet' },
  { name: 'Chef', emoji: '🍳', description: 'Plans the week’s meals and the shopping.', look: { creature: 'blob', color: 'tangerine', hat: 'chef', extra: 'bowtie', clothes: 'red' }, model: 'sonnet' },
  { name: 'Travel', emoji: '✈️', description: 'Finds flights and keeps the itinerary.', look: { creature: 'bug', color: 'mint', hat: 'beanie', extra: 'scarf', clothes: 'purple' }, model: 'sonnet' },
]

const HOUR = 3_600_000
const bots = {}

/** Everything the pictures show, made through the server's own API before the app opens. */
async function setUp() {
  const kumi = (await state()).bots[0]
  await api('PATCH', `/api/bots/${kumi.id}`, { provider: 'claude-code' })
  bots.kumi = kumi
  for (const { name, ...rest } of CREW) bots[name.toLowerCase()] = await api('POST', '/api/bots', { name, provider: 'claude-code', ...rest })

  await say(kumi.id, 'Can you move my dentist appointment to Thursday afternoon?', 'Thursday at 16:30')
  // That one is an earlier conversation, set aside with Start fresh, for the list of them.
  await api('POST', `/api/bots/${kumi.id}/fresh`)
  // Said in passing two days ago (age() moves it there): what a proactive update goes back to. Updates are
  // off until their scene, so that none arrives in the middle of another one.
  await api('PATCH', `/api/bots/${kumi.id}`, { proactive: { on: false } })
  await say(kumi.id, 'My passport runs out in February. I have to renew it before the Lisbon trip.', 'book that first')
  await say(kumi.id, 'What is on the front page of Hacker News? Show me the five most discussed as a table.', 'most discussed')
  await say(bots.inbox.id, 'Anything in my inbox that needs me today?', 'drafted replies')
  await say(bots.inbox.id, 'Answer the landlord for me.', 'once you’ve picked')
  await say(bots.chef.id, 'What can I cook tonight with what’s in the fridge?', '35 minutes')
  await say(bots.travel.id, 'Find the trains from Lisbon to Porto on Saturday morning and keep them for the trip.', 'Alfa Pendular')
  await say(bots.chef.id, 'Show me what we spent on food each week this month.', 'the third week')
  await say(kumi.id, 'Can you ask Travel to find a hotel in Lisbon for the last weekend of March? Under €160 a night, near the river.', 'Shall I ask it')
  await say(bots.researcher.id, 'Lisbon, Porto or Seville for a long weekend at the end of March? Compare the weather, getting there from Berlin and what a decent hotel costs, then pick one for me.', 'My pick: Lisbon')

  // Its instructions, changed by the bot when told, for the history of its folder.
  await say(bots.chef.id, 'From now on, never suggest anything with mushrooms.', 'no mushrooms')

  // Files in Chef's folder, for the explorer.
  const files = {
    'memory/tastes.md': '# Tastes\n\n- No mushrooms.\n- Likes it spicy; Sam does not.\n- Vegetarian on weekdays.\n',
    'memory/kitchen.md': '# Kitchen\n\n- Oven runs hot: take 10 °C off.\n- No microwave.\n',
    'files/shopping-list.md': '# Shopping list\n\n- Peppers (3)\n- Courgette\n- Feta, 200 g\n- Lemons\n- Couscous\n- Greek yoghurt\n',
    'files/favourites.md': '# Favourites\n\n- Roast vegetables with feta and lemon couscous\n- Dal with spinach\n- Fish tacos on Fridays\n',
    'files/plans/week-48.md': '# Week 48\n\n| Day | Dinner |\n|---|---|\n| Mon | Dal with spinach |\n| Tue | Roast vegetables, feta, couscous |\n| Wed | Leftovers |\n| Thu | Fish tacos |\n',
    'files/plans/week-49.md': '# Week 49\n\n| Day | Dinner |\n|---|---|\n| Mon | Minestrone |\n| Tue | Shakshuka |\n',
  }
  for (const [file, text] of Object.entries(files)) await api('PUT', `/api/bots/${bots.chef.id}/file?path=${encodeURIComponent(file)}`, { content: text })
  // And two that are not notes, for how the Workspace shows them: a table, and a PDF with words in it.
  await api('PUT', `/api/bots/${bots.chef.id}/file?path=${encodeURIComponent('files/budget/food-november.csv')}`, { content: 'Week,From,Groceries,Eating out,Total\n45,2 Nov,62,22,84\n46,9 Nov,58,13,71\n47,16 Nov,71,92,163\n48,23 Nov,66,22,88\n' })
  const receipts = path.join(dataOf(home), 'bots', bots.chef.id, 'workspace/files/receipts')
  fs.mkdirSync(receipts, { recursive: true })
  fs.writeFileSync(path.join(receipts, 'market-14-november.pdf'), RECEIPT)

  // The vault: keys and a login, for its page.
  for (const s of [
    { name: 'github', sites: ['api.github.com'], value: 'github_pat_11ABCDEFG0123456789abcdef', what: 'GitHub token, read-only' },
    { name: 'openweather', sites: ['api.openweathermap.org'], value: 'b6c1e0f3a2d94e7c8f5a1b2c3d4e5f60', what: 'OpenWeather API key' },
    { name: 'amadeus', sites: ['api.amadeus.com'], value: 'AmXq7rT2vLk9sD3fG8hJ1pZw', what: 'Amadeus flight search key', for: 'travel' },
    { sites: ['www.ryanair.com'], user: 'alex@example.com', value: 'correct-horse-battery-staple', page: 'https://www.ryanair.com/gb/en/login' },
  ]) await api('POST', `/api/bots/${s.user || s.for ? bots.travel.id : kumi.id}/secrets`, s).catch((e) => console.warn(`No secret ${s.name ?? s.sites[0]}: ${e.message}`))

  // Superpowers: three of the everyday ones for Researcher.
  for (const power of ['weather', 'exchange-rates', 'holidays']) await api('PUT', `/api/bots/${bots.researcher.id}/superpowers/${power}`, { on: true })

  // Automations: each kind of start.
  await api('POST', '/api/automations', { botId: bots.chef.id, title: 'Plan next week’s dinners', prompt: 'Plan dinners for next week from what I like and what is in season, and put the shopping list in my notes.', trigger: { kind: 'time', schedule: { type: 'daily', time: '17:00', days: [0] } } })
  const briefing = await api('POST', '/api/automations', { botId: bots.inbox.id, title: 'Morning briefing', prompt: 'Go through what came in overnight and tell me what needs me today.', trigger: { kind: 'time', schedule: { type: 'daily', time: '07:30', days: [1, 2, 3, 4, 5] } } })
  await api('POST', '/api/automations', { botId: bots.travel.id, title: 'Check my flight', prompt: 'Check whether my flight to Lisbon on Friday is still on time, and tell me only if anything changed.', trigger: { kind: 'time', schedule: { type: 'interval', minutes: 120, between: { from: '08:00', until: '22:00', days: [] } } }, onlyNews: true }).catch((e) => console.warn(`No interval automation: ${e.message}`))
  await api('POST', '/api/automations', { botId: kumi.id, title: 'What’s new in OpenKumi', prompt: 'Read the new release notes and tell me in three lines what changed for me.', trigger: { kind: 'watch', watch: { on: 'page', url: 'https://github.com/jcmartinezdev/openkumi/releases', every: 360 } }, runsOn: { provider: 'claude-code', model: 'haiku' } }).catch((e) =>
    console.warn(`No page watch: ${e.message}`),
  )
  fs.writeFileSync(path.join(dataOf(home), 'bots', kumi.id, 'superpowers.json'), JSON.stringify({ on: ['linear'] }))
  await api('PUT', `/api/bots/${kumi.id}/hooks/linear`, {})
  await api('POST', '/api/automations', { botId: kumi.id, title: 'Sort new issues', prompt: 'Give the new issue a priority and a label, and tell me only if it is urgent.', trigger: { kind: 'hook', hook: { power: 'linear', events: ['issue.created'] } } })
  // Runs of the flight check that found nothing, which stay among its runs.
  const flight = (await api('GET', '/api/automations')).find((a) => a.title === 'Check my flight')
  bots.flight = flight
  for (let i = 0; flight && i < 3; i++) {
    await api('POST', `/api/automations/${flight.id}/run`)
    await until(async () => (await state()).threads.filter((t) => t.automationId === flight.id).length > i, 'the flight check to run')
    await idle()
  }
  // One run of the briefing, whose result Inbox passes on in its conversation.
  await api('POST', `/api/automations/${briefing.id}/run`)
  await until(async () => (await state()).threads.some((t) => t.botId === bots.inbox.id && t.kind !== 'chat'), 'the briefing to run')
  await idle()
  await shareAChannel()
}

/**
 * Someone else with bots on this computer, Sam, and the channel the two of them share. Sam is added
 * with the server's own command, as the app does it, and Sam's server runs while the channel is made.
 */
async function shareAChannel() {
  const added = spawnSync(process.execPath, [CLI, 'people', 'add', SAM.person, '--json'], { env, encoding: 'utf8' })
  SAM.port = JSON.parse(added.stdout.trim().split('\n').pop()).person.port
  other = spawn(process.execPath, [SERVER, '--for', SAM.person], { env, stdio: 'ignore' })
  await until(() => fetch(`http://127.0.0.1:${SAM.port}/api/hello`).then((r) => r.ok, () => false), 'Sam’s server to start')
  const sam = (method, url, body) => api(method, url, body, SAM)
  await api('PATCH', '/api/people/me', { display: 'Alex' })
  await sam('PATCH', '/api/people/me', { display: 'Sam' })
  const handy = await sam('POST', '/api/bots', { name: 'Handy', emoji: '🔧', description: 'Keeps the flat’s repairs and bills in order.', provider: 'claude-code', look: { creature: 'bear', color: 'sky', hat: 'headphones', extra: 'none', clothes: 'orange' } })
  const channel = await api('POST', '/api/channels', { name: 'home', purpose: 'The flat: repairs, shopping and who cooks', invite: [SAM.person], bots: [bots.chef.id] })
  const at = `/api/channels/${channel.id}`
  await sam('POST', `${at}/join`)
  await sam('PUT', `${at}/bots/${handy.id}`)
  const boiler = await sam('POST', `${at}/messages`, { text: 'The boiler engineer comes on Tuesday morning. Can someone be in?' })
  await api('POST', `${at}/messages`, { text: 'I work from home on Tuesday, I’ll let him in.', replyTo: boiler.id })
  // Chef is Alex's, so Alex's mention sets it to work: it shares its shopping list, and what it ends with is posted.
  await api('POST', `${at}/messages`, { text: '@Chef post next week’s dinners here, with the shopping list.', mentions: [{ kind: 'bot', owner: 'alex', botId: bots.chef.id }] })
  const dinners = await until(async () => (await api('GET', `${at}/messages`)).messages.find((m) => m.author.kind === 'bot'), 'Chef to post in the channel')
  await idle()
  // Sam shares the list again with one thing more: a second version of the same file, with the first one kept.
  const list = fs.readFileSync(path.join(home, 'channels', channel.id, 'files/shopping/week-49.md'), 'utf8')
  const token = JSON.parse(fs.readFileSync(path.join(dataOf(home, SAM.person), 'auth.json'), 'utf8')).accessToken
  const shared = await fetch(`http://127.0.0.1:${SAM.port}${at}/files?path=${encodeURIComponent('shopping/week-49.md')}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: `${list.trimEnd()}\n- Oat milk\n` })
  if (!shared.ok) throw new Error(`Sam could not share the list: ${shared.status} ${await shared.text()}`)
  const last = await sam('POST', `${at}/messages`, { text: 'No mushrooms, at last. I added oat milk to the list, and I’ll do the shopping on Saturday.', files: [{ path: 'shopping/week-49.md' }], replyTo: dinners.id })
  await api('POST', `${at}/seen`, { upTo: last.id })
  bots.channel = channel
  other.kill('SIGTERM')
  await new Promise((resolve) => other.once('exit', resolve))
  other = null
}

/** A PDF with words in it, written out by hand: pages of lines in Helvetica, each [size, bold, x, y from the top, words]. */
function pdfOf(pages, [width, height] = [420, 595]) {
  // Its letters are Latin-1: the few others the receipt has are written by their numbers in the font.
  const words = (text) => text.replace(/[\\()]/g, '\\$&').replace(/€/g, '\\200').replace(/’/g, '\\222').replace(/·/g, '\\267')
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>']
  const kids = []
  for (const lines of pages) {
    const drawn = lines.map((line) => (line.length === 2 ? `0.75 G 36 ${height - line[1]} m ${width - 36} ${height - line[1]} l S` : `BT /F${line[1] ? 2 : 1} ${line[0]} Tf ${line[2]} ${height - line[3]} Td (${words(line[4])}) Tj ET`)).join('\n')
    objects.push(`<< /Length ${drawn.length} >>\nstream\n${drawn}\nendstream`)
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${objects.length} 0 R >>`)
    kids.push(`${objects.length} 0 R`)
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`
  let out = '%PDF-1.4\n'
  const starts = objects.map((body, i) => {
    const start = out.length
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
    return start
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map((start) => `${String(start).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

/** The receipt in Chef's files: what a market stall's till would print, over two pages. */
const BOUGHT = [['Peppers, 3', '2.40'], ['Courgettes, 2', '1.80'], ['Feta, 200 g', '3.20'], ['Lemons, 4', '1.60'], ['Couscous, 500 g', '2.10'], ['Greek yoghurt, 1 kg', '3.90'], ['Spinach, 400 g', '2.60'], ['Red lentils, 1 kg', '3.40'], ['White fish, 600 g', '11.80'], ['Tortillas, 12', '2.90'], ['Eggs, 12', '4.20'], ['Tomatoes, 1 kg', '3.10']]
const RECEIPT = pdfOf([
  [
    [20, true, 36, 60, 'Markthalle Neun'],
    [10, false, 36, 78, 'Eisenbahnstraße 42 · 10997 Berlin'],
    [10, false, 36, 106, 'Saturday 14 November 2026, 10:42'],
    [10, false, 300, 106, 'Receipt 004871'],
    ['rule', 120],
    ...BOUGHT.flatMap(([what, price], i) => [[11, false, 36, 146 + i * 24, what], [11, false, 340, 146 + i * 24, `${price} €`]]),
    ['rule', 146 + BOUGHT.length * 24 - 6],
    [12, true, 36, 146 + BOUGHT.length * 24 + 18, 'Total'],
    [12, true, 340, 146 + BOUGHT.length * 24 + 18, `${BOUGHT.reduce((sum, [, price]) => sum + Number(price), 0).toFixed(2)} €`],
    [10, false, 36, 146 + BOUGHT.length * 24 + 40, 'Paid by card. VAT of 7% is in the prices.'],
    [9, false, 36, 560, 'Page 1 of 2'],
  ],
  [
    [14, true, 36, 60, 'Thank you'],
    [10, false, 36, 86, 'Bring your own bags and boxes: we take 20 cents off for each.'],
    [10, false, 36, 104, 'Anything that was not fresh, bring it back within two days with this receipt.'],
    [10, false, 36, 132, 'Open Tuesday to Saturday, 9:00 to 18:00.'],
    [9, false, 36, 560, 'Page 2 of 2'],
  ],
])

/** Moves each bot's conversation back in time, as if it was had a while ago, and fills the usage page. */
function age() {
  const ago = { [bots.kumi.id]: 2 * HOUR, [bots.travel.id]: 2 * HOUR + 60_000, [bots.inbox.id]: 5 * HOUR, [bots.chef.id]: 26 * HOUR, [bots.researcher.id]: 2 * 60_000 }
  const db = new DatabaseSync(path.join(dataOf(home), 'openkumi.db'))
  for (const [botId, by] of Object.entries(ago)) {
    const end = db.prepare('SELECT MAX(updated_at) AS t FROM threads WHERE bot_id = ?').get(botId).t
    const shift = Date.now() - by - end
    db.prepare('UPDATE items SET created_at = created_at + ? WHERE thread_id IN (SELECT id FROM threads WHERE bot_id = ?)').run(shift, botId)
    db.prepare('UPDATE threads SET created_at = created_at + ?, updated_at = updated_at + ? WHERE bot_id = ?').run(shift, shift, botId)
  }
  // The passport came up two days before the rest of what was said to Kumi.
  db.prepare("UPDATE items SET created_at = created_at - ? WHERE thread_id IN (SELECT id FROM threads WHERE bot_id = ?) AND data LIKE '%passport%'").run(46 * HOUR, bots.kumi.id)
  // The flight was checked every two hours, not three times in a minute.
  const runs = db.prepare('SELECT id FROM threads WHERE automation_id = ? ORDER BY created_at DESC').all(bots.flight?.id ?? '')
  runs.forEach(({ id }, i) => {
    const at = Math.floor((Date.now() - (i + 1) * 2 * HOUR) / HOUR) * HOUR + 60_000 * (1 + i)
    db.prepare('UPDATE threads SET created_at = ?, updated_at = ? WHERE id = ?').run(at, at + 40_000, id)
    db.prepare('UPDATE items SET created_at = ? WHERE thread_id = ?').run(at, id)
  })
  // Read on another device, all but Chef's answer, which is still new.
  for (const bot of [bots.kumi, bots.researcher, bots.travel]) db.prepare('UPDATE threads SET read_to = told WHERE bot_id = ? AND parent_id IS NULL').run(bot.id)
  const use = db.prepare('INSERT INTO usage (hour, bot_id, provider, model, costed, input, cached, output, cost) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)')
  const PRICES = { 'claude-opus-5-5': [5, 0.5, 25], 'claude-sonnet-5-5': [3, 0.3, 15], 'claude-haiku-5-5': [1, 0.1, 5] }
  const busy = [[bots.kumi.id, 'claude-opus-5-5', 1.1], [bots.researcher.id, 'claude-opus-5-5', 1.9], [bots.inbox.id, 'claude-sonnet-5-5', 1.3], [bots.chef.id, 'claude-sonnet-5-5', 0.5], [bots.travel.id, 'claude-sonnet-5-5', 0.8], [bots.kumi.id, 'claude-haiku-5-5', 0.25]]
  const today = Math.floor(Date.now() / HOUR) * HOUR - 3 * HOUR
  for (let day = 0; day < 92; day++) {
    const hour = today - day * 24 * HOUR
    const weekend = [0, 6].includes(new Date(hour).getDay())
    busy.forEach(([botId, model, share], i) => {
      const tokens = Math.round(share * (weekend ? 0.45 : 1) * (0.7 + 0.3 * Math.sin(day * 1.7 + i)) * 1_400_000)
      const cached = Math.round(tokens * 0.62)
      const output = Math.round(tokens * 0.05)
      const [inPrice, cachedPrice, outPrice] = PRICES[model]
      use.run(hour, botId, 'claude-code', model, tokens, cached, output, ((tokens - cached) * inPrice + cached * cachedPrice + output * outPrice) / 1e6)
    })
  }
  db.close()
  // What was said in the channel, a few hours ago.
  const shared = new DatabaseSync(path.join(home, 'channels', bots.channel.id, 'channel.db'))
  shared.prepare('UPDATE messages SET at = at - ?').run(3 * HOUR)
  shared.close()
}

// ── Taking the pictures ─────────────────────────────────────────────────────────────────────────

/** The window's size, in points, unless a scene asks for another. */
const SIZE = { width: 960, height: 640 }
let app
let win

const resize = (width = SIZE.width, height = SIZE.height) => app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [width, height])
async function go(hash) {
  await win.evaluate((to) => (location.hash = to), hash)
  await sleep(700)
}
/** Closes whatever is open over the app: the search, a dialog, a menu. */
async function closeAll() {
  const scrim = win.locator('.palette-scrim')
  if (await scrim.count()) await scrim.click({ position: { x: 4, y: 4 } }).catch(() => {})
  // The switcher's menu closes on a click anywhere else; it covers the sidebar under it.
  if (await win.locator('.switcher-menu').count()) await win.mouse.click(700, 12)
  await win.keyboard.press('Escape')
  await sleep(200)
}
/** Opens a bot's conversation. */
async function open(bot) {
  await closeAll()
  await go('/')
  await win.locator('.sidebar .item', { hasText: bot.name }).first().click()
  await sleep(700)
}

/**
 * Rings drawn over the app round what a picture is about, removed again afterwards. Each is a
 * selector or a locator, with a number beside it when `numbered`.
 */
async function ring(targets, { numbered = false } = {}) {
  const boxes = []
  for (const t of targets) {
    const box = await (typeof t === 'string' ? win.locator(t).first() : t).boundingBox()
    if (box) boxes.push(box)
  }
  await win.evaluate(
    ([boxes, numbered]) => {
      for (const [i, b] of boxes.entries()) {
        const el = document.createElement('div')
        el.className = 'docs-ring'
        Object.assign(el.style, { position: 'fixed', left: `${b.x - 5}px`, top: `${b.y - 5}px`, width: `${b.width + 10}px`, height: `${b.height + 10}px`, border: '2.5px solid #ff4f7b', borderRadius: '10px', boxShadow: '0 0 0 3px rgba(255,79,123,.22)', zIndex: 99999, pointerEvents: 'none' })
        if (numbered) {
          const n = document.createElement('div')
          n.textContent = String(i + 1)
          Object.assign(n.style, { position: 'absolute', right: '-13px', top: '-13px', width: '22px', height: '22px', borderRadius: '11px', background: '#ff4f7b', color: '#fff', font: '700 12px/22px Inter, system-ui, sans-serif', textAlign: 'center' })
          el.append(n)
        }
        document.body.append(el)
      }
    },
    [boxes, numbered],
  )
}
const unring = () => win.evaluate(() => document.querySelectorAll('.docs-ring').forEach((el) => el.remove()))

/** Where on the window a picture is taken: the whole of it, or round an element with some room. */
async function areaOf({ el, pad = 16, clip, also = [], maxHeight }) {
  if (clip) return clip
  if (!el) return undefined
  const boxes = []
  for (const t of [el, ...also]) {
    const box = await (typeof t === 'string' ? win.locator(t).first() : t).boundingBox()
    if (!box) throw new Error(`Nothing to frame: ${t}`)
    boxes.push(box)
  }
  const { width, height } = await win.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad)
  const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad)
  const right = Math.min(width, Math.max(...boxes.map((b) => b.x + b.width)) + pad)
  const bottom = Math.min(height, Math.max(...boxes.map((b) => b.y + b.height)) + pad, maxHeight ? y + maxHeight : Infinity)
  return { x, y, width: right - x, height: bottom - y }
}

/** A look at the window as it is now, for working a scene out, at its size in points: the path of a PNG. */
async function snap(name = 'look', options = {}) {
  const file = path.join(tmp, `${name}.png`)
  await tidy()
  await win.screenshot({ path: file, clip: await areaOf(options), scale: 'css' })
  return file
}

/**
 * What would give away where and by whom the pictures were taken (the throwaway folder, its port,
 * this computer's name and addresses) is written as it would be on anyone's computer.
 */
async function tidy() {
  const real = (p) => fs.realpathSync(p)
  const pairs = [
    [STAGE, '/opt/homebrew/bin/claude'],
    [real(home), '~/.openkumi'],
    [home, '~/.openkumi'],
    [real(tmp), '/tmp/openkumi'],
    [tmp, '/tmp/openkumi'],
    [String(PORT + 1), '4318'],
    [String(PORT), '4317'],
    [String(MINI.port), '4317'],
    [String(SAM.port), '4319'],
    [os.userInfo().username, 'alex'],
    [os.hostname().replace(/\.local$/, ''), 'alexs-mac-mini'],
    // The time zone the briefing's time is in (Today › Customize briefing): Alex's, not this computer's.
    ...[Intl.DateTimeFormat().resolvedOptions().timeZone].filter((zone) => zone?.includes('/')).map((zone) => [zone, 'Europe/Berlin']),
  ]
  await win.evaluate((pairs) => {
    const swap = (text) => {
      let out = text
      for (const [from, to] of pairs) out = out.split(from).join(to)
      return out
        .replace(/\b(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])|169\.254)\.\d{1,3}\.\d{1,3}\b/g, '192.168.1.20')
        // What the computer runs, in Settings › About: a release like anyone's.
        .replace(/(Node\.js [\d.]+ on macOS )\d+(?:\.\d+)*/g, (_, lead) => `${lead}26.1`)
        .replace(/\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/g, '100.101.102.103')
        .replace(/\b[\w-]+\.[\w-]+\.ts\.net\b/g, 'alexs-mac-mini.tail1234.ts.net')
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = swap(node.nodeValue)
      if (text !== node.nodeValue) node.nodeValue = text
    }
    for (const input of document.querySelectorAll('input, textarea')) {
      const value = swap(input.value)
      if (value !== input.value) input.value = value
    }
    for (const el of document.querySelectorAll('[placeholder], [title], [aria-label]')) {
      for (const name of ['placeholder', 'title', 'aria-label']) {
        const was = el.getAttribute(name)
        if (was && swap(was) !== was) el.setAttribute(name, swap(was))
      }
    }
  }, pairs)
}

/**
 * Takes a scene in light and in dark. `settle` runs in each before the picture (wait for something,
 * open something); `rings` are drawn round what it is about; `el`/`clip` frame part of the window.
 */
async function shoot(name, { settle = async () => {}, rings = [], numbered = false, ...frame } = {}) {
  if (!wanted(name)) return
  for (const theme of ['light', 'dark']) {
    await win.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
    // Away from anything that would show it is pointed at, or that it has the keyboard.
    await win.mouse.move(2, 2)
    await win.evaluate(() => document.activeElement?.blur())
    await sleep(500)
    await settle()
    await tidy()
    if (rings.length) await ring(rings, { numbered })
    const png = await win.screenshot({ clip: await areaOf(frame) })
    await unring()
    await sharp(png).webp({ quality: 88, effort: 6 }).toFile(path.join(OUT, `${name}-${theme}.webp`))
    console.log(`${name}-${theme}.webp`)
  }
}

// ── The scenes ──────────────────────────────────────────────────────────────────────────────────

/** A section of a settings page, by its heading. */
const section = (heading) => win.locator('section.set-section').filter({ has: win.locator('.set-section-head', { hasText: heading }) }).first()
/** The conversation scrolled to its top, or to its end. */
const scroll = (to) => win.locator('.chat .scroller').evaluate((el, to) => (el.scrollTop = to === 'top' ? 0 : el.scrollHeight), to)
/** Scrolls the conversation so that `locator` is at its top, with a little room above it. */
const atTop = (locator) => locator.evaluate((el) => {
  el.scrollIntoView({ block: 'start' })
  el.closest('.scroller').scrollTop -= 24
})
/** A bot's settings, on one of its tabs. */
const botPage = (bot, tab = 'bot') => go(`/settings/bots/${bot.id}/${tab}`)
const click = async (locator) => (await locator.click(), await sleep(700))
/** Opens the last line over an answer that says this ("Travel answered"), with what the bot did to get there. */
const unfold = async (words) => {
  const line = win.locator('.how details.steps', { has: win.locator(':scope > summary > .step-label', { hasText: words }) }).last()
  if ((await line.getAttribute('open')) === null) await click(line.locator(':scope > summary'))
  await win.mouse.move(2, 2)
}
/** Runs a scene with the window at another size, and puts it back afterwards. */
async function sized(width, height, run) {
  await resize(width, height)
  await sleep(500)
  try {
    await run()
  } finally {
    await resize()
    await sleep(300)
  }
}

/**
 * Each scene: the names of the pictures it takes, and how. They run in this order, each leaving
 * the app as the next expects it; the last ones set bots to work.
 */
const SCENES = [
  // Start here
  [['kumi-hello'], async () => {
    await open(bots.kumi)
    // From its second question on: the first is from two days before, for the proactive update.
    await shoot('kumi-hello', { settle: () => atTop(win.locator('.msg.user', { hasText: 'Hacker News' }).first()) })
  }],
  [['between-bots'], async () => {
    await open(bots.kumi)
    await scroll('end')
    // The card is behind the line over Kumi's answer. Answered, it is folded: opened, it shows the question, the steps and the answer.
    await unfold('Travel answered')
    const fold = win.locator('.msg.ask .bm-fold')
    if (await fold.count()) await click(fold)
    await shoot('between-bots', { settle: () => scroll('end'), el: win.locator('.how', { has: win.locator('.msg.ask') }), also: [win.locator('.msg.assistant').last()], pad: 14 })
  }],
  [['history'], async () => {
    await open(bots.kumi)
    await shoot('history', { settle: async () => (await win.locator('.earlier-pop').count()) || click(win.locator('.earlier button.icon')), el: '.earlier-pop', also: ['.earlier button.icon'], pad: 14 })
    await win.keyboard.press('Escape')
  }],
  [['new-bot'], async () => {
    await open(bots.kumi)
    await click(win.locator('.panel-head').getByRole('button', { name: 'New bot' }))
    await win.locator('.dialog input').first().fill('Gardener')
    await win.locator('.dialog textarea').first().fill('Keeps the garden alive: what to sow when, watering in hot weeks, and reminders for the allotment.')
    await shoot('new-bot', { el: '.dialog', pad: 24 })
    await win.keyboard.press('Escape')
  }],
  // Templates, from + over the bots: every template and starter pack, then one of them opened.
  [['templates', 'template-preview'], async () => {
    await closeAll()
    await go('/')
    await sized(SIZE.width, 1040, async () => {
      await click(win.locator('.panel-head').getByRole('button', { name: 'New bot' }))
      await click(win.locator('.dialog .starter-browse'))
      await shoot('templates', { el: '.dialog', pad: 24 })
      await click(win.locator('.dialog .starter-card', { hasText: 'Everyday life' }))
      await win.locator('.dialog .starter-tags').first().waitFor()
      await shoot('template-preview', { el: '.dialog', pad: 24 })
    })
    await closeAll()
  }],
  [['palette-empty', 'palette'], async () => {
    await open(bots.kumi)
    await win.keyboard.press('Meta+k')
    await sleep(700)
    await shoot('palette-empty', { el: '.palette-main', pad: 24 })
    // The picture before took the keyboard from the search box.
    await win.locator('.palette-main input').first().fill('boiler')
    await sleep(1500)
    await shoot('palette', { el: '.palette-main', pad: 24 })
    await closeAll()
  }],
  [['switcher'], async () => {
    await go('/')
    await click(win.locator('.sidebar .switcher-current'))
    await shoot('switcher', { el: '.sidebar .switcher-menu', also: ['.sidebar .switcher-current'], pad: 14 })
    await closeAll()
  }],

  // Channels: the one Alex and Sam share, with Chef and Sam's Handy in it.
  [['channel', 'channel-mention', 'channel-members', 'channel-files', 'channel-new'], async () => {
    await closeAll()
    await go('/')
    await click(win.locator('.side-channels .row', { hasText: bots.channel.name }).first())
    await sized(SIZE.width, 760, async () => {
      await shoot('channel', { settle: () => scroll('end') })
      // Opened from its button the menu stays, for more than one to be ticked, for as long as the keyboard is in the composer.
      const ticked = async () => {
        await win.locator('.ch-composer .composer-input').fill('')
        await click(win.getByRole('button', { name: 'Mention someone' }))
        for (const name of ['Chef', 'Sam']) await win.locator('.ch-menu-item', { hasText: name }).first().click()
        // The menu scrolls past six or so: shown whole here, for the picture to have every kind of name in it.
        await win.locator('.ch-menu').evaluate((el) => (el.style.maxHeight = 'none'))
        await win.mouse.move(2, 2)
        await sleep(300)
      }
      await shoot('channel-mention', { settle: ticked, el: '.ch-menu', also: ['.ch-composer'], pad: 16 })
      await win.keyboard.press('Escape')
      await win.locator('.ch-composer .composer-input').fill('')
    })
    await click(win.getByRole('button', { name: 'Members' }))
    // High enough for all of it, down to the switch that hides the channel.
    await sized(SIZE.width, 900, () => shoot('channel-members', { el: '.dialog', pad: 24 }))
    await win.keyboard.press('Escape')
    // Wide enough for a file beside its versions; the sidebar is left out of the picture.
    await sized(1200, 600, async () => {
      await click(win.locator('.ch-seg button', { hasText: 'Files' }))
      await click(win.locator('.ch-tree-name').first())
      // A file with more than one version opens with them beside it.
      const history = win.getByRole('button', { name: 'History' })
      if ((await history.getAttribute('aria-pressed')) !== 'true') await click(history)
      await shoot('channel-files', { el: 'main.chat', pad: 0 })
      await click(win.locator('.ch-seg button', { hasText: 'Messages' }))
    })
    await click(win.getByRole('button', { name: 'New channel' }))
    const dialog = win.locator('.dialog')
    await dialog.locator('input').nth(0).fill('lisbon')
    await dialog.locator('input').nth(1).fill('The trip in March: flights, the hotel and what to see')
    await dialog.locator('.ch-check', { hasText: 'Sam' }).locator('input').check()
    await dialog.locator('.ch-check', { hasText: 'Travel' }).locator('input').check()
    await sized(SIZE.width, 900, () => shoot('channel-new', { el: '.dialog', pad: 24 }))
    await win.keyboard.press('Escape')
  }],

  // Conversations
  [['subagents'], async () => {
    await open(bots.researcher)
    await shoot('subagents', { settle: () => scroll('end') })
  }],
  [['model-picker'], async () => {
    await open(bots.researcher)
    await click(win.locator('.model-button'))
    await shoot('model-picker', { el: '.model-pop', also: ['.composer'], pad: 16 })
    await win.keyboard.press('Escape')
  }],
  [['steps'], async () => {
    await open(bots.travel)
    await scroll('end')
    const asked = win.locator('.msg.user', { hasText: 'trains from Lisbon' }).last()
    await sized(SIZE.width, 900, () =>
      shoot('steps', {
        settle: async () => (await unfold(/^4 steps/), await atTop(asked)),
        el: asked,
        also: [win.locator('.msg.assistant', { hasText: 'Alfa Pendular' }).last()],
        pad: 14,
      }),
    )
  }],
  [['question', 'automation-report'], async () => {
    await open(bots.inbox)
    await scroll('end')
    // One answer picked already, as someone part way through.
    await click(win.locator('.questions button', { hasText: 'Tuesday morning' }).first())
    await shoot('question', { el: '.questions', also: ['.composer'], pad: 16 })
    await unfold('Morning briefing ran')
    const report = win.locator('.how', { has: win.locator('.msg.report-card', { hasText: 'Morning briefing' }) }).last()
    // Framed close under the bot's message, as the question card over the message box comes right after it.
    const told = win.locator('.msg.assistant', { hasText: 'Your morning briefing' }).last()
    await sized(SIZE.width, 1000, async () => {
      await atTop(report)
      const [top, end] = [await report.boundingBox(), await told.boundingBox()]
      const clip = { x: top.x - 14, y: top.y - 14, width: top.width + 28, height: end.y + end.height - top.y + 2 }
      await shoot('automation-report', { settle: () => atTop(report), clip })
    })
  }],
  // Today: the day as a line with its events and automations, then who waits for you and the latest
  // from each bot, under the summary, beside the to-dos.
  // It is made every morning by itself; here it is asked for, as Summarize now does.
  // With recent chats included, the bots' to-dos from what they said are in Your day too. The
  // pictures in the docs also have a day of events in Google Calendar, from the tests' stand-in
  // for Google (apps/server/test/fixtures/google-server.mjs), which this script does not start.
  [['today', 'today-customize'], async () => {
    // The greeting names whoever it is for when that is not the name they sign in with.
    await api('PATCH', '/api/people/me', { display: 'Alex Morgan' })
    const { briefing } = (await state()).settings
    await api('PATCH', '/api/settings', { briefing: { ...briefing, team: true, chatTasks: true } })
    await api('POST', '/api/briefing')
    await until(async () => (await state()).briefing?.status === 'ready', 'the summary')
    await closeAll()
    await go('/-today')
    await win.locator('.today-update').first().waitFor()
    // Tall enough for the whole page, the to-dos and the last of the bots' lines included.
    await sized(SIZE.width, 1100, async () => {
      await shoot('today')
      await click(win.getByRole('button', { name: 'Customize briefing' }))
      await shoot('today-customize', { el: '.dialog', pad: 24 })
    })
    await closeAll()
    await api('PATCH', '/api/people/me', { display: 'Alex' })
  }],
  [['artifact-start'], async () => {
    await go('/-artifacts/new/' + bots.chef.id)
    await win.locator('.artifact-prompt textarea').waitFor()
    await shoot('artifact-start')
  }],
  [['page'], async () => {
    await open(bots.chef)
    const asked = win.locator('.msg.user', { hasText: 'spent on food' }).last()
    await sized(SIZE.width, 900, () => shoot('page', { settle: () => atTop(asked), el: asked, also: ['.page-frame', win.locator('.msg.assistant', { hasText: 'third week' }).last()], pad: 14 }))
  }],
  [['attachments'], async () => {
    await open(bots.chef)
    const dir = path.join(tmp, 'attach')
    fs.mkdirSync(dir, { recursive: true })
    // A photo of the fridge, as a thumbnail would show one: shelves with vegetables on them.
    const veg = [['#e2452f', 150, 250, 70], ['#f2c230', 330, 240, 60], ['#3f9d3a', 520, 260, 80], ['#ef7d22', 720, 250, 64], ['#7a3f8f', 300, 560, 74], ['#e2452f', 520, 570, 56], ['#f4f1e6', 760, 560, 84], ['#3f9d3a', 960, 250, 66]]
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#e9eef1"/><rect x="40" y="340" width="1120" height="18" fill="#c9d3d9"/><rect x="40" y="660" width="1120" height="18" fill="#c9d3d9"/>${veg.map(([c, x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`).join('')}</svg>`
    await sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toFile(path.join(dir, 'fridge.jpg'))
    fs.writeFileSync(path.join(dir, 'receipt-november.pdf'), '%PDF-1.4\n%…\n')
    await win.locator('.composer input[type=file]').setInputFiles([path.join(dir, 'fridge.jpg'), path.join(dir, 'receipt-november.pdf')])
    await win.locator('.composer .composer-input').fill('What can I make with this? And add the receipt to November.')
    await sleep(1500)
    await shoot('attachments', { el: '.composer', pad: 16 })
    for (const x of await win.locator('.composer .tray-x').all()) await x.click().catch(() => {})
    await win.locator('.composer .composer-input').fill('')
  }],
  // Save directly from Chef's chat and open the page from its card.
  [['artifact-chat', 'artifact'], async () => {
    const monday = (weeksAgo) => {
      const day = new Date(Date.now() - weeksAgo * 7 * 86_400_000)
      day.setDate(day.getDate() - ((day.getDay() + 6) % 7))
      return day.toLocaleDateString('en-CA')
    }
    // Each report also has what was spent each day of its week and of the week before, for the tile.
    const week = { 2: [13, 10, 16, 11, 14, 19, 12], 1: [12, 9, 15, 8, 14, 18, 12], 0: [14, 11, 17, 9, 16, 22, 15] }
    const daysOf = (weeksAgo) => [weeksAgo + 1, weeksAgo].flatMap((w) => week[w].map((spent, i) => ({ day: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i], spent })))
    for (const [weeksAgo, spent, cooked, out] of [[1, '88', '9', '3'], [0, '104', '11', '2']]) {
      const kpis = [{ label: 'Spent on food', value: spent }, { label: 'Dinners cooked', value: cooked }, { label: 'Meals out', value: out }]
      await api('PUT', `/api/bots/${bots.chef.id}/file?path=${encodeURIComponent(`files/reports/weekly/${monday(weeksAgo)}.json`)}`, { content: JSON.stringify({ week: monday(weeksAgo), kpis, days: daysOf(weeksAgo) }, null, 2) })
    }
    await open(bots.chef)
    await win.locator('.composer .composer-input').fill('Turn my weekly food report into a dashboard.')
    await win.keyboard.press('Meta+Enter')
    const card = win.locator('.artifact-card').last()
    await card.waitFor({ timeout: 30_000 })
    await idle()
    await shoot('artifact-chat', { settle: () => scroll('end') })
    await click(card.getByRole('button', { name: 'Open artifact' }))
    await win.frameLocator('.artifact-viewer iframe').getByText('€104').waitFor()
    await shoot('artifact')
  }],
  // Kumi's spending tracker, with this month's expenses entered in the app, and a new one being entered.
  [['artifact-records', 'artifact-entry'], async () => {
    await open(bots.kumi)
    await win.locator('.composer .composer-input').fill('Build a personal finance tracker with a €1,200 monthly budget. Let me enter a description, amount, category and date for each expense.')
    await win.keyboard.press('Meta+Enter')
    const card = win.locator('.artifact-card').last()
    await card.waitFor({ timeout: 30_000 })
    await idle()
    const page = (await state()).artifacts.find((a) => a.title === 'Monthly spending')
    const today = new Date()
    const day = (d) => new Date(today.getFullYear(), today.getMonth(), Math.min(d, today.getDate())).toLocaleDateString('en-CA')
    const spent = [['Parking space', 95, 'Home', 1], ['Monthly transit pass', 58, 'Transport', 1], ['Electricity', 72, 'Home', 3],
      ['Concert tickets', 85, 'Leisure', 6], ['Dinner with Sam', 48.5, 'Food', 8], ['Cinema', 23, 'Leisure', 10], ['Christmas lights', 24.99, 'Home', 11],
      ['Train to Hamburg', 39.9, 'Transport', 12], ['Groceries', 64.2, 'Food', 13], ['Bakery', 6.8, 'Food', 14]]
    for (const [i, [name, amount, category, d]] of spent.entries()) {
      await api('POST', `/api/artifacts/${page.id}/records`, { revision: page.revision, version: i, collection: 'expenses', action: 'insert', values: { name, amount, category, date: day(d) } })
    }
    await click(card.getByRole('button', { name: 'Open artifact' }))
    await win.frameLocator('.artifact-viewer iframe').getByText('Groceries').waitFor()
    await shoot('artifact-records')
    await click(win.locator('.records-trigger'))
    const panel = win.locator('.record-panel')
    await click(panel.getByRole('button', { name: 'New entry' }))
    await panel.getByLabel('Description').fill('Christmas market')
    await panel.getByLabel('Amount in EUR').fill('18.50')
    await panel.locator('select').selectOption({ label: 'Leisure' })
    await shoot('artifact-entry', { el: '.dialog', pad: 24 })
    await win.keyboard.press('Escape')
  }],
  // Refresh on a page made from a report asks first, since the automation that writes it is what brings new data.
  [['artifact-refresh'], async () => {
    const writer = await api('POST', '/api/automations', { botId: bots.chef.id, title: 'Weekly food report', prompt: 'Add up what I spent on food and how many dinners I cooked this week, and save it as a dated JSON file in files/reports/weekly/.', trigger: { kind: 'time', schedule: { type: 'daily', time: '08:00', days: [1] } } })
    try {
      const page = (await state()).artifacts.find((a) => a.title === 'Food this week')
      await go('/-artifacts/' + page.id)
      await win.frameLocator('.artifact-viewer iframe').getByText('€104').waitFor()
      await click(win.getByRole('button', { name: 'Refresh now' }))
      await win.locator('.dialog', { hasText: 'Get new data?' }).waitFor()
      await shoot('artifact-refresh', { el: '.dialog', pad: 24 })
      await win.keyboard.press('Escape')
    } finally {
      await api('DELETE', `/api/automations/${writer.id}`)
    }
  }],
  // The library: each tile leads with its page's number, or says what the page is about.
  [['artifacts'], async () => {
    await go('/-artifacts')
    await win.locator('.artifact-grid').waitFor()
    await shoot('artifacts')
  }],
  [['call-button'], async () => {
    await open(bots.kumi)
    const call = win.getByRole('button', { name: `Call ${bots.kumi.name}` })
    await shoot('call-button', { el: call, also: [win.locator('.chat header .heading')], rings: [call], pad: 14 })
  }],

  // Settings
  [['providers', 'providers-missing'], async () => {
    await go('/settings/providers')
    await click(win.locator('.prov-item a', { hasText: 'Claude Code' }))
    await shoot('providers')
    await click(win.locator('.prov-item a', { hasText: 'Codex' }))
    await shoot('providers-missing', { el: '.prov-page', pad: 0 })
  }],
  [['bots-list'], async () => {
    await go('/settings/bots')
    await shoot('bots-list', { el: section('Bots'), pad: 16 })
  }],
  [['bot-identity', 'bot-look', 'bot-rules', 'bot-engine'], async () => {
    await botPage(bots.chef)
    await shoot('bot-identity', { el: section('Identity') })
    // The look is changed from the card at the top of the page, opened with Change look….
    const card = win.locator('section.set-section').filter({ has: win.locator('#bot-look') }).first()
    await sized(SIZE.width, 1100, async () => {
      await click(card.getByRole('button', { name: 'Change look…' }))
      await card.scrollIntoViewIfNeeded()
      await shoot('bot-look', { el: card })
      await click(card.getByRole('button', { name: 'Done' }))
    })
    for (const [name, heading] of [['bot-rules', 'Rules'], ['bot-engine', 'Model']]) {
      if (!(await section(heading).count())) {
        console.warn(`No section "${heading}" on a bot's page`)
        continue
      }
      await section(heading).scrollIntoViewIfNeeded()
      await shoot(name, { el: section(heading) })
    }
  }],
  [['bot-workspace', 'bot-changes'], async () => {
    await botPage(bots.chef, 'workspace')
    await click(win.locator('.files-tab .title', { hasText: /^memory$/ }).first()).catch(() => {})
    await shoot('bot-workspace', { el: '.files-tab', pad: 0 })
    await click(win.getByRole('button', { name: 'Changes', exact: true }))
    await click(win.locator('.files-tab').getByText('Write AGENTS.md').first())
    await shoot('bot-changes', { el: '.files-tab', pad: 0 })
  }],
  [['workspace-pdf', 'workspace-table'], async () => {
    await botPage(bots.chef, 'workspace')
    // The scene before leaves the tab on its changes.
    await click(win.getByRole('button', { name: 'Files', exact: true }))
    const inTree = (name) => win.locator('.files-tab .file-row .title', { hasText: name }).first()
    if (!(await inTree('market-14-november.pdf').count())) await click(inTree(/^receipts$/))
    await click(inTree('market-14-november.pdf'))
    // Its pages are drawn a moment after the file is there.
    await win.locator('.pdf-thumb').nth(1).waitFor()
    await sleep(1500)
    await shoot('workspace-pdf', { el: '.files-tab', pad: 0 })
    if (!(await inTree('food-november.csv').count())) await click(inTree(/^budget$/))
    await click(inTree('food-november.csv'))
    await shoot('workspace-table', { el: '.files-tab', pad: 0 })
  }],
  [['superpower-catalog', 'superpower-page', 'superpower-activate', 'bot-superpowers', 'webhook'], async () => {
    await go('/settings/superpowers')
    await shoot('superpower-catalog')
    await go('/settings/superpowers/todoist')
    await sleep(800)
    await shoot('superpower-page', { el: '.set-column', pad: 8, maxHeight: 640 })
    await sized(SIZE.width, 1100, async () => {
      await section('Your bots').scrollIntoViewIfNeeded()
      await shoot('superpower-activate', { el: section('Your bots') })
    })
    // Everyday, where the three it has are.
    await botPage(bots.researcher, 'superpowers')
    await sleep(800)
    await click(win.locator('.catalog-chips button', { hasText: 'Everyday' }))
    await shoot('bot-superpowers')
    // The address Linear calls, as someone with Tailscale Funnel would give it.
    await api('PATCH', '/api/settings', { hookAddress: 'https://alexs-mac-mini.tail1234.ts.net' })
    await go('/settings/superpowers/linear')
    await sized(SIZE.width, 1100, async () => {
      const hooks = section('Webhook')
      await hooks.scrollIntoViewIfNeeded()
      await shoot('webhook', { el: hooks })
    })
  }],
  [['secrets', 'add-secret'], async () => {
    await botPage(bots.travel, 'secrets')
    await shoot('secrets', { el: '.set-column', pad: 8 })
    await click(win.getByRole('button', { name: 'Add a secret' }))
    const form = win.locator('.secret-form').first()
    await form.locator('input').nth(0).fill('amadeus-test')
    await form.locator('input').nth(1).fill('Amadeus test key')
    await form.locator('input').nth(2).fill('test.api.amadeus.com')
    await sized(SIZE.width, 1000, async () => {
      const top = () => section('Secrets').evaluate((el) => el.scrollIntoView({ block: 'start' }))
      await shoot('add-secret', { el: section('Secrets'), settle: top, pad: 8 })
    })
    await win.keyboard.press('Escape')
  }],
  // A proactive update: Kumi writes, unasked, about the passport spoken of two days before (setUp
  // and age() put it there). Updates are switched on only now, and the look is asked for, so the
  // update arrives here and in no other scene.
  [['proactive-update', 'proactive-settings'], async () => {
    await api('PATCH', `/api/bots/${bots.kumi.id}`, { proactive: { on: true } })
    await open(bots.kumi)
    const update = win.locator('.msg.proactive').last()
    if (!(await update.count())) await api('POST', `/api/bots/${bots.kumi.id}/proactive/look`)
    await update.waitFor({ timeout: 30_000 })
    // With the pointer on it, for what is under it: Copy, React and Stop following this.
    const settle = async () => {
      await scroll('end')
      await update.hover()
      await sleep(400)
    }
    await shoot('proactive-update', { settle, el: update, also: [win.getByRole('button', { name: 'Stop following this' }).last()], pad: 16 })
    await sized(SIZE.width, 900, async () => {
      await botPage(bots.kumi)
      const part = section('Proactive updates')
      await shoot('proactive-settings', { settle: () => part.evaluate((el) => el.scrollIntoView({ block: 'start' })), el: part, pad: 12 })
    })
  }],
  // A mail a bot asks to send, on its card: Travel gets iCloud Mail (signed in to the mailbox in a
  // file, above) and is asked to write to the hotel. The card is left waiting for the iPhone's pictures.
  [['mail-card'], async () => {
    fs.writeFileSync(env.OPENKUMI_FAKE_MAILBOX, JSON.stringify({ messages: [], sent: [] }))
    await api('POST', `/api/bots/${bots.travel.id}/superpowers/icloud-mail/password`, { account: 'alex@icloud.example', password: 'abcd-efgh-ijkl-mnop' })
    await api('PUT', `/api/bots/${bots.travel.id}/superpowers/icloud-mail`, { on: true })
    await api('POST', `/api/bots/${bots.travel.id}/messages`, { text: 'Ask Hotel Bairro Alto whether we can check in late on the 27th. We land at 22:40.' })
    await open(bots.travel)
    const card = win.locator('.questions.approval')
    await card.waitFor({ timeout: 30_000 })
    await sized(SIZE.width, 760, () => shoot('mail-card', { settle: () => scroll('end'), el: card, also: [win.locator('.msg.user', { hasText: 'check in late' }).last()], pad: 16 }))
    // Sent, so that Travel waits for nothing in the pictures after this one.
    await click(card.getByRole('button', { name: 'Send', exact: true }))
    await until(async () => (await itemsOf((await state()).threads.find((t) => t.botId === bots.travel.id && t.kind === 'chat' && !t.parentId && !t.archivedAt).id)).some((d) => d.role === 'assistant' && d.text?.includes('when the hotel answers')), 'Travel to send the mail')
  }],
  // Asked for a forecast, Kumi offers the Weather superpower on a card. Activated there, it carries on.
  [['superpower-offer', 'superpower-offer-done'], async () => {
    const asked = await api('POST', `/api/bots/${bots.kumi.id}/messages`, { text: 'Will it rain in Lisbon tomorrow?' })
    await until(async () => (await itemsOf(asked.id)).some((d) => d.type === 'function_call' && d.name === 'activate_superpower'), 'Kumi to offer Weather')
    await open(bots.kumi)
    const card = win.locator('.power-offer').last()
    await card.locator('.po-actions').waitFor()
    const question = win.locator('.msg.user', { hasText: 'rain in Lisbon' }).last()
    await shoot('superpower-offer', { settle: () => scroll('end'), el: question, also: [card], pad: 16 })
    await click(card.getByRole('button', { name: 'Activate superpower: Weather for Kumi' }))
    await click(win.locator('.dialog').getByRole('button', { name: 'Activate superpower' }))
    await click(win.locator('.dialog').getByRole('button', { name: 'Done' }))
    await until(async () => (await itemsOf(asked.id)).some((d) => d.role === 'assistant' && d.text.includes('Take a jacket')), 'Kumi to carry on')
    const reply = win.locator('.msg', { hasText: 'Take a jacket' }).last()
    await reply.waitFor()
    await shoot('superpower-offer-done', { settle: () => scroll('end'), el: question, also: [card, reply], pad: 16 })
    await api('PUT', `/api/bots/${bots.kumi.id}/superpowers/weather`, { on: false })
  }],
  [['ask-secret'], async () => {
    const asked = await api('POST', `/api/bots/${bots.kumi.id}/messages`, { text: 'How many people visited my blog this week?' })
    await until(async () => (await itemsOf(asked.id)).some((d) => d.type === 'function_call' && d.name === 'ask_secret'), 'Kumi to ask for a key')
    await open(bots.kumi)
    await win.locator('.secret-card').last().waitFor()
    await shoot('ask-secret', { settle: () => scroll('end'), el: win.locator('.msg.user', { hasText: 'visited my blog' }).last(), also: ['.secret-card'], pad: 16 })
    await api('POST', `/api/threads/${asked.id}/stop`)
    await until(async () => (await state()).threads.every((t) => t.botId !== bots.kumi.id || t.status !== 'running'), 'Kumi to stop')
  }],
  [['automations', 'automation-new', 'automation-when', 'automation-hours', 'automation-watch', 'automation-runs', 'bot-automations'], async () => {
    await go('/automations')
    await shoot('automations')
    await click(win.getByRole('button', { name: 'New automation', exact: true }))
    await win.locator('.set-row', { hasText: 'Name' }).locator('input').fill('Weekend weather')
    await win.locator('.set-row', { hasText: 'Prompt' }).locator('textarea').fill('Look at the weather for Saturday and Sunday here, and tell me which day is better for the allotment.')
    await shoot('automation-new', { el: section('Automation') })
    await sized(SIZE.width, 1000, async () => {
      const when = section('When')
      const top = () => when.evaluate((el) => el.scrollIntoView({ block: 'start' }))
      await top()
      await shoot('automation-when', { el: when, settle: top, pad: 8 })
      await when.locator('select').first().selectOption({ label: 'Every so often' })
      await sleep(400)
      await when.getByRole('switch').first().check()
      await sleep(600)
      await shoot('automation-hours', { el: when, settle: top, pad: 8 })
      await when.locator('select').first().selectOption({ label: 'When a web page changes' })
      await sleep(600)
      await when.locator('input[type=url], input[type=text]').first().fill('https://www.ticketmaster.com/event/radiohead-berlin').catch(() => {})
      await shoot('automation-watch', { el: when, settle: top, pad: 8 })
    })
    await go('/automations')
    await click(win.locator('.automation-row', { hasText: 'Check my flight' }).locator('.automation-line'))
    await shoot('automation-runs', { el: section('Status'), also: [section('Runs')] })
    // One bot's own, on the Automations tab of its settings.
    await botPage(bots.kumi, 'automations')
    await shoot('bot-automations', { el: '.set-column', pad: 8, maxHeight: 340 })
  }],
  [['usage'], async () => {
    await go('/-usage')
    await sized(SIZE.width, 1100, () => shoot('usage', { settle: () => win.getByText('5-hour session').waitFor() }))
  }],
  [['settings-general', 'settings-chat', 'settings-appearance', 'settings-advanced', 'settings-browser', 'master-prompt', 'privacy', 'about'], async () => {
    await sized(SIZE.width, 1300, async () => {
      for (const [name, page] of [['settings-general', 'general'], ['settings-chat', 'chat'], ['settings-appearance', 'appearance'], ['settings-advanced', 'advanced'], ['settings-browser', 'browser']]) {
        await go(`/settings/${page}`)
        // Appearance: light or dark, and the themes, under it; elsewhere the first section and the last.
        await shoot(name, { el: win.locator('section.set-section').first(), also: [win.locator('section.set-section').nth(page === 'appearance' ? 1 : -1)], pad: 8 })
      }
    })
    await go('/settings/prompt')
    await shoot('master-prompt')
    await go('/settings/privacy')
    await shoot('privacy', { el: section('Usage and errors') })
    await go('/settings/about')
    await shoot('about', { el: section('OpenKumi') })
  }],
  [['add-environment', 'pair'], async () => {
    await go('/settings/environments')
    await click(win.getByRole('button', { name: 'Add environment' }))
    const form = section('Other computers')
    await form.locator('input').nth(0).fill('192.168.1.20:4317')
    await form.locator('input').nth(2).fill('Mac mini')
    await shoot('add-environment', { el: '.set-column', pad: 8 })
    await go('/settings/profile')
    const lan = win.getByRole('switch', { name: 'Let other devices connect' })
    await lan.check()
    await sleep(1500)
    await click(win.getByRole('button', { name: 'Pair a device' }))
    // The picture to scan carries this computer's address: drawn again with the one the words show.
    const code = (await win.locator('.pair-code').textContent()).trim()
    const qr = qrcode(0, 'M')
    qr.addData(`openkumi://pair?address=${encodeURIComponent('192.168.1.20:4317')}&code=${encodeURIComponent(code)}`)
    qr.make()
    const size = qr.getModuleCount()
    const squares = []
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (qr.isDark(y, x)) squares.push(`M${x + 2} ${y + 2}h1v1h-1z`)
    await win.evaluate(([box, d]) => {
      const svg = document.querySelector('.pair-qr svg')
      svg.setAttribute('viewBox', box)
      svg.querySelector('path').setAttribute('d', d)
    }, [`0 0 ${size + 4} ${size + 4}`, squares.join('')])
    await sized(SIZE.width, 1100, () => shoot('pair', { el: section('Devices') }))
    await lan.uncheck()
  }],
  [['hidden-bots'], async () => {
    // Researcher is one Alex uses through the other bots: hidden for this picture, and listed again after it.
    await open(bots.kumi)
    await api('PATCH', '/api/settings', { hiddenBots: [bots.researcher.id] })
    await win.locator('.hidden-head').waitFor()
    if ((await win.locator('.hidden-head').getAttribute('aria-expanded')) !== 'true') await click(win.locator('.hidden-head'))
    await shoot('hidden-bots', { el: 'nav.sidebar', pad: 0 })
    await click(win.locator('.hidden-head'))
    await api('PATCH', '/api/settings', { hiddenBots: [] })
    await win.locator('.sidebar .item', { hasText: 'Researcher' }).waitFor()
  }],

  // Last, as they set bots to work.
  [['queue', 'marks', 'queue-held'], async () => {
    // Something new for each of the other bots to wear beside its name: news from Travel that should
    // not wait, and a result from one of Chef's automations.
    await say(bots.travel.id, 'Keep an eye on Friday’s flight for me.', '18:40')
    const dinners = (await api('GET', '/api/automations')).find((a) => a.title === 'Plan next week’s dinners')
    await api('POST', `/api/automations/${dinners.id}/run`)
    await until(async () => (await itemsOf((await state()).threads.find((t) => t.botId === bots.chef.id && t.kind === 'chat' && !t.archivedAt).id)).some((d) => d.type === 'message' && d.text?.includes('dinners are planned')), 'Chef to pass on its result')
    await open(bots.kumi)
    const busy = await api('POST', `/api/bots/${bots.kumi.id}/messages`, { text: 'Sort the photos from the Lisbon trip into albums, by day.' })
    await until(async () => (await state()).threads.some((t) => t.id === busy.id && t.status === 'running'), 'Kumi to start')
    await api('POST', `/api/bots/${bots.kumi.id}/messages`, { text: 'Only the ones with people in them, actually.' })
    await api('POST', `/api/bots/${bots.kumi.id}/messages`, { text: 'And make a separate album for the food.' })
    await win.locator('.waiting-card').nth(1).waitFor()
    await shoot('queue', { settle: () => scroll('end'), el: '.waiting', also: ['.composer'], pad: 16 })
    await shoot('marks', { el: win.locator('.side-scroll .item').first(), also: [win.locator('.side-scroll .item').last()], pad: 8 })
    await api('POST', `/api/threads/${busy.id}/stop`)
    await win.getByText('Held back').waitFor()
    await shoot('queue-held', { settle: () => scroll('end'), el: '.waiting', also: ['.composer'], pad: 16 })
  }],
  [['browser', 'browser-docked', 'browser-control'], async () => {
    await open(bots.travel)
    const told = await api('POST', `/api/bots/${bots.travel.id}/messages`, { text: 'Put together three days in Lisbon for the end of March: what to see, where to eat and how to get around. Keep it relaxed.' })
    await until(async () => (await itemsOf(told.id)).filter((d) => d.type === 'function_call_output').length >= 2, 'Travel to browse')
    await sleep(3000)
    await shoot('browser')
    if (wanted('browser-docked') || wanted('browser-control')) {
      await click(win.getByRole('button', { name: 'Dock beside the chat' }))
      await sleep(1500)
      await shoot('browser-docked')
      await click(win.locator('aside.pane').getByRole('button', { name: 'Take control' }).first())
      await sleep(1500)
      await shoot('browser-control', { el: 'aside.pane', pad: 0 })
      await click(win.locator('aside.pane').getByRole('button', { name: 'Hand back' }).first()).catch(() => {})
    }
    await api('POST', `/api/threads/${told.id}/stop`)
  }],
  [['browser-ask'], async () => {
    await open(bots.kumi)
    const told = await api('POST', `/api/bots/${bots.kumi.id}/messages`, { text: 'Star the OpenKumi repository on GitHub for me.' })
    await until(async () => (await itemsOf(told.id)).some((d) => d.type === 'function_call' && d.name === 'browser_ask_user'), 'Kumi to ask for a sign-in')
    await sleep(4000)
    await shoot('browser-ask')
    await api('POST', `/api/threads/${told.id}/stop`)
  }],
  // Last of all, as it writes a month of how Alex and the bots worked together into the database:
  // none of the scenes before it see that history.
  [['team', 'team-share'], async () => {
    teamHistory()
    await go('/-stats')
    await sized(1280, 1180, async () => {
      await shoot('team', { el: '.team-card', pad: 8, settle: () => win.locator('.team-fact').first().waitFor() })
      await win.locator('.team-top').getByRole('button', { name: 'Share' }).click()
      const picture = win.locator('.team-share-picture')
      await until(async () => (await picture.evaluate((c) => c.toDataURL('image/png').length)) > 50_000, 'the picture to be drawn')
      await shoot('team-share', { el: win.locator('.dialog'), pad: 0 })
      await win.keyboard.press('Escape')
    })
  }],
]

/**
 * A month of how Alex and the bots worked together, for Team View: what Alex wrote to each bot, the
 * bots' messages to each other, their questions for Alex, calls, the tools they used, automation
 * runs and subagents. Written straight into the database, in an earlier conversation of each bot's,
 * on a fixed seed, so the pictures come out the same each time.
 */
function teamHistory() {
  const db = new DatabaseSync(path.join(dataOf(home), 'openkumi.db'))
  // The server may still be writing what the last scenes' bots did: wait for it rather than fail.
  db.exec('PRAGMA busy_timeout = 15000')
  const B = { kumi: bots.kumi, travel: bots.travel, inbox: bots.inbox, chef: bots.chef, researcher: bots.researcher }
  const now = Date.now()
  const DAY = 24 * HOUR
  let seed = 11
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const pick = (n) => Math.floor(rnd() * n)
  const thread = db.prepare("INSERT INTO threads (id, bot_id, parent_id, title, kind, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'idle', ?, ?)")
  const insert = db.prepare('INSERT INTO items (thread_id, data, created_at) VALUES (?, ?, ?)')
  let n = 0
  const newId = () => `thr_team${String(++n).padStart(5, '0')}`
  const earlier = {}
  for (const [k, bot] of Object.entries(B)) {
    earlier[k] = newId()
    thread.run(earlier[k], bot.id, null, 'Earlier', 'chat', now - 31 * DAY, now - 3 * DAY)
    db.prepare('UPDATE threads SET archived_at = ? WHERE id = ?').run(now - 3 * DAY, earlier[k])
  }
  const item = (k, data, at) => insert.run(earlier[k], JSON.stringify(data), Math.round(at))
  const mine = (k, at) => item(k, { type: 'message', role: 'user', source: 'user', text: '…' }, at)
  const sent = (from, to, at, ask = false) => item(from, { type: 'sent', to: { id: B[to].id, name: B[to].name }, text: '…', replyWanted: ask, key: `m_team${++n}` }, at)
  const tool = (k, name, at) => item(k, { type: 'function_call', name, arguments: '{}', call_id: `c_team${++n}` }, at)
  const run = (k, title, at) => thread.run(newId(), B[k].id, null, title, 'automation', Math.round(at), Math.round(at + 40_000))
  const helper = (k, at) => thread.run(newId(), B[k].id, earlier[k], 'A look', 'subagent', Math.round(at), Math.round(at + 90_000))
  for (let d = 30; d >= 3; d--) {
    const day = now - d * DAY
    const at = (h) => day - (now % DAY) + h * HOUR + pick(50) * 60_000
    const weekend = [0, 6].includes(new Date(day).getDay())
    for (let i = 0; i < (weekend ? 2 : 4) + pick(3); i++) mine('kumi', at(8 + pick(12)))
    for (let i = 0; i < 1 + pick(3); i++) mine('inbox', at(8 + pick(10)))
    if (rnd() < 0.6) mine('chef', at(18 + pick(3)))
    if (rnd() < 0.45) mine('travel', at(12 + pick(8)))
    if (rnd() < 0.5) mine('researcher', at(9 + pick(8)))
    // Inbox asks Kumi to put things in the calendar; Kumi passes things on; Travel asks Researcher.
    for (let i = 0; i < 1 + pick(3); i++) {
      const h = 9 + pick(9)
      sent('inbox', 'kumi', at(h), true)
      sent('kumi', 'inbox', at(h) + 120_000)
    }
    if (rnd() < 0.55) sent('kumi', 'travel', at(10 + pick(8)))
    if (rnd() < 0.5) sent('kumi', 'chef', at(17))
    if (rnd() < 0.4) {
      sent('travel', 'researcher', at(14), true)
      sent('researcher', 'travel', at(14) + 300_000)
    }
    if (rnd() < 0.35) sent('chef', 'inbox', at(19))
    if (rnd() < 0.3) sent('researcher', 'kumi', at(16))
    if (rnd() < 0.45) tool('kumi', 'ask_user', at(11))
    if (rnd() < 0.3) tool('travel', 'ask_user', at(15))
    if (rnd() < 0.25) item('kumi', { type: 'call', seconds: 80, lines: [] }, at(8))
    for (let i = 0; i < 3 + pick(4); i++) tool('inbox', 'mcp__gmail__search_mail', at(8 + pick(10)))
    for (let i = 0; i < 2 + pick(3); i++) tool('kumi', 'mcp__google-calendar__find_events', at(9 + pick(9)))
    for (let i = 0; i < 4 + pick(8); i++) tool('travel', 'browser_navigate', at(13 + pick(5)))
    for (let i = 0; i < 2 + pick(4); i++) item('researcher', { type: 'web_search_call' }, at(10 + pick(8)))
    for (const h of [7, 11, 15, 19]) if (!weekend || h === 11) run('inbox', 'Morning inbox', at(h))
    if (new Date(day).getDay() === 1) run('researcher', 'Weekly reading', at(8))
    if (new Date(day).getDay() === 0) run('chef', 'Plan the week’s dinners', at(17))
    if (rnd() < 0.5) run('travel', 'Flight price check', at(9))
    for (let i = 0; i < pick(3); i++) helper('researcher', at(10 + pick(6)))
  }
  db.close()
}

/** Starts the other computer, open to the home network as one that lets devices connect is. */
async function startMini() {
  mini = spawn(process.execPath, [SERVER], { env: { ...env, OPENKUMI_HOME: MINI.home, OPENKUMI_PORT: String(MINI.port), OPENKUMI_LAN: '1', OPENKUMI_COMPUTER_NAME: 'Alex’s Mac mini' }, stdio: 'ignore' })
  await until(() => fetch(`http://127.0.0.1:${MINI.port}/api/hello`).then((r) => r.ok, () => false), 'the other server to start')
}

SCENES.push([['environments-remote'], async () => {
  if (!mini) await startMini()
  // Paired over the home network, as from another computer in the house.
  const { addresses } = await api('GET', '/api/addresses', undefined, MINI)
  const address = (addresses.find((a) => /\/\/(192\.168|10\.|172\.)/.test(a)) ?? addresses[0] ?? `http://127.0.0.1:${MINI.port}`).replace(/^http:\/\//, '')
  const { code } = await api('POST', '/api/pairing', undefined, MINI)
  await go('/settings/environments')
  await click(win.getByRole('button', { name: 'Add environment' }))
  const form = section('Other computers')
  await form.locator('input').nth(0).fill(address)
  await form.locator('input').nth(1).fill(code)
  await form.locator('input').nth(2).fill('Mac mini')
  await click(form.getByRole('button', { name: 'Pair and add' }))
  await win.getByText('Connected', { exact: false }).first().waitFor({ timeout: 30_000 })
  await go('/settings/environments')
  await click(win.locator('section.set-section button', { hasText: /\d+ address/ }).first()).catch(() => console.warn('No list of addresses to open'))
  await sleep(1500)
  await shoot('environments-remote', { el: '.set-column', pad: 8 })
}])

/** Every scene that takes a picture wanted, in order. One that fails is said, and the rest go on. */
async function scenes(names) {
  const failed = []
  for (const [shots, run] of SCENES) {
    if (!shots.some((name) => (names ? names.includes(name) : wanted(name)))) continue
    try {
      await run()
    } catch (e) {
      failed.push(shots.join(', '))
      console.error(`Scene ${shots.join(', ')} failed: ${e.stack}`)
      await win.keyboard.press('Escape').catch(() => {})
    }
  }
  if (failed.length) console.error(`\nThese failed: ${failed.join('; ')}`)
  return failed
}

/** Takes orders over a socket file only this account can reach, with the helpers in scope, until told to stop. */
function explore() {
  // scene('queue', …) takes those pictures, as the full run would.
  const scene = async (...names) => {
    forced = names
    try {
      return await scenes(names)
    } finally {
      forced = null
    }
  }
  const helpers = { win, app, api, state, itemsOf, say, go, open, closeAll, botPage, atTop, snap, shoot, scene, section, scroll, click, unfold, sized, tidy, ring, unring, resize, sleep, until, bots, SAM, tmp, home, dataOf, path, fs, sharp }
  const AsyncFunction = (async () => {}).constructor
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        let code = ''
        for await (const chunk of req) code += chunk
        if (code.trim() === 'stop') return res.end('stopping\n'), server.close(), resolve()
        const result = await new AsyncFunction(...Object.keys(helpers), code)(...Object.values(helpers))
        res.end((typeof result === 'string' ? result : JSON.stringify(result, null, 1)) + '\n')
      } catch (e) {
        // Also when whoever asked went away before the whole of the code came: nothing to answer then.
        if (!res.destroyed) res.end(`Error: ${e instanceof Error ? e.stack : String(e)}\n`)
      }
    })
    const socket = path.join(tmp, 'explore.sock')
    server.once('error', reject)
    server.listen(socket, () => console.log(`Exploring: curl -s --unix-socket ${socket} http://x -d "<code>"   (-d stop to end)`))
  })
}

let server
let mini
let other
/** Closes the app, stops the servers and takes the temporary folder away: at the end, or when stopped. */
let cleaning
function cleanUp() {
  cleaning ??= (async () => {
    await app?.close().catch(() => {})
    // Each server lets go of its folder before the folder is taken away: asked to stop, then made to.
    for (const child of [server, mini, other]) {
      if (!child || child.exitCode !== null || child.signalCode !== null) continue
      const gone = new Promise((resolve) => child.once('exit', resolve))
      child.kill('SIGTERM')
      let timer
      const late = await Promise.race([gone.then(() => false), new Promise((resolve) => (timer = setTimeout(resolve, 10_000, true)))])
      clearTimeout(timer)
      if (late) {
        child.kill('SIGKILL')
        await gone
      }
    }
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  })()
  return cleaning
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => cleanUp().finally(() => process.exit(130)))
try {
  if (!fs.existsSync(path.join(root, 'apps/desktop/dist/main.cjs')) || !args.includes('--no-build')) {
    for (const app of ['@openkumi/web', '@openkumi/desktop']) {
      const built = spawnSync('npm', ['run', 'build', '-w', app], { cwd: root, stdio: 'inherit' })
      if (built.status) throw new Error(`Building ${app} failed`)
    }
  }
  fs.mkdirSync(OUT, { recursive: true })

  // 1. The server alone, to set the scenes up.
  server = spawn(process.execPath, [SERVER], { env, stdio: 'ignore' })
  await until(up, 'the server to start')
  await setUp()
  server.kill('SIGTERM')
  await new Promise((resolve) => server.once('exit', resolve))
  server = null
  age()

  // 2. The app, running the bots on this computer.
  const electron = (await import('electron')).default
  app = await _electron.launch({ executablePath: electron, args: ['.', '--force-device-scale-factor=2'], cwd: desktop, env })
  win = await app.firstWindow()
  await resize()
  await win.emulateMedia({ reducedMotion: 'reduce' })
  await win.locator('.welcome-start').first().waitFor()
  // Tall enough for both ways to start. Kept still (reduced motion), without the line that says so.
  await resize(SIZE.width, 860)
  await shoot('welcome', { settle: () => win.getByText('set to reduce motion').evaluateAll((els) => els.forEach((el) => (el.style.visibility = 'hidden'))) })
  await resize()
  await win.locator('.welcome-start', { hasText: 'Run them on this computer' }).click()
  await win.locator('.sidebar .item', { hasText: 'Travel' }).waitFor({ timeout: 90_000 })
  await sleep(1500)

  if (EXPLORE) await explore()
  else if ((await scenes()).length) process.exitCode = 1
} finally {
  await cleanUp()
}
