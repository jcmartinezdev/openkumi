import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Bot, CallsInfo, ModelInfo, ProviderInfo } from '@openkumi/shared'
import { HOME, emit, workspaceDir } from '../config.ts'
import { SUMMARISE } from '../history.ts'
import { CHOOSE_LOOK } from '../look.ts'
import { PICK_HEADLINE } from '../artifact-headline.ts'
import { LOOK, REVIEW } from '../proactive-prompts.ts'
import { onSettingsChange, settings } from '../settings.ts'
import { antigravity } from './antigravity.ts'
import { claudeCode } from './claude-code.ts'
import { codex } from './codex.ts'
import { grok } from './grok.ts'
import { localModels } from './local.ts'
import { openaiCompat } from './openai-compat.ts'
import { opencode } from './opencode.ts'
import type { ModelEvent, ModelRequest, Provider } from './types.ts'

/**
 * Scripted offline provider for tests and UI development (enabled with OPENKUMI_MOCK=1).
 * "!tool <name> <json>" calls a tool, "!calls [[<name>, <args>], …]" calls several at once, "!steps <n>" calls one n times in a row, "!slow" takes a few
 * seconds, "!say <text>" replies with exactly that text, "!fail <text>" fails with that error, "!system", "!tools" and "!sent" report what
 * the model was sent, "!seen" how many pictures of the conversation it was shown, "!bounce a b" starts
 * two bots writing back and forth, anything else is
 * echoed, with the files that came with it and how many of them it was shown. A command in a
 * message from another bot, in what the user asked on a call, or in what they asked in a channel, is carried out like one from the user.
 * Asked to go over a call that ended, it finds something to do when the user said "remember" on it. Asked for a summary, it gives the start of everything the user said in what it
 * was to summarise; asked for a look, always the same one. Asked to look over a conversation for a proactive update
 * (proactive.ts), it answers with what the last "!proactive <json>" in what it is shown says, and with nothing to say when there is none
 * (and writes what it was shown to OPENKUMI_MOCK_LOOK_SHOWN, when that is set);
 * a "search" in that JSON is a web search it makes first, when it may. Asked to read a week of them, with the last "!review <json>".
 * Asked for a live artifact's headline, it reads the first source that is a number, else the first numeric column of the first list.
 */
const mock: Provider = {
  id: 'mock',
  info: () => ({ id: 'mock', name: 'Mock (offline testing)', kind: 'apikey', connected: true, detail: 'Scripted replies' }),
  sees: { pictures: true },
  models: async () => [{ id: 'mock-1', name: 'Mock 1', description: 'Scripted replies.' }],
  async *stream(req: ModelRequest): AsyncGenerator<ModelEvent> {
    const sleep = (ms: number) =>
      new Promise<void>((resolve, reject) => {
        const t = setTimeout(resolve, ms)
        req.signal.addEventListener('abort', () => (clearTimeout(t), reject(req.signal.reason)), { once: true })
      })
    const last = req.items.at(-1)
    if (req.instructions.startsWith("Write your part of the owner's daily briefing") && last?.type === 'message') {
      const { update, focus } = JSON.parse(last.text)
      const lines = update.text ? [{ kind: update.kind === 'answer' ? 'needs' : 'news', item: update.item, text: [focus, update.text].filter(Boolean).join(' · ') }] : []
      yield { type: 'item', item: { type: 'message', role: 'assistant', text: JSON.stringify({ lines }) } }
      return
    }
    if (req.instructions === PICK_HEADLINE && last?.type === 'message') {
      const { sources } = JSON.parse(last.text) as { sources: { name: string; type?: string; columns?: Record<string, string> }[] }
      const number = sources.find(s => s.type === 'number')
      const list = sources.find(s => s.columns && Object.values(s.columns).includes('number'))
      const column = list && Object.keys(list.columns!).find(c => list.columns![c] === 'number')
      const pick = number ? { label: number.name, value: { source: number.name } }
        : list ? { label: column, value: { source: list.name, column }, series: { source: list.name, column } } : {}
      yield { type: 'item', item: { type: 'message', role: 'assistant', text: JSON.stringify(pick) } }
      return
    }
    // A look's instructions may end with the language its user reads OpenKumi in (lookLanguage).
    const proactiveLook = req.instructions.startsWith(LOOK)
    if (proactiveLook || req.instructions === REVIEW) {
      const shown = last?.type === 'message' ? last.text : ''
      // For a test of what a look is shown: the last one is written where it says.
      if (proactiveLook && process.env.OPENKUMI_MOCK_LOOK_SHOWN) fs.writeFileSync(process.env.OPENKUMI_MOCK_LOOK_SHOWN, shown)
      const scripted = [...shown.matchAll(proactiveLook ? /!proactive (\{.*\})\s*$/gm : /!review (\{.*\})\s*$/gm)].at(-1)?.[1]
      let answer = scripted ?? (proactiveLook ? '{"things":[],"say":null}' : '{"updates":[],"worth_raising":""}')
      try {
        const { search, ...rest } = JSON.parse(answer)
        if (search && req.webSearch) yield { type: 'item', item: { type: 'web_search_call', action: { query: String(search) } } }
        if (search) answer = JSON.stringify(rest)
      } catch {
        // Not JSON: it is said as it stands, for a test of an answer that cannot be read.
      }
      yield { type: 'item', item: { type: 'message', role: 'assistant', text: answer } }
      yield { type: 'usage', model: '', input: 40, cached: 0, output: 9 }
      return
    }
    const asked = req.items.findLastIndex((i) => i.type === 'message' && i.role === 'user')
    const steps = /^!steps (\d+)$/.exec((req.items[asked] as { text?: string } | undefined)?.text ?? '')
    let reply: string
    if (steps && req.items.slice(asked).filter((i) => i.type === 'function_call').length < Number(steps[1])) {
      await sleep(20)
      yield { type: 'item', item: { type: 'function_call', name: 'list_files', arguments: '{}', call_id: `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}` } }
      return
    } else if (steps) {
      reply = `Done in ${steps[1]} steps.`
    } else if (last?.type === 'function_call_output') {
      reply = `Tool result: ${last.output.slice(0, 600)}`
    } else {
      const ask = req.items.findLast((i) => i.type === 'message' && i.role === 'user')
      // What the owner reacted to is told before what they say (history.ts reactionNotes): the command is after it.
      const raw = (ask?.type === 'message' ? ask.text : '').replace(/^\[In the app, the user reacted[^\n]*(?:\n- [^\n]*)*\]\n\n/, '').replace(/^\[From (?:Change|Live artifacts)\.[^\n]+\]\n/, '')
      // A message from another bot is read for the command in it, so that a test can have the bot that gets it do something.
      // Work asked in a channel is read for the command in the request, after whoever it mentions.
      // A test can put the command to continue with in the reason for an activation.
      const resume = ask?.type === 'message' && ask.role === 'user' && ask.source === 'superpower' ? /for this: “(!tool .+)”\./.exec(raw) : null
      const inner = (resume ?? /^<bot_message[^>]*>\n([\s\S]*)\n<\/bot_message>$/.exec(raw) ?? /^<call_request>\n[\s\S]*?The user asks, on the call:\n([\s\S]*)\n<\/call_request>$/.exec(raw) ?? /<request>\n[^\n]*?(![\s\S]*?)\n<\/request>/.exec(raw))?.[1]
      // What the owner wrote, sent along with it, stands under the command and is no part of it.
      const text = inner?.startsWith('!') ? inner.replace(/(?:\n<user_wrote at="[^"\n]*">\n[\s\S]*?\n<\/user_wrote>)+$/, '') : raw
      const files = ask?.type === 'message' && ask.role === 'user' ? (ask.attachments ?? []) : []
      const attached = files.length ? ` [${files.map((a) => a.path).join(', ')}; ${req.show?.(files).length ?? 0} shown]` : ''
      const several = /^!calls (\[[\s\S]*\])$/.exec(text)
      if (several) {
        for (const [name, args] of JSON.parse(several[1])) yield { type: 'item', item: { type: 'function_call', name, arguments: JSON.stringify(args), call_id: `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}` } }
        return
      }
      const call = text.match(/^!tool ([\w-]+)\s*([\s\S]*)$/)
      if (call) {
        yield { type: 'item', item: { type: 'function_call', name: call[1], arguments: call[2] || '{}', call_id: `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}` } }
        return
      }
      // "!bounce a b" writes to bot a, asking it to write to bot b in the same way, and so on, back and forth.
      const bounce = text.match(/^!bounce ([\w-]+) ([\w-]+)$/)
      if (bounce) {
        const args = JSON.stringify({ bot_id: bounce[1], message: `!bounce ${bounce[2]} ${bounce[1]}`, reply_wanted: true })
        yield { type: 'item', item: { type: 'function_call', name: 'message_bot', arguments: args, call_id: `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}` } }
        return
      }
            // "!system" shows the instructions the model was given; "!tools" the tools it was offered.
      if (text === '!system' || text === '!tools') {
        yield { type: 'item', item: { type: 'message', role: 'assistant', text: text === '!system' ? req.instructions : req.tools.map((t) => t.name).join(' ') } }
        return
      }
      if (text === '!seen') {
        const seen = req.items.reduce((n, i) => n + (i.type === 'message' && i.role === 'user' && i.attachments ? (req.show?.(i.attachments).length ?? 0) : 0), 0)
        yield { type: 'item', item: { type: 'message', role: 'assistant', text: `Shown ${seen}` } }
        return
      }
      if (text === '!sent') {
        const lines = req.items.map((i) => (i.type === 'message' ? `${i.role}: ${i.text.replace(/\s+/g, ' ').slice(0, 160)}` : i.type))
        yield { type: 'item', item: { type: 'message', role: 'assistant', text: lines.join('\n') } }
        return
      }
      // Going over what was said on a call that ended (calls.ts): it does what the user asked it to remember, and nothing else.
      if (text.startsWith('A voice call between you and the user has just ended.')) {
        const kept = /^User: .*remember (.*)$/im.exec(text)?.[1]
        yield { type: 'item', item: { type: 'message', role: 'assistant', text: kept ? `Noted after the call: ${kept}` : 'Nothing to do.' } }
        return
      }
      if (text.startsWith('!fail')) throw new Error(text.slice(5).trim() || 'Scripted failure.')
      if (text.startsWith('!slow')) await sleep(4000)
      const said = () => text.split('\n').filter((line) => /^(User|Summary): /.test(line)).map((line) => line.replace(/^Summary: /, '').slice(0, 40))
      // Asked to choose a bot's look, it dresses every bot for travel.
      const look = '{"creature":"cat","color":"sky","hat":"cap","extra":"none","clothes":"orange","emoji":"✈️"}'
      reply = req.instructions === SUMMARISE ? `Summary: ${said().join(' / ').slice(0, 400)}` : req.instructions === CHOOSE_LOOK ? look : text.startsWith('!say ') || text.startsWith('!drip ') ? text.slice(text.indexOf(' ') + 1) : `Echo: ${text}${attached}`
    }
    // "!drip" writes its reply slowly, a word at a time, for a test to stop it part-way.
    const pause = /^!drip /.test((req.items[asked] as { text?: string } | undefined)?.text ?? '') ? 150 : 5
    for (const word of reply.split(/(?<=\s)/)) {
      await sleep(pause)
      yield { type: 'text_delta', delta: word }
    }
    yield { type: 'item', item: { type: 'message', role: 'assistant', text: reply } }
    // What a real model would say it used, at the end of its reply.
    yield { type: 'usage', model: '', input: 12, cached: 0, output: 3 }
  },
}

// The order is the order of preference when a new bot runs on neither what Settings names nor what the main assistant runs on.
const providers: Provider[] = [
  codex, claudeCode, grok, antigravity, opencode,
  localModels, openaiCompat, ...(process.env.OPENKUMI_MOCK ? [mock] : []),
]

export function getProvider(id: string): Provider {
  const p = providers.find((p) => p.id === id)
  if (!p) throw new Error(`Unknown provider "${id}"`)
  return p
}

/** Whether a bot on this provider makes pictures with a tool of its engine's own. */
export const makesPictures = (id: string) => providers.find((p) => p.id === id)?.pictures === true

/**
 * Asks a provider's model one thing, with no tools and nothing kept, and gives back its answer:
 * for small jobs such as choosing a bot's look. Engines run in an empty folder kept for this, out
 * of every bot's way. An empty `model` is the provider's default.
 */
export async function askOnce(
  provider: Provider,
  ask: {
    botId?: string
    model: string
    instructions: string
    text: string
    signal: AbortSignal
    /** The model may search the web, with its provider's own search. It still has no tools of any bot's. */
    webSearch?: boolean
    /** Told what the model says it used, for whoever counts it. */
    used?: (ev: Extract<ModelEvent, { type: 'usage' }>) => void
    /** Told of each web search it made: what it looked for, or the page it read. */
    searched?: (action: { query?: string; url?: string }) => void
  },
): Promise<string> {
  const model = ask.model || (await provider.models())[0]?.id || 'default'
  const cwd = provider.id === 'opencode' && ask.botId ? workspaceDir(ask.botId) : path.join(HOME, 'asks', 'workspace')
  fs.mkdirSync(cwd, { recursive: true })
  const webSearch = ask.webSearch === true
  const events = provider.stream
    ? provider.stream({ model, instructions: ask.instructions, items: [{ type: 'message', role: 'user', source: 'user', text: ask.text }], tools: [], effort: '', webSearch, sessionId: `ask:${crypto.randomUUID()}`, signal: ask.signal })
    : provider.turn!({ botId: ask.botId ?? `ask:${crypto.randomUUID()}`, model, instructions: ask.instructions, input: ask.text, files: [], session: null, cwd, toolsUrl: '', effort: '', webSearch, signal: ask.signal })
  let said = ''
  let streamed = ''
  for await (const ev of events) {
    if (ev.type === 'text_delta') streamed += ev.delta
    else if (ev.type === 'usage') ask.used?.(ev)
    else if (ev.type === 'item' && ev.item.type === 'web_search_call') ask.searched?.((ev.item.action ?? {}) as { query?: string; url?: string })
    // What it said last is its answer: with a search between, what it said before that led up to it.
    else if (ev.type === 'item' && ev.item.type === 'message' && ev.item.role === 'assistant') said = webSearch ? ev.item.text : said + ev.item.text
  }
  return (said || streamed).trim()
}

/** The models of an engine that are its light ones, by what they are called. An engine not named here has none to tell apart. */
const LIGHT: Record<string, RegExp> = { 'claude-code': /haiku/i, codex: /mini|nano/i, grok: /fast|mini/i, antigravity: /hydrogen|flash|lite/i }

/**
 * The model of a provider for small jobs done in the background (a look for a proactive update): its
 * light one, where it has one that is told apart by name, else `own`, what the bot itself runs on.
 */
export async function lightModel(provider: Provider, own: string): Promise<string> {
  const pattern = LIGHT[provider.id]
  if (!pattern) return own
  const models = await provider.models().catch(() => [] as ModelInfo[])
  return models.find((m) => !m.older && (pattern.test(m.id) || pattern.test(m.name)))?.id ?? own
}

/** What each provider's models are called, as last heard: what a bot is told is put together without waiting for a list. */
const named = new Map<string, { at: number; models: ModelInfo[] }>()

/** Learns what a provider's models are called. It is waited for the first time only; after that the list is asked for again now and then, behind what goes on. */
export async function learnModels(provider: Provider) {
  const have = named.get(provider.id)
  const ask = () => provider.models().then((models) => void named.set(provider.id, { at: Date.now(), models }), () => {})
  if (!have) await ask()
  else if (Date.now() - have.at > 10 * 60_000) {
    have.at = Date.now()
    void ask()
  }
}

/** A provider's models as it lists them now, which is also learnt as what they are called. */
export async function listModels(provider: Provider): Promise<ModelInfo[]> {
  const models = await provider.models()
  named.set(provider.id, { at: Date.now(), models })
  return models
}

/**
 * What the model a bot runs on is called, for people ("Claude Opus 5.5"), as far as it is known:
 * the one chosen for it (or for the thread, with `chosen`), or its provider's usual one. Empty
 * when the provider gives it no name of its own.
 */
export function modelName(bot: Pick<Bot, 'provider' | 'model'>, chosen = ''): string {
  const models = named.get(bot.provider)?.models ?? []
  const id = chosen || bot.model
  const name = (id ? models.find((m) => m.id === id) : models[0])?.name ?? id
  return /^default$/i.test(name) ? '' : name
}

/**
 * Every provider, and whether it is on: offered for bots. One is on only when it was found and is
 * ready (installed and signed in, or set up with its address), and the owner has not switched it
 * off; it comes on by itself once it is found.
 */
export function providerInfos(): ProviderInfo[] {
  const off = settings().disabledProviders
  return providers.map((p) => {
    const info = p.info()
    return { ...info, enabled: info.connected && !off.includes(p.id) }
  })
}

/**
 * Whether bots can be called. The voice on a call is a speech model of the owner's ChatGPT plan,
 * which only Codex reaches, and only when it is signed in with ChatGPT: a call needs it whatever
 * the bot itself runs on.
 */
export function callsInfo(): CallsInfo {
  const info = codex.info()
  const no = (reason: string): CallsInfo => ({ available: false, reason })
  if (settings().disabledProviders.includes(codex.id)) return no('Calls use your ChatGPT plan through Codex, which is switched off in Settings, under Providers.')
  if (!info.path) return no(info.detail === 'Checking…' ? 'Checking whether Codex is installed…' : 'Calls use your ChatGPT plan through Codex. Install the Codex CLI on the computer running OpenKumi, then run “codex login” there.')
  if (!info.connected) return no('Calls use your ChatGPT plan through Codex, which is not signed in. Run “codex login” on the computer running OpenKumi.')
  if (!/chatgpt/i.test(info.detail)) return no('Calls need Codex to be signed in with a ChatGPT plan, not an API key. Run “codex login” on the computer running OpenKumi and choose ChatGPT.')
  return { available: true, reason: '' }
}

/** Whether the providers have been looked at since the server started: before that, none of the programs is known to be ready. */
let known = false
const listeners: (() => void)[] = []

/**
 * Calls `fn` each time which providers are ready may have changed: after every look at them, a
 * provider switched on or off, or an address and key given, from the end of the first look on.
 */
export function onProvidersChanged(fn: () => void) {
  listeners.push(fn)
}

/** What the UI was last told of the providers. */
let announced = ''

export function announceProviders() {
  const infos = providerInfos()
  announced = JSON.stringify(infos)
  emit({ type: 'providers', providers: infos, calls: callsInfo() })
  if (!known) return
  for (const fn of listeners) {
    try {
      fn()
    } catch (e) {
      console.error('After the providers changed:', e)
    }
  }
}

/** The look at the providers that is under way, or the last one that was made. */
let looked: Promise<void> | null = null

/** Looks again at the providers that depend on a program installed on this computer, and tells the UI. */
export function refreshProviders(): Promise<void> {
  looked = Promise.all(providers.map((p) => p.refresh?.())).then(() => {
    known = true
    announceProviders()
  })
  return looked
}

/**
 * Looks again at one provider, and tells the UI when it does not stand as it did: a local model
 * server comes and goes, and a program may have been removed or signed out of.
 */
export async function lookAgain(id: string): Promise<void> {
  await getProvider(id).refresh?.()
  if (JSON.stringify(providerInfos()) !== announced) announceProviders()
}

/**
 * Settles once the providers have been looked at since the server started: before that, none of
 * them is known to be connected, whatever is installed.
 */
export const providersLooked = () => looked ?? refreshProviders()

onSettingsChange((now, before) => {
  // A new program path has to be looked at; switching a provider on or off only has to be announced.
  if (now.claudePath !== before.claudePath || now.codexPath !== before.codexPath || now.grokPath !== before.grokPath || now.agyPath !== before.agyPath || now.opencodePath !== before.opencodePath || now.localUrl !== before.localUrl) void refreshProviders()
  else if (now.disabledProviders.join() !== before.disabledProviders.join()) announceProviders()
})
