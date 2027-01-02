// Checking what the identity provider signed. A computer never asks OpenKumi Connect whether a
// sign-in is real: it checks the token itself, against the keys of the issuer it kept when it
// registered. So the service cannot let anyone in, and neither can anything that got hold of it.
//
// The tokens are JSON Web Tokens signed with RS256, which is what the identity provider issues.
import crypto from 'node:crypto'
import { addressOf } from './kept.ts'

interface Jwk {
  kty?: string
  kid?: string
  use?: string
  alg?: string
  n?: string
  e?: string
}

/** The keys an issuer signs with, as they were last fetched. */
const keys = new Map<string, { at: number; list: Jwk[] }>()
/** Kept this long; and looked for again no sooner than `AGAIN` after the last look, when a token names a key that is not among them. */
const FRESH = 10 * 60_000
const AGAIN = 60_000

async function read(url: string): Promise<any> {
  // Keys are only ever fetched over https (or from this computer, while working on Connect).
  if (!addressOf(url)) throw new Error('The identity provider’s keys are not at an https address.')
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000), redirect: 'error' })
  if (!res.ok) throw new Error(`The identity provider answered ${res.status}.`)
  return res.json()
}

async function keysOf(issuer: string, kid: string | undefined): Promise<Jwk[]> {
  const have = keys.get(issuer)
  const age = have ? Date.now() - have.at : Infinity
  if (have && age < FRESH && (have.list.some((key) => key.kid === kid) || age < AGAIN)) return have.list
  let list: Jwk[]
  try {
    // The standard place: the issuer, which ends with a slash, then where OpenID Connect says its configuration is.
    const configuration = await read(`${issuer.replace(/\/*$/, '/')}.well-known/openid-configuration`)
    const said = await read(String(configuration?.jwks_uri ?? ''))
    list = Array.isArray(said?.keys) ? said.keys : []
  } catch (e) {
    // Its keys from before still check a token they signed.
    if (have) return have.list
    throw new Error(`The identity provider’s keys could not be fetched: ${(e as Error).message}`)
  }
  keys.set(issuer, { at: Date.now(), list })
  return list
}

const part = (text: string) => JSON.parse(Buffer.from(text, 'base64url').toString('utf8'))

/**
 * What a token says, once it checks out: signed by `issuer`, issued by it, meant for `audience`,
 * and not run out. Throws with the reason otherwise. Who it is about (`sub`) is for the caller to
 * look at.
 */
export async function checked(token: string, issuer: string, audience: string): Promise<Record<string, any>> {
  const parts = String(token).split('.')
  if (parts.length !== 3 || token.length > 20_000) throw new Error('That is not a sign-in token.')
  let header: Record<string, any>
  let claims: Record<string, any>
  try {
    header = part(parts[0])
    claims = part(parts[1])
  } catch {
    throw new Error('That is not a sign-in token.')
  }
  if (header?.alg !== 'RS256' || !claims || typeof claims !== 'object') throw new Error('The sign-in token is not signed the way the identity provider signs.')
  const key = (await keysOf(issuer, header.kid)).find((k) => k.kty === 'RSA' && (k.use ?? 'sig') === 'sig' && (header.kid === undefined || k.kid === header.kid))
  if (!key) throw new Error('The sign-in token is signed with a key the identity provider does not have.')
  let right = false
  try {
    right = crypto.verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), crypto.createPublicKey({ key: { kty: 'RSA', n: key.n, e: key.e }, format: 'jwk' }), Buffer.from(parts[2], 'base64url'))
  } catch {
    // Not a key, or not a signature.
  }
  if (!right) throw new Error('The sign-in token’s signature is not the identity provider’s.')
  if (claims.iss !== issuer) throw new Error('The sign-in token is from another identity provider.')
  const meant = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  if (!meant.includes(audience)) throw new Error('The sign-in token was made for something else.')
  // A minute either way, for clocks that do not agree.
  const now = Date.now() / 1000
  if (typeof claims.exp !== 'number' || claims.exp < now - 60) throw new Error('The sign-in has run out. Sign in again.')
  if (typeof claims.nbf === 'number' && claims.nbf > now + 60) throw new Error('The sign-in token is not valid yet.')
  if (typeof claims.sub !== 'string' || !claims.sub) throw new Error('The sign-in token does not say whose it is.')
  return claims
}
