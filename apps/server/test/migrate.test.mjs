// Bots used to be database rows with a browser profile at the top of their folder. Starting the
// server on such a data folder must turn each one into a bot folder without losing anything.
//
// The data also used to lie in the folder itself, before each person had a folder of their own in
// it. Every test here starts from that: what it leaves in the folder is found in the first
// person's after a start.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

const PORT = 4900 + Math.floor(Math.random() * 90)

/** Where the server keeps its data once it has started: the folder of the first person, made at that start. */
const dataOf = (home) => path.join(home, 'people', JSON.parse(fs.readFileSync(path.join(home, 'people.json'), 'utf8'))[0].name)

/** Runs the server on the data in `home`, or with `env` saying where that is some other way. */
async function withServer(home, fn, env = { OPENKUMI_HOME: home }) {
  const server = spawn(process.execPath, ['src/index.ts'], {
    env: { ...process.env, OPENKUMI_PORT: String(PORT), OPENKUMI_MOCK: '1', ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => String(d).includes('running at') && resolve())
    server.on('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
  try {
    const token = JSON.parse(fs.readFileSync(path.join(dataOf(home), 'auth.json'), 'utf8')).accessToken
    return await fn(async (url) => (await fetch(`http://127.0.0.1:${PORT}${url}`, { headers: { Authorization: `Bearer ${token}` } })).json())
  } finally {
    server.kill('SIGTERM')
    await new Promise((r) => server.on('exit', r))
  }
}

test('bots stored in the database become folders, keeping their id, logins and chats', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-migrate-'))
  try {
    const db = new DatabaseSync(path.join(home, 'openkumi.db'))
    db.exec(`
      CREATE TABLE bots (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, emoji TEXT NOT NULL, instructions TEXT NOT NULL,
        provider TEXT NOT NULL, model TEXT NOT NULL, effort TEXT NOT NULL, web_search INTEGER NOT NULL,
        headless INTEGER NOT NULL, memory TEXT NOT NULL, created_at INTEGER NOT NULL
      );
      CREATE TABLE threads (
        id TEXT PRIMARY KEY, bot_id TEXT NOT NULL, parent_id TEXT, title TEXT NOT NULL, kind TEXT NOT NULL,
        status TEXT NOT NULL, model TEXT, reported INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      INSERT INTO bots VALUES ('b_Old-1_x', 'Helper: v2', '🦊', 'Be brief.', 'mock', 'mock-1', 'low', 0, 0, '- Likes tea', 1700000000000);
      INSERT INTO bots VALUES ('b_Old-2', 'On the old sign-in', '🤖', '', 'chatgpt', 'gpt-5.5', '', 1, 1, '', 1700000000005);
      INSERT INTO threads VALUES ('t_1', 'b_Old-1_x', NULL, 'An old chat', 'chat', 'idle', NULL, 0, 1700000000001, 1700000000002);
    `)
    db.close()
    // What the removed ChatGPT sign-in left behind: a saved login, and settings that name it.
    fs.writeFileSync(path.join(home, 'auth.json'), JSON.stringify({ accessToken: 'keep-me', chatgpt: { refresh: 'old' } }))
    fs.writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ defaultProvider: 'chatgpt', disabledProviders: ['chatgpt', 'mock'] }))
    const oldProfile = path.join(home, 'bots', 'b_Old-1_x', 'browser-profile')
    fs.mkdirSync(oldProfile, { recursive: true })
    fs.writeFileSync(path.join(oldProfile, 'Cookies'), 'logins')

    const dir = (...parts) => path.join(dataOf(home), 'bots', 'b_Old-1_x', ...parts)
    const looks = []
    for (const run of [1, 2]) {
      // The second start must find nothing left to do.
      const state = await withServer(home, (get) => get('/api/state'))
      assert.equal(state.bots.length, 2, `start ${run}: no default bot is added beside the imported ones`)
      // A bot that ran on OpenKumi's own ChatGPT sign-in, which no longer exists, runs on Codex and keeps its model.
      assert.deepEqual([state.bots[1].id, state.bots[1].provider, state.bots[1].model], ['b_Old-2', 'codex', 'gpt-5.5'])
      assert.ok(!state.providers.some((p) => p.id === 'chatgpt'))
      assert.deepEqual([state.settings.defaultProvider, state.settings.disabledProviders], ['', ['mock']])
      const { superpowers: _, look, ...bot } = state.bots[0]
      // It had no look, so it is given one made from its id: the same on every start.
      looks.push(JSON.stringify(look))
      assert.deepEqual(Object.keys(look), ['creature', 'color', 'hat', 'extra', 'clothes'])
      assert.deepEqual(bot, {
        id: 'b_Old-1_x', name: 'Helper: v2', emoji: '🦊', description: '', voice: '', rules: '', provider: 'mock', model: 'mock-1', effort: 'low',
        webSearch: false, headless: false, createdAt: 1700000000000,
        // The oldest bot is the main assistant, which sends proactive updates until its owner says otherwise.
        proactive: { on: true, pace: 'auto' },
      })
      assert.deepEqual(state.threads.map((t) => [t.id, t.botId, t.title]), [['t_1', 'b_Old-1_x', 'An old chat']])
    }

    assert.equal(looks[0], looks[1])
    assert.deepEqual(fs.readdirSync(home).sort(), ['openkumi.db', 'people', 'people.json'], 'all that lay in the folder itself is in the first person’s folder now')
    // What is left there is a note for a version from before: a format newer than it reads, so it leaves everything alone.
    const note = new DatabaseSync(path.join(home, 'openkumi.db'))
    assert.deepEqual([note.prepare('PRAGMA user_version').get().user_version > 1, note.prepare(`SELECT name FROM sqlite_master`).all()], [true, []])
    note.close()
    assert.equal(fs.readFileSync(dir('private', 'browser-profile', 'Cookies'), 'utf8'), 'logins', 'logins moved with the profile')
    assert.ok(!fs.existsSync(dir('browser-profile')))
    assert.match(fs.readFileSync(dir('workspace', 'AGENTS.md'), 'utf8'), /^# Helper: v2\n\nBe brief\.\n/)
    assert.match(fs.readFileSync(dir('workspace', 'memory', 'notes.md'), 'utf8'), /- Likes tea/)

    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dataOf(home), 'auth.json'), 'utf8')), { accessToken: 'keep-me' }, 'the old sign-in is forgotten, the access code is not')

    const after = new DatabaseSync(path.join(dataOf(home), 'openkumi.db'))
    const tables = after.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all().map((r) => r.name)
    assert.ok(tables.includes('bots_imported') && !tables.includes('bots'), 'the old rows are kept aside, not deleted')
    after.close()
  } finally {
    fs.rmSync(home, { recursive: true, force: true })
  }
})

test('a bot that had several chats keeps the one used last as its conversation, and the others as earlier ones', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-migrate-'))
  try {
    const db = new DatabaseSync(path.join(home, 'openkumi.db'))
    db.exec(`
      CREATE TABLE bots (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, emoji TEXT NOT NULL, instructions TEXT NOT NULL,
        provider TEXT NOT NULL, model TEXT NOT NULL, effort TEXT NOT NULL, web_search INTEGER NOT NULL,
        headless INTEGER NOT NULL, memory TEXT NOT NULL, created_at INTEGER NOT NULL
      );
      CREATE TABLE threads (
        id TEXT PRIMARY KEY, bot_id TEXT NOT NULL, parent_id TEXT, title TEXT NOT NULL, kind TEXT NOT NULL,
        status TEXT NOT NULL, model TEXT, reported INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      CREATE TABLE items (id INTEGER PRIMARY KEY AUTOINCREMENT, thread_id TEXT NOT NULL, data TEXT NOT NULL, created_at INTEGER NOT NULL);
      INSERT INTO bots VALUES ('b_1', 'Helper', '🦊', '', 'mock', 'mock-1', '', 0, 1, '', 1700000000000);
      INSERT INTO bots VALUES ('b_2', 'Quiet', '🤖', '', 'mock', 'mock-1', '', 0, 1, '', 1700000000000);
      INSERT INTO threads VALUES ('t_old', 'b_1', NULL, 'The oldest', 'chat', 'idle', NULL, 0, 1700000000001, 1700000000010);
      INSERT INTO threads VALUES ('t_last', 'b_1', NULL, 'Used last', 'chat', 'idle', NULL, 0, 1700000000002, 1700000000090);
      INSERT INTO threads VALUES ('t_mid', 'b_1', NULL, 'In between', 'chat', 'idle', NULL, 0, 1700000000003, 1700000000050);
      INSERT INTO threads VALUES ('t_sub', 'b_1', 't_old', 'A subagent', 'subagent', 'idle', NULL, 1, 1700000000004, 1700000000005);
      INSERT INTO threads VALUES ('t_only', 'b_2', NULL, 'Its only chat', 'chat', 'idle', NULL, 0, 1700000000006, 1700000000007);
      INSERT INTO items (thread_id, data, created_at) VALUES ('t_old', '{"type":"message","role":"user","text":"an old question about herons","source":"user"}', 1700000000001);
    `)
    db.close()

    for (const run of [1, 2]) {
      await withServer(home, async (get) => {
        const { threads } = await get('/api/state')
        assert.deepEqual(
          threads.map((t) => [t.id, t.archivedAt]),
          [['t_old', 1700000000010], ['t_last', null], ['t_mid', 1700000000050], ['t_only', null]],
          `start ${run}`,
        )
        // The subagent finished long ago, so the apps' list leaves it out; it is still there, as it was.
        assert.equal((await get('/api/threads/t_sub')).thread.archivedAt, null)
        // Nothing was deleted: what was said in an archived chat is still read and found.
        assert.equal((await get('/api/threads/t_old')).items[0].data.text, 'an old question about herons')
        assert.deepEqual((await get('/api/bots/b_1/search?q=herons')).matches.map((m) => m.threadId), ['t_old'])
      })
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true })
  }
})

test('skills, connections and plugins become superpowers: what a bot had that is now one stays on, and the rest goes', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-migrate-'))
  try {
    const bot = (id, settings) => {
      const dir = path.join(home, 'bots', id)
      fs.mkdirSync(path.join(dir, 'private', 'mcp'), { recursive: true })
      fs.writeFileSync(path.join(dir, 'bot.md'), `---\nname: ${id}\nprovider: mock\n---\n`)
      for (const [file, value] of Object.entries(settings)) fs.writeFileSync(path.join(dir, file), JSON.stringify(value))
      return dir
    }
    // The catalog of skills OpenKumi used to keep, with copies of its own and one the owner added.
    for (const name of ['deep-research', 'linear', 'gmail', 'mine']) {
      fs.mkdirSync(path.join(home, 'skills', name), { recursive: true })
      fs.writeFileSync(path.join(home, 'skills', name, 'SKILL.md'), `---\nname: ${name}\n---\n`)
      if (name !== 'mine') fs.writeFileSync(path.join(home, 'skills', name, '.bundled'), '')
    }
    fs.writeFileSync(path.join(home, 'mcp.json'), JSON.stringify({ mcpServers: { notion: { url: 'https://mcp.notion.com/mcp' } } }))
    fs.writeFileSync(path.join(home, 'auth.json'), JSON.stringify({ accessToken: 'keep-me', plugins: { google: { clientId: 'x', clientSecret: 'y' } } }))
    const one = bot('one', { 'plugins.json': { installed: ['gmail', 'notion'] }, 'mcp.json': { enabled: ['gmail', 'notion'] } })
    fs.mkdirSync(path.join(one, 'skills'))
    for (const name of ['deep-research', 'linear']) fs.symlinkSync(path.join('..', '..', '..', 'skills', name), path.join(one, 'skills', name))
    fs.writeFileSync(path.join(one, 'private', 'mcp', 'notion.json'), '{}')
    const two = bot('two', {})

    for (const run of [1, 2]) {
      const state = await withServer(home, (get) => get('/api/state'))
      // Gmail is a superpower again: what a bot had of it stays on, and asks for its sign-in, as the others do.
      assert.deepEqual(state.bots.map((b) => [b.id, b.superpowers]), [['one', ['gmail', 'linear', 'notion']], ['two', []]], `start ${run}`)
    }
    for (const gone of ['skills', 'mcp.json', 'plugins.json', 'private/mcp']) assert.ok(!fs.existsSync(path.join(one, gone)), gone)
    assert.ok(!fs.existsSync(path.join(two, 'superpowers.json')), 'a bot that had nothing gets nothing')
    assert.deepEqual(fs.readdirSync(path.join(dataOf(home), 'skills')), ['mine'], 'a skill the owner added is not deleted')
    assert.ok(!fs.existsSync(path.join(dataOf(home), 'mcp.json')))
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dataOf(home), 'auth.json'), 'utf8')), { accessToken: 'keep-me' })
  } finally {
    fs.rmSync(home, { recursive: true, force: true })
  }
})

test('the data folder from when OpenKumi was called Open Bot becomes ~/.openkumi, once no server has its database open there', async () => {
  // A home folder of its own, so the server looks for ~/.openbot and ~/.openkumi in it.
  const user = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-renamed-'))
  const before = path.join(user, '.openbot')
  const after = path.join(user, '.openkumi')
  const { OPENKUMI_HOME, ...rest } = process.env
  // Not said to be a test's server either: those have to be told where their data is. And started
  // as an installed server is (bin/openkumi names its folder of versions): one run from the
  // repository keeps to a folder of its own, and never looks for these (repository.test.mjs).
  const env = { ...rest, HOME: user, NODE_TEST_CONTEXT: '', OPENKUMI_RUNTIME: path.join(user, 'runtime'), OPENKUMI_RELEASES_URL: 'http://127.0.0.1:9' }
  try {
    fs.mkdirSync(before)
    fs.writeFileSync(path.join(before, 'auth.json'), JSON.stringify({ accessToken: 'keep-me' }))
    const db = new DatabaseSync(path.join(before, 'openbot.db'))
    db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE threads (
        id TEXT PRIMARY KEY, bot_id TEXT NOT NULL, parent_id TEXT, title TEXT NOT NULL, kind TEXT NOT NULL,
        status TEXT NOT NULL, model TEXT, reported INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      INSERT INTO threads VALUES ('t_kept', 'b_1', NULL, 'From before', 'chat', 'idle', NULL, 0, 1700000000001, 1700000000002);
    `)
    const threads = async (get) => (await get('/api/state')).threads.map((t) => t.id)

    // The database is still open there, as an Open Bot server has it: the folder stays where it
    // is, and nothing in it is moved into a person's folder from under that server. The start says so, and ends.
    const refused = spawnSync(process.execPath, ['src/index.ts'], { env: { ...process.env, OPENKUMI_PORT: String(PORT), OPENKUMI_MOCK: '1', ...env }, encoding: 'utf8' })
    assert.equal(refused.status, 1)
    assert.match(refused.stderr, /OpenKumi from before this version is still running on this computer, with its data open/)
    assert.ok(!fs.existsSync(after) && fs.existsSync(path.join(before, 'openbot.db')) && !fs.existsSync(path.join(before, 'people.json')), 'not moved while in use')

    db.close()
    await withServer(after, async (get) => assert.ok((await threads(get)).includes('t_kept')), env)
    assert.ok(!fs.existsSync(before), 'moved')
    assert.ok(fs.existsSync(path.join(dataOf(after), 'openkumi.db')) && !fs.existsSync(path.join(dataOf(after), 'openbot.db')), 'the database is renamed with it')
    assert.equal(JSON.parse(fs.readFileSync(path.join(dataOf(after), 'auth.json'), 'utf8')).accessToken, 'keep-me', 'paired devices keep working')
    assert.equal(JSON.parse(fs.readFileSync(path.join(after, 'people.json'), 'utf8'))[0].port, 4317, 'an installed OpenKumi’s usual port')
  } finally {
    // The programs the server asked about themselves (Claude Code, Codex, Grok) may still be writing into this home folder.
    fs.rmSync(user, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
})

test('data written by a newer version is left alone: the server says so and does not start', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-migrate-'))
  const file = () => path.join(dataOf(home), 'openkumi.db')
  const format = () => {
    const db = new DatabaseSync(file())
    const { user_version } = db.prepare('PRAGMA user_version').get()
    const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all().map((r) => r.name)
    db.close()
    return { format: user_version, tables }
  }
  try {
    // A start on a new folder writes down the format it keeps the data in.
    await withServer(home, (get) => get('/api/state'))
    const ours = format().format
    assert.ok(ours >= 1, 'the format is written into the database')

    // The same folder, after a newer version has been at it.
    const db = new DatabaseSync(file())
    db.exec(`PRAGMA user_version = ${ours + 1}; CREATE TABLE from_the_future (id TEXT); DROP TABLE queue;`)
    db.close()
    const before = format()

    const server = spawn(process.execPath, ['src/index.ts'], { env: { ...process.env, OPENKUMI_HOME: home, OPENKUMI_PORT: String(PORT), OPENKUMI_MOCK: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
    let said = ''
    server.stdout.on('data', (d) => (said += d))
    server.stderr.on('data', (d) => (said += d))
    const code = await new Promise((r) => server.on('exit', r))
    assert.equal(code, 1)
    assert.match(said, /written by a newer version of OpenKumi \(data format \d+; OpenKumi [\d.]+ reads up to \d+\)\. Nothing was changed\. Update OpenKumi to use it\./)
    assert.doesNotMatch(said, /running at/)
    // Nothing was put back or added: not the table this version would have made again, nor its own number.
    assert.deepEqual(format(), before)
  } finally {
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
})
