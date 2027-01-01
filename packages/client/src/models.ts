// The models each provider offers, as the environment reports them: their names, what they are
// for and the reasoning levels they take. Asked for once per provider and kept, so the model
// pickers open with what is already known and fill in the rest. Shared by the desktop app's model
// picker and the phone's model sheet, so both offer the same choices by the same rules.
import { useEffect, useSyncExternalStore } from 'react'
import type { Bot, Effort, ModelInfo, ProviderInfo, RunsOn, Thread } from '@openkumi/shared'
import { t } from '@openkumi/shared/i18n'
import { api, onEnvironmentChange, useStore } from './store'

const known = new Map<string, ModelInfo[]>()
const asking = new Map<string, Promise<void>>()
const listeners = new Set<() => void>()
let version = 0
const changed = () => (version++, listeners.forEach((fn) => fn()))
// Another environment has providers of the same names, with models of its own.
onEnvironmentChange(() => (known.clear(), asking.clear(), changed()))

/** Asks a provider for its models, unless that is already under way. `again` asks even if they are known. */
export function loadModels(provider: string, again = false): Promise<void> {
  if (known.has(provider) && !again) return Promise.resolve()
  let request = asking.get(provider)
  if (!request) {
    // An environment that has not been updated yet names its models by id alone.
    request = api<(ModelInfo | string)[]>('GET', `/api/providers/${provider}/models`)
      .then((list) => void known.set(provider, list.map((m) => (typeof m === 'string' ? { id: m, name: m === 'default' ? 'Default' : m } : m))), () => void (known.has(provider) || known.set(provider, [])))
      .finally(() => (asking.delete(provider), changed()))
    asking.set(provider, request)
  }
  return request
}

const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn))

/** The models of each of these providers, its default first. A provider that has not answered yet is missing. */
export function useModelLists(providers: string[]): Map<string, ModelInfo[]> {
  useSyncExternalStore(subscribe, () => version)
  const wanted = providers.join()
  useEffect(() => {
    for (const provider of wanted ? wanted.split(',') : []) void loadModels(provider)
  }, [wanted])
  return known
}

/** The models a provider offers, its default first. Empty until they have been fetched, or when it is not connected. */
export function useModels(provider: string, connected: boolean | undefined): ModelInfo[] {
  return useModelLists(connected ? [provider] : []).get(provider) ?? []
}

export const EFFORT_LABEL: Record<Exclude<Effort, ''>, string> = { minimal: t('Minimal'), low: t('Low'), medium: t('Medium'), high: t('High'), xhigh: t('Extra High'), max: t('Max') }
/** The reasoning levels to offer for a model: its own when the provider says, else the three most models take. */
export const effortsOf = (model: ModelInfo | undefined): Exclude<Effort, ''>[] => model?.efforts ?? ['low', 'medium', 'high']

/** Ready and switched on: the server refuses a provider that is switched off, also for a bot already on it. */
const usable = (p: ProviderInfo) => p.connected && p.enabled !== false
/** Whether the environment has looked for what there is to run on. Until then ("Checking…") nothing is said to be missing: it may yet be found. */
const looked = (providers: ProviderInfo[]) => providers.length > 0 && !providers.some((p) => p.detail === 'Checking…')

/** Whether no model can answer any bot, as on a new computer with none installed: no provider is ready and switched on. */
export const noModelReady = (providers: ProviderInfo[]): boolean => looked(providers) && !providers.some(usable)

/** What a bot runs on is not there to answer, though something else is: why, and where. */
export interface ModelGone {
  why: 'off' | 'not installed' | 'signed out' | 'not running' | 'not downloaded' | 'not ready'
  /** Missing when the environment has no such provider. */
  provider?: ProviderInfo
  /** The thread was given this model for itself (a run of an automation with its own, a subagent): another one for the bot changes nothing here. */
  own: boolean
}

/** A model's name in full, as Ollama reads it: its own address, "library/" and "latest" can be left out, and capitals make no difference. */
function ollamaName(name: string): string {
  const short = name.trim().toLowerCase().replace(/:local$/, '').replace(/^(https?:\/\/)?registry\.ollama\.ai\//, '').replace(/^library\//, '')
  return /:[^/]*$/.test(short) ? short : `${short}:latest`
}
/** Ollama sends these to its own cloud, so they run without being downloaded ("qwen3:cloud", "qwen3:8b-cloud"). */
const inOllamaCloud = (name: string) => /:([^/:]*-)?cloud$/i.test(name.trim())

/**
 * Whether what answers in a conversation is gone: the program was removed or signed out of, its
 * provider switched off, a local model deleted or not running. The bot stays on it, since its owner
 * chose it or it has answered there, so nothing would answer until it is back or they pick another.
 * Null while it is ready, and while no model is at all (`noModelReady`), which is said instead.
 */
export function modelGone(bot: Pick<Bot, 'provider' | 'model'>, thread: Pick<Thread, 'provider' | 'model'> | undefined, providers: ProviderInfo[]): ModelGone | null {
  if (!looked(providers) || !providers.some(usable)) return null
  // As the server has it (runsOn in apps/server/src/agent.ts).
  const on = thread?.provider ? { provider: thread.provider, model: thread.model } : { provider: bot.provider, model: thread?.model || bot.model }
  const provider = providers.find((p) => p.id === on.provider)
  const gone = (why: ModelGone['why']) => ({ why, provider, own: !!(thread?.provider || thread?.model) })
  if (!provider) return gone('not ready')
  if (provider.connected) {
    if (provider.enabled === false) return gone('off')
    const { models } = provider
    if (!on.model || !models || inOllamaCloud(on.model)) return null
    return models.map(ollamaName).includes(ollamaName(on.model)) ? null : gone('not downloaded')
  }
  if (provider.detail === 'Not installed') return gone('not installed')
  if (provider.detail === 'Installed, not signed in') return gone('signed out')
  // One that runs, with an address but no models, has nothing downloaded.
  if (provider.kind === 'local') return gone(provider.baseUrl ? 'not downloaded' : 'not running')
  return gone('not ready')
}

/** What a conversation says while its bot's model is gone: that it cannot answer and why, how to get that model back, and the button for picking another. */
export function goneWords({ why, provider }: ModelGone, bot: string): { title: string; fix: string; another: string } {
  const names = { bot, provider: provider?.name ?? '' }
  const said = (title: string, fix: string) => ({ title, fix, another: t('Pick another model') })
  switch (why) {
    case 'off': return said(t('{bot} can’t answer: {provider} is switched off.', names), t('Switch it back on in Settings › Providers.'))
    case 'not installed': return said(t('{bot} can’t answer: {provider} isn’t installed.', names), t('Install it again on the computer running OpenKumi.'))
    case 'signed out': return said(t('{bot} can’t answer: {provider} isn’t signed in.', names), t('Sign in to it again on the computer running OpenKumi.'))
    case 'not running': return said(t('{bot} can’t answer: its local model isn’t running.', names), t('Start the program that runs it, such as Ollama or LM Studio.'))
    case 'not downloaded': return said(t('{bot} can’t answer: its local model isn’t installed.', names), t('Install it again on the computer running OpenKumi.'))
    case 'not ready': return said(t('{bot} can’t answer: its model isn’t ready.', names), t('See what it needs in Settings › Providers.'))
  }
}

/** How often a model is looked for while a conversation that has none stays in front. */
const EVERY = 15_000

/**
 * Has the server look for a model (at one provider, when it is known which), now and then every so
 * often, until the function it returns is called. It may be installed or started on another computer
 * than this one, so coming back to the app cannot be what has it looked for.
 */
export function lookForModel(provider?: string): () => void {
  let looking = false
  const look = () => {
    if (looking) return
    looking = true
    api('POST', '/api/providers/check', provider ? { provider } : undefined)
      .catch(() => {})
      .finally(() => (looking = false))
  }
  look()
  const every = setInterval(look, EVERY)
  return () => clearInterval(every)
}

/**
 * Whether there is a model to answer in a conversation: `noModel` when there is none for any bot,
 * `gone` when this bot's is not there. Nothing is sent while either is so. While it is, and the
 * conversation is in front of its owner (`inFront`), the model is looked for, so that it goes on by itself.
 */
export function useModelStanding(bot: Bot | undefined, thread: Thread | undefined, inFront: boolean): { noModel: boolean; gone: ModelGone | null } {
  const providers = useStore((s) => s.providers)
  const connected = useStore((s) => s.connected)
  const noModel = noModelReady(providers)
  const gone = bot ? modelGone(bot, thread, providers) : null
  const provider = providers.find((p) => p.id === (thread?.provider || bot?.provider))
  const id = provider?.id
  // One that is switched off comes back by being switched on, which every app is told of.
  const missing = noModel || (!!gone && gone.why !== 'off')
  // A local model server is often stopped and started, and asking it is quick: it is looked at each time the conversation comes in front.
  const local = provider?.kind === 'local' && !gone
  useEffect(() => {
    if (!connected || !inFront) return
    if (noModel) return lookForModel()
    if (missing && id) return lookForModel(id)
    if (local && id) api('POST', '/api/providers/check', { provider: id }).catch(() => {})
  }, [connected, inFront, noModel, missing, local, id])
  return { noModel, gone }
}

/** One model a bot can be put on, as a picker offers it. */
export interface Choice {
  provider: ProviderInfo
  info: ModelInfo
  /** What is stored for the bot: empty for the provider's own default, so the bot follows it if it changes. */
  model: string
  isDefault: boolean
  /** "<provider>:<model>", as favorites are kept. */
  key: string
}

/** A provider's models as choices. Its first model is its default. */
export function choicesOf(provider: ProviderInfo, models: ModelInfo[], bot: Bot): Choice[] {
  // A model the bot was given that the provider no longer lists is still its model, and is shown.
  const lost = bot.provider === provider.id && bot.model && !models.some((m) => m.id === bot.model) ? [{ id: bot.model, name: bot.model }] : []
  return [...models, ...lost].map((info, i) => ({ provider, info, model: i === 0 ? '' : info.id, isDefault: i === 0, key: `${provider.id}:${i === 0 ? '' : info.id}` }))
}

/** What to save to put a bot on this model. A reasoning level the new model does not take is not carried over to it. */
export function switchTo(bot: Bot, choice: Choice): Partial<Bot> {
  const keeps = !bot.effort || effortsOf(choice.info).includes(bot.effort)
  return { provider: choice.provider.id, model: choice.model, ...(keeps ? {} : { effort: '' }) }
}

/** The model something runs on, of those its provider lists: the provider's first when none is named. */
export const modelOf = (on: Pick<RunsOn, 'model'>, models: ModelInfo[]): ModelInfo | undefined => (on.model ? models.find((m) => m.id === on.model) : models[0])

/**
 * What something runs on, in a few words: its model by name, and how hard it thinks when that was
 * chosen ("Claude Haiku 5.5 · Low"). Until the provider's models are known, the model as it is kept.
 */
export function runsOnLabel(on: RunsOn, lists: Map<string, ModelInfo[]>, providers: ProviderInfo[]): string {
  const info = modelOf(on, lists.get(on.provider) ?? [])
  const name = info && info.name !== 'Default' ? info.name : on.model || t('{provider} default', { provider: providers.find((p) => p.id === on.provider)?.name ?? on.provider })
  return on.effort ? `${name} · ${EFFORT_LABEL[on.effort]}` : name
}
