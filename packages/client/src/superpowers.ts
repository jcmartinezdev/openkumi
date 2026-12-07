// Superpowers in words, the same in every app: what a search found in one, how its files read
// when formatted, and how one a bot has stands, in the few words a list has room for.
import type { Superpower, SuperpowerStatus } from '@openkumi/shared'
import { language, t, tx } from '@openkumi/shared/i18n'

/** A group of the catalog (apps/server/superpowers/categories.json, and "Other") by its name in the language in use; one a superpower makes up of its own keeps its name. */
function groupName(name: string): string {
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

/**
 * The catalog as it is shown in the language in use: each superpower's tagline and what it can do
 * as its folder has them in that language, and its groups by their names there. A group a
 * superpower makes up of its own keeps its name. Searching it then finds what is shown.
 */
export function catalogInLanguage(powers: Superpower[], groups: string[]): { superpowers: Superpower[]; categories: string[] } {
  const lang = language()
  return {
    superpowers: powers.map((power) => {
      const own = power.translations?.[lang]
      return { ...power, tagline: own?.tagline ?? power.tagline, can: own?.can ?? power.can, categories: power.categories.map(groupName) }
    }),
    categories: groups.map(groupName),
  }
}

/** The words looked for, from what was typed. */
export const searchWords = (query: string) => query.toLowerCase().split(/\s+/).filter(Boolean)

/** Whether every word looked for is somewhere in what the superpower says about itself. */
export function matches(power: Superpower, words: string[]): boolean {
  const text = [power.name, power.tagline, ...power.categories, ...power.can].join(' ').toLowerCase()
  return words.every((word) => text.includes(word))
}

/**
 * Where a search found a superpower, when its name and tagline do not show it: a group it is in, or
 * a line of what it can do. A list shows that too, so a match never looks like a mistake.
 */
export function foundIn(power: Superpower, words: string[]): { group?: string; can?: string } {
  const has = (text: string) => words.every((word) => text.toLowerCase().includes(word))
  if (!words.length || has(`${power.name} ${power.tagline}`)) return {}
  const can = power.can.find(has)
  if (can) return { can }
  return { group: power.categories.find((c) => words.some((word) => c.toLowerCase().includes(word))) }
}

/**
 * A superpower's files are written with their lines wrapped for reading as text; shown formatted,
 * each paragraph and list item is one flowing piece. Code, tables and headings stay as they are.
 */
export function unwrap(text: string): string {
  const out: string[] = []
  let code = false
  for (const line of text.split('\n')) {
    const fence = /^\s*(```|~~~)/.test(line)
    const prev = out.at(-1) ?? ''
    const joins = !code && !fence && line.trim() && prev.trim() && !/^\s*(```|~~~|#|\|)/.test(prev) && !/^\s*([-*+>#|]|\d+\.\s)/.test(line)
    if (joins) out[out.length - 1] = `${prev} ${line.trim()}`
    else out.push(line)
    if (fence) code = !code
  }
  return out.join('\n')
}

/** An address the owner gave for a service, as a line has room for it: without its http:// or https://. */
export const shortAddress = (address: string) => address.replace(/^https?:\/\//, '')

/** How one a bot has stands, settled or not. */
export type Standing = { words: string; tone: 'ok' | 'bad' | 'muted'; settled: boolean }

/**
 * How a superpower a bot has stands, in the words a list has room for: the bot's settings and the
 * catalog say it the same way. A skill is simply active; an app is signed in (or connected) with
 * its tools, being connected, signed out, or not working.
 */
export function shortStanding(power: Superpower, status: SuperpowerStatus | undefined): Standing {
  if (!power.service) return { words: t('Active'), tone: 'ok', settled: true }
  if (status?.state === 'connected') {
    const count = status.tools
    const words = status.signedIn ? t('{count, plural, one {Signed in · # tool} other {Signed in · # tools}}', { count }) : t('{count, plural, one {Connected · # tool} other {Connected · # tools}}', { count })
    return { words, tone: 'ok', settled: true }
  }
  if (status?.state === 'needs-login') return { words: t('Not signed in'), tone: 'bad', settled: true }
  if (status?.state === 'error') return { words: t('Not working'), tone: 'bad', settled: true }
  return { words: t('Connecting…'), tone: 'muted', settled: false }
}

/** What a catalog's Active chip is chosen as, beside its groups: a name no group has. */
export const ACTIVE = ':active'

/** Whether one a bot has needs its owner: signed out, or not working. */
export const needsOwner = (status: SuperpowerStatus | undefined) => status?.state === 'needs-login' || status?.state === 'error'

/**
 * The ones the Active chip lists, in the catalog's order, but with those that need their owner
 * first, as the list says they do (`needs`). The catalog for every bot says nothing of that, and
 * keeps its order.
 */
export function activeList(powers: Superpower[], active: (power: Superpower) => boolean, needs: (power: Superpower) => boolean = () => false): Superpower[] {
  const on = powers.filter(active)
  return [...on.filter(needs), ...on.filter((power) => !needs(power))]
}
