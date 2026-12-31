// App-wide settings, kept in ~/.openkumi/settings.json and changed from the Settings page.
// Only values that differ from the defaults are written, so the file stays small and hand-editable.
import fs from 'node:fs'
import path from 'node:path'
import type { BriefingSettings, CustomTheme, Settings } from '@openkumi/shared'
import type { Language } from '@openkumi/shared/i18n'
import { HOME, emit } from './config.ts'

export const DEFAULTS: Settings = {
  briefing: { bots: null, topics: ['attention', 'replies', 'automations'], schedule: 'daily', time: '07:00', focus: '', team: false },
  lan: false,
  browserChannel: 'chrome',
  defaultProvider: '',
  defaultWebSearch: true,
  defaultShowBrowser: false,
  disabledProviders: [],
  claudePath: '',
  codexPath: '',
  grokPath: '',
  agyPath: '',
  opencodePath: '',
  localUrl: '',
  maxSteps: 80,
  maxSubagents: 8,
  maxDepth: 2,
  botMessages: true,
  hookAddress: '',
  instructionsLimit: 12_000,
  historyLimit: 60_000,
  debugEngines: false,
  autoUpdate: true,
  telemetry: null,
  botSort: 'created',
  botOrder: [],
  hiddenBots: [],
  hiddenChannels: [],
  language: '',
  themes: [],
  // On, until the person switches it (or had emptied the line of a mailbox before: mail/line.ts).
  mailSignature: null,
}

const FILE = path.join(HOME, 'settings.json')

/**
 * The languages the apps are in, by their English names, for what bots are told. The apps' own list
 * is LANGUAGES in packages/shared/src/i18n.ts; the server keeps this one, as it ships without that
 * package's code (test/shipped.test.mjs). A language added there is missing here until it is added.
 */
const LANGUAGES: Record<Language, string> = { en: 'English', es: 'Spanish', de: 'German', fr: 'French', pt: 'Brazilian Portuguese' }

const bool = (v: unknown) => (typeof v === 'boolean' ? v : undefined)
const text = (max: number) => (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined)
const oneOf = (...allowed: string[]) => (v: unknown) => (allowed.includes(v as string) ? (v as string) : undefined)
const whole = (min: number, max: number) => (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : undefined
/** Ids as bots have them (bots.ts), and channels (channels.ts), each once. */
const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x)))].slice(0, 1000) : undefined)

function briefing(value: unknown): BriefingSettings | undefined {
  if (!value || typeof value !== 'object') return
  const { bots, topics, time, schedule, focus, team, excluded, tomorrow, chatTasks } = value as BriefingSettings
  const selected = bots === null ? null : ids(bots)
  if (selected === undefined || !Array.isArray(topics) || typeof focus !== 'string') return
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return
  if (!['off', 'daily', 'weekdays'].includes(schedule)) return
  const included = DEFAULTS.briefing.topics.filter((topic) => topics.includes(topic))
  if (!included.length || (schedule !== 'off' && (selected?.length === 0 || !included.some((topic) => topic !== 'automations')))) return
  return { bots: selected, topics: included, schedule, time, focus: focus.trim().slice(0, 300),
    team: team === true,
    ...(Array.isArray(excluded) && excluded.length ? { excluded: excluded.filter((v) => typeof v === 'string' && /^[a-f0-9]{32}$/.test(v)).slice(0, 500) } : {}),
    ...(tomorrow === false ? { tomorrow } : {}),
    ...(chatTasks === false ? { chatTasks } : {}),
  }
}

/** How many colour themes of their own a person keeps. */
export const MOST_THEMES = 50

/** One of the person's colour themes as it is kept, or null when it is not a whole one. */
export function cleanTheme(item: unknown): CustomTheme | null {
  if (!item || typeof item !== 'object') return null
  const { id, name, color, background, buttons } = item as Record<string, unknown>
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(id)) return null
  if (typeof name !== 'string' || !name.trim() || typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) return null
  return {
    id,
    name: name.trim().slice(0, 40),
    color: color.toLowerCase(),
    background: background === 'plain' || background === 'more' ? background : 'touch',
    buttons: buttons === 'plain' ? 'plain' : 'accent',
  }
}

/** The person's own colour themes, each with an id of its own, a name and a colour; at most MOST_THEMES. */
function themes(v: unknown): CustomTheme[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out = new Map<string, CustomTheme>()
  for (const item of v) {
    const theme = cleanTheme(item)
    if (theme && !out.has(theme.id)) out.set(theme.id, theme)
  }
  return [...out.values()].slice(0, MOST_THEMES)
}

/** What each setting accepts. A value that does not fit is ignored rather than stored. */
const ACCEPT: { [K in keyof Settings]: (v: unknown) => Settings[K] | undefined } = {
  briefing,
  lan: bool,
  browserChannel: oneOf('chrome', 'msedge', 'chromium') as (v: unknown) => Settings['browserChannel'] | undefined,
  defaultProvider: text(40),
  defaultWebSearch: bool,
  defaultShowBrowser: bool,
  disabledProviders: (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 20) : undefined),
  claudePath: text(500),
  codexPath: text(500),
  grokPath: text(500),
  agyPath: text(500),
  opencodePath: text(500),
  localUrl: (v) => (typeof v === 'string' && (!v.trim() || /^https?:\/\//.test(v.trim())) ? v.trim().replace(/\/+$/, '').slice(0, 300) : undefined),
  maxSteps: whole(5, 500),
  maxSubagents: whole(1, 16),
  maxDepth: whole(0, 3),
  botMessages: bool,
  // Apps only call an https address, and the address of a webhook is this with its own end added.
  hookAddress: (v) => (typeof v === 'string' && (!v.trim() || /^https:\/\/[^\s/]+/.test(v.trim())) ? v.trim().replace(/\/+$/, '').slice(0, 300) : undefined),
  instructionsLimit: whole(2000, 60_000),
  historyLimit: whole(2000, 1_000_000),
  debugEngines: bool,
  autoUpdate: bool,
  // Answered once, it is yes or no from then on: there is no going back to not having been asked.
  telemetry: bool,
  botSort: oneOf('created', 'recent', 'manual') as (v: unknown) => Settings['botSort'] | undefined,
  botOrder: ids,
  hiddenBots: ids,
  hiddenChannels: ids,
  language: oneOf('', ...Object.keys(LANGUAGES)) as (v: unknown) => Settings['language'] | undefined,
  themes,
  // Switched, it is on or off from then on: there is no going back to never switched.
  mailSignature: bool,
}

function clean(input: Record<string, unknown>): Partial<Settings> {
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(ACCEPT) as (keyof Settings)[]) {
    if (!(key in input)) continue
    const value = ACCEPT[key](input[key])
    if (value !== undefined) out[key] = value
  }
  return out
}

function load(): Settings {
  try {
    return { ...DEFAULTS, ...clean(JSON.parse(fs.readFileSync(FILE, 'utf8'))) }
  } catch {
    return { ...DEFAULTS }
  }
}

let current = load()
const listeners = new Set<(now: Settings, before: Settings) => void>()

export const settings = () => current

/** The language the person reads OpenKumi in, by its English name ("Spanish"), for what bots are told; "" while no app has said. */
export const theirLanguage = () => (current.language ? LANGUAGES[current.language] : '')

/** Runs `fn` after every change, with the settings as they are now and as they were. */
export function onSettingsChange(fn: (now: Settings, before: Settings) => void) {
  listeners.add(fn)
}

export function updateSettings(patch: Record<string, unknown>): Settings {
  const before = current
  current = { ...current, ...clean(patch) }
  const changed = Object.fromEntries(Object.entries(current).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(DEFAULTS[key as keyof Settings])))
  fs.writeFileSync(FILE, JSON.stringify(changed, null, 2) + '\n')
  emit({ type: 'settings', settings: current })
  listeners.forEach((fn) => fn(current, before))
  return current
}
