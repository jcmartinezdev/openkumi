// A stand-in for Typefully's MCP server over stdio, for the tests: drafts kept in memory, with the
// tools that make, change, read and delete them as Typefully names them, and Typefully's own rule
// that a post goes out at once only with `confirm_publish`. Every call that changes something is
// written as a line of JSON to the file given as the first argument, for a test to see what
// Typefully was asked.
import fs from 'node:fs'
import readline from 'node:readline'

const log = process.argv[2]
const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n')
const drafts = new Map()
let next = 100
let clock = Date.parse('2026-12-01T10:00:00Z')

const body = { type: 'object', properties: { publish_at: {}, plan_at: {}, platforms: { type: 'object' }, confirm_publish: { type: 'boolean' } } }
const TOOLS = [
  { name: 'create_draft', inputSchema: { type: 'object', properties: { social_set_id: { type: 'number' }, requestBody: body }, required: ['social_set_id', 'requestBody'] } },
  { name: 'edit_draft', inputSchema: { type: 'object', properties: { social_set_id: { type: 'number' }, draft_id: { type: 'number' }, requestBody: body }, required: ['social_set_id', 'draft_id', 'requestBody'] } },
  { name: 'get_draft', inputSchema: { type: 'object', properties: { social_set_id: { type: 'number' }, draft_id: { type: 'number' } } } },
  { name: 'list_drafts', inputSchema: { type: 'object', properties: { social_set_id: { type: 'number' } } } },
  { name: 'delete_draft', inputSchema: { type: 'object', properties: { social_set_id: { type: 'number' }, draft_id: { type: 'number' } } } },
]

/** Where a draft stands once it is given a time, a plan, or neither. */
function place(draft, b) {
  // Typefully publishes in the background: the draft says so, and stays a draft until it is out.
  if (b.publish_at === 'now') Object.assign(draft, { publish_state: 'in_progress', scheduled_date: null })
  else if (typeof b.publish_at === 'string') Object.assign(draft, { status: 'scheduled', scheduled_date: b.publish_at === 'next-free-slot' ? '2026-12-08T09:00:00Z' : b.publish_at })
  else if (typeof b.plan_at === 'string') Object.assign(draft, { status: 'planned', scheduled_date: b.plan_at === 'next-free-slot' ? '2026-12-08T09:00:00Z' : b.plan_at })
  else if (b.publish_at === null || b.plan_at === null) Object.assign(draft, { status: 'draft', scheduled_date: null })
}

function call(name, args) {
  const b = args.requestBody ?? {}
  if ((name === 'create_draft' || name === 'edit_draft') && b.publish_at === 'now' && b.confirm_publish !== true) throw new Error('confirm_publish must be true to publish now: ask the user first.')
  if (name === 'create_draft') {
    const draft = { id: next++, social_set_id: args.social_set_id, status: 'draft', scheduled_date: null, platforms: b.platforms ?? {}, updated_at: new Date((clock += 1000)).toISOString() }
    draft.private_url = `https://typefully.com/?d=${draft.id}`
    place(draft, b)
    drafts.set(draft.id, draft)
    return draft
  }
  const draft = drafts.get(args.draft_id)
  if (!draft) throw new Error(`No draft ${args.draft_id}.`)
  if (name === 'get_draft') return draft
  if (name === 'edit_draft') {
    if (b.platforms) draft.platforms = { ...draft.platforms, ...b.platforms }
    place(draft, b)
    draft.updated_at = new Date((clock += 1000)).toISOString()
    return draft
  }
  if (name === 'delete_draft') return drafts.delete(draft.id) && { deleted: draft.id }
}

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  let msg
  try {
    msg = JSON.parse(line)
  } catch {
    return
  }
  if (msg.id === undefined) return // a notification
  const { id, method, params } = msg
  if (method === 'initialize') send({ id, result: { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'typefully', version: '1.0.0' } } })
  else if (method === 'tools/list') send({ id, result: { tools: TOOLS.map((t) => ({ ...t, description: t.name })) } })
  else if (method === 'tools/call') {
    const { name, arguments: args = {} } = params
    if (name !== 'get_draft' && name !== 'list_drafts') fs.appendFileSync(log, JSON.stringify({ name, args }) + '\n')
    try {
      const result = name === 'list_drafts' ? { results: [...drafts.values()] } : call(name, args)
      send({ id, result: { content: [{ type: 'text', text: JSON.stringify(result) }] } })
    } catch (e) {
      send({ id, result: { isError: true, content: [{ type: 'text', text: e.message }] } })
    }
  } else if (method === 'ping') send({ id, result: {} })
  else send({ id, error: { code: -32601, message: `Method not found: ${method}` } })
})
