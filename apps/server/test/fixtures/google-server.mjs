// A stand-in for Google, for tests: the part of its sign-in that gives out keys, its servers for
// Gmail and Calendar, each keeping a small mailbox and a calendar in memory, and Search Console's
// web API (not a server for agents: plain requests, at /searchconsole/), keeping a few sites, what
// was searched to find them, and their pages and sitemaps; and YouTube's web API (/youtube/ and
// /youtubeanalytics/), keeping a channel, its playlists, videos and comments, taking uploads in
// pieces at an upload address of their own, and processing what came. It behaves as the real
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
    /**
     * Organisers whose events Google keeps from assistants, as it does for a company whose rules say
     * so: a list of events that holds one is refused outright, with no question, whatever was allowed.
     */
    withheld: new Set(),
    /** Tools that fail, as when Google's side has trouble. */
    failing: new Set(),
    /** A tool whose next call finds the sign-in taken back, as when the owner does that while a bot is at work. */
    revokeOn: null,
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
    /** Search Console: the account's sites (as Google lists them), a row per day of what was searched for each, the first day whose figures are not final, pages inspected, sitemaps by site, every request made, and whether the next answer comes cut short. */
    sites: [],
    searches: [],
    incompleteFrom: null,
    inspections: {},
    sitemaps: {},
    rest: [],
    cutShort: false,
    /**
     * YouTube: the channel (none when `noChannel`), its playlists, videos and comment threads; uploads
     * under way by their address, and every request made. `quota` refuses the next uploads as over the
     * day's limit; `dropPieces` cuts off that many of the pieces sent; `polls` is how often a video is
     * looked at before it is processed; `noThumbnails` refuses a channel's own pictures; `hold` sits on
     * the pieces until told to go on.
     */
    youtube: {
      channel: { id: 'UCopenkumi', title: 'OpenKumi', customUrl: '@openkumi', subscriberCount: '12', videoCount: '3' },
      noChannel: false,
      playlists: [
        { id: 'PLtours', title: 'Tours' },
        { id: 'PLshorts', title: 'OpenKumi shorts' },
      ],
      videos: [],
      threads: [],
      sessions: new Map(),
      uploads: [],
      thumbnails: [],
      captions: [],
      playlistItems: [],
      replies: [],
      moderated: [],
      updates: [],
      requests: [],
      quota: 0,
      dropPieces: 0,
      throttle: 0,
      polls: 1,
      noThumbnails: false,
      hold: null,
      holding: false,
    },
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
      const said = (e) => [e.summary, e.description, e.location].some((v) => v?.toLowerCase().includes(args.fullText.toLowerCase()))
      const found = state.events.filter((e) => e.calendar === id && at(e) >= from && at(e) <= to && (!args.fullText || said(e)))
      if (found.some((e) => e.organizer && state.withheld.has(e.organizer.email))) return failed('Cannot complete request because one or more events are restricted by DLP or grounding policies.')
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
    /** Free times of the calendars named, at least `durationMinutes` long: five at most, as Google gives them. Whole-day events leave one free. */
    suggest_time(args) {
      const from = new Date(args.startTime).getTime()
      const to = new Date(args.endTime).getTime()
      const named = args.attendeeEmails ?? []
      const omitted = named.filter((a) => !state.calendars.some((c) => c.id === a))
      const busy = state.events
        .filter((e) => named.includes(e.calendar) && e.start.dateTime && e.status !== 'cancelled')
        .map((e) => [new Date(e.start.dateTime).getTime(), new Date(e.end.dateTime).getTime()])
        .filter(([start, end]) => end > from && start < to)
        .sort((a, b) => a[0] - b[0])
      const least = (args.durationMinutes ?? 30) * 60_000
      const free = []
      let at = from
      for (const [start, end] of busy) {
        if (start - at >= least) free.push([at, start])
        at = Math.max(at, end)
      }
      if (to - at >= least) free.push([at, to])
      const iso = (ms) => new Date(ms).toISOString()
      return text({ timeSlots: free.slice(0, 5).map(([start, end]) => ({ startTime: iso(start), endTime: iso(end), durationMinutes: (end - start) / 60_000, start: { dateTime: iso(start) }, end: { dateTime: iso(end) } })), ...(omitted.length ? { omittedAttendees: omitted } : {}) })
    },
    respond_to_event(args) {
      const event = state.events.find((e) => e.id === args.eventId && e.calendar === args.calendarId)
      if (!event) return failed('Requested entity was not found.')
      event.answered = { status: args.responseStatus, comment: args.responseComment }
      return text({})
    },
  }
  const servers = { gmailmcp: gmail, calendarmcp: calendar }

  // ---- Search Console, as its web API answers

  const FIELD = { QUERY: 'query', PAGE: 'page', COUNTRY: 'country', DEVICE: 'device', DATE: 'date', BRANDED_CLASSIFICATION: 'branded' }
  const MATCH = {
    EQUALS: (value, x) => value === x,
    NOT_EQUALS: (value, x) => value !== x,
    CONTAINS: (value, x) => value.includes(x),
    NOT_CONTAINS: (value, x) => !value.includes(x),
    INCLUDING_REGEX: (value, x) => new RegExp(x).test(value),
    EXCLUDING_REGEX: (value, x) => !new RegExp(x).test(value),
  }
  /** What searchAnalytics.query gives: the rows of a site's searches in the days asked for, grouped, most clicks first. */
  function analytics(siteUrl, body) {
    let rows = state.searches.filter((r) => r.site === siteUrl && r.date >= body.startDate && r.date <= body.endDate && (r.type ?? 'WEB') === (body.type ?? 'WEB'))
    if (body.dataState !== 'ALL' && state.incompleteFrom) rows = rows.filter((r) => r.date < state.incompleteFrom)
    for (const f of body.dimensionFilterGroups?.[0]?.filters ?? []) rows = rows.filter((r) => MATCH[f.operator ?? 'EQUALS'](String(r[FIELD[f.dimension]] ?? ''), f.expression))
    const dims = body.dimensions ?? []
    const groups = new Map()
    for (const r of rows) {
      const keys = dims.map((d) => String(r[FIELD[d]]))
      const group = groups.get(JSON.stringify(keys)) ?? { keys, clicks: 0, impressions: 0, weighted: 0 }
      group.clicks += r.clicks
      group.impressions += r.impressions
      group.weighted += r.position * r.impressions
      groups.set(JSON.stringify(keys), group)
    }
    // Discover has no position.
    const found = [...groups.values()]
      .map(({ keys, clicks, impressions, weighted }) => ({ ...(dims.length ? { keys } : {}), clicks, impressions, ctr: impressions ? clicks / impressions : 0, ...(body.type === 'DISCOVER' ? {} : { position: impressions ? weighted / impressions : 0 }) }))
      .sort(dims[0] === 'DATE' ? (a, b) => a.keys[0].localeCompare(b.keys[0]) : (a, b) => b.clicks - a.clicks || a.keys?.[0]?.localeCompare(b.keys?.[0]))
      .slice(body.startRow ?? 0, (body.startRow ?? 0) + (body.rowLimit ?? 1000))
    // Where the incomplete days begin is said only for all data grouped by day, whatever rows the site has.
    const incomplete = body.dataState === 'ALL' && dims.includes('DATE') && state.incompleteFrom && state.incompleteFrom <= body.endDate
    return { ...(found.length ? { rows: found } : {}), responseAggregationType: 'byProperty', ...(incomplete ? { metadata: { firstIncompleteDate: state.incompleteFrom } } : {}) }
  }

  function searchConsole(method, at, body, authorization, send, res) {
    state.rest.push({ method, path: decodeURIComponent(at), body })
    const token = /^Bearer (.+)$/.exec(authorization ?? '')?.[1]
    if (state.revoked || !state.keys.has(token)) return send(401, { error: { code: 401, message: 'Request had invalid authentication credentials.', status: 'UNAUTHENTICATED' } })
    if (state.cutShort) {
      state.cutShort = false
      return res.writeHead(200, { 'content-type': 'application/json' }).end('{"siteEntry": [')
    }
    if (method === 'GET' && at === 'webmasters/v3/sites') return send(200, state.sites.length ? { siteEntry: state.sites } : {})
    // Its answers write the access as siteOwner; its reference as SITE_OWNER.
    const verified = (site) => state.sites.some((s) => s.siteUrl === site && !/^site_?unverified_?user$/i.test(s.permissionLevel))
    const denied = (site) => send(403, { error: { code: 403, message: `User does not have sufficient permission for site '${site}'. See also: https://support.google.com/webmasters/answer/2451999.`, status: 'PERMISSION_DENIED' } })
    if (method === 'POST' && at === 'v1/urlInspection/index:inspect') {
      if (!verified(body.siteUrl)) return denied(body.siteUrl)
      const under = body.siteUrl.startsWith('sc-domain:') ? new URL(body.inspectionUrl).hostname.endsWith(body.siteUrl.slice('sc-domain:'.length)) : body.inspectionUrl.startsWith(body.siteUrl)
      if (!under) return send(400, { error: { code: 400, message: `URL ${body.inspectionUrl} is not in property ${body.siteUrl}.`, status: 'INVALID_ARGUMENT' } })
      return send(200, { inspectionResult: state.inspections[body.inspectionUrl] ?? { indexStatusResult: { verdict: 'NEUTRAL', coverageState: 'URL is unknown to Google' } } })
    }
    const [, site, rest] = /^webmasters\/v3\/sites\/([^/]+)\/(.+)$/.exec(at) ?? []
    if (site === undefined) return send(404, { error: { code: 404, message: 'Not Found' } })
    const siteUrl = decodeURIComponent(site)
    if (!verified(siteUrl)) return denied(siteUrl)
    if (method === 'GET' && rest === 'sitemaps') return send(200, state.sitemaps[siteUrl]?.length ? { sitemap: state.sitemaps[siteUrl] } : {})
    if (method === 'POST' && rest === 'searchAnalytics/query') return send(200, analytics(siteUrl, body))
    return send(404, { error: { code: 404, message: 'Not Found' } })
  }

  /** YouTube's error as it writes them, with its reason. */
  const ytError = (send, status, reason, message) => send(status, { error: { code: status, message, errors: [{ reason, domain: 'youtube.api', message }] } })

  async function youtube(req, url, bytes, send, res, base) {
    const yt = state.youtube
    const at = url.pathname.replace(/^\/youtube\//, '')
    const method = req.method
    yt.requests.push({ method, path: at, query: Object.fromEntries(url.searchParams), headers: { range: req.headers['content-range'], type: req.headers['content-type'] }, size: bytes.length })
    // An upload's own address takes its pieces without a key, as YouTube's does.
    const session = url.searchParams.get('upload_id') ? yt.sessions.get(url.searchParams.get('upload_id')) : null
    if (at === 'upload/youtube/v3/videos' && session) {
      if (method === 'DELETE') {
        session.gone = true
        return res.writeHead(499).end()
      }
      if (session.gone) return send(404, { error: { code: 404, message: 'Not Found' } })
      const range = /^bytes (?:(\d+)-(\d+)|\*)\/(\d+)$/.exec(req.headers['content-range'] ?? '')
      if (!range || Number(range[3]) !== session.size) return ytError(send, 400, 'badRequest', 'Bad content range')
      if (range[1] !== undefined) {
        if (yt.hold) {
          yt.holding = true
          await yt.hold.until
          yt.holding = false
        }
        if (yt.throttle > 0) {
          yt.throttle--
          return ytError(send, 429, 'rateLimitExceeded', 'The request cannot be completed because you have exceeded your rate limit.')
        }
        if (yt.dropPieces > 0) {
          yt.dropPieces--
          // Half of it got there before the connection went.
          session.bytes = Buffer.concat([session.bytes, bytes.subarray(0, Math.floor(bytes.length / 2))])
          return req.socket.destroy()
        }
        if (Number(range[1]) !== session.bytes.length) return ytError(send, 400, 'badRequest', `Expected bytes from ${session.bytes.length}`)
        session.bytes = Buffer.concat([session.bytes, bytes])
      }
      if (session.bytes.length < session.size) return res.writeHead(308, session.bytes.length ? { range: `bytes=0-${session.bytes.length - 1}` } : {}).end()
      if (!session.video) {
        const id = `vid${String(yt.videos.length + 1).padStart(8, '0')}`
        session.video = { id, kind: 'youtube#video', snippet: { ...session.meta.snippet, channelId: yt.channel.id, publishedAt: new Date().toISOString(), thumbnails: { high: { url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` } } }, status: { ...session.meta.status, uploadStatus: 'uploaded' }, statistics: { viewCount: '0', likeCount: '0', commentCount: '0' }, contentDetails: { duration: 'PT5M18S' }, polls: 0 }
        yt.videos.push(session.video)
        yt.uploads.push({ id, meta: session.meta, bytes: session.bytes, notify: session.notify, type: session.type, part: session.part })
      }
      return send(200, session.video)
    }
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]
    if (state.revoked || !state.keys.has(token)) return send(401, { error: { code: 401, message: 'Request had invalid authentication credentials.', status: 'UNAUTHENTICATED' } })
    const json = () => JSON.parse(bytes.toString() || '{}')
    const ids = (url.searchParams.get('id') ?? '').split(',').filter(Boolean)
    const mine = (v) => v.snippet.channelId === yt.channel.id

    if (method === 'POST' && at === 'upload/youtube/v3/videos') {
      if (url.searchParams.get('uploadType') !== 'resumable') return ytError(send, 400, 'badRequest', 'Only resumable uploads here')
      if (yt.quota > 0) {
        yt.quota--
        return ytError(send, 403, 'quotaExceeded', 'The request cannot be completed because you have exceeded your <a href="/youtube/v3/getting-started#quota">quota</a>.')
      }
      const meta = json()
      if (!meta.snippet?.title || !meta.snippet?.categoryId) return ytError(send, 400, 'invalidTitle', 'The request metadata specifies an invalid or empty video title.')
      // Every part the body has is named in the address, as YouTube wants; one that is not is left out.
      const part = (url.searchParams.get('part') ?? '').split(',')
      for (const key of Object.keys(meta)) if (!part.includes(key)) delete meta[key]
      const id = crypto.randomUUID()
      yt.sessions.set(id, { meta, part, size: Number(req.headers['x-upload-content-length']), type: req.headers['x-upload-content-type'], notify: url.searchParams.get('notifySubscribers'), bytes: Buffer.alloc(0) })
      return res.writeHead(200, { location: `${base}/youtube/upload/youtube/v3/videos?uploadType=resumable&upload_id=${id}` }).end()
    }
    if (method === 'GET' && at === 'youtube/v3/channels') return send(200, yt.noChannel ? { items: [] } : { items: [{ id: yt.channel.id, snippet: { title: yt.channel.title, customUrl: yt.channel.customUrl, thumbnails: { default: { url: 'https://yt3.ggpht.com/openkumi.jpg' } } }, statistics: { subscriberCount: yt.channel.subscriberCount, videoCount: yt.channel.videoCount, hiddenSubscriberCount: false }, contentDetails: { relatedPlaylists: { uploads: 'UUopenkumi' } } }] })
    if (method === 'GET' && at === 'youtube/v3/playlists') return send(200, { items: yt.playlists.map((p) => ({ id: p.id, snippet: { title: p.title } })) })
    if (method === 'POST' && at === 'youtube/v3/playlists') {
      const made = { id: `PL${crypto.randomUUID().slice(0, 8)}`, title: json().snippet.title }
      yt.playlists.push(made)
      return send(200, { id: made.id, snippet: { title: made.title } })
    }
    if (method === 'GET' && at === 'youtube/v3/playlistItems') return send(200, { items: [...yt.videos].reverse().slice(0, Number(url.searchParams.get('maxResults') ?? 5)).map((v) => ({ contentDetails: { videoId: v.id } })) })
    if (method === 'POST' && at === 'youtube/v3/playlistItems') {
      const { snippet } = json()
      if (!yt.playlists.some((p) => p.id === snippet.playlistId)) return ytError(send, 404, 'playlistNotFound', 'Playlist not found')
      yt.playlistItems.push({ playlist: snippet.playlistId, video: snippet.resourceId.videoId })
      return send(200, { id: crypto.randomUUID(), snippet })
    }
    if (method === 'GET' && at === 'youtube/v3/videos') {
      const parts = url.searchParams.get('part') ?? ''
      const found = yt.videos.filter((v) => ids.includes(v.id))
      // Looked at for whether it is processed: so many looks later, it is.
      if (parts.includes('processingDetails'))
        for (const v of found) if (++v.polls >= yt.polls && v.status.uploadStatus === 'uploaded') v.status.uploadStatus = v.reject ? 'rejected' : 'processed'
      return send(200, { items: found.map(({ polls, reject, ...v }) => ({ ...v, processingDetails: { processingStatus: v.status.uploadStatus === 'processed' ? 'succeeded' : 'processing' } })) })
    }
    if (method === 'PUT' && at === 'youtube/v3/videos') {
      const body = json()
      const v = yt.videos.find((x) => x.id === body.id)
      if (!v || !mine(v)) return ytError(send, 404, 'videoNotFound', 'Video not found')
      const part = url.searchParams.get('part')
      if (part === 'snippet') {
        if (!body.snippet?.title || !body.snippet?.categoryId) return ytError(send, 400, 'invalidCategoryId', 'The snippet needs a title and a category')
        v.snippet = { ...v.snippet, ...body.snippet }
      }
      // A status sent replaces the whole of it: what is left out goes back to YouTube's defaults.
      if (part === 'status') v.status = { uploadStatus: v.status.uploadStatus, embeddable: true, license: 'youtube', publicStatsViewable: true, ...body.status }
      yt.updates.push({ part, body })
      return send(200, v)
    }
    if (method === 'POST' && at === 'upload/youtube/v3/thumbnails/set') {
      if (yt.noThumbnails) return ytError(send, 403, 'forbidden', 'The authenticated user doesnt have permissions to upload and set custom video thumbnails.')
      const v = yt.videos.find((x) => x.id === url.searchParams.get('videoId'))
      if (!v) return ytError(send, 404, 'videoNotFound', 'Video not found')
      yt.thumbnails.push({ video: v.id, type: req.headers['content-type'], size: bytes.length, processed: v.status.uploadStatus === 'processed' })
      return send(200, { items: [{ default: { url: 'https://i.ytimg.com/custom.jpg' } }] })
    }
    if (method === 'POST' && at === 'upload/youtube/v3/captions') {
      const text = bytes.toString()
      const snippet = JSON.parse(/\r\n\r\n(\{.*?\})\r\n--/s.exec(text)?.[1] ?? '{}').snippet
      yt.captions.push({ ...snippet, file: /octet-stream\r\n\r\n([\s\S]*?)\r\n--/.exec(text)?.[1] })
      return send(200, { id: crypto.randomUUID(), snippet })
    }
    if (method === 'GET' && at === 'youtube/v3/commentThreads') {
      let found = yt.threads
      if (ids.length) found = found.filter((t) => ids.includes(t.id))
      else if (url.searchParams.get('videoId')) found = found.filter((t) => t.snippet.videoId === url.searchParams.get('videoId'))
      found = found.filter((t) => (url.searchParams.get('moderationStatus') === 'heldForReview') === !!t.held || ids.length)
      return send(200, { items: found.map(({ held, ...t }) => t) })
    }
    if (method === 'POST' && at === 'youtube/v3/comments') {
      yt.replies.push(json().snippet)
      return send(200, { id: crypto.randomUUID(), snippet: json().snippet })
    }
    if (method === 'POST' && at === 'youtube/v3/comments/setModerationStatus') {
      yt.moderated.push({ id: url.searchParams.get('id'), status: url.searchParams.get('moderationStatus') })
      return res.writeHead(204).end()
    }
    return send(404, { error: { code: 404, message: 'Not Found' } })
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://google.test')
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const bytes = Buffer.concat(chunks)
    const raw = bytes.toString()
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

    const sc = /^\/searchconsole\/(.+)$/.exec(url.pathname)
    if (sc) return searchConsole(req.method, sc[1], raw ? JSON.parse(raw) : undefined, req.headers.authorization, send, res)
    if (url.pathname.startsWith('/youtube/')) return youtube(req, url, bytes, send, res, `http://127.0.0.1:${server.address().port}`)
    if (url.pathname === '/youtubeanalytics/v2/reports') {
      state.youtube.requests.push({ method: req.method, path: 'reports', query: Object.fromEntries(url.searchParams) })
      const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]
      if (state.revoked || !state.keys.has(token)) return send(401, { error: { code: 401, message: 'Request had invalid authentication credentials.' } })
      const metrics = (url.searchParams.get('metrics') ?? '').split(',')
      const dims = (url.searchParams.get('dimensions') ?? '').split(',').filter(Boolean)
      const rows = dims.includes('day') ? [['2026-12-01', ...metrics.map((_, i) => 10 * (i + 1))], ['2026-12-02', ...metrics.map((_, i) => 20 * (i + 1))]] : [metrics.map((_, i) => 30 * (i + 1))]
      return send(200, { kind: 'youtubeAnalytics#resultTable', columnHeaders: [...dims, ...metrics].map((name) => ({ name })), rows })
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
    if (state.revokeOn === params.name) {
      state.revoked = true
      state.revokeOn = null
    }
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
    const result = state.failing.has(params.name) ? failed('Internal error encountered.') : tool(params.arguments ?? {}, can, choice)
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
