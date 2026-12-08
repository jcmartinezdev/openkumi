// The superpowers that ship with the app, read when the site is built from the server's own folder
// of them (apps/server/superpowers), so the website lists exactly what the app offers. The site
// calls them integrations where people look for that word, and superpowers, as the app does,
// everywhere else.
import type { MarkdownInstance } from 'astro'
import order from '../../../server/superpowers/categories.json'
import { words, type Language } from '../i18n'

/** What a superpower says of itself in another language: its folder has it under `translations`. */
type Said = { tagline?: string; can?: string[] }

interface Manifest {
  name: string
  categories?: string[]
  tagline: string
  can: string[]
  /** The app's own service, which the bot signs in to. Know-how has none. */
  mcp?: { url?: string; address?: { example: string } }
  site?: string
  hooks?: { events: { id: string; name: string }[] }
  translations?: Partial<Record<Language, Said>>
}

export interface Superpower {
  /** Its folder's name, which is its address on the site: /integrations/<id>. */
  id: string
  name: string
  tagline: string
  categories: string[]
  can: string[]
  /** Works in an app, which the bot signs in to with an account of its own. */
  app: boolean
  /** Where the app's service is, for an app whose service is at the same address for everyone. */
  service: string | null
  /** The service is one each owner runs themselves, such as at home (Home Assistant), at an address they give. */
  own: boolean
  /** The app runs on the same computer as the bots (T3 Code), rather than on the web. */
  local: boolean
  site: string | null
  /** What the app can call a bot's webhook about. */
  hooks: string[]
  /** The icon, as a data: address for an <img>. */
  icon: string | null
  /** Its page in the app (README.md), which says what to ask it and how it is set up; one may have none, as in the app. It is in English only, as in the app. */
  Content: MarkdownInstance<Record<string, never>>['Content'] | null
  /** Its tagline and what it can do in the other languages, from its folder. */
  translations: Partial<Record<Language, Said>>
}

const manifests = import.meta.glob<Manifest>('../../../server/superpowers/*/superpower.json', { eager: true, import: 'default' })
const icons = import.meta.glob<string>('../../../server/superpowers/*/icon.svg', { eager: true, query: '?raw', import: 'default' })
const readmes = import.meta.glob<MarkdownInstance<Record<string, never>>>('../../../server/superpowers/*/README.md', { eager: true })

export const superpowers: Superpower[] = Object.entries(manifests)
  .map(([file, m]) => {
    const folder = file.slice(0, -'superpower.json'.length)
    const icon = icons[`${folder}icon.svg`]
    return {
      id: folder.split('/').at(-2)!,
      name: m.name,
      tagline: m.tagline,
      categories: m.categories ?? [],
      can: m.can,
      app: !!m.mcp,
      service: m.mcp?.url ? new URL(m.mcp.url).host : null,
      own: !!m.mcp?.address,
      local: !!m.mcp?.url && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(m.mcp.url).hostname),
      site: m.site ?? null,
      hooks: m.hooks?.events.map((e) => e.name) ?? [],
      icon: icon ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(icon)}` : null,
      Content: readmes[`${folder}README.md`]?.Content ?? null,
      translations: m.translations ?? {},
    }
  })
  .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))

/** The groups the app's catalog has, in its order, with how many are in each. */
export const groups = (order as string[])
  .map((name) => ({ name, count: superpowers.filter((p) => p.categories.includes(name)).length }))
  .filter((group) => group.count)

export const apps = superpowers.filter((p) => p.app)
export const knowHow = superpowers.filter((p) => !p.app)

/**
 * A superpower as it reads in `lang`: its tagline and what it can do as its folder has them in that
 * language, else in English, as the app's catalog shows it (catalogInLanguage in
 * packages/client/src/superpowers.ts). Its groups keep their English names, which are their
 * addresses (?group=Work); `groupName` says them.
 */
export function inLanguage(power: Superpower, lang: Language): Superpower {
  const own = lang === 'en' ? undefined : power.translations[lang]
  return { ...power, tagline: own?.tagline ?? power.tagline, can: own?.can ?? power.can }
}

/**
 * What an app can call a bot's webhook about (`hooks` in its superpower.json), by its name in
 * `lang`; one not said here keeps its English name.
 */
export function eventName(name: string, lang: Language): string {
  const { tx } = words(lang)
  switch (name) {
    case 'An issue is created': return tx('webhook event', 'An issue is created')
    case 'An issue is changed': return tx('webhook event', 'An issue is changed')
    case 'An issue is removed': return tx('webhook event', 'An issue is removed')
    case 'A comment is written': return tx('webhook event', 'A comment is written')
    default: return name
  }
}

/** A group of the catalog by its name in `lang`, as the app says it (groupName in packages/client/src/superpowers.ts); one a superpower makes up of its own keeps its name. */
export function groupName(name: string, lang: Language): string {
  const { tx } = words(lang)
  switch (name) {
    case 'Productivity': return tx('catalog group', 'Productivity')
    case 'Work': return tx('catalog group', 'Work')
    case 'Creative': return tx('catalog group', 'Creative')
    case 'Marketing': return tx('catalog group', 'Marketing')
    case 'Travel': return tx('catalog group', 'Travel')
    case 'Everyday': return tx('catalog group', 'Everyday')
    case 'Home': return tx('catalog group', 'Home')
    case 'Fun': return tx('catalog group', 'Fun')
    case 'Other': return tx('catalog group', 'Other')
    default: return name
  }
}
