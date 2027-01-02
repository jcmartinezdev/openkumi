// A device getting in by signing in to OpenKumi Connect, instead of with a pairing code. This is
// each person's own server's to decide, and it asks the service nothing:
//
//   1. The device has asked the service where this account's bots are, and was told this
//      computer's public key. Before it shows anything at this address, it sends a value it made
//      up, and gets it back signed with the computer's key (`proof`), with a value this server
//      made up for the device's answer.
//   2. The device shows the ID token the identity provider gave it, the public key it made for
//      that sign-in, and its signature with that key over this computer's key and that value
//      (device.ts). The server checks the token's signature against the issuer the computer kept
//      when it registered, that it was made for the apps and nothing else, that it has not run
//      out, that it is the account this person's folder is tied to, that it names the device's
//      key, and that the signature is that key's.
//   3. The device is given a key of its own, as pairing gives one, and is listed among the
//      person's devices as one that signed in.
//
// What a device shows here opens nothing anywhere else: the service does not take an ID token,
// the signature is for this computer and this one value, and the key that made it never left the
// device. So neither this computer nor anything that listens on its network can get in anywhere
// with it, and the token the service takes is never shown here at all.
//
// From then on the device is a paired device like any other, and needs neither the token nor the
// service. It comes in where a pairing does: a sign-in is never taken for this computer itself,
// whatever address it came from.
import crypto from 'node:crypto'
import { PERSON, serverId } from '../config.ts'
import { admit } from '../clients.ts'
import { keyOf, nonceFor, proofHolds } from './device.ts'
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

// ---- the value a device answers
// Made up for one try: good for one answer, for a couple of minutes. Whoever asks is given one,
// so none of them is kept: a value says itself until when it is good, under a mark only this run
// of the server can make. Only the ones that were answered are remembered, until they run out.

const GOOD_FOR = 2 * 60_000
const SECRET = crypto.randomBytes(32)
const mark = (body: Buffer) => crypto.createHmac('sha256', SECRET).update(body).digest().subarray(0, 16)
/** The values answered already, with when each runs out. */
const answered = new Map<string, number>()
/** So many are remembered at most: more than the sign-ins that are looked at in that time (`counted`). */
const MOST_ANSWERED = 20_000

function newValue(): string {
  const body = Buffer.alloc(24)
  crypto.randomBytes(16).copy(body)
  body.writeBigUInt64BE(BigInt(Date.now() + GOOD_FOR), 16)
  return Buffer.concat([body, mark(body)]).toString('base64url')
}

/** Whether a value is one this server made up, that has not run out and was not answered before. It counts as answered from now on, whatever the answer was. */
function take(value: string): boolean {
  const given = /^[A-Za-z0-9_-]{54}$/.test(value) ? Buffer.from(value, 'base64url') : null
  // Written the one way it was handed out: the same bytes written another way are not a second value.
  if (given?.length !== 40 || given.toString('base64url') !== value) return false
  const body = given.subarray(0, 24)
  if (!crypto.timingSafeEqual(given.subarray(24), mark(body))) return false
  const now = Date.now()
  const until = Number(body.readBigUInt64BE(16))
  if (until < now || answered.has(value)) return false
  for (const [old, ends] of answered) if (ends < now) answered.delete(old)
  if (answered.size >= MOST_ANSWERED) return false
  answered.set(value, until)
  return true
}

/**
 * Shows a device that this is the computer the service told it of, and this person's server on it:
 * the value it made up, with this server's id and its person's name, signed with the computer's
 * key. Four lines, where what a device signs has three, and a first line no call to the service
 * begins with: a signature made here is of no use anywhere else. With it comes the value the
 * device's answer has to carry (`signIn`).
 */
export function proof(nonce: string): { key: string; signature: string; server: string; person: string; value: string } {
  const now = registered()
  if (!/^[A-Za-z0-9_-]{22,128}$/.test(nonce)) throw new Refused(400, 'A made-up value of 16 bytes or more is needed, in base64url.')
  const server = serverId()
  return { key: now.key.public, signature: signed(now.key, ['openkumi-connect:v1:device', nonce, server, PERSON].join('\n')), server, person: PERSON, value: newValue() }
}

// ---- how many are looked at
// Checking a sign-in costs a signature or two, so only so many a minute are looked at from any one
// address. Counted by address, so that one device that keeps trying does not keep everyone else out.

const A_MINUTE = 60_000
const PER_ADDRESS = 30
const ADDRESSES = 1000
const tries = new Map<string, number[]>()

function counted(from: string) {
  const now = Date.now()
  const recent = (tries.get(from) ?? []).filter((at) => now - at < A_MINUTE)
  if (recent.length >= PER_ADDRESS) throw new Refused(429, 'Too many sign-ins were tried from this device’s address. Try again in a minute.')
  if (!tries.has(from) && tries.size >= ADDRESSES) {
    // Count is kept of so many addresses: those that have not tried for a minute make room.
    for (const [address, times] of tries) if (!times.some((at) => now - at < A_MINUTE)) tries.delete(address)
    if (tries.size >= ADDRESSES) throw new Refused(429, 'Too many sign-ins are being tried here. Try again in a minute.')
  }
  tries.set(from, [...recent, now])
}

/** What a device shows to get in: its ID token, the public key that token names, that key's signature over this computer's key and `value`, and what to list the device as. */
export interface Shown {
  token: string
  device: string
  proof: string
  value: string
  name: string
}

/** Checks a device's sign-in and, when it is this person's account and that device's own sign-in, lets the device in. `from` is the address it came from. */
export async function signIn(shown: Shown, from: string): Promise<{ key: string; id: string; server: string }> {
  const now = registered()
  const key = keyOf(shown.device)
  // Not a sign-in at all: said at once, and not counted. A token is three parts, each of them something: “..” is none.
  if (!key || shown.token.length > 20_000 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(shown.token) || !/^[A-Za-z0-9_-]{86}$/.test(shown.proof)) throw new Refused(400, 'A sign-in comes with its token, the key of the device it was made on, and that key’s signature.')
  counted(from)
  if (!take(shown.value)) throw new Refused(401, 'That try has run out. Try again.')
  const tied = tieOf(PERSON)
  // Said the same whether these bots are tied to another account or to none: who they belong to is not told to someone who is not them.
  const notYours = new Refused(403, 'These bots do not belong to the account that signed in.')
  if (!tied || tied.issuer !== now.auth.issuer) throw notYours
  let claims: Record<string, any>
  try {
    claims = await checked(shown.token, now.auth.issuer, now.auth.appClientId)
  } catch (e) {
    throw new Refused(401, (e as Error).message)
  }
  // Made for the apps and nothing else: what the service takes is not taken here, nor what its web page was given.
  const meant = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  if (meant.length !== 1 || (claims.azp !== undefined && claims.azp !== now.auth.appClientId)) throw new Refused(401, 'The sign-in token was made for something else.')
  if (claims.sub !== tied.sub) throw notYours
  // The sign-in names the key of the device it was made on, and only that device can sign with it.
  const notThisDevice = new Refused(401, 'This sign-in was not made on the device that shows it.')
  if (typeof claims.nonce !== 'string' || claims.nonce !== nonceFor(key)) throw notThisDevice
  if (!proofHolds(key, now.key.public, shown.value, shown.proof)) throw notThisDevice
  // Checking took a moment (the provider's keys may have been fetched): the device is let in by what holds now.
  const still = kept()
  if (still?.state !== 'registered' || still.key.public !== now.key.public || still.auth.issuer !== now.auth.issuer) throw new Refused(404, 'This computer is not registered with OpenKumi Connect.')
  const tiedNow = tieOf(PERSON)
  if (!tiedNow || tiedNow.issuer !== still.auth.issuer || tiedNow.sub !== claims.sub) throw notYours
  return admit(shown.name, 'sign-in')
}
