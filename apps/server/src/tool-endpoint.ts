// Engines such as Claude Code and Codex run the model themselves, so they cannot be handed tools as
// function definitions. Instead, for the length of one turn, the bot's tools are served to the
// engine as a small MCP server at a one-time address. Every call that comes in is carried out and
// recorded exactly as a call from OpenKumi's own loop would be.
import crypto from 'node:crypto'
import type http from 'node:http'
import type { Bot, Thread } from '@openkumi/shared'
import { PORT, VERSION } from './config.ts'
import * as db from './db.ts'
import { type Tool, asRecorded, runToolShowing } from './tools.ts'

interface Turn {
  thread: Thread
  bot: Bot
  tools: Tool[]
  signal: AbortSignal
  /** The signal for a tool that only waits to give way (see ToolContext.hurry), as it is when the tool is called. */
  hurry: () => AbortSignal
  /** The engine shows its model the pictures a tool gives back (Provider.toolPictures), so they go with the text. */
  pictures: boolean
}

interface Open extends Turn {
  /** Requests with a tool call that have not been answered yet. */
  inFlight: number
  /** No further call is carried out: the turn is about to be cut short. */
  shut: boolean
  idle: (() => void)[]
}

const turns = new Map<string, Open>()

export interface ToolEndpoint {
  url: string
  close: () => void
  /** Stops taking calls, and resolves once the ones under way have been answered: nothing is cut off half done. */
  settle: () => Promise<void>
}

/** Makes the tools available until `close` is called. The address is the only way in. */
export function openToolEndpoint(turn: Turn): ToolEndpoint {
  const token = crypto.randomBytes(24).toString('base64url')
  const open: Open = { ...turn, inFlight: 0, shut: false, idle: [] }
  turns.set(token, open)
  return {
    url: `http://127.0.0.1:${PORT}/mcp/${token}`,
    close: () => turns.delete(token),
    settle: () => {
      open.shut = true
      return open.inFlight ? new Promise<void>((resolve) => open.idle.push(resolve)) : Promise.resolve()
    },
  }
}

async function answer(turn: Open, method: string, params: any): Promise<unknown> {
  if (method === 'initialize') {
    return {
      // Agreeing to whatever version the client speaks keeps older and newer programs working.
      protocolVersion: params?.protocolVersion ?? '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'openkumi', version: VERSION },
    }
  }
  if (method === 'ping') return {}
  if (method === 'tools/list') {
    return { tools: turn.tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.parameters })) }
  }
  if (method === 'tools/call') {
    // The turn is being cut short for a message the owner wants read now; what the model meant to do next it can do after reading it.
    if (turn.shut) return { content: [{ type: 'text', text: 'Error: not carried out. The user sent a message for you to read now; it comes next.' }], isError: true }
    const call = {
      type: 'function_call' as const,
      name: String(params?.name ?? ''),
      arguments: JSON.stringify(params?.arguments ?? {}),
      call_id: `call_${crypto.randomBytes(9).toString('base64url')}`,
    }
    db.addItem(turn.thread.id, asRecorded(turn.tools, call))
    const { output, pictures } = await runToolShowing(turn.tools, call, { thread: turn.thread, bot: turn.bot, signal: turn.signal, hurry: turn.hurry(), seesPictures: turn.pictures })
    // The conversation keeps the text; the pictures go to the model this once, as a person's glance would.
    db.addItem(turn.thread.id, { type: 'function_call_output', call_id: call.call_id, output })
    const shown = turn.pictures ? pictures.map((p) => ({ type: 'image', data: p.data, mimeType: p.mimeType })) : []
    return { content: [{ type: 'text', text: output }, ...shown], isError: output.startsWith('Error:') }
  }
  throw Object.assign(new Error(`Method not found: ${method}`), { code: -32601 })
}

/** Handles a request to /mcp/<token>: MCP's "streamable HTTP" transport, answering in plain JSON. */
export async function handleToolEndpoint(req: http.IncomingMessage, res: http.ServerResponse, token: string) {
  const send = (status: number, body?: unknown) => {
    res.writeHead(status, body === undefined ? {} : { 'Content-Type': 'application/json' })
    res.end(body === undefined ? undefined : JSON.stringify(body))
  }
  const turn = turns.get(token)
  if (!turn) return send(404, { error: 'This tool address is no longer in use.' })
  // There is no server-to-client stream to open, and nothing to tear down.
  if (req.method !== 'POST') return send(405, { error: 'Method not allowed' })

  let raw = ''
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > 8_000_000) return send(413, { error: 'Request too large' })
  }
  let body: any
  try {
    body = JSON.parse(raw)
  } catch {
    return send(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
  }

  // A call counts as under way until its answer has left, so that a turn is never cut short before the engine has it.
  if ((Array.isArray(body) ? body : [body]).some((msg) => msg?.method === 'tools/call')) {
    turn.inFlight++
    res.once('close', () => {
      if (--turn.inFlight === 0) turn.idle.splice(0).forEach((resolve) => resolve())
    })
  }

  const reply = async (msg: any) => {
    // A message without an id is a notification and gets no reply.
    if (msg?.id === undefined || msg?.id === null) return null
    try {
      return { jsonrpc: '2.0', id: msg.id, result: await answer(turn, String(msg.method), msg.params) }
    } catch (e: any) {
      return { jsonrpc: '2.0', id: msg.id, error: { code: typeof e?.code === 'number' ? e.code : -32603, message: String(e?.message ?? e) } }
    }
  }
  const replies = (await Promise.all((Array.isArray(body) ? body : [body]).map(reply))).filter(Boolean)
  if (!replies.length) return send(202)
  send(200, Array.isArray(body) ? replies : replies[0])
}
