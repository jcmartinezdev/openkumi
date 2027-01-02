// The part of a computer that keeps in touch with OpenKumi Connect, once the computer is
// registered (register.ts). It speaks for the computer, not for one person, and there is one of
// it: it is part of the first person's server, which is there however OpenKumi is started (the
// desktop app runs it as its local environment, "openkumi start" and the background services start
// it with everyone's) and which is the one server that is never removed.
//
// It asks the service every half minute whether there is anything new, tells it who has bots here
// and which devices each of them let in, and carries out what the service asks:
//   create-person    an empty person for an account, when no folder has that name
//   remove-person    stops someone's server; their folder stays, tied to whoever it was tied to
//   restore-person   starts someone removed again, for the account their folder is tied to
//   remove-device    takes one device's key away, as Remove does on Profile & devices
// That is all the service can ask. It cannot have a pairing code made, nor be given one; it has no
// way to tie a folder that exists to an account, or to another account; and the first person is
// never removed. Nothing is deleted by any of it. The service asks until it is answered, so what
// was answered is noted, done or not: asked again, it is given the same answer, and nothing is
// done or tried twice.
//
// The service is told what `reportOf` gives, and nothing else.
import { type ChildProcess, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { PairedComputer } from '@openkumi/shared'
import { FIRST, NAME, PERSON, PORT, changingPeople, cleanDisplay, displayOf, homeOf, openElsewhere, people, savePeople, shown } from '../config.ts'
import { homeAddresses } from '../network.ts'
import { addPerson, forgetPerson, helloAt, pickPort } from '../people.ts'
import { installService, removeService, serviceStatus } from '../service.ts'
import { program } from '../start.ts'
import { APP, HOW, RESTART, RUNTIME, VERSION } from '../update.ts'
import { Gone, call } from './calls.ts'
import { onNudge, serverOf } from './here.ts'
import { type Kept, type Tie, connectOn, folderOf, keep, kept, makeTied, removedHere, tieOf, unmake } from './kept.ts'
import { check } from './register.ts'

/** How often it looks at who has bots here and which devices they let in: what changed is told within this. */
const LOOK = 5000
/** The service is told everything again this often, whether or not anything changed. */
const ANYWAY = 6 * 60 * 60_000
/** After a call that failed, nothing is asked for this long. */
const LATER = 30_000
/** How many people, and devices of each, the service takes in one report. */
const MOST = 50

// ---- what the service is told

interface Reported {
  name: string
  display: string
  port: number | null
  state: 'active' | 'removed'
  account: { sub: string } | null
  devices: { id: string; name: string; addedAt: number; lastSeenAt: number; via: 'code' | 'sign-in' }[]
}

/** The devices a person let in, as their server keeps them in their folder. Never their keys, of which only a hash is there. */
function devicesOf(person: string): Reported['devices'] {
  try {
    const list = JSON.parse(fs.readFileSync(path.join(homeOf(person), 'clients.json'), 'utf8')) as PairedComputer[]
    const devices = list.map((c): Reported['devices'][number] => ({ id: String(c.id), name: String(c.name), addedAt: Number(c.pairedAt) || 0, lastSeenAt: Number(c.lastSeenAt) || 0, via: c.via === 'sign-in' ? 'sign-in' : 'code' }))
    // The service takes so many for one person: the ones that were here last, in the order they were let in.
    return devices.length <= MOST ? devices : devices.filter((d) => devices.toSorted((a, b) => b.lastSeenAt - a.lastSeenAt).slice(0, MOST).includes(d))
  } catch {
    return []
  }
}

/** The account a folder is tied to, when the identity provider this computer registered under vouches for it. */
const accountOf = (person: string, now: Kept) => {
  const tied = tieOf(person)
  return tied && tied.issuer === now.auth.issuer ? { sub: tied.sub } : null
}

/**
 * Everything the service is told about this computer: what it runs, its addresses on the home
 * network, and for each person here their folder's name, the name they are shown by, their port,
 * whether they are active or removed, the account they are tied to, and their devices' names and
 * times. The whole of it each time.
 */
export function reportOf(now: Kept) {
  const list = people()
  const active = list.map((p, i): Reported => ({ name: p.name, display: displayOf(p.name, list), port: i === 0 ? PORT : p.port, state: 'active', account: accountOf(p.name, now), devices: devicesOf(p.name) }))
  // Someone removed is no longer on the list: what they were shown by and their port are as they were last told.
  const removed = removedHere().map((name): Reported => ({ name, display: now.known?.[name]?.display ?? shown(name), port: now.known?.[name]?.port ?? null, state: 'removed', account: accountOf(name, now), devices: [] }))
  return { platform: process.platform, version: VERSION, addresses: homeAddresses().slice(0, 8), people: [...active, ...removed].slice(0, MOST) }
}

/** What of a report makes it worth telling again: everything but when each device was last here. */
const markOf = (report: ReturnType<typeof reportOf>) => JSON.stringify({ ...report, people: report.people.map((p) => ({ ...p, devices: p.devices.map(({ lastSeenAt: _, ...device }) => device) })) })

// ---- starting and stopping someone's server
// Whatever runs the servers here does it: the desktop app, when this one runs inside it; a
// background service for each person, when that is what keeps this one running; and otherwise this
// server itself, for one started by hand.

/** What the app is asked, waiting for its answer, by number. */
const asked = new Map<number, (answer: { error?: string }) => void>()
let count = 0
APP?.on('message', ({ data }) => {
  if (data?.type === 'person' && data.id !== undefined) asked.get(data.id)?.(data)
})

/** Has the app this server runs inside start someone's server, or stop it. */
function askApp(name: string, run: boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const id = ++count
    const late = setTimeout(() => (asked.delete(id), reject(new Error('The OpenKumi app on that computer did not answer.'))), 60_000)
    asked.set(id, (answer) => (clearTimeout(late), asked.delete(id), answer.error ? reject(new Error(answer.error)) : resolve()))
    APP!.postMessage({ type: 'person', id, name, run })
  })
}

/** The servers this one started by hand, by their person's name. They stop with it. */
const started = new Map<string, ChildProcess>()
/** Those of them that were told to stop for a removal that then did not go through, and had not stopped yet: each is started again once it has (`run`). */
const back = new Set<string>()
/** This server is stopping, and theirs with it: none is started again. */
let stopping = false
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const warn = (e: unknown) => console.warn(`OpenKumi Connect: ${(e as Error).message}`)
/** Whether the servers here were started by hand: neither the desktop app nor a background service for each person runs them. */
const byHand = () => HOW !== 'app' && !(RUNTIME && serviceStatus(PERSON).installed)

/** Starts someone's server, and waits a while for it to answer. */
async function run(name: string) {
  if (HOW === 'app') return askApp(name, true)
  if (RUNTIME && serviceStatus(PERSON).installed) return void installService(name)
  const port = people().find((p) => p.name === name)?.port
  if (!port || stopping || started.has(name) || (await helloAt(port))) return
  // While it was asked, this server may have begun to stop, or another start of the same one may have got there first: from here to where it is noted as started, nothing waits.
  if (stopping || started.has(name)) return
  const [node, server] = program()
  // What it prints goes where a background service's would: into its person's folder.
  const log = fs.openSync(path.join(homeOf(name), 'server.log'), 'a')
  const child = spawn(node, [server, '--for', name], { stdio: ['ignore', log, log] })
  fs.closeSync(log)
  started.set(name, child)
  child.once('error', () => started.get(name) === child && (started.delete(name), back.delete(name)))
  child.once('exit', (code) => {
    if (started.get(name) !== child) return
    started.delete(name)
    const wanted = back.delete(name)
    // It stopped to update: it is started again, in the version that is current then, as "openkumi start" does for the servers it runs. So is one that was told to stop for a removal that did not go through.
    if (code === RESTART || wanted) void run(name).catch(warn)
  })
  for (let tries = 0; tries < 80 && started.get(name) === child; tries++) {
    if (await helloAt(port)) return
    await sleep(500)
  }
  throw new Error(`${name}’s server did not start.`)
}

/** What is kept, without the note of the servers to start again. */
const unnoted = (now: Kept): Kept => {
  const { again: _, ...rest } = now
  return rest
}

/** The servers noted to be started again that `tend` has taken up and not yet looked at all of: still owed to a start that follows, should this server stop to be started again meanwhile (`stopPiece`). */
let owed: string[] = []

/**
 * Where the servers were started by hand, whoever the service had made or let back in has a server
 * only because this one started it, and it stopped with this one. When this one stopped to be
 * started again (to update), it noted which those were (`stopPiece`), and starts them again here:
 * those and no others, so that a server someone chose not to run stays as it is. Only one that
 * nothing else runs by now.
 */
async function tend() {
  const names = kept()?.again
  if (!names) return
  // Noted for the one start that follows: taken off first, whatever becomes of each.
  owed = names
  keep((now) => (now?.again ? unnoted(now) : now))
  if (byHand()) {
    for (const person of people().slice(1)) {
      if (stopping) return
      if (!names.includes(person.name) || started.has(person.name)) continue
      if ((await helloAt(person.port)) || openElsewhere(path.join(homeOf(person.name), 'openkumi.db'))) continue
      await run(person.name).catch(warn)
    }
  }
  owed = []
}

/** Stops someone's server, whatever runs it, and waits a while until it has let go of their data. Gives the process it told to stop, if it told one. */
async function halt(name: string): Promise<number | null> {
  if (HOW === 'app') await askApp(name, false)
  if (serviceStatus(name).installed) removeService(name)
  const data = path.join(homeOf(name), 'openkumi.db')
  // One started by hand, here or in a terminal: asked to stop as Ctrl-C asks it, once it has shown it is that person's server.
  const there = await serverOf(name)
  let told: number | null = null
  if (there?.pid) {
    try {
      process.kill(there.pid, 'SIGTERM')
      told = there.pid
    } catch {
      // Gone already.
    }
  }
  for (let tries = 0; tries < 50 && openElsewhere(data); tries++) await sleep(500)
  return told
}

/** Has a person's own server take a device's key away, which also ends what the device has open there. */
async function takeAway(there: { port: number; code: string }, person: string, device: string): Promise<Answer> {
  const res = await fetch(`http://127.0.0.1:${there.port}/api/computers/${encodeURIComponent(device)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${there.code}` }, signal: AbortSignal.timeout(10_000) })
  if (res.status === 404) return no('no-such-device', `${person} has no such device.`)
  if (!res.ok) return no('failed', `${person}’s server answered ${res.status}.`)
  return { ok: true }
}

// ---- what the service asks for

type Answer = { ok: true } | { ok: false; error: string; message: string }
const no = (error: string, message: string): Answer => ({ ok: false, error, message })

/** The name someone is shown by, written into the list of people. */
function setDisplayOf(name: string, display: string) {
  changingPeople(() => {
    const list = people()
    const person = list.find((p) => p.name === name)
    if (!person || !display || display === shown(name)) return
    person.display = display
    savePeople(list)
  })
}

/**
 * Makes a person for an account: their folder, tied to the account from its first moment, and
 * their line in the list of people, in one step under the lock every change to that list takes.
 * So nothing at this computer gets between the two. Someone who adds the same name here at the
 * same moment either finds the name taken, or was first and has a person no account is tied to.
 *
 * Only ever an empty person: a folder that is there, whoever left it, is not handed to an account
 * from outside this computer. The one that is gone on with is the one this very command made, for
 * this account: it was stopped part-way, or its answer was lost with the note of it. False when
 * the name is in use by anything else.
 */
async function makePerson(name: string, to: Omit<Tie, 'since'> & { made: string }): Promise<boolean> {
  const ours = () => {
    const tied = tieOf(name)
    return !!tied && tied.made === to.made && tied.issuer === to.issuer && tied.sub === to.sub
  }
  // Someone by that name is here already, made by this very command or not: no port is looked for then. The same command asked again finds its person also where no port is left for another.
  const here = changingPeople(() => (people().some((p) => p.name === name) ? ours() : null))
  if (here !== null) return here
  const port = await pickPort(people().map((p) => p.port))
  return changingPeople(() => {
    const list = people()
    if (list.some((p) => p.name === name)) return ours()
    if (list.some((p) => p.port === port)) throw new Error('Someone else was given that port meanwhile. Try again.')
    if (!makeTied(name, to) && !ours()) return false
    try {
      // Reachable from other computers from its first start, as someone added at the computer is (people.ts).
      const settings = path.join(homeOf(name), 'settings.json')
      if (!fs.existsSync(settings)) fs.writeFileSync(settings, JSON.stringify({ lan: true }, null, 2) + '\n')
      savePeople([...list, { name, port }])
    } catch (e) {
      // Not made after all: nothing of them is left, so the same name can be asked for again.
      unmake(name)
      throw e
    }
    return true
  })
}

async function carryOut(command: Record<string, any>, now: Kept): Promise<Answer> {
  const name = String(command.name ?? '').toLowerCase()
  const list = people()
  if (command.kind === 'create-person') {
    const sub = String(command.account?.sub ?? '')
    if (!NAME.test(name) || !sub) return no('failed', 'A person needs a name of small letters, digits and dashes, and an account.')
    // The folder says which command made it, and for which account.
    if (!(await makePerson(name, { issuer: now.auth.issuer, sub, email: String(command.account?.email ?? ''), made: String(command.id) }))) return no('name-in-use', `${name} is in use on this computer: someone has bots under that name, or left a folder under it.`)
    // They are here now, whatever becomes of the name they are shown by, and of the start: the report says so.
    try {
      setDisplayOf(name, cleanDisplay(String(command.display ?? '')))
    } catch (e) {
      warn(e)
    }
    await run(name).catch(warn)
    return { ok: true }
  }
  if (command.kind === 'remove-person') {
    const person = list.find((p) => p.name === name)
    // Asked again after it was done.
    if (!person) return folderOf(name) ? { ok: true } : no('no-such-person', `Nobody called ${name} has bots on this computer.`)
    if (person === list[0]) return no('first-person', `${name} is the first person on this computer, and is not removed.`)
    const told = await halt(name)
    try {
      forgetPerson(name)
    } catch (e) {
      // Something still has their data open: they stay, and so does their server. One this server started, which was told to stop and is still at it, is started again once it has stopped: until then no other starts on their data.
      const child = started.get(name)
      if (child && told !== null && child.pid === told) back.add(name)
      else await run(name).catch(() => {})
      throw e
    }
    back.delete(name)
    return { ok: true }
  }
  if (command.kind === 'restore-person') {
    const sub = String(command.account?.sub ?? '')
    if (!folderOf(name)) return no('no-such-person', `No folder called ${name} is on this computer.`)
    // The folder reopens for the account it is tied to and no other. One left by a local person reopens only at the computer.
    const tied = tieOf(name)
    if (!sub || !tied || tied.sub !== sub || tied.issuer !== now.auth.issuer) return no('not-the-same-account', `The folder called ${name} on this computer is not tied to that account.`)
    if (!list.some((p) => p.name === name)) {
      await addPerson(name)
      setDisplayOf(name, now.known?.[name]?.display ?? '')
    }
    await run(name).catch(warn)
    return { ok: true }
  }
  if (command.kind === 'remove-device') {
    const person = String(command.person ?? '')
    const device = String(command.device ?? '')
    if (!list.some((p) => p.name === person)) return no('no-such-person', `Nobody called ${person} has bots on this computer.`)
    // Their own server takes the key away.
    const there = await serverOf(person)
    if (there) return takeAway(there, person, device)
    // With no server running, the key is taken out of where the next start reads it. Not from under one that does not answer.
    const data = path.join(homeOf(person), 'openkumi.db')
    if (openElsewhere(data)) return no('failed', `${person}’s server did not answer.`)
    const file = path.join(homeOf(person), 'clients.json')
    let devices: PairedComputer[] = []
    try {
      devices = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch {
      // None yet.
    }
    if (!devices.some((c) => c.id === device)) return no('no-such-device', `${person} has no such device.`)
    fs.writeFileSync(file, JSON.stringify(devices.filter((c) => c.id !== device), null, 2) + '\n', { mode: 0o600 })
    // A server of theirs that started in that very moment may have read the list as it was. It has their data open by now (a server opens its database before it reads that list), so it is asked too, once it answers. One that read the list after the key was taken out never had it.
    if (openElsewhere(data)) {
      let now = await serverOf(person)
      for (let tries = 0; tries < 20 && !now; tries++) {
        await sleep(500)
        now = await serverOf(person)
      }
      if (!now) return no('failed', `${person}’s server was starting and did not answer.`)
      const said = await takeAway(now, person, device)
      return said.ok || said.error === 'no-such-device' ? { ok: true } : said
    }
    return { ok: true }
  }
  return no('unknown-command', `This OpenKumi does not know “${String(command.kind)}”.`)
}

// ---- keeping in touch

/** What the service was last told, as `markOf` gives it, and when. */
let told = ''
let toldAt = 0
let nextPoll = 0
let quietUntil = 0
let said = ''

/** Notes what each person here is shown by and their port, for saying it of someone removed later. */
function remember(report: ReturnType<typeof reportOf>, answer: Record<string, any>) {
  const known = Object.fromEntries(report.people.filter((p) => p.state === 'active').map((p) => [p.name, { display: p.display, port: p.port ?? 0 }]))
  const names = { computer: answer.computer, group: answer.group }
  keep((now) => {
    if (now?.state !== 'registered') return now
    const next = { ...now, known: { ...now.known, ...known } }
    // The computer and its group are called what the service says: both can be renamed on its web page.
    for (const which of ['computer', 'group'] as const) if (typeof names[which]?.id === 'string' && typeof names[which]?.name === 'string') next[which] = { id: names[which].id, name: names[which].name }
    return JSON.stringify(next) === JSON.stringify(now) ? now : next
  })
}

/** How many commands that were answered are remembered, for answering one that is asked again. */
const REMEMBERED = 100

/**
 * What is kept now, when it is still the registration `now` was read from. Null once this computer
 * was taken out, or registered anew, at the window or in a terminal meanwhile: what the service
 * asked of the registration before is not done for another one, whose group it may not even be.
 */
function stillRegistered(now: Kept): Kept | null {
  const current = kept()
  return current?.state === 'registered' && current.key.public === now.key.public ? current : null
}

/** Tells the service how things stand, carries out what it asks, and tells it again until it asks nothing more. */
async function report(now: Kept) {
  for (let round = 0; round < 6; round++) {
    const current = stillRegistered(now)
    if (!current) return
    const state = reportOf(current)
    const { status, said: answer } = await call(now, 'POST', '/api/computer/report', state)
    if (status !== 200) throw new Error(String(answer.message ?? `OpenKumi Connect answered ${status} to a report.`))
    told = markOf(state)
    toldAt = Date.now()
    remember(state, answer)
    const commands: Record<string, any>[] = Array.isArray(answer.commands) ? answer.commands.filter((c: any) => typeof c?.id === 'string' && /^[\w-]{1,100}$/.test(c.id)) : []
    if (!commands.length) return
    for (const command of commands) {
      const current = stillRegistered(now)
      if (!current) return
      // The service asks until it is answered. Asked again for something that was answered (the answer never arrived), it is given the same answer, and nothing is done twice: a person made is not found "in use" by their own making, and what could not be done is not tried again under the same command, when it might go another way.
      const before = current.done?.find((d) => d.id === command.id)
      const done: Answer = before ? (before.error ? no(before.error, before.message ?? '') : { ok: true }) : await carryOut(command, current).catch((e): Answer => no('failed', String((e as Error).message ?? e).split('\n')[0]))
      if (!before) {
        const noted = { id: command.id as string, at: Date.now(), ...(done.ok ? {} : { error: done.error, message: done.message }) }
        try {
          keep((k) => (k?.state === 'registered' && k.key.public === now.key.public ? { ...k, done: [...(k.done ?? []), noted].slice(-REMEMBERED) } : k))
        } catch (e) {
          // Not noted: the service is answered all the same.
          warn(e)
        }
        // The app this server runs inside shows who has bots here.
        if (done.ok && command.kind !== 'remove-device') APP?.postMessage({ type: 'people' })
      }
      await call(now, 'POST', `/api/computer/commands/${command.id}`, done)
    }
  }
}

let busy = false
async function look() {
  if (busy) return
  busy = true
  let now: Kept | null = null
  try {
    now = kept()
    // Never registered, or taken out at the computer; or let go by the service: nothing to keep in touch with until it registers again.
    if (!now || now.state === 'gone') return rest()
    // A code is shown somewhere here: whether it was typed yet is asked from here too, so that a window closed meanwhile loses nothing.
    if (now.state === 'asking') return void (now.asking && now.asking.expiresAt > Date.now() ? await check() : rest())
    if (Date.now() < quietUntil) return
    const due = markOf(reportOf(now)) !== told || Date.now() - toldAt > ANYWAY
    let pending = false
    if (!due && Date.now() >= nextPoll) {
      const { status, said: answer } = await call(now, 'GET', '/api/computer/poll')
      if (status !== 200) throw new Error(String(answer.message ?? `OpenKumi Connect answered ${status}.`))
      pending = answer.pending === true
    }
    if (due || pending || Date.now() >= nextPoll) nextPoll = Date.now() + now.poll * 1000 * (0.9 + Math.random() * 0.2)
    if (due || pending) await report(now)
    said = ''
  } catch (e) {
    if (e instanceof Gone) {
      // The key the service let go may be one from before: a registration made anew while it was asked goes on being looked after.
      let current: Kept | null = null
      try {
        current = kept()
      } catch {
        // Not readable: nothing to look after.
      }
      return void ((!current || current.state === 'gone' || current.key.public === now?.key.public) && rest())
    }
    quietUntil = Date.now() + LATER
    // Said once, not every half minute while the service is away.
    const message = (e as Error).message
    if (message !== said) console.warn(`OpenKumi Connect: ${(said = message)}`)
  } finally {
    busy = false
  }
}

let timer: NodeJS.Timeout | null = null
let tending: NodeJS.Timeout | null = null
/** How long after this server started it looks whether the servers it started by hand before are running (`tend`). */
const TEND_AFTER = 15_000
/** Nothing to do until this computer registers: nothing runs. */
function rest() {
  if (timer) clearInterval(timer)
  timer = null
  told = ''
}

/** Looks now, and asks the service now: something here was just registered or changed, or went wrong a moment ago. */
function wake() {
  if (!connectOn()) return
  quietUntil = 0
  nextPoll = 0
  timer ??= setInterval(() => void look(), LOOK)
  void look()
}

/**
 * Starts keeping in touch, in the first person's server. With no setting that names the service
 * and a computer that never registered, nothing is started at all; a registration made later
 * (register.ts) starts it.
 */
export function startPiece() {
  if (!FIRST) return
  onNudge(wake)
  wake()
  // Once everything that is started with this server has had the time to start.
  if (connectOn()) tending = setTimeout(() => void tend().catch(warn), TEND_AFTER)
}

/**
 * Stops it, and the servers it started by hand, which go with this one. `again`: this server stops
 * to be started again (to update), so which those were is noted for the start that follows
 * (`tend`). Stopped for good, nothing is noted: whoever starts this one next says what runs.
 *
 * Only in the first person's server, as all of this is. Everyone's server stops through here, and
 * another person's has started none: it would take off the note the first one made a moment
 * before it told that server to stop.
 */
export function stopPiece(again = false) {
  if (!FIRST) return
  stopping = true
  rest()
  if (tending) clearTimeout(tending)
  try {
    const noted = kept()?.again
    // The servers it had started, and those noted for it that it had not looked at yet: it stops again before it did (`tend` waits a while after a start), or part-way.
    const names = again ? [...new Set([...(noted ?? []), ...owed, ...started.keys()])] : []
    // Nothing is touched where there is nothing to note and no note to take off: a computer that has nothing to do with Connect, above all.
    if (names.length || noted) keep((now) => (!now ? now : names.length ? { ...now, again: names } : unnoted(now)))
  } catch (e) {
    warn(e)
  }
  for (const child of started.values()) child.kill('SIGTERM')
}
