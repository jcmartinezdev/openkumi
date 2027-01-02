// The servers on this computer, as the parts of Connect reach one another. Each person has a
// server of their own, and the part that keeps in touch with the service is in the first person's
// (piece.ts): a registration made in a terminal, or at another person's window, tells it to look.
import crypto from 'node:crypto'
import { PERSON, PORT, people } from '../config.ts'
import { codeOf } from '../people.ts'

/** The port a person's server listens on. The first person's may have been given another than the one written down (OPENKUMI_PORT), which every server and command started together is told. */
export function portOf(name: string): number | null {
  const list = people()
  const person = list.find((p) => p.name === name)
  if (!person) return null
  if (name === PERSON) return PORT
  const moved = Number(process.env.OPENKUMI_PORT)
  return person === list[0] && Number.isInteger(moved) && moved > 0 ? moved : person.port
}

/**
 * A person's server on this computer, with its access code from their folder, once what answers at
 * its port has shown that it knows that code: nothing else is ever sent it. Null while it does not
 * answer. `pid` is its process, which it names to this computer only.
 */
export async function serverOf(name: string): Promise<{ port: number; code: string; pid: number | null } | null> {
  const port = portOf(name)
  const code = codeOf(name)
  if (!port || !code) return null
  const challenge = crypto.randomBytes(16).toString('hex')
  const res = await fetch(`http://127.0.0.1:${port}/api/hello?challenge=${challenge}`, { signal: AbortSignal.timeout(3000), redirect: 'error' }).catch(() => null)
  const said = res?.ok ? await res.json().catch(() => null) : null
  const expected = crypto.createHmac('sha256', code).update(challenge).digest()
  const given = Buffer.from(String(said?.proof ?? ''), 'hex')
  if (said?.app !== 'openkumi' || given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null
  return { port, code, pid: Number.isInteger(said.pid) ? said.pid : null }
}

/** The part that keeps in touch, when it is in this process. */
let waker: (() => void) | null = null
export function onNudge(fn: () => void) {
  waker = fn
}

/**
 * Has the part that keeps in touch look now, wherever it runs: this computer has just begun to
 * register, or someone here was tied to an account. Nothing is lost when it cannot be told (the
 * first person's server is not running): it looks when it starts.
 */
export async function nudge() {
  if (waker) return waker()
  const first = people()[0]
  const there = first && (await serverOf(first.name))
  if (there) await fetch(`http://127.0.0.1:${there.port}/api/connect/wake`, { method: 'POST', headers: { Authorization: `Bearer ${there.code}` }, signal: AbortSignal.timeout(3000) }).catch(() => null)
}
