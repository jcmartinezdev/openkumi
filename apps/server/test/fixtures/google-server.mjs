// A stand-in for Google, for tests: the part of its sign-in that gives out keys, and its servers for
// Gmail and Calendar, each keeping a small mailbox and a calendar in memory. It behaves as the real
// ones were seen to (see the notes in apps/server/src/google/call.ts):
//  - a call's headers have to repeat what its body says, or it is refused;
//  - before it answers with mail or events that someone else sent or made, sends a mail to someone
//    else, or deletes anything, it asks: the call comes back as a question, and is made again with
//    one of its choices and what it gave to answer with, which holds for that same call only;
//  - a caller that does not say it can show questions is not refused: what would have been asked
//    about is left out of the answer.
import crypto from 'node:crypto'
import http from 'node:http'

const REVISION = '2026-07-28'
const VERSION = 'io.modelcontextprotocol/protocolVersion'
const CAN = 'io.modelcontextprotocol/clientCapabilities'

const jwt = (claims) => `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x`

/**
 * Starts it. `account` is who signs in; `client` the app it gives keys to. What it keeps is there to
 * read and to change: `mail` (threads), `events`, `calendars`, `allowed` (what was told to always be
 * allowed), `calls` (every tool call, with how it ended), `revoked` (it takes the sign-in no more),
 * and `grant` (what a sign-in is allowed, when not everything asked for).
 */
export async function startGoogle({ account = 'owner@gmail.com', client = { id: 'test-client', secret: 'test-secret' } } = {}) {
  const state = {
    account,
    /** The keys given out, and what renews them. */
    keys: new Set(),
    refresh: new Set(),
    revoked: false,
    /** The scopes a sign-in is given; null for all that were asked for at the token endpoint (the test says which). */
    grant: null,
    asked: [],
    calls: [],
    /** Tools always allowed, recipients always allowed, organisers always allowed. */
    allowed: { tools: new Set(), people: new Set(), owners: new Set() },
    /** How many answers to come are too late: the question has lapsed, and is asked anew. */
    lapsed: 0,
    /** It offers no "once" for reading: only an "always", or a refusal. */
    noOnce: false,
    /** A tool whose calls it sits on until told to go on (`{ tool, until }`), and whether one is waiting there now. */
    hold: null,
    holding: false,
    questions: new Map(),
    labels: [
      ...['INBOX', 'SENT', 'DRAFT', 'STARRED', 'IMPORTANT', 'UNREAD', 'CHAT', 'SPAM', 'TRASH', 'CATEGORY_PERSONAL', 'CATEGORY_UPDATES', 'CATEGORY_PROMOTIONS', 'CATEGORY_SOCIAL', 'CATEGORY_FORUMS'].map((id) => ({ labelId: id, name: id, labelType: 'SYSTEM' })),
      { labelId: 'Label_1', name: 'Receipts', labelType: 'USER' },
    ],
    mail: [],
    drafts: [],
    sent: [],
    calendars: [],
    events: [],
  }

  const text = (value) => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }], ...(typeof value === 'string' ? {} : { structuredContent: value }), resultType: 'complete' })
  const failed = (message) => ({ content: [{ type: 'text', text: message }], isError: true, resultType: 'complete' })

  /** Whether a mail came from someone else. */
  const outside = (m) => m.sender !== state.account
  const question = (tool, args, title, message, options) => {
    const id = `elicitations/${crypto.randomUUID()}`
    const binding = crypto.createHash('sha256').update(JSON.stringify([tool, args])).digest('hex')
    state.questions.set(id, { tool, binding, options: options.map(([value]) => value) })
    return {
      content: [],
      resultType: 'input_required',
      requestState: JSON.stringify({ elicitationId: id, requestBinding: binding }),
      inputRequests: {
        approval_choice: {
          method: 'elicitation/create',
          params: { mode: 'form', message, requestedSchema: { type: 'object', required: ['approval_choice'], properties: { approval_choice: { type: 'string', title, enum: options.map(([value]) => value), enumNames: options.map(([, name]) => name) } } } },
        },
      },
    }
  }
  const ONCE = ['ALLOW_ONCE', 'Allow once']
  const TOOL = ['ALLOW_TOOL_ALWAYS', 'Always allow this tool']
  const NO = ['DENY_ONCE', "Don't allow"]

  /** The choice a call was made again with, when it was, and it is the call that was asked about; 'new' when it is a first call. */
  function choiceOf(tool, args, params) {
    if (!params.requestState) return 'new'
    let given
    try {
      given = JSON.parse(params.requestState)
    } catch {
      return 'bad'
    }
    const asked = state.questions.get(given.elicitationId)
    const binding = crypto.createHash('sha256').update(JSON.stringify([tool, args])).digest('hex')
    const answer = params.inputResponses?.approval_choice
    if (!asked || asked.tool !== tool || asked.binding !== binding || given.requestBinding !== binding) return 'bad'
    state.questions.delete(given.elicitationId)
    if (state.lapsed > 0) {
      state.lapsed--
      return 'new'
    }
    if (answer?.action !== 'accept') return 'DENY_ONCE'
    return asked.options.includes(answer.content?.approval_choice) ? answer.content.approval_choice : 'bad'
  }

  /**
   * What a tool does. `can` says whether the caller can show a question; `choice` is 'new' for a
   * first call, or the choice it was made again with.
   */
  const gmail = {
    list_labels: () => text({ labels: state.labels }),
    search_threads(args, can, choice) {
      const words = String(args.query ?? '')
      let found = state.mail.filter((t) => !t.messages.every((m) => m.labelIds.includes('TRASH') || m.labelIds.includes('SPAM')))
      for (const [, category] of words.matchAll(/-category:(\w+)/g)) found = found.filter((t) => !t.messages.some((m) => m.labelIds.includes(`CATEGORY_${category.toUpperCase()}`)))
      const wanted = /subject:\(([^)]*)\)/.exec(words)?.[1]
      if (wanted) found = found.filter((t) => t.messages.some((m) => m.subject.toLowerCase().includes(wanted.toLowerCase())))
      if (/\bin:inbox\b/.test(words)) found = found.filter((t) => t.messages.some((m) => m.labelIds.includes('INBOX')))
      // A label of the owner's own, by its name written without spaces.
      for (const [, name] of words.matchAll(/(?:^| )label:(\S+)/g)) {
        const label = state.labels.find((l) => l.labelType === 'USER' && l.name.toLowerCase().replace(/ +/g, '-') === name)
        found = found.filter((t) => label && t.messages.some((m) => m.labelIds.includes(label.labelId)))
      }
      const others = found.filter((t) => t.messages.some(outside))
      const shape = (t) => ({ id: t.id, messageCount: t.messages.length, messages: [t.messages.at(-1)].map(({ plaintextBody, ...m }) => m) })
      if (others.length && !state.allowed.tools.has('search_threads') && choice !== 'ALLOW_ONCE' && choice !== 'ALLOW_TOOL_ALWAYS') {
        if (!can) return text({ threads: found.filter((t) => !others.includes(t)).map(shape), omittedContent: { omittedReasonCounts: [{ omittedCount: others.length, reason: 'DATA_PROTECTION_POLICY' }] }, resultCountEstimate: String(found.length) })
        return question('search_threads', args, 'Allow this app to use search_threads?', `To answer your request, this agent needs permission to read **${others.length} external items**: ${others.map((t) => `**"${t.messages.at(-1).subject}"**`).join(', ')}. Do you want to allow this?`, state.noOnce ? [TOOL, NO] : [ONCE, TOOL, NO])
      }
      if (choice === 'ALLOW_TOOL_ALWAYS') state.allowed.tools.add('search_threads')
      return text({ threads: found.slice(0, args.pageSize ?? 20).map(shape), resultCountEstimate: String(found.length) })
    },
    get_thread(args, can, choice) {
      const thread = state.mail.find((t) => t.id === args.threadId)
      if (!thread) return failed('Requested entity was not found.')
      if (thread.messages.some(outside) && !state.allowed.tools.has('get_thread') && choice !== 'ALLOW_ONCE' && choice !== 'ALLOW_TOOL_ALWAYS') {
        if (!can) return text({ id: thread.id, messages: [] })
        return question('get_thread', args, 'Allow this app to use get_thread?', `To answer your request, this agent needs permission to read **1 external item**: **"${thread.messages.at(-1).subject}"**. Do you want to allow this?`, [ONCE, TOOL, NO])
      }
      if (choice === 'ALLOW_TOOL_ALWAYS') state.allowed.tools.add('get_thread')
      return text({ id: thread.id, messageCount: thread.messages.length, messages: thread.messages })
    },
    create_draft(args) {
      state.drafts.push(args)
      return text({ id: `draft-${state.drafts.length}`, threadId: `t-draft-${state.drafts.length}`, subject: args.subject })
    },
    send_message(args, can, choice) {
      const people = [...(args.to ?? []), ...(args.cc ?? []), ...(args.bcc ?? [])]
      const strangers = people.filter((a) => a !== state.account && !state.allowed.people.has(a))
      if (strangers.length && !state.allowed.tools.has('send_message') && !['ALLOW_ONCE', 'ALLOW_AUDIENCE_ALWAYS', 'ALLOW_TOOL_ALWAYS'].includes(choice)) {
        if (!can) return { error: { code: -32021, message: 'MissingRequiredClientCapability' } }
        return question('send_message', args, 'Allow this app to use send_message for this recipient?', `To: ${people.join(', ')}  \n\nSubject: ${args.subject}  \n\nBody:  \n${args.body}`, [ONCE, ['ALLOW_AUDIENCE_ALWAYS', 'Always allow for this recipient'], TOOL, NO])
      }
      if (choice === 'ALLOW_AUDIENCE_ALWAYS') for (const a of people) state.allowed.people.add(a)
      if (choice === 'ALLOW_TOOL_ALWAYS') state.allowed.tools.add('send_message')
      state.sent.push(args)
      return text({ id: `sent-${state.sent.length}`, threadId: args.replyThreadId ?? `t-sent-${state.sent.length}`, subject: args.subject, toRecipients: args.to })
    },
    label_thread(args) {
      const thread = state.mail.find((t) => t.id === args.threadId)
      if (!thread) return failed('Requested entity was not found.')
      for (const m of thread.messages) m.labelIds = [...new Set([...m.labelIds, ...args.labelIds])]
      return text({})
    },
    unlabel_thread(args) {
      const thread = state.mail.find((t) => t.id === args.threadId)
      if (!thread) return failed('Requested entity was not found.')
      for (const m of thread.messages) m.labelIds = m.labelIds.filter((l) => !args.labelIds.includes(l))
      return text({})
    },
    mark_thread_spam(args) {
      const thread = state.mail.find((t) => t.id === args.threadId)
      if (!thread) return failed('Requested entity was not found.')
      for (const m of thread.messages) m.labelIds = [...m.labelIds.filter((l) => l !== 'INBOX'), 'SPAM']
      return text({})
    },
    trash_thread(args, can, choice) {
      const thread = state.mail.find((t) => t.id === args.threadId)
      if (!thread) return failed('Requested entity was not found.')
      // Asked about every time; there is no "always" for it.
      if (choice !== 'ALLOW_ONCE') {
        if (!can) return { error: { code: -32021, message: 'MissingRequiredClientCapability' } }
        return question('trash_thread', args, 'Allow this app to use trash_thread?', `**From:** ${thread.messages.at(-1).sender}  \n**Subject:** ${thread.messages.at(-1).subject}`, [ONCE, NO])
      }
      for (const m of thread.messages) m.labelIds = [...m.labelIds.filter((l) => l !== 'INBOX'), 'TRASH']
      return text({})
    },
  }

  const mine = (e) => !e.organizer || e.organizer.self
  const calendar = {
    list_calendars: () => text({ calendars: state.calendars.map(({ id, summary }) => ({ id, summary, timeZone: 'Europe/Berlin' })) }),
    list_events(args, can, choice) {
      const id = args.calendarId ?? state.calendars[0]?.id
      const cal = state.calendars.find((c) => c.id === id)
      if (!cal) return failed('Requested entity was not found.')
      const from = args.startTime ? new Date(args.startTime).getTime() : 0
      const to = args.endTime ? new Date(args.endTime).getTime() : Infinity
      const at = (e) => new Date(e.start.dateTime ?? `${e.start.date}T00:00:00Z`).getTime()
      const found = state.events.filter((e) => e.calendar === id && at(e) >= from && at(e) <= to)
      const others = found.filter((e) => !mine(e) && !state.allowed.owners.has(e.organizer.email))
      const shape = ({ calendar: _, ...e }) => e
      if (others.length && !state.allowed.tools.has('list_events') && !['ALLOW_ONCE', 'ALLOW_OWNER_ALWAYS', 'ALLOW_TOOL_ALWAYS'].includes(choice)) {
        if (!can) return text({ accessRole: cal.accessRole, summary: cal.summary, events: found.filter((e) => !others.includes(e)).map(shape) })
        return question('list_events', args, 'Allow this app to use list_events?', `To answer your request, this agent needs permission to read **${others.length} external items** from **${others[0].organizer.email}**: ${others.map((e) => `**"${e.summary}"**`).join(', ')}. Do you want to allow this?`, [ONCE, ['ALLOW_OWNER_ALWAYS', 'Always allow for this owner'], TOOL, NO])
      }
      if (choice === 'ALLOW_TOOL_ALWAYS') state.allowed.tools.add('list_events')
      if (choice === 'ALLOW_OWNER_ALWAYS') for (const e of others) state.allowed.owners.add(e.organizer.email)
      return text({ accessRole: cal.accessRole, summary: cal.summary, events: found.map(shape) })
    },
    get_event(args, can, choice) {
      const event = state.events.find((e) => e.id === args.eventId && e.calendar === (args.calendarId ?? state.calendars[0]?.id))
      if (!event) return failed('Requested entity was not found.')
      const { calendar: _, ...rest } = event
      // An event someone else made is theirs to have read, as in a list.
      if (!mine(event) && !state.allowed.owners.has(event.organizer.email) && !state.allowed.tools.has('get_event') && choice !== 'ALLOW_ONCE' && choice !== 'ALLOW_TOOL_ALWAYS') {
        if (!can) return failed('Requested entity was not found.')
        return question('get_event', args, 'Allow this app to use get_event?', `To answer your request, this agent needs permission to read **1 external item** from **${event.organizer.email}**: **"${event.summary}"**. Do you want to allow this?`, [ONCE, TOOL, NO])
      }
      if (choice === 'ALLOW_TOOL_ALWAYS') state.allowed.tools.add('get_event')
      return text(rest)
    },
    create_event(args) {
      // A number of its own each: one made after another was deleted is not taken for an older one.
      const id = `made${(state.made = (state.made ?? 0) + 1)}`
      const moment = (t) => (args.allDay ? { date: t.slice(0, 10) } : { dateTime: new Date(t).toISOString() })
      const event = { id, calendar: args.calendarId, summary: args.summary, description: args.description, location: args.location, start: moment(args.startTime), end: moment(args.endTime), attendees: args.attendees, organizer: { email: state.account, self: true }, overrideReminders: args.overrideReminders, updated: new Date().toISOString(), status: 'confirmed', said: { startTime: args.startTime, endTime: args.endTime, timeZone: args.timeZone } }
      state.events.push(event)
      const { calendar: _, said: __, ...rest } = event
      return text(rest)
    },
    update_event(args) {
      const event = state.events.find((e) => e.id === args.eventId && e.calendar === args.calendarId)
      if (!event) return failed('Requested entity was not found.')
      if (args.summary !== undefined) event.summary = args.summary
      if (args.location !== undefined) event.location = args.location
      if (args.description !== undefined) event.description = args.description
      if (args.startTime) event.start = args.allDay ? { date: args.startTime.slice(0, 10) } : { dateTime: new Date(args.startTime).toISOString() }
      if (args.endTime) event.end = args.allDay ? { date: args.endTime.slice(0, 10) } : { dateTime: new Date(args.endTime).toISOString() }
      if (args.addedAttendees) event.attendees = [...(event.attendees ?? []), ...args.addedAttendees]
      event.updated = new Date(Date.now() + 1000).toISOString()
      const { calendar: _, ...rest } = event
      return text(rest)
    },
    delete_event(args, can, choice) {
      const event = state.events.find((e) => e.id === args.eventId && e.calendar === args.calendarId)
      if (!event) return failed('Requested entity was not found.')
      if (choice !== 'ALLOW_ONCE') {
        if (!can) return { error: { code: -32021, message: 'MissingRequiredClientCapability' } }
        return question('delete_event', args, 'Allow this app to use delete_event?', `Deleting this event.\n\n**${event.summary}**`, [ONCE, NO])
      }
      state.events = state.events.filter((e) => e !== event)
      return text({})
    },
    respond_to_event(args) {
      const event = state.events.find((e) => e.id === args.eventId && e.calendar === args.calendarId)
      if (!event) return failed('Requested entity was not found.')
      event.answered = { status: args.responseStatus, comment: args.responseComment }
      return text({})
    },
  }
  const servers = { gmailmcp: gmail, calendarmcp: calendar }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://google.test')
    let raw = ''
    for await (const chunk of req) raw += chunk
    const send = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))

    if (req.method === 'POST' && url.pathname === '/token') {
      const form = new URLSearchParams(raw)
      state.asked.push(Object.fromEntries(form))
      if (form.get('client_id') !== client.id || form.get('client_secret') !== client.secret) return send(401, { error: 'invalid_client', error_description: 'The provided client secret is invalid.' })
      const key = () => {
        const token = `key-${crypto.randomUUID()}`
        state.keys.add(token)
        return token
      }
      if (form.get('grant_type') === 'authorization_code') {
        const [, scopes] = /^good:(.*)$/.exec(form.get('code') ?? '') ?? []
        if (scopes === undefined || !form.get('code_verifier') || !/^http:\/\/127\.0\.0\.1:\d+\/$/.test(form.get('redirect_uri') ?? '')) return send(400, { error: 'invalid_grant', error_description: 'Bad Request' })
        const refresh = `renew-${crypto.randomUUID()}`
        state.refresh.add(refresh)
        return send(200, { access_token: key(), refresh_token: refresh, expires_in: 3600, scope: (state.grant ?? scopes.split(' ')).join(' '), id_token: jwt({ email: state.account }), token_type: 'Bearer' })
      }
      if (form.get('grant_type') === 'refresh_token') {
        if (state.revoked || !state.refresh.has(form.get('refresh_token'))) return send(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' })
        return send(200, { access_token: key(), expires_in: 3600, token_type: 'Bearer' })
      }
      return send(400, { error: 'unsupported_grant_type' })
    }

    const [, name, rest] = /^\/(\w+)(\/mcp\/v1)$/.exec(url.pathname) ?? []
    const tools = servers[name]
    if (req.method !== 'POST' || !tools || !rest) return send(404, { error: 'not found' })
    const body = JSON.parse(raw)
    const reply = (result) => send(result.error ? 200 : 200, result.error ? { jsonrpc: '2.0', id: body.id, error: result.error } : { jsonrpc: '2.0', id: body.id, result })
    const params = body.params ?? {}
    const meta = params._meta ?? {}
    // The headers repeat what the body says.
    if (req.headers['mcp-protocol-version'] !== meta[VERSION] || meta[VERSION] !== REVISION || req.headers['mcp-method'] !== body.method || req.headers['mcp-name'] !== params.name)
      return send(400, { jsonrpc: '2.0', id: body.id, error: { code: -32020, message: 'Header mismatch' } })
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]
    if (state.revoked || !state.keys.has(token)) return send(401, { jsonrpc: '2.0', id: body.id, result: failed('Request is missing required authentication credential.') })
    const tool = tools[params.name]
    if (body.method !== 'tools/call' || !tool) return reply({ error: { code: -32602, message: `Unknown tool ${params.name}` } })
    if (state.hold?.tool === params.name) {
      state.holding = true
      await state.hold.until
      state.holding = false
    }
    const can = !!meta[CAN]?.elicitation
    const choice = choiceOf(params.name, params.arguments ?? {}, params)
    if (choice === 'bad') return reply(failed('The approval does not belong to this request.'))
    if (choice === 'DENY_ONCE') {
      state.calls.push({ server: name, tool: params.name, args: params.arguments, can, choice, ended: 'denied' })
      return reply(failed('Action canceled. The user declined the confirmation request.'))
    }
    const result = tool(params.arguments ?? {}, can, choice)
    state.calls.push({ server: name, tool: params.name, args: params.arguments, can, choice, ended: result.error ? 'refused' : result.resultType === 'input_required' ? 'asked' : result.isError ? 'failed' : 'done' })
    reply(result)
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    client,
    state,
    close: () => new Promise((done) => server.close(done)),
  }
}
