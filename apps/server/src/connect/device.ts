// What a device that signs in shows a computer, and how the computer checks it, as the Connect
// protocol fixes it for both ends. Before it signs in, a device makes a key pair for that sign-in
// alone, and starts the sign-in with the hash of its public key (`nonce`), which the identity
// provider copies into the ID token it signs. At a computer, the device shows that token and its
// public key, and signs the computer's own key and a value the computer just made up. So a token
// shown by anything that does not hold the device's key opens nothing, and neither does any of it
// at another computer, or at this one a second time.
//
// Only what both ends must work out the same way is here, with nothing else of the server in it.
import crypto from 'node:crypto'

/** A device's public key as it comes: 32 bytes in base64url. Null for anything else. */
export function keyOf(given: string): Buffer | null {
  const bytes = /^[A-Za-z0-9_-]{43}$/.test(given) ? Buffer.from(given, 'base64url') : null
  return bytes?.length === 32 ? bytes : null
}

/** What a sign-in made for the device with this key carries as its `nonce`: the SHA-256 of the key's 32 bytes, in base64url. */
export const nonceFor = (key: Buffer) => crypto.createHash('sha256').update(key).digest('base64url')

/** What the device signs for one computer: that computer's public key, and the value it just made up. */
export const proofText = (computer: string, value: string) => ['openkumi-connect:v1:device', computer, value].join('\n')

/** Whether `proof` is the signature of the device with this key, over this computer's key and its value. */
export function proofHolds(key: Buffer, computer: string, value: string, proof: string): boolean {
  try {
    const signature = /^[A-Za-z0-9_-]{86}$/.test(proof) ? Buffer.from(proof, 'base64url') : null
    if (signature?.length !== 64) return false
    return crypto.verify(null, Buffer.from(proofText(computer, value)), crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: key.toString('base64url') }, format: 'jwk' }), signature)
  } catch {
    // Not a key.
    return false
  }
}
