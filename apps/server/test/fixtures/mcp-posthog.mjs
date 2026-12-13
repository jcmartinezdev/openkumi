// A stand-in for PostHog's service over stdio, as it lists its tools with split_writes on: one
// tool that only reads, as PostHog marks it, and one that changes things. Each says what it ran,
// except a count a dashboard asks for (`call --json execute-sql`), which gets one.
import fs from 'node:fs'
import readline from 'node:readline'

const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n')
const command = { type: 'object', properties: { command: { type: 'string' } }, required: ['command'] }

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  let msg
  try {
    msg = JSON.parse(line)
  } catch {
    return
  }
  if (msg.id === undefined) return // a notification
  const { id, method, params } = msg
  if (method === 'initialize') {
    send({ id, result: { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'posthog', version: '1.0.0' } } })
  } else if (method === 'tools/list') {
    send({
      id,
      result: {
        tools: [
          { name: 'exec-read', title: 'Read PostHog data', description: 'Run any PostHog command that reads.', inputSchema: command, annotations: { readOnlyHint: true, destructiveHint: false } },
          { name: 'exec-write', title: 'Change PostHog data', description: 'Run a `call` that changes PostHog data.', inputSchema: command, annotations: { readOnlyHint: false, destructiveHint: true } },
        ],
      },
    })
  } else if (method === 'tools/call') {
    const said = String(params.arguments?.command ?? '')
    // A count, as a dashboard asks for one: the rows as JSON, the number in the file the test gives, else 312.
    if (params.name === 'exec-read' && said.startsWith('call --json execute-sql ')) {
      if (process.argv[3]) fs.appendFileSync(process.argv[3], said + '\n')
      const total = process.argv[2] && fs.existsSync(process.argv[2]) ? Number(fs.readFileSync(process.argv[2], 'utf8')) : 312
      return send({ id, result: { content: [{ type: 'text', text: JSON.stringify({ columns: ['total'], results: [[total]] }) }] } })
    }
    send({ id, result: { content: [{ type: 'text', text: `${params.name} ran: ${said}` }] } })
  } else if (method === 'ping') {
    send({ id, result: {} })
  } else {
    send({ id, error: { code: -32601, message: `Method not found: ${method}` } })
  }
})
