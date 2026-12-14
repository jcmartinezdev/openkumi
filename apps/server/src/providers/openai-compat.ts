// Any server that speaks the OpenAI Chat Completions API: api.openai.com with a key, OpenRouter,
// Ollama, LM Studio, vLLM, ...
import crypto from 'node:crypto'
import type { ItemData } from '@openkumi/shared'
import { base64, withFiles } from '../attachments.ts'
import { readSecrets } from '../config.ts'
import { type ModelEvent, type ModelRequest, type Provider, errorText, plainModel, sse } from './types.ts'

export interface Config {
  baseUrl: string
  apiKey: string
}

function config(): Config | null {
  const c = readSecrets().compat as Config | undefined
  return c?.baseUrl ? { baseUrl: c.baseUrl.replace(/\/+$/, ''), apiKey: c.apiKey ?? '' } : null
}

function authHeaders(c: Config): Record<string, string> {
  return c.apiKey ? { Authorization: `Bearer ${c.apiKey}` } : {}
}

/** How many of the latest messages with pictures send them along; older ones only name them, so a request stays small. */
const PICTURED = 4

function toMessages(instructions: string, items: ItemData[], show?: ModelRequest['show']) {
  const messages: any[] = [{ role: 'system', content: instructions }]
  // Replay the provider's id when possible. If it was reused, give both halves of
  // the later pair OpenKumi's id so the model can still tell the results apart.
  const usedIds = new Set<string>()
  const replayIds = new Map<string, string>()
  const pictured = new Set(items.filter((it) => it.type === 'message' && it.role === 'user' && it.attachments?.length).slice(-PICTURED))
  for (const it of items) {
    if (it.type === 'message' && it.role === 'user') {
      const text = withFiles(it.text, it)
      const shown = show && pictured.has(it) ? show(it.attachments!) : []
      const pictures = shown.map((file) => ({ type: 'image_url', image_url: { url: `data:${file.type};base64,${base64(file)}` } }))
      messages.push({ role: 'user', content: pictures.length ? [{ type: 'text', text }, ...pictures] : text })
    } else if (it.type === 'message') {
      messages.push({ role: it.role, content: it.text })
    } else if (it.type === 'function_call') {
      const id = it.providerCallId && !usedIds.has(it.providerCallId) ? it.providerCallId : it.call_id
      usedIds.add(id)
      replayIds.set(it.call_id, id)
      const call = { id, type: 'function', function: { name: it.name, arguments: it.arguments } }
      const last = messages.at(-1)
      // Attach to the assistant message that introduced it, unless tool results already followed.
      if (last?.role === 'assistant' && !last.closed) (last.tool_calls ??= []).push(call)
      else messages.push({ role: 'assistant', content: null, tool_calls: [call] })
    } else if (it.type === 'function_call_output') {
      const last = messages.at(-1)
      if (last?.role === 'assistant') last.closed = true
      messages.push({ role: 'tool', tool_call_id: replayIds.get(it.call_id) ?? it.call_id, content: it.output })
    }
  }
  return messages.map(({ closed, ...m }) => m)
}

/** The models a server offers, or null when it does not answer. */
export async function modelsAt(c: Config, timeoutMs = 4000): Promise<string[] | null> {
  try {
    const res = await fetch(`${c.baseUrl}/models`, { headers: authHeaders(c), signal: AbortSignal.timeout(timeoutMs) })
    if (!res.ok) return null
    const list: any[] = (await res.json()).data ?? []
    return list.map((m) => m.id as string)
  } catch {
    return null
  }
}

/** One conversation step against a server that speaks the Chat Completions API. */
export async function* chat(c: Config, req: ModelRequest): AsyncGenerator<ModelEvent> {
    const ask = (messages: unknown[], counted = true) =>
      fetch(`${c.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { ...authHeaders(c), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: req.model,
          messages,
          tools: req.tools.length ? req.tools.map((t) => ({ type: 'function', function: t })) : undefined,
          reasoning_effort: req.effort || undefined,
          stream: true,
          // Asks for the count of tokens, which comes at the end of the reply.
          ...(counted ? { stream_options: { include_usage: true } } : {}),
        }),
        signal: req.signal,
      })
    const messages = toMessages(req.instructions, req.items, req.show)
    let res = await ask(messages)
    let why = res.ok ? '' : await errorText(res)
    // A server that will not have that option, and says so, is asked again without it.
    const counted = !/stream_options|include_usage/i.test(why)
    if (!counted) {
      res = await ask(messages, false)
      why = res.ok ? '' : await errorText(res)
    }
    if (!res.ok) {
      // Not every model sees pictures. One that says so is asked again, with the pictures only named.
      const pictured = messages.some((m) => Array.isArray(m.content))
      if (!pictured || !/image|vision|multi-?modal|modalit/i.test(why)) throw new Error(`Request failed (${res.status}): ${why}`)
      // A question about a screen has no useful text-only fallback.
      const last = req.items.findLast((i) => i.type === 'message' && i.role === 'user')
      if (last?.type === 'message' && last.role === 'user' && last.screenAskId) {
        throw new Error('This model could not read the screen selection. Choose a model that accepts images.')
      }
      res = await ask(toMessages(req.instructions, req.items), counted)
      if (!res.ok) throw new Error(`Request failed (${res.status}): ${await errorText(res)}`)
    }

    let text = ''
    let reasoning = ''
    const calls: { id: string; name: string; arguments: string }[] = []
    for await (const ev of sse(res)) {
      if (ev.error) throw new Error(ev.error.message ?? JSON.stringify(ev.error))
      if (ev.usage && typeof ev.usage.prompt_tokens === 'number') {
        yield { type: 'usage', model: '', input: ev.usage.prompt_tokens, cached: Number(ev.usage.prompt_tokens_details?.cached_tokens) || 0, output: Number(ev.usage.completion_tokens) || 0 }
      }
      const delta = ev.choices?.[0]?.delta
      if (!delta) continue
      const thought = delta.reasoning_content ?? delta.reasoning
      if (typeof thought === 'string' && thought) {
        reasoning += thought
        yield { type: 'reasoning_delta', delta: thought }
      }
      if (typeof delta.content === 'string' && delta.content) {
        text += delta.content
        yield { type: 'text_delta', delta: delta.content }
      }
      for (const tc of delta.tool_calls ?? []) {
        const call = (calls[tc.index ?? 0] ??= { id: '', name: '', arguments: '' })
        if (typeof tc.id === 'string' && tc.id) call.id = tc.id
        if (tc.function?.name) call.name += tc.function.name
        if (tc.function?.arguments) call.arguments += tc.function.arguments
      }
    }
    if (reasoning) yield { type: 'item', item: { type: 'reasoning', summary: reasoning } }
    if (text) yield { type: 'item', item: { type: 'message', role: 'assistant', text } }
    for (const call of calls.filter(Boolean)) {
      yield {
        type: 'item',
        item: {
          type: 'function_call',
          name: call.name,
          arguments: call.arguments || '{}',
          // A model can reuse an id across turns, conversations, or even parallel
          // calls. Give each invocation its own id before it reaches any tool or app.
          call_id: `call_${crypto.randomBytes(9).toString('base64url')}`,
          ...(call.id && { providerCallId: call.id }),
        },
      }
    }
}

export const openaiCompat: Provider = {
  id: 'openai-compatible',
  sees: { pictures: true },

  info() {
    const c = config()
    return {
      id: 'openai-compatible',
      name: 'OpenAI-compatible API',
      kind: 'apikey',
      connected: !!c,
      detail: c ? c.baseUrl : 'Not configured',
      baseUrl: c?.baseUrl ?? '',
    }
  },

  async models() {
    const c = config()
    return ((c && (await modelsAt(c))) || []).map(plainModel)
  },

  stream(req: ModelRequest) {
    const c = config()
    if (!c) throw new Error('The OpenAI-compatible provider is not configured. Open Settings to add a base URL.')
    return chat(c, req)
  },
}
