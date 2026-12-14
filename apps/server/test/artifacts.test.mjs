import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'kumi-artifacts-'))
// PostHog as it ships, at a stand-in for its service that answers a count from a file the test writes.
// Outside the home, whose layout the server tidies as it starts.
const powers = fs.mkdtempSync(path.join(os.tmpdir(), 'kumi-artifact-powers-'))
const mailbox = path.join(home, 'mail.json')
const posthogCount = path.join(home, 'posthog-count')
const posthogAsked = path.join(home, 'posthog-asked')
fs.cpSync(path.resolve('superpowers'), powers, { recursive: true })
const posthogFile = path.join(powers, 'posthog', 'superpower.json')
const posthogShipped = JSON.parse(fs.readFileSync(posthogFile, 'utf8'))
fs.writeFileSync(posthogFile, JSON.stringify({ ...posthogShipped, mcp: { command: process.execPath, args: [path.resolve('test/fixtures/mcp-posthog.mjs'), posthogCount, posthogAsked], reads: posthogShipped.mcp.reads } }))
Object.assign(process.env, { OPENKUMI_HOME: home, OPENKUMI_MOCK: '1', OPENKUMI_FAKE_MAILBOX: mailbox, OPENKUMI_VAULT_KEYS: path.join(home, 'keys'), OPENKUMI_SUPERPOWERS: powers })
const db = await import('../src/db.ts')
const { workspaceDir } = await import('../src/config.ts')
const artifacts = await import('../src/artifacts.ts')
const { createBot } = await import('../src/bots.ts')
const { id: botId } = await createBot({ name: 'Tester', provider: 'mock' })
const { id: other } = await createBot({ name: 'Other', provider: 'mock' })
const signal = new AbortController().signal
const target = 'files/weekly/YYYY-MM-DD.json'
const directory = path.join(workspaceDir(botId), 'files/weekly')
fs.mkdirSync(directory, { recursive: true })
const write = (date, data) => fs.writeFileSync(path.join(directory, date + '.json'), JSON.stringify(data))
const design = {
  title: 'Weekly', description: 'Week in review', html: '<script>document.body.textContent=window.artifact.data.total</script>',
  sources: [
    { name: 'total', kind: 'report', target, field: 'total' },
    { name: 'days', kind: 'report', target, field: 'rows', columns: ['day', 'count'] },
  ],
}
const save = (input, owner = botId) => artifacts.save(owner, input, signal)
after(async () => {
  await (await import('../src/mcp.ts')).closeAll()
  db.closeDb()
  fs.rmSync(home, { recursive: true, force: true })
  fs.rmSync(powers, { recursive: true, force: true })
})

test('a live page gets selected columns, consistent snapshots and the last good data on failure', async () => {
  write('2026-03-01', { total: 15, rows: [{ day: 'Mon', count: 15, private: 'hidden' }] })
  const { id } = await save(design)
  const get = () => artifacts.view(id)
  assert.deepEqual(get().data.days, [{ day: 'Mon', count: 15 }])
  await assert.rejects(save(design, other))
  assert.throws(() => artifacts.definition(other, id))
  await assert.rejects(save({ id, revision: 1, title: 'Other' }, other))
  const first = get().refreshed
  write('2026-03-08', { total: 90, rows: [{ count: 90 }] })
  await artifacts.refresh(id)
  assert.match(get().error, /days/)
  assert.equal(get().data.total, 15)
  assert.equal(get().refreshed, first)
  assert.equal(get().history.total.length, 1)
  await save({ id, revision: 1, title: 'Renamed', every: 0 })
  assert.equal(get().data.total, 15)
  assert.equal(get().next, undefined)
  write('2026-03-15', { total: 27, rows: [{ day: 'Sun', count: 27 }] })
  await Promise.all([artifacts.refresh(id), artifacts.refresh(id)])
  assert.equal(get().error, undefined)
  assert.deepEqual(get().history.total.map(p => p.value), [15, 27])
  assert.equal(get().title, 'Renamed')
  assert.equal(get().revision, 2)
  await save({ id, revision: 2, sources: [{ name: 'total', kind: 'runs' }] })
  assert.deepEqual(get().history.total.map(p => p.value), [0])
  assert.deepEqual(get().reports, {})
  assert.throws(() => artifacts.remove(botId, id, 2))
  artifacts.remove(botId, id, 3)
  assert.throws(get)
})

test('a nullable reading keeps earlier numeric samples', async () => {
  const put = total => write('nullable', { total })
  put(12)
  const { id } = await save({ ...design, sources: [{ ...design.sources[0], target: 'files/weekly/nullable.json' }] })
  put(null)
  await artifacts.refresh(id)
  assert.equal(artifacts.view(id).data.total, null)
  put(15)
  await artifacts.refresh(id)
  assert.deepEqual(artifacts.view(id).history.total?.map(p => p.value), [12, 15])
  artifacts.remove(botId, id, 1)
})

test('invalid inputs never replace the previous design or read another workspace', async () => {
  const { id } = await save({ ...design, sources: [] })
  const outside = path.join(home, 'outside.json')
  fs.writeFileSync(outside, '{"total":12}')
  fs.symlinkSync(outside, path.join(directory, 'link.json'))
  for (const bad of ['memory/stats.json', 'files/../stats.json', 'files/.git/config.json', 'files/weekly/link.json']) {
    await assert.rejects(save({ id, revision: 1, sources: [{ ...design.sources[0], target: bad }] }))
  }
  for (const sources of [
    [{ name: '__proto__', kind: 'runs' }], [{ name: 'abc', kind: 'unknown' }], [design.sources[0], design.sources[0]],
    [{ name: 'a', kind: 'json', target: 'https://127.0.0.1/a' }], [{ name: 'a', kind: 'json', target: 'https://example.org/data?token=secret' }],
  ]) await assert.rejects(save({ ...design, sources }))
  for (const every of [1, -1, 5.1, 10081]) await assert.rejects(save({ ...design, every }))
  await assert.rejects(save({ ...design, html: '<div>fixed</div>' }))
  assert.equal(artifacts.view(id).revision, 1)
  artifacts.forget(botId)
})

test('the scheduler reads an overdue page once, skips manual pages and never edits the design', async (t) => {
  const start = Date.now()
  t.mock.timers.enable({ apis: ['Date'], now: start })
  const def = { ...design, sources: [{ name: 'total', kind: 'tokens' }] }
  const standalone = await save({ ...def, sources: [] })
  assert.equal(standalone.every, 0)
  const connected = await save({ id: standalone.id, revision: 1, sources: def.sources })
  assert.equal(connected.every, 60)
  artifacts.remove(botId, connected.id, 2)
  const live = await save({ ...def, every: 5 })
  const manual = await save({ ...def, every: 0 })
  t.mock.timers.tick(4 * 60_000)
  await artifacts.refresh(live.id)
  assert.equal(artifacts.get(live.id).next, start + 5 * 60_000)
  t.mock.timers.tick(2 * 3600_000)
  assert.deepEqual(db.dueArtifacts(Date.now()), [live.id])
  const stop = artifacts.startArtifacts()
  try {
    await wait(5)
    assert.deepEqual(db.dueArtifacts(Date.now()), [])
    assert.equal(artifacts.get(live.id).history.total.length, 3)
    assert.equal(artifacts.get(live.id).revision, 1)
    assert.equal(artifacts.get(manual.id).history.total.length, 1)
  } finally { stop() }
  artifacts.forget(botId)
})

test('a page reads a new report soon after it is saved, once per written file, and names the automations that write it', async () => {
  const automation = (id, owner, prompt, nextRunAt = null) => db.saveAutomation({
    id, botId: owner, title: id, prompt, trigger: { kind: 'time', schedule: { type: 'daily', time: '07:00', days: [] } }, enabled: true,
    createdBy: owner, nextRunAt, lastRunAt: null, lastStatus: null, lastError: null, lastThreadId: null, lastCheck: null, createdAt: 1, updatedAt: 1,
  })
  automation('auto_later', botId, 'Read the newest file in files/weekly/ and write files/weekly/<today YYYY-MM-DD>.json.', Date.now() + 7200_000)
  automation('auto_sooner', botId, 'Each Monday write reports to weekly/<today>.json', Date.now() + 60_000)
  automation('auto_reader', botId, 'Summarise files/weekly-archive/, files/weekly.old/ and files/old/weekly/ for me.')
  automation('auto_bare', botId, 'Save today’s JSON in files/weekly.')
  automation('auto_prose', botId, 'Send a weekly email about the weekly numbers.')
  automation('auto_elsewhere', other, 'Write files/weekly/<today YYYY-MM-DD>.json.')
  // Written a minute ago: anything newer is left until it has been still for a moment.
  const age = (date, ms) => fs.utimesSync(path.join(directory, date + '.json'), new Date(Date.now() - ms), new Date(Date.now() - ms))
  const settled = (date, data) => {
    if (typeof data === 'string') fs.writeFileSync(path.join(directory, date + '.json'), data)
    else write(date, data)
    age(date, 60_000)
  }
  settled('2026-04-01', { total: 1, rows: [] })
  const { id } = await save({ ...design, every: 0 })
  assert.deepEqual(artifacts.view(id).writers, ['auto_sooner', 'auto_later', 'auto_bare'])
  const manual = await save({ ...design, sources: [{ name: 'total', kind: 'runs' }], every: 0 })
  assert.equal(artifacts.view(manual.id).writers, undefined)
  const total = () => artifacts.view(id).data.total
  // One tick of the scheduler, given time to finish the reads it starts.
  const tick = async (done) => {
    const stop = artifacts.startArtifacts()
    try {
      for (let i = 0; i < 100 && done && !done(); i++) await wait(20)
      await wait(50)
    } finally { stop() }
  }
  const before = artifacts.view(id).attempted
  await tick()
  assert.equal(artifacts.view(id).attempted, before)
  settled('2026-04-08', { total: 8, rows: [] })
  await tick(() => total() === 8)
  assert.equal(total(), 8)
  assert.equal(artifacts.view(id).reports.total.file, '2026-04-08.json')
  // The same file written again is read again.
  settled('2026-04-08', { total: 9, rows: [] })
  await tick(() => total() === 9)
  assert.equal(total(), 9)
  // A broken report keeps the last good data and is not read again until it is written again.
  settled('2026-04-15', '{')
  await tick(() => !!artifacts.view(id).error)
  assert.match(artifacts.view(id).error, /total/)
  assert.equal(total(), 9)
  const failedAt = artifacts.view(id).attempted
  await tick()
  assert.equal(artifacts.view(id).attempted, failedAt)
  // One written in the last few seconds may still be being written, and waits.
  write('2026-04-15', { total: 15, rows: [] })
  age('2026-04-15', 2_000)
  await tick()
  assert.equal(total(), 9)
  age('2026-04-15', 10_000)
  await tick(() => total() === 15)
  assert.equal(total(), 15)
  assert.equal(artifacts.view(id).error, undefined)
  assert.equal(artifacts.view(manual.id).history.total.length, 1)
  for (const auto of ['auto_later', 'auto_sooner', 'auto_reader', 'auto_bare', 'auto_prose', 'auto_elsewhere']) db.deleteAutomation(auto)
  artifacts.forget(botId)
  for (const date of ['2026-04-01', '2026-04-08', '2026-04-15']) fs.rmSync(path.join(directory, date + '.json'))
})

test('a tile leads with the headline the bot chose, worked out again at every refresh', async () => {
  const tiles = path.join(workspaceDir(botId), 'files/tiles')
  fs.mkdirSync(tiles, { recursive: true })
  const days = Array.from({ length: 14 }, (_, i) => ({ day: `D${i + 1}`, visits: 10 + i, other: i % 2 ? null : 1 }))
  const put = (summary) => fs.writeFileSync(path.join(tiles, 'now.json'), JSON.stringify({
    total: 42, summary, days, apps: [{ imp: 609, impPrev: 511 }, { imp: 136, impPrev: 87 }, { imp: 46, impPrev: 0 }], huge: [{ n: 1e308 }, { n: 1e308 }],
  }))
  put([{ key: 'visitors', value: 1205, prev: 1043 }, { key: 'clicks', value: 26, prev: 32 }])
  const target = 'files/tiles/now.json'
  const sources = [
    { name: 'total', kind: 'report', target, field: 'total' },
    { name: 'summary', kind: 'report', target, field: 'summary', columns: ['key', 'value', 'prev'] },
    { name: 'days', kind: 'report', target, field: 'days', columns: ['day', 'visits', 'other'] },
    { name: 'apps', kind: 'report', target, field: 'apps', columns: ['imp', 'impPrev'] },
    { name: 'huge', kind: 'report', target, field: 'huge', columns: ['n'] },
  ]
  const visitors = { source: 'summary', where: { key: 'visitors' }, column: 'value' }
  const headline = { label: 'visitors this week', value: visitors, previous: { ...visitors, column: 'prev' }, series: { source: 'days', column: 'visits' } }
  const page = await save({ ...design, sources, headline })
  const visits = days.map(d => d.visits)
  assert.deepEqual(page.glance, { label: 'visitors this week', value: 1205, previous: 1043, series: visits, chart: 'line', better: 'up' })
  // It travels with the library entry, which is all the apps load for the list.
  assert.deepEqual(db.artifactSummaries(botId).find(p => p.id === page.id).glance, page.glance)
  assert.deepEqual(artifacts.definition(botId, page.id).headline, headline)
  assert.equal(artifacts.view(page.id).headline, undefined)

  // The bars of the days it adds up stand out; columns of several rows add up.
  const week = { source: 'days', column: 'visits', slice: [-7], sum: true }
  const counted = await save({ id: page.id, revision: 1, headline: { label: 'visits', value: week, previous: { ...week, slice: [-14, -7] }, series: { source: 'days', column: 'visits' }, chart: 'bars', better: 'down', suffix: '%' } })
  assert.deepEqual(counted.glance, { label: 'visits', value: 140, previous: 91, series: visits, chart: 'bars', better: 'down', suffix: '%', recent: 7 })
  const summed = await save({ id: page.id, revision: 2, headline: { label: 'impressions', value: { source: 'apps', column: 'imp', sum: true }, previous: { source: 'apps', column: 'impPrev', sum: true }, series: { source: 'days', columns: ['visits', 'other'] } } })
  assert.equal(summed.glance.value, 791)
  assert.equal(summed.glance.previous, 598)
  assert.deepEqual(summed.glance.series, days.map(d => d.visits + (d.other ?? 0)))
  // A number source charts its own history.
  const own = await save({ id: page.id, revision: 3, headline: { label: 'total', value: { source: 'total' } } })
  assert.deepEqual(own.glance, { label: 'total', value: 42, chart: 'line', better: 'up' })
  // Only the last rows it adds up are marked, and sum: false is no sum.
  const first = await save({ id: page.id, revision: 4, headline: { label: 'visits', value: { ...week, slice: [0, 2] }, series: { source: 'days', column: 'visits', sum: false }, chart: 'bars' } })
  assert.deepEqual([first.glance.value, first.glance.recent], [21, undefined])

  // What does not fit the data is refused, saying what is there, and the design stays as it was.
  const refused = [
    [{ label: 'x', value: { ...visitors, where: { key: 'sales' } } }, /Values of key: visitors, clicks/],
    [{ label: 'x', value: { source: 'summary', column: 'amount' } }, /no column amount\. Its columns: key, value, prev/],
    [{ label: 'x', value: { source: 'missing' } }, /total, summary, days, apps/],
    [{ label: 'x', value: { source: 'total', column: 'value' } }, /single value/],
    [{ label: 'x', value: { source: 'days', column: 'day' } }, /not a number/],
    [{ label: 'x', value: { source: 'days', column: 'visits', sum: 'yes' } }, /add up/],
    [{ label: 'x', value: { source: 'huge', column: 'n', sum: true } }, /more than a number can hold/],
    [{ label: 'x', value: { source: 'total' }, series: { source: 'days', column: 'visits', sum: true } }, /add up/],
    [{ label: 'x'.repeat(41), value: { source: 'total' } }, /label/],
    [{ value: { source: 'total' } }, /label/],
  ]
  for (const [bad, reason] of refused) await assert.rejects(save({ id: page.id, revision: 5, headline: bad }), reason)
  await assert.rejects(save({ ...design, sources: [], html: '<p>Hi</p>', headline: { label: 'x', value: { source: 'total' } } }), /needs|Add sources/)
  assert.equal(artifacts.view(page.id).revision, 5)

  // A refresh reads it again. A figure that is gone leaves the tile without a number, not an old one.
  await save({ id: page.id, revision: 5, headline })
  put([{ key: 'visitors', value: 1300, prev: 1205 }])
  await artifacts.refresh(page.id)
  assert.equal(artifacts.view(page.id).glance.value, 1300)
  put([{ key: 'clicks', value: 30, prev: 26 }])
  await artifacts.refresh(page.id)
  assert.equal(artifacts.view(page.id).error, undefined)
  assert.equal(artifacts.view(page.id).glance, undefined)
  // An edit that keeps it goes through while the figure is missing; new sources it no longer reads must come with a new one.
  const renamed = await save({ id: page.id, revision: 6, title: 'Renamed' })
  assert.equal(renamed.glance, undefined)
  await assert.rejects(save({ id: page.id, revision: 7, sources: sources.slice(0, 1) }), /no longer fits: Use one of the sources for the headline.s value: total\./)
  // {} takes the number off for good: nobody asks for one later.
  await save({ id: page.id, revision: 7, headline: {} })
  await artifacts.chooseMissing()
  assert.equal(artifacts.view(page.id).glance, undefined)
  assert.equal(artifacts.definition(botId, page.id).headline, undefined)
  artifacts.remove(botId, page.id, 8)
})

test('a page saved without a headline gets one from its bot once, with no new revision', async () => {
  write('2026-04-01', { total: 15, rows: [{ day: 'Mon', count: 15 }] })
  const { id } = await save(design)
  await artifacts.chooseMissing()
  // The offline model takes the first source that is a number.
  let page = artifacts.view(id)
  assert.deepEqual(page.glance, { label: 'total', value: 15, chart: 'line', better: 'up' })
  assert.equal(page.revision, 1)
  assert.deepEqual(artifacts.definition(botId, id).headline, { label: 'total', value: { source: 'total' } })
  // A refresh keeps it and its history fills the chart.
  write('2026-04-02', { total: 18, rows: [{ day: 'Tue', count: 18 }] })
  await artifacts.refresh(id)
  page = artifacts.view(id)
  assert.deepEqual([page.glance.value, page.glance.series], [18, [15, 18]])
  // Without a number, a page is asked once, and again only when its sources change.
  await save({ id, revision: 1, headline: {} })
  await save({ id, revision: 2, sources: [design.sources[1]] })
  await artifacts.chooseMissing()
  assert.deepEqual(artifacts.view(id).glance, { label: 'count', value: 18, chart: 'line', better: 'up' })
  artifacts.remove(botId, id, 3)
})

test('refresh cannot restore deleted data or overwrite a concurrent design change', async () => {
  const { id } = await save(design)
  const first = artifacts.refresh(id)
  await save({ id, revision: 1, title: 'Now' })
  await first
  assert.equal(artifacts.view(id).title, 'Now')
  const second = artifacts.refresh(id)
  artifacts.remove(botId, id, 2)
  await second
  assert.equal(db.artifact(id), undefined)
})

test('only an owner prompt in the bot’s chat can write a design', async () => {
  const { toolsFor } = await import('../src/tools.ts')
  const thread = db.createThread({ botId })
  const find = async thread => (await toolsFor(thread)).tools.find(t => t.name === 'save_artifact')
  for (const kind of ['automation', 'subagent', 'channel']) assert.equal(await find({ ...thread, kind }), undefined)
  const tool = await find(thread)
  await assert.rejects(tool.run(design, { thread, signal }), /direct request/)
})

test('connected sources deduplicate queries, reject writes and stop on account changes', async () => {
  const { setSuperpower } = await import('../src/superpowers.ts')
  const { privateDir } = await import('../src/config.ts')
  const { toolName } = await import('../src/mcp.ts')
  const source = { kind: 'tool', name: 'total', target: toolName('posthog', 'exec-read'), args: { command: 'call --json execute-sql {"query":"SELECT count() AS total FROM events"}' }, field: 'results.0.0' }
  const input = { ...design, sources: [
    { ...source, args: { ...source.args, filters: { a: 1, b: 2 } } },
    { ...source, name: 'second', args: { filters: { b: 2, a: 1 }, ...source.args } },
  ] }
  await assert.rejects(save(input))
  await setSuperpower(botId, 'posthog', true)
  const file = path.join(privateDir(botId), 'superpowers', 'posthog.json')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const connect = connectionId => fs.writeFileSync(file, JSON.stringify({ tokens: { access_token: 'a', token_type: 'bearer' }, connectionId }))
  connect('one')
  fs.writeFileSync(posthogCount, '7')
  const { id } = await save(input)
  assert.equal(artifacts.view(id).data.total, 7)
  assert.equal(fs.readFileSync(posthogAsked, 'utf8').trim().split('\n').length, 1)
  assert.equal(artifacts.definition(botId, id).sources[0].binding, undefined)
  await assert.rejects(save({ ...input, sources: [{ ...source, target: toolName('posthog', 'exec-write') }] }))
  connect('two')
  fs.writeFileSync(posthogCount, '8')
  await artifacts.refresh(id)
  assert.match(artifacts.view(id).error, /Connection changed/)
  assert.equal(artifacts.view(id).data.total, 7)
  artifacts.forget(botId)
})

test('a built-in account change keeps the old snapshot until the owner reconnects the source', async () => {
  const { givePassword } = await import('../src/builtin.ts')
  const { setSuperpower } = await import('../src/superpowers.ts')
  const connect = async subject => {
    fs.writeFileSync(mailbox, JSON.stringify({ messages: [{ date: new Date().toISOString(), subject, uid: 7 }] }))
    await givePassword(botId, 'icloud-mail', { account: subject + '@example.com', password: 'fake' })
  }
  await connect('first')
  await setSuperpower(botId, 'icloud-mail', true)
  const sources = [{ name: 'total', kind: 'tool', target: 'mcp__icloud-mail__search_mail', field: 'mails.0.subject' }]
  const { id } = await save({ ...design, sources })
  await connect('second')
  await artifacts.refresh(id)
  assert.equal(artifacts.view(id).data.total, 'first')
  assert.match(artifacts.view(id).error, /Connection changed/)
  await save({ id, revision: 1, sources })
  assert.equal(artifacts.view(id).data.total, 'second')
  assert.equal(artifacts.view(id).error, undefined)
  artifacts.forget(botId)
})

const expenses = { name: 'expenses', label: 'Expenses', fields: [
  { name: 'description', label: 'Description', type: 'text' },
  { name: 'cost', label: 'Cost', type: 'number' },
  { name: 'date', label: 'Date', type: 'date', optional: true },
  { name: 'kind', label: 'Category', type: 'choice', options: ['Food', 'Rent'] },
] }
const tracker = { ...design, sources: [], collections: [expenses] }
const example = { description: 'Private lunch', kind: 'Food', cost: 23.50 }
const add = { collection: 'expenses', revision: 1, version: 0, action: 'insert', values: example }

test('records live in independent encrypted databases, survive redesign and refresh, and require app deletion', async () => {
  const { HOME } = await import('../src/config.ts')
  const { id } = await save(tracker)
  const copy = await save(tracker)
  const folder = path.join(HOME, 'artifacts', id)
  const records = () => artifacts.view(id).records
  const change = (patch = {}) => artifacts.editRecord(id, { ...add, ...patch })
  assert.equal(records().version, 0)
  assert.ok(!fs.existsSync(folder))
  change({ proposal: '33333333-aaaa-bbbb-cccc-222222222222' })
  assert.throws(() => change(), /changed/)
  assert.throws(() => change({ version: 1, proposal: '33333333-aaaa-bbbb-cccc-222222222222' }), /already/)
  const row = records().rows[0]
  assert.deepEqual(row.values, example)
  assert.deepEqual(artifacts.view(copy.id).records.rows, [])
  assert.throws(() => artifacts.editRecord(copy.id, { ...add, id: row.id, action: 'delete' }))
  assert.throws(() => db.saveArtifact({ ...db.artifact(id), records: records() }), /cannot be stored/)
  assert.doesNotMatch(JSON.stringify([db.artifact(id), artifacts.definition(botId, id), db.artifactSummaries()]), /Private lunch/)
  assert.throws(() => artifacts.remove(botId, id, 1), /Only the user/)
  await assert.rejects(save({ id, revision: 1, collections: [] }))
  await save({ id, revision: 1, html: '<div>New layout</div>' })
  await artifacts.refresh(id)
  assert.deepEqual(records().rows[0], row)
  assert.throws(() => change({ version: 1 }), /design/)
  change({ id: row.id, action: 'update', version: 1, revision: 2, values: { ...example, cost: 21 } })
  assert.equal(records().rows[0].values.cost, 21)
  assert.throws(() => change({ id: row.id, action: 'delete', version: 1, revision: 2 }), /changed/)
  change({ id: row.id, action: 'delete', version: 2, revision: 2 })
  assert.equal(records().changes[0].before.values.cost, 21)
  assert.equal(records().rows.length, 0)
  assert.equal(fs.readdirSync(folder).length, 2)
  for (const file of fs.readdirSync(folder)) assert.ok(!fs.readFileSync(path.join(folder, file)).includes('Private lunch'))
  assert.throws(() => artifacts.eraseArtifact(id, 2, 1))
  artifacts.eraseArtifact(id, 2, 3)
  assert.ok(!fs.existsSync(folder))
  assert.throws(records)
  artifacts.editRecord(copy.id, add)
  artifacts.forget(botId)
  assert.ok(!fs.existsSync(path.join(HOME, 'artifacts', copy.id)))
})

test('a redesign can clarify labels and append categories without invalidating existing purchases', async () => {
  const { id } = await save(tracker)
  artifacts.editRecord(id, add)
  const expanded = structuredClone(expenses)
  expanded.fields[1].label = 'Amount (€)'
  expanded.fields[3].options.push('Travel')
  await save({ id, revision: 1, collections: [expanded] })
  assert.deepEqual(artifacts.view(id).records.rows[0].values, example)
  artifacts.editRecord(id, { ...add, revision: 2, version: 1, values: { ...example, kind: 'Travel' } })
  await assert.rejects(save({ id, revision: 2, collections: [expenses] }))
  expanded.fields[1].type = 'text'
  await assert.rejects(save({ id, revision: 2, collections: [expanded] }))
  artifacts.forget(botId)
})

test('collections and values have strict limits and cannot supply SQL or paths', async () => {
  for (const name of ['../foo', '__proto__', 'constructor', 'a;b', '']) await assert.rejects(save({ ...tracker, collections: [{ ...expenses, name }] }))
  const { id } = await save(tracker)
  for (const patch of [{ date: '2026-02-29' }, { cost: '1' }, { cost: Infinity }, { kind: 'Other' }, { sql: 'DELETE' }, { description: 'a'.repeat(2050) }])
    assert.throws(() => artifacts.editRecord(id, { ...add, values: { ...example, ...patch } }))
  assert.equal(artifacts.view(id).records.version, 0)
  artifacts.forget(botId)
})

test('backups are scoped by artifact and recovery reads never change the live rows', async t => {
  const { readBackup } = await import('../src/artifact-records.ts')
  const { id } = await save(tracker)
  const copy = await save(tracker)
  const now = Date.UTC(2026, 5, 1)
  t.mock.timers.enable({ apis: ['Date'], now })
  artifacts.editRecord(id, add)
  const row = artifacts.view(id).records.rows[0]
  for (let i = 1; i <= 52; i++) {
    t.mock.timers.tick(86_400_000)
    artifacts.editRecord(id, { ...add, action: 'update', id: row.id, version: i, values: { ...example, cost: i } })
  }
  const state = artifacts.view(id).records
  assert.equal(state.changes.length, 50)
  assert.equal(state.backups.length, 3)
  const [backup] = readBackup(id, state.backups[0])
  assert.equal(backup.values.cost, 51)
  assert.equal(artifacts.view(id).records.rows[0].values.cost, 52)
  assert.throws(() => readBackup(copy.id, state.backups[0]))
  assert.throws(() => readBackup(id, '../' + id + '/' + state.backups[0]))
  assert.throws(() => readBackup(id, 'data'))
  const restore = { ...add, ...backup, action: 'restore' }
  artifacts.editRecord(copy.id, add)
  assert.throws(() => artifacts.editRecord(copy.id, { ...restore, version: 1 }), /no longer available/)
  artifacts.editRecord(id, { ...restore, version: state.version })
  assert.deepEqual(artifacts.view(id).records.rows, [backup])
  artifacts.forget(botId)
})
