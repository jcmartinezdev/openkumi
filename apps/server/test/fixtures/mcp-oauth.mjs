// A minimal MCP server over HTTP that requires an OAuth sign-in, with its own tiny authorization
// server, for the tests. The "sign-in page" approves at once and redirects back with a code.
// With `openList`, anyone can connect and list the tools, but using one needs an account.
// With `webReturnsOnly`, it refuses to register a client with any way back that is not https or
// http on this computer, as T3 Code does. `seen.refuse` makes every account stop working.
// With `indieAuth`, it has nowhere to register, as Home Assistant has not: a client says who it is
// with a web address, and is sent back only to an address on that same host and port. `paths` are
// where the MCP server is, in place of /mcp.
// Keeping a sign-in alive: `seen.stale` holds access the service no longer takes (it ran out), and
// `expire()` puts all access given out so far there. With `rotate`, each refresh token works once,
// as Typefully's and Todoist's may: one used again ends the whole sign-in, as such services do when
// they see one reused. With `inBand`, anyone may connect and list the tools, and a call with access
// the service does not take is turned down inside its answer, as Homey does, not with a 401.
// `seen.tokenFails` makes that many renewals
// fail, with a 502 from something in front of the service or with `seen.tokenFailure` ({ status,
// body }), and `seen.tokenDelay` slows each token request down. With `seen.noRefresh`, access is
// given without a refresh token. A call with `{ slow: true }` that is turned down with a 401 is
// answered late.
// With `sessions`, whoever connects is given a session (Mcp-Session-Id), which every request after
// that has to carry. `seen.sessions` has them in the order they were given, and `seen.forget()`
// makes the server know none of them any more, as one does that was started again. A request with a
// session it does not know is answered with `seen.unknown(id)` ({ status, body }), at first as T3
// Code answers it. `seen.handshakes` has the session each `initialize` came with, `seen.noSession`
// fails those, and `seen.asked` has the arguments of every call. A test holds calls back with
// `seen.arriving(args)`, and has them answered with `seen.answer` ({ status, body(id) }). A call
// with `{ keep: true }` is answered on the session it came with, though it is forgotten meanwhile.
// `seen.starting()` holds back an `initialize`, and `seen.listing()` the answer to a `tools/list`,
// which is given as the session stood when it was asked for. `seen.changed()` tells everyone
// connected that the tools changed, on the stream each of them keeps open.
import crypto from 'node:crypto'
import http from 'node:http'

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

export async function startOAuthServer({ openList = false, webReturnsOnly = false, indieAuth = false, paths = ['/mcp'], port = 0, rotate = false, inBand = false, sessions = false } = {}) {
  const seen = { registered: 0, tokens: 0, authorize: null, refuse: false, redirectUris: null, calls: [], refreshes: 0, stale: new Set(), tokenFails: 0, tokenFailure: null, tokenDelay: 0, turnedDown: 0, refreshToken: null, sessions: [], handshakes: [], noSession: false, asked: [], arriving: null, answer: null, starting: null, listing: null }
  seen.expire = () => {
    for (let n = 1; n <= seen.tokens; n++) seen.stale.add(`token-${n}`)
  }
  const known = new Set()
  seen.forget = () => known.clear()
  const streams = new Set()
  seen.changed = () => {
    for (const stream of streams) stream.write(`data: ${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' })}\n\n`)
  }
  seen.unknown = () => ({ status: 404, body: { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Unknown or expired MCP-Session-Id; send initialize without an MCP-Session-Id header to start a new session' } } })
  /** The codes given out, with the address each was sent back to: a code is exchanged only with that same address. */
  const codes = new Map()
  const server = http.createServer(async (req, res) => {
    const base = `http://127.0.0.1:${server.address().port}`
    const url = new URL(req.url, base)
    const json = (status, body, headers = {}) => {
      res.writeHead(status, { 'Content-Type': 'application/json', ...headers })
      res.end(JSON.stringify(body))
    }
    let raw = ''
    for await (const chunk of req) raw += chunk

    if (url.pathname === '/redirect') {
      res.writeHead(302, { Location: url.searchParams.get('to') })
      return res.end()
    }
    if (url.pathname.startsWith('/.well-known/oauth-protected-resource')) {
      return json(200, { resource: indieAuth ? base : `${base}/mcp`, authorization_servers: [base], scopes_supported: ['read', 'write', 'admin'] })
    }
    if (url.pathname.startsWith('/.well-known/oauth-authorization-server')) {
      return json(200, {
        issuer: base,
        authorization_endpoint: `${base}/authorize`,
        token_endpoint: `${base}/token`,
        ...(indieAuth ? { client_id_metadata_document_supported: true } : { registration_endpoint: `${base}/register` }),
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['none'],
      })
    }
    if (url.pathname === '/register' && !indieAuth) {
      const asked = JSON.parse(raw)
      const web = (uri) => {
        const at = new URL(uri)
        return at.protocol === 'https:' || (at.protocol === 'http:' && LOOPBACK.has(at.hostname))
      }
      if (webReturnsOnly && !asked.redirect_uris.every(web)) {
        return json(400, { error: 'invalid_redirect_uri', error_description: 'Redirect URIs must be https, or http on localhost, 127.0.0.1 or [::1].' })
      }
      seen.registered++
      seen.redirectUris = asked.redirect_uris
      return json(201, { ...asked, client_id: `client-${seen.registered}` })
    }
    if (url.pathname === '/authorize') {
      // `seen.stall`: the sign-in page is shown and nobody signs in.
      if (seen.stall) {
        res.writeHead(200, { 'Content-Type': 'text/html' })
        return res.end('<p>Sign in</p>')
      }
      seen.authorize = Object.fromEntries(url.searchParams)
      const back = new URL(url.searchParams.get('redirect_uri'))
      if (indieAuth) {
        // Home Assistant's rule: the client id is a web address, and the way back has its scheme, host and port.
        const client = URL.canParse(url.searchParams.get('client_id') ?? '') ? new URL(url.searchParams.get('client_id')) : null
        if (!client || !/^https?:$/.test(client.protocol) || client.protocol !== back.protocol || client.host !== back.host) return json(400, { error: 'invalid client id or redirect uri' })
      }
      const code = `code-${codes.size + 1}`
      codes.set(code, { back: String(back), challenge: url.searchParams.get('code_challenge'), client: url.searchParams.get('client_id') })
      back.searchParams.set('code', code)
      back.searchParams.set('state', url.searchParams.get('state'))
      res.writeHead(302, { Location: String(back) })
      return res.end()
    }
    if (url.pathname === '/token') {
      const form = new URLSearchParams(raw)
      if (indieAuth && form.get('client_id') !== seen.authorize?.client_id) return json(400, { error: 'invalid_request' })
      // The code goes only to the client it was given out for, with the way back it was sent to and the verifier its challenge was made from (PKCE, S256).
      const given = codes.get(form.get('code'))
      const proves = (verifier) => !!verifier && crypto.createHash('sha256').update(verifier).digest('base64url') === given?.challenge
      if (form.get('grant_type') === 'authorization_code' && (given?.back !== form.get('redirect_uri') || given?.client !== form.get('client_id') || !proves(form.get('code_verifier')))) {
        return json(400, { error: 'invalid_grant' })
      }
      if (seen.tokenDelay) await new Promise((resolve) => setTimeout(resolve, seen.tokenDelay))
      if (seen.tokenFails > 0 && form.get('grant_type') === 'refresh_token') {
        seen.tokenFails--
        if (seen.tokenFailure) return json(seen.tokenFailure.status, seen.tokenFailure.body)
        res.writeHead(502, { 'Content-Type': 'text/html' })
        return res.end('<html><body>502 Bad Gateway</body></html>')
      }
      if (form.get('grant_type') === 'refresh_token') {
        seen.refreshes++
        if (rotate && form.get('refresh_token') !== seen.refreshToken) {
          seen.refreshToken = null
          seen.expire()
          return json(400, { error: 'invalid_grant', error_description: 'Refresh token reused.' })
        }
      }
      if (seen.refuse) return json(400, { error: 'invalid_grant' })
      seen.tokens++
      const refresh = rotate ? (seen.refreshToken = `refresh-${seen.tokens}`) : 'refresh'
      return json(200, { access_token: `token-${seen.tokens}`, token_type: 'Bearer', expires_in: 3600, ...(!seen.noRefresh && { refresh_token: refresh }) })
    }
    if (paths.includes(url.pathname)) {
      const token = (req.headers.authorization ?? '').replace(/^Bearer /, '')
      const signedIn = /^token-\d+$/.test(token) && !seen.refuse && !seen.stale.has(token)
      const msg = req.method === 'POST' ? JSON.parse(raw) : {}
      const reply = (result) => json(200, { jsonrpc: '2.0', id: msg.id, result })
      if (!signedIn && inBand && msg.method === 'tools/call') {
        seen.turnedDown++
        return reply({ content: [{ type: 'text', text: 'The vault rejected the credentials (401). Check the API key; for OAuth, run login again.' }], isError: true })
      }
      if (!signedIn && !inBand && (!openList || msg.method === 'tools/call')) {
        if (msg.params?.arguments?.slow) await new Promise((resolve) => setTimeout(resolve, 600))
        return json(401, { error: 'unauthorized' }, { 'WWW-Authenticate': `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource"` })
      }
      const session = req.headers['mcp-session-id']
      if (req.method === 'GET' && known.has(session)) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' })
        res.flushHeaders()
        streams.add(res)
        return res.on('close', () => streams.delete(res))
      }
      if (req.method !== 'POST') return json(405, { error: 'method not allowed' })
      if (msg.method === 'initialize') {
        seen.handshakes.push(session)
        await seen.starting?.()
        if (seen.noSession) return json(503, { error: 'starting' })
      }
      let taken = known.has(session)
      if (msg.method === 'tools/call') {
        const args = msg.params.arguments ?? {}
        seen.asked.push(args)
        await seen.arriving?.(args)
        // Told to close meanwhile, it takes no other request on this connection.
        if (!server.listening) res.setHeader('Connection', 'close')
        if (seen.answer) return json(seen.answer.status, seen.answer.body(msg.id))
        if (!args.keep) taken = known.has(session)
      }
      if (sessions && msg.method !== 'initialize' && !taken) {
        const { status, body } = seen.unknown(msg.id)
        return json(status, body)
      }
      if (msg.method === 'tools/list') await seen.listing?.()
      if (msg.id === undefined) {
        res.writeHead(202)
        return res.end()
      }
      if (msg.method === 'initialize') {
        if (sessions) {
          seen.sessions.push(`session-${seen.sessions.length + 1}`)
          known.add(seen.sessions.at(-1))
          res.setHeader('Mcp-Session-Id', seen.sessions.at(-1))
        }
        return reply({ protocolVersion: msg.params.protocolVersion, capabilities: { tools: { listChanged: sessions } }, serverInfo: { name: 'vault', version: '1.0.0' } })
      }
      if (msg.method === 'tools/list') {
        return reply({ tools: [{ name: 'whoami', description: 'Which account is signed in', inputSchema: { type: 'object', properties: {} } }] })
      }
      if (msg.method === 'tools/call') {
        seen.calls.push(url.pathname)
        return reply({ content: [{ type: 'text', text: `signed in with ${token}` }] })
      }
      return json(200, { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } })
    }
    json(404, { error: 'not found' })
  })
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
  return { url: `http://127.0.0.1:${server.address().port}${paths[0]}`, seen, close: () => new Promise((resolve) => server.close(resolve)) }
}
