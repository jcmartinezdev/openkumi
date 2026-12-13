import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'kumi-dashboards-'))
// PostHog as it ships, at a stand-in for its service that answers a count from a file the test writes.
// Outside the home, whose layout the server tidies as it starts.
const powers = fs.mkdtempSync(path.join(os.tmpdir(), 'kumi-dashboard-powers-'))
const posthogCount = path.join(home, 'posthog-count')
const posthogAsked = path.join(home, 'posthog-asked')
fs.cpSync(path.resolve('superpowers'), powers, { recursive: true })
const posthogFile = path.join(powers, 'posthog', 'superpower.json')
const posthogShipped = JSON.parse(fs.readFileSync(posthogFile, 'utf8'))
fs.writeFileSync(posthogFile, JSON.stringify({ ...posthogShipped, mcp: { command: process.execPath, args: [path.resolve('test/fixtures/mcp-posthog.mjs'), posthogCount, posthogAsked], reads: posthogShipped.mcp.reads } }))
Object.assign(process.env, { OPENKUMI_HOME: home, OPENKUMI_MOCK: '1', OPENKUMI_VAULT_KEYS: path.join(home, 'keys'), OPENKUMI_SUPERPOWERS: powers })
const db = await import('../src/db.ts')
const { workspaceDir } = await import('../src/config.ts')
const dash = await import('../src/dashboards.ts')
const sources = await import('../src/dashboard-sources.ts')
const { createBot } = await import('../src/bots.ts')
const secrets = await import('../src/secrets.ts')
const { getProvider } = await import('../src/providers/index.ts')
const { id: botId } = await createBot({ name: 'Tester', provider: 'mock', look: { creature: 'bear' } })
const { id: other } = await createBot({ name: 'Other', provider: 'mock', look: { creature: 'bear' } })
const original = globalThis.fetch
after(() => {
  globalThis.fetch = original
  db.closeDb()
  fs.rmSync(home, { recursive: true, force: true })
  fs.rmSync(powers, { recursive: true, force: true })
})
const widget = { id: 'a', source: 'runs', title: 'Started', chart: 'line', every: 15 }
const spec = { title: 'Tests', mode: 'alert', widgets: [widget], rule: { widget: 'a', below: false, threshold: 10 } }
const create = async (settings = spec) => dash.save((await dash.preview({ botId, spec: settings })).ticket)

test('report widgets stay in this bot’s files and track labels even when a report is reordered', async () => {
  const folder = path.join(workspaceDir(botId), 'files', 'reports')
  fs.mkdirSync(folder, { recursive: true })
  const target = 'files/reports/YYYY-MM-DD.json'
  const report = { ...widget, source: 'report', target, field: 'kpi:Visits' }
  const read = (w) => dash.preview({ botId, spec: { ...spec, widgets: [w] } })
  const publish = (name, data) => fs.writeFileSync(path.join(folder, name), JSON.stringify(data))
  await assert.rejects(read(report), /No dated/)
  publish('2026-03-02.json', { kpis: [{ label: 'Visits', value: '1,200' }] })
  publish('2026-03-09.json', {
    kpis: [{ label: 'Rate', value: '2.5%' }, { label: 'Visits', value: '12.3k' }, { label: 'Duration', value: '65 s' }],
    totals: { clicks: [2, 4] },
  })
  publish('unrelated.json', { kpis: [{ label: 'Visits', value: 999 }] })
  const widgets = ['kpi:Visits', 'kpi:Rate', 'kpi:Duration', 'totals.clicks.1'].map((field, i) => ({ ...report, id: 'm' + i, field }))
  const preview = await dash.preview({ botId, spec: { title: 'Visits', mode: 'monitor', widgets } })
  assert.deepEqual(Object.values(preview.readings).map((r) => r.value), [12300, 2.5, 65, 4])
  assert.deepEqual(Object.values(preview.readings).map((r) => r.report.unit), ['k', '%', 's', undefined])
  assert.equal((await read({ ...report, target: 'files/reports/2026-03-02.json' })).readings.a.value, 1200)
  await assert.rejects(dash.preview({ botId: other, spec: { ...spec, widgets: [report] } }))
  for (const target of ['memory/stats.json', 'files/../stats.json', 'files/test.html', 'files/..\\stats.json', 'files/.git/config.json'])
    await assert.rejects(read({ ...report, target }))
  const outside = path.join(home, 'outside.json')
  fs.writeFileSync(outside, '{"kpis":[{"label":"Visits","value":33}]}')
  fs.symlinkSync(outside, path.join(folder, 'link.json'))
  await assert.rejects(read({ ...report, target: 'files/reports/link.json' }))
  const memory = path.join(workspaceDir(botId), 'memory')
  fs.mkdirSync(memory, { recursive: true })
  fs.symlinkSync(memory, path.join(folder, 'linked'))
  await assert.rejects(read({ ...report, target: 'files/reports/linked/stats.json' }), /symbolic links/)
  publish('2026-03-16.json', { kpis: [{ label: 'Visits', value: 1 }, { label: 'Visits', value: 2 }] })
  await assert.rejects(read(report), /exactly one/)
  publish('2026-03-16.json', { kpis: [{ label: 'Visits', value: 'unavailable' }] })
  await assert.rejects(read(report), /numeric/)
  const id = dash.save(preview.ticket)
  await wait(3)
  await dash.refresh(id)
  assert.ok(dash.board(id).stale)
  assert.equal(dash.board(id).readings.m0.latest.value, 12300)
  dash.forget(botId)
})

test('all fields of a report snapshot keep the time it was read', (t) => {
  const target = 'files/metrics.json'
  fs.writeFileSync(path.join(workspaceDir(botId), target), '{"views":10,"clicks":2}')
  const reports = new Map()
  const read = (field) => sources.reportReading(botId, { target, field }, reports)
  t.mock.timers.enable({ apis: ['Date'], now: 1000 })
  const views = read('views')
  t.mock.timers.tick(5000)
  const clicks = read('clicks')
  assert.deepEqual([views.at, clicks.at], [1000, 1000])
})

test('only owner chats can offer dashboard drafts, with no account, preview or saved board chosen by the bot', async () => {
  const { toolsFor } = await import('../src/tools.ts')
  const find = async (thread) => (await toolsFor(thread)).tools.find((t) => t.name === 'propose_dashboard')
  const thread = db.createThread({ botId })
  for (const kind of ['automation', 'subagent', 'channel']) assert.equal(await find({ ...thread, kind }), undefined)
  const tool = await find(thread)
  const args = { title: 'Activity', widgets: [{ title: 'Errors', source: 'sentry', target: '42', account: 'private', binding: 'injected' }] }
  tool.run({ ...args, commentary: true }, { thread })
  const item = db.listItems(thread.id).at(-1)
  const updated = db.updateThread(thread.id, { told: db.lastTold(thread.id) })
  assert.equal(updated.told, item.id, 'a draft alone marks the conversation unread')
  assert.equal(updated.last, args.title)
  const draft = dash.chatDraft(item.id)
  assert.equal(draft.spec.commentary, false)
  const w = draft.spec.widgets[0]
  assert.deepEqual([w.target, w.account, w.binding], ['', '', undefined])
  assert.equal(db.dashboardSummaries().length, 0)
  assert.throws(() => tool.run({ ...args, widgets: Array(9).fill(widget) }, { thread }))
  assert.throws(() => tool.run({ ...args, widgets: [{ ...widget, source: 'json', target: 'https://example.test/data?key=x', field: 'total' }] }, { thread }))
  assert.equal(db.listItems(thread.id).length, 1)
})
test('a chat design follows just the chosen columns, while history, alerts and source checks stay independent', async () => {
  const { toolsFor } = await import('../src/tools.ts')
  const thread = db.createThread({ botId })
  const tool = (await toolsFor(thread)).tools.find((t) => t.name === 'propose_dashboard')
  const target = 'files/designed.json'
  const publish = (visits, rows) => fs.writeFileSync(path.join(workspaceDir(botId), target), JSON.stringify({ visits, traffic: { rows } }))
  publish(7, [{ country: 'UK', visits: 7, private: 'excluded' }])
  const html = '<output></output><script>document.querySelector("output").textContent=window.dashboard.rows[0].visits</script>'
  const table = { widget: 1, field: 'traffic.rows', columns: ['country', 'visits'] }
  const widgets = [{ title: 'Visitors', source: 'report', target, field: 'visits' }]
  const propose = (overrides = {}) => tool.run({ title: 'Weekly', widgets, html, table, ...overrides }, { thread })
  assert.throws(() => propose({ html: '<b>7</b>' }), /live data/)
  assert.throws(() => propose({ html: 'window.dashboard'.repeat(10000) }), /design/)
  assert.throws(() => propose({ table: { ...table, columns: ['__proto__'] } }), /columns/)
  assert.throws(() => propose({ table: { ...table, columns: ['missing'] } }), /missing/)
  assert.throws(() => propose({ table: { ...table, widget: 2 } }), /report widget/)
  propose({ alert: { widget: 1, below: false, threshold: 10 } })
  const item = db.listItems(thread.id).at(-1)
  const draft = dash.chatDraft(item.id)
  assert.equal(draft.spec.view.html, html)
  assert.equal(draft.table, undefined)
  const request = { botId, spec: draft.spec, draftItem: item.id }
  const first = await dash.preview(request)
  assert.deepEqual(first.table, [{ country: 'UK', visits: 7 }])
  const id = dash.save(first.ticket)
  assert.equal(dash.board(id).spec.view.html, html)
  assert.doesNotMatch(JSON.stringify(db.dashboardSummaries()), /country|window.dashboard/)
  await wait(3)
  publish(12, [{ country: 'DE', visits: 12, private: 'excluded' }])
  await dash.refresh(id)
  const d = dash.board(id)
  assert.deepEqual(d.table, [{ country: 'DE', visits: 12 }])
  assert.deepEqual(db.dashboardHistory(id).w1.map(p => p.value), [7, 12])
  assert.ok(d.notice)
  await wait(3)
  publish(8, [{ country: 'ES', visits: { invalid: true } }])
  await dash.refresh(id)
  const broken = dash.board(id)
  assert.ok(broken.stale && broken.tableError)
  assert.equal(broken.table, undefined)
  assert.equal(broken.readings.w1.latest.value, 8)
  assert.equal(broken.notice, undefined)
  await wait(3)
  publish(9, [])
  await dash.refresh(id)
  assert.deepEqual(dash.board(id).table, [])
  assert.equal(dash.board(id).stale, false)
  // Apply another chat design to that same dashboard. Both cards must lead back to it.
  propose({ html: html + '<style>output{color:teal}</style>' })
  const draftItem = db.listItems(thread.id).at(-1).id
  const another = dash.chatDraft(draftItem)
  const next = { ...d.spec, view: another.spec.view }
  const edit = { id, revision: d.revision, botId, draftItem, spec: next }
  await assert.rejects(dash.preview({ ...edit, botId: other }))
  const duplicate = await dash.preview({ ...request, draftItem, spec: next })
  await wait(3)
  publish(14, [{ country: 'ES', visits: 14 }])
  assert.equal(dash.save((await dash.preview(edit)).ticket), id)
  assert.throws(() => dash.save(duplicate.ticket), /already saved/)
  assert.equal(dash.chatDraft(draftItem).dashboardId, id)
  assert.equal(dash.board(id).spec.view.html, next.view.html)
  assert.deepEqual(db.dashboardHistory(id).w1.map(p => p.value), [7, 12, 8, 9, 14])
  assert.equal(dash.board(id).table[0].visits, 14)
  assert.ok(dash.board(id).notice)
  // Only a sibling metric is due. Its read should still bring in the new breakdown.
  const sibling = { ...next.widgets[0], id: 'w2', field: 'traffic.rows.0.visits' }
  const spec = { ...next, widgets: [...next.widgets, sibling] }
  dash.save((await dash.preview({ id, revision: dash.board(id).revision, botId, spec })).ticket)
  const scheduled = dash.board(id)
  scheduled.readings.w2.next = 0
  db.saveDashboard(scheduled)
  const pending = await dash.preview({ id, revision: scheduled.revision, botId, spec })
  await wait(3)
  publish(16, [{ country: 'ES', visits: 16 }])
  await dash.refresh(id, false)
  assert.throws(() => dash.save(pending.ticket), /dashboard changed/)
  assert.equal(dash.board(id).table[0].visits, 16)
  assert.equal(dash.board(id).readings.w1.latest.value, 14)
  dash.forget(botId)
})

let models = 0
getProvider('mock').stream = async function* (req) {
  models++
  assert.deepEqual(req.tools, [])
  assert.equal(req.webSearch, false)
  const text = req.instructions.startsWith('Propose')
    ? JSON.stringify({ ...spec, widgets: [{ ...widget, account: 'injected', target: 'injected' }], commentary: true })
    : req.instructions.startsWith('Explain')
      ? '{"report":"New spike","title":"Review spike","description":"High volume"}'
      : 'Latest readings.'
  yield { type: 'item', item: { type: 'message', role: 'assistant', text } }
  yield { type: 'usage', model: 'mock', input: 12, cached: 0, output: 7 }
}

test('single-use previews, per-bot data, stale edits, paused and archived boards', async () => {
  const preview = await dash.preview({ botId, spec })
  assert.equal(db.dashboardSummaries().length, 0)
  const id = dash.save(preview.ticket)
  assert.throws(() => dash.save(preview.ticket))
  assert.equal(dash.board(id).breached, false)
  assert.equal(db.dashboardSummaries()[0].readings, undefined)
  await assert.rejects(dash.preview({ id, revision: 1, botId: other, spec }))
  const pending = await dash.preview({ id, revision: 1, botId, spec })
  dash.change(id, { revision: 1, action: 'paused' })
  assert.throws(() => dash.save(pending.ticket))
  assert.throws(() => dash.refresh(id))
  dash.change(id, { revision: 2, action: 'archived' })
  assert.throws(() => dash.change(id, { revision: 3, action: 'active' }))
  dash.change(id, { revision: 3, action: 'paused' })
  dash.change(id, { revision: 4, action: 'active' })
  assert.deepEqual(db.dueDashboards(Date.now()), [id])
  assert.equal(models, 0)
  dash.forget(botId)
  assert.deepEqual(db.dashboardHistory(id), {})
})

test('real local readings and concurrent clicks share a refresh, with no model or new chat', async () => {
  const id = await create({ ...spec, widgets: [widget, { ...widget, id: 'b', chart: 'bars' }] })
  for (let i = 0; i < 10; i++) db.createThread({ botId, kind: 'automation', title: 'Fixture' })
  db.createThread({ botId: other, kind: 'automation', title: 'Other' })
  const size = db.listThreads().length
  await wait(5)
  await Promise.all([dash.refresh(id), dash.refresh(id)])
  const current = dash.board(id)
  assert.equal(current.reads, 2)
  assert.equal(current.readings.a.latest.value, 10)
  assert.equal(current.readings.b.latest.value, 10)
  assert.equal(db.dashboardHistory(id).a.length, 2)
  assert.ok(current.notice)
  assert.equal(models, 0)
  assert.equal(db.listThreads().length, size)
  dash.forget(botId)
})

const credential = 'test-key-for-a-source'
const addKey = (name, site) => secrets.save(botId, { name, value: credential, sites: [site], by: 'owner' })
const sentry = { ...widget, source: 'sentry', account: 'sentry', target: '42', field: 'example' }
const linear = { ...widget, id: 'b', source: 'linear', account: 'linear', target: '12345678-0000-0000-0000-123456789012', chart: 'list' }
const metrics = { ...spec, widgets: [sentry] }
addKey('sentry', 'sentry.io')
addKey('linear', 'api.linear.app')
const reply = (body) => new Response(JSON.stringify(body))
let count = 4
function feeds(url, init) {
  assert.equal(init.redirect, 'error')
  if (url.host === 'sentry.io') {
    assert.equal(url.searchParams.get('statsPeriod'), '1h')
    assert.equal(init.headers.Authorization, 'Bearer ' + credential)
    return reply({ data: [{ 'count()': count }] })
  }
  assert.equal(url.host, 'api.linear.app')
  assert.equal(init.headers.Authorization, credential)
  return reply({ data: { team: { issues: { nodes: [], pageInfo: { hasNextPage: false } } } } })
}
test('crossings survive reading back from SQLite, errors, repeat readings and recovery', async () => {
  globalThis.fetch = feeds
  const id = await create(metrics)
  const check = async (value) => {
    count = value
    await wait(3)
    await dash.refresh(id)
    return dash.board(id)
  }
  const first = (await check(18)).notice.id
  assert.equal((await check(18)).notice.id, first)
  const failed = await check(null)
  assert.ok(failed.stale)
  assert.equal(failed.notice.id, first)
  assert.equal(failed.readings.a.latest.value, 18)
  assert.equal(db.dashboardHistory(id).a.at(-1).value, null)
  assert.equal((await check(3)).notice, undefined)
  assert.notEqual((await check(11)).notice.id, first)
  assert.equal(models, 0)
  assert.ok(!JSON.stringify(dash.board(id)).includes(credential))
  const inverse = await create({ ...metrics, rule: { ...spec.rule, below: true, threshold: 10 } })
  await wait(3)
  count = 4
  await dash.refresh(inverse)
  assert.ok(dash.board(inverse).notice)
  dash.forget(botId)
})
test('PostHog is read through the bot’s PostHog superpower, and only once it is signed in', async () => {
  const { setSuperpower } = await import('../src/superpowers.ts')
  const { privateDir } = await import('../src/config.ts')
  const { closeAll } = await import('../src/mcp.ts')
  const events = { ...widget, id: 'p', source: 'posthog', title: 'Sign-ups', field: 'signed_up', account: '', target: '', chart: 'number' }
  const board = { ...spec, mode: 'monitor', rule: undefined, widgets: [events] }
  await assert.rejects(dash.preview({ botId, spec: board }), /Activate PostHog/)
  await setSuperpower(botId, 'posthog', true)
  // The sign-in a bot keeps for the service; the stand-in needs none, but the dashboard reads only with one.
  fs.mkdirSync(path.join(privateDir(botId), 'superpowers'), { recursive: true })
  fs.writeFileSync(path.join(privateDir(botId), 'superpowers', 'posthog.json'), JSON.stringify({ tokens: { access_token: 'a', token_type: 'bearer' } }))
  fs.writeFileSync(posthogCount, '7')
  const preview = await dash.preview({ botId, spec: board })
  assert.equal(preview.readings.p.value, 7)
  assert.equal(preview.spec.widgets[0].target, '')
  const asked = fs.readFileSync(posthogAsked, 'utf8').trim()
  assert.match(asked, /^call --json execute-sql \{"query":"SELECT count\(\) AS total FROM events WHERE event = 'signed_up' AND timestamp >= now\(\) - INTERVAL 24 HOUR"\}$/)
  // Another bot cannot read with this one's sign-in.
  await assert.rejects(dash.preview({ botId: other, spec: board }), /Activate PostHog/)
  const id = dash.save(preview.ticket)
  fs.writeFileSync(posthogCount, '9')
  await wait(3)
  await dash.refresh(id)
  assert.equal(dash.board(id).readings.p.latest.value, 9)
  // A quote cannot end the event's name in the query.
  assert.throws(() => sources.cleanSpec({ ...board, widgets: [{ ...events, field: "x' OR 1=1 --" }] }), /event name/)
  await setSuperpower(botId, 'posthog', false)
  await dash.refresh(id)
  assert.equal(dash.board(id).stale, true)
  dash.forget(botId)
  await closeAll?.()
})

test('the count is found however PostHog words its rows', () => {
  assert.equal(sources.postHogCount({ columns: ['total'], results: [[12]] }, ''), 12)
  assert.equal(sources.postHogCount({ results: [{ total: 5 }] }, ''), 5)
  assert.equal(sources.postHogCount({ result: JSON.stringify({ columns: ['x', 'total'], results: [[1, 44]] }) }, ''), 44)
  assert.equal(sources.postHogCount(undefined, 'Showing 1 of 1 rows\n| total |\n|-------|\n| 318 |\n'), 318)
  assert.equal(sources.postHogCount(undefined, 'total\n0'), 0)
  assert.equal(sources.postHogCount(undefined, 'Query failed'), undefined)
  // Another number beside the rows is not the count.
  assert.equal(sources.postHogCount({ rowCount: 1, data: { results: [[42]] } }, ''), 42)
  assert.equal(sources.postHogCount({ rowCount: 1, elapsed: 0.2 }, ''), undefined)
})

test('a list shows each dashboard’s first number and its last few readings, and the numbers in a feed can be listed', async () => {
  const id = await create({ ...spec, mode: 'monitor', rule: undefined, widgets: [{ ...widget, id: 'one', title: 'Runs' }, { ...widget, id: 'two', chart: 'bars' }] })
  for (let i = 0; i < 3; i++) {
    await wait(3)
    await dash.refresh(id)
  }
  const [summary] = db.dashboardSummaries().filter((d) => d.id === id)
  assert.equal(summary.widgets, 2)
  assert.equal(summary.headline.widget, 'one')
  assert.equal(summary.headline.title, 'Runs')
  assert.equal(summary.headline.recent.length, 4)
  assert.equal(summary.headline.value, summary.headline.recent.at(-1))
  dash.forget(botId)
  const { numbers, more } = sources.numbersIn({ amount: 1, base: 'EUR', rates: { GBP: 0.8351, USD: 1.0842 }, 'bad.key': 3, list: [{ price: 2 }], deep: { a: { b: { c: { d: { e: { f: 1 } } } } } } })
  assert.deepEqual(numbers, [
    { path: 'amount', value: 1 },
    { path: 'rates.GBP', value: 0.8351 },
    { path: 'rates.USD', value: 1.0842 },
    { path: 'list.0.price', value: 2 },
  ])
  assert.equal(more, 0)
  assert.equal(sources.numbersIn(Object.fromEntries(Array.from({ length: 70 }, (_, i) => ['n' + i, i]))).more, 10)
  await assert.rejects(dash.fields('http://example.com/feed.json'), /public https/)
  await assert.rejects(dash.fields('https://example.com/feed.json?x=1'), /no query/)
})

test('invalid inputs never reach tools, bot-scoped credentials cannot be borrowed', async () => {
  await assert.rejects(dash.preview({ botId: other, spec: metrics }))
  for (const w of [
    { ...widget, id: 'constructor' },
    { ...widget, source: 'write' },
    { ...widget, every: 0 },
    { ...widget, source: 'json', target: 'https://127.0.0.1/', field: 'key' },
    { ...sentry, source: 'posthog', field: "x' OR 1" },
  ]) {
    assert.throws(() => sources.cleanSpec({ ...spec, widgets: [w] }))
  }
  assert.throws(() => sources.issueList('not JSON'))
  assert.equal(sources.issueList({ issues: [{ identifier: 'T-4', title: 'Issue', status: 'Todo' }], hasNextPage: true }).more, true)
})
test('a late read after pause is ignored, rebinding a key starts fresh history', async () => {
  globalThis.fetch = feeds
  const id = await create(metrics)
  let release
  globalThis.fetch = () =>
    new Promise((resolve) => {
      release = resolve
    })
  await wait(3)
  const pending = dash.refresh(id)
  await wait(2)
  dash.change(id, { revision: 1, action: 'paused' })
  release(reply({ data: [{ 'count()': 120 }] }))
  await pending
  assert.equal(db.dashboardHistory(id).a.length, 1)
  dash.change(id, { revision: 2, action: 'active' })
  secrets.change(botId, 'sentry', { value: 'replaced-key-for-sentry' })
  await dash.refresh(id)
  assert.equal(dash.board(id).stale, true)
  globalThis.fetch = () => reply({ data: [{ 'count()': 80 }] })
  const next = await dash.preview({ id, revision: 3, botId, spec: metrics })
  dash.save(next.ticket)
  assert.equal(db.dashboardHistory(id).a.length, 1)
  assert.equal(dash.board(id).notice, undefined)
  dash.forget(botId)
  secrets.change(botId, 'sentry', { value: credential })
})
test('proposal has no effects, investigations and opt-in commentary count separately, issue approval is single use', async () => {
  const proposed = await dash.propose({ botId, spec, prompt: 'Make a chart' })
  assert.equal(proposed.widgets[0].account, '')
  assert.equal(proposed.commentary, false)
  assert.equal(db.dashboardSummaries().length, 0)
  let writes = 0
  globalThis.fetch = (url, init) => {
    if (init.body && JSON.parse(init.body).variables.title === 'Already filed')
      return reply({ data: { team: { issues: { nodes: [{ identifier: 'T-8', url: 'https://linear.app/example/issue/T-8' }] } } } })
    if (init.body && JSON.parse(init.body).query.startsWith('mutation')) {
      writes++
      assert.equal(JSON.parse(init.body).variables.input.title, 'Edited title')
      return reply({ data: { issueCreate: { success: true, issue: { identifier: 'T-12', url: 'https://linear.app/example/issue/T-12' } } } })
    }
    return feeds(url, init)
  }
  count = 4
  const id = await create({ ...metrics, widgets: [sentry, linear], mode: 'investigate', commentary: true })
  const check = async (n) => {
    count = n
    await wait(3)
    await dash.refresh(id)
    return dash.board(id)
  }
  const d = await check(18)
  assert.equal(d.incident.report, 'New spike')
  assert.equal(d.comment, 'Latest readings.')
  assert.equal(d.tokens, 38)
  assert.equal(d.modelRuns, 2)
  assert.equal((await check(18)).modelRuns, 3)
  assert.equal(writes, 0)
  const body = { revision: 1, incident: d.incident.id, draftId: d.incident.draft.draftId, approve: true, title: 'Edited title', description: 'Repro' }
  const result = dash.review(id, body)
  assert.throws(() => dash.review(id, body))
  await result
  assert.equal(writes, 1)
  assert.equal(dash.board(id).incident.action, 'Created T-12')
  await check(3)
  const next = await check(12)
  dash.review(id, { ...body, incident: next.incident.id, draftId: next.incident.draft.draftId, approve: false })
  assert.equal(dash.board(id).incident.action, 'Declined')
  await check(3)
  const duplicate = await check(12)
  await dash.review(id, { ...body, incident: duplicate.incident.id, draftId: duplicate.incident.draft.draftId, title: 'Already filed' })
  assert.equal(dash.board(id).incident.action, 'Existing issue T-8')
  assert.equal(writes, 1)
  dash.forget(botId)
})

test('PostHog reads a fixed project and event, errors in other sources do not block healthy values', async () => {
  addKey('analytics', 'eu.posthog.com')
  const posthog = { ...widget, id: 'p', source: 'posthog', account: 'analytics', region: 'eu', field: 'Installed', target: '24' }
  let calls = 0
  globalThis.fetch = (url, init) => {
    assert.equal(url.href, 'https://eu.posthog.com/api/projects/24/query/')
    assert.equal(init.redirect, 'error')
    assert.match(JSON.parse(init.body).query.query, /event = 'Installed'.*INTERVAL 24 HOUR/)
    return ++calls === 1 ? reply({ results: [[23]] }) : new Response(null, { status: 401 })
  }
  const id = await create({ ...spec, widgets: [widget, posthog] })
  await wait(3)
  await dash.refresh(id)
  const d = dash.board(id)
  assert.equal(d.readings.p.latest.value, 23)
  assert.ok(d.readings.p.error)
  assert.equal(d.readings.a.failures, 0)
  assert.equal(db.dashboardHistory(id).a.length, 2)
  dash.forget(botId)
})

test('a provider disabled by the owner gets no proposals or readings, even on a crossing', async () => {
  const { updateSettings } = await import('../src/settings.ts')
  const before = models
  globalThis.fetch = feeds
  count = 4
  const id = await create({ ...metrics, mode: 'investigate', commentary: true })
  updateSettings({ disabledProviders: ['mock'] })
  try {
    await assert.rejects(dash.propose({ botId, prompt: 'Daily activity', spec }), /switched off/)
    count = 18
    await wait(3)
    await dash.refresh(id)
    const current = dash.board(id)
    assert.equal(current.readings.a.latest.value, 18)
    assert.ok(current.notice)
    assert.equal(current.modelRuns, 0)
    assert.equal(models, before)
  } finally {
    updateSettings({ disabledProviders: [] })
    dash.forget(botId)
  }
})

test('redesigns keep fresh report values, respect pauses and investigate active crossings once', async () => {
  const target = 'files/crossing.json'
  const publish = (value) => fs.writeFileSync(path.join(workspaceDir(botId), target), JSON.stringify({ value, rows: [{ value }] }))
  const settings = { ...spec, mode: 'investigate', widgets: [{ ...widget, source: 'report', target, field: 'value' }] }
  for (const paused of [true, false]) {
    publish(7)
    const id = await create(settings)
    if (paused) dash.change(id, { revision: 1, action: 'paused' })
    const table = paused ? { widget: 'a', field: 'rows', columns: ['value'] } : undefined
    const view = { html: '<script>document.body.textContent=window.dashboard.widgets[0].display</script>', ids: ['a'], table }
    await wait(3)
    publish(12)
    const preview = await dash.preview({ id, botId, revision: dash.board(id).revision, spec: { ...settings, view } })
    dash.save(preview.ticket)
    const saved = dash.board(id)
    assert.equal(saved.readings.a.latest.value, 12)
    if (paused) {
      assert.equal(saved.notice, undefined)
      assert.equal(saved.breached, false)
      assert.equal(saved.modelRuns, 0)
      dash.change(id, { revision: saved.revision, action: 'active' })
    }
    await wait(3)
    await dash.refresh(id)
    assert.equal(dash.board(id).incident?.report, 'New spike')
    assert.equal(dash.board(id).modelRuns, 1)
    if (!paused) assert.equal(dash.board(id).incident.id, saved.notice.id)
    dash.forget(botId)
  }
})

test('an edited rule starts at preview and never supersedes a newer live reading', async () => {
  globalThis.fetch = feeds
  count = 4
  const id = await create({ ...metrics, mode: 'monitor' })
  count = 18
  await wait(3)
  dash.save((await dash.preview({ botId, id, revision: 1, spec: metrics })).ticket)
  await wait(3)
  await dash.refresh(id)
  assert.equal(dash.board(id).breached, true)
  assert.equal(dash.board(id).notice, undefined)
  const edit = await dash.preview({ botId, id, revision: 2, spec: { ...metrics, rule: { ...spec.rule, threshold: 8 } } })
  count = 3
  await wait(3)
  await dash.refresh(id)
  dash.save(edit.ticket)
  assert.equal(dash.board(id).breached, false)
  assert.equal(dash.board(id).readings.a.latest.value, 3)
  dash.forget(botId)
})

test('a healthy preview ends backoff and manual refresh cannot silently join a partial check', async () => {
  globalThis.fetch = feeds
  count = 1
  const both = { ...metrics, widgets: [sentry, { ...widget, id: 'b' }] }
  const id = await create(both)
  globalThis.fetch = () => new Response(null, { status: 403 })
  await wait(3)
  await dash.refresh(id)
  assert.match(dash.board(id).readings.a.error, /permissions/)
  globalThis.fetch = feeds
  dash.save((await dash.preview({ id, revision: 1, botId, spec: both })).ticket)
  assert.equal(dash.board(id).readings.a.next, 0)
  const partial = dash.refresh(id, false)
  assert.throws(() => dash.refresh(id), /in progress/)
  await partial
  assert.equal(dash.board(id).stale, false)
  dash.forget(botId)
})

test('a transient Linear failure permits a new draft after reconnection', async () => {
  globalThis.fetch = feeds
  count = 4
  const id = await create({ ...metrics, widgets: [sentry, linear], mode: 'investigate' })
  count = 13
  await wait(3)
  await dash.refresh(id)
  const incident = dash.board(id).incident
  assert.ok(incident.draft)
  globalThis.fetch = (url, init) => (url.host === 'api.linear.app' ? new Response(null, { status: 503 }) : feeds(url, init))
  await wait(3)
  await dash.refresh(id)
  assert.equal(dash.board(id).incident.draft, undefined)
  globalThis.fetch = feeds
  await wait(3)
  await dash.refresh(id)
  const task = dash.investigate(id, 1, incident.id)
  assert.throws(() => dash.refresh(id), /in progress/)
  await task
  assert.ok(dash.board(id).incident.draft)
  dash.forget(botId)
})

test('an approval cannot follow an investigation to a different Linear team', async () => {
  const alternate = { ...linear, id: 'c', target: '12345678-0000-0000-0000-123456789013' }
  let failFirst = false
  let mutations = 0
  globalThis.fetch = (url, init) => {
    if (init.body) {
      const { query, variables } = JSON.parse(init.body)
      if (query.startsWith('mutation')) mutations++
      if (failFirst && variables.id === linear.target) return new Response(null, { status: 503 })
    }
    return feeds(url, init)
  }
  count = 4
  const id = await create({ ...metrics, widgets: [sentry, linear, alternate], mode: 'investigate' })
  count = 18
  await wait(3)
  await dash.refresh(id)
  const incident = dash.board(id).incident
  assert.equal(incident.draft.widget, linear.id)
  const review = { revision: 1, incident: incident.id, draftId: incident.draft.draftId, approve: true, title: 'Edited for A', description: 'Repro' }
  failFirst = true
  await wait(3)
  await dash.refresh(id)
  await dash.investigate(id, 1, incident.id)
  const replacement = dash.board(id).incident.draft
  assert.equal(replacement.widget, alternate.id)
  assert.notEqual(replacement.draftId, review.draftId)
  assert.throws(() => dash.review(id, review), /no longer available/)
  assert.throws(() => dash.review(id, { ...review, approve: false }), /no longer available/)
  assert.throws(() => dash.review(id, { ...review, draftId: undefined }), /no longer available/)
  assert.equal(mutations, 0)
  assert.equal(dash.board(id).incident.draft.draftId, replacement.draftId)
  dash.forget(botId)
})

for (const failing of [false, true])
  test('a later preview beats a slow batch with an earlier ' + (failing ? 'failure' : 'reading'), async () => {
    count = 4
    globalThis.fetch = feeds
    const both = { ...metrics, widgets: [sentry, linear] }
    const id = await create({ ...both, mode: 'monitor' })
    let release
    if (failing) count = null
    globalThis.fetch = (url, init) =>
      url.host === 'api.linear.app'
        ? new Promise((resolve) => {
            release = () => resolve(feeds(url, init))
          })
        : feeds(url, init)
    await wait(3)
    const slow = dash.refresh(id)
    await wait(3)
    globalThis.fetch = feeds
    count = 18
    const preview = await dash.preview({ botId, id, revision: 1, spec: both })
    await wait(3)
    release()
    await slow
    dash.save(preview.ticket)
    assert.equal(dash.board(id).readings.a.latest.value, 18)
    assert.equal(dash.board(id).stale, false)
    const values = () => db.dashboardHistory(id).a.map((p) => p.value)
    assert.deepEqual(values(), [4, failing ? null : 4, 18])
    await wait(3)
    await dash.refresh(id)
    assert.deepEqual(values(), [4, failing ? null : 4, 18, 18])
    assert.equal(dash.board(id).notice, undefined)
    dash.forget(botId)
  })

test('changing a threshold is a silent new baseline and renaming the bot moves its history', async () => {
  const id = await create()
  const draft = await dash.preview({ id, revision: 1, botId, spec: { ...spec, rule: { ...spec.rule, threshold: 2 } } })
  dash.save(draft.ticket)
  assert.equal(dash.board(id).breached, true)
  assert.equal(dash.board(id).notice, undefined)
  const history = db.dashboardHistory(id)
  const { moveBot } = await import('../src/move.ts')
  const moved = await moveBot(botId, 'renamed')
  assert.equal(dash.board(id).botId, moved.id)
  assert.deepEqual(db.dashboardHistory(id), history)
  dash.forget(moved.id)
})
