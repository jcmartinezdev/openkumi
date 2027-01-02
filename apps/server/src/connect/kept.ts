// OpenKumi Connect, on a computer: what the computer keeps for it.
//
// Connect is a service people sign in to. A computer registers with it, and from then on a person's
// own devices reach their bots there by signing in, with no pairing code, and an admin says on the
// service's web page who has bots on which computer. The computer has a key pair of its own for
// this: no account is ever signed in on it, and the service is only ever told what piece.ts reports.
//
// All of it is off unless a setting names the service's address: OPENKUMI_CONNECT_URL. A computer
// that registers keeps the address with its key, so the part of it that keeps in touch (piece.ts)
// goes on however its servers are started, until it is unregistered at the computer.
//
//   <base>/connect.json                 the computer's own: its key, the service it registered
//                                       with, and what that service said of signing in, then
//   <base>/people/<name>/account.json   the account a person here is tied to, which stays with
//                                       their folder when they are removed
//
// Everyone's servers here and the command line read these, as they do the list of people.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { BASE, NAME, homeOf, people } from '../config.ts'

/** What the service said of signing in when the computer registered, kept from then on: a changed issuer is a reason to register again. */
export interface Auth {
  issuer: string
  audience: string
  appClientId: string
  webClientId: string
}

export interface Kept {
  /** The service's address, as the setting named it when this computer began to register. */
  service: string
  /** The computer's Ed25519 key pair: 32 bytes each, base64url. The public one is how the service knows it. */
  key: { public: string; private: string }
  /** The service's web page, and how many seconds to wait between asking it for news. */
  web: string
  poll: number
  auth: Auth
  /**
   * - `asking`: it asked for a code, which waits to be typed on the web page (`asking`), or ran out or was refused (`ended`);
   * - `registered`: it is in a group;
   * - `gone`: the service no longer takes its key (`why`), so nothing more is asked of it.
   */
  state: 'asking' | 'registered' | 'gone'
  asking?: { code: string; expiresAt: number; claims: string | null }
  ended?: 'expired' | 'refused'
  /** What the service calls this computer and its group: it says so with every report, and they can change there. */
  computer?: { id: string; name: string }
  group?: { id: string; name: string }
  registeredAt?: number
  /** The account that typed the code, by the email the identity provider signed. */
  by?: string
  /**
   * That account, waiting for a yes at this computer before the person who registered is tied to it.
   * `id` is this question's own: a yes is taken only for the question it was given to.
   */
  claim?: { id: string; person: string; email: string; sub: string }
  why?: 'replaced' | 'forgotten'
  /** Someone here said they are the one registering, but who typed the code could not be checked, so they were not tied to an account. */
  unchecked?: string
  /** When the service last answered. */
  touchedAt?: number
  /** What each person here was last shown by, and the port they had: said of someone removed, whom the list of people no longer has. */
  known?: Record<string, { display: string; port: number }>
  /** What the service asked for that was done, by the command's id: asked again because the answer never arrived, it is answered and not done twice. The last hundred. */
  done?: { id: string; at: number }[]
}

/** The account a person here is tied to: the identity provider that vouches for it, and its id there. The email is only for showing. */
export interface Tie {
  issuer: string
  sub: string
  email: string
  since: number
  /** For a person the service had made: the command that made them. Asked again, the same command goes on where it stopped. */
  made?: string
}

const FILE = path.join(BASE, 'connect.json')

/** Plain http is for a service on this computer, while working on it. Anything else is https. */
const HERE = new Set(['localhost', '127.0.0.1'])
export function addressOf(given: string): string | null {
  let url: URL
  try {
    url = new URL(given.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && HERE.has(url.hostname))) return null
  if (url.username || url.password || url.search || url.hash) return null
  return url.origin + url.pathname.replace(/\/+$/, '')
}

const SET = (process.env.OPENKUMI_CONNECT_URL ?? '').trim()
/** The service's address as the setting names it, or '' when none is set (or it is not an address Connect can be at: `MISNAMED`). */
export const NAMED = addressOf(SET) ?? ''
/** The setting names something that is not an https address. */
export const MISNAMED = !!SET && !NAMED

/** What this computer keeps for Connect, or null when it has never asked to register (or was unregistered). */
export function kept(): Kept | null {
  let text: string
  try {
    text = fs.readFileSync(FILE, 'utf8')
  } catch {
    return null
  }
  try {
    const said = JSON.parse(text)
    if (typeof said?.service === 'string' && typeof said?.key?.public === 'string' && typeof said?.key?.private === 'string' && typeof said?.auth?.issuer === 'string' && ['asking', 'registered', 'gone'].includes(said?.state)) return said
  } catch {
    // Said below.
  }
  throw new Error(`${FILE} could not be read as what this computer keeps for OpenKumi Connect. Nothing is changed until it is put right, or moved away to register again.`)
}

/** Whether any of Connect shows or runs here: a setting names the service, or this computer has registered with one. */
export const connectOn = () => !!NAMED || fs.existsSync(FILE)

/**
 * Changes what is kept, under a lock every server and command here takes: the part that keeps in
 * touch, a registration at the window and one in a terminal never undo each other. `change` is
 * given what is kept now and says what is kept from now on; null takes it all away, the key with it.
 */
/** A lock this old was left by one that stopped part-way: a change takes a moment. */
const LEFT = 30_000
const left = (file: string) => {
  try {
    return Date.now() - fs.statSync(file).mtimeMs > LEFT
  } catch {
    return false
  }
}

/**
 * Takes a lock that was left behind out of the way. Only one at a time does, and it looks again
 * once it is the one: two that both saw the old lock would otherwise each take "it" away, the
 * second taking the lock the first had made for itself since.
 */
function clearLeft(lock: string) {
  if (!left(lock)) return
  const taking = `${lock}.taking`
  try {
    fs.writeFileSync(taking, '', { flag: 'wx' })
  } catch {
    // Another is at it. One that stopped while it was is itself taken out of the way, for the next try.
    if (left(taking)) fs.rmSync(taking, { force: true })
    return
  }
  try {
    if (left(lock)) fs.rmSync(lock, { force: true })
  } finally {
    fs.rmSync(taking, { force: true })
  }
}

export function keep(change: (now: Kept | null) => Kept | null): Kept | null {
  const lock = `${FILE}.lock`
  const token = `${process.pid} ${crypto.randomBytes(8).toString('hex')}\n`
  const deadline = Date.now() + 5000
  fs.mkdirSync(BASE, { recursive: true })
  for (;;) {
    try {
      fs.writeFileSync(lock, token, { flag: 'wx' })
      break
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      clearLeft(lock)
      if (Date.now() > deadline) throw new Error('What this computer keeps for OpenKumi Connect is being changed. Try again in a moment.')
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25)
    }
  }
  try {
    const now = kept()
    const next = change(now)
    // Given back as it was: nothing to write.
    if (next === now) return next
    if (!next) fs.rmSync(FILE, { force: true })
    else {
      // Written beside it and put in its place in one step. It holds the computer's key, so only its account may read it.
      const beside = `${FILE}.${process.pid}.next`
      fs.writeFileSync(beside, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 })
      fs.renameSync(beside, FILE)
    }
    return next
  } finally {
    try {
      if (fs.readFileSync(lock, 'utf8') === token) fs.rmSync(lock, { force: true })
    } catch {
      // Gone already.
    }
  }
}

/** A new key pair for this computer. */
export function newKey(): Kept['key'] {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519')
  return { public: publicKey.export({ format: 'jwk' }).x!, private: privateKey.export({ format: 'jwk' }).d! }
}

/** Signs with the computer's key: the signature, base64url. */
export function signed(key: Kept['key'], text: string): string {
  const own = crypto.createPrivateKey({ key: { kty: 'OKP', crv: 'Ed25519', x: key.public, d: key.private }, format: 'jwk' })
  return crypto.sign(null, Buffer.from(text), own).toString('base64url')
}

// ---- the account a person is tied to

const tieFile = (person: string) => path.join(homeOf(person), 'account.json')

/** The account a person's folder is tied to, whether or not they are on the list of people now. Null for someone local. */
export function tieOf(person: string): Tie | null {
  try {
    const said = JSON.parse(fs.readFileSync(tieFile(person), 'utf8'))
    return typeof said?.issuer === 'string' && typeof said?.sub === 'string' && said.sub ? { issuer: said.issuer, sub: said.sub, email: String(said.email ?? ''), since: Number(said.since) || 0, ...(typeof said.made === 'string' ? { made: said.made } : {}) } : null
  } catch {
    return null
  }
}

/** Ties a person's folder to an account, on a yes at this computer. */
export function tie(person: string, to: Omit<Tie, 'since'>) {
  fs.mkdirSync(homeOf(person), { recursive: true })
  fs.writeFileSync(tieFile(person), JSON.stringify({ ...to, since: Date.now() }, null, 2) + '\n', { mode: 0o600 })
  fs.chmodSync(tieFile(person), 0o600)
}

/**
 * Makes the folder of a new person, tied to an account from its first moment: it is made beside
 * where it belongs, with the account in it, and put there in one step. So there is never a folder
 * under that name that is tied to nobody, whatever stops this part-way. False, and nothing is
 * changed, when a folder of that name is there already.
 */
export function makeTied(person: string, to: Omit<Tie, 'since'>): boolean {
  const home = homeOf(person)
  if (fs.existsSync(home)) return false
  // Under a name no person can have, so nothing takes it for someone's folder.
  const beside = path.join(path.dirname(home), `.${person}.making`)
  fs.rmSync(beside, { recursive: true, force: true })
  fs.mkdirSync(beside, { recursive: true })
  fs.writeFileSync(path.join(beside, 'account.json'), JSON.stringify({ ...to, since: Date.now() }, null, 2) + '\n', { mode: 0o600 })
  try {
    fs.renameSync(beside, home)
  } catch (e) {
    fs.rmSync(beside, { recursive: true, force: true })
    if (fs.existsSync(home)) return false
    throw e
  }
  return true
}

/**
 * Takes away the folder of a person who could not be made after all, when it holds nothing but
 * what making them put there: the account, and the settings a new person starts with. Anything
 * else in it, and it stays.
 */
export function unmake(person: string) {
  try {
    const inside = fs.readdirSync(homeOf(person))
    if (!inside.every((name) => name === 'account.json' || name === 'settings.json')) return
    for (const name of inside) fs.rmSync(path.join(homeOf(person), name))
    fs.rmdirSync(homeOf(person))
  } catch {
    // It stays as it is.
  }
}

/** Whether a folder is there under a person's name, on the list or left by someone removed. */
export const folderOf = (person: string) => NAME.test(person) && fs.existsSync(homeOf(person))

/** The folders left by people who were removed: they are under people/, and not on the list. */
export function removedHere(): string[] {
  const listed = new Set(people().map((p) => p.name))
  try {
    return fs
      .readdirSync(path.join(BASE, 'people'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && NAME.test(entry.name) && !listed.has(entry.name))
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
}

// ---- when the service last answered

let touchedAt = 0
/** When that was last written down. */
let writtenAt = 0
/** When the service last answered, as this process or what is kept knows it. */
export const touched = (now: Kept | null) => Math.max(touchedAt, now?.touchedAt ?? 0)
/** Notes that the service answered just now. Written down at most once a minute: it is asked every half minute. */
export function touch() {
  touchedAt = Date.now()
  if (touchedAt - writtenAt < 60_000) return
  try {
    keep((now) => now && { ...now, touchedAt })
    writtenAt = touchedAt
  } catch {
    // Being changed just now: the next answer is written down.
  }
}
