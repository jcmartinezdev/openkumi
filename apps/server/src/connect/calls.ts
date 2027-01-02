// What a computer asks of OpenKumi Connect, and how it signs it. The service knows a computer by
// its public key, and every call carries the time and a signature over the method, the address, the
// time and the body: nothing else speaks for the computer, and no account is signed in on it.
import crypto from 'node:crypto'
import { type Auth, type Kept, addressOf, keep, signed, touch } from './kept.ts'

/** The service did not answer: not there, or not reachable from here right now. */
export class Unreachable extends Error {}
/** The service no longer takes this computer's key: another computer took its place there, or an admin forgot it. */
export class Gone extends Error {}

const PATIENCE = 15_000

/** What the service says of itself, read once, when a computer is about to register. */
export async function discover(service: string): Promise<Pick<Kept, 'web' | 'poll' | 'auth'>> {
  let said: any
  try {
    const res = await fetch(`${service}/.well-known/openkumi-connect`, { signal: AbortSignal.timeout(PATIENCE), redirect: 'error' })
    said = res.ok ? await res.json() : null
  } catch {
    throw new Unreachable(`OpenKumi Connect did not answer at ${service}.`)
  }
  if (!said || typeof said !== 'object') throw new Error(`What answers at ${service} is not OpenKumi Connect.`)
  if (said.version !== 1) throw new Error(`OpenKumi Connect at ${service} speaks a newer version than this OpenKumi knows. Update OpenKumi on this computer.`)
  const web = addressOf(String(said.web ?? ''))
  const auth = said.auth as Partial<Auth> | undefined
  const issuer = addressOf(String(auth?.issuer ?? ''))
  if (!web || !issuer || ![auth?.audience, auth?.appClientId, auth?.webClientId].every((text) => typeof text === 'string' && text)) throw new Error(`OpenKumi Connect at ${service} did not say where people sign in.`)
  const poll = Number(said.poll)
  // An issuer is kept as the tokens name it, which is with the slash at its end.
  return { web, poll: Number.isFinite(poll) ? Math.min(3600, Math.max(5, Math.round(poll))) : 30, auth: { issuer: String(auth!.issuer), audience: auth!.audience!, appClientId: auth!.appClientId!, webClientId: auth!.webClientId! } }
}

const sha256 = (text: string) => crypto.createHash('sha256').update(text).digest('hex')

/**
 * Asks the service something as this computer. Gives the status and what it said, whatever the
 * status: each call knows its own answers. A key the service has retired ends it for good: that is
 * written down, so nothing here asks again, and this throws `Gone`.
 */
export async function call(computer: Kept, method: 'GET' | 'POST' | 'DELETE', route: string, body?: unknown): Promise<{ status: number; said: Record<string, any> }> {
  const url = new URL(computer.service + route)
  const text = body === undefined ? '' : JSON.stringify(body)
  const ts = Date.now()
  const signature = signed(computer.key, ['openkumi-connect:v1', method, url.pathname + url.search, ts, sha256(text)].join('\n'))
  let res: Response
  let said: Record<string, any> = {}
  try {
    res = await fetch(url, {
      method,
      headers: { Authorization: `OpenKumi-Computer ${computer.key.public}.${ts}.${signature}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : text,
      signal: AbortSignal.timeout(PATIENCE),
      redirect: 'error',
    })
    const answer = await res.text()
    try {
      if (answer) said = JSON.parse(answer) ?? {}
    } catch {
      // An answer with nothing to read in it.
    }
  } catch {
    throw new Unreachable(`OpenKumi Connect did not answer at ${computer.service}.`)
  }
  if (res.status === 410) {
    const why = said.error === 'replaced' ? 'replaced' : 'forgotten'
    keep((now) => (now && now.key.public === computer.key.public ? { ...now, state: 'gone', why, asking: undefined, claim: undefined } : now))
    throw new Gone(why === 'replaced' ? 'Another computer took this one’s place in OpenKumi Connect.' : 'This computer was forgotten in OpenKumi Connect.')
  }
  if (res.status < 500) touch()
  return { status: res.status, said: typeof said === 'object' && !Array.isArray(said) ? said : {} }
}
