// A device getting in by signing in to OpenKumi Connect, instead of with a pairing code. This is
// each person's own server's to decide, and it asks the service nothing:
//
//   1. The device has asked the service where this account's bots are, and was told this
//      computer's public key. Before it shows its sign-in to anything at this address, it sends a
//      value it made up, and gets it back signed with the computer's key (`proof`).
//   2. It shows the access token the identity provider gave it. The server checks the token's
//      signature against the issuer the computer kept when it registered, who it was made for,
//      that it has not run out, and that it is the account this person's folder is tied to.
//   3. The device is given a key of its own, as pairing gives one, and is listed among the
//      person's devices as one that signed in.
//
// From then on it is a paired device like any other, and needs neither the token nor the service.
// It comes in where a pairing does: a sign-in is never taken for this computer itself, whatever
// address it came from.
import { PERSON, serverId } from '../config.ts'
import { admit } from '../clients.ts'
import { kept, signed, tieOf } from './kept.ts'
import { checked } from './tokens.ts'

/** A sign-in that is not let in, with the status to answer it with. */
export class Refused extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** What a device signs in to: only a computer that is registered, whose key the service gave the device. */
function registered() {
  const now = kept()
  if (now?.state !== 'registered') throw new Refused(404, 'This computer is not registered with OpenKumi Connect.')
  return now
}

/**
 * Shows a device that this is the computer the service told it of, and this person's server on it:
 * the value it made up, with this server's id and its person's name, signed with the computer's
 * key. The first line is one no call to the service begins with, so a signature made here is of no
 * use there.
 */
export function proof(nonce: string): { key: string; signature: string; server: string; person: string } {
  const now = registered()
  if (!/^[A-Za-z0-9_-]{22,128}$/.test(nonce)) throw new Refused(400, 'A made-up value of 16 bytes or more is needed, in base64url.')
  const server = serverId()
  return { key: now.key.public, signature: signed(now.key, ['openkumi-connect:v1:device', nonce, server, PERSON].join('\n')), server, person: PERSON }
}

/** When sign-ins were last tried: checking one costs a signature, so only so many a minute are looked at. */
let tries: number[] = []

/** Checks a device's sign-in and, when it is this person's account, lets the device in. */
export async function signIn(token: string, name: string): Promise<{ key: string; id: string; server: string }> {
  const now = registered()
  tries = tries.filter((at) => Date.now() - at < 60_000)
  if (tries.length >= 30) throw new Refused(429, 'Too many sign-ins were tried here. Try again in a minute.')
  tries.push(Date.now())
  const tied = tieOf(PERSON)
  // Said the same whether these bots are tied to another account or to none: who they belong to is not told to someone who is not them.
  const notYours = new Refused(403, 'These bots do not belong to the account that signed in.')
  if (!tied || tied.issuer !== now.auth.issuer) throw notYours
  let claims: Record<string, any>
  try {
    claims = await checked(token, now.auth.issuer, now.auth.audience)
  } catch (e) {
    throw new Refused(401, (e as Error).message)
  }
  if (claims.sub !== tied.sub) throw notYours
  return admit(name, 'sign-in')
}
