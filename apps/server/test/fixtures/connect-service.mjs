// A stand-in for OpenKumi Connect, and for the identity provider it names, for the tests: what a
// computer and a device say to the service, answered as the service's protocol says, on this
// computer. It checks every computer's signature itself, so a computer that signs wrongly is
// refused here as it would be there. A test plays the admin at the web page: it approves a code,
// asks for someone to be made or removed, and reads what the computer reported.
import crypto from 'node:crypto'
import http from 'node:http'

const b64 = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url')
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex')
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export async function startConnect() {
  const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
  const jwk = { ...rsa.publicKey.export({ format: 'jwk' }), kid: 'stand-in', use: 'sig', alg: 'RS256' }
  /** Another key nobody vouches for: what a token forged by the service itself would be signed with. */
  const forger = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })

  /** By the computer's public key. */
  const registrations = new Map()
  const computers = new Map()
  /** Keys the service no longer takes, with why. */
  const retired = new Map()
  /** The sign-ins at the identity provider that wait to be exchanged, and the refresh tokens given. */
  const codes = new Map()
  const refreshes = new Map()
  const service = {
    address: '',
    issuer: '',
    audience: 'https://connect.test/api',
    appClientId: 'app-client',
    webClientId: 'web-client',
    /** Every call a computer made, as `METHOD path`, in order. */
    calls: [],
    /** Calls refused, with why. */
    refused: [],
    /** The account the identity provider's sign-in page signs in, for a device that opens it. */
    account: { sub: 'auth0|juan', email: 'juan@martinez.example' },
    /** How many access tokens were given for a refresh token. */
    refreshed: 0,
    /** How many answers to commands are lost before one arrives. */
    loseAnswers: 0,
    /** How many times the identity provider says it is asked too much before it answers again. */
    busy: 0,
    registrations,
    computers,

    /** A token as the identity provider signs it; `forged`, as someone without its key would. */
    token({ sub, email, aud, expiresIn = 600, forged = false, ...more }) {
      const now = Math.floor(Date.now() / 1000)
      const head = b64({ alg: 'RS256', typ: 'JWT', kid: jwk.kid })
      const body = b64({ iss: service.issuer, sub, aud, iat: now, exp: now + expiresIn, ...(email ? { email, email_verified: true } : {}), ...more })
      return `${head}.${body}.${crypto.sign('RSA-SHA256', Buffer.from(`${head}.${body}`), (forged ? forger : rsa).privateKey).toString('base64url')}`
    },
    accessToken: (account = service.account, more = {}) => service.token({ sub: account.sub, aud: [service.audience, `${service.issuer}userinfo`], ...more }),
    /** The ID token of a sign-in in the apps: for the apps' own client, naming the key of the device it was made on (`nonce`). */
    idToken: (account = service.account, nonce, more = {}) => service.token({ sub: account.sub, email: account.email, aud: service.appClientId, ...(nonce ? { nonce } : {}), ...more }),

    /** The admin types a code on the web page, signed in as `account`. */
    approve(code, account = service.account, { group = { id: 'grp_1', name: 'Casa Martinez' }, idToken } = {}) {
      const found = [...registrations.entries()].find(([, r]) => r.code === code && r.state === 'waiting')
      if (!found) throw new Error(`No code ${code} waits to be typed`)
      const [key, registration] = found
      const computer = { id: `cmp_${crypto.randomBytes(4).toString('hex')}`, name: registration.info.name, key, group, report: null, commands: [], answers: [], pending: true }
      computers.set(key, computer)
      Object.assign(registration, { state: 'approved', computer, approvedBy: { email: account.email, idToken: idToken ?? service.token({ sub: account.sub, email: account.email, aud: service.webClientId }) } })
      return computer
    },
    refuse(code) {
      const found = [...registrations.values()].find((r) => r.code === code)
      if (found) found.state = 'refused'
    },
    /** Asks a computer for something: it is handed to it with its next report. With `id`, the same command is asked again. */
    ask(computer, command, id = `cmd_${crypto.randomBytes(4).toString('hex')}`) {
      computer.commands.push({ id, ...command })
      computer.pending = true
      return id
    },
    /** An admin forgets a computer, or another takes its place. */
    retire(computer, why = 'forgotten') {
      computers.delete(computer.key)
      retired.set(computer.key, why)
    },
    close: () => new Promise((resolve) => (server.closeAllConnections(), server.close(resolve))),
  }

  const read = async (req) => {
    let text = ''
    for await (const chunk of req) text += chunk
    return text
  }

  /** The computer a call is from, once its signature is right. Sends the refusal itself otherwise. */
  function signedBy(req, url, text, problem) {
    const given = /^OpenKumi-Computer ([\w-]{43})\.(\d+)\.([\w-]+)$/.exec(req.headers.authorization ?? '')
    if (!given) return problem(401, 'unsigned', 'The call is not signed.')
    const [, key, ts, signature] = given
    if (Math.abs(Date.now() - Number(ts)) > 5 * 60_000) return problem(401, 'stale', 'The time of the call is off.')
    const lines = ['openkumi-connect:v1', req.method, url.pathname + url.search, ts, sha256(text)].join('\n')
    let right = false
    try {
      right = crypto.verify(null, Buffer.from(lines), crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: key }, format: 'jwk' }), Buffer.from(signature, 'base64url'))
    } catch {
      // Not a key.
    }
    if (!right) return problem(401, 'bad-signature', 'The signature is wrong.')
    return key
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, service.address)
    const text = await read(req)
    const json = (status, body) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(body === undefined ? '' : JSON.stringify(body))
    const problem = (status, error, message) => (service.refused.push(`${req.method} ${url.pathname} ${error}`), json(status, { error, message }), null)
    const route = `${req.method} ${url.pathname}`

    if (route === 'GET /.well-known/openkumi-connect') {
      return json(200, { version: 1, web: service.address, poll: service.poll ?? 5, auth: { issuer: service.issuer, audience: service.audience, appClientId: service.appClientId, webClientId: service.webClientId } })
    }

    // ---- the identity provider
    if (route === 'GET /issuer/.well-known/openid-configuration') {
      return json(200, { issuer: service.issuer, authorization_endpoint: `${service.issuer}authorize`, token_endpoint: `${service.issuer}token`, jwks_uri: `${service.issuer}jwks` })
    }
    if (route === 'GET /issuer/jwks') return json(200, { keys: [jwk] })
    // The sign-in page: it signs in `account` at once and sends the browser back, as the real one does after the person has typed their password.
    if (route === 'GET /issuer/authorize') {
      const q = url.searchParams
      if (q.get('response_type') !== 'code' || q.get('client_id') !== service.appClientId || q.get('code_challenge_method') !== 'S256' || !q.get('code_challenge') || q.get('audience') !== service.audience) return json(400, { error: 'invalid_request' })
      const code = crypto.randomBytes(12).toString('hex')
      codes.set(code, { challenge: q.get('code_challenge'), redirect: q.get('redirect_uri'), account: service.account, nonce: q.get('nonce'), offline: (q.get('scope') ?? '').split(' ').includes('offline_access') })
      const back = new URL(q.get('redirect_uri'))
      back.searchParams.set('code', code)
      back.searchParams.set('state', q.get('state') ?? '')
      return res.writeHead(302, { Location: back.href }).end()
    }
    if (route === 'POST /issuer/token') {
      // Asked too much at once: not a no to the sign-in, and the same question is taken a moment later.
      if (service.busy > 0) return (service.busy--, json(429, { error: 'too_many_requests' }))
      const q = new URLSearchParams(text)
      // The ID token of a sign-in names the device's key, as it was asked to. The one given for a renewal does not: a provider may leave that out, so the apps are tried against one that does.
      const tokens = (account, refresh, nonce) => json(200, { access_token: service.accessToken(account), id_token: service.idToken(account, nonce, { expiresIn: service.idLife ?? 36_000 }), token_type: 'Bearer', expires_in: 600, ...(refresh ? { refresh_token: refresh } : {}) })
      if (q.get('grant_type') === 'authorization_code') {
        const found = codes.get(q.get('code'))
        codes.delete(q.get('code'))
        const right = found && found.redirect === q.get('redirect_uri') && q.get('client_id') === service.appClientId && crypto.createHash('sha256').update(q.get('code_verifier') ?? '').digest('base64url') === found.challenge
        if (!right) return json(400, { error: 'invalid_grant' })
        const refresh = found.offline ? crypto.randomBytes(12).toString('hex') : null
        if (refresh) refreshes.set(refresh, found.account)
        return tokens(found.account, refresh, found.nonce)
      }
      if (q.get('grant_type') === 'refresh_token') {
        const account = refreshes.get(q.get('refresh_token'))
        if (!account || q.get('client_id') !== service.appClientId) return json(400, { error: 'invalid_grant' })
        service.refreshed++
        return tokens(account, null, null)
      }
      return json(400, { error: 'unsupported_grant_type' })
    }

    // ---- a device asking where its bots are
    if (route === 'GET /api/device/environments') {
      const token = (req.headers.authorization ?? '').replace(/^Bearer /, '')
      const [head, body, signature] = token.split('.')
      let claims = null
      try {
        if (crypto.verify('RSA-SHA256', Buffer.from(`${head}.${body}`), rsa.publicKey, Buffer.from(signature, 'base64url'))) claims = JSON.parse(Buffer.from(body, 'base64url').toString())
      } catch {
        // Not a token.
      }
      if (!claims || claims.exp < Date.now() / 1000 || ![claims.aud].flat().includes(service.audience)) return problem(401, 'bad-token', 'The token does not check out.')
      const environments = [...computers.values()].flatMap((computer) =>
        (computer.report?.people ?? [])
          .filter((p) => p.state === 'active' && p.account?.sub === claims.sub)
          .map((p) => ({ computer: { id: computer.id, name: computer.name, key: computer.key }, group: computer.group, person: { name: p.name, display: p.display, port: p.port }, addresses: service.addresses ?? computer.report.addresses })),
      )
      return json(200, { environments })
    }

    // ---- a computer
    if (!url.pathname.startsWith('/api/computer')) return json(404, { error: 'not-found' })
    const key = signedBy(req, url, text, problem)
    if (!key) return
    service.calls.push(route)
    const body = text ? JSON.parse(text) : {}
    if (retired.has(key)) return problem(410, retired.get(key), 'This key is no longer taken.')

    if (route === 'POST /api/computer/registration') {
      if (computers.has(key)) return problem(409, 'already-registered', 'This key already belongs to a computer.')
      const code = Array.from(crypto.randomBytes(12), (byte) => LETTERS[byte % LETTERS.length]).join('').match(/.{4}/g).join('-')
      registrations.set(key, { code, state: 'waiting', expiresAt: Date.now() + (service.codeLife ?? 10 * 60_000), info: body })
      return json(201, { code, expiresAt: registrations.get(key).expiresAt })
    }
    if (route === 'GET /api/computer/registration') {
      const found = registrations.get(key)
      if (!found) return problem(404, 'no-registration', 'This key never asked.')
      if (found.state === 'approved') return json(200, { state: 'approved', computer: { id: found.computer.id, name: found.computer.name }, group: found.computer.group, approvedBy: found.approvedBy })
      if (found.state === 'refused') return json(200, { state: 'refused' })
      return json(200, found.expiresAt > Date.now() ? { state: 'waiting', expiresAt: found.expiresAt } : { state: 'expired' })
    }
    const computer = computers.get(key)
    if (!computer) return problem(401, 'unknown-computer', 'No computer has this key.')
    computer.seenAt = Date.now()
    if (route === 'GET /api/computer/poll') return json(200, { pending: computer.pending })
    if (route === 'POST /api/computer/report') {
      computer.report = body
      computer.reports = (computer.reports ?? 0) + 1
      computer.pending = false
      return json(200, { computer: { id: computer.id, name: computer.name }, group: computer.group, commands: computer.commands })
    }
    const answered = /^POST \/api\/computer\/commands\/([\w-]+)$/.exec(route)
    if (answered) {
      // An answer that never arrives: the command goes on being asked.
      if (service.loseAnswers > 0) return (service.loseAnswers--, json(503, { error: 'failed', message: 'The answer was lost.' }))
      const command = computer.commands.find((c) => c.id === answered[1])
      computer.commands = computer.commands.filter((c) => c.id !== answered[1])
      computer.answers.push({ id: answered[1], kind: command?.kind, ...body })
      return json(200, {})
    }
    if (route === 'DELETE /api/computer') {
      computers.delete(key)
      registrations.delete(key)
      service.left = (service.left ?? 0) + 1
      return res.writeHead(204).end()
    }
    return json(404, { error: 'not-found' })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  service.address = `http://127.0.0.1:${server.address().port}`
  service.issuer = `${service.address}/issuer/`
  return service
}
