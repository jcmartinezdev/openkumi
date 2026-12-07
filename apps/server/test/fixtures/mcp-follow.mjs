// An MCP server over stdio for the tests of following work in an app: it answers T3 Code's
// t3_thread_wait and t3_thread_read about threads kept in a file the test rewrites, as T3 Code
// does: a wait returns once the thread's run has ended, or with `timedOut` when its time ran out
// (here a fraction of a second, whatever was asked, as T3 Code holds any wait to 45 seconds).
// Usage: mcp-follow.mjs <file> <log>. The file holds `{ "threads": { "<id>": { title, status,
// pending } } }`; a thread that is not in it is not found. Every call is written to the log, a
// line each.
import fs from 'node:fs'
import readline from 'node:readline'

const [file, log] = process.argv.slice(2)
const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n')
const ENDED = new Set(['completed', 'failed', 'cancelled', 'interrupted', 'rolled_back', 'idle'])
const SLICE = 150

const threads = () => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')).threads ?? {}
  } catch {
    return {}
  }
}
const text = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value) }] })
const notFound = (id) => ({ isError: true, content: [{ type: 'text', text: `thread_not_found: no thread ${id}` }] })

async function answer(name, args) {
  const id = args.threadId
  if (name === 't3_thread_read') {
    const t = threads()[id]
    if (!t) return notFound(id)
    return text({ thread: { threadId: id, title: t.title, status: t.status, pendingRequestCount: t.pending ?? 0 }, recentRuns: [], items: [] })
  }
  if (name === 't3_thread_wait') {
    const until = Date.now() + Math.min(Number(args.timeoutMs) || 30_000, SLICE)
    for (;;) {
      const t = threads()[id]
      if (!t) return notFound(id)
      if (ENDED.has(t.status)) return text({ threadId: id, runId: `run:${id}`, status: t.status, timedOut: false })
      if (Date.now() >= until) return text({ threadId: id, runId: `run:${id}`, status: t.status, timedOut: true })
      await new Promise((r) => setTimeout(r, 25))
    }
  }
  return { isError: true, content: [{ type: 'text', text: `No tool ${name}` }] }
}

readline.createInterface({ input: process.stdin }).on('line', async (line) => {
  let msg
  try {
    msg = JSON.parse(line)
  } catch {
    return
  }
  if (msg.id === undefined) return // a notification
  const { id, method, params } = msg
  if (method === 'initialize') {
    send({ id, result: { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 't3', version: '1.0.0' } } })
  } else if (method === 'tools/list') {
    const thread = { type: 'object', properties: { threadId: { type: 'string' } }, required: ['threadId'] }
    send({
      id,
      result: {
        tools: [
          { name: 't3_thread_wait', description: 'Wait for a thread to finish', inputSchema: thread },
          { name: 't3_thread_read', description: 'Read a thread', inputSchema: thread },
          { name: 't3_thread_launch', description: 'Start a thread', inputSchema: { type: 'object', properties: {} } },
        ],
      },
    })
  } else if (method === 'tools/call') {
    fs.appendFileSync(log, JSON.stringify({ name: params.name, arguments: params.arguments }) + '\n')
    send({ id, result: await answer(params.name, params.arguments ?? {}) })
  } else if (method === 'ping') {
    send({ id, result: {} })
  } else {
    send({ id, error: { code: -32601, message: `Method not found: ${method}` } })
  }
})
