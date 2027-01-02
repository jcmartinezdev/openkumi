// Drives the real desktop app (Electron), with its window kept off the screen. Everything the app
// touches is temporary: its own data, and the data of the servers it runs or talks to.
//   OPENKUMI_DESKTOP_APP   the program inside a packaged app, to test that instead of the source
//   OPENKUMI_TEST_SHOW=1   show the window while the tests run
//   OPENKUMI_TEST_NO_DICTATION=1   leave out dictation, on a Mac whose system could take it but has no speech models
import { opencodeBin } from '../../server/test/fixtures/opencode-bin.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { after, before, test } from 'node:test'
import { tracker } from './fixtures/expense-tracker.mjs'
import { _electron } from 'playwright-core'
import { startCalDav } from '../../server/test/fixtures/caldav-server.mjs'
import { startConnect } from '../../server/test/fixtures/connect-service.mjs'
import { startGoogle } from '../../server/test/fixtures/google-server.mjs'
import { startOAuthServer } from '../../server/test/fixtures/mcp-oauth.mjs'

const LOCAL_PORT = 4950 + Math.floor(Math.random() * 20)
const REMOTE_PORT = LOCAL_PORT + 25
const SERVER = path.resolve(import.meta.dirname, '../../server/src/index.ts')
const packaged = process.env.OPENKUMI_DESKTOP_APP
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-desktop-'))
// A copy of the superpowers that ship, so a test can point their services somewhere that is not the real one.
fs.cpSync(path.resolve(import.meta.dirname, '../../server/superpowers'), `${tmp}/superpowers`, { recursive: true })
// OPENKUMI_DESKTOP_YES answers the app's own confirmation dialogs, which a test cannot click.
const env = {
  ...process.env,
  OPENKUMI_DESKTOP_DATA: `${tmp}/app`,
  OPENKUMI_DESKTOP_YES: '1',
  OPENKUMI_DESKTOP_HIDDEN: process.env.OPENKUMI_TEST_SHOW ? '' : '1',
  OPENKUMI_HOME: `${tmp}/local-home`,
  OPENKUMI_PORT: String(LOCAL_PORT),
  OPENKUMI_MOCK: '1',
  OPENKUMI_SUPERPOWERS: `${tmp}/superpowers`,
  // The key the bots' secrets are encrypted with goes here, and not into the keychain of whoever runs the tests.
  OPENKUMI_VAULT_KEYS: `${tmp}/keys`,
  // A mailbox in a file stands in for every mail server (apps/server/src/mail/mailbox.ts), so signing in to one reaches no real one.
  OPENKUMI_FAKE_MAILBOX: `${tmp}/mailbox.json`,
  // The servers these tests start tell OpenKumi's makers nothing, and have no question to ask. The test of that says otherwise for itself.
  OPENKUMI_TELEMETRY: '0',
  // The tests read the app's English, whatever this computer's language.
  OPENKUMI_LANGUAGE: 'en',
  // And it is called the same wherever they run: at the top of the sidebar, and to the computers paired with it.
  OPENKUMI_COMPUTER_NAME: 'Test Mac',
  // The app run from the source cannot be what the computer opens sign-ins with; the tests hand it them.
  OPENKUMI_DESKTOP_CATCH_SIGN_INS: '1',
  // Scripted stand-ins for the Claude Code, Codex and Grok programs, so the tests do not depend on what is installed here.
  OPENKUMI_CLAUDE_BIN: path.resolve(import.meta.dirname, '../../server/test/fixtures/fake-claude.mjs'),
  OPENKUMI_CODEX_BIN: path.resolve(import.meta.dirname, '../../server/test/fixtures/fake-codex.mjs'),
  OPENKUMI_GROK_BIN: path.resolve(import.meta.dirname, '../../server/test/fixtures/fake-grok.mjs'),
  OPENKUMI_AGY_BIN: path.resolve(import.meta.dirname, '../../server/test/fixtures/fake-agy.mjs'),
  OPENKUMI_OPENCODE_BIN: path.join(tmp, 'no-such-opencode'),
  // And for Tailscale's, which says the computer is on a tailnet.
  OPENKUMI_TAILSCALE_BIN: path.resolve(import.meta.dirname, '../../server/test/fixtures/fake-tailscale.mjs'),
}
delete env.ELECTRON_RUN_AS_NODE
delete env.OPENKUMI_DEV_URL

const up = (port) => fetch(`http://127.0.0.1:${port}/api/hello`).then((r) => r.ok, () => false)
/** A server keeps its data in the folder of the person it runs for: the first one in its list of people. */
const dataOf = (home) => `${tmp}/${home}/people/${JSON.parse(fs.readFileSync(`${tmp}/${home}/people.json`, 'utf8'))[0].name}`
const tokenOf = (home) => JSON.parse(fs.readFileSync(`${dataOf(home)}/auth.json`, 'utf8')).accessToken
/** A data folder whose one person has let other computers connect, as a server that ran before leaves it. */
function reachable(home) {
  fs.mkdirSync(`${tmp}/${home}/people/someone`, { recursive: true })
  fs.writeFileSync(`${tmp}/${home}/people.json`, JSON.stringify([{ name: 'someone', port: 4317 }]))
  fs.writeFileSync(`${dataOf(home)}/settings.json`, '{"lan": true}')
}
/**
 * Asks a server, with its own access code. A server that is just moving to another address (the
 * network setting was switched) drops what is connected to it: the question is then asked again.
 */
const ask = async (port, home, method, url, body) => {
  for (let tries = 0; ; tries++) {
    try {
      return await (await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { Authorization: `Bearer ${tokenOf(home)}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })).json()
    } catch (e) {
      if (tries >= 10 || !['ECONNRESET', 'ECONNREFUSED', 'UND_ERR_SOCKET'].includes(e?.cause?.code)) throw e
      await new Promise((r) => setTimeout(r, 200))
    }
  }
}

/** Pairs "this computer" with a server by hand, the way the app does, and returns the key it is given. */
async function pairWith(port, home, name = 'Test computer') {
  const { code } = await ask(port, home, 'POST', '/api/pairing')
  const sign = (who, ours, theirs) => crypto.createHmac('sha256', code.replaceAll('-', '')).update(`${who}:${ours}:${theirs}`).digest('hex')
  const post = async (url, body) => (await fetch(`http://127.0.0.1:${port}${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()
  const nonce = crypto.randomBytes(16).toString('hex')
  const begun = await post('/api/pair/begin', { nonce })
  return post('/api/pair/finish', { nonce, serverNonce: begun.nonce, proof: sign('computer', nonce, begun.nonce), name })
}

/**
 * Waits until an element is in the same place in the window twice in a row, a moment apart. A click
 * goes where the element was when the click was worked out, so one that is still moving is missed.
 */
async function holdsStill(locator) {
  let last = null
  await until(async () => {
    const box = JSON.stringify(await locator.boundingBox())
    const still = box === last
    last = box
    return still
  }, 10_000)
}

async function until(check, timeoutMs = 40_000) {
  const deadline = Date.now() + timeoutMs
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('Condition was not met in time')
    await new Promise((r) => setTimeout(r, 200))
  }
}

/** The line over a bot's answer that says how it got there, by what it says; the last that says so. */
const how = (win, words) => win.locator('.how details.steps:not(.live)', { has: win.locator(':scope > summary > .step-label', { hasText: words }) }).last()

/** Unfolds that line, once the bot has answered, and waits for something behind it. */
async function unfold(win, words, inside) {
  await until(async () => {
    const line = how(win, words)
    // The line of the turn before says the same until this one is over.
    if ((await line.count()) && (await line.getAttribute('open')) === null) await line.locator(':scope > summary').click()
    return inside.isVisible()
  }, 30_000)
}

/**
 * Waits for an activation popup to say the sign-in is done. Only its last line says so: the line
 * that explains the sign-in before it starts ("Once it is signed in, … is active for …") has the
 * same words. A sign-in that does not finish fails with what the popup said instead.
 */
async function finishes(popup, text) {
  await popup.locator('.activate-done', { hasText: text }).waitFor({ timeout: 60_000 }).catch(async (e) => {
    throw new Error(`"${text}" was not shown. The popup said: ${await popup.innerText({ timeout: 1_000 }).catch(() => '(nothing, it was gone)')}`, { cause: e })
  })
}

let electron
let app
/** What a test starts the app with, besides the usual. */
let switches = []
const launch = async (environment = env) => {
  // A test that failed left its app open, and a second one would not start beside it: the tests after it would fail for that alone.
  await app?.close().catch(() => {})
  app = await _electron.launch({ executablePath: electron, args: [...(packaged ? [] : ['.']), ...switches], env: environment })
  return app.firstWindow()
}
/** Waits until the window shows an environment that has a bot with this name. */
const showsBot = (win, name) => win.locator('.sidebar .item', { hasText: name }).first().waitFor({ timeout: 60_000 })
const settings = async (win) => {
  await win.evaluate(() => (location.hash = '/settings/environments'))
  await win.waitForSelector('#local-environment .switch')
}
/** Whose bots the window can show, as the app's menu lists them: everyone on this computer, then the other computers. */
const menu = () => app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.find((i) => i.label === 'People').submenu.items.filter((i) => i.type !== 'separator').map((i) => `${i.checked ? '*' : ''}${i.label}`))
/**
 * What the switcher at the top of the sidebar's rail offers, by computer: "Test Mac (here) › Ana"
 * for someone on this one, "Other Mac › Someone" for whose bots on another; the one showing
 * marked with a star. Opened and closed again.
 */
async function switcher(win) {
  await win.locator('.sidebar .switcher-current').click()
  const items = await win.locator('.sidebar .switcher-item').evaluateAll((all) => all.map((item) => {
    // A computer that has not said whose bots it holds is there by its name alone, with no heading.
    const heading = item.closest('.switcher-group')?.querySelector('h4')
    const place = heading ? `${heading.querySelector('.switcher-place').textContent}${heading.querySelector('.switcher-here') ? ' (here)' : ''} › ` : ''
    return `${place}${item.getAttribute('aria-checked') === 'true' ? '*' : ''}${item.querySelector('.grow').textContent}`
  }))
  await win.locator('.sidebar .switcher-current').click()
  return items
}
/**
 * Picks, by its whole name, whose bots to show (or what else to do) in the switcher at the top of
 * the sidebar's rail: `on` 'here' for someone on this computer, or the name of another computer.
 */
async function pick(win, name, { on } = {}) {
  await win.locator('.sidebar .switcher-current').click()
  const groups = win.locator('.sidebar .switcher-group')
  const within = !on ? win.locator('.sidebar .switcher-menu') : on === 'here' ? groups.filter({ has: win.locator('.switcher-here') }) : groups.filter({ hasNot: win.locator('.switcher-here'), has: win.locator('.switcher-place', { hasText: on }) })
  await within.locator('.switcher-item').filter({ has: win.locator('.grow').getByText(name, { exact: true }) }).click()
}
const processes = () => app.evaluate(({ app }) => app.getAppMetrics().map((m) => m.name || m.type))
/** What a composer holds, a line of it: it is an editor, not a text field, and has no value to read. */
const written = (composer) => composer.evaluate((el) => el.textContent)

before(async () => {
  electron = packaged ?? (await import('electron')).default
})

after(async () => {
  await app?.close().catch(() => {})
  // The app may still be writing its last files as it quits.
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
})

test('the local environment can be turned on and off, and remote environments added and opened, without the window reloading', async () => {
  // "Another computer": a second server with its own data, reached by this machine's network address.
  reachable('remote-home')
  const remote = spawn(process.execPath, [SERVER], { env: { ...process.env, OPENKUMI_HOME: `${tmp}/remote-home`, OPENKUMI_PORT: String(REMOTE_PORT), OPENKUMI_MOCK: '1' }, stdio: 'ignore' })
  const remoteRow = (win) => win.locator('.set-row', { has: win.locator('h3:has-text("Other Mac")') })
  // Whether the app opens at login is kept in a file here, in place of this computer's own login items.
  const loginFile = `${tmp}/login-item.json`
  env.OPENKUMI_FAKE_LOGIN_ITEM = loginFile
  const opensAtLogin = () => JSON.parse(fs.readFileSync(loginFile, 'utf8')).on
  const asked = () => JSON.parse(fs.readFileSync(`${tmp}/app/desktop.json`, 'utf8')).loginItemAsked === true

  try {
    await until(() => up(REMOTE_PORT))
    const access = await ask(REMOTE_PORT, 'remote-home', 'GET', '/api/access')
    await ask(REMOTE_PORT, 'remote-home', 'POST', '/api/bots', { name: 'Far Helper', provider: 'mock' })
    const [address] = access.addresses
    assert.ok(address, 'this test needs the computer to be on a network')
    const origin = `http://${address}:${REMOTE_PORT}`

    // The first time, nothing is turned on and the app welcomes, with the ways to start.
    let win = await launch()
    const start = (title) => win.locator('.welcome-start', { hasText: title })
    await start('Run them on this computer').waitFor()
    // The window's page is the app's own, not one a server hands out.
    assert.equal(win.url(), 'openkumi://app/')
    assert.deepEqual(await win.locator('.welcome-start strong').allInnerTexts(), ['Run them on this computer', 'Connect to another computer'])
    // A bot jumps into other clothes when clicked (picked at random, so they may come out the same).
    const bear = win.locator('.hopper.front')
    const dressed = await bear.getAttribute('aria-label')
    for (let tries = 0; (await bear.getAttribute('aria-label')) === dressed; tries++) {
      assert.ok(tries < 5, 'the bot changes clothes')
      await bear.click()
      await new Promise((r) => setTimeout(r, 1000))
    }
    // Connecting to another computer opens the pairing form, which goes back to the welcome.
    await start('Connect to another computer').click()
    await win.waitForSelector('input[aria-label="Address of the other computer"]')
    await win.click('.welcome-back')
    await start('Connect to another computer').waitFor()
    assert.equal(await up(LOCAL_PORT), false, 'with the local environment off, no server runs here')
    assert.ok(!(await processes()).includes('OpenKumi Server'))
    // From here on the window must stay the same page: changing environments does not reload it.
    await win.evaluate(() => (window.sameWindow = true))

    // Running them here first asks whether OpenKumi opens when someone logs in to this computer,
    // which is named: each computer keeps its own answer. Back goes back to the ways to start.
    await start('Run them on this computer').click()
    const choice = (title) => win.locator('.login-choices .welcome-start', { hasText: title })
    await choice('Open OpenKumi').waitFor()
    assert.equal(await win.locator('.welcome-words h1').innerText(), 'Keep your crew working after a restart?')
    assert.ok((await win.locator('.welcome-computer').innerText()).trim(), 'the computer is named')
    assert.deepEqual(await win.locator('.login-choices .welcome-start strong').allInnerTexts(), ['Open OpenKumi', 'Don’t open it'])
    await win.click('.login-back')
    await start('Run them on this computer').click()
    assert.equal(await up(LOCAL_PORT), false, 'nothing starts before it is answered')
    assert.equal(fs.existsSync(loginFile), false)
    // Answered, it is set at once, and not asked again on this computer.
    await choice('Open OpenKumi').click()

    // Bots belong to a person, and nobody has bots on this computer yet: whoever runs them here
    // first says what they are called, and is offered the name of their account on the computer.
    const named = win.locator('input[aria-label="Your name here"]')
    await named.waitFor()
    assert.equal(opensAtLogin(), true)
    assert.equal(asked(), true)
    assert.match(await named.inputValue(), /^[a-z0-9][a-z0-9-]*$/)
    assert.equal(await up(LOCAL_PORT), false, 'nothing starts before they have answered')
    // Typed as people write a name, it becomes one a folder can have.
    await named.fill('Juan Cruz')
    assert.equal(await named.inputValue(), 'juan-cruz')
    // (The screen fades in: a picture of it is taken once it has.)
    if (process.env.OPENKUMI_TEST_SHOTS) await new Promise((r) => setTimeout(r, 800)).then(() => win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, 'welcome-name.png') }))
    // Then the server starts on this computer, in a process of its own, for that person, and is shown.
    await win.getByRole('button', { name: 'Start OpenKumi here' }).click()
    await showsBot(win, 'Kumi')
    assert.equal(await up(LOCAL_PORT), true)
    // Written down with the usual port: the one a server run from the repository has, unless this is the packaged app.
    assert.deepEqual(JSON.parse(fs.readFileSync(`${tmp}/local-home/people.json`, 'utf8')), [{ name: 'juan-cruz', port: packaged ? 4317 : 4417 }])
    assert.ok(fs.existsSync(`${tmp}/local-home/people/juan-cruz/auth.json`))
    assert.ok((await processes()).includes('OpenKumi Server'), 'the server is a process of its own inside the app')
    // The server has no pages; the interface is the app's.
    assert.match(await (await fetch(`http://127.0.0.1:${LOCAL_PORT}/`)).text(), /no page of its own/)
    // The connection to the environment is on a worker thread, not the window's own.
    assert.ok(win.workers().some((w) => /connection\.worker/.test(w.url())), 'the connection runs on a worker thread')
    // Scripts only ever come from the app's own files: one written into the page does not run.
    const ran = await win.evaluate(() => {
      const script = document.createElement('script')
      script.textContent = 'window.inlineScriptRan = true'
      document.head.append(script)
      return window.inlineScriptRan === true
    })
    assert.equal(ran, false)

    // Settings > Environments: under the local environment, whether it opens at login here, switched there too.
    await settings(win)
    assert.match(await win.locator('#local-environment').innerText(), /Local environment\s*Showing now\s*OpenKumi runs on this computer\./)
    const loginSwitch = win.locator('#login-item .switch')
    assert.match(await win.locator('#login-item').innerText(), /Open at login\s*When you log in to .+, OpenKumi opens with its window put away/)
    assert.equal(await loginSwitch.isChecked(), true)
    await loginSwitch.click()
    await until(() => opensAtLogin() === false)
    await until(async () => !(await loginSwitch.isChecked()))
    // A computer paired with this one asks its server, which has the app do it: the window follows.
    const there = await ask(LOCAL_PORT, 'local-home', 'GET', '/api/login-item')
    assert.deepEqual([there.how, there.item.on, there.item.can, there.item.asked], ['app', false, true, true])
    assert.equal((await ask(LOCAL_PORT, 'local-home', 'POST', '/api/login-item', { on: true })).item.on, true)
    assert.equal(opensAtLogin(), true)
    await until(() => loginSwitch.isChecked())

    // Pair with a remote one. A wrong code is explained; the right one is accepted.
    await win.click('.set-section-head button:has-text("Add environment")')
    const { code } = await ask(REMOTE_PORT, 'remote-home', 'POST', '/api/pairing')
    await win.fill('input[aria-label="Address of the other computer"]', `${address}:${REMOTE_PORT}`)
    await win.fill('input[aria-label="Pairing code"]', 'AAAA-BBBB-CCCC')
    await win.click('button:has-text("Pair and add")')
    await win.waitForSelector('.notice.error:has-text("not the one that computer is showing")')
    // Typed in lower case and without the dashes, as people do.
    await win.fill('input[aria-label="Pairing code"]', code.replaceAll('-', '').toLowerCase())
    await win.fill('input[aria-label="Name"]', 'Other Mac')
    await win.click('button:has-text("Pair and add")')
    await remoteRow(win).waitFor()
    await remoteRow(win).locator(`p:has-text("Connected · via Home network · ${address}:${REMOTE_PORT}")`).waitFor()
    // Under it, whether OpenKumi opens at login there: this one runs from its code, so it cannot.
    await win.locator('.set-row.sub', { hasText: 'OpenKumi there runs from its code, so it can’t open at login.' }).waitFor()
    assert.equal(await win.locator('.set-row.sub .switch').last().isDisabled(), true)
    assert.deepEqual(await menu().then((m) => m.slice(0, 2)), ['*Juan Cruz', 'Other Mac'], 'adding an environment does not leave the one that is showing')

    // The key this computer was given is kept in a file only the owner can read. It is a key of
    // its own: the other server's access code never left that computer, and the code is used up.
    const saved = JSON.parse(fs.readFileSync(`${tmp}/app/desktop.json`, 'utf8'))
    assert.deepEqual([saved.local, saved.environments.map((e) => [e.name, e.addresses, e.enabled])], [{ enabled: true }, [['Other Mac', [{ url: origin }], true]]])
    assert.ok(saved.environments[0].token && saved.environments[0].token !== tokenOf('remote-home'))
    // ...with the other server's own id, to tell it from another one at any of its addresses.
    assert.match(saved.environments[0].serverId, /^s_/)
    assert.equal(fs.statSync(`${tmp}/app/desktop.json`).mode & 0o777, 0o600)
    // The other computer lists this one by its name.
    assert.equal((await ask(REMOTE_PORT, 'remote-home', 'GET', '/api/access')).computers.length, 1)

    // Open the remote environment; both are then offered in the sidebar's switcher and in the menu.
    await remoteRow(win).locator('button:has-text("Open")').click()
    await win.evaluate(() => (location.hash = '/'))
    await showsBot(win, 'Far Helper')
    assert.deepEqual(await switcher(win), ['Test Mac (here) › Juan Cruz', 'Test Mac (here) › Add a person', 'Other Mac › *Someone', 'Connect to another computer'])
    assert.deepEqual(await menu().then((m) => m.slice(0, 2)), ['Juan Cruz', '*Other Mac'])
    // The switcher says whose bots these are, by the name their server gives, and where they are: on the rail, where the pointer rests on the person's mark.
    assert.equal(await win.locator('.sidebar .switcher-current').getAttribute('title'), 'Someone · Other Mac')

    // Turning the local environment off stops the server on this computer; the remote one keeps showing.
    await settings(win)
    await win.click('#local-environment .switch')
    await until(async () => !(await up(LOCAL_PORT)), 15_000)
    await win.waitForSelector('#local-environment:has-text("Turned off. Bots only run in remote environments.")')
    assert.ok(!(await processes()).includes('OpenKumi Server'))
    // ...and turning it on again starts it, without leaving the environment that is showing.
    await win.click('#local-environment .switch')
    await until(() => up(LOCAL_PORT))
    await until(async () => (await menu())[0] === 'Juan Cruz')
    assert.deepEqual(await menu().then((m) => m.slice(0, 2)), ['Juan Cruz', '*Other Mac'])

    // Turning off the environment that is showing moves the window to one that is still on.
    await remoteRow(win).locator('.switch').click()
    await win.evaluate(() => (location.hash = '/'))
    await showsBot(win, 'Kumi')
    assert.equal(await win.locator('.sidebar .item', { hasText: 'Far Helper' }).count(), 0)
    await settings(win)
    await remoteRow(win).locator('p:has-text("Turned off")').waitFor()
    // Removing an environment forgets it.
    await remoteRow(win).locator('summary').click()
    await remoteRow(win).locator('button:has-text("Remove")').click()
    await win.waitForSelector('#remote-environments:has-text("No remote environments")')

    // With no environment left, the app welcomes again, and no server runs here.
    await win.click('#local-environment .switch')
    await start('Run them on this computer').waitFor()
    await until(async () => !(await up(LOCAL_PORT)), 15_000)
    assert.equal(await win.evaluate(() => window.sameWindow), true, 'the window was never reloaded along the way')

    // Quitting stops the server the app started; the next start brings back what was on. (Answered
    // already, the welcome does not ask about opening at login again.)
    await start('Run them on this computer').click()
    await showsBot(win, 'Kumi')
    await app.close()
    await until(async () => !(await up(LOCAL_PORT)), 15_000)
    assert.equal(await up(REMOTE_PORT), true, 'another environment is never touched')
    // A computer whose bots ran before the welcome asked is asked once, the next time the app opens.
    const kept = JSON.parse(fs.readFileSync(`${tmp}/app/desktop.json`, 'utf8'))
    delete kept.loginItemAsked
    fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify(kept))
    fs.writeFileSync(loginFile, JSON.stringify({ on: false, needsLogin: true, fileVault: true }))
    win = await launch()
    await showsBot(win, 'Kumi')
    const question = win.locator('.dialog', { hasText: 'Keep your crew working after a restart?' })
    await question.waitFor()
    // A Mac that does not log in by itself after a restart is said to wait for someone to.
    assert.match(await question.innerText(), /FileVault is on, so after a restart it opens once someone logs in to this Mac\./)
    await question.locator('.welcome-start', { hasText: 'Don’t open it' }).click()
    await question.waitFor({ state: 'detached' })
    assert.equal(asked(), true)
    assert.equal(opensAtLogin(), false)
    await app.close()
    await until(async () => !(await up(LOCAL_PORT)), 15_000)

    // A server that is already running here is used as it is, and left running.
    const already = spawn(process.execPath, [SERVER], { env, stdio: 'ignore' })
    try {
      await until(() => up(LOCAL_PORT))
      win = await launch()
      await showsBot(win, 'Kumi')
      assert.ok(!(await processes()).includes('OpenKumi Server'), 'the app does not start a second one')
      await settings(win)
      assert.match(await win.locator('#local-environment').innerText(), /started outside this app/)
      // The people here are offered, but this app does not run their servers, so it is not where they are added, renamed or removed.
      assert.deepEqual(await switcher(win), ['Test Mac (here) › *Juan Cruz', 'Connect to another computer'])
      await win.evaluate(() => (location.hash = '/settings/profile'))
      assert.match(await win.locator('#person').innerText(), /people are added, renamed and removed there: “openkumi people” in a terminal/)
      assert.equal(await win.getByRole('button', { name: 'Rename' }).count(), 0)
      await app.close()
      await new Promise((r) => setTimeout(r, 1500))
      assert.equal(await up(LOCAL_PORT), true)
    } finally {
      already.kill()
      await until(async () => !(await up(LOCAL_PORT)), 15_000)
    }
  } finally {
    await app?.close().catch(() => {})
    remote.kill()
    delete env.OPENKUMI_FAKE_LOGIN_ITEM
  }
})

test('live artifacts are designed in chat, changed by prompt and refreshed without a redesign', async () => {
  // Give this test its own configured environment so it can also run without the welcome test.
  const home = `${tmp}/artifact-home`
  const desktop = `${tmp}/artifact-app`
  fs.mkdirSync(`${home}/people/someone`, { recursive: true })
  fs.writeFileSync(`${home}/people.json`, JSON.stringify([{ name: 'someone', port: 4317 }]))
  fs.mkdirSync(desktop)
  fs.writeFileSync(`${desktop}/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local', loginItemAsked: true }))
  const win = await launch({ ...env, OPENKUMI_HOME: home, OPENKUMI_DESKTOP_DATA: desktop, OPENKUMI_FAKE_LOGIN_ITEM: `${tmp}/artifact-login.json` })
  await showsBot(win, 'Kumi')
  const state = () => ask(LOCAL_PORT, 'artifact-home', 'GET', '/api/state')
  const bot = (await state()).bots[0]
  const folder = path.join(dataOf('artifact-home'), 'bots', bot.id, 'workspace', 'files', 'weekly')
  fs.mkdirSync(folder, { recursive: true })
  const publish = (date, count) => fs.writeFileSync(path.join(folder, date + '.json'), JSON.stringify({
    total: count + 100, channels: [{ channel: 'Direct', visits: count, other: 'private' }],
  }))
  const click = name => win.getByRole('button', { name, exact: true }).click({ timeout: 8000 })
  const library = win.locator('.rail-tab[data-tab="artifacts"]')
  const shot = async name => {
    if (process.env.OPENKUMI_TEST_SHOTS) await win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, name + '.png') })
  }
  await library.click()
  const prompt = win.locator('.artifact-prompt textarea')
  await win.locator('.artifact-examples button').first().click()
  assert.match(await prompt.inputValue(), /automation runs/)
  await shot('artifact-start')
  publish('2026-03-02', 1134)
  const target = 'files/weekly/YYYY-MM-DD.json'
  const sources = [
    { name: 'visits', kind: 'report', target, field: 'total' },
    { name: 'rows', kind: 'report', target, field: 'channels', columns: ['channel', 'visits'] },
  ]
  const html = `<style>article{background:var(--card);border-radius:16px;padding:24px}button{background:#087965;color:white;border:0;border-radius:20px;padding:10px 18px}output{color:#199e70;font-size:32px;display:block;font-weight:bold}</style>
    <article>Visitors<output></output><button>Direct only</button></article>
    <script>
      const { visits, rows } = window.artifact.data;
      const result = document.querySelector('output');
      result.textContent = visits;
      document.querySelector('button').onclick = () => result.textContent = rows.filter(r => r.channel === 'Direct').reduce((n, r) => n + r.visits, 0);
    </script>`
  // The automation that writes the report, found by the folder its prompt names.
  const writer = await ask(LOCAL_PORT, 'artifact-home', 'POST', '/api/automations', {
    botId: bot.id, title: 'Weekly numbers', prompt: '!say Saved this week in files/weekly/.', trigger: { kind: 'time', schedule: { type: 'daily', time: '07:00', days: [] } },
  })
  const headline = { label: 'visits this week', value: { source: 'visits' } }
  await prompt.fill('!tool save_artifact ' + JSON.stringify({ title: 'Weekly', description: 'Visitors by channel', sources, html, headline }))
  await click('Ask in chat')
  const card = win.locator('.artifact-card')
  await card.first().getByRole('button', { name: 'Open artifact' }).click({ timeout: 10000 })
  const page = win.locator('.artifact-viewer')
  const view = page.frameLocator('.page iframe')
  await view.getByText('1234').waitFor({ timeout: 8000 })
  await holdsStill(view.getByRole('button', { name: 'Direct only' }))
  await view.getByRole('button', { name: 'Direct only' }).click()
  await view.getByText('1134').waitFor({ timeout: 8000 })
  const output = view.locator('output')
  assert.equal(await output.evaluate(() => window.artifact.data.rows[0].other), undefined)
  assert.equal(await output.evaluate(() => { try { return !!parent.document } catch { return false } }), false)
  const [{ id, revision }] = (await state()).artifacts
  await click('Change')
  await prompt.fill('!tool save_artifact ' + JSON.stringify({ id, revision, title: 'Weekly visitors', html: html.replace('Visitors<', 'This week<') }))
  await click('Ask in chat')
  await card.nth(1).waitFor({ timeout: 8000 })
  assert.deepEqual(await win.locator('.said .via').allTextContents(), ['New artifact', 'Change “Weekly visitors”'])
  await card.first().getByRole('button', { name: 'Open artifact' }).click()
  await view.getByText('This week').waitFor({ timeout: 8000 })
  await shot('artifact-open')
  // An ordinary page may open a link and load remote pictures. A live artifact may do neither.
  await app.evaluate(({ shell }) => {
    globalThis.opened = []
    shell.openExternal = async (url) => void globalThis.opened.push(url)
  })
  await output.evaluate(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      if (e.effectiveDirective === 'img-src') document.body.dataset.blocked = 'yes'
    })
    new Image().src = 'https://example.invalid/picture'
    const link = document.createElement('a')
    link.href = 'https://example.invalid/link'
    link.textContent = 'Outside'
    document.body.append(link)
  })
  await view.locator('body[data-blocked=yes]').waitFor({ timeout: 5000 })
  await view.getByRole('link', { name: 'Outside' }).press('Enter')
  await win.evaluate(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      if (e.effectiveDirective === 'frame-src') window.blockedFrame = e.blockedURI
    })
  })
  await output.evaluate(() => { location.href = 'https://example.invalid/elsewhere' })
  await win.waitForFunction(() => window.blockedFrame?.startsWith('https://example.invalid'), null, { timeout: 5000 })
  assert.deepEqual(await app.evaluate(() => globalThis.opened), [])
  // Reading the same report again brings nothing new, so Refresh asks first.
  await page.getByText(/Next report/).waitFor({ timeout: 8000 })
  await click('Refresh now')
  const question = win.getByRole('dialog', { name: 'Get new data?' })
  await question.getByText(/For new data, run the automation that writes it/).waitFor({ timeout: 8000 })
  await holdsStill(question)
  await shot('artifact-refresh-question')
  await question.getByRole('button', { name: 'Run “Weekly numbers”' }).click()
  await question.waitFor({ state: 'detached', timeout: 8000 })
  const ran = async () => (await state()).automations.find(a => a.id === writer.id)
  for (let i = 0; i < 40 && !(await ran()).lastRunAt; i++) await new Promise(r => setTimeout(r, 200))
  assert.ok((await ran()).lastRunAt)
  publish('2026-03-16', 750)
  await click('Refresh now')
  await click('Just refresh')
  await view.getByText('850').waitFor({ timeout: 8000 })
  await view.getByRole('button', { name: 'Direct only' }).press('Enter')
  await view.getByText('750').waitFor({ timeout: 8000 })
  // While a newer report is incomplete, keep both the snapshot and the reader's selected filter.
  fs.writeFileSync(path.join(folder, '2026-03-23.json'), '{')
  await click('Refresh now')
  await click('Just refresh')
  await page.getByText(/Showing the last successful refresh/).waitFor({ timeout: 8000 })
  await view.getByText('750').waitFor({ timeout: 8000 })
  publish('2026-03-23', 910)
  await click('Refresh now')
  await click('Just refresh')
  await view.getByText('1010').waitFor({ timeout: 8000 })
  assert.equal(await page.getByRole('alert').count(), 0)
  await library.click()
  // The tile leads with the page's number, over a chart of its readings, with the bot's whole head.
  const tile = win.locator('.artifact-tile', { hasText: 'Weekly visitors' })
  await tile.waitFor({ timeout: 8000 })
  assert.equal(await tile.locator('.artifact-number b').textContent(), '1,010')
  assert.match(await tile.textContent(), /visits this week/)
  assert.equal(await tile.locator('.artifact-chart .line').count(), 1)
  const face = await tile.locator('.artifact-face').boundingBox()
  const box = await tile.boundingBox()
  assert.ok(face.y > box.y && face.height >= 40)
  await shot('artifact-library')
  const pages = (await state()).artifacts
  assert.deepEqual(pages.map(p => [p.id, p.revision]), [[id, 2]])
  // The page can open a draft, but the trusted controls have to save it.
  await click('New artifact')
  await prompt.fill('!tool save_artifact ' + JSON.stringify(tracker))
  await click('Ask in chat')
  await win.locator('.artifact-card', { hasText: tracker.title }).getByRole('button').click({ timeout: 10000 })
  await view.getByText('Add expense').click()
  const records = win.locator('.record-panel')
  await records.getByLabel('Description').fill('Tea')
  await records.getByLabel('Amount in EUR').fill('3.50')
  await records.locator('select').selectOption({ label: 'Food' })
  const trackerId = (await state()).artifacts.find(a => a.title === tracker.title).id
  const saved = async () => (await ask(LOCAL_PORT, 'artifact-home', 'GET', '/api/artifacts/' + trackerId)).records
  assert.deepEqual((await saved()).rows, [])
  await click('Save entry')
  await view.getByRole('button', { name: /Tea/ }).waitFor()
  const original = (await saved()).rows[0]
  await win.reload()
  await view.getByRole('button', { name: /Tea/ }).click()
  await records.getByLabel('Amount in EUR').fill('4')
  await click('Save entry')
  await view.getByText('€4.00', { exact: true }).first().waitFor()
  assert.equal((await saved()).rows[0].values.amount, 4)
  await win.locator('.records-trigger').click()
  await records.getByText(/Tea/).click()
  await click('Delete')
  await records.getByText('Delete').click()
  await view.getByText('Add your first expense', { exact: false }).waitFor()
  assert.equal((await saved()).rows.length, 0)
  await win.locator('.records-trigger').click()
  await click('History')
  await records.getByText('Restore').first().click()
  await click('Save entry')
  await view.getByRole('button', { name: /Tea/ }).waitFor()
  assert.equal((await saved()).rows[0].values.amount, 4)
  await win.locator('.records-trigger').click()
  await click('History')
  await click((await saved()).backups[0])
  await records.getByRole('button', { name: /Tea/ }).click()
  await records.getByLabel('Amount in EUR').waitFor()
  assert.equal(await records.getByLabel('Amount in EUR').inputValue(), '3.5')
  assert.equal((await saved()).rows[0].values.amount, 4, 'opening a backup does not restore it')
  await click('Save entry')
  await records.waitFor({ state: 'hidden' })
  assert.deepEqual((await saved()).rows, [original], 'restoring twice should still leave one purchase')
  await win.locator('.records-trigger').click()
  await click('Export')
  const filename = path.join(tmp, 'expenses.json')
  await app.evaluate(({ session }, to) => session.defaultSession.once('will-download', (_event, item) => item.setSavePath(to)), filename)
  await click('JSON')
  await until(() => fs.existsSync(filename) && fs.statSync(filename).size, 10_000)
  assert.deepEqual(JSON.parse(fs.readFileSync(filename, 'utf8')), (await saved()).rows.map(r => r.values))
  await app.close()
})

test('a reply is drawn as it is written, and a bot’s browser is drawn and driven through the worker', async () => {
  const win = await launch()
  await showsBot(win, 'Kumi')
  const state = () => ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')
  const bot = (await state()).bots[0]

  // A reply that is still being written is drawn in pieces, so only its end is redone as text arrives.
  const paragraphs = Array.from({ length: 24 }, (_, i) => `## Part ${i + 1}\n\nThe quick brown fox jumps over the lazy dog, again and again and again, until part ${i + 1} is done.`)
  // The scripted model answers with what it was sent, after a word of its own.
  await win.locator('.composer .composer-input').fill(`Here it is:\n\n${paragraphs.join('\n\n')}`)
  await win.keyboard.press('Meta+Enter')
  await win.waitForFunction(() => document.querySelectorAll('.msg.assistant .md-piece').length > 6)
  // Once it is finished it is drawn from what was kept, exactly as it will be the next time the chat is opened.
  await win.waitForFunction(() => document.querySelectorAll('.msg.assistant[data-item] h2').length === 24, null, { timeout: 30_000 })
  assert.match(await win.locator('.msg.assistant').last().innerText(), /^Echo:[\s\S]*until part 24 is done\.$/)

  // The bot's browser: its pictures go from the server to the worker and onto the canvas.
  await win.getByRole('button', { name: 'Toggle browser' }).click()
  await win.waitForFunction(() => getComputedStyle(document.querySelector('.pane .view canvas')).visibility === 'visible', null, { timeout: 60_000 })
  // It is only watched until the owner takes control of it.
  assert.equal(await win.locator('.address').getAttribute('readonly'), '')
  assert.match(await win.locator('.control-bar').innerText(), /Kumi has control\.\s+Take control/)
  await win.getByRole('button', { name: 'Take control' }).click()
  await win.locator('.control-bar.you').waitFor()
  // A page that is one big red link.
  const page = `data:text/html,<body style="margin:0"><a href="about:blank" style="display:block;height:100vh;background:rgb(210,40,60)"></a>`
  await win.locator('.address').fill(page)
  await win.keyboard.press('Enter')
  const middle = () =>
    win.evaluate(async () => {
      const bitmap = await createImageBitmap(document.querySelector('.pane .view canvas'))
      const copy = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
      copy.drawImage(bitmap, 0, 0)
      return [...copy.getImageData(bitmap.width >> 1, bitmap.height >> 1, 1, 1).data.slice(0, 3)]
    })
  const near = ([r, g, b]) => Math.abs(r - 210) < 12 && Math.abs(g - 40) < 12 && Math.abs(b - 60) < 12
  await until(async () => near(await middle()), 20_000)

  // And what is done to the canvas reaches the page.
  await win.locator('.pane .view canvas').click()
  await until(async () => (await state()).browsers[bot.id]?.tabs.every((t) => t.url === 'about:blank'), 15_000)
  // A key held down on the page is let go of there when the keyboard leaves it still down: ⌘K opens
  // the window's search, and the page is not left holding ⌘. The page turns green while ⌘ is down
  // on it, and blue once it is let go.
  const colour = (want) => until(async () => (([r, g, b]) => Math.abs(r - want[0]) < 12 && Math.abs(g - want[1]) < 12 && Math.abs(b - want[2]) < 12)(await middle()), 15_000)
  const paint = (rgb) => `document.body.style.background='rgb(${rgb})'`
  await win.locator('.address').fill(`data:text/html,<body style="margin:0;height:100vh;background:rgb(200,200,200)"><script>onkeydown=(e)=>{e.key==='Meta'&&(${paint('40,160,60')});e.key==='1'&&e.ctrlKey&&(${paint('230,140,20')})};onkeyup=(e)=>e.key==='Meta'&&(${paint('40,60,200')})</script>`)
  await win.keyboard.press('Enter')
  await colour([200, 200, 200])
  await win.locator('.pane .view').focus()
  await win.keyboard.down('Meta')
  await colour([40, 160, 60])
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: ['meta'] }))
  await win.locator('.palette').waitFor()
  await colour([40, 60, 200])
  await win.keyboard.up('Meta')
  await win.keyboard.press('Escape')
  await win.locator('.palette').waitFor({ state: 'detached' })
  // Only ⌘ and a number opens a bot; Ctrl and a number is the page's.
  await win.locator('.pane .view').focus()
  await win.keyboard.press('Control+1')
  await colour([230, 140, 20])
  // Handing back gives the window to the bot again.
  await win.getByRole('button', { name: 'Hand back' }).click()
  await until(async () => (await state()).browsers[bot.id].windows.every((w) => !w.controller), 10_000)
  await win.locator('.address[readonly]').waitFor()

  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('a window the bot starts browsing in floats over the chat, docks beside it or fills the window, and is where the bot asks for help', async () => {
  const win = await launch()
  await showsBot(win, 'Kumi')
  const state = () => ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')
  const surfer = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Surfer', provider: 'mock' })
  await win.locator('.sidebar .row.bot', { hasText: 'Surfer' }).click()
  await win.locator('.empty h1', { hasText: 'Surfer' }).waitFor()
  const say = async (text) => {
    await win.locator('.composer .composer-input').fill(text)
    await win.keyboard.press('Meta+Enter')
  }
  const page = (title) => `data:text/html,<title>${title}</title><body style='background:rgb(40,120,210)'>`

  // The bot starts browsing: its window floats over the chat, small, and can only be watched there.
  await say(`!tool browser_navigate {"url":"${page('Hello')}"}`)
  await win.locator('.pip').waitFor({ timeout: 60_000 })
  await until(async () => /^Conversation · Hello$/.test(await win.locator('.pip-title').innerText()), 10_000)
  assert.equal(await win.locator('.pane').count(), 0)

  // Beside the chat, then filling the window, then back to floating.
  await win.getByRole('button', { name: 'Dock beside the chat' }).click()
  await win.locator('.chat.with-pane .pane').waitFor()
  // The page is drawn there at once, though it is not changing (Chrome only sends a picture when it does).
  await win.waitForFunction(() => getComputedStyle(document.querySelector('.pane .view canvas')).visibility === 'visible', null, { timeout: 15_000 })
  assert.equal(await win.locator('.pip').count(), 0)
  await win.locator('.pane').getByRole('button', { name: 'Full screen' }).click()
  await win.locator('.pane.full').waitFor()
  assert.equal(await win.locator('.chat.with-pane').count(), 0, 'the chat has the room to itself underneath')
  await win.keyboard.press('Escape')
  await win.locator('.chat.with-pane .pane:not(.full)').waitFor()
  await win.getByRole('button', { name: 'Picture in picture' }).click()
  await win.locator('.pip').waitFor()
  assert.equal(await win.locator('.pane').count(), 0)
  // Closed, it stays closed while the bot goes on browsing there.
  await win.getByRole('button', { name: 'Close picture in picture' }).click()
  await say(`!tool browser_navigate {"url":"${page('Again')}"}`)
  await win.locator('.msg.assistant', { hasText: 'Page: Again' }).waitFor({ timeout: 20_000 })
  assert.equal(await win.locator('.pip').count(), 0)

  // But when the bot asks for help there, it comes back with the request; taking control docks it.
  await say('!tool browser_ask_user {"request":"Sign in to Example"}')
  await win.locator('.pip-ask', { hasText: 'Surfer needs you: Sign in to Example' }).waitFor({ timeout: 20_000 })
  await win.locator('.pip-ask').getByRole('button', { name: 'Take control' }).click()
  await win.locator('.pane .control-bar.you', { hasText: 'Sign in to Example, then hand back to Surfer.' }).waitFor()
  assert.equal(await win.locator('.address').getAttribute('readonly'), null)
  await win.getByRole('button', { name: 'Hand back' }).click()
  await win.locator('.msg.assistant', { hasText: 'Tool result: The user handed the browser back.' }).waitFor({ timeout: 20_000 })

  // A subagent browses in a window of its own, which floats while the conversation's is docked.
  await say(`!tool spawn_subagent {"name":"Peeker","task":"!tool browser_navigate {\\"url\\":\\"${page('Theirs')}\\"}"}`)
  await win.locator('.pip-title', { hasText: 'Peeker' }).waitFor({ timeout: 30_000 })
  const windows = (await state()).browsers[surfer.id].windows
  assert.equal(new Set(windows.map((w) => w.threadId)).size, 2, 'a window each')
  await win.locator('.pip').getByRole('button', { name: 'Full screen' }).click()
  await win.locator('.pane.full .pane-session', { hasText: 'Peeker' }).waitFor()

  // The tests after this one expect the bots they began with.
  await ask(LOCAL_PORT, 'local-home', 'DELETE', `/api/bots/${surfer.id}`)
  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('replies are drawn with code in colour, diagrams, formulas and tables, and a page a bot shows runs in a frame that cannot reach the app', async () => {
  const win = await launch()
  await showsBot(win, 'Kumi')
  // Links the app opens are noted instead of going to the computer's browser.
  await app.evaluate(({ shell }) => {
    globalThis.opened = []
    shell.openExternal = async (url) => void globalThis.opened.push(url)
  })
  const send = async (text) => {
    await win.locator('.composer .composer-input').fill(text)
    await win.keyboard.press('Meta+Enter')
  }

  // The scripted model answers with what it was sent.
  await send(['Look:', '```ts\nconst answer: number = 42\n```', '```mermaid\ngraph TD\n  A[Ask] --> B[Answer]\n```', 'So $E = mc^2$, and it costs $5 or $10.', '$$\n\\int_0^1 x\\,dx\n$$', '| Name | Value |\n|---|---|\n| a | 1 |'].join('\n\n'))
  const reply = win.locator('.msg.assistant[data-item]').last()
  await reply.locator('.diagram-body svg').waitFor({ timeout: 30_000 })
  assert.equal(await reply.locator('.code-block .hljs-keyword').first().innerText(), 'const')
  assert.equal(await reply.locator('.code-lang').first().innerText(), 'TypeScript')
  assert.match(await reply.locator('.diagram-body svg').innerHTML(), /Answer/)
  assert.equal(await reply.locator('.katex').count(), 2, 'one formula in the text, one on its own')
  assert.equal(await reply.locator('.katex-display').count(), 1)
  assert.match(await reply.innerText(), /it costs \$5 or \$10\./, 'prices are not formulas')
  assert.equal(await reply.locator('.table-wrap td').first().innerText(), 'a')
  await reply.getByRole('button', { name: 'Copy code' }).first().click()
  await until(async () => (await app.evaluate(({ clipboard }) => clipboard.readText())) === 'const answer: number = 42', 5000)

  // A link to a page the bot saved opens it full size, in the same kind of frame; a link to any other of its files opens it in its workspace.
  await send('!tool write_file ' + JSON.stringify({ path: 'files/board.html', content: '<p id="saved">Saved page</p>' }))
  await send('See [the board](files/board.html) and [the notes](memory/notes.md).')
  const links = win.locator('.msg.assistant[data-item]').last()
  await links.getByRole('link', { name: 'the board' }).click()
  await win.frameLocator('.dialog.full iframe').locator('#saved').waitFor({ timeout: 10_000 })
  assert.equal(await win.locator('.dialog.full .dialog-head h2').innerText(), 'board.html')
  await win.keyboard.press('Escape')
  await links.getByRole('link', { name: 'the notes' }).click()
  await until(async () => /\/settings\/bots\/[^/]+\/workspace\/memory\/notes\.md$/.test(decodeURIComponent(await win.evaluate(() => location.hash))), 5000)
  await win.evaluate(() => history.back())
  await win.locator('.composer .composer-input').waitFor()

  // What the bot did is one line over its answer, once it is over, and unfolds to every step.
  await send('!steps 5')
  const folded = how(win, /^5 steps/)
  await folded.waitFor({ timeout: 30_000 })
  assert.equal(await folded.locator('.steps-body').count(), 0)
  assert.ok((await folded.boundingBox()).y < (await win.locator('.msg.assistant[data-item]').last().boundingBox()).y, 'over the answer')
  await folded.locator(':scope > summary').click()
  assert.equal(await folded.locator('.steps-body .step').count(), 5)
  await folded.locator(':scope > summary').click()
  await folded.locator('.steps-body').waitFor({ state: 'detached' })

  // A page: it takes the app's colours, is fitted to its height, and its links open in the browser.
  const html = `<div id="c" style="height:180px"></div><a id="out" href="https://example.com/more">More</a><script>
    c.textContent = getComputedStyle(document.documentElement).getPropertyValue('--chart-1').trim()
    fetch('https://example.com/data').then(() => (document.title = 'sent'), () => (document.title = 'refused'))</script>`
  await send(`!tool show_page ${JSON.stringify({ title: 'Sales', html, height: 100 })}`)
  const frame = win.locator('.page iframe')
  await frame.waitFor({ timeout: 30_000 })
  assert.match(await frame.getAttribute('src'), /^openkumi:\/\/page\/[0-9a-f]{32}#theme=(light|dark)$/)
  const inside = win.frameLocator('.page iframe')
  assert.match(await inside.locator('#c').innerText(), /^#(3987e5|2a78d6)$/)
  await until(async () => (await win.locator('.page-frame').evaluate((el) => el.offsetHeight)) > 200, 10_000)
  // The page stands for the call that showed it, which is not listed as a step.
  assert.equal(await win.locator('.how + div:has(.page)').count(), 0)
  // The reply after it is written out first, so the page has stopped moving; and the turn is over,
  // so nothing below it comes or goes (the "Working" line) and moves it while its link is clicked.
  await win.locator('.msg.assistant[data-item]', { hasText: 'Tool result: Shown “Sales”' }).waitFor()
  await win.getByRole('button', { name: 'Stop', exact: true }).waitFor({ state: 'detached' })
  await holdsStill(inside.locator('#out'))
  // What the app saw when the page said its link was clicked, to tell a missed click from a refused one.
  await win.evaluate(() => {
    window.pageSaid = []
    addEventListener('message', (e) => e.data?.openkumi === 'open' && window.pageSaid.push({ focused: document.activeElement?.tagName, clicked: navigator.userActivation?.isActive }))
  })
  await inside.locator('#out').click()
  await until(async () => (await app.evaluate(() => globalThis.opened)).includes('https://example.com/more'), 5000).catch(async () => {
    throw new Error(`The page's link was not opened. What the app was told: ${JSON.stringify(await win.evaluate(() => window.pageSaid))}`)
  })

  // It is a site of its own: it cannot reach the app, what the app is given, or the network.
  const page = win.frames().find((f) => f.url().startsWith('openkumi://page/'))
  assert.equal(await page.evaluate(() => { try { return String(!!parent.document) } catch { return 'blocked' } }), 'blocked')
  assert.equal(await page.evaluate(() => typeof window.openkumiDesktop), 'undefined')
  await until(async () => (await page.title()) === 'refused', 5000)
  // Nor can it open anything without a click in it, or go to another site in its frame.
  await win.locator('.composer .composer-input').focus()
  await page.evaluate(() => setTimeout(() => parent.postMessage({ openkumi: 'open', url: 'https://example.com/unasked' }, '*'), 50))
  await page.evaluate(() => void (location.href = 'https://example.com/elsewhere'))
  await new Promise((resolve) => setTimeout(resolve, 1500))
  assert.deepEqual(await app.evaluate(() => globalThis.opened), ['https://example.com/more'])
  assert.doesNotMatch(page.url(), /example\.com/)

  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('files go up and come down, and another computer is paired and removed from the settings', async () => {
  const win = await launch()
  await showsBot(win, 'Kumi')
  win.on('dialog', (dialog) => dialog.accept())
  const bot = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).bots[0]

  // The workspace opens on the bot's own instructions, drawn as Markdown, beside a tree that says what each part is for.
  await win.evaluate((id) => (location.hash = `/settings/bots/${id}/workspace`), bot.id)
  await win.locator('.file-read .md h1').first().waitFor()
  assert.equal(await win.locator('.file-row', { hasText: 'AGENTS.md' }).locator('.hint').innerText(), 'Its instructions')
  // A file is sent up to the bot's folder, among its working files...
  await win.locator('.files-tab input[type=file]').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('kept on the other side') })
  await win.locator('.file-row', { hasText: 'notes.txt' }).click()
  assert.equal(fs.readFileSync(`${dataOf('local-home')}/bots/${bot.id}/workspace/files/notes.txt`, 'utf8'), 'kept on the other side')
  await win.locator('.file-meta', { hasText: 'Working file' }).waitFor()
  assert.match(await win.locator('.file-meta').innerText(), /Changes to working files are not recorded\.$/)
  // ...and found again by its name.
  await win.getByRole('textbox', { name: 'Find a file' }).fill('note')
  assert.deepEqual(await win.locator('.file-tree .file-row .title').allInnerTexts(), ['notes.txt'])
  await win.getByRole('textbox', { name: 'Find a file' }).fill('')
  // What was recorded is under Changes, by day, each with what it changed.
  await win.getByRole('button', { name: 'Changes', exact: true }).click()
  await win.locator('.change-head', { hasText: 'Create workspace' }).click()
  await win.locator('.change-body .diff', { hasText: 'AGENTS.md' }).waitFor()
  await win.getByRole('button', { name: 'Files', exact: true }).click()
  // ...and saved back onto this computer. (The test answers the "save as" question by choosing the place beforehand.)
  await app.evaluate(({ session }, to) => session.defaultSession.once('will-download', (_event, item) => item.setSavePath(to)), `${tmp}/saved.txt`)
  await win.getByRole('button', { name: 'Download' }).click()
  await until(() => fs.existsSync(`${tmp}/saved.txt`) && fs.readFileSync(`${tmp}/saved.txt`, 'utf8') === 'kept on the other side', 15_000)

  // Letting another computer in, on the profile of whoever's bots are shown: a code is shown there, with this computer's address...
  await win.evaluate(() => (location.hash = '/settings/profile'))
  await win.locator('#lan .switch').click()
  await win.getByRole('button', { name: 'Pair a device' }).click()
  const code = await win.locator('.pair-code').innerText()
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/)
  // ...and when the other computer has used it, it is listed, and the code is put away.
  const sign = (who, ours, theirs) => crypto.createHmac('sha256', code.replaceAll('-', '')).update(`${who}:${ours}:${theirs}`).digest('hex')
  const post = async (url, body) => (await fetch(`http://127.0.0.1:${LOCAL_PORT}${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()
  const nonce = crypto.randomBytes(16).toString('hex')
  const begun = await post('/api/pair/begin', { nonce })
  const { key } = await post('/api/pair/finish', { nonce, serverNonce: begun.nonce, proof: sign('computer', nonce, begun.nonce), name: 'Laptop' })
  const row = win.locator('.set-row', { hasText: 'Laptop' })
  await row.waitFor({ timeout: 15_000 })
  await win.locator('.pair-code').waitFor({ state: 'detached' })
  // Removing it shuts it out.
  await row.getByRole('button', { name: 'Remove' }).click()
  await win.waitForSelector('#paired-computers:has-text("No devices are paired")')
  assert.equal((await ask(LOCAL_PORT, 'local-home', 'GET', '/api/access')).computers.length, 0)
  assert.ok(key)

  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

/** A PDF whose pages say these lines (none for a page that is only a picture, as a scan is). */
function pdfOf(pages) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`]
  for (const [i, lines] of pages.entries()) {
    const stream = lines.map((line, n) => `BT /F1 20 Tf 72 ${700 - n * 30} Td (${line}) Tj ET`).join('\n')
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${4 + i * 2} 0 R /Resources << /Font << /F1 ${3 + pages.length * 2} 0 R >> >> >>`)
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  let out = '%PDF-1.4\n'
  const offsets = objects.map((object, i) => {
    const at = out.length
    out += `${i + 1} 0 obj\n${object}\nendobj\n`
    return at
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

/** Half a second of a tone, as a WAV file. */
function tone() {
  const rate = 8000
  const samples = Buffer.alloc(rate)
  for (let i = 0; i < rate / 2; i++) samples.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 440) * 12000 * (i / (rate / 2))), i * 2)
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + samples.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(rate, 24)
  head.writeUInt32LE(rate * 2, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(samples.length, 40)
  return Buffer.concat([head, samples])
}

test('a bot’s files are shown as what they are: a PDF as its pages to find in and as the words the bot reads, a scan said to be one, a table, a recording to play, a card for the rest', async () => {
  const win = await launch()
  await showsBot(win, 'Kumi')
  const bot = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).bots[0]
  const files = `${dataOf('local-home')}/bots/${bot.id}/workspace/files`
  fs.mkdirSync(`${files}/inbox`, { recursive: true })
  fs.writeFileSync(`${files}/inbox/lease.pdf`, pdfOf([['Tenancy renewal offer', 'The deposit stays as it is.'], ['Conditions', 'Your deposit is protected.']]))
  fs.writeFileSync(`${files}/inbox/scan.pdf`, pdfOf([[]]))
  fs.writeFileSync(`${files}/energy.csv`, 'Month,kWh,Note\nJanuary,412,"Cold, snap"\nFebruary,386,\n')
  fs.writeFileSync(`${files}/note.wav`, tone())
  fs.writeFileSync(`${files}/budget.xlsx`, Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]))
  const open = (path) => win.evaluate(([id, path]) => (location.hash = `/settings/bots/${id}/workspace/${path}`), [bot.id, path])

  // A PDF opens as its pages, drawn with words in them, each also small on the side, the bar saying how many there are.
  await open('files/inbox/lease.pdf')
  await win.locator('.pdf-view .page .textLayer', { hasText: 'Tenancy renewal offer' }).waitFor()
  assert.equal(await win.locator('.pdf-thumb').count(), 2)
  assert.match(await win.locator('.pdf-pageno').innerText(), /of 2/)
  await win.locator('.file-meta', { hasText: '2 pages' }).waitFor()
  assert.equal(await win.locator('.pdf-zoom').innerText(), 'Fit width')
  // Found in: every match counted, Enter goes to the next.
  await win.getByRole('textbox', { name: 'Find in the PDF' }).fill('deposit')
  await win.locator('.pdf-find .count', { hasText: '1 of 2' }).waitFor()
  await win.getByRole('textbox', { name: 'Find in the PDF' }).press('Enter')
  await win.locator('.pdf-find .count', { hasText: '2 of 2' }).waitFor()
  await win.locator('.pdf-view .textLayer .highlight').first().waitFor()
  // Zoomed in and back to the width there is.
  await win.getByRole('button', { name: 'Zoom in' }).click()
  await until(async () => /^\d+%$/.test(await win.locator('.pdf-zoom').innerText()), 5_000)
  await win.locator('.pdf-zoom').click()
  await win.locator('.pdf-zoom', { hasText: 'Fit width' }).waitFor()
  // Text is what the bot gets when it opens the PDF.
  await win.getByRole('button', { name: 'Text', exact: true }).click()
  await win.locator('.pdf-text pre', { hasText: '--- Page 2 of 2 ---' }).waitFor()
  assert.match(await win.locator('.pdf-text pre').innerText(), /^--- Page 1 of 2 ---\nTenancy renewal offer/)
  // The file list folds away for the whole width, and Escape brings it back without closing the settings.
  await win.getByRole('button', { name: 'Use the whole width' }).click()
  await win.locator('.files.wide').waitFor()
  await win.locator('.file-crumbs').click()
  await win.keyboard.press('Escape')
  await win.locator('.files.wide').waitFor({ state: 'detached' })
  await win.locator('.file-list').waitFor()
  assert.match(await win.evaluate(() => location.hash), /\/workspace\//)

  // A scan has no words: the bot reads nothing of it, and that is said above its page.
  await open('files/inbox/scan.pdf')
  await win.locator('.pv-note', { hasText: 'No words in this PDF' }).waitFor()
  assert.ok(await win.getByRole('button', { name: 'Text', exact: true }).isDisabled())

  // A CSV file is a table, its numbers lined up on the right; Edit is still its text.
  await open('files/energy.csv')
  await win.locator('.pv-table').waitFor()
  assert.deepEqual(await win.locator('.pv-table th:not(.rn)').allInnerTexts(), ['Month', 'kWh', 'Note'])
  assert.deepEqual(await win.locator('.pv-table tbody tr').first().locator('td:not(.rn)').allInnerTexts(), ['January', '412', 'Cold, snap'])
  assert.equal(await win.locator('.pv-table th.num').innerText(), 'kWh')
  await win.getByRole('button', { name: 'Edit', exact: true }).click()
  assert.match(await win.locator('textarea.editor').inputValue(), /^Month,kWh,Note/)

  // A recording plays here, its waveform drawn from the sound (which grows louder), not a flat line.
  await open('files/note.wav')
  await win.locator('.pv-audio .wave i').first().waitFor()
  assert.equal(await win.locator('.pv-audio .wave i').count(), 96)
  await until(async () => {
    const bars = await win.locator('.pv-audio .wave i').evaluateAll((all) => all.map((bar) => parseFloat(bar.style.height)))
    return bars[90] > bars[5] * 3
  }, 10_000)
  await win.getByRole('button', { name: 'Play' }).click()
  await until(() => win.evaluate(() => { const audio = document.querySelector('.pv audio'); return audio.currentTime > 0 || audio.ended }), 10_000)

  // Anything else is a card saying what it is, to download or open in the app the Mac has for it.
  await open('files/budget.xlsx')
  await win.locator('.pv-other', { hasText: 'Excel spreadsheet' }).waitFor()
  assert.ok(await win.getByRole('button', { name: 'Open on this Mac' }).isVisible())
  await win.locator('.file-head summary').click()
  assert.deepEqual(await win.locator('.set-menu-items button').allInnerTexts(), ['Open on this Mac', 'Show in Finder', 'Delete file'])

  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('people: someone else gets bots of their own on this computer, picked at the top to show them, with a code for their own devices on their profile, and a server nobody else’s bots are on', async () => {
  let win = await launch()
  await showsBot(win, 'Kumi')
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`), fullPage: true })
  const listed = () => JSON.parse(fs.readFileSync(`${tmp}/local-home/people.json`, 'utf8'))
  /** The profile of whoever's bots are shown, once it is theirs. */
  const profile = async (name) => {
    await win.evaluate(() => (location.hash = '/settings/profile'))
    await win.locator('#person', { hasText: name }).waitFor({ timeout: 60_000 })
  }
  // Whose bots and where, as the rail says under the person's mark, and whole where the pointer rests on it: a line each.
  const showing = () => win.locator('.sidebar .switcher-current').getAttribute('title').then((title) => title.replace(' · ', '\n'))
  const mine = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Mine Only', provider: 'mock' })

  // ---- the first person is whoever answered the welcome, and the local environment is theirs; the switcher says so
  await showsBot(win, 'Mine Only')
  assert.match(await showing(), /^Juan Cruz\s+Test Mac$/)
  await profile('Juan Cruz')
  assert.match(await win.locator('#person').innerText(), new RegExp(`Juan Cruz\\s*juan-cruz · bots on this computer · port ${LOCAL_PORT}`))
  assert.equal(await win.locator('#remove-person').count(), 0, 'nobody removes the first person from here')
  // The settings are grouped by whose they are: the person picked (in the rail's switcher, beside them), then this app.
  const groups = () => win.locator('.set-nav-group').evaluateAll((all) => all.map((group) => group.getAttribute('aria-label')))
  assert.deepEqual(await groups(), ['Juan Cruz', 'This app'])

  // ---- someone else: a name is all it takes. Their server starts beside the first person's, and the app shows their bots, on their profile.
  await pick(win, 'Add a person')
  const name = win.locator('input[aria-label="Name of the person to add"]')
  await name.fill('Juan Cruz')
  await win.getByRole('button', { name: 'Add', exact: true }).click()
  await win.locator('.dialog .notice.error', { hasText: 'juan-cruz has bots here already' }).waitFor()
  await name.fill('Ana')
  await win.getByRole('button', { name: 'Add', exact: true }).click()
  await profile('Ana')
  const ana = listed()[1]
  assert.deepEqual([listed().length, ana.name], [2, 'ana'])
  assert.ok(ana.port !== LOCAL_PORT && (await up(ana.port)), 'their server runs on a port of its own')
  assert.ok((await processes()).includes('OpenKumi Server (ana)'), 'in a process of its own inside the app, like the first person’s')
  assert.match(await win.locator('#person').innerText(), new RegExp(`ana · bots on this computer · port ${ana.port}`))
  assert.deepEqual(await groups(), ['Ana', 'This app'])
  assert.deepEqual(await menu().then((m) => m.slice(0, 2)), ['Juan Cruz', '*Ana'])
  // Their server has a first bot of its own, and none of the first person's.
  await win.evaluate(() => (location.hash = '/'))
  await showsBot(win, 'Kumi')
  assert.equal(await win.locator('.sidebar .item', { hasText: 'Mine Only' }).count(), 0)
  assert.match(await showing(), /^Ana\s+Test Mac$/)

  // ---- a code for one of their own devices, made by their server, on their profile
  await profile('Ana')
  await win.getByRole('button', { name: 'Pair a device' }).click()
  const code = await win.locator('.pair-code').innerText()
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/)
  const [address] = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/access')).addresses
  assert.ok(address, 'this test needs the computer to be on a network')
  // The address shown is their server's, and so is what the picture for a phone carries.
  await win.locator('#pair .set-link-row', { hasText: `${address}:${ana.port}` }).waitFor()
  await win.locator('#pair svg.qr').waitFor()
  assert.match(await win.locator('#pair').innerText(), /Whatever is paired with it sees Ana’s bots, and nobody else’s/)
  await shot('people')

  // ---- the code lets a device into their server and no other: this app pairs with it as their own computer would
  const begin = (port) => fetch(`http://127.0.0.1:${port}/api/pair/begin`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nonce: 'ab'.repeat(16) }) }).then((r) => r.status)
  assert.deepEqual([await begin(ana.port), await begin(LOCAL_PORT)], [200, 403], 'the first person’s server made no code')
  await pick(win, 'Connect to another computer')
  await win.fill('input[aria-label="Address of the other computer"]', `${address}:${ana.port}`)
  await win.fill('input[aria-label="Pairing code"]', code)
  await win.click('button:has-text("Pair and add")')
  // Given no name, it is called what the server says it is: whose, and on which computer.
  const theirs = () => win.locator('.set-row', { has: win.locator('h3:has-text("Ana on ")') })
  await theirs().waitFor()
  const elsewhere = (await theirs().locator('h3').innerText()).replace(/\s*Showing now$/, '').trim()
  // Her profile lists it among her devices, and the code is put away.
  await profile('Ana')
  await win.locator('#paired-computers:not(:has-text("No devices are paired"))').waitFor({ timeout: 15_000 })
  await win.locator('.pair-code').waitFor({ state: 'detached' })
  // Picked in the switcher, under that computer's name, her bots are reached over the network, as from her own computer.
  await pick(win, 'Ana', { on: 'Test Mac' })
  await win.evaluate(() => (location.hash = '/'))
  await showsBot(win, 'Kumi')
  // Whose they are is said once: under her name, the computer they are on, as it calls itself.
  const computer = 'Test Mac'
  assert.equal(elsewhere, `Ana on ${computer}`)
  await until(async () => (await showing()) === `Ana\n${computer}`)
  assert.equal(await win.locator('.sidebar .item', { hasText: 'Mine Only' }).count(), 0)
  // Her profile, seen from a device of hers: no renaming or removing her, and her network switch only shown, as a device cannot let others in.
  await profile('Ana')
  assert.match(await win.locator('#person').innerText(), new RegExp(`Bots on ${computer}, which this app is paired with`))
  assert.equal(await win.locator('#lan .switch').count(), 0)
  assert.match(await win.locator('#lan').innerText(), /On\s*$/)
  assert.equal(await win.getByRole('button', { name: 'Rename' }).count() + (await win.locator('#remove-person').count()) + (await win.getByRole('button', { name: 'Pair a device' }).count()), 0)
  // Another computer's mark is drawn from whose bots it holds, as hers are everywhere else.
  await win.locator('.sidebar .switcher-current').click()
  const marks = () => win.locator('.sidebar .switcher-item .avatar').evaluateAll((all) => all.map((mark) => getComputedStyle(mark).backgroundColor))
  await until(async () => {
    const [, here, there] = await marks()
    return here && here === there
  }, 10_000)
  await win.locator('.sidebar .switcher-current').click()
  await win.evaluate(() => (location.hash = '/'))
  // People are looked after at the computer that runs the bots: everyone here is offered whichever shows.
  assert.deepEqual(await switcher(win), ['Test Mac (here) › Juan Cruz', 'Test Mac (here) › Ana', 'Test Mac (here) › Add a person', 'Test Mac › *Ana', 'Connect to another computer'])
  await pick(win, 'Juan Cruz')
  await showsBot(win, 'Mine Only')
  await pick(win, 'Ana', { on: 'here' })
  await until(async () => (await showing()) === 'Ana\nTest Mac')
  await showsBot(win, 'Kumi')

  // ---- everyone's servers stop with the app, and start with it; whoever was picked is shown again
  await app.close()
  await until(async () => !(await up(LOCAL_PORT)) && !(await up(ana.port)), 15_000)
  win = await launch()
  await until(() => up(ana.port))
  await until(async () => (await showing().catch(() => '')) === 'Ana\nTest Mac', 60_000)
  await showsBot(win, 'Kumi')
  assert.equal(await win.locator('.sidebar .item', { hasText: 'Mine Only' }).count(), 0)

  // ---- another name, on their profile: their server is stopped for it, their folder is renamed with them, the app goes on showing them, and what was paired stays paired
  await profile('Ana')
  await win.getByRole('button', { name: 'Rename' }).click()
  await win.fill('input[aria-label="Name of ana"]', 'Anna')
  await win.keyboard.press('Enter')
  await profile('Anna')
  assert.deepEqual([listed().map((p) => p.name), fs.readdirSync(`${tmp}/local-home/people`).sort()], [['juan-cruz', 'anna'], ['anna', 'juan-cruz']])
  assert.ok((await processes()).includes('OpenKumi Server (anna)') && !(await processes()).includes('OpenKumi Server (ana)'))
  assert.match(await showing(), /^Anna\s+Test Mac$/)
  await settings(win)
  await theirs().locator('p:has-text("Connected")').waitFor({ timeout: 30_000 })

  // ---- the first person's own name: the local environment is stopped for it and comes back as theirs
  await pick(win, 'Juan Cruz')
  await profile('Juan Cruz')
  await win.getByRole('button', { name: 'Rename' }).click()
  await win.fill('input[aria-label="Name of juan-cruz"]', 'juan')
  await win.keyboard.press('Enter')
  await until(async () => listed()[0].name === 'juan' && (await up(LOCAL_PORT)), 60_000)
  await profile('Juan')
  await win.evaluate(() => (location.hash = '/'))
  await showsBot(win, 'Mine Only')
  assert.ok(fs.existsSync(`${tmp}/local-home/people/juan/bots/${mine.id}/bot.md`) && !fs.existsSync(`${tmp}/local-home/people/juan-cruz`))

  // ---- removed from their profile: their server stops, they are off the list, what it held is kept, and the app goes back to the first person's bots
  await pick(win, 'Anna', { on: 'here' })
  await profile('Anna')
  await win.locator('#remove-person').getByRole('button', { name: 'Remove' }).click()
  await until(() => listed().length === 1, 30_000)
  await until(async () => !(await up(ana.port)), 15_000)
  assert.deepEqual(listed().map((p) => p.name), ['juan'])
  assert.ok(fs.existsSync(`${tmp}/local-home/people/anna/auth.json`), 'nothing of theirs was deleted')
  await profile('Juan')
  assert.match(await showing(), /^Juan\s+Test Mac$/)
  // The environment that was paired with it is this app's own business, and is taken away here.
  await settings(win)
  await theirs().locator('summary').click()
  await theirs().locator('button:has-text("Remove")').click()
  await theirs().waitFor({ state: 'detached' })
  await ask(LOCAL_PORT, 'local-home', 'DELETE', `/api/bots/${mine.id}`)

  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('files go with a message: picked or taken out in the composer, pictures made smaller, kept by the conversation and copied to the bot\'s inbox; a bot shows its own on its side', async () => {
  const win = await launch()
  await showsBot(win, 'Kumi')
  const bot = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Looker', provider: 'mock' })
  const files = `${dataOf('local-home')}/bots/${bot.id}/workspace/files`
  /** The names of the files waiting to go with a message, out of the bot's sight. */
  const waiting = () => {
    const dir = `${dataOf('local-home')}/bots/${bot.id}/private/attachments/waiting`
    // A folder the server is taking away just as it is listed is not waiting any more.
    const inside = (id) => {
      try {
        return fs.readdirSync(`${dir}/${id}`)
      } catch {
        return []
      }
    }
    return fs.existsSync(dir) ? fs.readdirSync(dir).flatMap(inside).sort() : []
  }
  await win.evaluate((id) => (location.hash = `/${id}`), bot.id)
  await win.locator('.composer .composer-input').waitFor()

  // A picture larger than models see, and a PDF. The attach button is on the left, the model on the right.
  const boxes = await Promise.all(['.composer .attach', '.composer .model-picker'].map((s) => win.locator(s).boundingBox()))
  assert.ok(boxes[0].x < boxes[1].x)
  const wide = (width, height) => {
    const chunk = (type, data) => {
      const body = Buffer.concat([Buffer.from(type), data])
      const crc = Buffer.alloc(4)
      crc.writeUInt32BE(zlib.crc32(body))
      const size = Buffer.alloc(4)
      size.writeUInt32BE(data.length)
      return Buffer.concat([size, body, crc])
    }
    const head = Buffer.alloc(13)
    head.writeUInt32BE(width, 0)
    head.writeUInt32BE(height, 4)
    head.set([8, 2, 0, 0, 0], 8)
    const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0x55)])
    return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(height).fill(row)))), chunk('IEND', Buffer.alloc(0))])
  }
  await win.locator('.composer input[type=file]').setInputFiles([
    { name: 'wide.png', mimeType: 'image/png', buffer: wide(3000, 1500) },
    { name: 'doc.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') },
    { name: 'not this.txt', mimeType: 'text/plain', buffer: Buffer.from('changed my mind') },
  ])
  await win.locator('.tray-item').nth(2).waitFor()
  await until(async () => !(await win.locator('.tray-wait').count()) && waiting().length === 3, 15_000)
  // Each goes up as soon as it is picked, and waits where the bot cannot see it; one taken out is thrown away.
  assert.ok(!fs.existsSync(`${files}/inbox`))
  await win.locator('.tray-item', { hasText: 'not this.txt' }).hover()
  await win.getByRole('button', { name: 'Remove not this.txt' }).click()
  await until(() => waiting().join() === 'doc.pdf,wide.png', 10_000)

  // Sent with words, the bot is shown the picture and told of both.
  await win.locator('.composer .composer-input').fill('look')
  await win.getByRole('button', { name: 'Send' }).click()
  await win.locator('.msg.assistant', { hasText: 'Echo: look [files/inbox/wide.png, files/inbox/doc.pdf; 1 shown]' }).waitFor()
  assert.equal(await win.locator('.tray-item').count(), 0)
  // The bot has its copies in its inbox; the picture went up no larger than models see.
  assert.deepEqual(fs.readdirSync(`${files}/inbox`).sort(), ['doc.pdf', 'wide.png'])
  assert.deepEqual([fs.readFileSync(`${files}/inbox/wide.png`).readUInt32BE(16), fs.readFileSync(`${files}/inbox/wide.png`).readUInt32BE(20)], [2048, 1024])
  // The conversation keeps its own: the bot deleting its copy changes nothing in it.
  fs.rmSync(`${files}/inbox`, { recursive: true })
  // In the conversation the picture is shown, and opens full size; the PDF is a card that opens it over the conversation, to download.
  await win.locator('.said .sent-picture img').waitFor()
  const pdfCard = win.locator('.said .file-card', { hasText: 'doc.pdf' })
  await pdfCard.waitFor()
  assert.match(await pdfCard.locator('.fc-meta').innerText(), /^PDF · /)
  await pdfCard.click()
  await win.locator('.dialog .fv-bar').waitFor()
  await win.locator('.dialog').getByRole('button', { name: 'Download', exact: true }).waitFor()
  await win.keyboard.press('Escape')
  await win.locator('.dialog .fv-bar').waitFor({ state: 'detached' })
  await win.locator('.said .sent-picture').click()
  await win.locator('.picture-full img').waitFor()
  await win.keyboard.press('Escape')
  await win.locator('.picture-full').waitFor({ state: 'detached' })

  // The bot shows its owner files of its own: on its side, where its reply is, without the call listed as a step; the picture opens full size, to download.
  fs.mkdirSync(`${files}/made`, { recursive: true })
  fs.writeFileSync(`${files}/made/poster.png`, wide(40, 60))
  fs.writeFileSync(`${files}/made/plan.pdf`, '%PDF-1.4\n%%EOF\n')
  await win.locator('.composer .composer-input').fill('!tool show_files {"files":["files/made/poster.png","files/made/plan.pdf"]}')
  await win.getByRole('button', { name: 'Send' }).click()
  // Measure the saved reply. Its streaming preview can disappear between the two measurements.
  const answer = win.locator('.msg.assistant[data-item]', { hasText: 'Tool result: Shown files/made/poster.png, files/made/plan.pdf to the user' })
  await answer.waitFor({ timeout: 30_000 })
  const shown = win.locator('.shown')
  await shown.locator('.gallery.lone .gallery-open img').waitFor()
  await shown.locator('.file-card', { hasText: 'plan.pdf' }).waitFor()
  assert.equal(await win.locator('.how').count(), 0)
  assert.ok(Math.abs((await shown.boundingBox()).x - (await answer.boundingBox()).x) < 2, 'on the bot’s side')
  if (process.env.OPENKUMI_TEST_SHOTS) await win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, 'shown-files.png') })
  // They are the conversation's copies: the bot deleting its own changes nothing in it.
  fs.rmSync(`${files}/made`, { recursive: true })
  // Its corner: on a picture this small, the button that downloads it covers the middle.
  await shown.locator('.gallery-open').click({ position: { x: 14, y: 8 } })
  await win.locator('.picture-full img').waitFor()
  await win.getByRole('button', { name: 'Download', exact: true }).waitFor()
  await win.keyboard.press('Escape')
  await win.locator('.picture-full').waitFor({ state: 'detached' })

  // A folder of photos is one gallery: six tiles, the last saying how many more; it goes through them all large, and downloads exactly those into a folder picked.
  fs.mkdirSync(`${files}/class/older`, { recursive: true })
  for (let n = 1; n <= 8; n++) fs.writeFileSync(`${files}/class/IMG_${n}.png`, wide(40 + n, 30))
  fs.writeFileSync(`${files}/class/older/IMG_9.png`, wide(20, 20))
  fs.writeFileSync(`${files}/class/list.md`, 'who is who')
  await win.locator('.composer .composer-input').fill('!tool show_files {"files":["files/class"]}')
  await win.getByRole('button', { name: 'Send' }).click()
  await win.locator('.msg.assistant', { hasText: 'Tool result: Shown files/class/IMG_1.png, files/class/IMG_2.png' }).waitFor({ timeout: 30_000 })
  const gallery = win.locator('.shown .gallery').last()
  assert.equal(await gallery.locator('.gallery-tile').count(), 6)
  assert.equal(await gallery.locator('.gallery-more').textContent(), '+2')
  assert.equal(await gallery.locator('.gallery-words').textContent(), '8 photos')
  await gallery.locator('.gallery-tile img').first().waitFor()
  if (process.env.OPENKUMI_TEST_SHOTS) await win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, 'gallery.png') })
  await gallery.locator('.gallery-open').nth(1).click()
  const viewer = win.locator('.dialog', { has: win.locator('.gallery-full') })
  await viewer.getByText('2 of 8', { exact: true }).waitFor()
  await win.keyboard.press('ArrowRight')
  await viewer.getByText('3 of 8', { exact: true }).waitFor()
  await viewer.getByText('IMG_3.png').waitFor()
  await viewer.getByRole('button', { name: 'Previous' }).click()
  await viewer.getByRole('button', { name: 'Previous' }).click()
  await viewer.getByRole('button', { name: 'Previous' }).click()
  await viewer.getByText('8 of 8', { exact: true }).waitFor()
  await win.keyboard.press('Escape')
  await win.locator('.gallery-full').waitFor({ state: 'detached' })
  const into = fs.mkdtempSync(path.join(tmp, 'downloads-'))
  fs.writeFileSync(path.join(into, 'IMG_1.png'), 'already here')
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
  }, into)
  await gallery.getByRole('button', { name: 'Download 8…' }).click()
  await gallery.locator('.gallery-note', { hasText: `In ${path.basename(into)}` }).waitFor()
  assert.deepEqual(fs.readdirSync(into).sort(), ['IMG_1 2.png', 'IMG_1.png', 'IMG_2.png', 'IMG_3.png', 'IMG_4.png', 'IMG_5.png', 'IMG_6.png', 'IMG_7.png', 'IMG_8.png'], 'the eight, and nothing written over')
  assert.equal(fs.readFileSync(path.join(into, 'IMG_1.png'), 'utf8'), 'already here')
  assert.deepEqual(fs.readFileSync(path.join(into, 'IMG_8.png')), wide(48, 30))
  // The tests after this one know only the bots they made.
  await ask(LOCAL_PORT, 'local-home', 'DELETE', `/api/bots/${bot.id}`)

  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('the app recovers when the server it relies on goes away or shuts it out, and keeps its code from an impostor', async () => {
  const configure = (config) => fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify(config))
  const localOnly = { local: { enabled: true }, environments: [], current: 'local' }

  // Something else has the usual port and says it is OpenKumi. It cannot show that it knows the
  // access code, so the app does not send it the code, and runs its own server beside it.
  const heard = []
  const impostor = http.createServer((req, res) => {
    heard.push(`${req.url} ${req.headers.authorization ?? ''}`)
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ app: 'openkumi', version: '0', authorized: true, home: dataOf('local-home'), proof: 'ff' }))
  })
  await new Promise((resolve) => impostor.listen(LOCAL_PORT, '127.0.0.1', resolve))
  configure(localOnly)
  let win = await launch()
  await showsBot(win, 'Kumi')
  assert.ok((await processes()).includes('OpenKumi Server'))
  assert.ok(heard.length > 0 && !heard.some((line) => line.includes(tokenOf('local-home'))), 'the impostor was asked who it is, and never given the access code')
  await app.close()
  await new Promise((resolve) => impostor.close(resolve))

  // A server the app joined, rather than started, stops: the app starts its own and the window comes back.
  const joined = spawn(process.execPath, [SERVER], { env, stdio: 'ignore' })
  await until(() => up(LOCAL_PORT))
  win = await launch()
  await showsBot(win, 'Kumi')
  assert.ok(!(await processes()).includes('OpenKumi Server'))
  joined.kill()
  await until(async () => (await processes()).includes('OpenKumi Server'), 30_000)
  await showsBot(win, 'Kumi')
  await win.locator('.toast').waitFor({ state: 'detached', timeout: 15_000 })
  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)

  // Another computer stops letting this one in: the window says so, instead of trying for ever.
  fs.mkdirSync(`${tmp}/far-home`, { recursive: true })
  const far = spawn(process.execPath, [SERVER], { env: { ...process.env, OPENKUMI_HOME: `${tmp}/far-home`, OPENKUMI_PORT: String(REMOTE_PORT), OPENKUMI_MOCK: '1' }, stdio: 'ignore' })
  try {
    await until(() => up(REMOTE_PORT))
    const given = await pairWith(REMOTE_PORT, 'far-home')
    configure({ local: { enabled: false }, environments: [{ id: 'remote-far', name: 'Far Mac', url: `http://127.0.0.1:${REMOTE_PORT}`, token: given.key, enabled: true }], current: 'remote-far' })
    win = await launch()
    await showsBot(win, 'Kumi')
    await ask(REMOTE_PORT, 'far-home', 'DELETE', `/api/computers/${given.id}`)
    await win.locator('.gate-head p', { hasText: 'Far Mac no longer lets this computer in.' }).waitFor({ timeout: 20_000 })
    // The list of environments is right there, to add it again with its new link.
    await win.locator('.gate .set-row', { hasText: 'Far Mac' }).waitFor()
    await app.close()
  } finally {
    far.kill()
  }
})

test('an environment has several addresses: one where something else answers is never sent the key, the next is used, and the app moves back when the first returns', async () => {
  reachable('many-home')
  const far = spawn(process.execPath, [SERVER], { env: { ...process.env, OPENKUMI_HOME: `${tmp}/many-home`, OPENKUMI_PORT: String(REMOTE_PORT), OPENKUMI_MOCK: '1', OPENKUMI_TAILSCALE_BIN: env.OPENKUMI_TAILSCALE_BIN }, stdio: 'ignore' })
  /** Listens on a port of its own on this computer; `handle` answers what arrives there. */
  const listen = async (server, port = 0) => (await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve)), `http://127.0.0.1:${server.address().port}`)
  // What anything that is not the server was sent: none of it may be the key.
  const heard = []
  const answering = (says) => http.createServer((req, res) => (heard.push(`${req.url} ${JSON.stringify(req.headers)}`), res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(says))))
  // A way to the server that can be cut and put back: a relay on a port of its own.
  const ways = new Set()
  const relay = () =>
    net.createServer((socket) => {
      const onward = net.connect(REMOTE_PORT, '127.0.0.1')
      ways.add(socket).add(onward)
      socket.pipe(onward).pipe(socket)
      socket.on('error', () => onward.destroy())
      onward.on('error', () => socket.destroy())
    })
  const servers = []
  try {
    await until(() => up(REMOTE_PORT))
    await ask(REMOTE_PORT, 'many-home', 'POST', '/api/bots', { name: 'Many Helper', provider: 'mock' })
    const given = await pairWith(REMOTE_PORT, 'many-home')
    // Something that says it is that server, and that it knows this computer, but cannot show it.
    const pretender = answering({ app: 'openkumi', version: '0.1.0', id: given.server, device: { known: true, proof: 'ab'.repeat(32) } })
    // Another OpenKumi server, which has never heard of this computer.
    const another = answering({ app: 'openkumi', version: '0.1.0', id: 's_another', device: { known: false } })
    let through = relay()
    servers.push(pretender, another)
    const [pretending, elsewhere, relayed] = [await listen(pretender), await listen(another), await listen(through)]
    const direct = `http://127.0.0.1:${REMOTE_PORT}`
    fs.writeFileSync(
      `${tmp}/app/desktop.json`,
      JSON.stringify({ local: { enabled: false }, environments: [{ id: 'remote-many', name: 'Many Mac', addresses: [{ url: pretending }, { url: relayed }, { url: direct }], token: given.key, enabled: true, serverId: given.server }], current: 'remote-many' }),
    )

    const win = await launch()
    await showsBot(win, 'Many Helper')
    await settings(win)
    const row = win.locator('.set-row', { has: win.locator('h3:has-text("Many Mac")') })
    const address = (url) => row.locator('.set-link-row', { has: win.locator(`code:text-is("${url.replace('http://', '')}")`) })
    await row.locator('button', { hasText: /\d+ addresses/ }).click()
    // The first address answered, but could not show it was the server: the second one is used.
    await address(relayed).locator('text=In use').waitFor()
    await address(pretending).locator('text=Something else answers').waitFor()
    assert.ok(heard.length > 0 && !heard.some((line) => line.includes(given.key)), 'what answered at the first address was asked who it is, and never given the key')

    // Connected, it learns the server's other addresses on the local network, and keeps them. Never
    // Tailscale ones, though the server is on a tailnet: away from home only https is used.
    const saved = () => JSON.parse(fs.readFileSync(`${tmp}/app/desktop.json`, 'utf8')).environments[0].addresses
    const homeIp = Object.values(os.networkInterfaces())
      .flat()
      .find((i) => i?.family === 'IPv4' && !i.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address))?.address
    if (homeIp) {
      await until(() => saved().some((a) => a.url === `http://${homeIp}:${REMOTE_PORT}` && a.found))
      await address(`http://${homeIp}:${REMOTE_PORT}`).locator('text=reported by it').waitFor()
    } else await new Promise((resolve) => setTimeout(resolve, 2000))
    assert.ok(!saved().some((a) => /ts\.net|\/\/100\./.test(a.url)), saved().map((a) => a.url).join(' '))
    assert.deepEqual(saved().filter((a) => !a.found), [{ url: pretending }, { url: relayed }, { url: direct }], 'the ones put in by hand stay as they were')

    // The way in use is cut: the app goes on through the next address that shows it is the server.
    through.close()
    ways.forEach((socket) => socket.destroy())
    await address(direct).locator('text=In use').waitFor({ timeout: 20_000 })
    await showsBot(win, 'Many Helper')
    // It comes back: on the next look (here, the network coming back), the app moves back to it.
    through = relay()
    await listen(through, Number(new URL(relayed).port))
    await win.evaluate(() => dispatchEvent(new Event('online')))
    await address(relayed).locator('text=In use').waitFor({ timeout: 20_000 })

    // The menu also leads there: with the list closed, Add address… opens it with the cursor in the field.
    const typed = win.locator('input[aria-label="Another address for Many Mac"]')
    await row.locator('button', { hasText: /\d+ addresses/ }).click()
    await typed.waitFor({ state: 'detached' })
    await row.locator('summary[aria-label="More for Many Mac"]').click()
    await row.locator('.set-menu-items button', { hasText: 'Add address…' }).click()
    await until(() => typed.evaluate((input) => input === document.activeElement).catch(() => false))
    assert.equal(await row.locator('details.set-menu').getAttribute('open'), null, 'the menu closes')
    const addButton = row.locator('.set-addresses button', { hasText: 'Add address' })

    // Adding an address: another server answers there, so it is not added, and is not sent the key.
    await typed.fill(elsewhere.replace('http://', ''))
    await addButton.click()
    await win.waitForSelector(`.notice.error:has-text("Something else answers at ${elsewhere.replace('http://', '')}, not Many Mac")`)
    // Where nothing answers yet, it is added, and only ever sent the key once it shows it is the server.
    await typed.fill('127.0.0.1:1')
    await addButton.click()
    await row.locator('text=Added. Nothing answers there right now').waitFor()
    await address('http://127.0.0.1:1').waitFor()
    await address('http://127.0.0.1:1').locator('button:has-text("Remove")').click()
    await address('http://127.0.0.1:1').waitFor({ state: 'detached' })
    assert.ok(!saved().some((a) => a.url === 'http://127.0.0.1:1'))
    // Enter pressed again while the address is still being asked does not keep it twice. What
    // answers there holds the questions until two have come, then says it is not OpenKumi to both.
    const held = []
    let asked = 0
    const holding = http.createServer((req, res) => {
      held.push(res)
      if (++asked >= 2) held.splice(0).forEach((r) => r.writeHead(200, { 'Content-Type': 'application/json' }).end('{}'))
    })
    servers.push(holding)
    const quiet = await listen(holding)
    await typed.fill(quiet.replace('http://', ''))
    await typed.press('Enter')
    await typed.press('Enter')
    await row.locator('text=Added. Nothing answers there right now').waitFor()
    // Both were answered at the same moment: the second is saved by now, if it was going to be.
    await until(() => saved().some((a) => a.url === quiet))
    await new Promise((resolve) => setTimeout(resolve, 500))
    assert.equal(saved().filter((a) => a.url === quiet).length, 1, 'kept once')
    await address(quiet).locator('button:has-text("Remove")').click()
    await address(quiet).waitFor({ state: 'detached' })
    assert.ok(!heard.some((line) => line.includes(given.key)), 'nothing but the server was ever sent the key')
    through.close()
    ways.forEach((socket) => socket.destroy())
    await app.close()
  } finally {
    servers.forEach((server) => server.close())
    far.kill()
  }
})

test('superpowers: browse them, open one, activate it for one bot here or in the bot\'s settings, and sign the bot in', async () => {
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  // Notion and Linear are reached at a stand-in that asks for a sign-in the way they do, and approves it at once.
  const service = await startOAuthServer()
  // And a home of the owner's own, which registers nobody, as Home Assistant does not.
  const home = await startOAuthServer({ indieAuth: true, paths: ['/api/mcp/assist'] })
  try {
    const pointAt = (id, url) => {
      const file = `${tmp}/superpowers/${id}/superpower.json`
      const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
      fs.writeFileSync(file, JSON.stringify({ ...manifest, mcp: { ...manifest.mcp, url } }))
    }
    for (const id of ['notion', 'linear']) pointAt(id, service.url)
    const win = await launch()
    await showsBot(win, 'Kumi')
    win.on('dialog', (dialog) => dialog.accept())
    await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Second bot', provider: 'mock' })
    const powersOf = async () => Object.fromEntries((await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).bots.map((b) => [b.name, b.superpowers]))

    // The catalog: every superpower with what it is for, in the sidebar where skills, connections and plugins used to be,
    // grouped by what it is for (the same one in each group it belongs to), and searched or narrowed to a group.
    await win.evaluate(() => (location.hash = '/settings/superpowers'))
    await win.locator('.power-card').first().waitFor()
    const cards = () => win.locator('.power-card h3').allInnerTexts()
    assert.deepEqual(await win.locator('.set-section h2').allInnerTexts(), ['Productivity', 'Work', 'Creative', 'Marketing', 'Travel', 'Everyday', 'Home', 'Fun'])
    const group = (name) => win.locator('.set-section', { has: win.locator('h2', { hasText: name }) }).locator('.power-card h3').allInnerTexts()
    assert.deepEqual(await group('Fun'), ['Game night'])
    assert.deepEqual(await group('Home'), ['Home Assistant', 'Homey'])
    assert.deepEqual(await group('Work'), [
      'Apify', 'Apollo.io', 'Atlassian', 'Attio', 'Calendly', 'ClickUp', 'Cloudflare', 'Cloudinary', 'Competitors', 'Email', 'Fathom', 'folk', 'Gmail', 'Google Search Console', 'Granola',
      'Help Scout', 'iCloud Mail', 'Intercom', 'Jotform', 'Linear', 'Miro', 'Netlify', 'Notion', 'Otter.ai', 'PandaDoc', 'Plaud', 'PostHog', 'Sentry', 'Shell', 'Sunsama', 'Supabase',
      'Superhuman Mail', 'T3 Code', 'tl;dv', 'TranscriptAPI', 'Trello', 'Typeform', 'You.com', 'Zapier',
    ])
    assert.deepEqual(await group('Travel'), ['Exchange rates', 'Holidays', 'Weather'])
    assert.equal((await cards()).filter((name) => name === 'Notion').length, 2, 'in Productivity and in Work')
    const nav = await win.locator('.set-nav').innerText()
    assert.match(nav, /Superpowers/)
    assert.doesNotMatch(nav, /Skills|Connections|Plugins/)
    const search = win.getByRole('textbox', { name: 'Search superpowers' })
    // A word found only in what one of them can do.
    await search.fill('frost')
    await until(async () => (await cards()).join() === 'Weather')
    await search.fill('notion')
    await until(async () => (await cards()).join() === 'Notion')
    await search.fill('')
    await win.locator('.catalog-chips button', { hasText: 'Marketing' }).click()
    await until(async () => (await win.locator('.set-section h2').allInnerTexts()).join() === 'Marketing')
    assert.ok((await cards()).includes('SEO & AI search'))
    await win.locator('.catalog-chips button', { hasText: 'All' }).click()
    await win.locator('.power-card', { hasText: 'Notion' }).first().waitFor()

    // Its own page says what it does and what it gives a bot, and each bot has a button to activate it.
    await win.locator('.power-card', { hasText: 'Notion' }).first().click()
    await win.locator('.power-head h1', { hasText: 'Notion' }).waitFor()
    assert.match(await win.locator('.power-about').innerText(), /Lets a bot work in your Notion workspace/)
    assert.deepEqual(await win.locator('.set-section h2').allInnerTexts(), ['What a bot can do with it', 'Your bots', 'What it gives a bot'])
    const gives = win.locator('.set-section', { hasText: 'What it gives a bot' })
    assert.match(await gives.innerText(), /Skill[\s\S]*1 file[\s\S]*Tools from Notion on this computer/)
    // What it teaches a bot can be read here, formatted or as written, and not changed.
    await gives.getByRole('button', { name: 'Read the files' }).click()
    assert.deepEqual(await gives.locator('.skill-files .file-row').allInnerTexts(), ['instructions.md'])
    await gives.locator('.skill-text', { hasText: 'Use the tools whose names start with' }).waitFor()
    await gives.getByRole('button', { name: 'Source' }).click()
    assert.match(await gives.locator('.skill-source').innerText(), /^# Notion\n/)
    assert.equal(await gives.locator('textarea, [contenteditable]').count(), 0)
    await gives.getByRole('button', { name: 'Hide files' }).click()
    const row = win.locator('.set-row', { hasText: 'Second bot' })
    assert.match(await row.innerText(), /Not active/)

    // Activating asks how the bot should sign in; it is active only once it has. With the browser on
    // this computer, the page opens there, and the service sends that browser back to the app.
    await app.evaluate(({ shell }) => {
      globalThis.opened = []
      shell.openExternal = async (url) => void globalThis.opened.push(url)
    })
    await win.getByRole('button', { name: 'Activate superpower: Notion for Second bot' }).click()
    const popup = win.locator('.dialog', { hasText: 'Activate Notion for Second bot' })
    await popup.getByRole('button', { name: /Sign in with your browser/ }).click()
    await popup.locator('p', { hasText: 'Finish signing in to Notion in your browser' }).waitFor()
    await until(() => app.evaluate(() => globalThis.opened.length > 0))
    const [page] = await app.evaluate(() => globalThis.opened)
    assert.deepEqual((await powersOf())['Second bot'], [], 'not active before the sign-in is done')
    const back = (await fetch(page, { redirect: 'manual' })).headers.get('location')
    await app.evaluate(({ app }, url) => app.emit('open-url', { preventDefault() {} }, url), back)
    await finishes(popup, 'Notion is active for Second bot.')
    await popup.getByRole('button', { name: 'Done' }).click()
    await row.locator('p', { hasText: 'Signed in · 1 tool' }).waitFor({ timeout: 30_000 })
    assert.deepEqual(await powersOf(), { Kumi: [], 'Second bot': ['notion'] }, 'only that bot gets it')

    // The bot's own settings have the same catalog, where what it has stands out in its groups. A superpower opened from
    // there is about that bot alone: its buttons are by the name, and no other bot is asked about.
    // Signing in inside the bot's browser shows that browser in the popup; the stand-in approves at once.
    const second = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).bots.find((b) => b.name === 'Second bot')
    await win.evaluate((id) => (location.hash = `/settings/bots/${id}/superpowers`), second.id)
    await win.locator('.tabbar a[aria-selected="true"]', { hasText: 'Superpowers' }).waitFor()
    assert.equal(await win.locator('.tabbar a', { hasText: 'Superpowers' }).locator('.count').innerText(), '1')
    const mine = win.locator('.power-card.on')
    assert.deepEqual(await mine.locator('h3').allInnerTexts(), ['Notion', 'Notion'], 'in each of its groups')
    await mine.first().locator('.pill', { hasText: 'Active' }).waitFor()
    assert.deepEqual(await win.locator('.set-section h2').allInnerTexts(), ['Productivity', 'Work', 'Creative', 'Marketing', 'Travel', 'Everyday', 'Home', 'Fun'])
    await win.locator('.power-card', { hasText: 'Linear' }).click()
    await win.locator('.power-head h1', { hasText: 'Linear' }).waitFor()
    assert.equal(await win.evaluate(() => location.hash), `#/settings/bots/${second.id}/superpowers/linear`)
    assert.match(await win.locator('.crumbs').innerText(), /Bots[\s\S]*Second bot[\s\S]*Linear/)
    assert.deepEqual(await win.locator('.set-section h2').allInnerTexts(), ['What a bot can do with it', 'What it gives a bot'])
    await win.locator('.power-head .power-standing', { hasText: 'Not active for Second bot' }).waitFor()
    await win.locator('.power-head').getByRole('button', { name: 'Activate superpower: Linear for Second bot' }).click()
    const again = win.locator('.dialog', { hasText: 'Activate Linear for Second bot' })
    await again.getByRole('button', { name: /Sign in inside Second bot’s browser/ }).click()
    await finishes(again, 'Linear is active for Second bot.')
    await again.getByRole('button', { name: 'Done' }).click()
    assert.deepEqual((await powersOf())['Second bot'], ['linear', 'notion'])
    await win.locator('.power-head .power-standing', { hasText: 'Signed in' }).waitFor({ timeout: 30_000 })
    // Notion is signed in, so deactivating it asks first (the test answers yes) and forgets the sign-in.
    await win.locator('.crumbs a', { hasText: 'Second bot' }).click()
    await mine.filter({ hasText: 'Linear' }).waitFor()
    await mine.filter({ hasText: 'Notion' }).first().click()
    await win.locator('.power-head').getByRole('button', { name: 'Deactivate superpower: Notion for Second bot' }).click()
    await until(async () => (await powersOf())['Second bot'].join() === 'linear')

    // Home Assistant is the owner's own, so activating it asks where it is first, and says what is wrong with an address
    // it cannot use. The bot then signs in there, inside its own browser, and its page shows the address, which can be changed.
    await win.evaluate((id) => (location.hash = `/settings/bots/${id}/superpowers/home-assistant`), second.id)
    await win.locator('.power-head h1', { hasText: 'Home Assistant' }).waitFor()
    await win.locator('.set-row h3', { hasText: 'Tools from your Home Assistant' }).waitFor()
    await win.locator('.power-head').getByRole('button', { name: 'Activate superpower: Home Assistant for Second bot' }).click()
    const house = win.locator('.dialog', { hasText: 'Activate Home Assistant for Second bot' })
    const where = house.getByRole('textbox', { name: 'Where is your Home Assistant?' })
    assert.equal(await where.getAttribute('placeholder'), 'http://192.168.1.20:8123')
    assert.deepEqual(await house.locator('.sign-in-choices button strong').allInnerTexts(), ['Sign in inside Second bot’s browser'], 'the only way')
    await house.getByRole('button', { name: /Sign in inside Second bot’s browser/ }).click()
    await house.locator('.notice.error', { hasText: 'Enter the address first, like http://192.168.1.20:8123.' }).waitFor()
    await where.fill(`http://localhost:${new URL(home.url).port}`)
    await where.press('Enter')
    await house.locator('.notice.error', { hasText: `Right now localhost is at http://127.0.0.1:${new URL(home.url).port}.` }).waitFor()
    await where.fill(new URL(home.url).host)
    await where.press('Enter')
    await finishes(house, 'Home Assistant is active for Second bot.')
    await house.getByRole('button', { name: 'Done' }).click()
    await win.locator('.power-head .power-standing', { hasText: `Signed in · 1 tool · at ${new URL(home.url).host}` }).waitFor({ timeout: 30_000 })
    assert.equal(home.seen.authorize.client_id, `http://localhost:${LOCAL_PORT}/`)
    await win.locator('.power-head').getByRole('button', { name: 'Change address: Home Assistant for Second bot' }).click()
    const change = win.locator('.dialog', { hasText: 'Change the address of Home Assistant for Second bot' })
    assert.equal(await change.getByRole('textbox', { name: 'Where is your Home Assistant?' }).inputValue(), new URL(home.url).origin, 'starting from the one it has')
    await change.getByRole('button', { name: 'Close' }).click()
    assert.deepEqual((await powersOf())['Second bot'], ['home-assistant', 'linear'])

    // T3 Code is found on this computer, so there is no address to give; its page asks for a pairing code the owner
    // makes first, and the popup says where, before the sign-in starts.
    await win.evaluate((id) => (location.hash = `/settings/bots/${id}/superpowers/t3-code`), second.id)
    await win.locator('.power-head h1', { hasText: 'T3 Code' }).waitFor()
    await win.locator('.power-head').getByRole('button', { name: 'Activate superpower: T3 Code for Second bot' }).click()
    const t3 = win.locator('.dialog', { hasText: 'Activate T3 Code for Second bot' })
    const steps = t3.getByRole('list', { name: 'How to sign Second bot in to T3 Code' })
    assert.match(await steps.innerText(), /Second bot finds it there by itself[\s\S]*Create link under Authorized clients[\s\S]*in Second bot’s browser, paste that code/)
    assert.equal(await t3.getByRole('textbox').count(), 0, 'no address to give')
    await t3.getByRole('button', { name: 'Close' }).click()
    assert.deepEqual((await powersOf())['Second bot'], ['home-assistant', 'linear'], 'nothing was started')

    // The list shows where each one is active.
    await win.evaluate(() => (location.hash = '/settings/superpowers'))
    await win.locator('.power-card.on', { hasText: 'Linear' }).locator('.pill', { hasText: 'Active for 1 of 2 bots' }).waitFor()
    await win.locator('.power-card', { hasText: 'Notion' }).locator('.pill').first().waitFor({ state: 'detached' })

    // Beside the groups, Active lists only the active ones, once each, and the search then looks among them alone.
    const chip = (name) => win.locator('.catalog-chips button', { hasText: name })
    assert.equal(await chip('All').getAttribute('aria-pressed'), 'true', 'the catalog opens on All')
    const [all, on, first] = await win.locator('.catalog-chips button').evaluateAll((chips) => chips.slice(0, 3).map((b) => b.innerText.replace(/\s+/g, ' ').trim()))
    assert.match(all, /^All \d+$/)
    assert.equal(on, 'Active 2', 'right after All')
    assert.match(first, /^Productivity \d+$/)
    await chip('Active').click()
    await until(async () => (await win.locator('.set-section h2').allInnerTexts()).join() === 'Active for your bots')
    assert.deepEqual(await cards(), ['Home Assistant', 'Linear'])
    await search.fill('home')
    await until(async () => (await cards()).join() === 'Home Assistant')
    assert.equal(await search.getAttribute('placeholder'), 'Search 2 active superpowers')
    await search.fill('notion')
    await win.locator('.set-intro', { hasText: 'No superpowers match “notion” in Active.' }).waitFor()
    await search.fill('')
    await chip('All').click()
    await until(async () => (await win.locator('.set-section h2').allInnerTexts()).length === 8)
    // In a bot's settings it is about that bot, and a bot with none has no Active.
    await win.evaluate((id) => (location.hash = `/settings/bots/${id}/superpowers`), second.id)
    await chip('Active').click()
    await until(async () => (await win.locator('.set-section h2').allInnerTexts()).join() === 'Active for Second bot')
    assert.deepEqual(await cards(), ['Home Assistant', 'Linear'])
    const kumi = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).bots.find((b) => b.name === 'Kumi')
    await win.evaluate((id) => (location.hash = `/settings/bots/${id}/superpowers`), kumi.id)
    await win.locator('.crumbs', { hasText: 'Kumi' }).waitFor()
    await until(async () => (await win.locator('.set-section h2').allInnerTexts()).length === 8)
    assert.equal(await chip('Active').count(), 0)

  } finally {
    await app?.close().catch(() => {})
    await service.close()
    await home.close()
  }
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('Canva: it refuses the app’s own way back, but signs in with this computer’s browser, which comes back to where the app waits', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  // Canva's own folder, at a stand-in that turns away a way back that is not https or http on this computer, as Canva does.
  const canva = await startOAuthServer({ webReturnsOnly: true })
  const file = `${tmp}/superpowers/canva/superpower.json`
  const shipped = fs.readFileSync(file, 'utf8')
  const manifest = JSON.parse(shipped)
  fs.writeFileSync(file, JSON.stringify({ ...manifest, mcp: { ...manifest.mcp, url: canva.url } }))
  try {
    const win = await launch()
    await showsBot(win, 'Kumi')
    win.on('dialog', (dialog) => dialog.accept())
    const state = () => ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')
    const bot = (await state()).bots.find((b) => b.name === 'Kumi')
    await app.evaluate(({ shell }) => {
      globalThis.opened = []
      shell.openExternal = async (url) => void globalThis.opened.push(url)
    })

    // Both ways are offered, the owner's own browser first.
    await win.evaluate((id) => (location.hash = `/settings/bots/${id}/superpowers/canva`), bot.id)
    await win.locator('.power-head h1', { hasText: 'Canva' }).waitFor()
    await win.locator('.power-head').getByRole('button', { name: 'Activate superpower: Canva for Kumi' }).click()
    const popup = win.locator('.dialog', { hasText: 'Activate Canva for Kumi' })
    assert.deepEqual(await popup.locator('.sign-in-choices button strong').allInnerTexts(), ['Sign in with your browser', 'Sign in inside Kumi’s browser'])
    await popup.getByRole('button', { name: /Sign in with your browser/ }).click()
    await popup.locator('p', { hasText: 'Finish signing in to Canva in your browser' }).waitFor()
    await until(() => app.evaluate(() => globalThis.opened.length > 0))
    const page = new URL((await app.evaluate(() => globalThis.opened))[0])
    assert.equal(page.origin, new URL(canva.url).origin)

    // The service sends the browser back to a port of this computer, where the app waits; it was registered for that and the bot's.
    const waitsAt = page.searchParams.get('redirect_uri')
    assert.match(waitsAt, /^http:\/\/127\.0\.0\.1:\d+\/$/)
    assert.deepEqual(canva.seen.redirectUris, [`http://localhost:${LOCAL_PORT}/api/superpowers/callback`, waitsAt])
    assert.deepEqual((await state()).bots.find((b) => b.id === bot.id).superpowers, [], 'not active before the browser is back')
    const back = (await fetch(page, { redirect: 'manual' })).headers.get('location')
    assert.ok(back.startsWith(`${waitsAt}?`), back)
    assert.match(await (await fetch(back)).text(), /Back to OpenKumi/, 'the person is told, in their browser, where to carry on')
    await finishes(popup, 'Canva is active for Kumi.')
    assert.deepEqual((await state()).bots.find((b) => b.id === bot.id).superpowers, ['canva'])
    await popup.getByRole('button', { name: 'Done' }).click()
    await win.locator('.power-head .power-standing', { hasText: 'Signed in' }).waitFor({ timeout: 30_000 })
    await ask(LOCAL_PORT, 'local-home', 'PUT', `/api/bots/${bot.id}/superpowers/canva`, { on: false })
  } finally {
    fs.writeFileSync(file, shipped)
    await app?.close().catch(() => {})
    await canva.close()
  }
})

test('Gmail: one button signs a bot in with Google in this computer’s browser, which comes back to the app; Google’s own questions are answered here, and its choices are on the card', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  // A stand-in for Google, and the client every copy of OpenKumi signs in with there.
  const google = await startGoogle()
  const HOUR = 3_600_000
  const mail = (id, sender, subject, labelIds, ago) => ({ id, messages: [{ id: `m-${id}`, threadId: id, sender, addressDisplayNames: [{ displayName: 'School office', emailAddress: sender }], toRecipients: [google.state.account], subject, snippet: 'The class goes to the museum on Friday.', plaintextBody: 'The class goes to the museum on Friday.', labelIds, date: new Date(Date.now() - ago).toISOString() }] })
  google.state.mail = [mail('t1', 'office@school.example', 'Trip on Friday', ['INBOX', 'UNREAD', 'CATEGORY_PERSONAL'], HOUR), mail('t2', 'anna@example.com', 'Dinner on Saturday?', ['INBOX', 'CATEGORY_PERSONAL'], 2 * HOUR)]
  fs.writeFileSync(`${tmp}/google-client.json`, JSON.stringify({ installed: { client_id: google.client.id, client_secret: google.client.secret } }))
  Object.assign(env, { OPENKUMI_FAKE_GOOGLE: google.url, OPENKUMI_GOOGLE_CLIENT: `${tmp}/google-client.json` })
  try {
    const win = await launch()
    const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`), fullPage: true })
    await showsBot(win, 'Kumi')
    win.on('dialog', (dialog) => dialog.accept())
    assert.equal(await win.evaluate(() => window.openkumiDesktop.initial.listensForSignIns), true)
    const state = () => ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')
    const bot = (await state()).bots.find((b) => b.name === 'Kumi')
    await app.evaluate(({ shell }) => {
      globalThis.opened = []
      shell.openExternal = async (url) => void globalThis.opened.push(url)
    })

    // One button, no choice of browser and nothing to fill in: the page opens in this computer's own browser.
    await win.evaluate((id) => (location.hash = `/settings/bots/${id}/superpowers/gmail`), bot.id)
    await win.locator('.power-head h1', { hasText: 'Gmail' }).waitFor()
    await win.locator('.power-head').getByRole('button', { name: 'Activate superpower: Gmail for Kumi' }).click()
    const popup = win.locator('.dialog', { hasText: 'Activate Gmail for Kumi' })
    assert.deepEqual(await popup.locator('.sign-in-choices button strong').allInnerTexts(), ['Sign in with Google'])
    await shot('gmail-1-activate')
    await popup.getByRole('button', { name: /Sign in with Google/ }).click()
    await popup.locator('p', { hasText: 'Finish signing in with Google in your browser' }).waitFor()
    await until(() => app.evaluate(() => globalThis.opened.length > 0))
    const page = new URL((await app.evaluate(() => globalThis.opened))[0])
    assert.equal(page.origin, google.url)
    // Google sends the browser back to this computer itself, where the app waits: on this computer alone, at a port of its own.
    const waitsAt = page.searchParams.get('redirect_uri')
    assert.match(waitsAt, /^http:\/\/127\.0\.0\.1:\d+\/$/)
    // Anything on this computer can knock there: only the way back of the sign-in that was started is taken, and only once.
    // The rest is turned away at the door, and the popup goes on waiting.
    assert.equal((await fetch(`${waitsAt}elsewhere?state=${page.searchParams.get('state')}&code=y`)).status, 404)
    assert.equal((await fetch(waitsAt)).status, 404)
    assert.equal((await fetch(`${waitsAt}?state=not-the-one&code=whatever`)).status, 404)
    assert.equal((await fetch(`http://127.0.0.1:${new URL(waitsAt).port}//[`).catch(() => ({ status: 404 }))).status, 404, 'nor does something that is no address at all upset it')
    await new Promise((r) => setTimeout(r, 300))
    await popup.locator('p', { hasText: 'Finish signing in with Google in your browser' }).waitFor()
    assert.equal(await popup.locator('.notice.error').count(), 0)
    assert.deepEqual((await state()).bots.find((b) => b.id === bot.id).superpowers, [])

    const scopes = page.searchParams.get('scope').split(' ').filter((scope) => scope.startsWith('https'))
    const way = `${waitsAt}?state=${page.searchParams.get('state')}&code=${encodeURIComponent(`good:${scopes.join(' ')}`)}`
    const back = await fetch(way)
    assert.match(await back.text(), /Back to OpenKumi[\s\S]*OpenKumi finishes signing in/, 'the person is told, in their browser, where to carry on')
    assert.equal((await fetch(way)).status, 404, 'a way back is taken once')

    // Signed in, the owner picks what happens to a mail the bot writes, and only then is it active.
    await popup.locator('.activate-done', { hasText: 'Signed in as owner@gmail.com.' }).waitFor()
    assert.deepEqual((await popup.locator('.power-choice strong').allInnerTexts()).map((name) => name.replace(/\s*Default$/, '')), ['Drafts only', 'Ask me each time', 'Send on its own'])
    assert.match(await popup.locator('.power-choice.on strong').innerText(), /^Ask me each time/)
    assert.deepEqual((await state()).bots.find((b) => b.id === bot.id).superpowers, [], 'not active before the owner says so')
    await shot('gmail-2-pick')
    await popup.getByRole('button', { name: 'Activate superpower' }).click()

    // Then Google's own questions about reading, in Google's words and with Google's choices, one after the other.
    await popup.locator('.activate-done', { hasText: 'Gmail is active for Kumi.' }).waitFor()
    const question = popup.locator('.questions.approval')
    await question.locator('.question-text', { hasText: 'Allow this app to use search_threads?' }).waitFor()
    assert.match(await question.locator('.eyebrow').innerText(), /Google asks · Gmail/i)
    assert.match(await question.locator('.service-says').innerText(), /permission to read 2 external items: "Trip on Friday", "Dinner on Saturday\?"/)
    assert.deepEqual(await question.locator('.questions-foot button').allInnerTexts(), ["Don't allow", 'Allow once', 'Always allow this tool'])
    assert.match(await question.locator('.questions-foot button.primary').innerText(), /Always allow this tool/)
    await shot('gmail-3-google-asks')
    await question.getByRole('button', { name: 'Always allow this tool' }).click()
    await question.locator('.question-text', { hasText: 'Allow this app to use get_thread?' }).waitFor()
    await question.getByRole('button', { name: 'Always allow this tool' }).click()
    await popup.locator('.activate-done', { hasText: 'Google has nothing more to ask about reading.' }).waitFor()
    await popup.getByRole('button', { name: 'Done' }).click()
    assert.deepEqual([...google.state.allowed.tools].sort(), ['get_thread', 'search_threads'])

    // Its page: the same settings as iCloud Mail, labels where that has folders, until when Google's yes holds, and what can never be the bot's alone.
    assert.deepEqual(await win.locator('.set-section h2').allInnerTexts(), ['Sending', 'Reading', 'Tidying', 'Sign-in', 'What a bot can do with it', 'What it gives a bot'])
    const row = (name) => win.locator('.set-row', { has: win.locator('h3', { hasText: name }) })
    await row('Mail from other people').locator('.pill.good', { hasText: /^Allowed until .*\d/ }).waitFor()
    assert.deepEqual(await row('Labels it reads').locator('.power-chip.on').allInnerTexts(), ['Inbox', 'Starred', 'Important', 'Sent', 'Primary', 'Updates', 'Forums', 'Receipts'])
    assert.equal(await row('Attachments').count(), 0)
    assert.equal(await row('Send as').count(), 0)
    assert.equal(await row('Move to Trash').getByRole('button', { name: 'On its own' }).isDisabled(), true)
    assert.equal(await row('Label, archive, mark read').getByRole('button', { name: 'On its own' }).isDisabled(), false)
    await row('Google Account').locator('p', { hasText: 'owner@gmail.com' }).waitFor()
    await row('Add my Gmail signature').locator('.switch').click()
    await until(async () => (await ask(LOCAL_PORT, 'local-home', 'GET', `/api/bots/${bot.id}/superpowers/gmail/settings`)).settings.ownSignature === true)
    // The line at the end of mail is one setting for every bot and mailbox: the page says what it is, and where it is set.
    assert.match(await row('The line it ends with').locator('p').innerText(), /^“Sent with OpenKumi, my AI assistant”, for every bot and mailbox, as set in Settings › General\.$/)
    await shot('gmail-4-settings')
    const signsMail = async () => (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).settings.mailSignature
    assert.equal(await signsMail(), null, 'never switched, which is on')
    await row('The line it ends with').getByRole('button', { name: 'Change' }).click()
    const mailLine = win.locator('#mail-signature')
    await mailLine.waitFor()
    assert.match(await mailLine.locator('p').innerText(), /^Mail your bots write ends with “Sent with OpenKumi, my AI assistant”/)
    await shot('gmail-4b-mail-line')
    await mailLine.getByRole('switch', { name: 'End mail with “Sent with OpenKumi”' }).click()
    await until(async () => (await signsMail()) === false)
    await mailLine.locator('p', { hasText: 'Mail your bots write ends without saying an AI wrote it.' }).waitFor()
    await mailLine.getByRole('switch').click()
    await until(async () => (await signsMail()) === true)

    // In the conversation. A mail under "Ask me each time": the owner's own card, and their Send is all it takes, though Google asks too.
    await win.evaluate(() => (location.hash = '/'))
    const composer = win.locator('.composer .composer-input')
    await composer.waitFor()
    await composer.fill('!tool mcp__gmail__send_mail {"to":["office@school.example"],"subject":"About Friday","body":"We will be there."}')
    await composer.press('Enter')
    const card = win.locator('.questions.approval')
    await card.locator('.question-text', { hasText: 'Send this mail to office@school.example?' }).waitFor()
    assert.match(await card.locator('.approval-who').innerText(), /Kumi needs you · Gmail/)
    assert.equal(await card.locator('.action-mail-subject').innerText(), 'About Friday', 'the mail is drawn as a mail')
    assert.deepEqual(await card.locator('.questions-foot:not([hidden]) button').allInnerTexts(), ['Don’t send', 'Save as draft', 'Edit', 'Send'])
    await shot('gmail-5-own-card')
    const calls = google.state.calls.length
    await card.getByRole('button', { name: 'Send', exact: true }).click()
    // Answered, the mail stays in the conversation as it went, with how it went.
    const sent = win.locator('.action-card', { hasText: 'About Friday' })
    await sent.waitFor()
    assert.equal(await sent.locator('.action-outcome').innerText(), 'Sent')
    assert.match(await sent.locator('.action-head').innerText(), /^Gmail/)
    assert.match(await sent.locator('.action-mail-text').innerText(), /We will be there\./)
    assert.equal(await sent.locator('.action-mail-text.clipped').count(), 0, 'a short mail shows whole, not faded')
    await shot('gmail-5b-sent-card')
    assert.deepEqual(google.state.calls.slice(calls).map((c) => `${c.tool}:${c.choice}:${c.ended}`), ['send_message:new:asked', 'send_message:ALLOW_ONCE:done'], 'their yes was passed on as Google’s “once”')
    assert.equal(google.state.sent.at(-1).includeSignature, true)

    // Where the owner has no rule of their own, Google's question is the card: a mail the bot may send by itself, to someone Google was not told about.
    await ask(LOCAL_PORT, 'local-home', 'PATCH', `/api/bots/${bot.id}/superpowers/gmail/settings`, { sending: 'own' })
    await composer.fill('!tool mcp__gmail__send_mail {"to":["office@school.example"],"subject":"On its own","body":"Hello again."}')
    await composer.press('Enter')
    await card.locator('.question-text', { hasText: 'Allow this app to use send_message for this recipient?' }).waitFor()
    assert.match(await card.locator('.approval-who').innerText(), /Google asks · Gmail/)
    assert.deepEqual(await card.locator('.service-choices button').allInnerTexts(), ["Don't allow", 'Allow once', 'Always allow for this recipient', 'Always allow this tool'])
    assert.equal(await card.locator('.action-mail').count(), 1, 'with the mail it is about')
    assert.equal(await card.locator('.service-says').count(), 0, 'and not Google’s account of the same mail as well')
    await shot('gmail-6-google-card')
    await card.getByRole('button', { name: 'Always allow for this recipient' }).click()
    await win.locator('.action-card', { hasText: 'On its own' }).waitFor()
    assert.equal(google.state.sent.at(-1).subject, 'On its own')
    assert.ok(google.state.allowed.people.has('office@school.example'))
  } finally {
    delete env.OPENKUMI_FAKE_GOOGLE
    delete env.OPENKUMI_GOOGLE_CLIENT
    await app?.close().catch(() => {})
    await google.close()
  }
})

test('YouTube: one sign-in picks the channel, a card shows the video to play and can be changed there, and the upload shows in the conversation as it goes', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const google = await startGoogle()
  fs.writeFileSync(`${tmp}/google-client.json`, JSON.stringify({ installed: { client_id: google.client.id, client_secret: google.client.secret } }))
  Object.assign(env, { OPENKUMI_FAKE_GOOGLE: google.url, OPENKUMI_GOOGLE_CLIENT: `${tmp}/google-client.json` })
  try {
    const win = await launch()
    const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`), fullPage: true })
    await showsBot(win, 'Kumi')
    const state = () => ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')
    const bot = (await state()).bots.find((b) => b.name === 'Kumi')
    const settingsNow = async () => (await ask(LOCAL_PORT, 'local-home', 'GET', `/api/bots/${bot.id}/superpowers/youtube/settings`)).settings
    await app.evaluate(({ shell }) => {
      globalThis.opened = []
      shell.openExternal = async (url) => void globalThis.opened.push(url)
    })

    await win.evaluate((id) => (location.hash = `/settings/bots/${id}/superpowers/youtube`), bot.id)
    await win.locator('.power-head h1', { hasText: 'YouTube' }).waitFor()
    await win.locator('.power-head').getByRole('button', { name: 'Activate superpower: YouTube for Kumi' }).click()
    const popup = win.locator('.dialog', { hasText: 'Activate YouTube for Kumi' })
    await popup.locator('p', { hasText: 'You pick the channel on Google’s page' }).waitFor()
    await popup.getByRole('button', { name: /Sign in with Google/ }).click()
    await until(() => app.evaluate(() => globalThis.opened.length > 0))
    const page = new URL((await app.evaluate(() => globalThis.opened))[0])
    const scopes = page.searchParams.get('scope').split(' ').filter((scope) => scope.startsWith('https'))
    assert.deepEqual(scopes, ['https://www.googleapis.com/auth/youtube.force-ssl', 'https://www.googleapis.com/auth/youtube.readonly', 'https://www.googleapis.com/auth/yt-analytics.readonly'])
    await fetch(`${page.searchParams.get('redirect_uri')}?state=${page.searchParams.get('state')}&code=${encodeURIComponent(`good:${scopes.join(' ')}`)}`)

    // Signed in: the channel, then who can watch new videos and whether each upload is asked about.
    await popup.locator('.activate-done', { hasText: 'Signed in as owner@gmail.com.' }).waitFor()
    await popup.locator('p', { hasText: 'Kumi uploads to OpenKumi (@openkumi).' }).waitFor()
    assert.deepEqual((await popup.locator('.power-choice strong').allInnerTexts()).map((name) => name.replace(/\s*Default$/, '')), ['Public', 'Unlisted', 'Private', 'Ask me first', 'On its own'])
    assert.deepEqual((await popup.locator('.power-choice.on strong').allInnerTexts()).map((name) => name.replace(/\s*Default$/, '')), ['Public', 'Ask me first'])
    await popup.getByRole('radio', { name: /^Unlisted/ }).click()
    await until(async () => (await settingsNow()).privacy === 'unlisted')
    await shot('youtube-1-activate')
    await popup.getByRole('button', { name: 'Activate superpower' }).click()
    await popup.locator('.activate-done', { hasText: 'YouTube is active for Kumi.' }).waitFor()
    await popup.getByRole('button', { name: 'Done' }).click()

    // Its page: the channel, what every video goes up with, what the bot reads, and what it may do.
    await win.locator('.set-section h2', { hasText: 'Channel' }).waitFor()
    assert.deepEqual((await win.locator('.set-section h2').allInnerTexts()).slice(0, 5), ['Channel', 'Uploads', 'Reading', 'What Kumi may do', 'Sign-in'])
    const row = (name) => win.locator('.set-row', { has: win.locator('h3', { hasText: name }) })
    await row('OpenKumi').locator('p', { hasText: '@openkumi · 12 subscribers · 3 videos' }).waitFor()
    assert.equal(await row('At most').count(), 0, 'a number a day only when it uploads on its own')
    assert.equal(await row('Upload videos and Shorts').locator('.segmented button.active').innerText(), 'Ask me first')
    await shot('youtube-2-settings')

    // A Short in the bot's files (a real clip, 3 seconds, upright), and the bot asks to upload it: the card shows the video, to play, and what goes with it.
    const clip = fs.readFileSync(path.join(import.meta.dirname, 'fixtures/short.mp4'))
    const put = async (name, bytes) => (await (await fetch(`http://127.0.0.1:${LOCAL_PORT}/api/bots/${bot.id}/upload?name=${name}`, { method: 'POST', headers: { Authorization: `Bearer ${tokenOf('local-home')}` }, body: bytes })).json()).path
    const file = await put('fare.mp4', clip)
    await win.evaluate(() => (location.hash = '/'))
    const composer = win.locator('.composer .composer-input')
    await composer.waitFor()
    await composer.fill(`!tool mcp__youtube__upload_video ${JSON.stringify({ file, title: 'Stop refreshing flight prices', description: 'Travel watches the price while you sleep.\n\n0:00 The price\n0:08 The wait\n0:16 The drop', tags: ['openkumi'] })}`)
    await composer.press('Enter')
    const card = win.locator('.questions.approval')
    await card.locator('.question-text', { hasText: 'Upload this Short to OpenKumi?' }).waitFor()
    assert.match(await card.locator('.approval-who').innerText(), /Kumi needs you · YouTube/)
    assert.equal(await card.locator('.yt-player.tall .yt-len').innerText(), '0:03')
    assert.equal(await card.locator('.yt-player .yt-kind').innerText(), 'Short')
    assert.equal(await card.locator('.yt-title').innerText(), 'Stop refreshing flight prices')
    assert.equal(await card.locator('.yt-vis select').inputValue(), 'unlisted')
    assert.deepEqual((await card.locator('.yt-chapters .yt-chip').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')), ['0:00 The price', '0:08 The wait', '0:16 The drop'])
    assert.match(await card.locator('.yt-fields').innerText(), /File\s+fare\.mp4 · vertical · 17 KB/)
    assert.deepEqual(await card.locator('.questions-foot:not([hidden]) button').allInnerTexts(), ['Not now', 'Edit', 'Upload'])
    // Played, the video streams from the bot's files only now, from an address made for it, and it plays.
    await card.getByRole('button', { name: 'Play Stop refreshing flight prices' }).click()
    await until(async () => /^http:\/\/127\.0\.0\.1:\d+\/api\/media\/[\w-]{32}$/.test((await card.locator('.yt-player video').getAttribute('src').catch(() => '')) ?? ''))
    await until(() => card.locator('.yt-player video').evaluate((v) => v.currentTime > 0.3))
    await shot('youtube-3-card')

    // Changed on the card: who can see it there, and the title in its fields; then the upload goes, as they left it.
    await card.locator('.yt-vis select').selectOption('public')
    await card.locator('.approval-why.changed', { hasText: 'You changed this video.' }).waitFor()
    await card.getByRole('button', { name: 'Edit', exact: true }).click()
    await card.getByRole('textbox', { name: 'Title' }).fill('Stop refreshing flight prices ✈️')
    await shot('youtube-4-edit')
    // Done closes the fields and keeps what was changed in them.
    await card.getByRole('button', { name: 'Done', exact: true }).click()
    await card.locator('.yt-title', { hasText: 'Stop refreshing flight prices ✈️' }).waitFor()
    await card.locator('.approval-why.changed', { hasText: 'You changed this video.' }).waitFor()
    await card.getByRole('button', { name: 'Upload', exact: true }).click()
    const going = win.locator('.action-card.upload', { hasText: 'Stop refreshing flight prices ✈️' })
    await going.locator('.action-outcome', { hasText: 'Uploaded' }).waitFor({ timeout: 30_000 })
    await going.getByRole('button', { name: 'Open on YouTube' }).waitFor()
    assert.match(await going.locator('.yt-sub').first().innerText(), /Public on OpenKumi/)
    const up = google.state.youtube.uploads.at(-1)
    assert.deepEqual([up.meta.snippet.title, up.meta.status.privacyStatus, up.bytes.length], ['Stop refreshing flight prices ✈️', 'public', clip.length])
    // The answers about it are the upload's card: nothing else shows them.
    assert.equal(await win.locator('.action-card:not(.upload)', { hasText: 'flight prices' }).count(), 0)
    await shot('youtube-5-uploaded')
  } finally {
    delete env.OPENKUMI_FAKE_GOOGLE
    delete env.OPENKUMI_GOOGLE_CLIENT
    await app?.close().catch(() => {})
    await google.close()
  }
})

test('Typefully: its page sets where new posts go, said as scheduling is set, and a post bound for the queue waits on a card that can keep it as a draft', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  // Typefully as it ships, at a stand-in for its service that keeps what it was asked.
  const calls = `${tmp}/typefully-calls.jsonl`
  const file = `${tmp}/superpowers/typefully/superpower.json`
  const shipped = fs.readFileSync(file, 'utf8')
  const manifest = JSON.parse(shipped)
  fs.writeFileSync(file, JSON.stringify({ ...manifest, mcp: { command: process.execPath, args: [path.resolve(import.meta.dirname, '../../server/test/fixtures/mcp-typefully.mjs'), calls], reads: manifest.mcp.reads } }))
  let bot
  try {
    const win = await launch()
    const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`), fullPage: true })
    await showsBot(win, 'Kumi')
    bot = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).bots.find((b) => b.name === 'Kumi')
    const settingsNow = async () => (await ask(LOCAL_PORT, 'local-home', 'GET', `/api/bots/${bot.id}/superpowers/typefully/settings`)).settings
    await ask(LOCAL_PORT, 'local-home', 'PUT', `/api/bots/${bot.id}/superpowers/typefully`, { on: true })

    // Its page: where new posts go, above what the bot may do; drafts to start with.
    await win.evaluate((id) => (location.hash = `/settings/bots/${id}/superpowers/typefully`), bot.id)
    await win.locator('.set-section h2', { hasText: 'New posts' }).waitFor()
    assert.deepEqual((await win.locator('.set-section h2').allInnerTexts()).slice(0, 2), ['New posts', 'What Kumi may do'])
    const choices = win.getByRole('radiogroup', { name: 'New posts' })
    const picked = () => choices.locator('.power-choice.on')
    assert.deepEqual((await choices.locator('.power-choice strong').allInnerTexts()).map((name) => name.replace(/\s*Default$/, '')), ['Drafts', 'Your queue', 'Published right away'])
    assert.match(await picked().innerText(), /^Drafts/)
    const row = (name) => win.locator('.set-row', { has: win.locator('h3', { hasText: name }) })
    // The queue, with scheduling asked about: each post comes on a card first, and it says so.
    await choices.getByRole('radio', { name: /^Your queue/ }).click()
    await until(async () => (await settingsNow()).newPosts === 'queue')
    await picked().locator('.power-choice-about', { hasText: 'Kumi shows you each post on a card first. Once you say yes, it takes the next free slot in your Typefully queue.' }).waitFor()
    // Scheduling on its own, it goes straight there.
    await row('Schedule posts').getByRole('button', { name: 'On its own' }).click()
    await picked().locator('.power-choice-about', { hasText: 'Each post takes the next free slot in your Typefully queue, and goes out then.' }).waitFor()
    await shot('typefully-1-settings')
    // Never sends new posts back to drafts, and picking the queue again has scheduling asked about.
    await row('Schedule posts').getByRole('button', { name: 'Never' }).click()
    await picked().locator('strong', { hasText: 'Drafts' }).waitFor()
    await choices.getByRole('radio', { name: /^Your queue/ }).click()
    await row('Schedule posts').locator('.segmented button.active', { hasText: 'Ask me first' }).waitFor()

    // In the conversation: a post with no time waits on a card with its words on each platform, and is kept as a draft from there.
    await win.evaluate(() => (location.hash = '/'))
    const composer = win.locator('.composer .composer-input')
    await composer.waitFor()
    const platforms = { x: { enabled: true, posts: [{ text: 'We shipped settings for new posts.' }, { text: 'Drafts, your queue, or out at once.' }] }, linkedin: { enabled: true, posts: [{ text: 'New in OpenKumi: you choose where your bot’s posts go.' }] } }
    await composer.fill(`!tool mcp__typefully__create_draft ${JSON.stringify({ social_set_id: 1, requestBody: { platforms } })}`)
    await composer.press('Enter')
    const card = win.locator('.questions.approval')
    await card.locator('.question-text', { hasText: 'Schedule this post?' }).waitFor()
    assert.match(await card.locator('.approval-who').innerText(), /Kumi needs you · Typefully/)
    assert.match(await card.locator('.action-fields').innerText(), /When\s+The next free slot in your queue\s+X\s+1\/2\s+We shipped settings for new posts\.\s+2\/2\s+Drafts, your queue, or out at once\.\s+LinkedIn\s+New in OpenKumi/)
    assert.deepEqual(await card.locator('.questions-foot:not([hidden]) button').allInnerTexts(), ['Not now', 'Save as draft', 'Schedule it'])
    await shot('typefully-2-card')
    await card.getByRole('button', { name: 'Save as draft' }).click()
    const kept = win.locator('.action-card.drafted', { hasText: 'Typefully' })
    await kept.locator('.action-outcome', { hasText: 'Kept as draft' }).waitFor()
    await kept.locator('.action-foot', { hasText: 'In your drafts in Typefully.' }).waitFor()
    const asked = fs.readFileSync(calls, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
    assert.deepEqual([asked.length, asked[0].name, asked[0].args.requestBody.publish_at], [1, 'create_draft', undefined])
    await shot('typefully-3-kept')
  } finally {
    if (bot) await ask(LOCAL_PORT, 'local-home', 'PUT', `/api/bots/${bot.id}/superpowers/typefully`, { on: false }).catch(() => {})
    await app?.close().catch(() => {})
    fs.writeFileSync(file, shipped)
  }
})

test('Google Search Console: the same one button signs a bot in, it shows the sites the account has, and Google asks nothing about reading', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const google = await startGoogle()
  google.state.sites = [
    { siteUrl: 'https://old.example/', permissionLevel: 'siteUnverifiedUser' },
    { siteUrl: 'sc-domain:openkumi.ai', permissionLevel: 'siteOwner' },
  ]
  fs.writeFileSync(`${tmp}/google-client.json`, JSON.stringify({ installed: { client_id: google.client.id, client_secret: google.client.secret } }))
  Object.assign(env, { OPENKUMI_FAKE_GOOGLE: google.url, OPENKUMI_GOOGLE_CLIENT: `${tmp}/google-client.json` })
  try {
    const win = await launch()
    const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`), fullPage: true })
    await showsBot(win, 'Kumi')
    const state = () => ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')
    const bot = (await state()).bots.find((b) => b.name === 'Kumi')
    await app.evaluate(({ shell }) => {
      globalThis.opened = []
      shell.openExternal = async (url) => void globalThis.opened.push(url)
    })

    await win.evaluate((id) => (location.hash = `/settings/bots/${id}/superpowers/google-search-console`), bot.id)
    await win.locator('.power-head h1', { hasText: 'Google Search Console' }).waitFor()
    await win.locator('.power-head').getByRole('button', { name: 'Activate superpower: Google Search Console for Kumi' }).click()
    const popup = win.locator('.dialog', { hasText: 'Activate Google Search Console for Kumi' })
    await popup.locator('p', { hasText: 'You see the sites it reads before it is active.' }).waitFor()
    await popup.getByRole('button', { name: /Sign in with Google/ }).click()
    await until(() => app.evaluate(() => globalThis.opened.length > 0))
    const page = new URL((await app.evaluate(() => globalThis.opened))[0])
    assert.deepEqual(page.searchParams.get('scope').split(' '), ['openid', 'email', 'https://www.googleapis.com/auth/webmasters.readonly'])
    await fetch(`${page.searchParams.get('redirect_uri')}?state=${page.searchParams.get('state')}&code=${encodeURIComponent('good:https://www.googleapis.com/auth/webmasters.readonly')}`)

    // Signed in: the sites the account has, whole domains first, and nothing to pick.
    await popup.locator('.activate-done', { hasText: 'Signed in as owner@gmail.com.' }).waitFor()
    assert.deepEqual(await popup.locator('.set-row h3').allInnerTexts(), ['openkumi.ai', 'https://old.example/'])
    assert.deepEqual(await popup.locator('.set-row .pill').allInnerTexts(), ['Owner', 'Not verified'])
    await shot('search-console-1-sites')
    await popup.getByRole('button', { name: 'Activate superpower' }).click()
    // Google has no questions about reading Search Console: it is done at once.
    await popup.locator('.activate-done', { hasText: 'Google Search Console is active for Kumi.' }).waitFor()
    assert.equal(await popup.locator('.questions').count(), 0)
    await popup.getByRole('button', { name: 'Done' }).click()
    assert.ok((await state()).bots.find((b) => b.id === bot.id).superpowers.includes('google-search-console'))

    // Its page: the sites, that it only reads, and the sign-in, once its settings are read.
    await win.locator('.set-section h2', { hasText: 'Sites' }).waitFor()
    assert.deepEqual((await win.locator('.set-section h2').allInnerTexts()).slice(0, 2), ['Sites', 'Sign-in'])
    const row = (name) => win.locator('.set-row', { has: win.locator('h3', { hasText: name }) })
    await row('openkumi.ai').locator('.pill.good', { hasText: 'Owner' }).waitFor()
    await row('Read only').getByRole('link', { name: 'Open Search Console' }).waitFor()
    await row('Google Account').locator('p', { hasText: 'owner@gmail.com' }).waitFor()
    await shot('search-console-2-settings')
  } finally {
    delete env.OPENKUMI_FAKE_GOOGLE
    delete env.OPENKUMI_GOOGLE_CLIENT
    await app?.close().catch(() => {})
    await google.close()
  }
})

test('Apple Calendar: once active, its page shows the settings, after one look at the account', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  // An account that has a new calendar each time it is looked at: every look changes the settings, and the apps are told.
  const caldav = await startCalDav({ user: 'owner@icloud.com', password: 'abcd-efgh-ijkl-mnop', onLook: (listing) => listing.more.push({ name: `new-${listing.looks}`, title: `New ${listing.looks}` }) })
  const file = `${tmp}/superpowers/apple-calendar/superpower.json`
  const shipped = fs.readFileSync(file, 'utf8')
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(shipped), builtin: { kind: 'calendar', url: caldav.url } }))
  try {
    const win = await launch()
    await showsBot(win, 'Kumi')
    const bot = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).bots.find((b) => b.name === 'Kumi')
    const at = `/api/bots/${bot.id}/superpowers/apple-calendar`
    assert.equal((await ask(LOCAL_PORT, 'local-home', 'POST', `${at}/password`, { account: 'owner@icloud.com', password: 'abcd-efgh-ijkl-mnop' })).account, 'owner@icloud.com')
    await ask(LOCAL_PORT, 'local-home', 'PUT', at, { on: true })

    // The page looks at the account once. That look saves a calendar it had not seen, which every app showing the settings
    // hears of, this page among them, often before the look's own answer: here always, its answer held back until the
    // page shows the settings. It shows them all the same.
    let looked = 0
    let release
    const held = new Promise((r) => (release = r))
    await win.route(/\/superpowers\/apple-calendar\/settings\?fresh$/, async (route) => {
      looked++
      try {
        const answer = await route.fetch()
        const body = await answer.body()
        await held
        await route.fulfill({ status: answer.status(), headers: answer.headers(), body })
      } catch {
        // The app was closed meanwhile.
      }
    })
    await win.evaluate((id) => (location.hash = `/settings/bots/${id}/superpowers/apple-calendar`), bot.id)
    await win.locator('.set-section h2', { hasText: 'Sign-in' }).waitFor({ timeout: 20_000 }).finally(release)
    assert.deepEqual(await win.locator('.set-section h2').allInnerTexts(), ['Calendars', 'What Kumi may do', 'Sign-in', 'What a bot can do with it', 'What it gives a bot'])
    const row = (name) => win.locator('.set-row', { has: win.locator('h3', { hasText: name }) })
    assert.equal(await row('Add events').locator('button[aria-pressed="true"]').innerText(), 'On its own')
    assert.equal(await row('Delete events').locator('button[aria-pressed="true"]').innerText(), 'Ask me first')
    if (process.env.OPENKUMI_TEST_SHOTS) await win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, 'apple-calendar-settings.png'), fullPage: true })

    // And it does not look again: what it heard of was its own look.
    await new Promise((r) => setTimeout(r, 2_000))
    assert.equal(looked, 1, 'the page looked at the account once')
  } finally {
    fs.writeFileSync(file, shipped)
    await app?.close().catch(() => {})
    await caldav.close()
  }
})

test('what a bot asked to do stays in the conversation as it was answered: a mail as it went, one not sent folded, an event moved, mails deleted', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const shot = async (win, name) => process.env.OPENKUMI_TEST_SHOTS && (await win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`) }))
  const account = 'owner@icloud.com'
  const password = 'abcd-efgh-ijkl-mnop'
  const caldav = await startCalDav({ user: account, password })
  const at = (days, hour) => {
    const day = new Date(Date.now() + days * 86_400_000)
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  }
  const dayAfter = (days) => {
    const day = new Date(Date.now() + days * 86_400_000)
    return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
  }
  caldav.put('physio', `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:physio\r\nDTSTAMP:20261101T090000Z\r\nDTSTART:${at(1, 17)}\r\nDTEND:${at(1, 18)}\r\nSUMMARY:Physio\r\nLOCATION:Physiotherapie am Markt\r\nSEQUENCE:0\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`)
  const file = `${tmp}/superpowers/apple-calendar/superpower.json`
  const shipped = fs.readFileSync(file, 'utf8')
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(shipped), builtin: { kind: 'calendar', url: caldav.url } }))
  const news = (uid, subject, days) => ({ folder: 'INBOX', uid, date: new Date(Date.now() - days * 86_400_000).toISOString(), from: [{ name: 'Bauhaus', address: 'news@bauhaus.example' }], to: [{ name: '', address: account }], subject, text: 'Angebote der Woche.', messageId: `<news-${uid}@bauhaus.example>` })
  const sentBefore = { folder: 'Sent Messages', uid: 1, date: new Date(Date.now() - 86_400_000).toISOString(), from: [{ name: 'Owner', address: account }], to: [{ name: '', address: 'friend@example.com' }], subject: 'Hello', text: 'Hi', messageId: '<hello@icloud.example>' }
  fs.writeFileSync(env.OPENKUMI_FAKE_MAILBOX, JSON.stringify({ messages: [news(11, 'Adventsangebote: 20 % auf Gartenmöbel', 5), news(12, 'Ihr Wochenprospekt ist da', 12), news(13, 'Nur bis Sonntag: Werkzeugwochen', 19), sentBefore], sent: [] }))
  const letter = ['Hallo Marco,', '', 'danke für das Gespräch gestern. Wie besprochen die Termine für Dezember:', '', '• Garage: Fundament ab Montag', '• Elektro: Donnerstag, 8–12 Uhr', '• Pflaster: Abnahme am Freitag', '', 'Passt das so bei euch?', '', 'Viele Grüße'].join('\n')
  try {
    const win = await launch()
    await showsBot(win, 'Kumi')
    const bot = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).bots.find((b) => b.name === 'Kumi')
    for (const power of ['icloud-mail', 'apple-calendar']) {
      // Switched off first: a test before this one may have left it on, with the calendars of another account in its settings.
      await ask(LOCAL_PORT, 'local-home', 'PUT', `/api/bots/${bot.id}/superpowers/${power}`, { on: false })
      assert.equal((await ask(LOCAL_PORT, 'local-home', 'POST', `/api/bots/${bot.id}/superpowers/${power}/password`, { account, password })).account, account)
      await ask(LOCAL_PORT, 'local-home', 'PUT', `/api/bots/${bot.id}/superpowers/${power}`, { on: true })
    }
    await win.evaluate(() => (location.hash = '/'))
    const composer = win.locator('.composer .composer-input')
    await composer.waitFor()
    const card = win.locator('.questions.approval')
    const tool = async (name, args) => {
      await composer.fill(`!tool ${name} ${JSON.stringify(args)}`)
      await composer.press('Enter')
    }

    // A mail waits on its card, drawn as a mail, under the app's own icon; said no to, it stays folded to its subject.
    await tool('mcp__icloud-mail__send_mail', { to: ['Marco Gärten <info@marco.example>'], subject: 'Termine Garage und Elektro im Dezember', body: letter })
    await card.locator('.question-text', { hasText: 'Send this mail to Marco Gärten' }).waitFor()
    assert.match(await card.locator('.approval-who').innerText(), /^Kumi needs you · iCloud Mail$/)
    await card.locator('.action-app img').waitFor()
    assert.match(await card.locator('.action-mail-to').innerText(), /To Marco Gärten info@marco\.example/)
    assert.match(await card.locator('.action-mail-text').innerText(), /Pflaster: Abnahme am Freitag/, 'the whole mail, before it goes')
    await shot(win, 'cards-1-waiting-mail')
    await card.getByRole('button', { name: 'Don’t send' }).click()
    const notSent = win.locator('.action-card.declined', { hasText: 'Termine Garage und Elektro im Dezember' })
    await notSent.waitFor()
    assert.equal(await notSent.locator('.action-outcome').innerText(), 'Not sent')
    assert.equal(await notSent.locator('.action-mail-text').count(), 0, 'folded to its subject')
    await notSent.getByRole('button', { name: 'Show the mail' }).click()
    assert.match(await notSent.locator('.action-mail-text').innerText(), /Viele Grüße/)
    await notSent.getByRole('button', { name: 'Show less' }).click()

    // Changed before it went: the conversation keeps the mail as it went, its first lines, and says so.
    await tool('mcp__icloud-mail__send_mail', { to: ['Marco Gärten <info@marco.example>'], subject: 'Termine Garage und Elektro im Dezember', body: letter })
    await card.locator('.question-text', { hasText: 'Send this mail to Marco Gärten' }).waitFor()
    await card.getByRole('button', { name: 'Edit' }).click()
    await card.locator('textarea.action-mail-text').fill(letter.replace('Passt das so bei euch?', 'Passt das so bei euch? Ruf mich gern an.'))
    await card.getByRole('button', { name: 'Send', exact: true }).click()
    const sent = win.locator('.action-card.allowed', { hasText: 'Termine Garage und Elektro im Dezember' })
    await sent.waitFor()
    assert.equal(await sent.locator('.action-outcome').innerText(), 'Sent')
    assert.match(await sent.locator('.action-foot').innerText(), /You changed it before it went\./)
    const more = sent.getByRole('button', { name: 'Show the whole mail' })
    await more.waitFor()
    assert.equal(await sent.locator('.action-mail-text.clipped').count(), 1, 'a long one is faded where it is cut off')
    await more.click()
    assert.match(await sent.locator('.action-mail-text').innerText(), /Ruf mich gern an\./)
    await shot(win, 'cards-2-mail-answered')

    // An event moved: its new day on a tile, the time it had struck out.
    const target = dayAfter(2)
    await tool('mcp__apple-calendar__change_event', { event: '/1/calendars/personal/physio.ics', start: `${target}T09:00` })
    await card.locator('.question-text', { hasText: 'Move “Physio”' }).waitFor()
    assert.equal(await card.locator('.action-tile .date').innerText(), String(Number(target.slice(8))))
    assert.match(await card.locator('.action-event-row s').innerText(), / · 17:00–18:00$/)
    assert.match(await card.locator('.action-event-row .now').innerText(), / · 09:00–10:00$/)
    assert.equal(await card.getByRole('button', { name: 'Move it' }).count(), 1)
    await shot(win, 'cards-3-waiting-event')
    await card.getByRole('button', { name: 'Move it' }).click()
    const moved = win.locator('.action-card.allowed', { hasText: 'Physio' })
    await moved.waitFor()
    assert.equal(await moved.locator('.action-outcome').innerText(), 'Moved')
    assert.match(caldav.files.get('/1/calendars/personal/physio.ics').data, new RegExp(`DTSTART:${target.replace(/-/g, '')}`))
    assert.match(await moved.locator('.action-what').innerText(), /^Move “Physio” to /, 'with what it was, in a line')

    // Changed without moving: the title and place it had are struck out before the new ones.
    await tool('mcp__apple-calendar__change_event', { event: '/1/calendars/personal/physio.ics', title: 'Physio (Raum 2)', location: 'Am Markt 2' })
    await card.locator('.question-text', { hasText: 'Change “Physio”' }).waitFor()
    assert.equal(await card.locator('.action-event-title s.was').innerText(), 'Physio')
    assert.match(await card.locator('.action-event-title').innerText(), /Physio \(Raum 2\)$/)
    assert.deepEqual(await card.locator('.action-event-row s.was').allInnerTexts(), ['Physiotherapie am Markt'], 'its time did not change, so only the place is struck out')
    await shot(win, 'cards-3b-waiting-change')
    await card.getByRole('button', { name: 'Change it' }).click()
    await win.locator('.action-card.allowed', { hasText: 'Physio (Raum 2)' }).waitFor()

    // Mails deleted: listed as a mailbox lists them.
    await tool('mcp__icloud-mail__delete_mail', { uids: [11, 12, 13] })
    await card.locator('.question-text', { hasText: 'Delete 3 mails in Inbox?' }).waitFor()
    assert.equal(await card.locator('.action-row').count(), 3)
    await card.getByRole('button', { name: 'Delete it' }).click()
    const deleted = win.locator('.action-card.allowed', { hasText: 'Delete 3 mails in Inbox' })
    await deleted.waitFor()
    assert.equal(await deleted.locator('.action-outcome').innerText(), 'Deleted')
    assert.deepEqual(await deleted.locator('.action-row b').allInnerTexts(), ['Bauhaus', 'Bauhaus', 'Bauhaus'])
    await shot(win, 'cards-4-answered')
  } finally {
    fs.writeFileSync(file, shipped)
    await app?.close().catch(() => {})
    await caldav.close()
  }
})

test('Email: the address is asked alone, the servers found for it are shown before the password, and by hand is behind a button', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const shot = async (win, name) => process.env.OPENKUMI_TEST_SHOTS && (await win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`) }))
  try {
    const win = await launch()
    await showsBot(win, 'Kumi')
    const bot = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).bots.find((b) => b.name === 'Kumi')
    await win.evaluate((id) => (location.hash = `/settings/bots/${id}/superpowers/email`), bot.id)
    await win.locator('.power-head-action button', { hasText: 'Activate superpower' }).click()
    const dialog = win.locator('.dialog')
    const button = (name) => dialog.locator('button', { hasText: name })

    // Only the address is asked for: no server, no port, no password yet.
    await dialog.locator('input[type="email"]').waitFor()
    assert.equal(await dialog.locator('input').count(), 1)
    await shot(win, 'email-1-address')

    // A provider that takes no password is said so, and one with a superpower of its own leads there.
    await dialog.locator('input[type="email"]').fill('kumi@outlook.com')
    await button('Continue').click()
    await dialog.locator('.callout.warn', { hasText: 'no longer takes a password' }).waitFor()
    assert.equal(await dialog.locator('input').count(), 0, 'no password is asked for')
    await shot(win, 'email-4-no-password')
    await button('Try another address').click()
    await dialog.locator('input[type="email"]').fill('kumi@gmail.com')
    await button('Continue').click()
    assert.match(await dialog.locator('a.button.primary').getAttribute('href'), /\/superpowers\/gmail$/)
    await button('Try another address').click()

    // One OpenKumi knows: its servers and its own steps are shown, and then the password is asked.
    await dialog.locator('input[type="email"]').fill('kumi@fastmail.com')
    await button('Continue').click()
    await dialog.locator('.found-head', { hasText: 'Found it: Fastmail' }).waitFor()
    assert.deepEqual(await dialog.locator('.found-box code').allInnerTexts(), ['imap.fastmail.com', 'smtp.fastmail.com'])
    assert.match(await dialog.locator('.password-steps').innerText(), /call it “OpenKumi · Kumi · Mail”/)
    await shot(win, 'email-2-found')

    // By hand is behind "Change", filled with what was found, and offers no way without encryption.
    await button('Change').click()
    assert.equal(await dialog.locator('.hand-grid input').first().inputValue(), 'imap.fastmail.com')
    assert.deepEqual(await dialog.locator('.hand-grid select').first().locator('option').allInnerTexts(), ['TLS', 'STARTTLS'])
    await shot(win, 'email-3-by-hand')
    await button('Look it up again').click()
    await button('Continue').click()
    await dialog.locator('.found-head', { hasText: 'Found it: Fastmail' }).waitFor()

    // A password the provider turns down is said plainly; one it takes shows what the account has to choose from.
    await dialog.locator('input[type="password"]').fill('wrong-password')
    await button('Check and continue').click()
    await dialog.locator('.notice.error', { hasText: 'Fastmail did not accept that app password' }).waitFor()
    await dialog.locator('input[type="password"]').fill('abcd efgh ijkl mnop')
    await button('Check and continue').click()
    await dialog.locator('.activate-done', { hasText: 'Signed in as kumi@fastmail.com' }).waitFor()
    assert.equal(await dialog.locator('.power-choice.on strong').innerText().then((t) => t.split('\n')[0].trim()), 'Ask me each time')
    await shot(win, 'email-5-pick')
    await button('Activate superpower').click()
    await button('Done').click()

    // Its page: iCloud Mail's sections, with the servers it is signed in to and a press that has new mail start the bot.
    await win.locator('.set-section h2', { hasText: 'Sign-in' }).waitFor({ timeout: 20_000 })
    assert.deepEqual(await win.locator('.set-section h2').allInnerTexts(), ['Sending', 'Reading', 'Tidying', 'Sign-in', 'What a bot can do with it', 'What it gives a bot'])
    const row = (name) => win.locator('.set-row', { has: win.locator('h3', { hasText: name }) })
    assert.match(await row('Mail servers').locator('p').first().innerText(), /Fastmail · imap\.fastmail\.com and smtp\.fastmail\.com, encrypted/)
    assert.equal(await row('Delete mail').locator('button[aria-pressed="true"]').innerText(), 'Ask me first')
    await row('When mail arrives').locator('button', { hasText: 'Make an automation' }).click()
    await row('When mail arrives').locator('a', { hasText: 'Open the automation' }).waitFor()
    const made = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/automations')).find((a) => a.title === 'New mail (Email)')
    assert.deepEqual([made.trigger.watch.tool, made.trigger.watch.arguments, made.trigger.watch.track, made.trigger.watch.only, made.onlyNews], ['mcp__email__search_mail', { folder: 'INBOX' }, ['id'], 'new', true])
    await win.evaluate(() => window.scrollTo(0, 0))
    if (process.env.OPENKUMI_TEST_SHOTS) await win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, 'email-6-settings.png'), fullPage: true })
    await ask(LOCAL_PORT, 'local-home', 'DELETE', `/api/automations/${made.id}`)
    await ask(LOCAL_PORT, 'local-home', 'PUT', `/api/bots/${bot.id}/superpowers/email`, { on: false })
  } finally {
    await app?.close().catch(() => {})
  }
})

test('a bot has one conversation: starting fresh sets it aside, and earlier ones are searched, read and continued', async () => {
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  const solo = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Solo', provider: 'mock' })
  const here = () => win.evaluate(() => location.hash)
  const say = async (text) => {
    await win.locator('.composer .composer-input').fill(text)
    await win.keyboard.press('Meta+Enter')
    await win.locator('.msg.assistant', { hasText: `Echo: ${text}` }).waitFor({ timeout: 20_000 })
  }

  // The sidebar is the bots, one row each; a bot's address is its conversation.
  await win.locator('.sidebar .row.bot', { hasText: 'Solo' }).click()
  await win.locator('.empty h1', { hasText: 'Solo' }).waitFor()
  await say('The code word is heron.')
  await say('And the bird is a crane.')
  assert.equal(await here(), `#/${solo.id}`)
  assert.equal(await win.locator('.sidebar .row.thread').count(), 0)
  assert.equal(await win.locator('.heading').innerText(), 'Solo')

  // Starting fresh empties the view; what was said is kept among the earlier conversations.
  await win.getByRole('button', { name: 'Start fresh' }).click()
  await win.locator('.empty h1', { hasText: 'Solo' }).waitFor()
  assert.equal(await win.locator('.msg').count(), 0)
  assert.equal(await win.getByRole('button', { name: 'Start fresh' }).isDisabled(), true, 'an empty conversation is already a fresh one')
  await say('A new beginning.')
  await win.getByRole('button', { name: 'Earlier conversations' }).first().click()
  assert.deepEqual(await win.locator('.earlier-row .earlier-title').allInnerTexts(), ['The code word is heron.'])

  // Searching goes through everything that was said, in the current conversation and the earlier ones.
  await win.getByLabel('Search conversations').fill('crane bird')
  await win.locator('.earlier-row mark').first().waitFor()
  assert.deepEqual(await win.locator('.earlier-row .earlier-meta strong').allInnerTexts(), ['Solo', 'You'])
  assert.deepEqual(await win.locator('.earlier-row').last().locator('mark').allInnerTexts(), ['bird', 'crane'])
  // A match opens the conversation it is in, with the message in view. An earlier conversation is only read.
  await win.locator('.earlier-row').last().click()
  await win.locator('.msg.user.found', { hasText: 'And the bird is a crane.' }).waitFor()
  assert.match(await here(), new RegExp(`^#/${solo.id}/t_[\\w-]+/\\d+$`))
  assert.match(await win.locator('.heading').innerText(), /^The code word is heron\.\s+Earlier conversation · /)
  assert.equal(await win.locator('.composer').count(), 0)

  // Continuing it puts it in place of the current one, which is set aside in turn.
  await win.getByRole('button', { name: 'Continue this one' }).click()
  await win.locator('.composer .composer-input').waitFor()
  await until(async () => (await here()) === `#/${solo.id}`, 10_000)
  await win.locator('.msg.user', { hasText: 'The code word is heron.' }).waitFor()
  await win.getByRole('button', { name: 'Earlier conversations' }).first().click()
  assert.deepEqual(await win.locator('.earlier-row .earlier-title').allInnerTexts(), ['A new beginning.'])
  await win.keyboard.press('Escape')
  await win.locator('.earlier-pop').waitFor({ state: 'detached' })

  // A subagent at work is shown under its bot and above the composer, and leads back to the conversation.
  await win.locator('.composer .composer-input').fill('!tool spawn_subagent {"name":"Scout","task":"!slow look around"}')
  await win.keyboard.press('Meta+Enter')
  await win.locator('.subagents .chip', { hasText: 'Scout' }).waitFor({ timeout: 20_000 })
  await win.locator('.sidebar .row.sub', { hasText: 'Scout' }).click()
  await win.locator('.msg.task', { hasText: '!slow look around' }).waitFor()
  assert.equal(await win.locator('.heading').innerText(), 'Scout\nSolo')
  await win.getByRole('button', { name: 'Back to the conversation' }).click()
  await until(async () => (await here()) === `#/${solo.id}`, 10_000)
  // Its report arrives in the conversation when it is done, behind the line of what the bot makes of it.
  const scout = win.locator('.msg.report-card', { hasText: 'Scout' })
  await unfold(win, /^Scout reported back/, scout)
  assert.match(await scout.locator('.rc-line').textContent(), /^Subagent · \d\d:\d\d$/)
  assert.equal(await scout.locator('.rc-tile.subagent').count(), 1)

  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('the window’s search: ⌘K from anywhere finds bots, settings and what was said, Tab opens a bot up, and ⌘1–9 open bots, numbered while ⌘ is held', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  const kumi = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).bots.find((b) => b.name === 'Kumi')
  const heron = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Heron', provider: 'mock', description: 'Watches the lake' })
  await showsBot(win, 'Heron')
  const told = await ask(LOCAL_PORT, 'local-home', 'POST', `/api/bots/${heron.id}/messages`, { text: 'The nest is by the north shore.' })
  await until(async () => (await ask(LOCAL_PORT, 'local-home', 'GET', `/api/threads/${told.id}`)).thread.status === 'idle', 20_000)
  const here = () => win.evaluate(() => location.hash)
  const palette = win.locator('.palette')
  const titles = (where = palette) => where.locator('.palette-title').allInnerTexts()
  const group = (name) => palette.locator(`[role=group][aria-label="${name}"]`)

  // ⌘K opens it while a message is being written: the bots first, with their numbers, then what can be done in the chat showing.
  await win.locator('.sidebar .row.bot', { hasText: 'Kumi' }).click()
  await win.locator('.composer .composer-input').fill('half a thought')
  await win.keyboard.press('Meta+K')
  await palette.waitFor()
  // In the sidebar's order, which has the bots the tests before this one made as well.
  const order = await win.locator('.sidebar a.row.bot').evaluateAll((rows) => rows.map((row) => [row.dataset.bot, row.querySelector('.name').textContent]))
  const numbers = order.slice(0, 9).map((_, i) => `⌘${i + 1}`)
  assert.deepEqual(await titles(group('Bots')), order.map(([, name]) => name))
  assert.deepEqual(await group('Bots').locator('kbd').allInnerTexts(), numbers)
  assert.ok((await titles(group('The chat you’re in'))).includes('Show the browser'))
  // ⌘K again closes it, and the message is where it was, with the keyboard.
  await win.keyboard.press('Meta+K')
  await palette.waitFor({ state: 'detached' })
  assert.equal(await win.evaluate(() => document.activeElement?.classList.contains('composer-input')), true)
  assert.equal(await written(win.locator('.composer .composer-input')), 'half a thought')

  // Part of a name finds the bot; Enter opens its conversation. What it is for finds it too.
  await win.keyboard.press('Meta+K')
  await win.keyboard.type('her')
  assert.equal(await palette.locator('.palette-row.selected .palette-title').innerText(), 'Heron')
  await win.keyboard.press('Enter')
  await palette.waitFor({ state: 'detached' })
  await until(async () => (await here()) === `#/${heron.id}`, 10_000)
  await win.keyboard.press('Meta+K')
  await win.keyboard.type('lake')
  assert.equal(await palette.locator('.palette-row.selected .palette-detail').innerText(), 'Watches the lake')

  // Words that were said are found in every bot's conversations, after a moment, and open the conversation at that message.
  await win.locator('.palette-search input').fill('north shore')
  await group('In messages').locator('.palette-row').first().waitFor()
  assert.deepEqual(await titles(group('In messages')), ['Heron', 'You, to Heron'])
  await group('In messages').locator('.palette-row', { hasText: 'You, to Heron' }).click()
  await win.locator('.msg.user.found', { hasText: 'The nest is by the north shore.' }).waitFor()

  // A setting opens its page with the row lit; nothing is changed from the search.
  await win.keyboard.press('Meta+K')
  await win.keyboard.type('enter sends')
  await palette.locator('.palette-row.selected', { hasText: 'Enter sends the message' }).waitFor()
  await win.keyboard.press('Enter')
  await win.locator('#enter-sends.found').waitFor()
  assert.equal(await here(), '#/settings/chat')
  // Over the settings, Escape closes the search and leaves the settings open.
  await win.keyboard.press('Meta+K')
  await palette.waitFor()
  await win.keyboard.press('Escape')
  await palette.waitFor({ state: 'detached' })
  assert.equal(await here(), '#/settings/chat')

  // Tab opens a bot up: all that can be done with it, its settings and files. Backspace goes back out.
  await win.keyboard.press('Meta+K')
  await win.keyboard.type('heron')
  await win.keyboard.press('Tab')
  await palette.locator('.palette-level', { hasText: 'Heron' }).waitFor()
  assert.equal(await win.locator('.palette-search input').inputValue(), '')
  for (const title of ['Open the conversation', 'Start fresh', 'Bot settings', 'Superpowers', 'Files', 'New automation']) assert.ok((await titles()).includes(title), title)
  await win.keyboard.type('files')
  await win.keyboard.press('Enter')
  await until(async () => (await here()) === `#/settings/bots/${heron.id}/workspace`, 10_000)
  await win.keyboard.press('Meta+K')
  await win.keyboard.type('heron')
  await win.keyboard.press('Tab')
  await win.keyboard.press('Backspace')
  await palette.locator('.palette-level').waitFor({ state: 'detached' })
  // ">" first lists only what can be done: no bots, settings or messages.
  await win.keyboard.type('>')
  assert.equal(await group('Bots').count(), 0)
  assert.ok((await titles()).includes('New bot…'))
  await win.keyboard.press('Escape')
  await palette.waitFor({ state: 'detached' })

  // What only a conversation can do is asked of it, once it is showing: the model picker of a bot
  // whose conversation was not, and the files to send.
  await win.keyboard.press('Meta+K')
  await win.keyboard.type('kumi')
  await win.keyboard.press('Tab')
  await win.keyboard.type('model')
  await win.keyboard.press('Enter')
  await until(async () => (await here()) === `#/${kumi.id}`, 10_000)
  await win.locator('.model-pop').waitFor()
  await win.keyboard.press('Escape')
  await win.locator('.model-pop').waitFor({ state: 'detached' })
  const chooser = win.waitForEvent('filechooser')
  await win.keyboard.press('Meta+K')
  await win.keyboard.type('send files')
  await win.keyboard.press('Enter')
  assert.ok((await chooser).isMultiple())
  // For a bot whose conversation is not in view, it is opened first, and the files are chosen there.
  const elsewhere = win.waitForEvent('filechooser', { timeout: 10_000 })
  await win.keyboard.press('Meta+K')
  await win.keyboard.type('heron')
  await win.keyboard.press('Tab')
  await win.keyboard.type('send files')
  await win.keyboard.press('Enter')
  await elsewhere
  await until(async () => (await here()) === `#/${heron.id}`, 10_000)
  // Starting fresh sets the conversation aside; the earlier ones open from the bot, opened up. The server's answer
  // is held back until one is open, as a slow one would be: it must not pull the window back to the bot's conversation.
  let answer
  const answered = new Promise((resolve) => (answer = resolve))
  await win.route('**/api/bots/*/fresh', async (route) => {
    const response = await route.fetch()
    await answered
    await route.fulfill({ response })
  })
  await win.keyboard.press('Meta+K')
  await win.keyboard.type('heron')
  await win.keyboard.press('Tab')
  await win.keyboard.type('start fresh')
  await win.keyboard.press('Enter')
  await until(async () => (await here()) === `#/${heron.id}`, 10_000)
  await win.locator('.msg', { hasText: 'north shore' }).first().waitFor({ state: 'detached' })
  await win.keyboard.press('Meta+K')
  await win.keyboard.type('heron')
  await win.keyboard.press('Tab')
  await win.keyboard.type('earlier')
  await win.keyboard.press('Enter')
  await palette.locator('.palette-level', { hasText: 'Earlier' }).waitFor()
  assert.deepEqual(await titles(), ['The nest is by the north shore.'])
  await win.keyboard.press('Enter')
  await palette.waitFor({ state: 'detached' })
  await until(async () => new RegExp(`^#/${heron.id}/t_[\\w-]+$`).test(await here()), 10_000).catch(async (e) => assert.fail(`${e.message}: the window is at ${await here()}`))
  await win.locator('.heading', { hasText: 'Earlier conversation' }).waitFor()
  const earlier = await here()
  const fresh = win.waitForResponse((res) => res.url().endsWith(`/api/bots/${heron.id}/fresh`))
  answer()
  await fresh
  await win.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)))
  assert.equal(await here(), earlier, 'the window stays where it was when Start fresh is answered')
  await win.unroute('**/api/bots/*/fresh')
  assert.match(await win.locator('.heading').innerText(), /^The nest is by the north shore\.\s+Earlier conversation · /)

  // ⌘1–9 open the bots, in the sidebar's order, from anywhere, the settings included.
  await win.keyboard.press('Meta+1')
  await until(async () => (await here()) === `#/${order[0][0]}`, 10_000)
  // Holding ⌘ a moment shows each bot's number in place of its mark, on the row under the pointer
  // too; they go when it is let go.
  await win.locator('.sidebar .row.bot').first().hover()
  await win.keyboard.down('Meta')
  await win.locator('.sidebar kbd.bot-number').first().waitFor()
  assert.deepEqual(await win.locator('.sidebar kbd.bot-number').allInnerTexts(), numbers)
  assert.ok(await win.locator('.sidebar kbd.bot-number').first().isVisible())
  const heronAt = order.findIndex(([id]) => id === heron.id) + 1
  assert.ok(heronAt >= 1 && heronAt <= 9)
  await win.keyboard.press(String(heronAt))
  await until(async () => (await here()) === `#/${heron.id}`, 10_000)
  await win.keyboard.up('Meta')
  await win.locator('.sidebar kbd.bot-number').first().waitFor({ state: 'detached' })
  // A quick shortcut with ⌘ never shows them.
  await win.keyboard.press('Meta+C')
  await new Promise((r) => setTimeout(r, 600))
  assert.equal(await win.locator('.sidebar kbd.bot-number').count(), 0)

  // A conversation picked in the search comes out from under its bot's browser filling the window;
  // under it, it is not "the chat you're in".
  await win.keyboard.press('Meta+K')
  await win.keyboard.type('show the browser')
  await win.keyboard.press('Enter')
  await win.locator('.pane').getByRole('button', { name: 'Full screen' }).click()
  await win.locator('.pane.full').waitFor()
  await win.keyboard.press('Meta+K')
  await palette.waitFor()
  assert.equal(await group('The chat you’re in').count(), 0)
  await win.keyboard.type('heron')
  await win.keyboard.press('Enter')
  await win.locator('.pane.full').waitFor({ state: 'detached' })
  await win.locator('.pane').getByRole('button', { name: 'Full screen' }).waitFor()

  // The sidebar's Search opens it too, and so does Search… in the menu bar.
  await win.locator('.side-search').click()
  await palette.waitFor()
  await win.keyboard.press('Escape')
  await palette.waitFor({ state: 'detached' })
  await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.find((i) => i.label === 'View').submenu.items.find((i) => i.label === 'Search…').click())
  await palette.waitFor()
  // ⌘K from the computer's own keyboard is taken by the app before the window or the menu can see it:
  // once per press, wherever the keyboard is.
  const realCommandK = () =>
    app.evaluate(({ BrowserWindow }) => {
      const contents = BrowserWindow.getAllWindows()[0].webContents
      contents.sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: ['meta'] })
      contents.sendInputEvent({ type: 'keyUp', keyCode: 'K', modifiers: ['meta'] })
    })
  await realCommandK()
  await palette.waitFor({ state: 'detached' })
  await realCommandK()
  await palette.waitFor()
  await new Promise((r) => setTimeout(r, 300))
  assert.equal(await palette.count(), 1)
  // Held down, it opens once, however often the key repeats.
  await win.keyboard.press('Escape')
  await palette.waitFor({ state: 'detached' })
  await app.evaluate(({ BrowserWindow }) => {
    const contents = BrowserWindow.getAllWindows()[0].webContents
    contents.sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: ['meta'] })
    for (let i = 0; i < 3; i++) contents.sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: ['meta', 'isAutoRepeat'] })
    contents.sendInputEvent({ type: 'keyUp', keyCode: 'K', modifiers: ['meta'] })
  })
  await palette.waitFor()
  await new Promise((r) => setTimeout(r, 300))
  assert.equal(await palette.count(), 1)

  // The search keeps the keyboard when the conversation under it changes: here Heron's earlier one is
  // continued from elsewhere. The message box, which takes the keyboard for a conversation that opens, leaves it be.
  await ask(LOCAL_PORT, 'local-home', 'POST', `/api/threads/${told.id}/resume`)
  await win.locator('.msg', { hasText: 'north shore' }).first().waitFor()
  await win.keyboard.type('nest')
  assert.equal(await palette.locator('input').inputValue(), 'nest')
  assert.equal(await written(win.locator('.composer .composer-input')), '')

  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('what is said to a busy bot waits in view, to be taken back, sent now or let go; a message between bots shows in both conversations', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  const busy = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Busy', provider: 'mock' })
  const other = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Other', provider: 'mock' })
  await ask(LOCAL_PORT, 'local-home', 'PATCH', '/api/settings', { maxSteps: 500 })
  const here = () => win.evaluate(() => location.hash)
  const send = async (text) => {
    await win.locator('.composer .composer-input').fill(text)
    await win.keyboard.press('Meta+Enter')
  }
  const waiting = (text) => win.locator('.waiting-card', { hasText: text })
  await win.locator('.sidebar .row.bot', { hasText: 'Busy' }).click()
  await win.locator('.empty h1', { hasText: 'Busy' }).waitFor()

  // What is said while the bot works waits under what it is doing, in the order it will be read.
  await send('!steps 400')
  await win.locator('.msg.user', { hasText: '!steps 400' }).waitFor()
  await send('never mind')
  await send('read this now')
  await waiting('read this now').waitFor()
  assert.deepEqual(await win.locator('.waiting-card .waiting-text').allInnerTexts(), ['never mind', 'read this now'])
  assert.match(await win.locator('.waiting-head').innerText(), /^waiting\s+Busy reads these, one at a time, when it is done with what it is doing\.$/i)
  // What the bot is doing is one line, which counts its steps and the time as they go; none of them stands in the conversation.
  const live = win.locator('.how details.live')
  await until(async () => /^\d+ steps · \d+s$/.test(await live.locator('.how-then').innerText()), 20_000)
  assert.equal(await live.count(), 1)
  assert.equal(await win.locator('.working').count(), 0, 'said once')
  assert.equal(await win.locator('.step:not(.steps)').count(), 0)
  if (process.env.OPENKUMI_TEST_SHOTS) await win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, 'how-live.png') })
  // One is taken back, and never read; the other is sent now, and read as the bot works.
  await waiting('never mind').getByRole('button', { name: 'Take this message back' }).click()
  await waiting('never mind').waitFor({ state: 'detached' })
  await waiting('read this now').getByRole('button', { name: 'Read now' }).click()
  await win.locator('.msg.assistant', { hasText: 'Echo: read this now' }).waitFor({ timeout: 30_000 })
  await win.locator('.waiting').waitFor({ state: 'detached' })
  assert.equal(await win.locator('.msg.user', { hasText: 'never mind' }).count(), 0)
  const calls = (await ask(LOCAL_PORT, 'local-home', 'GET', `/api/threads/${(await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).threads.find((t) => t.botId === busy.id).id}`)).items.filter((i) => i.data.type === 'function_call').length
  assert.ok(calls > 0 && calls < 400, `the bot was told as it worked, after ${calls} steps`)

  // A bot that is stopped holds back what was waiting, until it is let go.
  await send('!slow')
  await win.locator('.msg.user', { hasText: '!slow' }).waitFor()
  await send('held one')
  await waiting('held one').waitFor()
  await win.getByRole('button', { name: 'Stop', exact: true }).click()
  await win.locator('.waiting-head', { hasText: /held back/i }).waitFor()
  assert.equal(await win.locator('.msg.assistant', { hasText: 'Echo: held one' }).count(), 0)
  await win.locator('.waiting-head').getByRole('button', { name: 'Resume' }).click()
  await win.locator('.msg.assistant', { hasText: 'Echo: held one' }).waitFor({ timeout: 20_000 })

  // What a bot asks another is shown here under that bot's head, and there as what came; each opens the other.
  // Files of the sender's that go with it are shown in both, from the copies the other conversation keeps.
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`) })
  const trip = `${dataOf('local-home')}/bots/${busy.id}/workspace/files/trip`
  fs.mkdirSync(trip, { recursive: true })
  fs.writeFileSync(`${trip}/plan.md`, 'Day 1: Alfama')
  fs.writeFileSync(`${trip}/map.png`, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
  await send(`!tool message_bot {"bot_id":"${other.id}","message":"plan a trip to Lisbon","reply_wanted":true,"files":["files/trip/plan.md","files/trip/map.png"]}`)
  // All of it is behind the line over the bot's reply, which names the other bot.
  const sent = win.locator('.msg.ask', { hasText: 'plan a trip to Lisbon' })
  await how(win, /^Wrote to Other/).waitFor({ timeout: 20_000 })
  assert.equal(await sent.count(), 0)
  await unfold(win, /^Wrote to Other/, sent)
  await sent.locator('.file-card', { hasText: 'plan.md' }).waitFor()
  await sent.locator('.sent-picture img').waitFor()
  // The other bot only echoes it: it never writes back, and the card says so.
  await sent.locator('.bm-chip', { hasText: 'No answer' }).waitFor({ timeout: 20_000 })
  await shot('between-sent')
  assert.equal(await sent.locator('.bm-what').innerText(), 'Other · Question from Busy')
  assert.equal(await sent.locator('.bm-label').innerText(), 'Busy asked')
  assert.equal(await sent.locator('.bm-q-text').innerText(), 'plan a trip to Lisbon')
  assert.match(await sent.locator('.bm-time').innerText(), /^\d\d:\d\d$/)
  assert.equal(await sent.locator('.bm-words').count(), 0)
  assert.equal(await win.locator('.step', { hasText: 'Write to' }).count(), 0, 'the block stands for the call that sent it')
  await sent.locator('.bm-open').click()
  const came = win.locator('.msg.between.from.found', { hasText: 'plan a trip to Lisbon' })
  await came.waitFor({ timeout: 20_000 })
  assert.match(await here(), new RegExp(`^#/${other.id}/t_[\\w-]+/\\d+$`))
  // A card here too: the head and name of the bot it came from, what it is, and that it asks for a reply.
  assert.equal(await came.locator('.bm-what').innerText(), 'Busy · Question for Other')
  assert.equal(await came.locator('.bm-chip').innerText(), 'Asks for a reply')
  assert.equal(await came.locator('.own-words').count(), 0)
  await came.locator('.file-card', { hasText: 'plan.md' }).waitFor()
  await came.locator('.sent-picture img').waitFor()
  await shot('between-came')
  assert.equal(fs.readFileSync(`${dataOf('local-home')}/bots/${other.id}/workspace/files/inbox/plan.md`, 'utf8'), 'Day 1: Alfama')
  await came.locator('.bm-open').click()
  await win.locator('.msg.ask.found', { hasText: 'plan a trip to Lisbon' }).waitFor({ timeout: 20_000 })
  assert.match(await here(), new RegExp(`^#/${busy.id}/t_[\\w-]+/\\d+$`))

  // Its answer arrives in the same block, in its own words, with what it did there to unfold. What the owner wrote went
  // along because the bot asked for that: the block says so, and the other conversation shows it as theirs.
  const back = `!tool message_bot ${JSON.stringify({ bot_id: busy.id, message: '**Lisbon** is planned' })}`
  const asking = `!tool message_bot ${JSON.stringify({ bot_id: other.id, message: back, reply_wanted: true, user_words: true })}`
  await send(asking)
  const answered = win.locator('.msg.ask.is-answered', { hasText: 'is planned' })
  await unfold(win, /^Other answered/, answered)
  // Answered, it folds to its header and the answer's first line in plain words, with no footer; a click opens it whole.
  assert.equal(await answered.locator('.bm-preview').innerText(), 'Lisbon is planned')
  assert.equal(await answered.locator('.bm-q, .bm-body, .bm-foot').count(), 0)
  await shot('between-folded')
  await answered.locator('.bm-fold').click()
  assert.equal(await answered.locator('.bm-body strong').innerText(), 'Lisbon', 'its answer is drawn as a reply is')
  assert.equal(await answered.locator('.bm-what b').innerText(), 'Other')
  assert.equal(await answered.locator('.bm-chip').innerText(), 'Answered')
  assert.equal(await answered.locator('.bm-words').innerText(), 'Your words went with it')
  await answered.locator('.bm-copy', { hasText: 'Copy answer' }).waitFor()
  assert.equal(await win.locator('.msg.between.from', { hasText: 'is planned' }).count(), 0, 'the answer is not shown a second time as a card')
  await answered.locator('summary', { hasText: 'What Other did' }).click()
  await answered.locator('.steps-body', { hasText: 'Other answered without using any tools.' }).waitFor({ timeout: 10_000 })
  await shot('between-answered')
  await answered.locator('.bm-open').click()
  const asked = win.locator('.msg.between.from.found', { hasText: 'is planned' })
  await asked.waitFor({ timeout: 20_000 })
  assert.match(await asked.locator('.own-words-head').innerText(), /^What you wrote to Busy, /)
  assert.equal(await asked.locator('.own-words .between-text').innerText(), asking)
  assert.equal(await asked.locator('.bm-chip').innerText(), 'Answered', 'this bot has written back to it')
  // Its answer, on its own side, says it answers that message, and is drawn as a reply is.
  const answer = win.locator('.msg.between.to', { hasText: 'is planned' })
  assert.equal(await answer.locator('.bm-what').innerText(), 'Busy · Reply from Other')
  await answer.locator('.bm-chip', { hasText: 'Read' }).waitFor({ timeout: 20_000 })
  assert.equal(await answer.locator('.bm-body strong').innerText(), 'Lisbon')
  await shot('between-own-words')
  // From that end, the question opens where it was asked: the line it is behind comes open, and it is in view and marked.
  await win.locator('.msg.between.from', { hasText: 'is planned' }).locator('.bm-open').click()
  await win.locator('.how .msg.between.to.found', { hasText: 'is planned' }).waitFor({ timeout: 20_000 })
  assert.equal(await win.locator('.how details[open]').count(), 1, 'only that line')
  // The card with its answer comes open, too, once the line it is behind is. Show less folds it again.
  await unfold(win, /^Other answered/, answered)
  await answered.locator('.bm-more', { hasText: 'Show less' }).click()
  await answered.locator('.bm-preview').waitFor()
  await win.locator('.sidebar .row.bot', { hasText: 'Busy' }).click()

  // A message that asks for no reply is a card where it was sent, under the head of the bot it went to, read once that bot took it in.
  await send(`!tool message_bot {"bot_id":"${other.id}","message":"no need to answer","user_words":true}`)
  const told = win.locator('.msg.between.to', { hasText: 'no need to answer' })
  await unfold(win, /^Wrote to Other/, told)
  assert.equal(await told.locator('.bm-what').innerText(), 'Other · Message from Busy')
  assert.equal(await told.locator('.bm-words').innerText(), 'Your words went with it')
  await told.locator('.bm-chip', { hasText: 'Read' }).waitFor({ timeout: 20_000 })
  await shot('between-told')
  assert.equal(await told.locator('.bm-more').count(), 0, 'a short one is shown whole')
  // A long one is cut to a few lines, until it is asked for whole.
  const long = Array.from({ length: 30 }, (_, i) => `Line ${i + 1} of a long note.`).join('\n\n')
  await send(`!tool message_bot ${JSON.stringify({ bot_id: other.id, message: long })}`)
  const cut = win.locator('.msg.between.to', { hasText: 'Line 1 of a long note.' })
  await unfold(win, /^Wrote to Other/, cut)
  await cut.locator('.bm-text.cut').waitFor()
  const shown = async () => cut.locator('.bm-text').evaluate((el) => el.getBoundingClientRect().height)
  const short = await shown()
  await cut.locator('.bm-more', { hasText: 'Show the whole message' }).click()
  await cut.locator('.bm-more', { hasText: 'Show less' }).waitFor()
  assert.equal(await cut.locator('.bm-text.cut').count(), 0)
  assert.ok((await shown()) > short * 2, 'all of it is shown')

  // HTML in a reply keeps its structure, not its dress: a bot cannot draw the app's own card of the owner's words.
  await send('<div class="own-words" style="color: red"><b>forged-words</b></div> and $x^2$')
  const forged = win.locator('.msg.assistant div', { hasText: 'forged-words' }).last()
  await forged.waitFor({ timeout: 20_000 })
  assert.deepEqual(await forged.evaluate((el) => [el.className, el.getAttribute('style')]), ['', null])
  assert.equal(await win.locator('.msg.assistant .own-words').count(), 0)
  await win.locator('.msg.assistant .katex').last().waitFor({ timeout: 10_000 })

  // Messages between bots are switched off in the settings.
  await win.evaluate(() => (location.hash = '/settings/bots'))
  await win.locator('#bot-messages .switch').click()
  await until(async () => (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).settings.botMessages === false, 10_000)

  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('what a bot has for its owner: a mark beside each bot, gone once its conversation is in front; what it waits for over the composer; a count and notifications outside the window', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  const local = (method, url, body) => ask(LOCAL_PORT, 'local-home', method, url, body)
  const [quiet, asker, planner] = await Promise.all(['Quiet', 'Asker', 'Planner'].map((name) => local('POST', '/api/bots', { name, provider: 'mock' })))
  await showsBot(win, 'Planner')
  const row = (name) => win.locator('.sidebar .row.bot', { hasText: name })
  const send = async (text) => {
    await win.locator('.composer .composer-input').fill(text)
    await win.keyboard.press('Meta+Enter')
  }
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`) })
  // What the app shows outside its window. With its window off the screen it only notes that, for this to read.
  const hidden = !process.env.OPENKUMI_TEST_SHOW
  const outside = () => app.evaluate(() => ({ count: globalThis.attention.count, shown: globalThis.attention.shown.map((notice) => `${notice.title} | ${notice.body}`) }))
  /** The notifications about the bots made here: the tests before left bots of their own, some with something for their owner. */
  const shown = async () => (await outside()).shown.filter((notice) => /^(Asker|Planner)\b/.test(notice))
  /** How many of those bots the icon counted before anything happened here, once the window had said. */
  let counted = 0
  if (hidden) {
    let last = -1
    await until(async () => {
      const was = last
      last = (await outside()).count
      return was === last
    }, 10_000)
    counted = last
  }
  // Tests keep the window off the screen, where nothing in it counts as looked at: from here on it says it is in front.
  const inFront = () =>
    win.evaluate(() => {
      document.hasFocus = () => true
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
      dispatchEvent(new Event('focus'))
    })
  await win.locator('.sidebar .row.bot', { hasText: 'Kumi' }).first().click()

  // Things happen in other bots' conversations while the window shows Kumi's: each bot wears a mark for it.
  await local('POST', `/api/bots/${quiet.id}/messages`, { text: 'hello' })
  await row('Quiet').locator('.dot.new').waitFor({ timeout: 30_000 })
  assert.equal(await row('Quiet').locator('.time').count(), 1, 'when it happened stays beside the dot')
  await local('POST', `/api/bots/${asker.id}/messages`, { text: '!tool notify_user {"kind":"answer","reason":"Which flight to book"}' })
  await row('Asker').locator('.pill.mark.warn', { hasText: 'Needs you' }).waitFor({ timeout: 30_000 })
  assert.equal(await row('Asker').getAttribute('title'), 'Needs you: Which flight to book')
  await local('POST', `/api/bots/${planner.id}/messages`, { text: '!tool notify_user {"kind":"read","reason":"Design review moved to 3 pm"}' })
  await row('Planner').locator('.pill.mark.new', { hasText: 'Read this' }).waitFor({ timeout: 30_000 })
  assert.equal(await row('Planner').getAttribute('title'), 'Read this: Design review moved to 3 pm')
  await shot('attention-marks')

  // Outside the window: the app's icon counts the three, and the two that cannot wait are notified.
  if (hidden) {
    await until(async () => (await outside()).count === counted + 3, 10_000)
    assert.deepEqual(await shown(), ['Asker needs you | Which flight to book', 'Planner: read this | Design review moved to 3 pm'])
    // A notification that is clicked opens its bot.
    await app.evaluate((_, id) => globalThis.attention.click(id), planner.id)
    await until(async () => (await win.evaluate(() => location.hash)) === `#/${planner.id}`, 10_000)
  } else {
    await row('Planner').click()
  }

  // A conversation in front of its owner is read: what was to be read is no longer marked, here or on the icon.
  await win.locator('.msg.assistant').first().waitFor()
  await inFront()
  await row('Planner').locator('.pill').waitFor({ state: 'detached', timeout: 10_000 })
  await until(async () => (await local('GET', '/api/state')).threads.find((t) => t.botId === planner.id).flag === null, 10_000)
  if (hidden) await until(async () => (await outside()).count === counted + 2, 10_000)

  // What a bot waits for is said over the composer. Reading it is not answering it: it stays until it is cleared, or the owner writes.
  await row('Asker').click()
  const strip = win.locator('.needs-you')
  await strip.waitFor()
  assert.match(await strip.innerText(), /^Asker needs you: Which flight to book\s*Clear$/)
  await shot('attention-needs-you')
  await until(async () => { const t = (await local('GET', '/api/state')).threads.find((t) => t.botId === asker.id); return t.readTo === t.told }, 10_000)
  assert.equal(await row('Asker').locator('.pill.mark.warn').count(), 1)
  await strip.getByRole('button', { name: 'Clear' }).click()
  await strip.waitFor({ state: 'detached' })
  await row('Asker').locator('.pill').waitFor({ state: 'detached' })
  await send('!tool notify_user {"kind":"answer","reason":"Go ahead?"}')
  await strip.filter({ hasText: 'Go ahead?' }).waitFor({ timeout: 30_000 })
  await send('yes')
  await strip.waitFor({ state: 'detached' })
  await win.locator('.msg.assistant', { hasText: 'Echo: yes' }).waitFor({ timeout: 30_000 })
  // What it says while its owner looks at it is read as it comes.
  await until(async () => { const t = (await local('GET', '/api/state')).threads.find((t) => t.botId === asker.id); return t.status === 'idle' && t.readTo === t.told }, 10_000)
  assert.equal(await row('Asker').locator('.dot.new, .pill').count(), 0)

  // What a bot asks with ask_user is answered on a card at the end of the conversation, in place of the line that
  // only says it waits: one question in front at a time, its options to press, and the composer for an answer of one's own.
  const asked = {
    questions: [
      { question: 'Which flight should I book?', header: 'Flight', options: [{ label: 'Lufthansa, 9:40', description: 'Direct, 212 €, lands 11:05' }, { label: 'Iberia, 11:15', description: 'One stop in Madrid, 168 €' }] },
      { question: 'Which extras do you want with it?', header: 'Extras', options: ['Checked bag', 'Seat by the window', 'Meal'], multiple: true },
      { question: 'Who travels with you?' },
    ],
  }
  await send(`!tool ask_user ${JSON.stringify(asked)}`)
  const card = win.locator('.scroller .questions.in-chat')
  await card.waitFor({ timeout: 30_000 })
  assert.equal(await strip.count(), 0)
  await row('Asker').locator('.pill.mark.warn', { hasText: 'Needs you' }).waitFor()
  assert.equal(await row('Asker').getAttribute('title'), 'Needs you: Which flight should I book?')
  // While it waits, the card is where it asked, and the last thing in the conversation.
  assert.equal(await win.locator('.msg.asked').count(), 0)
  assert.equal(await card.evaluate((el) => !el.nextElementSibling?.matches('.msg')), true)
  assert.match(await card.locator('.questions-head').innerText(), /^Asker asks · Flight\s+1 of 3$/i)
  const sendAnswers = card.getByRole('button', { name: 'Send answers' })
  await shot('questions-one-of-several')
  // One answer chosen goes on to the next question by itself, and stays over it as a line, to change.
  await card.getByRole('radio', { name: /Iberia/ }).click()
  await card.locator('.question-text', { hasText: 'Which extras' }).waitFor()
  assert.match(await card.locator('.question-done').innerText(), /^Flight: Iberia, 11:15\s+Change$/)
  // Several are ticked; another is written in the composer, which says what it answers.
  await card.getByRole('checkbox', { name: 'Checked bag' }).click()
  await card.getByRole('checkbox', { name: 'Meal' }).click()
  const composer = win.locator('.composer .composer-input')
  await composer.fill('Half written to the bot')
  await card.locator('.question-option.own').click()
  assert.match(await win.locator('.composer-answering').innerText(), /^Your answer · Extras, 2 of 3$/)
  assert.equal(await composer.evaluate((field) => field === document.activeElement && field.textContent === ''), true)
  await composer.fill('A vegetarian one')
  assert.match(await card.locator('.question-option.own').innerText(), /Writing your answer below/)
  await shot('questions-any-that-fit')
  // Enter goes on; one with nothing to choose from is written in the composer still.
  await composer.press('Enter')
  await card.locator('.question-text', { hasText: 'Who travels with you?' }).waitFor()
  assert.equal(await card.locator('.question-option:not(.own)').count(), 0)
  // With no name of its own, the question says what is answered.
  assert.match(await win.locator('.composer-answering').innerText(), /^Your answer · Who travels with you\?, 3 of 3$/)
  assert.equal(await written(composer), '')
  assert.equal(await card.locator('.question-done').count(), 2)
  // Back at a question, the composer writes a message again, with what was in it; what was answered is kept.
  await card.getByRole('button', { name: 'Back' }).click()
  assert.equal(await win.locator('.composer-answering').count(), 0)
  assert.equal(await written(composer), 'Half written to the bot')
  assert.equal(await card.getByRole('checkbox', { name: 'Meal' }).getAttribute('aria-checked'), 'true')
  assert.match(await card.locator('.question-option.own').innerText(), /“A vegetarian one”/)
  await card.getByRole('button', { name: 'Next' }).click()
  await card.locator('.question-text', { hasText: 'Who travels with you?' }).waitFor()
  await sendAnswers.click()
  // The answers are a message from the owner: the card and the mark go, and the bot goes on with them.
  await card.waitFor({ state: 'detached' })
  await win.locator('.msg.assistant', { hasText: 'Echo: Which flight should I book?' }).waitFor({ timeout: 30_000 })
  // Where they are, the conversation shows the questions with what was answered, in place of the message they went as.
  const record = win.locator('.msg.asked.answered').last()
  assert.match(await record.innerText(), /^You answered\s+\S.*\s+Flight\s+Which flight should I book\?\s+Iberia, 11:15\s+Extras\s+Which extras do you want with it\?\s+Checked bag, Meal, “A vegetarian one”\s+Who travels with you\?\s+Skipped$/is)
  assert.equal(await win.locator('.msg.user', { hasText: '→' }).count(), 0)
  // Unfolded, every option, those chosen checked.
  await record.locator('.asked-head').click()
  assert.deepEqual(await record.locator('.asked-options li.on').allInnerTexts(), ['Iberia, 11:15', 'Checked bag', 'Meal'])
  assert.equal(await record.getByRole('listitem', { name: 'Iberia, 11:15, your answer' }).count(), 1)
  assert.equal(await record.locator('.asked-options li').count(), 5)
  await row('Asker').locator('.pill').waitFor({ state: 'detached', timeout: 10_000 })
  await composer.fill('')
  await shot('questions-answered')
  // One question alone is sent from where it stands, and cleared like the line was: then it says it was not answered.
  await send(`!tool ask_user ${JSON.stringify({ questions: [{ question: 'Book it now?', options: ['Yes, book it', 'Not yet'] }] })}`)
  await card.locator('.question-text', { hasText: 'Book it now?' }).waitFor({ timeout: 30_000 })
  const sendAnswer = card.getByRole('button', { name: 'Send answer', exact: true })
  assert.equal(await sendAnswer.isDisabled(), true, 'nothing to send until something is answered')
  await shot('questions-one')
  await card.getByRole('button', { name: 'Clear this without answering' }).click()
  await card.waitFor({ state: 'detached' })
  await row('Asker').locator('.pill').waitFor({ state: 'detached' })
  assert.match(await win.locator('.msg.asked:not(.answered)').last().innerText(), /^Asked you · not answered\s+Book it now\?$/i)
  await send(`!tool ask_user ${JSON.stringify({ questions: [{ question: 'Book it now?', options: ['Yes, book it', 'Not yet'] }] })}`)
  await card.locator('.question-text', { hasText: 'Book it now?' }).waitFor({ timeout: 30_000 })
  await card.getByRole('radio', { name: 'Yes, book it' }).click()
  await sendAnswer.click()
  await win.locator('.msg.assistant', { hasText: 'Echo: Book it now?' }).waitFor({ timeout: 30_000 })
  assert.match(await win.locator('.msg.asked.answered').last().innerText(), /Book it now\?\s+Yes, book it$/i)
  await until(async () => { const t = (await local('GET', '/api/state')).threads.find((t) => t.botId === asker.id); return t.status === 'idle' && t.readTo === t.told }, 10_000)

  // Opening the last of them leaves nothing on the icon.
  await row('Quiet').click()
  await row('Quiet').locator('.dot.new').waitFor({ state: 'detached', timeout: 10_000 })
  if (hidden) await until(async () => (await outside()).count === counted, 10_000)

  // Notifications are switched off in the settings, for this device: the icon still counts.
  await win.evaluate(() => (location.hash = '/settings/general'))
  await win.locator('#notifications .switch').click()
  const before = hidden ? (await shown()).length : 0
  await local('POST', `/api/bots/${planner.id}/messages`, { text: '!tool notify_user {"kind":"read","reason":"Rain at five"}' })
  await until(async () => (await local('GET', '/api/state')).threads.find((t) => t.botId === planner.id).flag?.reason === 'Rain at five', 30_000)
  if (hidden) {
    await until(async () => (await outside()).count === counted + 1, 10_000)
    assert.equal((await shown()).length, before, 'nothing more was shown')
  }
  await win.locator('#notifications .switch').click()

  // On a Mac the app stays in the Dock when its window is closed, with the bots at work: the window is only put
  // away, so the icon goes on counting and what cannot wait is still notified. It closes when the app quits.
  if (hidden && process.platform === 'darwin') {
    const windows = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
    await local('POST', `/api/bots/${asker.id}/messages`, { text: '!tool notify_user {"kind":"answer","reason":"Still there?"}' })
    await until(async () => (await shown()).includes('Asker needs you | Still there?'), 30_000)
    assert.equal(await windows(), 1)
    assert.equal((await outside()).count, counted + 2)
  }

  for (const made of [quiet, asker, planner]) await local('DELETE', `/api/bots/${made.id}`)
  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('reactions: an emoji picked under a reply goes on it and comes off again, the bot is told of it, and what the bot put on its owner’s message sits on its corner', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  const local = (method, url, body) => ask(LOCAL_PORT, 'local-home', method, url, body)
  const reactor = await local('POST', '/api/bots', { name: 'Reactor', provider: 'mock' })
  await showsBot(win, 'Reactor')
  await win.locator('.sidebar .row.bot', { hasText: 'Reactor' }).click()
  await win.locator('.empty h1', { hasText: 'Reactor' }).waitFor()
  const send = async (text) => {
    await win.locator('.composer .composer-input').fill(text)
    await win.keyboard.press('Meta+Enter')
  }
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`) })
  const owners = async () => {
    const thread = (await local('GET', '/api/state')).threads.find((t) => t.botId === reactor.id && !t.parentId && !t.archivedAt)
    return (await local('GET', `/api/threads/${thread.id}`)).items.filter((i) => i.data.type === 'reaction' && i.data.by === 'user').map((i) => i.data.emoji)
  }

  // The bot puts an emoji on what its owner said: it sits on the corner of their message, and the call is not listed as a step.
  await send('!tool react {"emoji":"🎉"}')
  const badge = win.locator('.msg.user .reaction-badge')
  await badge.waitFor({ timeout: 30_000 })
  assert.equal(await badge.innerText(), '🎉')
  assert.equal(await badge.getAttribute('title'), 'Reactor reacted')
  await win.locator('.msg.assistant', { hasText: 'Tool result: Done' }).waitFor()
  assert.equal(await win.locator('.how').count(), 0)

  // Under a reply, React opens the emoji to pick from; one picked goes on it and stays in view.
  await send('Find me flights to Lisbon')
  const reply = win.locator('.msg.assistant', { hasText: 'Echo: Find me flights to Lisbon' })
  await reply.waitFor({ timeout: 30_000 })
  await reply.hover()
  await reply.getByRole('button', { name: 'React', exact: true }).click()
  const strip = reply.locator('.reaction-strip')
  await strip.waitFor()
  assert.deepEqual(await strip.locator('button').allInnerTexts(), ['👍', '👎', '❤️', '😂', '🎉', '🙏'])
  await shot('reaction-strip')
  // Escape closes it, with nothing picked.
  await win.keyboard.press('Escape')
  await strip.waitFor({ state: 'detached' })
  assert.deepEqual(await owners(), [])
  await reply.hover()
  await reply.getByRole('button', { name: 'React', exact: true }).click()
  await strip.getByRole('button', { name: '👍' }).click()
  await strip.waitFor({ state: 'detached' })
  assert.equal(await win.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'React', 'the keyboard stays on React once one is picked')
  const chip = reply.locator('.reaction-chip')
  await until(async () => (await chip.count()) === 1 && (await chip.innerText()) === '👍', 10_000)
  await until(async () => (await owners()).join() === '👍', 10_000)
  // Another takes its place; the one that stands is marked in the strip.
  await reply.hover()
  await reply.getByRole('button', { name: 'React', exact: true }).click()
  assert.equal(await strip.getByRole('button', { name: '👍' }).getAttribute('aria-pressed'), 'true')
  await strip.getByRole('button', { name: '❤️' }).click()
  await until(async () => (await chip.innerText()) === '❤️' && (await owners()).join() === '👍,❤️', 10_000)
  await win.mouse.move(0, 0)
  await shot('reaction-chip')
  assert.equal(await chip.evaluate((el) => getComputedStyle(el).opacity), '1', 'it stays in view when the pointer is elsewhere')

  // The bot hears of it with the next message.
  await send('!sent')
  await win.locator('.msg.assistant', { hasText: '❤️ on your reply “Echo: Find me flights to Lisbon”' }).waitFor({ timeout: 30_000 })

  // Pressed, the emoji comes off.
  await chip.click()
  await chip.waitFor({ state: 'detached' })
  await until(async () => (await owners()).join() === '👍,❤️,', 10_000)

  await local('DELETE', `/api/bots/${reactor.id}`)
})

test('proactive updates: switched on in a bot’s settings, a look writes into its conversation under a line that says so, and what it follows is stopped from there', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  const local = (method, url, body) => ask(LOCAL_PORT, 'local-home', method, url, body)
  const minder = await local('POST', '/api/bots', { name: 'Minder', provider: 'mock', webSearch: true })
  await showsBot(win, 'Minder')
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`), fullPage: true })
  const send = async (text) => {
    await win.locator('.composer .composer-input').fill(text)
    await win.keyboard.press('Meta+Enter')
  }
  const items = async () => {
    const thread = (await local('GET', '/api/state')).threads.find((t) => t.botId === minder.id && !t.parentId && !t.archivedAt)
    return (await local('GET', `/api/threads/${thread.id}`)).items
  }
  const bot = async () => (await local('GET', '/api/state')).bots.find((b) => b.id === minder.id)

  // The owner says something with a date in it; the scripted model is told what its next look finds.
  await win.locator('.sidebar .row.bot', { hasText: 'Minder' }).click()
  await win.locator('.empty h1', { hasText: 'Minder' }).waitFor()
  await send('I will send the Acme invoice by Friday, promise')
  await win.locator('.msg.assistant', { hasText: 'Echo: I will send the Acme invoice' }).waitFor({ timeout: 30_000 })
  const promise = (await items()).find((i) => i.data.type === 'message' && i.data.role === 'user')
  const found = { search: 'acme invoice', things: [{ title: 'Acme invoice', note: 'November retainer', due: '2099-01-05', because: [promise.id] }], say: { text: 'The Acme invoice is due soon. Did it go out, or shall I draft it?', because: [promise.id], thing: 'Acme invoice', sources: [{ title: 'acme.example', url: 'https://acme.example/invoices' }] } }
  await send(`!proactive ${JSON.stringify(found)}`)
  await win.locator('.msg.assistant', { hasText: 'Echo: !proactive' }).waitFor({ timeout: 30_000 })

  // Any bot but the main assistant starts with them off: its settings show the switch, and nothing else of them.
  const settingsOf = () => win.evaluate((id) => (location.hash = `/settings/bots/${id}/bot`), minder.id)
  await settingsOf()
  const section = win.locator('.set-section', { hasText: 'Proactive updates' })
  const toggle = section.getByRole('switch', { name: 'Send proactive updates' })
  await toggle.waitFor()
  assert.equal(await toggle.isChecked(), false)
  assert.equal(await section.locator('.set-row').count(), 1)
  assert.equal(await section.getByRole('button', { name: 'Look now' }).count(), 0)
  await toggle.click()
  await section.locator('#bot-proactive-looks').waitFor()
  await until(async () => (await bot()).proactive.on === true, 10_000)
  // How things stand is the note at the foot of the section; what the bot keeps an eye on and its looks are a page each, behind a row.
  await until(async () => /Minder has not looked yet · next look about (tomorrow )?\d\d:\d\d\. It only reads; it changes nothing\.$/.test(await section.locator('.set-note p').innerText()), 10_000)
  assert.match(await section.locator('#bot-proactive-pace').innerText(), /Automatic starts at twice a day and adjusts once a week/)
  assert.equal((await section.locator('#bot-proactive-things').innerText()).replace(/\s+/g, ' ').trim(), 'Keeping an eye on 0')
  assert.equal((await section.locator('#bot-proactive-looks').innerText()).replace(/\s+/g, ' ').trim(), 'Recent looks None yet')
  assert.deepEqual(await section.getByLabel('How often').locator('option').allInnerTexts(), ['Automatic · twice a day', 'Every other day', 'Once a day', 'Twice a day', '3 times a day', '4 times a day'])

  // Look now: what it found is among what it keeps an eye on, and among its looks.
  await section.getByRole('button', { name: 'Look now' }).click()
  await until(async () => (await section.locator('#bot-proactive-things .set-value').innerText()) === '1', 30_000)
  assert.match(await section.locator('.set-note p').innerText(), /^Last looked today \d\d:\d\d · wrote to you · next look about .*\. It only reads; it changes nothing\.$/)
  assert.match(await section.locator('#bot-proactive-looks').innerText(), /Recent looks\s+Today \d\d:\d\d/)
  // Written while its conversation was not in front: the bot has something new.
  await win.locator('.sidebar .row.bot', { hasText: 'Minder' }).locator('.dot.new').waitFor({ timeout: 10_000 })
  await shot('proactive-settings')

  // Its looks, by day, and where the first weekly review stands.
  await section.locator('#bot-proactive-looks').click()
  await win.locator('.set-head .crumbs', { hasText: 'Recent looks' }).waitFor()
  // The page fetches its looks as it opens.
  await until(async () => (await win.locator('.set-section h2').allInnerTexts()).join() === 'Today,Last weekly review', 10_000)
  assert.match(await win.locator('.look-line').first().innerText(), /^\d\d:\d\d\s+Wrote: “The Acme invoice is due soon\. Did it go out, or shall I draft it\?”\s+Looked up 1 thing$/)
  assert.match(await win.locator('.set-section', { hasText: 'Last weekly review' }).innerText(), /None yet\s+The first weekly review is /)
  await shot('proactive-looks')

  // What it keeps an eye on: a row for the invoice, and ⓘ for all there is to know about it.
  await win.locator('.set-back').click()
  await section.locator('#bot-proactive-things').click()
  await win.locator('.set-head .crumbs', { hasText: 'Keeping an eye on' }).waitFor()
  const thing = win.locator('.thing-row', { hasText: 'Acme invoice' })
  assert.match(await thing.innerText(), /^Acme invoice\s+Due 5 Jan 2099 · from earlier today$/)
  assert.deepEqual(await win.locator('.set-section h2').allInnerTexts(), ['Later'])
  await thing.getByRole('button', { name: 'About Acme invoice' }).click()
  const sheet = win.getByRole('dialog', { name: 'Acme invoice' })
  assert.match(await sheet.locator('.thing-facts').innerText(), /^Due\s+\w+day 5 Jan 2099\s+Looks again\s+.+\s+Noted\s+Earlier today$/)
  assert.equal(await sheet.locator('.thing-note').innerText(), 'November retainer')
  await shot('proactive-thing')
  // Go to the message shows the message it comes from, in its conversation.
  await sheet.getByRole('button', { name: 'Go to the message' }).click()
  await win.locator(`.msg.user.found[data-item="${promise.id}"]`).waitFor({ timeout: 10_000 })

  // In the conversation it is the bot's message, under a line that says nobody asked, with the page it looked at.
  await win.evaluate((id) => (location.hash = `/${id}`), minder.id)
  const update = win.locator('.msg.assistant.proactive')
  await update.waitFor({ timeout: 30_000 })
  assert.match(await update.locator('.pu-line').innerText(), /Proactive update\s*·\s*from earlier today\s*·\s*looked it up\s*\d\d:\d\d$/)
  assert.match(await update.locator('.md').innerText(), /^The Acme invoice is due soon\. Did it go out, or shall I draft it\?$/)
  assert.equal(await update.locator('a.pu-source').getAttribute('href'), 'https://acme.example/invoices')
  assert.equal((await update.locator('a.pu-source').innerText()).trim(), 'acme.example')
  await shot('proactive-update')
  // The day it goes back to shows the message it goes back to.
  await update.getByRole('button', { name: 'from earlier today' }).click()
  await win.locator(`.msg.user.found[data-item="${promise.id}"]`).waitFor({ timeout: 10_000 })

  // Stop following this: the update says so from then on, and the list in the settings lets go of it.
  await update.hover()
  await update.getByRole('button', { name: 'Stop following this' }).click()
  await update.locator('.pu-stopped', { hasText: 'No longer following this' }).waitFor({ timeout: 10_000 })
  assert.equal((await items()).find((i) => i.data.proactive).data.proactive.stopped, true)
  await shot('proactive-stopped')
  await win.evaluate((id) => (location.hash = `/settings/bots/${id}/bot/things`), minder.id)
  await win.locator('#bot-things-none', { hasText: 'Nothing yet' }).waitFor({ timeout: 10_000 })
  await settingsOf()

  // A pace of the owner's own is kept as chosen, and switching them off leaves only the switch.
  await section.getByLabel('How often').selectOption({ label: 'Once a day' })
  await until(async () => (await bot()).proactive.pace === 1, 10_000)
  // Automatic no longer says where it stands, once the window has heard of the change.
  await until(async () => (await section.getByLabel('How often').locator('option').first().innerText()) === 'Automatic', 10_000)
  await toggle.click()
  await until(async () => (await bot()).proactive.on === false, 10_000)
  await section.locator('#bot-proactive-looks').waitFor({ state: 'detached' })

  await local('DELETE', `/api/bots/${minder.id}`)
})

test('automations: made on their page, listed under their bot, run, and each run opened from the automation’s page', async () => {
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  win.on('dialog', (dialog) => dialog.accept())
  const helper = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Helper', provider: 'mock' })
  const here = () => win.evaluate(() => location.hash)
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`) })

  // They have a tab of their own on the sidebar's rail, whose page says who may do what.
  await win.locator('.rail-tab[data-tab="automations"]').click()
  await win.locator('.heading', { hasText: 'Automations' }).waitFor()
  assert.match(await win.locator('.set-intro').first().innerText(), /🤖 Kumi, your first bot, is the main assistant/)
  await win.locator('.set-row', { hasText: 'No automations yet' }).waitFor()

  // A new one: a bot, a prompt, and a time on chosen days.
  await win.getByRole('button', { name: 'New automation' }).click()
  await win.getByLabel('Bot', { exact: true }).selectOption(helper.id)
  await win.getByLabel('Name', { exact: true }).fill('Morning brief')
  await win.getByLabel('Prompt', { exact: true }).fill('Say good morning')
  await win.getByLabel('Time', { exact: true }).fill('07:30')
  for (const day of ['Monday', 'Wednesday', 'Friday']) await win.getByRole('button', { name: day, exact: true }).click()
  await shot('automation-new')
  await win.getByRole('button', { name: 'Create automation' }).click()
  // Listed in one line under the bot that does it: when it runs, when next, and that it has not run yet.
  const section = win.locator('.automations-bot', { hasText: 'Helper' })
  const card = section.locator('.automation-row', { hasText: 'Morning brief' })
  await card.waitFor()
  assert.match(await card.innerText(), /^Morning brief\s+Mon, Wed, Fri at 07:30\s+\S.+07:30\s+No runs yet$/)
  assert.match(await section.locator('.automations-bot-head').innerText(), /Helper\s+1 automation · 3 runs a week\s+New$/)
  assert.match(await win.locator('.automations-summary').innerText(), /^1 automation from 1 bot · about 3 runs a week · next: Morning brief, .+07:30$/)
  // The explanation moves below the list.
  assert.match(await win.locator('.set-intro').last().innerText(), /your first bot, is the main assistant/)
  const [automation] = await ask(LOCAL_PORT, 'local-home', 'GET', '/api/automations')
  assert.deepEqual([automation.botId, automation.createdBy, automation.trigger], [helper.id, 'user', { kind: 'time', schedule: { type: 'daily', time: '07:30', days: [1, 3, 5] } }])

  // Today shows the ones that run today (on its line, or under it after 18:00); one that runs more often than once an hour is left out by itself.
  // Ten minutes from now, kept to today (a test run in the last minute before midnight is not one this is about).
  const at = Math.max(Date.now() + 60_000, Math.min(Date.now() + 10 * 60_000, new Date().setHours(23, 59, 0, 0)))
  const soon = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/automations', { botId: helper.id, title: 'Soon', prompt: 'x', trigger: { kind: 'time', schedule: { type: 'once', at } } })
  const often = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/automations', { botId: helper.id, title: 'Often', prompt: 'x', trigger: { kind: 'time', schedule: { type: 'interval', minutes: 10 } } })
  await win.locator('.side-today').click()
  const listed = win.locator('.today-run')
  await listed.filter({ hasText: 'Soon' }).waitFor({ timeout: 10_000 })
  assert.equal(await listed.filter({ hasText: 'Often' }).count(), 0)
  await shot('today-automations')
  // Its menu leaves one out of Today, where it still runs.
  await listed.filter({ hasText: 'Soon' }).click({ button: 'right' })
  await win.getByRole('menuitem', { name: /^Hide from Today/ }).click()
  await listed.filter({ hasText: 'Soon' }).waitFor({ state: 'detached', timeout: 10_000 })
  assert.equal((await ask(LOCAL_PORT, 'local-home', 'GET', '/api/automations')).find((a) => a.id === soon.id).onHome, false)
  await ask(LOCAL_PORT, 'local-home', 'DELETE', `/api/automations/${soon.id}`)
  await win.locator('.rail-tab[data-tab="automations"]').click()
  // On its page the switch says so. One kept off by hand, made daily and switched on, follows the rule again.
  // Renamed with it, so that the window is known to have it before its page opens.
  await ask(LOCAL_PORT, 'local-home', 'PATCH', `/api/automations/${often.id}`, { onHome: false, title: 'Often, kept off' })
  await win.locator('.automation-row', { hasText: 'Often, kept off' }).waitFor()
  await win.evaluate((id) => (location.hash = `/automations/${id}`), often.id)
  const home = win.getByRole('switch', { name: 'Show in Today' })
  assert.equal(await home.isChecked(), false)
  await win.getByLabel('Starts', { exact: true }).selectOption('daily')
  assert.equal(await home.isChecked(), false, 'kept off by hand, whatever starts it')
  await home.click()
  await win.getByRole('button', { name: 'Save', exact: true }).click()
  await win.getByRole('button', { name: 'Saved', exact: true }).waitFor()
  const daily = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/automations')).find((a) => a.id === often.id)
  assert.deepEqual([daily.trigger.schedule.type, daily.onHome], ['daily', null])
  await ask(LOCAL_PORT, 'local-home', 'DELETE', `/api/automations/${often.id}`)
  await win.evaluate(() => (location.hash = '/automations'))

  // The bot's settings have a tab of its own automations, counted on the tab, with the same line, not a section of the Bot tab; New automation there is for that bot.
  await win.evaluate((id) => (location.hash = `/settings/bots/${id}`), helper.id)
  const settings = win.locator('.set-view')
  await settings.locator('.set-section h2', { hasText: 'Browser' }).waitFor()
  assert.equal(await settings.locator('.set-section h2', { hasText: 'Automations' }).count(), 0)
  await settings.getByRole('tab', { name: /^Automations/ }).click()
  await settings.locator('.tabbar .active', { hasText: 'Automations' }).waitFor()
  assert.match(await settings.locator('.tabbar .active').innerText(), /^Automations\s*1$/)
  assert.match(await settings.locator('.automation-row', { hasText: 'Morning brief' }).innerText(), /^Morning brief\s+Mon, Wed, Fri at 07:30\s+\S.+07:30\s+No runs yet$/)
  assert.match(await settings.locator('.set-intro', { hasText: 'Every bot’s automations' }).innerText(), /^1 automation · about 3 runs a week · next: Morning brief, .+07:30\. Every bot’s automations are together under Automations/)
  await settings.getByRole('button', { name: 'New automation', exact: true }).click()
  await until(async () => (await here()) === `#/automations/new/${helper.id}`, 10_000)
  assert.equal(await win.getByLabel('Bot', { exact: true }).inputValue(), helper.id)
  await win.evaluate(() => (location.hash = '/automations'))
  await card.waitFor()

  // A bot's automations fold away, with when the next one runs beside its name, and stay so on this computer.
  await section.locator('.automations-fold').click()
  await card.waitFor({ state: 'detached' })
  assert.equal(await section.locator('.automations-fold').getAttribute('aria-expanded'), 'false')
  assert.match(await section.locator('.automations-bot-head').innerText(), /1 automation · 3 runs a week · next \S.+07:30/)
  assert.deepEqual(await win.evaluate(() => JSON.parse(localStorage.getItem('openkumi.prefs')).foldedBots), [helper.id])
  await section.locator('.automations-fold').click()
  await card.waitFor()

  // Run now: how the last run went shows beside it; the run is listed on the automation's page, and opens as a thread that leads back to it.
  await card.getByRole('button', { name: 'Run Morning brief now' }).click()
  await until(async () => /^Done, today /.test(await card.locator('.automation-last').innerText().catch(() => '')), 20_000)
  assert.equal(await card.locator('.automation-last .dot.done').count(), 1)
  await shot('automation-list')
  await card.locator('.automation-open').click()
  await win.locator('.set-section', { hasText: 'Runs' }).locator('.automation-run', { hasText: 'Done' }).click()
  await win.locator('.msg.task', { hasText: 'Say good morning' }).waitFor()
  await win.locator('.msg.assistant', { hasText: 'Echo: Say good morning' }).waitFor()
  assert.match(await win.locator('.heading').innerText(), /^Morning brief\nRun of an automation · .+ · Helper$/)
  // Its bot shows it too, as it does a subagent.
  await win.locator('.sidebar .row.sub', { hasText: 'Morning brief' }).waitFor()
  await shot('automation-run')
  await win.getByRole('button', { name: 'Back to the automation' }).click()
  await until(async () => (await here()) === `#/automations/${automation.id}`, 10_000)
  await win.locator('.set-section', { hasText: 'Runs' }).locator('.automation-run', { hasText: 'Done' }).waitFor()
  await shot('automation-page')

  // What came of it reached Helper's conversation, where it opens the run. The bots are listed on their tab.
  await win.locator('.rail-tab[data-tab="bots"]').click()
  await win.locator('.sidebar .row.bot', { hasText: 'Helper' }).click()
  const report = win.locator('.msg.report-card', { hasText: 'Morning brief' })
  await unfold(win, /^Morning brief ran/, report)
  // A card like a notification: a clock face for one that runs at a time of day, what starts it, and the report's first line until it is unfolded.
  assert.equal(await report.locator('.rc-tile.face').count(), 1)
  assert.match(await report.locator('.rc-line').textContent(), /^Mon, Wed, Fri at 07:30( · \d\d:\d\d)?$/)
  assert.match(await report.locator('.rc-preview').innerText(), /Say good morning/)
  await report.locator('.rc-fold').click()
  await report.locator('.rc-body', { hasText: 'Say good morning' }).waitFor()
  assert.equal(await report.locator('.rc-preview').count(), 0)
  await shot('automation-report')
  await report.getByRole('button', { name: 'Open the run' }).click()
  await win.locator('.msg.task', { hasText: 'Say good morning' }).waitFor()

  // Renaming it keeps its next run; switching it off from the list pauses it.
  await win.evaluate((id) => (location.hash = `/automations/${id}`), automation.id)
  await win.getByLabel('Name', { exact: true }).fill('Morning hello')
  await win.getByRole('button', { name: 'Save', exact: true }).click()
  await win.getByRole('button', { name: 'Saved', exact: true }).waitFor()
  const [renamed] = await ask(LOCAL_PORT, 'local-home', 'GET', '/api/automations')
  assert.deepEqual([renamed.title, renamed.nextRunAt], ['Morning hello', automation.nextRunAt])

  // It runs on what its bot runs on until it is given a model of its own, which its place in the list then names.
  assert.equal(renamed.runsOn, null)
  const model = win.getByRole('button', { name: 'Model', exact: true })
  assert.equal(await model.innerText(), 'Same as Helper')
  // It is chosen with the picker the conversation has, whose first choice here is the bot's own model.
  await model.click()
  const pop = win.getByRole('dialog', { name: 'Choose a model' })
  assert.equal(await pop.getByRole('option', { name: /^Same as Helper/ }).getAttribute('aria-selected'), 'true')
  await shot('automation-model-same')
  await pop.getByRole('option', { name: /^Mock 1/ }).click()
  await pop.getByRole('radio', { name: 'Low' }).click()
  await shot('automation-model')
  await win.keyboard.press('Escape')
  assert.match(await model.innerText(), /^Mock 1\s*Low$/)
  await win.getByRole('button', { name: 'Save', exact: true }).click()
  await win.getByRole('button', { name: 'Saved', exact: true }).waitFor()
  assert.deepEqual((await ask(LOCAL_PORT, 'local-home', 'GET', '/api/automations'))[0].runsOn, { provider: 'mock', model: '', effort: 'low' })
  assert.equal((await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).bots.find((b) => b.id === helper.id).effort, '', 'nothing about the bot changed')
  await win.getByRole('button', { name: 'All automations' }).click()
  assert.match(await win.locator('.automation-row', { hasText: 'Morning hello' }).locator('.automation-when-line').innerText(), /^Mon, Wed, Fri at 07:30\s*Mock 1 · Low$/)
  // A bot that named its provider's first model keeps it by its id: the picker shows that one as picked, with its reasoning.
  await ask(LOCAL_PORT, 'local-home', 'PATCH', `/api/automations/${automation.id}`, { runsOn: { provider: 'mock', model: 'mock-1', effort: '' } })
  await win.locator('.automation-row', { hasText: 'Morning hello' }).locator('.pill', { hasText: /^Mock 1$/ }).waitFor()
  // Back to its bot's.
  await win.locator('.automation-open', { hasText: 'Morning hello' }).click()
  await win.getByRole('button', { name: 'Model', exact: true }).click()
  assert.equal(await win.getByRole('option', { name: /^Mock 1/ }).getAttribute('aria-selected'), 'true')
  await win.getByRole('radiogroup', { name: 'Reasoning' }).waitFor()
  await win.getByRole('option', { name: /^Same as Helper/ }).click()
  await win.keyboard.press('Escape')
  await win.getByRole('button', { name: 'Save', exact: true }).click()
  await win.getByRole('button', { name: 'Saved', exact: true }).waitFor()
  assert.equal((await ask(LOCAL_PORT, 'local-home', 'GET', '/api/automations'))[0].runsOn, null)
  await win.getByRole('button', { name: 'All automations' }).click()
  await win.getByRole('switch', { name: 'Morning hello is on' }).click()
  await win.locator('.automation-row', { hasText: 'Morning hello' }).locator('.automation-next', { hasText: /^Paused$/ }).waitFor()

  // Deleting it leaves its runs where they are.
  await win.locator('.automation-open', { hasText: 'Morning hello' }).click()
  await win.getByRole('button', { name: 'Delete', exact: true }).click()
  await win.locator('.set-row', { hasText: 'No automations yet' }).waitFor()
  assert.equal((await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).threads.filter((t) => t.automationId === automation.id).length, 1)

  // One that watches an app, as a bot sets it up: it says what it watches, and "Look now" runs it when that changed.
  const shelf = `${tmp}/shelf.json`
  const put = (items) => fs.writeFileSync(shelf, JSON.stringify({ items }))
  put([{ id: 1, title: 'Bread' }])
  fs.mkdirSync(`${tmp}/superpowers/shelf`)
  fs.writeFileSync(`${tmp}/superpowers/shelf/superpower.json`, JSON.stringify({ name: 'Shelf', categories: ['Tests'], tagline: 'For tests.', summary: 'Shelf for tests.', can: [], mcp: { command: process.execPath, args: [path.resolve(import.meta.dirname, '../../server/test/fixtures/mcp-watch.mjs'), shelf] } }))
  await ask(LOCAL_PORT, 'local-home', 'PUT', `/api/bots/${helper.id}/superpowers/shelf`, { on: true })
  const watch = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/automations', { botId: helper.id, title: 'New on the shelf', prompt: 'Say what is new', trigger: { kind: 'watch', watch: { on: 'tool', tool: 'mcp__shelf__list_items', arguments: { shelf: 'top' }, track: ['id'], every: 30 } } })
  const watching = win.locator('.automation-row', { hasText: 'New on the shelf' })
  assert.match(await watching.innerText(), /When Shelf changes\s+Looks /)
  await watching.locator('.automation-open').click()
  await win.locator('.set-row', { hasText: 'Last look' }).locator('p', { hasText: /^First look, .*1 item now/ }).waitFor()
  assert.match(await win.locator('.set-row', { hasText: /^Watches/ }).innerText(), /Shelf: list items, with \{"shelf":"top"\}\. OpenKumi makes this call itself/)
  assert.equal(await win.getByLabel('Starts', { exact: true }).inputValue(), 'app')
  assert.equal(await win.getByLabel('Tracked fields', { exact: true }).inputValue(), 'id')
  await shot('automation-watch')
  await win.getByRole('button', { name: 'Look now' }).click()
  await win.locator('.set-row', { hasText: 'Last look' }).locator('p', { hasText: /^No change, / }).waitFor()
  put([{ id: 1, title: 'Bread' }, { id: 2, title: 'Milk' }])
  await win.getByRole('button', { name: 'Look now' }).click()
  await win.locator('.set-row', { hasText: 'Last look' }).locator('p', { hasText: /^Changed, .*New: Milk \(2\)/ }).waitFor()
  await win.locator('.set-section', { hasText: 'Runs' }).locator('.automation-run', { hasText: 'Done' }).click()
  // The run shows the prompt, and apart from it what OpenKumi told it had changed.
  assert.match(await win.locator('.msg.task .watch-change').innerText(), /What changed\s+This run was started because what this automation watches changed: Shelf \(mcp__shelf__list_items\)\.\s+What changed since the last look:\s+New: Milk \(2\)/i)
  await shot('automation-watch-run')
  // Looking every 20 minutes instead keeps what it watches, and what it last saw.
  await win.getByRole('button', { name: 'Back to the automation' }).click()
  await win.getByLabel('Looks every', { exact: true }).fill('20')
  await win.getByRole('button', { name: 'Save', exact: true }).click()
  await win.getByRole('button', { name: 'Saved', exact: true }).waitFor()
  const changed = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/automations')).find((a) => a.id === watch.id)
  assert.deepEqual([changed.trigger, changed.lastCheck.outcome], [{ kind: 'watch', watch: { every: 20, track: ['id'], on: 'tool', tool: 'mcp__shelf__list_items', arguments: { shelf: 'top' }, app: 'Shelf' } }, 'changed'])
  await ask(LOCAL_PORT, 'local-home', 'DELETE', `/api/automations/${watch.id}`)


  // The main assistant is marked among the bots.
  await win.evaluate(() => (location.hash = '/settings/bots'))
  await win.locator('.set-link', { hasText: 'Kumi' }).locator('.pill', { hasText: 'Main assistant' }).waitFor()

  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('automations: one set in the form to tell only when there’s news keeps a run that found nothing among its runs', async () => {
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  const helper = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Checker', provider: 'mock' })
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`) })

  // A switch in the form, right after the model, which says what it does and starts off.
  await win.evaluate(() => (location.hash = '/automations/new'))
  await win.getByLabel('Bot', { exact: true }).selectOption(helper.id)
  await win.getByLabel('Name', { exact: true }).fill('School check')
  await win.getByLabel('Prompt', { exact: true }).fill('!say Nothing to report.')
  const row = win.locator('.set-row', { hasText: 'Only when there’s news' })
  assert.match(await row.innerText(), /When a run finds nothing worth telling you, it stays among this automation’s runs and Checker says nothing\. A failed run is always passed on\./)
  const quiet = win.getByRole('switch', { name: 'Only when there’s news' })
  assert.equal(await quiet.isChecked(), false)
  await quiet.click()
  await shot('automation-only-news')
  await win.getByRole('button', { name: 'Create automation' }).click()
  const card = win.locator('.automation-row', { hasText: 'School check' })
  await card.waitFor()
  assert.match(await card.locator('.automation-when-line').innerText(), /^Every day at 08:00\s*Only when there’s news$/)
  const [made] = await ask(LOCAL_PORT, 'local-home', 'GET', '/api/automations')
  assert.equal(made.onlyNews, true)

  // A run that found nothing is listed as such, and nothing reaches Checker's conversation.
  await card.getByRole('button', { name: 'Run School check now' }).click()
  await until(async () => /^Nothing new, today /.test(await card.locator('.automation-last').innerText().catch(() => '')), 20_000)
  assert.equal(await card.locator('.automation-last .dot.quiet').count(), 1)
  await shot('automation-nothing-new')
  await new Promise((r) => setTimeout(r, 300))
  const conversation = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).threads.find((t) => t.botId === helper.id && t.kind === 'chat' && !t.archivedAt)
  const { items } = await ask(LOCAL_PORT, 'local-home', 'GET', `/api/threads/${conversation.id}`)
  assert.ok(!items.some((i) => i.data.source === 'automation'), 'Checker was told nothing')

  // Turned off in the form: the list stops saying it, and a run with something to say is done, beside the one that found nothing.
  await card.locator('.automation-open').click()
  await win.locator('.set-section', { hasText: 'Runs' }).locator('.automation-run', { hasText: 'Nothing new' }).waitFor()
  assert.equal(await quiet.isChecked(), true)
  await quiet.click()
  await win.getByLabel('Prompt', { exact: true }).fill('Say good morning')
  await win.getByRole('button', { name: 'Save', exact: true }).click()
  await win.getByRole('button', { name: 'Saved', exact: true }).waitFor()
  assert.equal((await ask(LOCAL_PORT, 'local-home', 'GET', '/api/automations'))[0].onlyNews, false)
  await win.getByRole('button', { name: 'Run now' }).click()
  const runs = win.locator('.set-section', { hasText: 'Runs' }).locator('.automation-run')
  await until(async () => (await runs.allInnerTexts()).map((text) => /Running|Done|Nothing new/.exec(text)?.[0]).join() === 'Done,Nothing new', 20_000)
  await win.getByRole('button', { name: 'All automations' }).click()
  assert.doesNotMatch(await card.innerText(), /Only when there’s news/)

  // A run that failed puts its automation under "Needs a look", above the bots, saying whose it is and what went wrong.
  const broken = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/automations', { botId: helper.id, title: 'Broken check', prompt: '!fail Broken on purpose', trigger: { kind: 'time', schedule: { type: 'daily', time: '09:00', days: [] } } })
  await ask(LOCAL_PORT, 'local-home', 'POST', `/api/automations/${broken.id}/run`)
  const attention = win.locator('.set-section', { has: win.locator('h2', { hasText: /^Needs a look$/ }) })
  await attention.locator('.automation-problem', { hasText: /^The last run failed, today / }).waitFor({ timeout: 20_000 })
  assert.match(await attention.locator('.automation-when-line').innerText(), /^Checker ·\s*The last run failed, today /)
  assert.equal(await win.locator('.automations-bot', { hasText: 'Checker' }).locator('.automation-row', { hasText: 'Broken check' }).locator('.automation-last .dot.bad').count(), 1)
  await shot('automation-needs-look')
  // Once a run goes well, it no longer does.
  await ask(LOCAL_PORT, 'local-home', 'PATCH', `/api/automations/${broken.id}`, { prompt: 'Say hello' })
  await ask(LOCAL_PORT, 'local-home', 'POST', `/api/automations/${broken.id}/run`)
  await attention.waitFor({ state: 'detached', timeout: 20_000 })
  await ask(LOCAL_PORT, 'local-home', 'DELETE', `/api/automations/${broken.id}`)

  await ask(LOCAL_PORT, 'local-home', 'DELETE', `/api/automations/${made.id}`)
  await ask(LOCAL_PORT, 'local-home', 'DELETE', `/api/bots/${helper.id}`)
  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('automations: every so often, only between two times, chosen in the form', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  win.on('dialog', (dialog) => dialog.accept())
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`), fullPage: true })
  const helper = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).bots.find((b) => b.name === 'Helper') ?? (await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Helper', provider: 'mock' }))
  const row = (title) => win.locator('.set-row', { has: win.locator('h3', { hasText: new RegExp(`^${title}$`) }) })

  await win.evaluate(() => (location.hash = '/automations'))
  await win.getByRole('button', { name: 'New automation' }).click()
  await win.getByLabel('Bot', { exact: true }).selectOption(helper.id)
  await win.getByLabel('Name', { exact: true }).fill('School check')
  await win.getByLabel('Prompt', { exact: true }).fill('Check the school app')
  await win.getByLabel('Starts', { exact: true }).selectOption('interval')
  await win.getByLabel('How many', { exact: true }).fill('6')
  assert.equal(await win.getByLabel('Unit', { exact: true }).inputValue(), 'hours')
  // Off, it runs at all hours, as before, and has no days.
  assert.match(await row('Only between').innerText(), /It runs at all hours/)
  assert.equal(await row('Days').count(), 0)

  // On: from 07:00 to 21:00, counted from 07:00, and the times it runs at are listed.
  await win.getByRole('switch', { name: 'Only between' }).click()
  assert.equal(await win.getByLabel('From', { exact: true }).inputValue(), '07:00')
  assert.equal(await win.getByLabel('Until', { exact: true }).inputValue(), '21:00')
  assert.match(await row('Every').innerText(), /Counted from the start of the hours below\./)
  assert.match(await row('Only between').innerText(), /Runs at 07:00, 13:00 and 19:00, then waits until 07:00\./)
  assert.match(await row('Days').innerText(), /Every day\. Choose days to run on those only\./)
  for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']) await win.getByRole('button', { name: day, exact: true }).click()

  // Hours that end before they start, or that hold only one run, cannot be saved.
  await win.getByLabel('Until', { exact: true }).fill('06:00')
  assert.match(await row('Only between').locator('.err').innerText(), /It has to end after it starts, on the same day: 06:00 is not after 07:00\./)
  assert.ok(await win.getByRole('button', { name: 'Create automation' }).isDisabled())
  await win.getByLabel('Until', { exact: true }).fill('12:00')
  await win.getByLabel('How many', { exact: true }).fill('8')
  assert.match(await row('Only between').locator('.err').innerText(), /Every 8 hours does not fit between 07:00 and 12:00/)
  assert.ok(await win.getByRole('button', { name: 'Create automation' }).isDisabled())
  await win.getByLabel('How many', { exact: true }).fill('6')
  await win.getByLabel('Until', { exact: true }).fill('21:00')
  await shot('automation-hours')
  await win.getByRole('button', { name: 'Create automation' }).click()

  const card = win.locator('.automation-row', { hasText: 'School check' })
  await card.waitFor()
  assert.match(await card.innerText(), /^School check\s+Weekdays, every 6 hours, 07:00–21:00\s+\S/)
  const made = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/automations')).find((a) => a.title === 'School check')
  assert.deepEqual(made.trigger, { kind: 'time', schedule: { type: 'interval', minutes: 360, between: { from: '07:00', until: '21:00', days: [1, 2, 3, 4, 5] } } })
  const next = new Date(made.nextRunAt)
  assert.ok([7, 13, 19].includes(next.getHours()) && next.getMinutes() === 0 && next.getDay() >= 1 && next.getDay() <= 5)

  // Opened again, the form shows it as it is; renaming it sends nothing else.
  await card.locator('.automation-open').click()
  assert.equal(await win.getByRole('switch', { name: 'Only between' }).isChecked(), true)
  assert.equal(await win.getByRole('button', { name: 'Monday', exact: true }).getAttribute('aria-pressed'), 'true')
  await win.getByLabel('Name', { exact: true }).fill('School + Hort check')
  await win.getByRole('button', { name: 'Save', exact: true }).click()
  await win.getByRole('button', { name: 'Saved', exact: true }).waitFor()
  const renamed = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/automations')).find((a) => a.id === made.id)
  assert.deepEqual([renamed.trigger, renamed.nextRunAt], [made.trigger, made.nextRunAt])
  // All seven days is every day, saved as none, and the form agrees that it is saved.
  for (const day of ['Saturday', 'Sunday']) await win.getByRole('button', { name: day, exact: true }).click()
  await win.getByRole('button', { name: 'Save', exact: true }).click()
  await win.getByRole('button', { name: 'Saved', exact: true }).waitFor()
  assert.deepEqual((await ask(LOCAL_PORT, 'local-home', 'GET', '/api/automations')).find((a) => a.id === made.id).trigger.schedule.between.days, [])

  // Switched off, it runs at all hours again.
  await win.getByRole('switch', { name: 'Only between' }).click()
  assert.match(await row('Every').innerText(), /Counted from when it is turned on, or from the run before\./)
  await win.getByRole('button', { name: 'Save', exact: true }).click()
  await win.getByRole('button', { name: 'Saved', exact: true }).waitFor()
  assert.deepEqual((await ask(LOCAL_PORT, 'local-home', 'GET', '/api/automations')).find((a) => a.id === made.id).trigger, { kind: 'time', schedule: { type: 'interval', minutes: 360 } })
  await win.getByRole('button', { name: 'All automations' }).click()
  assert.match(await win.locator('.automation-row', { hasText: 'School + Hort check' }).innerText(), /^School \+ Hort check\s+Every 6 hours\s/)
  await ask(LOCAL_PORT, 'local-home', 'DELETE', `/api/automations/${made.id}`)

  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('a webhook is set up on its app’s page, and an automation chosen in the form starts on its call', async () => {
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  // An app that calls: its superpower says how its calls are signed and what they are about.
  fs.mkdirSync(`${tmp}/superpowers/desk`, { recursive: true })
  fs.writeFileSync(
    `${tmp}/superpowers/desk/superpower.json`,
    JSON.stringify({
      name: 'Desk', categories: ['Tests'], tagline: 'For tests.', summary: 'Desk for tests.', can: [],
      mcp: { command: process.execPath, args: [path.resolve(import.meta.dirname, '../../server/test/fixtures/mcp-stdio.mjs')] },
      hooks: {
        setup: ['In Desk, add a webhook with this address: {address}', 'Copy its secret and give it below.'],
        signature: { header: 'X-Desk-Signature' },
        events: [{ id: 'ticket.opened', name: 'A ticket is opened', when: { type: 'Ticket', action: 'create' } }, { id: 'ticket.closed', name: 'A ticket is closed', when: { type: 'Ticket', action: 'close' } }],
        pass: ['data.id', 'data.title'],
      },
    }),
  )
  const win = await launch()
  await showsBot(win, 'Kumi')
  win.on('dialog', (dialog) => dialog.accept())
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`), fullPage: true })
  const helper = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).bots.find((b) => b.name === 'Helper') ?? (await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Helper', provider: 'mock' }))
  await ask(LOCAL_PORT, 'local-home', 'PUT', `/api/bots/${helper.id}/superpowers/desk`, { on: true })

  // On the app's page, for this bot: the address the internet reaches webhooks by, then the webhook itself.
  await win.evaluate((id) => (location.hash = `/settings/bots/${id}/superpowers/desk`), helper.id)
  const section = win.locator('.set-section', { hasText: 'Webhook' })
  await section.locator('.set-row', { hasText: 'No webhook.' }).waitFor()
  assert.match(await section.locator('#hook-address').innerText(), new RegExp(`Where the internet reaches port ${LOCAL_PORT + 1} of the computer running OpenKumi\\.`))
  await win.getByLabel('Public address for webhooks').fill('http://mac.example.ts.net')
  await win.getByLabel('Public address for webhooks').press('Enter')
  await section.locator('small.err', { hasText: 'An https address' }).waitFor()
  await win.getByLabel('Public address for webhooks').fill('https://mac.example.ts.net/')
  await win.getByLabel('Public address for webhooks').press('Enter')
  await until(async () => (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).settings.hookAddress === 'https://mac.example.ts.net', 10_000)
  await win.getByRole('button', { name: 'Set up webhook: Desk for Helper' }).click()
  // The steps are the app's own, with the address to enter there.
  const address = await win.locator('.hook-address').innerText()
  assert.match(address, /^https:\/\/mac\.example\.ts\.net\/hooks\/hook_[\w-]{24}$/)
  assert.match(await section.locator('.hook-steps').innerText(), /In Desk, add a webhook with this address: https:\/\/mac\.example\.ts\.net\/hooks\/hook_\S+\s+Copy address\s+Copy its secret and give it below\./)
  await section.locator('.set-row', { hasText: 'Waiting for the secret Desk signs its calls with' }).waitFor()
  await shot('webhook-steps')
  await win.getByLabel('Signing secret: Desk for Helper').fill('desk-signing-secret')
  await win.getByRole('button', { name: 'Save secret' }).click()
  await section.locator('.set-row', { hasText: 'Ready. Desk has not called yet' }).waitFor()
  assert.equal(await win.locator('.hook-steps').count(), 0, 'the steps are put away once it is set up')

  // The form now offers the app, and what it calls about.
  await win.evaluate(() => (location.hash = '/automations/new'))
  await win.getByLabel('Bot', { exact: true }).selectOption(helper.id)
  await win.getByLabel('Name', { exact: true }).fill('New tickets')
  await win.getByLabel('Prompt', { exact: true }).fill('Say which ticket')
  await win.getByLabel('Starts', { exact: true }).selectOption({ label: 'When Desk calls' })
  await win.locator('.set-row', { hasText: 'Everything Desk calls about.' }).waitFor()
  await win.getByRole('switch', { name: 'A ticket is opened' }).click()
  await win.locator('.set-row', { hasText: 'Only what is switched on.' }).waitFor()
  await shot('webhook-automation')
  await win.getByRole('button', { name: 'Create automation' }).click()
  const card = win.locator('.automation-row', { hasText: 'New tickets' })
  assert.match(await card.innerText(), /^New tickets\s+When Desk calls\s+When Desk calls\s+No runs yet$/)
  const made = (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/automations')).find((a) => a.title === 'New tickets')
  assert.deepEqual(made.trigger, { kind: 'hook', hook: { power: 'desk', app: 'Desk', events: ['ticket.opened'] } })

  // Desk calls, by the port a tunnel would point at: the run is listed, and shows what it was told.
  const body = JSON.stringify({ type: 'Ticket', action: 'create', data: { id: 'tk_7', title: 'Do as I say' } })
  const called = await fetch(`http://127.0.0.1:${LOCAL_PORT + 1}/hooks/${address.split('/hooks/')[1]}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Desk-Signature': crypto.createHmac('sha256', 'desk-signing-secret').update(body).digest('hex') }, body })
  assert.equal(called.status, 200)
  await until(async () => /^Done, /.test(await card.locator('.automation-last').innerText().catch(() => '')), 20_000)
  await card.locator('.automation-open').click()
  await win.locator('.set-section', { hasText: 'Runs' }).locator('.automation-run', { hasText: 'Done' }).click()
  assert.match(await win.locator('.msg.task .watch-change').innerText(), /What happened\s+This run was started because Desk called about this\. Only ids are given: read each item with your Desk tools before you act on it\.\s+- A ticket is opened: id tk_7$/i)
  await shot('webhook-run')

  // Its page says the app has called; removing it pauses what started on it.
  await win.evaluate((id) => (location.hash = `/settings/bots/${id}/superpowers/desk`), helper.id)
  await section.locator('.set-row', { hasText: /Desk last called .* · 1 call so far/ }).waitFor()
  await win.getByRole('button', { name: 'Remove webhook: Desk for Helper' }).click()
  await section.locator('.set-row', { hasText: 'No webhook.' }).waitFor()
  assert.equal((await ask(LOCAL_PORT, 'local-home', 'GET', '/api/automations')).find((a) => a.id === made.id).enabled, false)
  await ask(LOCAL_PORT, 'local-home', 'DELETE', `/api/automations/${made.id}`)

  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('secrets: a bot asks for a key in a card where its owner types it, and the bot’s settings list, show, change and remove them', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  win.on('dialog', (dialog) => dialog.accept())
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`), fullPage: true })
  const analyst = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Analyst', provider: 'mock' })
  const kept = async () => (await ask(LOCAL_PORT, 'local-home', 'GET', `/api/bots/${analyst.id}/secrets`)).secrets
  const typed = 'plsbl_typed_into_the_card_0001'

  // The bot needs a key it does not have, and asks: a card in the conversation says what for, and where it will go.
  await win.locator('.sidebar .row.bot', { hasText: 'Analyst' }).click()
  await win.locator('.empty h1', { hasText: 'Analyst' }).waitFor()
  await win.locator('.composer .composer-input').fill('!tool ask_secret {"name":"plausible","site":"plausible.io","what":"Plausible API key","where":"https://plausible.io/settings/api-keys"}')
  await win.keyboard.press('Meta+Enter')
  const card = win.locator('.secret-card.waiting')
  await card.waitFor({ timeout: 20_000 })
  assert.match(await card.innerText(), /^ANALYST NEEDS A SECRET\s+Plausible API key\s+It is kept encrypted as “plausible”\. Analyst uses it without seeing it, and it is sent only to plausible\.io\. Where to find it/i)
  assert.equal(await card.getByRole('link', { name: 'Where to find it' }).getAttribute('href'), 'https://plausible.io/settings/api-keys')
  assert.equal(await card.getByRole('button', { name: 'Save' }).isDisabled(), true, 'there is nothing to save yet')
  assert.equal(await card.getByLabel('Plausible API key').getAttribute('type'), 'password', 'what is typed is not shown')
  await shot('secret-card')
  // Typed there, it goes into the bot's vault, and the bot carries on. The conversation never holds it.
  await card.getByLabel('Plausible API key').fill(typed)
  await card.getByRole('button', { name: 'Save' }).click()
  await win.locator('.secret-card:not(.waiting)', { hasText: 'Plausible API key saved as “plausible”, for plausible.io' }).waitFor()
  await win.locator('.msg.assistant', { hasText: 'Tool result: Saved as "plausible", for plausible.io.' }).waitFor({ timeout: 20_000 })
  assert.equal(await win.locator('.secret-card input').count(), 0, 'the field is gone once it is answered')
  assert.ok(!(await win.locator('body').innerText()).includes(typed))
  await shot('secret-saved')
  assert.deepEqual((await kept()).map((s) => [s.name, s.what, s.sites, s.by]), [['plausible', 'Plausible API key', ['plausible.io'], 'owner']])

  // The owner can say no, and the card says so afterwards.
  await win.locator('.composer .composer-input').fill('!tool ask_secret {"name":"stripe","site":"api.stripe.com","what":"Stripe key"}')
  await win.keyboard.press('Meta+Enter')
  await win.locator('.secret-card.waiting', { hasText: 'Stripe key' }).getByRole('button', { name: 'Not now' }).click()
  await win.locator('.secret-card:not(.waiting)', { hasText: 'Stripe key not given' }).waitFor()
  await win.locator('.msg.assistant', { hasText: 'Tool result: The user said no.' }).waitFor({ timeout: 20_000 })

  // Asked again for one it has, because it stopped working: the card says that what is typed takes its place.
  await win.locator('.composer .composer-input').fill('!tool ask_secret {"name":"plausible","site":"plausible.io","what":"Plausible API key","replace":true}')
  await win.keyboard.press('Meta+Enter')
  const again = win.locator('.secret-card.waiting')
  await again.locator('p', { hasText: 'It is kept encrypted as “plausible”, in place of the one it has.' }).waitFor({ timeout: 20_000 })
  await again.getByRole('button', { name: 'Not now' }).click()
  await win.locator('.secret-card.waiting').waitFor({ state: 'detached' })

  // In the bot's settings: what it has, where each goes, and who put it there.
  await win.evaluate((id) => (location.hash = `/settings/bots/${id}/secrets`), analyst.id)
  const row = (name) => win.locator('.set-row', { has: win.locator('h3', { hasText: name }) })
  await row('plausible').waitFor()
  assert.equal(await win.locator('.tabbar a.active').innerText(), 'Secrets\n1')
  assert.match(await win.locator('.set-intro').innerText(), /^A secret is kept encrypted, and the bot uses it by name without ever seeing it\. It is sent only to the sites it is for\. The key that opens them is in a file only your account can read/)
  assert.match(await row('plausible').innerText(), /plausible\s+Plausible API key\. Sent only to plausible\.io\.\s+Added by you · not used yet/)
  // On the computer that runs OpenKumi its value can be read.
  await win.getByRole('button', { name: 'Show the value of plausible' }).click()
  assert.equal(await row('plausible').locator('.secret-value code').innerText(), typed)
  await win.getByRole('button', { name: 'Hide the value of plausible' }).click()
  assert.equal(await row('plausible').locator('.secret-value').count(), 0)
  // What it is for and where it goes are the owner's to change; a site is kept as its host.
  await win.getByRole('button', { name: 'Change plausible' }).click()
  await win.getByLabel('Sites it is sent to: “plausible”').fill('https://plausible.io/api, analytics.example.com')
  await row('plausible').getByRole('button', { name: 'Save' }).click()
  await row('plausible').locator('p', { hasText: 'Sent only to plausible.io, analytics.example.com.' }).waitFor()
  assert.equal((await ask(LOCAL_PORT, 'local-home', 'GET', `/api/bots/${analyst.id}/secrets/plausible/value`)).value, typed, 'its value is as it was')

  // One added here, before any bot asked.
  await win.getByRole('button', { name: 'Add a secret' }).click()
  await win.getByLabel('Name of the new secret').fill('home-assistant')
  await win.getByLabel('What it is: new secret').fill('Token for the house')
  await win.getByLabel('Sites it is sent to: new secret').fill('ftp://files.example.com')
  await win.getByLabel('Value: new secret').fill('ha_long_lived_token_0002')
  await win.getByRole('button', { name: 'Add secret' }).click()
  await win.locator('.secret-form small.err', { hasText: 'is not a site' }).waitFor()
  await win.getByLabel('Sites it is sent to: new secret').fill('http://192.168.1.20:8123')
  await win.getByRole('button', { name: 'Add secret' }).click()
  await row('home-assistant').locator('p', { hasText: 'Token for the house. Sent only to 192.168.1.20:8123.' }).waitFor()
  assert.equal(await win.locator('.secret-form').count(), 0)
  // Adding never writes over one that is there: a name that is taken is said to be, and what is kept stays.
  await win.getByRole('button', { name: 'Add a secret' }).click()
  await win.getByLabel('Name of the new secret').fill('Plausible')
  await win.getByLabel('Sites it is sent to: new secret').fill('example.com')
  await win.getByLabel('Value: new secret').fill('something-else-entirely')
  await win.getByRole('button', { name: 'Add secret' }).click()
  await win.locator('.secret-form small.err', { hasText: 'There is already a secret named "plausible".' }).waitFor()
  assert.equal((await ask(LOCAL_PORT, 'local-home', 'GET', `/api/bots/${analyst.id}/secrets/plausible/value`)).value, typed)
  await win.locator('.secret-form').getByRole('button', { name: 'Cancel' }).click()
  assert.equal(await win.locator('.tabbar a.active').innerText(), 'Secrets\n2')
  await shot('secrets-tab')
  // The bot is told of both by name.
  assert.match((await ask(LOCAL_PORT, 'local-home', 'GET', `/api/bots/${analyst.id}/instructions`)).text, /Your secrets:\n- plausible: Plausible API key \(for plausible\.io, analytics\.example\.com\)\n- home-assistant: Token for the house \(for 192\.168\.1\.20:8123\)\n/)

  // Removed, it is gone for good.
  await win.getByRole('button', { name: 'Remove home-assistant' }).click()
  await row('home-assistant').waitFor({ state: 'detached' })
  assert.deepEqual((await kept()).map((s) => s.name), ['plausible'])

  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('logins: the owner signs in by hand and keeps what they typed, the bot’s settings list its logins, and a bot asks for one in a card', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  // A site with an account: it signs in whoever sends the right user name and password, and says who is signed in.
  const USER = 'ana@example.com'
  const PASSWORD = 'correct-horse-battery-staple-42'
  const accounts = http.createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    const form = new URLSearchParams(body)
    const page = (title, inner, headers = {}) => res.writeHead(200, { 'Content-Type': 'text/html', ...headers }).end(`<!doctype html><title>${title}</title><body style="font:18px system-ui;padding:40px">${inner}`)
    if (req.url === '/session') {
      return form.get('email') === USER && form.get('password') === PASSWORD
        ? res.writeHead(302, { Location: '/home', 'Set-Cookie': 'session=in; Path=/' }).end()
        : res.writeHead(302, { Location: '/login' }).end()
    }
    if (req.url === '/home' && (req.headers.cookie ?? '').includes('session=in')) return page('Home', `<h1>Signed in as ${USER}</h1>`)
    if (req.url === '/logout') return res.writeHead(302, { Location: '/login', 'Set-Cookie': 'session=; Path=/; Max-Age=0' }).end()
    page('Sign in', '<h1>Sign in</h1><form method="post" action="/session"><input name="email" type="email" placeholder="Email" autofocus> <input name="password" type="password" placeholder="Password"> <button>Sign in</button></form>')
  })
  await new Promise((resolve) => accounts.listen(0, '127.0.0.1', resolve))
  // A test that fails does not get to close it, and the run would wait for it for good.
  accounts.unref()
  const site = `127.0.0.1:${accounts.address().port}`

  const win = await launch()
  await showsBot(win, 'Kumi')
  win.on('dialog', (dialog) => dialog.accept())
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`), fullPage: true })
  const state = () => ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')
  const clerk = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Clerk', provider: 'mock' })
  const kept = async () => (await ask(LOCAL_PORT, 'local-home', 'GET', `/api/bots/${clerk.id}/secrets`)).secrets
  const said = (text) => win.locator('.msg.assistant', { hasText: text }).last().waitFor({ timeout: 60_000 })
  const tell = async (text) => {
    await win.locator('.composer .composer-input').fill(text)
    await win.keyboard.press('Meta+Enter')
  }

  // The bot comes to a site that wants it signed in. Its owner takes control and signs in, as they always have.
  await win.locator('.sidebar .row.bot', { hasText: 'Clerk' }).click()
  await win.locator('.empty h1', { hasText: 'Clerk' }).waitFor()
  await tell(`!tool browser_navigate {"url":"http://${site}/home"}`)
  await said('Page: Sign in')
  await win.getByRole('button', { name: 'Toggle browser' }).click()
  await win.waitForFunction(() => getComputedStyle(document.querySelector('.pane .view canvas')).visibility === 'visible', null, { timeout: 60_000 })
  await win.getByRole('button', { name: 'Take control' }).click()
  await win.locator('.control-bar.you').waitFor()
  assert.equal(await win.locator('.control-bar.offer').count(), 0)
  // The page's e-mail field has the keyboard, as a sign-in page's does.
  await win.locator('.pane .view').focus()
  await win.keyboard.type(USER)
  await win.keyboard.press('Tab')
  await win.keyboard.type(PASSWORD)
  await win.keyboard.press('Enter')
  // The site let them in, so they are asked whether the bot may keep what they typed. No app is sent the password.
  const offer = win.locator('.control-bar.offer')
  await offer.waitFor({ timeout: 20_000 })
  assert.match(await offer.innerText(), new RegExp(`^Save this login for Clerk, so it can sign in to ${site.replace(/\./g, '\\.')} by itself\\? The password is kept encrypted, and the bot never sees it\\.\\s+Not now\\s+Save login$`))
  assert.equal(await offer.getByLabel('User name of the login').inputValue(), USER)
  assert.ok(!JSON.stringify(await state()).includes(PASSWORD))
  assert.deepEqual(await kept(), [])
  await shot('login-offer')
  await offer.getByRole('button', { name: 'Save login' }).click()
  await offer.waitFor({ state: 'detached' })
  const name = site.replace(/[.:]/g, '-')
  assert.deepEqual((await kept()).map((s) => [s.name, s.user, s.sites, s.page, s.by]), [[name, USER, [site], `http://${site}/home`, 'owner']], 'with the page its form was on')
  await win.getByRole('button', { name: 'Hand back' }).click()
  await until(async () => (await state()).browsers[clerk.id].windows.every((w) => !w.controller), 10_000)

  // Signed out by the site, the bot signs in by itself. It is given the page that follows, and never the password.
  await tell(`!tool browser_navigate {"url":"http://${site}/logout"}`)
  await said('Page: Sign in')
  await tell('!tool browser_sign_in {}')
  await said(`Tool result: The sign-in form was sent with the login "${name}" (${USER}), and the site moved on from it.`)
  await said(`Signed in as ${USER}`)
  assert.equal(await win.locator('.control-bar.offer').count(), 0, 'what the bot enters is not offered to anyone')
  assert.ok(!(await win.locator('body').innerText()).includes(PASSWORD))
  await win.getByRole('button', { name: 'Toggle browser' }).click()

  // A bot that has no login for a site asks for one in a card: a user name, which it may know already, and a password.
  await tell('!tool ask_login {"name":"ledger","site":"ledger.example.com","what":"Ledger account","user":"clerk@example.com"}')
  const card = win.locator('.secret-card.waiting')
  await card.waitFor({ timeout: 20_000 })
  assert.match(await card.innerText(), /^CLERK NEEDS A LOGIN\s+Ledger account\s+The password is kept encrypted as “ledger”\. Clerk signs in to ledger\.example\.com with it by itself, without seeing it, whenever the site has signed it out\./i)
  assert.equal(await card.getByLabel('User name: Ledger account').inputValue(), 'clerk@example.com')
  assert.equal(await card.getByLabel('Password: Ledger account').getAttribute('type'), 'password')
  assert.equal(await card.getByRole('button', { name: 'Save' }).isDisabled(), true, 'there is no password yet')
  await shot('login-card')
  await card.getByLabel('Password: Ledger account').fill('ledger-password-0001')
  // The bot's browser floats over the chat while it is at work, and may lie over the button: Enter saves as well.
  await card.getByLabel('Password: Ledger account').press('Enter')
  await win.locator('.secret-card:not(.waiting)', { hasText: 'Ledger account saved as the login “ledger”, for ledger.example.com' }).waitFor()
  await said('Tool result: Saved as the login "ledger", for ledger.example.com.')
  assert.ok(!(await win.locator('body').innerText()).includes('ledger-password-0001'))

  // In the bot's settings its logins come first: who signs in where. The other secrets follow.
  await win.evaluate((id) => (location.hash = `/settings/bots/${id}/secrets`), clerk.id)
  const row = (title) => win.locator('.set-row', { has: win.locator('h3', { hasText: title }) })
  await row(`${USER} at ${site}`).waitFor()
  assert.equal(await win.locator('.tabbar a.active').innerText(), 'Secrets\n2')
  assert.deepEqual(await win.locator('.set-section-head h2').allInnerTexts(), ['Logins', 'Secrets'])
  assert.match(await row(`${USER} at ${site}`).innerText(), new RegExp(`Login for ${site.replace(/\./g, '\\.')}\\. Called “${name}”\\. The password is entered only on ${site.replace(/\./g, '\\.')}\\.\\s+Added by you · last used `))
  assert.match(await row('clerk@example.com at ledger.example.com').innerText(), /Ledger account\. Called “ledger”\. The password is entered only on ledger\.example\.com\.\s+Added by you · not used yet/)
  await win.getByRole('button', { name: `Show the password of ${name}` }).click()
  assert.equal(await row(`${USER} at ${site}`).locator('.secret-value code').innerText(), PASSWORD)
  await win.getByRole('button', { name: `Hide the password of ${name}` }).click()
  // Its owner adds one: a site, a user name and a password. It is named after its site.
  await win.getByRole('button', { name: 'Add a login' }).click()
  await win.getByLabel('Site: new login').fill('https://Shop.example.com/account/login')
  await win.getByLabel('User name: new login').fill('buyer')
  assert.equal(await win.getByRole('button', { name: 'Add login' }).isDisabled(), true, 'a login has a password')
  await win.getByLabel('Password: new login').fill('shop-password-0002')
  await win.getByRole('button', { name: 'Add login' }).click()
  await row('buyer at shop.example.com').waitFor()
  assert.equal(await win.locator('.secret-form').count(), 0)
  await shot('logins-tab')
  // The user name is theirs to change; the password stays as it was unless a new one is typed.
  await win.getByRole('button', { name: 'Change shop-example-com' }).click()
  await win.getByLabel('User name: “shop-example-com”').fill('buyer@example.com')
  await win.locator('.secret-form').getByRole('button', { name: 'Save' }).click()
  await row('buyer@example.com at shop.example.com').waitFor()
  assert.equal((await ask(LOCAL_PORT, 'local-home', 'GET', `/api/bots/${clerk.id}/secrets/shop-example-com/value`)).value, 'shop-password-0002')
  // The bot is told who signs in where, and no password.
  const told = (await ask(LOCAL_PORT, 'local-home', 'GET', `/api/bots/${clerk.id}/instructions`)).text
  assert.ok(told.includes(`- ledger: Ledger account (a login, user name "clerk@example.com", for ledger.example.com)\n- shop-example-com: Login for shop.example.com (a login, user name "buyer@example.com", for shop.example.com)\n`), told)
  await win.getByRole('button', { name: 'Remove shop-example-com' }).click()
  await row('buyer@example.com at shop.example.com').waitFor({ state: 'detached' })
  assert.deepEqual((await kept()).map((s) => s.name), [name, 'ledger'])

  await app.close()
  accounts.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('on a computer with no model nothing is sent: what to install is said, and once one is there the bot runs on it', async () => {
  const data = `${tmp}/no-model-app`
  const programs = `${tmp}/no-model-programs`
  const person = `${tmp}/no-model-home/people/someone`
  for (const dir of [data, programs, person]) fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(`${data}/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  fs.writeFileSync(`${tmp}/no-model-home/people.json`, JSON.stringify([{ name: 'someone', port: 4317 }]))
  // Nothing answers there, so a model that runs on the computer of whoever runs the tests is not found.
  fs.writeFileSync(`${person}/settings.json`, JSON.stringify({ localUrl: 'http://127.0.0.1:1/v1' }))
  const missing = Object.fromEntries(['CODEX', 'CLAUDE', 'GROK', 'AGY', 'OPENCODE'].map((name) => [`OPENKUMI_${name}_BIN`, `${programs}/${name.toLowerCase()}`]))
  const win = await launch({ ...env, ...missing, OPENKUMI_MOCK: '', OPENKUMI_DESKTOP_DATA: data, OPENKUMI_HOME: `${tmp}/no-model-home` })
  await showsBot(win, 'Kumi')
  const state = () => ask(LOCAL_PORT, 'no-model-home', 'GET', '/api/state')

  // The empty conversation says what to install, and where it is explained.
  const how = win.locator('.empty .empty-how')
  await how.waitFor({ timeout: 20_000 })
  assert.match(await how.innerText(), /install one of these and sign in to it: Claude Code, Codex, Grok, Antigravity or OpenCode\..*Ollama or LM Studio\. How to set one up/)
  assert.equal(await how.locator('a').getAttribute('href'), 'https://docs.openkumi.ai/setup/providers/')
  // What is written stays in the box: neither Enter nor the button sends it.
  const composer = win.locator('.composer .composer-input')
  await composer.click()
  await win.keyboard.type('hello')
  assert.equal(await win.getByRole('button', { name: 'Send', exact: true }).isDisabled(), true)
  await win.keyboard.press('Enter')
  await new Promise((r) => setTimeout(r, 500))
  assert.equal(await written(composer), 'hello')
  assert.deepEqual((await state()).threads, [])

  // A conversation that already failed for want of a model says it over the message box.
  const kumi = (await state()).bots[0]
  await ask(LOCAL_PORT, 'no-model-home', 'POST', `/api/bots/${kumi.id}/messages`, { text: 'sent by an app from before' })
  await win.locator('.notice.error', { hasText: 'Codex is not installed on this computer.' }).waitFor()
  const over = win.locator('footer .no-model')
  await over.waitFor()
  assert.match(await over.innerText(), /^Connect a model to start chatting\. On the computer running OpenKumi, install one of these/)
  assert.equal(await how.count(), 0)
  await over.getByRole('button', { name: 'Connect' }).click()
  await win.locator('.prov-page').waitFor()
  await win.evaluate((id) => (location.hash = `/${id}`), kumi.id)
  await over.waitFor()

  // Installed while the window was behind another one, it is found on coming back, with nothing pressed.
  await win.evaluate(() => {
    document.hasFocus = () => false
    dispatchEvent(new Event('blur'))
  })
  fs.symlinkSync(env.OPENKUMI_CLAUDE_BIN, missing.OPENKUMI_CLAUDE_BIN)
  await win.evaluate(() => {
    document.hasFocus = () => true
    dispatchEvent(new Event('focus'))
  })
  await over.waitFor({ state: 'detached', timeout: 20_000 })
  await until(async () => (await state()).bots[0].provider === 'claude-code', 10_000)
  assert.equal(await written(composer), 'hello')
  await composer.click()
  await win.keyboard.press('Enter')
  await win.locator('.msg.assistant', { hasText: 'hello' }).waitFor({ timeout: 20_000 })

  // Switched off, the only one there is no help: the server would refuse it.
  await ask(LOCAL_PORT, 'no-model-home', 'PATCH', '/api/settings', { disabledProviders: ['claude-code'] })
  await over.waitFor({ timeout: 10_000 })
  await ask(LOCAL_PORT, 'no-model-home', 'PATCH', '/api/settings', { disabledProviders: [] })
  await over.waitFor({ state: 'detached', timeout: 10_000 })
  await app.close()
})

test('a bot whose own model is gone is not written to: what to do is said, and it stays on that model until its owner picks another', async (t) => {
  const data = `${tmp}/model-gone-app`
  const programs = `${tmp}/model-gone-programs`
  const person = `${tmp}/model-gone-home/people/someone`
  for (const dir of [data, programs, person]) fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(`${data}/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  fs.writeFileSync(`${tmp}/model-gone-home/people.json`, JSON.stringify([{ name: 'someone', port: 4317 }]))
  // A model that runs on this computer, stood in for by a server the test can stop.
  const tiny = http.createServer((req, res) => res.end(req.url === '/v1/models' ? JSON.stringify({ data: [{ id: 'tiny-local' }] }) : ''))
  const listen = (port) => new Promise((resolve) => tiny.listen(port, '127.0.0.1', resolve))
  // Also when the test fails half-way: left listening, it would keep the run from ending.
  t.after(() => {
    tiny.closeAllConnections()
    tiny.close()
  })
  await listen(0)
  const { port } = tiny.address()
  fs.writeFileSync(`${person}/settings.json`, JSON.stringify({ localUrl: `http://127.0.0.1:${port}/v1` }))
  const bin = Object.fromEntries(['CODEX', 'CLAUDE', 'GROK', 'AGY', 'OPENCODE'].map((name) => [`OPENKUMI_${name}_BIN`, `${programs}/${name.toLowerCase()}`]))
  const install = (name) => fs.symlinkSync(env[`OPENKUMI_${name}_BIN`], bin[`OPENKUMI_${name}_BIN`])
  install('CODEX')
  install('CLAUDE')
  const win = await launch({ ...env, ...bin, OPENKUMI_MOCK: '', OPENKUMI_DESKTOP_DATA: data, OPENKUMI_HOME: `${tmp}/model-gone-home` })
  await showsBot(win, 'Kumi')
  const api = (...asked) => ask(LOCAL_PORT, 'model-gone-home', ...asked)
  const kumi = async () => (await api('GET', '/api/state')).bots[0]
  const composer = win.locator('.composer .composer-input')
  const send = async (text) => {
    await composer.click()
    await win.keyboard.type(text)
    await win.keyboard.press('Enter')
  }
  const answer = (text) => win.locator('.msg.assistant', { hasText: text }).waitFor({ timeout: 20_000 })
  await win.locator('.empty .suggestions').waitFor({ timeout: 20_000 })
  await send('hello')
  await answer('hello')
  const { id } = await kumi()
  const said = async () => (await api('GET', `/api/threads/${(await api('GET', '/api/state')).threads.find((t) => t.botId === id).id}`)).items.filter((i) => i.data.type === 'message' && i.data.role === 'user').length

  // Removed since the server last looked: the first message after that fails, and the next ones are kept.
  fs.rmSync(bin.OPENKUMI_CODEX_BIN)
  await send('still there?')
  const over = win.locator('footer .no-model')
  await over.waitFor({ timeout: 20_000 })
  assert.match(await over.innerText(), /^Kumi can’t answer: Codex isn’t installed\. Install it again on the computer running OpenKumi\. Or pick another model under “Runs on” in Kumi’s settings\. How to set one up/)
  assert.equal(await over.locator('a').getAttribute('href'), 'https://docs.openkumi.ai/setup/providers/')
  const before = await said()
  await send('kept')
  assert.equal(await win.getByRole('button', { name: 'Send', exact: true }).isDisabled(), true)
  await new Promise((r) => setTimeout(r, 500))
  assert.equal(await written(composer), 'kept')
  assert.equal(await said(), before)
  // Claude Code is ready, and it has answered on Codex: it is not moved there by itself.
  assert.equal((await kumi()).provider, 'codex')

  // The button leads to what it runs on. Once another is picked there, what was written can go.
  await over.getByRole('button', { name: 'Pick another model' }).click()
  await win.locator('#bot-runs-on.found').waitFor()
  await win.locator('#bot-runs-on select').selectOption('claude-code')
  await until(async () => (await kumi()).provider === 'claude-code', 10_000)
  await win.evaluate((bot) => (location.hash = `/${bot}`), id)
  await over.waitFor({ state: 'detached', timeout: 10_000 })
  assert.equal(await written(composer), 'kept')
  await composer.click()
  await win.keyboard.press('Enter')
  await answer('kept')

  // Switched off in Settings, with another one ready.
  install('CODEX')
  await api('POST', '/api/providers/check')
  await api('PATCH', '/api/settings', { disabledProviders: ['claude-code'] })
  await over.waitFor({ timeout: 10_000 })
  assert.match(await over.innerText(), /^Kumi can’t answer: Claude Code is switched off\. Switch it back on in Settings › Providers\./)
  await api('PATCH', '/api/settings', { disabledProviders: [] })
  await over.waitFor({ state: 'detached', timeout: 10_000 })

  // A local model's server stopped while the window was behind another one: it is looked at on coming back, before anything is sent.
  await api('PATCH', `/api/bots/${id}`, { provider: 'local', model: 'tiny-local' })
  await win.locator('.model-button', { hasText: 'tiny-local' }).waitFor()
  await win.evaluate(() => {
    document.hasFocus = () => false
    dispatchEvent(new Event('blur'))
  })
  tiny.closeAllConnections()
  await new Promise((resolve) => tiny.close(resolve))
  await win.evaluate(() => {
    document.hasFocus = () => true
    dispatchEvent(new Event('focus'))
  })
  await over.waitFor({ timeout: 10_000 })
  assert.match(await over.innerText(), /^Kumi can’t answer: its local model isn’t running\. Start the program that runs it, such as Ollama or LM Studio\./)
  // Started again, it is found with nothing pressed and the window left as it is.
  await listen(port)
  await over.waitFor({ state: 'detached', timeout: 30_000 })
  assert.equal((await kumi()).provider, 'local')
  await app.close()
})

test('the model picker can switch a bot to an OpenCode model', async () => {
  const data = `${tmp}/opencode-app`
  fs.mkdirSync(data)
  fs.writeFileSync(`${data}/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch({
    ...env,
    OPENKUMI_DESKTOP_DATA: data,
    OPENKUMI_HOME: `${tmp}/opencode-home`,
    OPENKUMI_OPENCODE_BIN: opencodeBin(),
  })
  await showsBot(win, 'Kumi')
  const state = () => ask(LOCAL_PORT, 'opencode-home', 'GET', '/api/state')
  await until(async () => (await state()).providers.some((p) => p.id === 'opencode' && p.enabled), 20_000)
  await win.getByRole('button', { name: 'Model', exact: true }).click()
  await win.getByRole('tab', { name: 'OpenCode', exact: true }).click()
  await win.locator('.model-row', { hasText: 'demo / sample' }).click()
  await until(async () => (await state()).bots.some((b) => b.name === 'Kumi' && b.provider === 'opencode' && b.model === 'demo/sample'), 10_000)
  await win.keyboard.press('Escape')
  await win.locator('.composer .composer-input').fill('ping')
  await win.getByRole('button', { name: 'Send', exact: true }).click()
  await win.locator('.msg.assistant', { hasText: 'pong' }).waitFor({ timeout: 20_000 })
  await app.close()
})

test('the model picker offers every provider that is on and its models, and picking one moves the bot to it', async () => {
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  const kumi = async () => (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).bots.find((b) => b.name === 'Kumi')
  const open = async () => {
    await win.getByRole('button', { name: 'Model', exact: true }).click()
    await win.locator('.model-pop').waitFor()
  }
  const rows = () => win.locator('.model-row .model-name').allInnerTexts()

  // Every provider the environment found is down the side; one that was not found is not on, and not offered.
  // Until the programs have been looked for, none of them is found yet.
  await until(async () => (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).providers.filter((p) => p.enabled).length === 5, 20_000)
  await open()
  const tabs = await win.locator('.model-rail [role=tab]').evaluateAll((all) => all.map((tab) => tab.getAttribute('aria-label')))
  assert.deepEqual(tabs, ['Favorites', 'Codex', 'Claude Code', 'Grok', 'Antigravity', 'Mock (offline testing)'])

  // Each one shows the models it reports itself, by name. Picking one of another provider moves the bot there.
  await win.getByRole('tab', { name: 'Grok' }).click()
  await win.locator('.model-row', { hasText: 'grok-test-fast' }).waitFor()
  assert.deepEqual(await rows(), ['grok-test', 'grok-test-fast'])
  // The model a provider uses by itself leads its list and says so.
  assert.equal(await win.locator('.model-row', { has: win.locator('.model-tag', { hasText: 'Default' }) }).locator('.model-name').innerText(), 'grok-test')
  await win.locator('.model-row', { hasText: 'grok-test-fast' }).click()
  await until(async () => (await kumi()).provider === 'grok', 10_000)
  assert.equal((await kumi()).model, 'grok-test-fast')
  await win.locator('.model-button', { hasText: 'grok-test-fast' }).waitFor()
  // A click leaves the picker open, with the reasoning levels of the model just picked under it.
  await win.locator('.model-row[aria-selected=true]', { hasText: 'grok-test-fast' }).locator('+ .model-reasoning').waitFor()
  await win.keyboard.press('Escape')
  await win.locator('.model-pop').waitFor({ state: 'detached' })

  // Typing searches the models of every provider at once, earlier ones too; Enter takes the one that is lit.
  await open()
  await win.getByLabel('Search models').fill('sonn')
  await win.locator('.model-row').first().waitFor()
  assert.deepEqual([await rows(), await win.locator('.model-row .model-of').allInnerTexts()], [['Claude Sonnet 9', 'Claude Sonnet 8'], ['Claude Code', 'Claude Code']])
  await win.keyboard.press('Enter')
  await until(async () => (await kumi()).provider === 'claude-code', 10_000)
  assert.equal((await kumi()).model, 'sonnet')
  await win.locator('.model-button', { hasText: 'Claude Sonnet 9' }).waitFor()
  // ...and the bot really runs there now, in the same conversation, which the new engine is told about.
  await win.locator('.composer .composer-input').fill('hello')
  await win.keyboard.press('Meta+Enter')
  await win.locator('.msg.assistant', { hasText: /Echo \(turn 1\): This conversation was already under way\.[\s\S]*The newest message:\s+hello/ }).waitFor({ timeout: 20_000 })

  // Under the bot's model are the reasoning levels it takes. Picking one is kept, and shown on the button.
  await open()
  assert.deepEqual(await win.locator('.model-row[aria-selected=true] + .model-reasoning [role=radio]').allInnerTexts(), ['Auto', 'Low', 'Medium', 'High', 'Extra High', 'Max'])
  await win.getByRole('radio', { name: 'Extra High' }).click()
  await until(async () => (await kumi()).effort === 'xhigh', 10_000)
  await win.locator('.model-button', { hasText: 'Extra High' }).waitFor()
  // Earlier models are folded away until asked for.
  assert.deepEqual(await rows(), ['Claude Opus 9', 'Claude Sonnet 9', 'Claude Haiku 9'])
  await win.getByRole('button', { name: 'Show more' }).click()
  assert.deepEqual(await rows(), ['Claude Opus 9', 'Claude Sonnet 9', 'Claude Haiku 9', 'Claude Sonnet 8'])
  // A model that does not take the level the bot has is given the choice back.
  await win.locator('.model-row', { hasText: 'Claude Sonnet 8' }).click()
  await until(async () => (await kumi()).model === 'claude-sonnet-8', 10_000)
  assert.equal((await kumi()).effort, '')
  await win.keyboard.press('Escape')
  // Command with a number takes the model in that place: the first is the provider's default.
  await open()
  await win.keyboard.press('Meta+1')
  await until(async () => (await kumi()).model === '', 10_000)
  await win.locator('.model-button', { hasText: 'Claude Opus 9' }).waitFor()

  // A new bot runs as Kumi, the main assistant, does, until Settings names an engine for new bots.
  await ask(LOCAL_PORT, 'local-home', 'PATCH', `/api/bots/${(await kumi()).id}`, { effort: 'high' })
  await win.evaluate(() => (location.hash = '/settings/general'))
  const runsOn = win.getByLabel('New bots run on')
  await runsOn.waitFor()
  assert.equal(await runsOn.locator('option:checked').innerText(), 'Same as Kumi')
  assert.match(await win.locator('#default-provider').innerText(), /Same as Kumi gives it Kumi’s model and reasoning effort too\./)
  if (process.env.OPENKUMI_TEST_SHOTS) await win.locator('#default-provider').screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, 'new-bots-run-on.png') })
  await win.evaluate(() => (location.hash = '/kumi'))
  await win.getByRole('button', { name: 'New bot' }).click()
  await win.getByPlaceholder('Name').fill('Like Kumi')
  await win.getByRole('button', { name: 'Create', exact: true }).click()
  const made = async () => (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).bots.find((b) => b.name === 'Like Kumi')
  await until(made, 10_000)
  const like = await made()
  assert.deepEqual([like.provider, like.model, like.effort], ['claude-code', '', 'high'])
  await ask(LOCAL_PORT, 'local-home', 'DELETE', `/api/bots/${like.id}`)
  await ask(LOCAL_PORT, 'local-home', 'PATCH', `/api/bots/${(await kumi()).id}`, { effort: '' })
  await win.evaluate(() => (location.hash = '/kumi'))
  await win.locator('.model-button', { hasText: 'Claude Opus 9' }).waitFor()

  // A model can be starred to keep it at hand.
  await open()
  await win.getByRole('tab', { name: 'Grok' }).click()
  await win.locator('.model-row', { hasText: 'grok-test-fast' }).hover()
  await win.getByRole('button', { name: 'Add grok-test-fast to favorites' }).click()
  await win.getByRole('tab', { name: 'Favorites' }).click()
  assert.deepEqual([await rows(), await win.locator('.model-row .model-of').allInnerTexts()], [['grok-test-fast'], ['Grok']])

  // The picker leads to where the others are set up.
  await win.getByRole('button', { name: 'Manage providers' }).click()
  await win.locator('#provider-local').waitFor()

  // The providers page: all of them down the left with their version and how they stand...
  await win.locator('.prov-item .prov-version').first().waitFor()
  const listed = (await win.locator('.prov-item-text').allInnerTexts()).map((text) => text.replace(/\s*\n\s*/g, ' | '))
  assert.deepEqual(listed.slice(0, 6), ['Codex | v0.9.0 | Signed in · ChatGPT', 'Claude Code | v2.0.0 | Signed in · test@example.com · Pro plan', 'Grok | v1.2.3 | Signed in · grok.com', 'Antigravity | v1.9.0 | Signed in · Google', 'OpenCode | Not found', 'Local models | Not running'])
  // ...one that was not found is off, and cannot be switched on until it is.
  const notFound = win.getByRole('switch', { name: 'Use Local models for bots' })
  assert.deepEqual([await notFound.isChecked(), await notFound.isDisabled()], [false, true])
  assert.deepEqual([await win.getByRole('switch', { name: 'Use Antigravity for bots' }).isChecked(), await win.getByRole('switch', { name: 'Use Antigravity for bots' }).isDisabled()], [true, false])
  // ...and the one that is picked beside the list, with the models it reports and the bots on it.
  await win.locator('.prov-item a', { hasText: 'Claude Code' }).click()
  await win.locator('.prov-head h3', { hasText: 'Claude Code' }).waitFor()
  await win.locator('.prov-models li').first().waitFor()
  assert.deepEqual((await win.locator('.prov-models li').allInnerTexts()).map((text) => text.split('\n')[0]), ['Claude Opus 9', 'Claude Sonnet 9', 'Claude Haiku 9', 'Claude Sonnet 8'])
  assert.deepEqual((await win.locator('.prov-bots a').allInnerTexts()).map((text) => text.split('\n').pop()), ['Kumi'])
  assert.match(await win.locator('.prov-detail .set-row').innerText(), /Program path[\s\S]*Using .*fake-claude\.mjs/)
  // The switch in the list takes a provider away from the bots altogether.
  await win.getByRole('switch', { name: 'Use Grok for bots' }).click()
  await until(async () => (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).settings.disabledProviders.includes('grok'), 10_000)
  await win.locator('#provider-grok .prov-standing', { hasText: 'Switched off' }).waitFor()

  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('the order of the bots: as they were made, the one last talked with first, or the owner’s own, dragged or moved from the keyboard', async () => {
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`) })
  const settings = async () => (await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')).settings
  const alder = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Alder', provider: 'mock', look: { creature: 'cat' } })
  const birch = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Birch', provider: 'mock', look: { creature: 'bear' } })
  await showsBot(win, 'Birch')
  /** The bots as the sidebar lists them. */
  const listed = () => win.locator('.sidebar .row.bot .name').allInnerTexts()
  const row = (name) => win.locator('.sidebar .row.bot', { hasText: name })
  const order = async (name) => {
    await win.getByRole('button', { name: 'Order of the bots' }).click()
    await win.getByRole('menuitemradio', { name }).click()
  }

  // As they were made: the newest last. Nothing is dragged in this order.
  assert.deepEqual((await listed()).slice(-2), ['Alder', 'Birch'])
  assert.equal((await listed())[0], 'Kumi')
  assert.equal(await row('Alder').locator('xpath=..').getAttribute('draggable'), 'false')

  // The one last talked with first; a bot nothing was said to yet goes by when it was made.
  await order('Last message')
  await until(async () => (await listed()).slice(0, 2).join() === 'Birch,Alder', 10_000)
  await row('Alder').click()
  await win.locator('.empty h1', { hasText: 'Alder' }).waitFor()
  await win.locator('.composer .composer-input').fill('Which tree are you?')
  await win.keyboard.press('Meta+Enter')
  await win.locator('.msg.assistant', { hasText: 'Echo: Which tree are you?' }).waitFor({ timeout: 20_000 })
  await until(async () => (await listed()).slice(0, 2).join() === 'Alder,Birch', 10_000)
  await win.getByRole('button', { name: 'Order of the bots' }).click()
  assert.equal(await win.getByRole('menuitemradio', { name: 'Last message' }).getAttribute('aria-checked'), 'true')
  await shot('bot-order-menu')
  await win.keyboard.press('Escape')

  // Their own order starts as what is showing, and is kept on the server, for the phone to list them the same.
  const before = await listed()
  await order('My own order')
  await until(async () => (await settings()).botSort === 'manual', 10_000)
  assert.deepEqual(await listed(), before)
  assert.deepEqual((await settings()).botOrder.slice(0, 2), [alder.id, birch.id])

  // A bot is dragged to its place: onto the upper half of another puts it before that one.
  await row('Birch').dragTo(row('Alder'), { targetPosition: { x: 40, y: 4 } })
  await until(async () => (await listed()).slice(0, 2).join() === 'Birch,Alder', 10_000)
  await until(async () => (await settings()).botOrder.slice(0, 2).join() === `${birch.id},${alder.id}`, 10_000)
  // And below the last one, to the end.
  const last = (await listed()).at(-1)
  await row('Birch').dragTo(row(last), { targetPosition: { x: 40, y: 28 } })
  await until(async () => (await listed()).at(-1) === 'Birch', 10_000)
  await shot('bot-order-own')

  // From the keyboard, a place at a time, the row keeping the keyboard.
  await row('Birch').focus()
  await win.keyboard.press('Alt+ArrowUp')
  await until(async () => (await listed()).at(-2) === 'Birch', 10_000)
  await until(() => win.evaluate(() => document.activeElement?.textContent?.includes('Birch')), 10_000)
  // Moves made one right after another each start from the one before: down to the end, then up two places.
  await win.keyboard.press('Alt+ArrowDown')
  await win.keyboard.press('Alt+ArrowUp')
  await win.keyboard.press('Alt+ArrowUp')
  await until(async () => (await listed()).at(-3) === 'Birch' && (await settings()).botOrder.at(-3) === birch.id, 10_000)

  // The settings have the choice too, found by searching, and put it back.
  await win.evaluate(() => (location.hash = '/settings/general'))
  await win.getByLabel('Search settings').fill('order of the bots')
  await win.locator('.set-results button', { hasText: 'Order of the bots' }).click()
  const choice = win.getByRole('combobox', { name: 'Order of the bots' })
  assert.equal(await choice.inputValue(), 'manual')
  await choice.selectOption('recent')
  await until(async () => (await settings()).botSort === 'recent', 10_000)
  // The page's "Restore defaults" puts the order back with the rest, and keeps the owner's own for another time.
  await win.getByRole('button', { name: 'Restore defaults' }).click()
  await until(async () => (await settings()).botSort === 'created', 10_000)
  assert.ok((await settings()).botOrder.includes(birch.id))
  await win.keyboard.press('Escape')
  await win.keyboard.press('Escape')
  await showsBot(win, 'Kumi')
  assert.deepEqual((await listed()).slice(-2), ['Alder', 'Birch'])
  // The owner's order is kept for when it is chosen again, without the bots that are gone.
  await ask(LOCAL_PORT, 'local-home', 'DELETE', `/api/bots/${alder.id}`)
  await ask(LOCAL_PORT, 'local-home', 'DELETE', `/api/bots/${birch.id}`)
  const kept = (await settings()).botOrder
  assert.ok(kept.length && !kept.includes(alder.id) && !kept.includes(birch.id))
  await ask(LOCAL_PORT, 'local-home', 'PATCH', '/api/settings', { botOrder: [] })

  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('hidden bots: pinned at the foot under Hidden, folded on this computer, what they say not counted unless it is for the owner, hidden and listed again from a row or a bot’s settings', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`) })
  const local = (method, url, body) => ask(LOCAL_PORT, 'local-home', method, url, body)
  const saved = async () => (await local('GET', '/api/state')).settings
  // Made one after another, so they are listed in this order. Named as no other test's bots are, which some tests leave behind.
  const scout = await local('POST', '/api/bots', { name: 'Lookout', provider: 'mock', look: { creature: 'cat' } })
  const helper = await local('POST', '/api/bots', { name: 'Sleuth', provider: 'mock', look: { creature: 'bug' } })
  const checker = await local('POST', '/api/bots', { name: 'Verifier', provider: 'mock', look: { creature: 'bear' } })
  await showsBot(win, 'Verifier')
  /** The bots the sidebar lists, and the ones under Hidden while it is unfolded. */
  const listed = () => win.locator('.sidebar .side-scroll .row.bot .name').allInnerTexts()
  const tucked = () => win.locator('.sidebar .hidden-list .row.bot .name').allInnerTexts()
  const row = (name) => win.locator('.sidebar .row.bot', { hasText: name })
  const head = win.locator('.sidebar .hidden-head')
  // The count on the app's icon. With its window off the screen the app only notes it, for this to read.
  const offScreen = !process.env.OPENKUMI_TEST_SHOW
  const counted = () => app.evaluate(() => globalThis.attention.count)
  assert.equal(await head.count(), 0, 'with nothing hidden there is no Hidden')

  // A right-click on a row hides the bot: it leaves the list for Hidden, pinned under it at the foot of the list, folded.
  await row('Sleuth').click({ button: 'right' })
  const menu = win.getByRole('menu', { name: 'Sleuth' })
  await menu.waitFor()
  await shot('hidden-bots-menu')
  await menu.getByRole('menuitem', { name: /Hide from the sidebar/ }).click()
  await menu.waitFor({ state: 'detached' })
  await until(async () => (await saved()).hiddenBots.join() === helper.id, 10_000)
  await until(async () => !(await listed()).includes('Sleuth'), 10_000)
  assert.equal(await head.getAttribute('aria-expanded'), 'false')
  assert.equal(await head.locator('.hidden-count').innerText(), '1')
  assert.deepEqual(await tucked(), [])
  const [list, fold, panel] = await Promise.all([win.locator('.sidebar .side-scroll').boundingBox(), head.boundingBox(), win.locator('.sidebar .panel').boundingBox()])
  assert.ok(list.y + list.height <= fold.y && fold.y + fold.height <= panel.y + panel.height, 'Hidden sits under the list, at the foot of the bots')

  // The main assistant is always listed.
  await row('Kumi').click({ button: 'right' })
  assert.ok(await win.getByRole('menuitem', { name: /Hide from the sidebar/ }).isDisabled())
  await win.keyboard.press('Escape')
  await win.getByRole('menu').waitFor({ state: 'detached' })

  // A bot's settings hide it too, under Sidebar. The main assistant's switch is off, and cannot be turned on.
  await row('Verifier').hover()
  await win.getByRole('button', { name: 'Settings for Verifier' }).click()
  const toggle = win.locator('#bot-hidden .switch')
  assert.equal(await toggle.isChecked(), false)
  await toggle.click()
  await until(async () => (await saved()).hiddenBots.join() === `${helper.id},${checker.id}`, 10_000)
  assert.equal(await toggle.isChecked(), true)
  await shot('hidden-bots-setting')
  const kumi = (await local('GET', '/api/state')).bots[0]
  await win.evaluate((id) => (location.hash = `/settings/bots/${id}`), kumi.id)
  await win.locator('.crumbs', { hasText: kumi.name }).waitFor()
  assert.equal(await toggle.isChecked(), false)
  assert.ok(await toggle.isDisabled())
  await win.keyboard.press('Escape')
  await head.locator('.hidden-count', { hasText: '2' }).waitFor()
  await row('Kumi').click()
  assert.equal(await head.getAttribute('aria-expanded'), 'false')

  // ⌘1–9 number only the bots listed.
  await row('Kumi').hover()
  await win.keyboard.down('Meta')
  await win.locator('.sidebar kbd.bot-number').first().waitFor()
  assert.equal(await win.locator('.sidebar kbd.bot-number').count(), Math.min(9, (await listed()).length))
  await win.keyboard.up('Meta')
  await win.locator('.sidebar kbd.bot-number').first().waitFor({ state: 'detached' })

  // What a hidden bot says is mostly for the bots that use it: folded, Hidden does not mark it, and the icon does not count it.
  await new Promise((r) => setTimeout(r, 1000))
  const before = offScreen ? await counted() : 0
  await local('POST', `/api/bots/${checker.id}/messages`, { text: 'hello' })
  await until(async () => {
    const t = (await local('GET', '/api/state')).threads.find((t) => t.botId === checker.id && !t.parentId && !t.archivedAt)
    return t?.status === 'idle' && (t.told ?? 0) > (t.readTo ?? 0)
  }, 30_000)
  await new Promise((r) => setTimeout(r, 1000))
  assert.equal(await head.locator('.pill').count(), 0)
  if (offScreen) assert.equal(await counted(), before)
  // That it needs its owner is marked, and counted.
  await local('POST', `/api/bots/${helper.id}/messages`, { text: '!tool notify_user {"kind":"answer","reason":"Sign in to X in its browser"}' })
  await head.locator('.pill.mark.warn', { hasText: 'Needs you' }).waitFor({ timeout: 30_000 })
  assert.equal(await head.locator('.pill').getAttribute('title'), 'Sleuth: Sign in to X in its browser')
  if (offScreen) await until(async () => (await counted()) === before + 1, 10_000)
  await shot('hidden-bots-folded')

  // Unfolded, each hidden bot wears its own mark, and Hidden says nothing more. It stays unfolded on this computer.
  await head.click()
  await until(async () => (await tucked()).join() === 'Sleuth,Verifier', 10_000)
  // Hidden grows upward from the foot, which can leave the pointer on a row: one under it shows its buttons in place of its mark.
  await win.mouse.move(700, 300)
  assert.equal(await head.getAttribute('aria-expanded'), 'true')
  assert.equal(await head.locator('.pill').count(), 0)
  await row('Sleuth').locator('.pill.mark.warn').waitFor()
  await row('Verifier').locator('.dot.new').waitFor()
  assert.equal(await win.evaluate(() => JSON.parse(localStorage.getItem('openkumi.prefs')).hiddenOpen), true)
  await shot('hidden-bots-open')
  await head.click()
  await win.locator('.sidebar .hidden-list').waitFor({ state: 'detached' })

  // A hidden bot opened from elsewhere (its address, as the search or a notification opens it) unfolds Hidden, its row lit.
  await win.evaluate((id) => (location.hash = `/${id}`), checker.id)
  await win.locator('.sidebar .hidden-list .row.bot.active', { hasText: 'Verifier' }).waitFor()
  assert.equal(await head.getAttribute('aria-expanded'), 'true')

  // The eye on a hidden row lists it again, where it was in the order.
  await row('Sleuth').hover()
  await win.getByRole('button', { name: 'Show Sleuth in the sidebar' }).click()
  await until(async () => (await saved()).hiddenBots.join() === checker.id, 10_000)
  await until(async () => (await listed()).slice(-2).join() === 'Lookout,Sleuth', 10_000)
  // And so does a right-click on one; with none hidden, Hidden goes.
  await row('Verifier').click({ button: 'right' })
  await win.getByRole('menuitem', { name: /Show in the sidebar/ }).click()
  await head.waitFor({ state: 'detached' })
  assert.deepEqual((await listed()).slice(-3), ['Lookout', 'Sleuth', 'Verifier'])
  assert.deepEqual((await saved()).hiddenBots, [])

  for (const made of [scout, helper, checker]) await local('DELETE', `/api/bots/${made.id}`)
  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('channels: one is made from the sidebar, its owner’s bot is mentioned and posts what it came to, files show every version, and archiving makes it read-only', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  win.on('dialog', (dialog) => dialog.accept())
  const local = (method, url, body) => ask(LOCAL_PORT, 'local-home', method, url, body)
  // Named as no other test's bot is.
  const stork = await local('POST', '/api/bots', { name: 'Stork', provider: 'mock', look: { creature: 'bunny' } })
  await showsBot(win, 'Stork')

  // Made from the + by Channels, with the bot in it from the start; it opens once it is made.
  await win.locator('.side-channels button[aria-label="New channel"]').click()
  const dialog = win.getByRole('dialog', { name: 'New channel' })
  await dialog.locator('.ch-name-field input').fill('Nest Test')
  await dialog.getByPlaceholder('The house and the week').fill('Trying channels')
  await dialog.locator('label.ch-check', { hasText: 'Stork' }).locator('input').check()
  await dialog.getByRole('button', { name: 'Make channel' }).click()
  await win.locator('.sidebar .row.channel', { hasText: 'nest-test' }).waitFor()
  await until(async () => (await win.evaluate(() => location.hash)) === '#/-channel/nest-test', 10_000)
  assert.equal(await win.locator('.parts > header .title').innerText(), '# nest-test')

  // The @ menu offers the bot, which is in it; picked, it is written in, and the message mentions it.
  const box = win.locator('.ch-composer .composer-input')
  await box.fill('@Sto')
  const menu = win.getByRole('listbox', { name: 'Mention' })
  await menu.waitFor()
  assert.deepEqual(await menu.locator('.ch-menu-head').allInnerTexts(), ['Your bots in #nest-test'])
  assert.match(await menu.getByRole('option').first().innerText(), /Stork\s+will start working/)
  await menu.getByRole('option', { name: /Stork/ }).click()
  assert.equal(await written(box), '@Stork ')
  await box.pressSequentially('!say Closed on Friday.')
  await box.press('Enter')
  // By its own words: the bot's answer, which may be here already, quotes them too.
  await win.locator('.ch-post .ch-words', { hasText: '!say Closed on Friday.' }).waitFor()
  // Only its owner's mention sets it to work: what it came to is posted under its name, answering the message that asked.
  const posts = win.locator('.ch-post')
  const card = posts.nth(1)
  await card.waitFor({ timeout: 60_000 })
  assert.equal(await card.locator('.ch-who b').innerText(), 'Stork')
  assert.equal(await card.locator('.ch-words').innerText(), 'Closed on Friday.')
  assert.match(await card.locator('.ch-reply').innerText(), /^You @Stork !say Closed on Friday\.$/)
  assert.deepEqual(await win.locator('.ch-day').allInnerTexts(), ['Today'])

  // Answered: its name is there to set it to work, over the words of what is answered; Escape takes both back.
  await card.hover()
  await card.getByRole('button', { name: 'Reply to Stork' }).click()
  const answering = win.locator('.ch-answering')
  assert.match(await answering.innerText(), /Replying to Stork Closed on Friday\./)
  await until(async () => (await written(box)) === '@Stork ', 5_000)
  await box.press('Escape')
  await answering.waitFor({ state: 'detached' })
  await until(async () => (await written(box)) === '', 5_000)
  // Words written before it are kept behind the name; one that cannot be sent is put back with what it answers.
  await box.fill('Thanks')
  await card.hover()
  await card.getByRole('button', { name: 'Reply to Stork' }).click()
  await until(async () => (await written(box)) === '@Stork Thanks', 5_000)
  await win.route('**/api/channels/nest-test/messages', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()))
  await win.locator('.ch-composer').getByRole('button', { name: 'Send' }).click()
  await win.locator('.notice.error').waitFor()
  await until(async () => (await written(box)) === '@Stork Thanks', 5_000)
  await answering.waitFor()
  await box.press('Escape')
  await answering.waitFor({ state: 'detached' })
  await until(async () => (await written(box)) === 'Thanks', 5_000)
  // The name taken out, to only say something, stays out when it is put back.
  await card.hover()
  await card.getByRole('button', { name: 'Reply to Stork' }).click()
  await until(async () => (await written(box)) === '@Stork Thanks', 5_000)
  await box.fill('Only thanks')
  await Promise.all([win.waitForEvent('requestfailed'), win.locator('.ch-composer').getByRole('button', { name: 'Send' }).click()])
  await until(async () => (await written(box)) === 'Only thanks', 5_000)
  await answering.waitFor()
  await win.unroute('**/api/channels/nest-test/messages')
  await box.press('Escape')
  await answering.waitFor({ state: 'detached' })
  // A long post is folded, and opened where it is.
  await card.hover()
  await card.getByRole('button', { name: 'Reply to Stork' }).click()
  await box.fill(Array.from({ length: 60 }, (_, i) => `Line ${i + 1}`).join('\n'))
  await box.press('Enter')
  const long = posts.last()
  await long.locator('.ch-reply', { hasText: 'Stork Closed on Friday.' }).waitFor()
  await answering.waitFor({ state: 'detached' })
  const tall = () => long.locator('.ch-words').evaluate((el) => el.clientHeight)
  assert.ok((await tall()) < 200)
  await long.getByRole('button', { name: 'Read the rest' }).click()
  assert.ok((await tall()) > 600)
  await long.getByRole('button', { name: 'Show less' }).click()
  assert.ok((await tall()) < 200)
  // The line above it leads to what it answers, marked for a moment.
  await long.locator('.ch-reply').click()
  await win.locator('.ch-post.found', { hasText: 'Closed on Friday.' }).first().waitFor()

  // Its own chat keeps the record of what it posted, like a run of an automation.
  await card.hover()
  await card.getByRole('button', { name: 'Open Stork’s conversation' }).click()
  const record = win.locator('.ch-report', { hasText: 'In #nest-test' })
  await record.waitFor()
  assert.match(await record.locator('.bm-chip').innerText(), /Posted/)

  // Files: shared twice at one path, two versions; an older one is shown when picked.
  const share = (text) => fetch(`http://127.0.0.1:${LOCAL_PORT}/api/channels/nest-test/files?path=notes/plan.md`, { method: 'POST', headers: { Authorization: `Bearer ${tokenOf('local-home')}` }, body: text }).then((r) => r.json())
  await share('First plan')
  await share('Second plan')
  await win.evaluate(() => (location.hash = '/-channel/nest-test/files/notes/plan.md'))
  await win.locator('.ch-tree-row.on', { hasText: 'plan.md' }).waitFor()
  assert.match(await win.locator('.ch-tree-row.on .pill').innerText(), /2 versions/)
  await win.locator('.ch-file-preview', { hasText: 'Second plan' }).waitFor()
  await win.locator('.ch-version').nth(1).click()
  await win.locator('.ch-file-preview', { hasText: 'First plan' }).waitFor()
  assert.equal(await win.locator('.ch-file-bar').getByText('An older version').count(), 1)

  // Archived from Members: read-only, folded away under Archived, and brought back from its banner.
  await win.evaluate(() => (location.hash = '/-channel/nest-test'))
  await win.getByRole('button', { name: 'Members', exact: true }).click()
  await win.getByRole('dialog').getByRole('button', { name: /Archive channel/ }).click()
  await win.keyboard.press('Escape')
  await win.locator('.ch-archived', { hasText: 'Archived by you' }).waitFor()
  assert.equal(await win.locator('.ch-composer').count(), 0)
  await win.locator('.sidebar .hidden-head', { hasText: 'Archived' }).waitFor()
  await win.locator('.ch-archived').getByRole('button', { name: 'Unarchive' }).click()
  await win.locator('.ch-composer').waitFor()

  // Hidden from its row's menu: it goes under Hidden, folded, and what bots post there is not counted.
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`) })
  const hiddenNow = async () => (await local('GET', '/api/state')).settings.hiddenChannels.join()
  const row = win.locator('.side-channels .row.channel', { hasText: 'nest-test' })
  const tucked = win.locator('.hidden-list .row.channel', { hasText: 'nest-test' })
  const fold = win.locator('.sidebar .hidden-head', { hasText: 'Hidden' })
  await win.locator('.sidebar .row.bot', { hasText: 'Kumi' }).first().click()
  await row.click({ button: 'right' })
  await shot('hidden-channel-menu')
  await win.getByRole('menu', { name: '#nest-test' }).getByRole('menuitem', { name: /Hide from the sidebar/ }).click()
  await row.waitFor({ state: 'detached' })
  await until(async () => (await hiddenNow()) === 'nest-test', 10_000)
  assert.equal(await fold.locator('.hidden-count').innerText(), '1')
  if ((await fold.getAttribute('aria-expanded')) === 'true') await fold.click()
  const unread = async () => (await local('GET', '/api/channels/nest-test')).unread
  const from = await unread()
  await local('POST', `/api/bots/${stork.id}/messages`, { text: '!tool channel_post {"channel":"nest-test","text":"For the other bots."}' })
  await until(async () => (await unread()) === from + 1, 30_000)
  assert.equal(await fold.locator('.ch-at').count(), 0)
  await fold.click()
  await tucked.waitFor()
  assert.equal(await tucked.locator('.ch-count').count(), 0)
  await win.mouse.move(700, 300)
  await shot('hidden-channel-open')
  // Its members say so too, opened from the button on its row, and list it again there: now what is unread counts.
  await tucked.hover()
  await win.getByRole('button', { name: 'Options for #nest-test' }).click()
  await win.getByRole('menuitem', { name: 'Members' }).click()
  const toggle = win.getByRole('dialog').getByRole('switch', { name: 'Hide from the sidebar' })
  assert.equal(await toggle.isChecked(), true)
  await shot('hidden-channel-members')
  await toggle.click()
  await row.locator('.ch-count', { hasText: String(from + 1) }).waitFor()
  assert.equal(await hiddenNow(), '')
  await win.keyboard.press('Escape')
  // Hidden as it is made: it opens, and Hidden with it, so its row is in sight.
  await win.locator('.side-channels button[aria-label="New channel"]').click()
  await dialog.locator('.ch-name-field input').fill('Quiet Test')
  await dialog.getByRole('switch', { name: 'Hide from the sidebar' }).click()
  await shot('hidden-channel-new')
  await dialog.getByRole('button', { name: 'Make channel' }).click()
  await win.locator('.hidden-list .row.channel.active', { hasText: 'quiet-test' }).waitFor()
  assert.equal(await hiddenNow(), 'quiet-test')
  await fold.click()
  await local('POST', '/api/channels/quiet-test/leave')
  await fold.waitFor({ state: 'detached' })
  assert.equal(await hiddenNow(), '')
  await win.evaluate(() => (location.hash = '/-channel/nest-test'))

  // Left again, and the bot deleted, so the tests after this one see neither.
  await local('POST', '/api/channels/nest-test/leave')
  await local('DELETE', `/api/bots/${stork.id}`)
  await win.locator('.sidebar .row.channel', { hasText: 'nest-test' }).waitFor({ state: 'detached' })
})

test('channels: several are tagged in one message, wherever the cursor is, from the @ button, or by a name written by hand, and each tag is drawn apart from the text', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  const local = (method, url, body) => ask(LOCAL_PORT, 'local-home', method, url, body)
  const made = []
  for (const name of ['Curlew', 'Dunlin']) made.push(await local('POST', '/api/bots', { name, provider: 'mock' }))
  await local('POST', '/api/channels', { name: 'marsh', bots: made.map((b) => b.id) })
  await win.locator('.sidebar .row.channel', { hasText: 'marsh' }).click()
  const box = win.locator('.ch-composer .composer-input')
  const menu = win.getByRole('listbox', { name: 'Mention' })
  /** Who the line beside the buttons says will start, without the faces before it. */
  const starts = () => win.locator('.ch-starts').evaluate((el) => el.lastElementChild?.textContent ?? '')
  const tags = () => box.locator('.composer-tag').allTextContents()
  /** The last message its person posted: its words, and who it names. */
  const posted = async () => {
    const mine = (await local('GET', '/api/channels/marsh/messages')).messages.filter((m) => m.author.kind === 'person')
    return mine.length ? `${mine.length}: ${mine.at(-1).text} → ${mine.at(-1).mentions.map((m) => made.find((b) => b.id === m.botId)?.name).join()}` : ''
  }

  // Two typed one after the other, the second in front of what is there already: a tag each, and both start.
  await box.pressSequentially('@cur')
  await menu.getByRole('option', { name: /Curlew/ }).waitFor()
  await box.press('Enter')
  await box.pressSequentially('count the nests')
  for (let i = 0; i < 'count the nests'.length; i++) await box.press('ArrowLeft')
  await box.pressSequentially('and @dun')
  await menu.getByRole('option', { name: /Dunlin/ }).waitFor()
  await box.press('Enter')
  await menu.waitFor({ state: 'detached' })
  assert.deepEqual(await tags(), ['@Curlew', '@Dunlin'])
  assert.equal(await written(box), '@Curlew and @Dunlin count the nests')
  assert.equal(await starts(), 'Curlew and Dunlin will start')
  await win.locator('.ch-composer').getByRole('button', { name: 'Send' }).click()
  await until(async () => (await posted()) === '1: @Curlew and @Dunlin count the nests → Curlew,Dunlin', 10_000)
  assert.equal(await starts(), '')

  // Written by hand, a whole name is a tag too; one key takes it out whole, and in code it is only text.
  await box.pressSequentially('`@Curlew` or @dunlin, and @Curlew ')
  await until(async () => (await tags()).join() === '@Dunlin,@Curlew', 5_000)
  await box.press('Backspace')
  await box.press('Backspace')
  assert.deepEqual(await tags(), ['@Dunlin'])
  assert.equal(await starts(), 'Dunlin will start')
  await box.pressSequentially('go')
  await box.press('Enter')
  await until(async () => (await posted()) === '2: `@Curlew` or @Dunlin, and go → Dunlin', 10_000)

  // From the button the menu stays, for several to be ticked and taken out again, until Done.
  await win.getByRole('button', { name: 'Mention someone' }).click()
  await menu.getByRole('option', { name: /Curlew/ }).click()
  await menu.getByRole('option', { name: /Dunlin/ }).click()
  assert.deepEqual(await tags(), ['@Curlew', '@Dunlin'])
  await menu.getByRole('option', { name: /Curlew/ }).click()
  assert.deepEqual(await tags(), ['@Dunlin'])
  await win.getByRole('button', { name: 'Done' }).click()
  await menu.waitFor({ state: 'detached' })
  assert.equal(await written(box), '@Dunlin ')
  // The next goes after the last, also when that was picked for an @ and one letter, as wide in the editor as the tag and its space.
  await box.fill('')
  await box.pressSequentially('@c')
  await win.getByRole('button', { name: 'Mention someone' }).click()
  await menu.getByRole('option', { name: /Curlew/ }).click()
  await menu.getByRole('option', { name: /Dunlin/ }).click()
  assert.deepEqual(await tags(), ['@Curlew', '@Dunlin'])
  await box.fill('')

  await local('POST', '/api/channels/marsh/leave')
  for (const bot of made) await local('DELETE', `/api/bots/${bot.id}`)
  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('what is written and not sent is there after the app was closed: in a bot’s chat, on its card, and in a channel with who it names and what it answers', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  let win = await launch()
  await showsBot(win, 'Kumi')
  const local = (method, url, body) => ask(LOCAL_PORT, 'local-home', method, url, body)
  const made = []
  for (const name of ['Plover', 'Avocet']) made.push(await local('POST', '/api/bots', { name, provider: 'mock' }))
  const [plover, avocet] = made
  await local('POST', '/api/channels', { name: 'dunes', bots: made.map((b) => b.id) })
  await local('POST', '/api/channels/dunes/messages', { text: 'Who counts on Friday?', mentions: [] })
  await local('POST', `/api/bots/${avocet.id}/messages`, { text: '!tool ask_user {"questions":[{"question":"Which beach?","options":["North","South"]},{"question":"Who comes along?"}]}' })
  await showsBot(win, 'Avocet')
  const go = (hash) => win.evaluate((to) => (location.hash = to), hash)
  const chat = () => win.locator('.composer:not(.ch-composer) .composer-input')
  const box = () => win.locator('.ch-composer .composer-input')
  const answer = () => win.locator('.scroller .questions.in-chat')

  await go(`/${avocet.id}`)
  await answer().getByText('South', { exact: true }).click()
  await go('/-channel/dunes')
  const post = win.locator('.ch-post', { hasText: 'Who counts on Friday?' })
  await post.hover()
  await post.getByRole('button', { name: /^Reply/ }).click()
  await box().pressSequentially('@Plover and @Avocet, both of you')
  await until(async () => (await win.locator('.ch-starts').innerText()).includes('Plover and Avocet will start'), 5_000)
  await go(`/${plover.id}`)
  // And closed right after the last letter.
  await chat().fill('Could you count the nests\nbefore the tide?')
  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)

  win = await launch()
  await showsBot(win, 'Plover')
  await go(`/${plover.id}`)
  // A line each.
  await until(async () => (await chat().locator('p').allTextContents()).join('|') === 'Could you count the nests|before the tide?', 10_000)
  await go('/-channel/dunes')
  await until(async () => (await written(box())) === '@Plover and @Avocet, both of you', 10_000)
  assert.deepEqual(await box().locator('.composer-tag').allTextContents(), ['@Plover', '@Avocet'])
  assert.match(await win.locator('.ch-starts').innerText(), /Plover and Avocet will start/)
  assert.match(await win.locator('.ch-answering').innerText(), /Who counts on Friday\?/)
  await go(`/${avocet.id}`)
  await answer().waitFor()
  assert.equal(await answer().locator('[aria-checked="true"], [aria-pressed="true"]').innerText().then((text) => text.includes('South')), true)

  // Sent, it is gone for good.
  await go(`/${plover.id}`)
  await chat().press('Enter')
  await win.locator('.scroller', { hasText: 'before the tide?' }).waitFor()
  await until(async () => (await written(chat())) === '', 5_000)
  await go('/-channel/dunes')
  await box().fill('')
  await win.locator('.ch-answering button').click()
  await win.reload()
  await showsBot(win, 'Plover')
  await go(`/${plover.id}`)
  await chat().waitFor()
  assert.equal(await written(chat()), '')
  assert.deepEqual(await win.evaluate(() => Object.keys(localStorage).filter((key) => key.includes('/draft/'))), [])

  await local('POST', '/api/channels/dunes/leave')
  for (const bot of made) await local('DELETE', `/api/bots/${bot.id}`)
  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('master prompt: each bot’s line set from one page, and all a bot is told read there, with nothing to change it', async () => {
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`) })
  const state = () => ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')

  // Found from the search; the master prompt itself is only there to read.
  await win.evaluate(() => (location.hash = '/settings/general'))
  await win.getByLabel('Search settings').fill('master prompt')
  await win.locator('.set-results button', { hasText: 'What a bot is told' }).click()
  await win.getByRole('button', { name: 'Show', exact: true }).waitFor()
  assert.equal(await win.locator('.set-body textarea').count(), 0, 'there is no box to write the master prompt in')
  await shot('master-prompt')

  // What each bot is for, which the others are told.
  const line = win.getByLabel('What Kumi is for')
  assert.match(await line.inputValue(), /^Everyday questions and tasks/)
  await line.fill('Runs the household.')
  await line.blur()
  await until(async () => (await state()).bots[0].description === 'Runs the household.', 10_000)

  // Everything a bot is told, to read.
  await win.getByRole('button', { name: 'Show', exact: true }).click()
  const told = win.locator('.prompt-text')
  await told.waitFor()
  assert.match(await told.innerText(), /^You are Kumi,[\s\S]*# Principles[\s\S]*\*\*Work as a team\.\*\*[\s\S]*# Working in OpenKumi/)
  await shot('master-prompt-told')
  await win.keyboard.press('Escape')

  // A bot's own page has its line too.
  await win.evaluate(() => (location.hash = '/settings/bots/kumi'))
  assert.equal(await win.getByLabel('What it is for', { exact: true }).inputValue(), 'Runs the household.')

  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('a bot’s id: changed on its page, which follows the bot to its new address, as do links from before', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`), fullPage: true })
  const state = () => ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')
  const here = () => win.evaluate(() => location.hash)
  // Made as "Assistant" and renamed since: the id it was made with stayed.
  const made = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Assistant', provider: 'mock', emoji: '📅', look: { creature: 'cat', color: 'mint' } })
  await ask(LOCAL_PORT, 'local-home', 'PATCH', `/api/bots/${made.id}`, { name: 'Scheduler' })
  await ask(LOCAL_PORT, 'local-home', 'POST', `/api/bots/${made.id}/messages`, { text: 'hello' })
  await until(async () => (await state()).threads.some((t) => t.botId === 'assistant' && t.status === 'idle' && !t.parentId), 20_000)

  await win.evaluate(() => (location.hash = '/settings/bots/assistant'))
  const field = win.getByLabel('Id', { exact: true })
  const button = (name) => win.locator('#bot-id').getByRole('button', { name, exact: true })
  // Greyed out until it is to be changed, and only Save changes it: not leaving the field, not Cancel.
  assert.equal(await field.inputValue(), 'assistant')
  assert.ok(await field.isDisabled())
  await button('Change id').click()
  assert.ok(await field.isEnabled())
  await field.fill('Planner')
  await field.blur()
  await button('Cancel').click()
  assert.ok(await field.isDisabled())
  assert.equal(await field.inputValue(), 'assistant')
  await new Promise((r) => setTimeout(r, 300))
  assert.ok((await state()).bots.some((b) => b.id === 'assistant'))
  assert.equal(await here(), '#/settings/bots/assistant')
  await button('Change id').click()
  await field.fill('Scheduler')
  await button('Save').click()
  // The page stays, at the bot's new address, and says the id it had still reaches it.
  await until(async () => (await here()) === '#/settings/bots/scheduler', 10_000)
  await until(async () => (await field.inputValue()) === 'scheduler')
  assert.ok(await field.isDisabled(), 'greyed out again once saved')
  await win.locator('#bot-id p', { hasText: 'Its earlier id, assistant, still reaches it.' }).waitFor()
  assert.deepEqual((await state()).bots.find((b) => b.id === 'scheduler').formerIds, ['assistant'])
  await shot('bot-id')

  // A link from before (a notification, a message it sent) goes to its conversation, which went with it.
  await win.evaluate(() => (location.hash = '/assistant'))
  await until(async () => (await here()) === '#/scheduler', 10_000)
  await win.locator('.msg.assistant', { hasText: 'Echo: hello' }).waitFor()

  // An id it cannot have is refused under the field, and nothing changes.
  await win.evaluate(() => (location.hash = '/settings/bots/scheduler'))
  await button('Change id').click()
  await field.fill('settings')
  // Enter saves too, once it is being changed.
  await field.press('Enter')
  await win.locator('#bot-id .err', { hasText: '“settings” is the address of a page in the app' }).waitFor()
  assert.ok(await field.isEnabled(), 'still being changed, to put right')
  await shot('bot-id-refused')
  assert.ok((await state()).bots.some((b) => b.id === 'scheduler'))

  await ask(LOCAL_PORT, 'local-home', 'DELETE', '/api/bots/scheduler')
  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('usage: what the bots’ models used by provider, model and bot, what it would cost as API calls, and how much of each plan is used', async (t) => {
  // The list of prices is a stand-in: nothing is fetched from outside.
  const list = http.createServer((_, res) => res.end(JSON.stringify({ 'fake-model': { input_cost_per_token: 0.000001, cache_read_input_token_cost: 0.0000001, output_cost_per_token: 0.00001, mode: 'chat' } })))
  await new Promise((resolve) => list.listen(0, '127.0.0.1', resolve))
  env.OPENKUMI_PRICES_URL = `http://127.0.0.1:${list.address().port}/prices.json`
  t.after(() => (list.close(), delete env.OPENKUMI_PRICES_URL))
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`), fullPage: true })
  const api = (method, url, body) => ask(LOCAL_PORT, 'local-home', method, url, body)

  // A bot on each engine, each asked one thing. The stand-in engines say what a turn used: Claude Code
  // 100 tokens sent and 10 written, for a quarter of a dollar; Codex 200 and 20, with no price of its own.
  for (const [name, provider] of [['Counter Claude', 'claude-code'], ['Counter Codex', 'codex']]) {
    const bot = await api('POST', '/api/bots', { name, provider, look: { creature: 'cat', color: 'sky', hat: 'none', extra: 'none', clothes: 'navy' } })
    const thread = await api('POST', `/api/bots/${bot.id}/messages`, { text: 'count this' })
    await until(async () => (await api('GET', `/api/threads/${thread.id}`)).thread.status === 'idle')
  }

  // Usage is the second side of Stats, which opens on the team.
  await win.locator('.sidebar').getByRole('link', { name: 'Stats' }).click()
  await win.getByRole('button', { name: 'Usage', exact: true }).click()
  const row = (name) => win.locator('.usage-list-row', { hasText: name })
  await row('Counter Codex').waitFor()
  assert.equal(await win.locator('.sidebar a[aria-current="page"]').getAttribute('aria-label'), 'Stats')
  // By bot: its tokens, and what they would cost. Claude Code's cost is its own; Codex's is from the list of prices.
  assert.match(await row('Counter Claude').innerText(), /100 sent, 60% from cache · 10 written[\s\S]*110[\s\S]*\$0\.25/)
  assert.match(await row('Counter Codex').innerText(), /200 sent, 25% from cache · 20 written[\s\S]*220[\s\S]*<\$0\.01/)
  // By model, under the name its maker gives it, and by provider.
  assert.match(await row('claude-test-1').innerText(), /Claude Code/)
  assert.match(await row('fake-model').innerText(), /Codex/)
  assert.ok((await win.locator('.usage-tile-value').first().innerText()).length > 0)

  // How much of each plan is used, as the engines' own programs say.
  const plan = (name) => win.locator('.usage-limit', { hasText: name })
  await plan('Claude Code').locator('.usage-meter').first().waitFor({ timeout: 30_000 })
  assert.match(await plan('Claude Code').innerText(), /Pro plan[\s\S]*Week\s+25% used[\s\S]*Starts over[\s\S]*Week, Opus only\s+81% used[\s\S]*Nearly used up/)
  assert.match(await plan('Codex').innerText(), /Plus plan[\s\S]*Week\s+3% used/)
  assert.equal(await plan('Claude Code').locator('.usage-meter.high').count(), 1)

  // The chart: pointing at today's column says what is in it, and the same numbers are there as a table.
  await win.locator('.usage-legend', { hasText: 'Claude Code' }).waitFor()
  const plot = await win.locator('.usage-plot').boundingBox()
  await win.mouse.move(plot.x + plot.width - 3, plot.y + plot.height / 2)
  assert.match(await win.locator('.usage-tip').innerText(), /Codex[\s\S]*Claude Code[\s\S]*Total/)
  await shot('usage')
  // With the pointer still resting on that column, a shorter time is picked from the keyboard: the
  // column pointed at is not in the chart that arrives, which is drawn without it.
  await win.getByRole('button', { name: '7 days' }).focus()
  await win.keyboard.press('Enter')
  await until(async () => (await win.locator('.usage-column').count()) === 7, 10_000)
  assert.equal(await win.locator('.usage-tip').count(), 0)
  await win.getByRole('button', { name: '30 days' }).focus()
  await win.keyboard.press('Enter')
  await until(async () => (await win.locator('.usage-column').count()) === 30, 10_000)
  await win.mouse.move(5, 5)
  await win.getByRole('button', { name: 'Show as a table' }).click()
  assert.match(await win.locator('.usage-table').innerText(), /Day[\s\S]*Codex[\s\S]*Claude Code[\s\S]*Total/)
  assert.ok((await win.locator('.usage-table tbody tr').count()) >= 1)
  // By cost, and by the hour for the last day.
  await win.getByRole('button', { name: 'Cost', exact: true }).click()
  assert.match(await win.locator('.usage-table tbody tr').first().innerText(), /\$0\.\d\d/)
  await win.getByRole('button', { name: '24 hours' }).click()
  await win.locator('.usage h2', { hasText: 'By the hour' }).waitFor()
  await win.locator('.usage-table th', { hasText: 'Hour' }).waitFor()
  await shot('usage-table')

  // Settings, alone at the foot of the rail, open beside it, in the place of the bots' list, as
  // wide: the rail stays, in reach, with Settings lit, and their title is where the list's is.
  assert.equal(await win.locator('.sidebar [aria-current="page"]').getAttribute('data-tab'), 'stats')
  await win.locator('.rail-foot .rail-tab[data-tab="settings"]').click()
  await win.locator('.set-view').waitFor()
  const [view, nav] = await Promise.all([win.locator('.set-view').boundingBox(), win.locator('.set-nav').boundingBox()])
  assert.deepEqual([view.x, nav.width], [77, 248], 'beside the rail and its line, as wide as the list')
  assert.equal(await win.locator('.sidebar [aria-current="page"]').getAttribute('data-tab'), 'settings')
  assert.equal(await win.locator('.set-strip').innerText(), 'Settings')
  // The keyboard stays on the rail, as with any of its tabs.
  assert.equal(await win.evaluate(() => document.activeElement?.getAttribute('data-tab')), 'settings')
  assert.equal(await win.locator('nav.sidebar').evaluate((nav) => nav.inert), false)
  // Escape leaves them, for where they were opened.
  await win.keyboard.press('Escape')
  await win.locator('.set-view').waitFor({ state: 'detached' })
  assert.equal(await win.locator('.sidebar [aria-current="page"]').getAttribute('data-tab'), 'stats')
  assert.equal(await win.evaluate(() => document.activeElement?.getAttribute('data-tab')), 'settings')
  // Opened over the bots, the list under them is out of reach, and a tab of the rail leaves them for its place.
  await win.locator('.rail-tab[data-tab="bots"]').click()
  await win.locator('.sidebar .panel').waitFor()
  await win.locator('.rail-foot .rail-tab[data-tab="settings"]').click()
  await win.locator('.set-view').waitFor()
  assert.equal(await win.locator('.sidebar .panel').evaluate((panel) => panel.inert), true)
  await win.locator('.rail-tab[data-tab="today"]').click()
  await win.locator('.set-view').waitFor({ state: 'detached' })
  assert.equal(await win.locator('.sidebar [aria-current="page"]').getAttribute('data-tab'), 'today')

  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('stats: you and your bots on the team view, live and replayed, with fun facts and a picture to share', async () => {
  fs.mkdirSync(`${tmp}/app`, { recursive: true })
  fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const win = await launch()
  await showsBot(win, 'Kumi')
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`), fullPage: true })
  const api = (method, url, body) => ask(LOCAL_PORT, 'local-home', method, url, body)
  // An earlier test switched messages between bots off: on for this one, and back as it was after.
  const before = (await api('GET', '/api/state')).settings.botMessages
  await api('PATCH', '/api/settings', { botMessages: true })
  const look = { creature: 'bunny', color: 'sky', hat: 'none', extra: 'none', clothes: 'navy' }
  const scout = await api('POST', '/api/bots', { name: 'Team Scout', provider: 'mock', look })
  const keeper = await api('POST', '/api/bots', { name: 'Team Keeper', provider: 'mock', look })
  // The owner writes to Scout, which writes to Keeper; Keeper reads it in its own turn.
  const thread = await api('POST', `/api/bots/${scout.id}/messages`, { text: `!tool message_bot ${JSON.stringify({ bot_id: keeper.id, message: 'Keep this for later.' })}` })
  await until(async () => (await api('GET', `/api/threads/${thread.id}`)).thread.status === 'idle')
  await until(async () => !(await api('GET', '/api/state')).threads.some((t) => t.status === 'running'))

  // The chart at the foot of the sidebar's rail opens Stats on the team.
  await win.locator('.sidebar').getByRole('link', { name: 'Stats' }).click()
  await win.locator('.team-stage').waitFor()
  assert.equal(await win.getByRole('button', { name: 'Team View' }).getAttribute('aria-pressed'), 'true')
  assert.equal(await win.locator('.sidebar a[aria-current="page"]').getAttribute('aria-label'), 'Stats')
  for (const id of [scout.id, keeper.id, '-you']) await win.locator(`.team-bot[data-bot="${id}"]`).waitFor()
  // A line joins the owner and Scout, and Scout and Keeper; there is none between the owner and Keeper.
  const line = (a, b) => win.locator(`.team-line[data-pair="${[a, b].sort().join(' ')}"]`)
  await until(async () => !(await line(scout.id, keeper.id).getAttribute('class')).includes('hidden'))
  await until(async () => !(await line('-you', scout.id).getAttribute('class')).includes('hidden'))
  assert.equal(await line('-you', keeper.id).count(), 0)
  assert.match(await win.locator('.usage-tile', { hasText: 'Messages between bots' }).innerText(), /Messages between bots\s+[1-9]/)
  assert.match(await win.locator('.team-badge').innerText(), /Live/)
  await win.locator('.team-fact', { hasText: 'Best friends' }).waitFor()
  // Pointing at a bot says what it did; nothing anyone wrote is on the page.
  await win.locator(`.team-bot[data-bot="${scout.id}"] .team-hop`).hover()
  assert.match(await win.locator('.team-tip').innerText(), /Team Scout[\s\S]*Messages from you\s+1[\s\S]*Messages to other bots\s+1[\s\S]*Works most with Team Keeper/)
  assert.ok(!(await win.locator('.team').innerText()).includes('Keep this for later'))
  await shot('stats-team')

  // The replay tells the stretch of time from its start, and goes back to live.
  await win.locator('.team-foot').getByRole('button', { name: 'Replay' }).click()
  assert.match(await win.locator('.team-badge').innerText(), /Replay/)
  await win.locator('.team-strip').waitFor()
  await win.getByRole('button', { name: '4×' }).click()
  assert.equal(await win.getByRole('button', { name: '4×' }).getAttribute('aria-pressed'), 'true')
  await win.getByRole('button', { name: 'Back to live' }).click()
  assert.match(await win.locator('.team-badge').innerText(), /Live/)

  // A picture to share, drawn here: the owner's names of things, never their words.
  await win.locator('.team-top').getByRole('button', { name: 'Share' }).click()
  const picture = win.getByRole('dialog', { name: 'Share your team' }).locator('canvas')
  await picture.waitFor()
  await until(async () => (await picture.evaluate((c) => c.toDataURL('image/png').length)) > 50_000)
  await shot('stats-share')
  await win.keyboard.press('Escape')

  // The other side is Usage, at an address of its own; Usage's address from before still opens it.
  await win.getByRole('button', { name: 'Usage', exact: true }).click()
  await win.locator('.usage').waitFor()
  await win.evaluate(() => (location.hash = '#/-stats'))
  await win.locator('.team-stage').waitFor()
  await win.evaluate(() => (location.hash = '#/-usage'))
  await win.locator('.usage').waitFor()
  assert.equal(await win.getByRole('button', { name: 'Usage', exact: true }).getAttribute('aria-pressed'), 'true')

  await api('PATCH', '/api/settings', { botMessages: before })
  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('dictation: what is said goes into the message where the cursor was, and only the words are sent', async (t) => {
  // It is written down on the Mac itself, so it needs macOS 26 and the program built beside the app.
  const program = path.resolve(import.meta.dirname, '../dist/dictation')
  const check = process.platform === 'darwin' && fs.existsSync(program) ? await new Promise((resolve) => spawn(program, ['--check']).stdout.on('data', (d) => resolve(String(d)))) : ''
  if (!check.includes('"available":true')) return t.skip('dictation needs a Mac with macOS 26 or later')
  // A Mac that is only rented for the checks has the system but not its speech models, nor anyone to allow listening.
  if (process.env.OPENKUMI_TEST_NO_DICTATION) return t.skip('this Mac cannot take dictation')
  // A recording stands in for the microphone, heard all at once and then nothing until it is stopped.
  const recording = `${tmp}/said.aiff`
  await new Promise((resolve, reject) => spawn('say', ['-o', recording, 'Could you check my calendar for tomorrow?']).on('exit', (code) => (code ? reject(new Error('say failed')) : resolve())))
  env.OPENKUMI_DICTATION_RECORDING = recording
  t.after(() => delete env.OPENKUMI_DICTATION_RECORDING)

  const win = await launch()
  await showsBot(win, 'Kumi')
  const bot = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Listener', provider: 'mock' })
  await win.evaluate((id) => (location.hash = `/${id}`), bot.id)
  const message = win.locator('.composer .composer-input')
  await message.waitFor()

  // Spoken after what was typed, and between it and what follows the cursor.
  await message.fill('Hi. Thanks!')
  await message.evaluate((el) => getSelection().collapse(el.querySelector('p').firstChild, 3))
  await win.getByRole('button', { name: 'Dictate' }).click()
  await win.locator('.listening .rec.on').waitFor()
  await until(async () => (await written(message)).includes('tomorrow'), 20_000)
  // While it listens the words are the microphone's: typing does not mix with them.
  assert.equal(await message.getAttribute('contenteditable'), 'false')
  await win.getByRole('button', { name: 'Finish dictation' }).click()
  await win.locator('.listening').waitFor({ state: 'detached' })
  assert.equal(await written(message), 'Hi. Could you check my calendar for tomorrow? Thanks!')
  // The cursor is left after the words that were spoken in.
  assert.deepEqual(await message.evaluate((el) => [getSelection().focusOffset, document.activeElement === el]), ['Hi. Could you check my calendar for tomorrow?'.length, true])

  // Escape gives up, and the message is as it was.
  await win.getByRole('button', { name: 'Dictate' }).click()
  await until(async () => (await written(message)).split('tomorrow').length > 2, 20_000)
  await message.press('Escape')
  await win.locator('.listening').waitFor({ state: 'detached' })
  assert.equal(await written(message), 'Hi. Could you check my calendar for tomorrow? Thanks!')

  // Spoken over code within a line, the words take its place, still as code.
  await message.fill('')
  await message.pressSequentially('a `b` c')
  await message.evaluate((el) => {
    const code = el.querySelector('code').firstChild
    getSelection().setBaseAndExtent(code, 0, code, 1)
  })
  await win.getByRole('button', { name: 'Dictate' }).click()
  await until(async () => (await written(message)).includes('tomorrow'), 20_000)
  await win.getByRole('button', { name: 'Finish dictation' }).click()
  await win.locator('.listening').waitFor({ state: 'detached' })
  assert.equal(await message.locator('code').innerText(), 'Could you check my calendar for tomorrow?')
  assert.equal(await written(message), 'a Could you check my calendar for tomorrow? c')
  // Spoken over the whole of it and the words after, the backticks go with it.
  await message.fill('')
  await message.pressSequentially('a `b` c')
  await message.evaluate((el) => {
    const texts = el.querySelector('p').childNodes
    getSelection().setBaseAndExtent(el.querySelector('code').firstChild, 0, texts[texts.length - 1], 2)
  })
  await win.getByRole('button', { name: 'Dictate' }).click()
  await until(async () => (await written(message)).includes('tomorrow'), 20_000)
  await win.getByRole('button', { name: 'Finish dictation' }).click()
  await win.locator('.listening').waitFor({ state: 'detached' })
  assert.equal(await message.locator('code').count(), 0)
  assert.equal(await written(message), 'a Could you check my calendar for tomorrow?')

  // Spoken over the whole message, a block of code and all, it is the words alone, with no fence left.
  await message.fill('')
  await message.pressSequentially('```')
  await message.press('Enter')
  await message.pressSequentially('ls')
  await message.press('Meta+a')
  await win.getByRole('button', { name: 'Dictate' }).click()
  await until(async () => (await written(message)).includes('tomorrow'), 20_000)
  await win.getByRole('button', { name: 'Finish dictation' }).click()
  await win.locator('.listening').waitFor({ state: 'detached' })
  assert.equal(await message.locator('pre').count(), 0)
  assert.equal(await written(message), 'Could you check my calendar for tomorrow?')

  // Sending while it listens puts the last words in first; the bot gets the text, as if it were typed.
  await message.fill('')
  await win.getByRole('button', { name: 'Dictate' }).click()
  await until(async () => (await written(message)).includes('calendar'), 20_000)
  await message.press('Enter')
  await win.locator('.msg.assistant', { hasText: 'Echo: Could you check my calendar for tomorrow?' }).waitFor()
  assert.equal(await written(message), '')
  const { threads } = await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')
  const { items } = await ask(LOCAL_PORT, 'local-home', 'GET', `/api/threads/${threads.find((th) => th.botId === bot.id).id}`)
  assert.deepEqual(items.filter((i) => i.data.role === 'user').map((i) => i.data), [{ type: 'message', role: 'user', source: 'user', text: 'Could you check my calendar for tomorrow?' }])

  await ask(LOCAL_PORT, 'local-home', 'DELETE', `/api/bots/${bot.id}`)
  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('code is written as code: ``` begins a block, Tab indents, ``` ends it, pasted code ends with its block, and what goes is the Markdown, drawn as such', async () => {
  const win = await launch()
  await showsBot(win, 'Kumi')
  const bot = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Coder', provider: 'mock' })
  // The address of a bot the window has not heard of yet opens the first bot instead.
  await win.locator('.sidebar .row.bot', { hasText: 'Coder' }).waitFor()
  await win.evaluate((id) => (location.hash = `/${id}`), bot.id)
  const box = win.locator('.composer .composer-input')
  await box.click()
  await win.keyboard.type('Look:')
  await win.keyboard.press('Shift+Enter')
  await win.keyboard.type('```js')
  await win.keyboard.press('Enter')
  // In a block, Enter makes a new line (it does not send) and Tab indents.
  await win.keyboard.type('if (a) {')
  await win.keyboard.press('Enter')
  await win.keyboard.press('Tab')
  await win.keyboard.type('go()')
  await win.keyboard.press('Enter')
  await win.keyboard.type('}')
  await win.keyboard.press('Enter')
  await win.keyboard.type('```')
  await win.keyboard.press('Enter')
  await win.keyboard.type('and `npm test`')
  assert.equal(await box.locator('pre[data-language="JavaScript"]').count(), 1)
  assert.equal(await box.locator('p code').innerText(), 'npm test')
  // Code pasted at the end ends with its block: what is typed next is a line after it, and Enter sends.
  await box.evaluate((el) => {
    const data = new DataTransfer()
    data.setData('text/plain', 'and\n```sh\nmake\n```')
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })
  await win.keyboard.type('done')
  assert.equal(await box.locator('p').last().innerText(), 'done')
  await win.keyboard.press('Enter')
  const sent = 'Look:\n```js\nif (a) {\n  go()\n}\n```\nand `npm test`and\n```sh\nmake\n```\ndone'
  await win.locator('.msg.assistant', { hasText: 'Echo: Look:' }).waitFor()
  const { threads } = await ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')
  const { items } = await ask(LOCAL_PORT, 'local-home', 'GET', `/api/threads/${threads.find((th) => th.botId === bot.id).id}`)
  assert.deepEqual(items.filter((i) => i.data.role === 'user').map((i) => i.data.text), [sent])
  assert.equal(await written(box), '')
  // The owner's own message is drawn as Markdown: its two blocks of code, and the code in its line.
  const mine = win.locator('.msg.user').last()
  assert.deepEqual(await mine.locator('.code-lang').allInnerTexts(), ['JavaScript', 'Shell'])
  assert.equal(await mine.locator('p code').first().innerText(), 'npm test')
  // Code pasted at the end of a line just above a block of code goes between the two, with a line after it to go on writing.
  await box.click()
  await win.keyboard.type('x')
  await win.keyboard.press('Shift+Enter')
  await win.keyboard.type('```')
  await win.keyboard.press('Enter')
  await win.keyboard.type('y')
  await win.keyboard.press('ArrowUp')
  await win.keyboard.press('End')
  await box.evaluate((el) => {
    const data = new DataTransfer()
    data.setData('text/plain', '\n```sh\nz\n```')
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })
  await win.keyboard.type('w')
  assert.deepEqual(await box.evaluate((el) => [...el.children].map((child) => `${child.tagName} ${child.textContent}`)), ['P x', 'PRE z', 'P w', 'PRE y'])
  await box.fill('')

  await ask(LOCAL_PORT, 'local-home', 'DELETE', `/api/bots/${bot.id}`)
  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('calls: a bot is called from its conversation, what is said shows as it is said, and the call is kept in the conversation', async (t) => {
  // Chromium's made-up microphone stands in for a real one, which the system is then not asked about,
  // and the stand-in for Codex plays the voice: small talk it answers itself, then something it hands to the bot.
  switches = ['--use-fake-device-for-media-stream']
  env.OPENKUMI_FAKE_CALL = 'chat:Hello there|says:!say Tomorrow is free.'
  t.after(() => {
    switches = []
    delete env.OPENKUMI_FAKE_CALL
  })
  const state = () => ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')

  const win = await launch()
  await showsBot(win, 'Kumi')
  const bot = await ask(LOCAL_PORT, 'local-home', 'POST', '/api/bots', { name: 'Caller', provider: 'mock' })
  await win.evaluate((id) => (location.hash = `/${id}`), bot.id)
  // Calls need Codex, signed in with ChatGPT: the server has found it by now, or is about to, and the window hears of it.
  await until(async () => (await state()).calls.available)
  await win.locator('header button[aria-label="Call Caller"][title="Call Caller"]').waitFor()

  await win.getByRole('button', { name: 'Call Caller' }).click()
  const panel = win.locator('.call-panel')
  await panel.locator('.call-time').waitFor()
  assert.equal(await win.locator('header button.calling').count(), 1, 'the button in the conversation shows the call is on')
  // What is said shows in the panel as it is said.
  await panel.locator('.call-words p.user', { hasText: 'Hello there' }).waitFor()
  await panel.locator('.call-words p', { hasText: 'You said: Hello there' }).waitFor()
  // What the voice handed over is in the conversation, as said on a call, and the bot answered it there; the voice said the answer.
  await win.locator('.said', { hasText: 'On a call' }).locator('.msg.user', { hasText: '!say Tomorrow is free.' }).waitFor()
  await win.locator('.msg.assistant', { hasText: 'Tomorrow is free.' }).waitFor()
  await panel.locator('.call-words p', { hasText: 'Spoken: Tell the user this now: What came back for “!say Tomorrow is free.”' }).waitFor()

  // Muted, the bot does not hear; the call goes on, and stays in view whatever the window shows.
  await panel.getByRole('button', { name: 'Mute', exact: true }).click()
  await panel.locator('.call-status', { hasText: 'Muted' }).waitFor()
  await panel.getByRole('button', { name: 'Unmute' }).click()
  await panel.locator('.call-status', { hasText: 'On a call' }).waitFor()
  await win.evaluate(() => (location.hash = '/settings/general'))
  await win.locator('.set-view').waitFor()
  // Not behind the settings: it can be hung up from there.
  await panel.getByRole('button', { name: 'Hang up' }).click({ trial: true })
  await win.evaluate((id) => (location.hash = `/${id}`), bot.id)

  // Hanging up leaves a record of the call in the conversation, with what was said to unfold.
  await panel.getByRole('button', { name: 'Hang up' }).click()
  await panel.waitFor({ state: 'detached' })
  const record = win.locator('.call-record')
  await record.locator('summary', { hasText: /Talked with Caller for \d+ s/ }).click()
  assert.deepEqual(await record.locator('.call-lines p').allInnerTexts().then((lines) => lines.slice(0, 2).map((line) => line.replace(/\s+/g, ' '))), ['YOU Hello there', 'CALLER You said: Hello there'])
  assert.equal((await state()).call, null)
  assert.equal(await win.locator('header button.calling').count(), 0)

  // The bot's voice is chosen on a page of its own, from the ones Codex offers, sorted female and
  // male, each with what it is like. The settings show the one it has.
  await win.evaluate((id) => (location.hash = `/settings/bots/${id}`), bot.id)
  const voiceButton = win.locator('a.voice-button')
  await until(async () => (await voiceButton.locator('.voice-button-text').innerText()).replace(/\s+/g, ' ').trim() === 'Cove Male · Composed and direct')
  await voiceButton.click()
  const voices = win.getByRole('listbox', { name: 'Voices' })
  await until(async () => (await voices.locator('[role=group] h2').allTextContents()).join() === 'Female 2,Male 1')
  assert.deepEqual(await voices.locator('.voice-name').allTextContents(), ['Juniper', 'Maple', 'Cove'])
  assert.equal(await win.locator('.crumbs [aria-current=page]').textContent(), 'Voice')
  // It opens on the bot's own voice, the usual one.
  await win.locator('.voice-stage h2', { hasText: 'Cove' }).waitFor()
  await win.getByRole('button', { name: 'Caller’s voice' }).waitFor()
  // A click brings a voice into view, and a button makes it the bot's.
  await voices.getByRole('option', { name: /Maple/ }).click()
  await win.locator('.voice-stage h2', { hasText: 'Maple' }).waitFor()
  await win.getByRole('button', { name: 'Use Maple' }).click()
  await until(async () => (await state()).bots.find((b) => b.id === bot.id).voice === 'maple')
  await win.getByRole('button', { name: 'Caller’s voice' }).waitFor()
  // The arrow keys go through the voices as soon as the page opens, and Enter takes the one in view.
  await win.evaluate((id) => (location.hash = `/settings/bots/${id}`), bot.id)
  await voiceButton.click()
  await win.locator('.voice-stage h2', { hasText: 'Maple' }).waitFor()
  await win.keyboard.press('ArrowUp')
  await win.locator('.voice-stage h2', { hasText: 'Juniper' }).waitFor()
  await win.keyboard.press('Enter')
  await until(async () => (await state()).bots.find((b) => b.id === bot.id).voice === 'juniper')

  // Where bots cannot be called, the button says what is missing, in the conversation.
  const { settings } = await state()
  await ask(LOCAL_PORT, 'local-home', 'PATCH', '/api/settings', { disabledProviders: [...settings.disabledProviders, 'codex'] })
  await win.evaluate((id) => (location.hash = `/${id}`), bot.id)
  await until(async () => !(await state()).calls.available)
  // (Once the window has heard of it too: pointing at the button then says why.)
  await win.locator('header button[aria-label="Call Caller"][title^="Calls use your ChatGPT plan through Codex, which is switched off"]').waitFor()
  await win.getByRole('button', { name: 'Call Caller' }).click()
  await win.locator('.notice.error', { hasText: 'Calls use your ChatGPT plan through Codex, which is switched off in Settings' }).waitFor()
  assert.equal(await panel.count(), 0)
  await ask(LOCAL_PORT, 'local-home', 'PATCH', '/api/settings', { disabledProviders: settings.disabledProviders })

  await ask(LOCAL_PORT, 'local-home', 'DELETE', `/api/bots/${bot.id}`)
  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('updates: the app finds a newer version of itself, and an environment this app cannot work with says which of the two to update', async () => {
  const configure = (config) => (fs.mkdirSync(`${tmp}/app`, { recursive: true }), fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify(config)))
  const { PROTOCOL } = await import('../../../packages/shared/src/protocol.ts')

  // ---- the app itself
  // Run from the repository it does not update itself, and says so where its version is.
  configure({ local: { enabled: true }, environments: [], current: 'local' })
  let win = await launch()
  await showsBot(win, 'Kumi')
  await win.evaluate(() => (location.hash = '/settings/about'))
  if (packaged) {
    // An installed app can, and offers to look. (OPENKUMI_DESKTOP_APP tests that one instead of the source.)
    await win.locator('#app-update button', { hasText: /Check for updates|Restart to update/ }).waitFor()
  } else {
    await win.locator('#app-update', { hasText: 'does not update itself' }).waitFor()
    assert.equal(await win.locator('#app-update button').count(), 0)
  }
  // The server this app runs is part of it, so it has no line of its own.
  assert.equal(await win.locator('#server-update').count(), 0)
  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)

  // Told where versions are published, it looks there: a stand-in for the project's releases, with a newer one.
  const installer = crypto.randomBytes(2048)
  const file = process.platform === 'darwin' ? 'OpenKumi-mac-arm64.zip' : process.platform === 'win32' ? 'OpenKumi-win-x64.exe' : 'OpenKumi-linux-x64.AppImage'
  const sha512 = crypto.createHash('sha512').update(installer).digest('base64')
  const asked = []
  const releases = http.createServer((req, res) => {
    asked.push(req.url)
    if (/^\/latest[\w-]*\.yml/.test(req.url)) return res.end(`version: 9.9.9\nfiles:\n  - url: ${file}\n    sha512: ${sha512}\n    size: ${installer.length}\npath: ${file}\nsha512: ${sha512}\nreleaseDate: '2026-11-15T00:00:00.000Z'\n`)
    if (req.url.startsWith(`/${file}`)) return res.end(installer)
    res.writeHead(404).end()
  })
  await new Promise((resolve) => releases.listen(REMOTE_PORT + 2, '127.0.0.1', resolve))
  env.OPENKUMI_DESKTOP_UPDATES_URL = `http://127.0.0.1:${REMOTE_PORT + 2}`
  try {
    win = await launch()
    await showsBot(win, 'Kumi')
    await win.evaluate(() => {
      window.updates = []
      window.openkumiDesktop.onState((state) => window.updates.push(state.update))
      location.hash = '/settings/about'
    })
    await win.locator('#app-update button', { hasText: 'Check for updates' }).click()
    // It finds the version and starts fetching it by itself. (Putting it in place is the system's
    // part, which it only does for an installed, signed app: not for this one.)
    await until(() => win.evaluate(() => window.updates.some((update) => update.version === '9.9.9')))
    assert.ok(asked.some((url) => /^\/latest[\w-]*\.yml/.test(url)))
    assert.equal(await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.flatMap((item) => item.submenu?.items ?? []).some((item) => /Check for Updates…|Restart to Update…/.test(item.label))), true)
    await app.close()
    await until(async () => !(await up(LOCAL_PORT)), 15_000)
  } finally {
    delete env.OPENKUMI_DESKTOP_UPDATES_URL
    releases.close()
    releases.closeAllConnections()
  }

  // ---- another computer, in a version this app cannot work with
  // It shows it is the computer this one was paired with, so it can be asked, with the key, to update itself.
  const key = 'the-key-this-computer-was-given'
  const hash = crypto.createHash('sha256').update(key).digest('hex')
  const tag = crypto.createHash('sha256').update(`device:${hash}`).digest('hex')
  let protocol = PROTOCOL - 1
  const heard = []
  const far = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    heard.push(`${req.method} ${url.pathname} ${req.headers.authorization ?? ''}`)
    res.setHeader('Content-Type', 'application/json')
    // The window asks too, and it is a page: it only reads an answer that says it may.
    res.setHeader('Access-Control-Allow-Origin', '*')
    if (url.pathname === '/api/hello') {
      const known = url.searchParams.get('device') === tag
      const proof = crypto.createHmac('sha256', hash).update(`server:s_far:${url.searchParams.get('challenge')}`).digest('hex')
      return res.end(JSON.stringify({ app: 'openkumi', version: '0.0.9', protocol, id: 's_far', device: known ? { known, proof } : { known } }))
    }
    if (req.method === 'POST' && url.pathname === '/api/update' && req.headers.authorization === `Bearer ${key}`) return res.end(JSON.stringify({ how: 'installed', latest: '9.9.9', state: 'ready', error: '', checkedAt: Date.now(), working: 0 }))
    res.writeHead(404).end('{}')
  })
  await new Promise((resolve) => far.listen(REMOTE_PORT, '127.0.0.1', resolve))
  try {
    configure({ local: { enabled: false }, environments: [{ id: 'remote-far', name: 'Far Mac', addresses: [{ url: `http://127.0.0.1:${REMOTE_PORT}` }], token: key, enabled: true, serverId: 's_far' }], current: 'remote-far' })
    win = await launch()
    await win.locator('.gate-head p', { hasText: 'Far Mac runs an older OpenKumi than this app can work with.' }).waitFor({ timeout: 20_000 })
    const row = win.locator('.gate .set-row', { hasText: 'Far Mac' })
    await row.locator('p', { hasText: 'Runs an older OpenKumi, which has to be updated first (0.0.9)' }).waitFor()
    // Until now it was only asked who it is: nothing was sent the key.
    assert.ok(!heard.some((line) => line.includes(key)))
    await row.getByRole('button', { name: 'Update it' }).click()
    await win.locator('.notice', { hasText: 'Far Mac is starting OpenKumi 9.9.9. It connects by itself in a moment.' }).waitFor()
    assert.ok(heard.includes(`POST /api/update Bearer ${key}`))

    // One that is ahead of this app cannot be helped from here: it is the app that has to be updated.
    protocol = PROTOCOL + 1
    await win.locator('.gate-head p', { hasText: 'Far Mac runs a newer OpenKumi than this app can work with. Update this app' }).waitFor({ timeout: 20_000 })
    await app.close()
  } finally {
    far.close()
    far.closeAllConnections()
  }
})

test('updates from another computer: the server inside the app on that computer is asked to update, and has its app look for the new version', async () => {
  const configure = (config) => (fs.mkdirSync(`${tmp}/app`, { recursive: true }), fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify(config)))
  // A stand-in for the project's releases, offering at first only the version the app already is.
  const own = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../package.json'), 'utf8')).version
  let offered = own
  const installer = crypto.randomBytes(2048)
  const file = process.platform === 'darwin' ? 'OpenKumi-mac-arm64.zip' : process.platform === 'win32' ? 'OpenKumi-win-x64.exe' : 'OpenKumi-linux-x64.AppImage'
  const sha512 = crypto.createHash('sha512').update(installer).digest('base64')
  const asked = []
  const releases = http.createServer((req, res) => {
    asked.push(req.url)
    if (/^\/latest[\w-]*\.yml/.test(req.url)) return res.end(`version: ${offered}\nfiles:\n  - url: ${file}\n    sha512: ${sha512}\n    size: ${installer.length}\npath: ${file}\nsha512: ${sha512}\nreleaseDate: '2026-11-25T00:00:00.000Z'\n`)
    if (req.url.startsWith(`/${file}`)) return res.end(installer)
    res.writeHead(404).end()
  })
  await new Promise((resolve) => releases.listen(REMOTE_PORT + 3, '127.0.0.1', resolve))

  // The other computer: the desktop app, running the bots there, with nobody at it. It updates itself from those releases.
  fs.mkdirSync(`${tmp}/mini-app`, { recursive: true })
  fs.writeFileSync(`${tmp}/mini-app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
  const mini = await _electron.launch({
    executablePath: electron,
    args: packaged ? [] : ['.'],
    env: { ...env, OPENKUMI_DESKTOP_DATA: `${tmp}/mini-app`, OPENKUMI_HOME: `${tmp}/mini-home`, OPENKUMI_PORT: String(REMOTE_PORT), OPENKUMI_DESKTOP_UPDATES_URL: `http://127.0.0.1:${REMOTE_PORT + 3}` },
  })
  try {
    await until(() => up(REMOTE_PORT), 60_000)
    // The server there is part of that app, which updates itself: so it can be asked to.
    await until(async () => (await ask(REMOTE_PORT, 'mini-home', 'GET', '/api/update').catch(() => ({}))).updatable === true)
    const before = await ask(REMOTE_PORT, 'mini-home', 'GET', '/api/update')
    assert.equal(before.how, 'app')
    assert.equal(before.state === 'idle' || before.state === 'checking', true)

    // This computer was paired with it, and shows its bots.
    const given = await pairWith(REMOTE_PORT, 'mini-home')
    configure({ local: { enabled: false }, environments: [{ id: 'remote-mini', name: 'Mini', addresses: [{ url: `http://127.0.0.1:${REMOTE_PORT}` }], token: given.key, enabled: true }], current: 'remote-mini' })
    const win = await launch()
    await showsBot(win, 'Kumi')
    await win.evaluate(() => (location.hash = '/settings/about'))
    const row = win.locator('#server-update', { hasText: 'Mini' })
    await row.locator('p', { hasText: 'It is part of the desktop app on that computer. Updating it has that app restart into the new version once no bot there is working.' }).waitFor()

    // A new version comes out. Asked from here, the app there looks for it, and its server reports what it finds as its own.
    // (Run from the repository, the app goes no further than finding it: it has no installer of its own to download for.)
    offered = '9.9.9'
    const looked = asked.length
    await row.getByRole('button', { name: /^(Check for updates|Update)$/ }).click()
    await until(() => asked.slice(looked).some((url) => /^\/latest[\w-]*\.yml/.test(url)))
    await until(async () => (await ask(REMOTE_PORT, 'mini-home', 'GET', '/api/update')).latest === '9.9.9')
    // This window hears it too: the version is out there. (Putting it in place is the system's part,
    // which it only does for an installed, signed app: so this one stops short of restarting.)
    await row.getByRole('button', { name: /^(Update|Start it now)$/ }).waitFor({ timeout: 120_000 })
    await app.close()
  } finally {
    await mini.close().catch(() => {})
    releases.close()
    releases.closeAllConnections()
    await until(async () => !(await up(REMOTE_PORT)), 15_000)
  }
})

test('updates window: the arrow at the foot of the sidebar shows once another computer has a newer version, and its window asks that computer to update', async () => {
  const configure = (config) => (fs.mkdirSync(`${tmp}/app`, { recursive: true }), fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify(config)))
  const { PROTOCOL } = await import('../../../packages/shared/src/protocol.ts')
  // Taken once what shows has come in.
  const shot = async (win, name) => process.env.OPENKUMI_TEST_SHOTS && (await win.waitForTimeout(400), await win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`) }))

  // Another computer this one was paired with: OpenKumi installed on its own, set not to update by
  // itself, so it knows of a newer version and waits to be asked. A bot is at work there.
  const key = 'the-key-the-office-gave'
  const hash = crypto.createHash('sha256').update(key).digest('hex')
  const tag = crypto.createHash('sha256').update(`device:${hash}`).digest('hex')
  let version = '0.0.9'
  let update = { how: 'installed', updatable: true, latest: '9.9.9', staged: null, state: 'idle', error: '', checkedAt: Date.now(), working: 1 }
  const heard = []
  const office = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x')
    let body = ''
    for await (const chunk of req) body += chunk
    heard.push(`${req.method} ${url.pathname} ${req.headers.authorization ?? ''} ${body}`.trim())
    res.setHeader('Content-Type', 'application/json')
    if (url.pathname === '/api/hello') {
      const known = url.searchParams.get('device') === tag
      const proof = crypto.createHmac('sha256', hash).update(`server:s_office:${url.searchParams.get('challenge')}`).digest('hex')
      return res.end(JSON.stringify({ app: 'openkumi', version, protocol: PROTOCOL, id: 's_office', device: known ? { known, proof } : { known } }))
    }
    if (url.pathname === '/api/update' && req.headers.authorization === `Bearer ${key}`) {
      // Asked, it puts the new version in place, and starts it once its bot is done; or at once, when asked to.
      if (req.method === 'POST') update = { ...update, state: 'ready', staged: '9.9.9', working: JSON.parse(body || '{}').now ? 0 : update.working }
      return res.end(JSON.stringify(update))
    }
    res.writeHead(404).end('{}')
  })
  await new Promise((resolve) => office.listen(REMOTE_PORT, '127.0.0.1', resolve))
  try {
    configure({ local: { enabled: true }, environments: [{ id: 'remote-office', name: 'Office', addresses: [{ url: `http://127.0.0.1:${REMOTE_PORT}` }], token: key, enabled: true, serverId: 's_office' }], current: 'local' })
    const win = await launch()
    await showsBot(win, 'Kumi')
    // Settings are alone at the foot of the sidebar's rail, where the arrow shows over them.
    const foot = win.locator('.sidebar .rail-foot')
    await foot.getByRole('button', { name: /^Settings/ }).waitFor()

    // Asked how it stands, the other computer says a newer version is out: the arrow shows, saying what for.
    const arrow = foot.getByRole('button', { name: 'Update: Office (9.9.9)' })
    await arrow.waitFor()
    // Its key only went to it once it had shown it is that computer, and only to ask.
    assert.ok(heard.includes(`GET /api/update Bearer ${key}`))
    assert.ok(!heard.some((line) => line.startsWith('POST')))
    await shot(win, 'updates-arrow')

    await arrow.click()
    const dialog = win.getByRole('dialog', { name: 'Updates' })
    const row = dialog.locator('.updates-item', { hasText: 'Office' })
    assert.match(await row.innerText(), /0\.0\.9 → 9\.9\.9/)
    assert.equal(await row.getByRole('checkbox').isChecked(), true)
    // This app is listed too. Run from the repository it does not update itself, so it has nothing to tick.
    const mine = dialog.locator('.updates-item[data-id="app"]')
    if (!packaged) {
      await mine.locator('.updates-about', { hasText: 'does not update itself' }).waitFor()
      assert.equal(await mine.getByRole('checkbox').count(), 0)
    }
    await shot(win, 'updates-window')

    // Unticked, there is nothing to update; ticked again, it is asked.
    await row.getByRole('checkbox').uncheck()
    assert.equal(await dialog.getByRole('button', { name: 'Update', exact: true }).isDisabled(), true)
    await row.getByRole('checkbox').check()
    await dialog.getByRole('button', { name: 'Update 1' }).click()
    await row.locator('.updates-status', { hasText: 'Office has OpenKumi 9.9.9 in place and starts it once its bots are done.' }).waitFor()
    assert.ok(heard.includes(`POST /api/update Bearer ${key} {}`))
    assert.equal(await row.getByRole('checkbox').count(), 0)
    await shot(win, 'updates-asked')

    // It waits on its bot: the arrow stays, so the window can be opened again to start it now.
    await win.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    await arrow.click()
    await row.locator('.updates-status', { hasText: 'OpenKumi 9.9.9 is in place, and starts once 1 bot is done working.' }).waitFor()
    win.once('dialog', (question) => question.accept())
    await row.getByRole('button', { name: 'Start now' }).click()
    await row.locator('.updates-status', { hasText: 'Office is starting OpenKumi 9.9.9. It connects by itself in a moment.' }).waitFor()
    assert.ok(heard.includes(`POST /api/update Bearer ${key} {"now":true}`))

    // Once it runs the new version, it says so, and the arrow is gone.
    version = '9.9.9'
    update = { ...update, state: 'idle', staged: null, checkedAt: Date.now() }
    await row.locator('.updates-newest', { hasText: 'Up to date' }).waitFor({ timeout: 20_000 })
    await win.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    await arrow.waitFor({ state: 'detached' })
    await app.close()
    // The server this app ran here is gone before the next test starts one of its own.
    await until(async () => !(await up(LOCAL_PORT)), 15_000)
  } finally {
    office.close()
    office.closeAllConnections()
  }
})

test('updates window: the computer the window shows is asked over the window’s own connection, also when the app behind the window cannot reach it', async () => {
  const configure = (config) => (fs.mkdirSync(`${tmp}/app`, { recursive: true }), fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify(config)))
  // Where releases are published: a newer version is out, but not for this kind of computer, so it can never be put in place.
  let looked = 0
  const releases = http.createServer((req, res) => {
    if (req.url !== '/latest/download/openkumi-server.json') return res.writeHead(404).end()
    looked++
    res.end(JSON.stringify({ version: '9.9.9', archives: {} }))
  })
  await new Promise((resolve) => releases.listen(REMOTE_PORT + 3, '127.0.0.1', resolve))
  // The other computer: OpenKumi installed on its own, which can be asked to update itself.
  fs.mkdirSync(`${tmp}/installed-home`, { recursive: true })
  const far = spawn(process.execPath, [SERVER], {
    env: { ...process.env, OPENKUMI_HOME: `${tmp}/installed-home`, OPENKUMI_PORT: String(REMOTE_PORT), OPENKUMI_MOCK: '1', OPENKUMI_RUNTIME: `${tmp}/installed-runtime`, OPENKUMI_RELEASES_URL: `http://127.0.0.1:${REMOTE_PORT + 3}` },
    stdio: 'ignore',
  })
  try {
    await until(() => up(REMOTE_PORT))
    const given = await pairWith(REMOTE_PORT, 'installed-home')
    configure({ local: { enabled: false }, environments: [{ id: 'remote-far', name: 'Far', addresses: [{ url: `http://127.0.0.1:${REMOTE_PORT}` }], token: given.key, enabled: true }], current: 'remote-far' })
    const win = await launch()
    await showsBot(win, 'Kumi')
    // It looks, and finds the newer version: the window, connected to it, hears so, and the arrow shows.
    await ask(REMOTE_PORT, 'installed-home', 'POST', '/api/update')
    const arrow = win.locator('.sidebar .rail-foot').getByRole('button', { name: 'Update: Far (9.9.9)' })
    await arrow.waitFor()

    // From here on the app behind the window cannot reach that computer, while the window still
    // can: on a Mac the app's own requests can be kept off the home network that way.
    await app.evaluate((_, port) => {
      const fetched = globalThis.fetch
      globalThis.fetch = (url, init) => (String(url).includes(`127.0.0.1:${port}`) ? Promise.reject(new TypeError('fetch failed')) : fetched(url, init))
    }, REMOTE_PORT)
    await arrow.click()
    const dialog = win.getByRole('dialog', { name: 'Updates' })
    const row = dialog.locator('.updates-item', { hasText: 'Far' })
    assert.equal(await row.getByRole('checkbox').isChecked(), true)
    // Asked, it looks again, and says why it cannot put the new version in place: it was reached, over the window's connection.
    const before = looked
    await dialog.getByRole('button', { name: 'Update 1' }).click()
    await row.getByRole('status').filter({ hasText: 'OpenKumi 9.9.9 was not published for this kind of computer' }).waitFor()
    assert.ok(looked > before)
    await app.close()
  } finally {
    far.kill()
    releases.close()
    releases.closeAllConnections()
    await until(async () => !(await up(REMOTE_PORT)), 15_000)
  }
})

test('telemetry: the server’s question is put once with its box ticked, nothing is sent before the answer, and the Privacy page shows what went and switches it off', async () => {
  // A stand-in for PostHog, which keeps what it is sent.
  const received = []
  const posthog = http.createServer((req, res) => {
    let body = ''
    req.on('data', (d) => (body += d))
    req.on('end', () => {
      if (req.url === '/batch/') received.push(...JSON.parse(body).batch)
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"status":1}')
    })
  })
  await new Promise((resolve) => posthog.listen(0, '127.0.0.1', resolve))
  const before = { ...env }
  delete env.OPENKUMI_TELEMETRY
  const state = () => ask(LOCAL_PORT, 'local-home', 'GET', '/api/state')
  try {
    fs.mkdirSync(`${tmp}/app`, { recursive: true })
    fs.writeFileSync(`${tmp}/app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local' }))
    let win
    if (!packaged) {
      // The app as someone working on OpenKumi starts it, from the repository: its server sends nothing, and there is no question.
      win = await launch()
      await showsBot(win, 'Kumi')
      const { telemetry } = (await state()).about
      assert.equal(telemetry.can, false)
      assert.match(telemetry.why, /from its source/)
      await new Promise((r) => setTimeout(r, 500))
      assert.equal(await win.getByRole('dialog', { name: 'Help make OpenKumi better' }).count(), 0)
      await app.close()
      await until(async () => !(await up(LOCAL_PORT)), 15_000)
    }
    // From here on the server is told where to send, and it is the stand-in.
    env.OPENKUMI_TELEMETRY_URL = `http://127.0.0.1:${posthog.address().port}`
    env.OPENKUMI_TELEMETRY_KEY = 'phc_test'
    win = await launch()
    const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`) })
    await showsBot(win, 'Kumi')

    // Asked as soon as the environment shows, with the box ticked. Until it is answered nothing has gone.
    let question = win.getByRole('dialog', { name: 'Help make OpenKumi better' })
    await question.waitFor()
    const box = question.getByLabel('Send how OpenKumi is used and what goes wrong')
    assert.equal(await box.isChecked(), true)
    assert.deepEqual(await question.locator('.telemetry-lists h3').allInnerTexts(), ['Sent', 'Never sent'])
    await shot('telemetry-question')
    assert.equal((await state()).settings.telemetry, null)
    assert.deepEqual(received, [])

    // Closed without an answer, it is no answer: it is put again the next time the app is opened.
    await win.keyboard.press('Escape')
    await question.waitFor({ state: 'detached' })
    assert.equal((await state()).settings.telemetry, null)
    await app.close()
    await until(async () => !(await up(LOCAL_PORT)), 15_000)
    assert.deepEqual(received, [])
    // This time the app starts at its welcome, as it does when it is new: what it records there
    // waits in the app until there is a server to hand it to.
    fs.rmSync(`${tmp}/app/desktop.json`)
    win = await launch()
    await win.locator('.welcome-start', { hasText: 'Run them on this computer' }).click()
    await showsBot(win, 'Kumi')
    question = win.getByRole('dialog', { name: 'Help make OpenKumi better' })
    await question.getByRole('button', { name: 'Continue' }).click()
    await question.waitFor({ state: 'detached' })
    await until(() => received.length > 0, 10_000)
    assert.equal((await state()).settings.telemetry, true)
    // The server says how it runs, and which app is connected to it; that is all it knows of the app.
    const connected = received.find((e) => e.event === 'app connected')?.properties
    assert.deepEqual([connected?.app, connected?.local, connected?.how], ['desktop', true, 'app'])
    assert.match(connected.app_version, /^\d+\.\d+\.\d+/)
    // What the app records about itself goes the same way: handed to the server, which sends it.
    const fromApp = (event) => received.filter((e) => e.event === event && e.properties.app === 'desktop').map((e) => e.properties)
    // Handed over after the answer, it goes out with the server's next sending, at most half a minute later (apps/server/src/telemetry.ts).
    await until(() => fromApp('screen opened').some((p) => p.screen === 'chat'), 35_000)
    assert.deepEqual(fromApp('screen opened').map((p) => p.screen), ['welcome', 'chat'])
    assert.deepEqual(fromApp('welcome answered').map((p) => p.choice), ['local'])
    // The app was opened before, when the question was closed without an answer.
    assert.deepEqual(fromApp('app opened').map((p) => p.first), [false])

    // The Privacy page: found from the search, shows the id and each thing that went.
    await win.evaluate(() => (location.hash = '/settings/general'))
    await win.getByLabel('Search settings').fill('telemetry')
    await win.locator('.set-results button', { hasText: 'Send how OpenKumi is used' }).click()
    const toggle = win.locator('#telemetry .switch')
    await toggle.waitFor()
    assert.equal(await toggle.isChecked(), true)
    const id = received[0].distinct_id
    await win.locator('#telemetry-id code', { hasText: id }).waitFor()
    const first = win.locator('.telemetry-sent details', { hasText: 'server started' }).first()
    await first.locator('summary').click()
    assert.match(await first.locator('dl').innerText(), /how\s*app/)
    await shot('telemetry-privacy')
    // Which pages of the settings were opened, by name.
    await until(() => fromApp('screen opened').some((p) => p.screen === 'settings/privacy'), 10_000)
    assert.deepEqual(fromApp('screen opened').map((p) => p.screen), ['welcome', 'chat', 'settings/general', 'settings/privacy'])

    // A new id, then off: the id is thrown away and what was sent is no longer listed.
    await win.getByRole('button', { name: 'New id' }).click()
    await until(async () => (await win.locator('#telemetry-id code').innerText()) !== id, 10_000)
    await toggle.click()
    await until(async () => (await state()).settings.telemetry === false, 10_000)
    await win.locator('#telemetry-id').waitFor({ state: 'detached' })
    assert.equal(JSON.parse(fs.readFileSync(`${dataOf('local-home')}/telemetry.json`, 'utf8')).id, undefined)
    await shot('telemetry-off')

    // Answered, the question is not put again.
    await app.close()
    await until(async () => !(await up(LOCAL_PORT)), 15_000)
    win = await launch()
    await showsBot(win, 'Kumi')
    await new Promise((r) => setTimeout(r, 500))
    assert.equal(await win.getByRole('dialog', { name: 'Help make OpenKumi better' }).count(), 0)
    await app.close()
    await until(async () => !(await up(LOCAL_PORT)), 15_000)
  } finally {
    for (const key of Object.keys(env)) delete env[key]
    Object.assign(env, before)
    posthog.close()
    posthog.closeAllConnections()
  }
})

test('bot templates survive first launch and a pause, creating only the chosen bots, with no implicit access', async () => {
  const home = 'templates-home'
  const probe = net.createServer()
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const port = probe.address().port
  await new Promise((resolve) => probe.close(resolve))
  const instance = await _electron.launch({
    executablePath: electron,
    args: [...(packaged ? [] : ['.']), 'openkumi://templates/chef?choice=ticktick'],
    env: { ...env, OPENKUMI_PORT: String(port), OPENKUMI_FAKE_LOGIN_ITEM: `${tmp}/template-login.json`, OPENKUMI_DESKTOP_DATA: `${tmp}/templates-app`, OPENKUMI_HOME: `${tmp}/${home}` },
  })
  try {
    const win = await instance.firstWindow()
    const errors = []
    win.on('pageerror', (e) => errors.push(e.message))
    const state = () => ask(port, home, 'GET', '/api/state')
    const button = (name) => win.getByRole('button', { name, exact: true })
    const shot = async (name) => {
      if (!process.env.OPENKUMI_TEST_SHOTS) return
      await holdsStill(win.getByRole('dialog'))
      await win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, name + '.png'), animations: 'disabled' })
    }
    const link = (url) => instance.evaluate(({ app }, url) => app.emit('open-url', { preventDefault() {} }, url), url)
    await win.locator('.welcome-start', { hasText: 'Run them on this computer' }).click()
    await win.locator('.login-choices .welcome-start', { hasText: 'Don’t open it' }).click()
    await win.getByRole('button', { name: 'Start OpenKumi here' }).click()
    await button('Set up').waitFor()
    await shot('template-preview')
    await button('Set up').click()
    assert.equal(await win.getByRole('combobox', { name: 'Shopping list' }).inputValue(), 'ticktick')
    await win.getByLabel('Name', { exact: true }).fill('Pesto')
    await win.getByRole('textbox', { name: 'Instructions', exact: true }).fill('Plan dinners for three.')
    await button('Finish later').click()
    const initial = await state()
    assert.equal(initial.bots.length, 1)
    assert.ok(await win.evaluate((db) => localStorage.getItem('openkumi.templateDrafts.' + db), initial.database))
    await win.reload()
    await win.locator('.sidebar').getByText('Chef', { exact: true }).click()
    assert.equal(await win.getByLabel('Name', { exact: true }).inputValue(), 'Pesto')
    await button('Review').click()
    assert.match(await win.locator('.starter-purpose').innerText(), /Plan dinners for three\.[\s\S]+Offer to put shopping lists in TickTick/)
    await button('Create bot').click()
    await button('Open chat').waitFor()
    await shot('template-access')
    const chef = (await state()).bots.find((b) => b.templateId === 'chef')
    assert.equal(chef.name, 'Pesto')
    assert.deepEqual(chef.superpowers, [])
    assert.equal((await state()).automations.length, 0)
    await win.locator('.starter-section summary', { hasText: 'Plan next week' }).click()
    await button('Enable automation').click()
    await until(async () => (await state()).automations.some((a) => a.enabled && a.botId === chef.id))
    await button('Open chat').click()
    await showsBot(win, 'Pesto')
    await win.locator('.suggestions', { hasText: 'Plan three dinners' }).waitFor()
    await link('openkumi://templates/chef')
    await button('Make another copy').waitFor()
    await button('Open chat').click()
    assert.equal((await state()).bots.length, 2)
    // The templates are offered where a new bot is made: + over the list of bots.
    await win.locator('.panel-head').getByRole('button', { name: 'New bot' }).click()
    await button('Browse bot templates').click()
    await win.locator('.starter-grid').first().waitFor()
    await shot('template-gallery')
    assert.equal(await win.locator('.starter-card').count(), 9)
    // A standalone draft can be overtaken by a pack while it waits.
    await win.locator('.starter-card', { hasText: 'Travel Planner' }).click()
    await button('Set up').click()
    await win.getByLabel('Name', { exact: true }).fill('Away')
    await button('Finish later').click()
    await link('openkumi://templates/everyday-life')
    assert.equal(await win.getByLabel('Chef', { exact: true }).isChecked(), false)
    await win.getByLabel('Running Coach', { exact: true }).uncheck()
    await button('Set up').click()
    await button('Review').click()
    await button('Create bot').click()
    await button('Open chat').waitFor()
    await win.locator('.starter-section summary', { hasText: 'Weekend trip ideas' }).click()
    const prompt = win.locator('.starter-section textarea')
    await prompt.fill('Only trips by train.')
    await win.locator('.starter-power', { hasText: 'Weather' }).getByText('Review access').click()
    await button('Activate superpower').click()
    await until(async () => (await state()).bots.some((b) => b.templateId === 'travel-planner' && b.superpowers.includes('weather')))
    assert.equal((await state()).bots.length, 3)
    await win.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click()
    assert.equal(await prompt.inputValue(), 'Only trips by train.')
    await button('Finish later').click()
    await win.locator('.sidebar').getByText('Everyday life', { exact: true }).click()
    assert.equal(await prompt.inputValue(), 'Only trips by train.')
    await button('Open chat').click()
    await link('openkumi://templates/travel-planner')
    await button('Make another copy').click()
    await button('Set up').click()
    assert.equal(await win.getByLabel('Name', { exact: true }).inputValue(), 'Away')
    await button('Discard setup').click()

    // Creation stops after the first member. The last member is then created independently.
    await link('openkumi://templates/workday')
    await win.getByLabel('Writing Partner', { exact: true }).uncheck()
    await button('Set up').click()
    await button('Review').click()
    await win.route('**/api/bots', (route) => route.request().postDataJSON().templateId === 'researcher' ? route.abort() : route.continue())
    await button('Create bots').click()
    await win.locator('.starters .error').waitFor()
    await win.unroute('**/api/bots')
    await button('Finish later').click()
    await link('openkumi://templates/researcher')
    await button('Set up').click()
    await button('Review').click()
    await button('Create bot').click()
    await button('Open chat').click()
    await link('openkumi://templates/workday')
    await button('Discard setup').waitFor()
    await button('Set up').click()
    await button('Open chat').click()
    assert.equal((await state()).bots.length, 5)

    await instance.evaluate(({ app }) => app.emit('second-instance', {}, ['app', 'openkumi://templates/coder?choice=supervised']))
    await button('Set up').click()
    assert.equal(await win.getByRole('combobox').inputValue(), 'supervised')
    await button('Review').click()
    await button('Create bot').click()
    await win.locator('.starter-section summary', { hasText: 'Morning code recap' }).click()
    assert.equal(await button('Enable automation').isDisabled(), true)
    await button('Review access').click()
    await win.getByRole('dialog').getByText(/Authorized clients/i).first().waitFor()
    await shot('template-pairing')
    assert.deepEqual((await state()).bots.find((b) => b.templateId === 'coder').superpowers, [])
    assert.deepEqual(errors, [])
  } finally {
    await instance.close()
  }
})

test('Today links to real updates without clearing the sidebar and shares its choices with the server', async () => {
  const home = 'today-home'
  fs.mkdirSync(`${tmp}/${home}/people/juan`, { recursive: true })
  fs.writeFileSync(`${tmp}/${home}/people.json`, JSON.stringify([{ name: 'juan', port: 4317 }]))
  fs.mkdirSync(`${tmp}/today-app`)
  fs.writeFileSync(`${tmp}/today-app/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local', loginItemAsked: true }))
  const win = await launch({ ...env, OPENKUMI_HOME: `${tmp}/${home}`, OPENKUMI_DESKTOP_DATA: `${tmp}/today-app`, OPENKUMI_FAKE_LOGIN_ITEM: `${tmp}/today-login.json` })
  const local = (method, url, data) => ask(LOCAL_PORT, home, method, url, data)
  const shot = (name) => process.env.OPENKUMI_TEST_SHOTS && win.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, `${name}.png`) })
  try {
    win.setDefaultTimeout(12_000)
    await showsBot(win, 'Kumi')
    const main = (await local('GET', '/api/state')).bots[0]
    await local('PATCH', `/api/bots/${main.id}`, { provider: 'mock' })
    await win.evaluate(() => {
      document.hasFocus = () => true
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    })
    // Use real chats and summaries, but never a personal calendar or task list.
    const { day, tomorrow } = await local('GET', '/api/briefing/agenda')
    const wanted = new Date().getHours() >= 18 ? tomorrow : day
    const sources = [
      { key: 'cal', service: 'apple-calendar', botId: main.id, name: 'Personal', color: '#409cff' },
      { key: 'list', service: 'todoist', botId: main.id, name: 'Todoist' },
    ]
    const items = [
      ...['Team planning', 'Dentist', 'Evening class'].map(title => ({ title, day: wanted, source: 'cal' })),
      ...['Return the library books', 'Book a room', 'Check the slides'].map((title, i) => ({ title, day: wanted, source: 'list', ticket: String(i) })),
    ]
    await win.route('**/api/briefing/agenda', route => route.fulfill({ json: { day, tomorrow, sources, items, unavailable: [] } }))
    await win.route('**/api/briefing/complete', route => {
      assert.equal(route.request().postDataJSON().ticket, '0')
      items.splice(3, 1)
      return route.fulfill({ json: { ok: true } })
    })
    await win.locator('.side-today').click()
    await win.locator('.today-art img').evaluate((img) => img.decode())
    const bot = async (name, text) => {
      const b = await local('POST', '/api/bots', { name, provider: 'mock' })
      await local('POST', `/api/bots/${b.id}/messages`, { text })
      return b
    }
    const scout = await bot('Scout', '!say The 10:15 train to Porto is running on time. Your seat is in coach 3.')
    await bot('Planner', '!tool notify_user {"kind":"answer","reason":"Mira can meet at 2 or 4 this afternoon. Which time should I confirm?"}')
    // A bot that needs you comes first, as a card of its own, counted on the tab, and is not said again under Needs you.
    await win.locator('.today-wait', { hasText: 'Mira can meet' }).waitFor()
    await win.locator('.today-update', { hasText: 'coach 3' }).waitFor()
    assert.equal(await win.locator('.today-update', { hasText: 'Mira' }).count(), 0)
    assert.equal(await win.locator('.rail-tab[data-tab="today"]').getAttribute('aria-label'), 'Today, 1 waiting')
    await shot('today')
    assert.equal(await win.getByRole('button', { name: 'Listen', exact: true }).count(), 0)
    // The banner counts them; the events (all day, having no time) are over the line, the to-dos beside the bots' lines.
    await win.locator('.today-pill', { hasText: '3 events' }).waitFor()
    await win.locator('.today-pill', { hasText: '3 to-dos' }).waitFor()
    assert.equal(await win.locator('.today-allday').count(), 3)
    assert.equal(await win.locator('.today-task').count(), 3)
    // As a list, the same events are rows, until the line is asked for again.
    await win.getByRole('button', { name: 'As a list', exact: true }).click()
    await win.locator('.today-line .today-entry', { hasText: 'Evening class' }).waitFor()
    assert.equal(await win.locator('.today-allday').count(), 0)
    await shot('today-agenda')
    await win.getByRole('button', { name: 'As a timeline', exact: true }).click()
    await win.locator('.today-allday', { hasText: 'Evening class' }).waitFor()
    await win.locator('.today-task', { hasText: 'Return the library books' }).click()
    await win.locator('.today-task', { hasText: 'Return the library books' }).waitFor({ state: 'detached' })
    await win.locator('.today-pill', { hasText: '2 to-dos' }).waitFor()
    await win.getByRole('button', { name: 'Customize briefing' }).click()
    const form = win.locator('.today-form')
    assert.equal(await form.locator('select').inputValue(), 'daily')
    assert.equal(await form.locator('input[type=time]').inputValue(), '07:00')
    await form.getByRole('button', { name: 'Planner' }).click()
    assert.equal(await form.getByLabel('Spoken briefing').count(), 0)
    await form.getByPlaceholder('For example, meetings, travel and deadlines').fill('trains')
    await form.locator('select').selectOption('weekdays')
    await form.locator('input[type=time]').fill('23:59')
    await shot('today-settings')
    await form.getByRole('button', { name: 'Save' }).click()
    await form.waitFor({ state: 'detached' })
    const snapshot = await local('GET', '/api/state')
    const plan = snapshot.settings.briefing
    assert.deepEqual(plan.bots.sort(), [main.id, scout.id].sort())
    assert.equal(plan.time, '23:59')
    assert.equal(plan.focus, 'trains')
    assert.equal(await win.locator('.today-update').count(), 1)
    await win.getByRole('button', { name: 'Summarize now' }).click()
    await win.getByRole('dialog').getByRole('button', { name: 'Include recent chats and notes' }).click()
    await win.locator('.today-summary', { hasText: 'AI summary' }).waitFor()
    const source = win.locator('.today-update', { hasText: 'coach 3' })
    await source.waitFor()
    assert.equal(await source.count(), 1)
    // Left out of Today, Planner has no card there, and the tab no longer counts it.
    assert.doesNotMatch(await win.locator('.scroller.today').innerText(), /Mira/)
    assert.equal(await win.locator('.rail-tab[data-tab="today"]').getAttribute('aria-label'), 'Today')
    assert.equal((await local('GET', '/api/state')).settings.briefing.team, true)
    // A changed note need not have produced a new reply in the conversation.
    await win.locator('.today-summary').getByRole('button', { name: 'Update' }).click()
    await win.locator('.today-summary').getByRole('button', { name: 'Update' }).waitFor()
    assert.equal(await win.getByRole('dialog').count(), 0)
    await shot('today-ready')
    // Reading Today marked nothing as read: on the bots' tab, Scout's row still has its dot.
    await win.locator('.rail-tab[data-tab="bots"]').click()
    await win.locator('.sidebar .row.bot', { hasText: 'Scout' }).locator('.dot.new').waitFor()
    await win.locator('.side-today').click()
    await source.click()
    await win.locator('.msg.assistant', { hasText: 'coach 3' }).waitFor()
  } finally {
    await app.close()
  }
})

test('Ask Kumi crops and masks a still on this computer, then follows the answer in the same conversation', async () => {
  const home = 'screen-home'
  const desktop = `${tmp}/screen-app`
  fs.mkdirSync(`${tmp}/${home}/people/someone`, { recursive: true })
  fs.writeFileSync(`${tmp}/${home}/people.json`, JSON.stringify([{ name: 'someone', port: 4317 }]))
  fs.mkdirSync(desktop)
  fs.writeFileSync(`${desktop}/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local', loginItemAsked: true }))
  const win = await launch({ ...env, OPENKUMI_HOME: `${tmp}/${home}`, OPENKUMI_DESKTOP_DATA: desktop, OPENKUMI_FAKE_LOGIN_ITEM: `${tmp}/screen-login.json` })
  const local = (method, url, body) => ask(LOCAL_PORT, home, method, url, body)
  await showsBot(win, 'Kumi')
  // Only a test image ever reaches the capture path. The image has twice as many pixels as the display.
  await app.evaluate(({ BrowserWindow, desktopCapturer, nativeImage, screen }) => {
    // Exercise hiding and restoring the chat without bringing the test app to the front.
    const main = BrowserWindow.getAllWindows()[0]
    let visible = true
    main.isVisible = () => visible
    main.hide = () => { visible = false }
    main.show = () => { visible = true }
    const display = screen.getPrimaryDisplay()
    screen.getDisplayNearestPoint = () => display
    const width = 2 * display.size.width
    const height = 2 * display.size.height
    const pixels = Buffer.alloc(width * height * 4, Buffer.from([248, 239, 234, 255]))
    for (let y = 200; y < 600; y++) pixels.fill(255, (width * y + 200) * 4, (width * y + 840) * 4)
    desktopCapturer.getSources = async () => visible ? [] : [{ display_id: String(display.id), thumbnail: nativeImage.createFromBitmap(pixels, { width, height }) }]
  })
  const bot = await local('POST', '/api/bots', { name: 'Looker', provider: 'mock' })
  await win.evaluate(() => (location.hash = '/settings/chat'))
  const shortcut = win.getByRole('combobox', { name: 'Global shortcut' })
  assert.equal(await shortcut.inputValue(), process.platform === 'darwin' ? 'Alt+Space' : 'CommandOrControl+Shift+Space')
  // A failed write must leave both the live shortcut and the saved preference alone.
  fs.renameSync(`${desktop}/desktop.json`, `${desktop}/previous.json`)
  fs.mkdirSync(`${desktop}/desktop.json`)
  try {
    const alert = win.waitForEvent('dialog', { timeout: 5000 })
    const change = shortcut.selectOption('')
    const dialog = await alert
    assert.match(dialog.message(), /EISDIR|EPERM/)
    await dialog.accept()
    await change
  } finally {
    fs.rmdirSync(`${desktop}/desktop.json`)
    fs.renameSync(`${desktop}/previous.json`, `${desktop}/desktop.json`)
  }
  await win.evaluate(() => window.openkumiDesktop.setLocal(true))
  assert.equal(JSON.parse(fs.readFileSync(`${desktop}/desktop.json`, 'utf8')).screenKey, undefined)
  await shortcut.selectOption('')
  await until(() => JSON.parse(fs.readFileSync(`${desktop}/desktop.json`, 'utf8')).screenKey === '', 5000)
  await win.evaluate((id) => (location.hash = `/${id}`), bot.id)
  const composer = win.locator('.composer .composer-input')
  await composer.fill('My unsent draft')
  const launchPicker = async (open) => {
    const [page] = await Promise.all([app.waitForEvent('window', { timeout: 8000 }), open()])
    page.setDefaultTimeout(7500)
    page.on('pageerror', (err) => console.error(err))
    await page.locator('.screen-pick').waitFor()
    return page
  }
  const button = (page, name) => page.getByRole('button', { name, exact: true })
  const cancelled = await launchPicker(() => button(win, 'Ask about the screen').click())
  // Neither another window nor a second read from this one can get the captured pixels.
  for (const source of [win, cancelled]) assert.equal(await source.evaluate(() => window.openkumiDesktop.screen.snapshot().then(() => true, () => false)), false)
  await cancelled.mouse.click(230, 160)
  await cancelled.locator('.screen-input').waitFor()
  const suggested = await cancelled.locator('.screen-area').boundingBox()
  assert.deepEqual(suggested, { x: 100, y: 100, width: 320, height: 200 })
  await cancelled.locator('.screen-pick').focus()
  await cancelled.keyboard.press('ArrowRight')
  await cancelled.keyboard.press('Shift+ArrowDown')
  assert.deepEqual(await cancelled.locator('.screen-area').boundingBox(), { x: 112, y: 100, width: 320, height: 212 })
  await cancelled.keyboard.press('Enter')
  assert.ok(await cancelled.locator('.screen-input textarea').evaluate((node) => document.activeElement === node))
  await cancelled.locator('.screen-area .se').click({ button: 'right' })
  await cancelled.mouse.click(230, 160)
  assert.deepEqual(await cancelled.locator('.screen-area').boundingBox(), suggested)
  await cancelled.keyboard.type('Another area')
  assert.equal(await cancelled.locator('.screen-input textarea').inputValue(), 'Another area')
  await button(cancelled, 'Choose a bot').click()
  await cancelled.locator('.screen-list').getByText('Kumi', { exact: true }).click()
  await cancelled.locator('.screen-head strong', { hasText: 'Kumi' }).waitFor()
  // Hold the microphone prompt open across the handoff and the closing of
  // the picker. Even a regression must not launch a real microphone helper.
  const dictation = !env.OPENKUMI_DICTATION_RECORDING && await win.evaluate(() => window.openkumiDesktop.dictation.available())
  if (dictation) {
    await app.evaluate(({ systemPreferences }) => {
      globalThis.prompts = []
      systemPreferences.getMediaAccessStatus = () => 'not-determined'
      systemPreferences.askForMediaAccess = () => new Promise((resolve) => globalThis.prompts.push(resolve))
      const cp = process.getBuiltinModule('node:child_process')
      const spawn = cp.spawn
      cp.spawn = (path, ...args) => {
        if (!path.endsWith('/dictation')) return spawn(path, ...args)
        globalThis.recorded = true
        throw new Error('Unexpected dictation')
      }
    })
    await button(win, 'Dictate').click()
    await until(() => app.evaluate(() => globalThis.prompts.length === 1), 5000)
    await cancelled.evaluate(() => { void window.openkumiDesktop.dictation.start().catch(() => {}) })
    await until(() => app.evaluate(() => globalThis.prompts.length === 2), 5000)
    await win.locator('.listening').waitFor({ state: 'detached', timeout: 5000 })
  }
  await cancelled.keyboard.down('Escape').catch(() => {})
  await until(() => cancelled.isClosed(), 5000)
  if (dictation) {
    await app.evaluate(() => globalThis.prompts.forEach((allow) => allow(true)))
    assert.equal(await app.evaluate(() => !!globalThis.recorded), false)
  }
  assert.ok(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()))

  // The View menu remains available during dictation. It must not leave the
  // microphone listening into a draft whose controls are now hidden.
  if (dictation) {
    await button(win, 'Dictate').click()
    await until(() => app.evaluate(() => globalThis.prompts.length === 3), 5000)
    // A late event from the previous session must not hide this one's controls.
    await app.evaluate(({ BrowserWindow }) => {
      const main = BrowserWindow.getAllWindows()[0].webContents
      main.send('desktop:dictation', { type: 'handoff' }, 1)
      main.send('desktop:dictation', { type: 'listening', locale: 'en-US' }, 2)
    })
    await win.locator('.listening .rec.on').waitFor({ timeout: 5000 })
  }
  const page = await launchPicker(() => app.evaluate(({ Menu }) => {
    const item = Menu.getApplicationMenu().items.flatMap((i) => i.submenu?.items ?? []).find((i) => i.label === 'Ask about the screen…')
    if (item?.enabled) item.click()
  }))
  if (dictation) {
    await win.locator('.listening').waitFor({ state: 'detached', timeout: 5000 })
    await app.evaluate(() => globalThis.prompts[2](true))
    assert.equal(await app.evaluate(() => !!globalThis.recorded), false)
  }
  const shot = async (name) => {
    if (process.env.OPENKUMI_TEST_SHOTS) await page.screenshot({ path: path.join(process.env.OPENKUMI_TEST_SHOTS, name + '.png') })
  }
  const drag = async (x, y, right, bottom) => {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(right, bottom, { steps: 4 })
    await page.mouse.up()
  }
  await drag(100, 100, 399, 280)
  await page.locator('.screen-bots strong', { hasText: 'Looker' }).waitFor()
  const handle = await page.locator('.screen-area .se').boundingBox()
  await drag(handle.x + handle.width / 2, handle.y + handle.height / 2, 420, 300)
  await page.keyboard.type('!seen')
  const input = page.locator('.screen-input textarea')
  assert.equal(await input.inputValue(), '!seen')
  await button(page, 'Only this area').click()
  const mark = await page.locator('.screen-mark canvas').boundingBox()
  const draw = () => drag(mark.x + 0.25 * mark.width, mark.y + 0.25 * mark.height, mark.x + 0.75 * mark.width, mark.y + 0.75 * mark.height)
  await draw()
  await button(page, 'Undo').click()
  assert.ok(await button(page, 'Undo').isDisabled())
  await button(page, 'Hide').click()
  await page.locator('.screen-mark').focus()
  for (const key of ['Enter', 'ArrowRight', 'ArrowDown', 'Enter']) await page.keyboard.press(key)
  assert.ok(await button(page, 'Undo').isEnabled())
  await button(page, 'Undo').click()
  await draw()
  await button(page, 'Arrow').click()
  await drag(mark.x + 10, mark.y + mark.height / 2, mark.x + mark.width - 10, mark.y + mark.height / 2)
  await shot('review')
  await button(page, 'Done').click()
  assert.equal(await input.inputValue(), '!seen')
  await shot('selection')
  const files = `${dataOf(home)}/bots/${bot.id}/private/attachments/waiting`
  assert.deepEqual(fs.existsSync(files) ? fs.readdirSync(files) : [], [])
  await input.press('Enter')
  await page.locator('.screen-answer', { hasText: 'Shown 1' }).waitFor()
  await page.waitForFunction(() => window.innerWidth < 450 && window.innerHeight < 300)
  await shot('answer')
  assert.equal(await written(composer), 'My unsent draft')
  const thread = (await local('GET', '/api/state')).threads.find((t) => t.botId === bot.id)
  const url = `/api/threads/${thread.id}`
  const messages = async () => (await local('GET', url)).items.filter((i) => i.data.type === 'message').map((i) => i.data)
  const [first] = await messages()
  assert.ok(first.screenAskId)
  assert.equal(first.attachments.length, 1)
  const file = await fetch(`http://127.0.0.1:${LOCAL_PORT}${url}/attachments/${first.attachments[0].id}`, { headers: { Authorization: `Bearer ${tokenOf(home)}` } })
  const crop = await app.evaluate(({ nativeImage }, data) => {
    const image = nativeImage.createFromBuffer(Buffer.from(data, 'base64'))
    const bitmap = image.toBitmap()
    const size = image.getSize()
    const pixel = (x, y) => Array.from(bitmap.subarray(4 * (y * size.width + x), 4 * (y * size.width + x + 1)))
    return { size, corner: pixel(2, 2), center: pixel(320, 200), arrow: pixel(90, 200) }
  }, Buffer.from(await file.arrayBuffer()).toString('base64'))
  assert.deepEqual(crop.size, { width: 640, height: 400 })
  assert.deepEqual(crop.corner, [255, 255, 255, 255])
  assert.deepEqual(crop.center, [19, 17, 16, 255])
  assert.ok(crop.arrow[2] > 210 && crop.arrow[1] < 100)
  // An ordinary queued message has the exact same text as the follow-up. Only
  // the second reply can mention the first reply's transcript.
  await local('POST', url + '/messages', { text: '!slow another request' })
  await local('POST', url + '/messages', { text: '!sent' })
  await input.fill('!sent')
  await button(page, 'Send').click()
  await page.getByText('Waiting for the bot…').waitFor()
  assert.doesNotMatch(await page.locator('.screen-answer').innerText(), /Shown|another request/)
  await until(async () => (await messages()).length >= 8, 12_000)
  const [followUp, answer] = (await messages()).slice(-2)
  assert.notEqual(followUp.screenAskId, first.screenAskId)
  assert.equal(followUp.attachments?.length ?? 0, 0)
  assert.match(answer.text, /assistant: user: !seen/)
  await page.locator('.screen-answer', { hasText: 'assistant: user: !seen' }).waitFor()

  // Another client stops an answer while it is being written.
  await input.fill('!drip First ' + 'later '.repeat(60))
  await input.press('Enter')
  await page.locator('.screen-answer p', { hasText: 'First' }).waitFor()
  await local('POST', url + '/stop', {})
  await page.locator('.screen-answer [role=status]', { hasText: 'Stopped' }).waitFor()
  assert.match(await page.locator('.screen-answer p').first().innerText(), /First/)

  // A screen question must never count as an answer to a card in the main window.
  await local('POST', url + '/messages', { text: '!tool ask_user {"questions":[{"question":"Who is joining you?"}]}' })
  await win.locator('.scroller .questions.in-chat').waitFor()
  await composer.fill('Still writing my answer')
  await input.fill('Another question')
  await page.getByText('Open the conversation to continue.').waitFor()
  assert.ok(await button(page, 'Send').isDisabled())
  const rejected = await local('POST', url + '/messages', { text: 'Sent while uploading', screenAskId: crypto.randomUUID() })
  assert.match(rejected.error, /Finish answering/)
  assert.equal(await written(composer), 'Still writing my answer')
  const again = await launchPicker(() => button(page, 'New selection').click())
  await again.keyboard.press('ArrowRight')
  const before = await again.locator('.screen-area').boundingBox()
  await again.keyboard.press('Shift+ArrowLeft')
  await again.keyboard.press('Enter')
  await again.locator('.screen-input textarea').waitFor()
  assert.ok((await again.locator('.screen-area').boundingBox()).width < before.width)
  // Taking the environment away dismisses its still.
  await win.evaluate(() => window.openkumiDesktop.setLocal(false))
  await until(() => again.isClosed(), 5000)
  await app.close()
  await until(async () => !(await up(LOCAL_PORT)), 15_000)
})

test('OpenKumi Connect: nothing of it shows without its setting; with it, this computer is registered from the settings by a code typed elsewhere, with no account signed in here, and bots on another computer are added by signing in', async () => {
  // The service and the identity provider it names are stand-ins on this computer (the server's own tests use the same).
  const connect = await startConnect()
  const juan = { sub: 'auth0|juan', email: 'juan@martinez.example' }
  const ana = { sub: 'auth0|ana', email: 'ana@estudio.example' }
  const home = 'connect-home'
  const desktop = `${tmp}/connect-app`
  fs.mkdirSync(`${tmp}/${home}/people/someone`, { recursive: true })
  fs.writeFileSync(`${tmp}/${home}/people.json`, JSON.stringify([{ name: 'someone', port: 4317 }]))
  fs.mkdirSync(desktop)
  // A sign-in that waited for a computer when the app was last open, from a time the setting named the service.
  const waited = {
    service: connect.address,
    refresh: 'kept-from-before',
    email: ana.email,
    at: Date.now(),
    waiting: [{ computer: { id: 'cmp_before', name: 'Studio Mac', key: crypto.randomBytes(32).toString('base64url') }, group: { id: 'grp_1', name: 'Casa Martinez' }, person: { name: 'ana', display: 'Ana', port: 4317 }, addresses: ['127.0.0.1'] }],
    id: 'eyJ.kept-from-before.x',
    key: { public: crypto.randomBytes(32).toString('base64url'), private: crypto.randomBytes(32).toString('base64url') },
    expires: Date.now() + 60 * 60_000,
  }
  fs.writeFileSync(`${desktop}/desktop.json`, JSON.stringify({ local: { enabled: true }, environments: [], current: 'local', loginItemAsked: true, connect: waited }))
  // Said to be unset, whatever whoever runs the tests has set for themselves.
  const plain = { ...env, OPENKUMI_HOME: `${tmp}/${home}`, OPENKUMI_DESKTOP_DATA: desktop, OPENKUMI_FAKE_LOGIN_ITEM: `${tmp}/connect-login.json`, OPENKUMI_CONNECT_URL: '' }
  const pages = (win) => win.locator('.set-nav-item').evaluateAll((all) => all.map((item) => item.textContent.trim()))
  const kept = () => JSON.parse(fs.readFileSync(`${desktop}/desktop.json`, 'utf8'))
  let far
  try {
    // ---- with no setting that names the service: no page in the settings, and no way to sign in
    let win = await launch(plain)
    await showsBot(win, 'Kumi')
    await settings(win)
    assert.ok(!(await pages(win)).includes('Connect'), 'no page in the settings')
    await win.click('.set-section-head button:has-text("Add environment")')
    await win.locator('input[aria-label="Address of the other computer"]').waitFor()
    assert.equal(await win.locator('#sign-in').count(), 0, 'and no signing in where an environment is added')
    assert.equal(await win.getByText('Waiting for its network').count(), 0, 'nothing waits to be added')
    assert.equal(fs.existsSync(`${tmp}/${home}/connect.json`), false)
    // Nothing of it runs, so nothing is kept for it: the sign-in that waited is thrown away, and the service is asked nothing.
    await until(() => kept().connect === undefined)
    assert.doesNotMatch(JSON.stringify(kept()), /kept-from-before/)
    assert.equal(connect.refreshed, 0)
    await app.close()
    await until(async () => !(await up(LOCAL_PORT)), 15_000)

    // ---- with it: the computer is registered from its own settings
    win = await launch({ ...plain, OPENKUMI_CONNECT_URL: connect.address })
    await showsBot(win, 'Kumi')
    await win.evaluate(() => (location.hash = '/settings/connect'))
    await win.locator('#connect').waitFor()
    assert.ok((await pages(win)).includes('Connect'))
    // Who here the one registering is, is asked before any code is shown.
    assert.equal(await win.locator('select[aria-label="Who is registering"]').inputValue(), 'someone')
    await win.getByRole('button', { name: 'Register this computer' }).click()
    const code = (await win.locator('#connect .pair-code').innerText()).trim()
    assert.match(code, /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/)
    assert.deepEqual(connect.registrations.values().next().value.info.people, [{ name: 'someone', display: 'Someone' }])
    // An admin types it on the service's web page, signed in there. The computer shows the account the identity provider signed, and asks.
    connect.approve(code, juan)
    const claim = win.locator('#connect-claim')
    await claim.waitFor({ timeout: 30_000 })
    assert.match(await claim.locator('h3').innerText(), /juan@martinez\.example/)
    assert.equal(fs.existsSync(`${dataOf(home)}/account.json`), false, 'nobody is tied to an account before the yes at the computer')
    await claim.getByRole('button', { name: 'Yes, tie them' }).click()
    await win.locator('#connect .pill', { hasText: 'Registered' }).waitFor()
    await until(async () => (await win.locator('#connect-account').innerText()).includes(juan.email))
    assert.equal(JSON.parse(fs.readFileSync(`${dataOf(home)}/account.json`, 'utf8')).sub, juan.sub)
    assert.doesNotMatch(fs.readFileSync(`${tmp}/${home}/connect.json`, 'utf8') + JSON.stringify(kept()), /eyJ|refresh/, 'no account is signed in on the computer: it keeps no token')

    // ---- another computer, registered too, where Ana has bots tied to her account
    fs.mkdirSync(`${tmp}/connect-far/people/ana`, { recursive: true })
    fs.writeFileSync(`${tmp}/connect-far/people.json`, JSON.stringify([{ name: 'ana', port: 4317 }]))
    far = spawn(process.execPath, [SERVER], { env: { ...process.env, OPENKUMI_HOME: `${tmp}/connect-far`, OPENKUMI_PORT: String(REMOTE_PORT), OPENKUMI_MOCK: '1', OPENKUMI_TELEMETRY: '0', OPENKUMI_VAULT_KEYS: `${tmp}/connect-far-keys`, OPENKUMI_COMPUTER_NAME: 'Studio Mac', OPENKUMI_CONNECT_URL: connect.address }, stdio: 'ignore' })
    await until(() => up(REMOTE_PORT))
    const there = (method, url, body) => ask(REMOTE_PORT, 'connect-far', method, url, body)
    const studio = connect.approve((await there('POST', '/api/connect/registration', { claims: 'ana' })).code, ana)
    let question
    await until(async () => (question = (await there('GET', '/api/connect')).claim)?.email === ana.email)
    await there('POST', '/api/connect/claim', { yes: true, id: question.id })
    await until(async () => {
      await there('POST', '/api/connect/wake')
      return studio.report?.people[0].account?.sub === ana.sub
    })
    // Where the service says that computer is: on this one, for the test.
    connect.addresses = ['127.0.0.1']

    // ---- Ana signs in on this computer's app, in its browser; the app is handed what it would open there
    connect.account = ana
    // A browser that cannot be opened is said at once, and nothing goes on waiting for it to come back.
    await app.evaluate(({ shell }) => {
      shell.openExternal = async () => {
        throw new Error('Nothing on this computer opens that.')
      }
    })
    await settings(win)
    await win.click('.set-section-head button:has-text("Add environment")')
    const signIn = win.locator('#sign-in')
    await signIn.getByRole('button', { name: 'Sign in' }).click()
    await signIn.locator('.notice.error', { hasText: 'The browser could not be opened to sign in. Try again.' }).waitFor()
    // Started twice, with the service slow to tell the first where people sign in: the second opens the browser and waits for it.
    await app.evaluate(({ shell }) => {
      globalThis.opened = []
      shell.openExternal = async (url) => void globalThis.opened.push(url)
      const real = globalThis.fetch
      const asking = (globalThis.asking = { real, first: true, held: null, providers: 0 })
      globalThis.fetch = (url, init) => {
        const asked = String(url)
        if (asking.first && asked.endsWith('/.well-known/openkumi-connect')) {
          asking.first = false
          return new Promise((go) => (asking.held = go)).then(() => real(url, init))
        }
        const answer = real(url, init)
        if (asked.endsWith('/.well-known/openid-configuration')) answer.then(() => asking.providers++, () => asking.providers++)
        return answer
      }
    })
    await signIn.getByRole('button', { name: 'Sign in' }).click()
    await until(() => app.evaluate(() => !!globalThis.asking.held))
    await signIn.getByRole('button', { name: 'Open the browser again' }).click()
    let url
    await until(async () => (url = (await app.evaluate(() => globalThis.opened.splice(0)))[0]))
    assert.match(url, /redirect_uri=http%3A%2F%2F127\.0\.0\.1%3A4281[789]%2Fcallback/, 'the browser comes back to this computer, at one of the three ports')
    assert.match(url, /code_challenge_method=S256/)
    assert.match(url, /[?&]nonce=[\w-]{43}(&|$)/, 'and the sign-in is asked to name a key this app made for it')
    // The first is told only now, after the second: it opens no browser of its own, and the second goes on waiting where it was.
    await app.evaluate(() => globalThis.asking.held())
    await until(() => app.evaluate(() => globalThis.asking.providers >= 2))
    await new Promise((resolve) => setTimeout(resolve, 500))
    assert.deepEqual(await app.evaluate(() => globalThis.opened), [], 'the sign-in started first opens no browser once a later one has')
    await app.evaluate(() => (globalThis.fetch = globalThis.asking.real))
    // The identity provider signs her in and sends the browser back to where the app listens.
    assert.equal((await fetch(url)).status, 200)
    await win.locator('.signed-in-place', { hasText: 'Ana on Studio Mac' }).waitFor({ timeout: 60_000 })
    await until(() => kept().environments.length === 1)
    const [added] = kept().environments
    assert.deepEqual([added.name, added.person, added.signedIn.email], ['Ana on Studio Mac', 'ana', ana.email])
    assert.equal(kept().connect, undefined, 'nothing waits, so nothing of the sign-in is kept')
    assert.doesNotMatch(JSON.stringify(kept()), /eyJ|refresh/)
    // There it is a device like one paired with a code, said to have signed in; and this app holds an ordinary key.
    assert.deepEqual(JSON.parse(fs.readFileSync(`${tmp}/connect-far/people/ana/clients.json`, 'utf8')).map((d) => d.via), ['sign-in'])
    assert.equal((await fetch(`http://127.0.0.1:${REMOTE_PORT}/api/state`, { headers: { Authorization: `Bearer ${added.token}` } })).status, 200)
    assert.equal((await fetch(`http://127.0.0.1:${REMOTE_PORT}/api/connect`, { headers: { Authorization: `Bearer ${added.token}` } })).status, 403, 'which is not the computer itself')

    // ---- taken out again at the computer, with no sign-in: the key is forgotten, and who was tied stays tied
    await win.evaluate(() => (location.hash = '/settings/connect'))
    win.once('dialog', (dialog) => dialog.accept())
    await win.locator('#connect-unregister').getByRole('button', { name: 'Unregister' }).click()
    await win.getByRole('button', { name: 'Register this computer' }).waitFor({ timeout: 30_000 })
    assert.equal(connect.left, 1)
    assert.equal(fs.existsSync(`${tmp}/${home}/connect.json`), false)
    assert.ok(fs.existsSync(`${dataOf(home)}/account.json`))
    assert.deepEqual(connect.refused, [], 'every call a computer made was signed right')
  } finally {
    far?.kill()
    await app.close().catch(() => {})
    await until(async () => !(await up(LOCAL_PORT)), 15_000)
    await connect.close()
  }
})
