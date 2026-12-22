// The articles under content/, read once per build: the releases of the changelog, the guides and
// the comparisons. What the pages, the menu, the sitemap and llms.txt show all comes from here.
import fs from 'node:fs'
import { getCollection, type CollectionEntry } from 'astro:content'
import { featureIds, fixCount, newestFirst, releaseSlug } from './release-text'
import { superpowers } from './superpowers'

export type Release = CollectionEntry<'changelog'>
export type Guide = CollectionEntry<'guides'>
export type Comparison = CollectionEntry<'compare'>

/** The day an article last changed in what it says: what search engines are told. */
export const changed = (entry: { data: { publishedAt: Date; updatedAt?: Date } }) => entry.data.updatedAt ?? entry.data.publishedAt
export const isoDay = (date: Date) => date.toISOString().slice(0, 10)

/** Whether a section has an article yet. Asking for the articles of one that has none is answered with a warning on every page. */
const any = (section: string) => fs.existsSync(`content/${section}`) && fs.readdirSync(`content/${section}`, { withFileTypes: true }).some((entry) => entry.isDirectory())
/** A folder's name is its article's address, so it is small letters, digits and dashes, and nothing an address or a sitemap would have to escape. */
function named<T extends { id: string }>(section: string, all: T[]): T[] {
  const odd = all.filter((entry) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(entry.id)).map((entry) => entry.id)
  if (odd.length) throw new Error(`content/${section}: a folder's name is its address, in small letters, digits and dashes. Not so: ${odd.join(', ')}.`)
  return all
}
/** Reads a section once for the whole build, however many pages ask. */
function once<T>(read: () => Promise<T>): () => Promise<T> {
  let reading: Promise<T> | undefined
  return () => (reading ??= read())
}

/** Every release, newest first. A file that does not agree with itself stops the build here. */
export const releases = once(async (): Promise<Release[]> => {
  if (!any('changelog')) return []
  const all = named('changelog', await getCollection('changelog'))
  for (const release of all) {
    const { version, features } = release.data
    if (release.id !== releaseSlug(version)) throw new Error(`content/changelog/${release.id} says it is version ${version}: its folder should be called ${releaseSlug(version)}.`)
    const [written, listed] = [featureIds(release.body ?? ''), features.map((feature) => feature.id)]
    const twice = listed.filter((id, index) => listed.indexOf(id) !== index)
    if (twice.length) throw new Error(`content/changelog/${release.id}: "features" lists ${[...new Set(twice)].join(', ')} more than once. Each feature has an id of its own.`)
    if (written.join() !== listed.join()) {
      throw new Error(`content/changelog/${release.id}: "features" at the top lists [${listed.join(', ')}], and the text has ::::feature blocks for [${written.join(', ')}]. They have to be the same, in the same order.`)
    }
  }
  return all.sort((a, b) => newestFirst(a.data.version, b.data.version))
})

/** "3 new things, 1 fix". */
export function counts(release: Release): string {
  const [news, fixes] = [release.data.features.length, fixCount(release.body ?? '')]
  return [`${news} new thing${news === 1 ? '' : 's'}`, ...(fixes ? [`${fixes} fix${fixes === 1 ? '' : 'es'}`] : [])].join(', ')
}

export const GUIDE_TYPES = { start: 'Getting started', setup: 'Setting up', automation: 'Automation', superpower: 'Superpowers' } as const
export type GuideType = keyof typeof GUIDE_TYPES
/** Each kind's colour, its soft colour for labels, and its icon (components/Icon.astro), in /guides. */
export const GUIDE_LOOKS: Record<GuideType, { color: string; soft: string; icon: string }> = {
  start: { color: 'var(--lemon)', soft: 'var(--lemon-soft)', icon: 'spark' },
  setup: { color: 'var(--sky)', soft: 'var(--sky-soft)', icon: 'wrench' },
  automation: { color: 'var(--berry)', soft: 'var(--berry-soft)', icon: 'clock' },
  superpower: { color: 'var(--mint)', soft: 'var(--mint-soft)', icon: 'bolt' },
}

/** Every guide, newest first. One that names a superpower the app does not have stops the build. */
export const guides = once(async (): Promise<Guide[]> => {
  if (!any('guides')) return []
  const all = named('guides', await getCollection('guides'))
  for (const guide of all) {
    const unknown = guide.data.superpowers.filter((id) => !superpowers.some((power) => power.id === id))
    if (unknown.length) throw new Error(`content/guides/${guide.id}: the app has no superpower called ${unknown.join(', ')}.`)
  }
  return all.sort((a, b) => b.data.publishedAt.getTime() - a.data.publishedAt.getTime())
})

/** For how long a comparison stands before what it says of the other app has to be read again. */
const CHECK_EVERY_DAYS = 90

/** Every comparison, the ones with one other app first. */
export const comparisons = once(async (): Promise<Comparison[]> => {
  if (!any('compare')) return []
  const all = named('compare', await getCollection('compare'))
  const topics = new Set((await getCollection('facts')).map((fact) => fact.id))
  for (const page of all) {
    if (page.data.kind === 'vs' && !page.data.rival) throw new Error(`content/compare/${page.id} is a "vs" page and names no rival.`)
    const unknown = page.data.rows.filter((row) => !topics.has(row.topic)).map((row) => row.topic)
    if (unknown.length) throw new Error(`content/compare/${page.id}: content/compare/openkumi.yml has no topic called ${unknown.join(', ')}.`)
    const age = (Date.now() - page.data.checkedAt.getTime()) / 86_400_000
    if (age > CHECK_EVERY_DAYS) console.warn(`[compare] ${page.id} was last checked ${Math.round(age)} days ago: read its sources again and set checkedAt.`)
  }
  // A list links each app with `compare` to that comparison, and its picture shows that comparison's logo (scripts/cards.mjs).
  const pictured = new Set(all.filter((page) => page.data.kind === 'vs').map((page) => page.id))
  for (const page of all) {
    const missing = page.data.apps.filter((app) => app.compare && !pictured.has(app.compare)).map((app) => app.compare)
    if (missing.length) throw new Error(`content/compare/${page.id}: there is no comparison with one other app called ${missing.join(', ')}.`)
  }
  const featured = all.filter((page) => page.data.featured)
  if (featured.length > 1) throw new Error(`Only one comparison can be featured: ${featured.map((page) => page.id).join(', ')} all say \`featured: true\`.`)
  return all.sort((a, b) => Number(b.data.featured) - Number(a.data.featured) || Number(a.data.kind !== 'vs') - Number(b.data.kind !== 'vs') || a.data.title.localeCompare(b.data.title))
})

/** Bold, `code` and links in a line from the top of a file, where whole Markdown would be too much. */
export function inline(text: string): string {
  const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return safe.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g, '<a href="$2">$1</a>')
}
/** The same line without its marks, for places that show plain text. */
export const plain = (text: string) => text.replace(/`([^`]+)`/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
