// Looks over the built site (dist/) for what a build alone does not catch: every article has
// its page, its Markdown version, a line in the sitemap and one in llms.txt; every page says
// what it is in a description short enough for search results; and no link on the site leads
// to a page that is not there. A page in every language is there in each, says where the others
// are, and every text it shows has its translation (scripts/translations.mjs). The site counts its
// visits with the apps' own PostHog key.
//   npm run check -w @openkumi/marketing     (builds first)
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { translationProblems } from './translations.mjs'

const here = path.resolve(import.meta.dirname, '..')
const dist = path.join(here, 'dist')
const SITE = 'https://openkumi.ai'
/** The languages the site is in (src/i18n): English at the root, each other under its own address (/es, /de, /fr, /pt). */
const LANGUAGES = ['en', 'es', 'de', 'fr', 'pt']
const wrong = []
const read = (file) => fs.readFileSync(path.join(dist, file), 'utf8')
const exists = (file) => fs.existsSync(path.join(dist, file))
/** The fields at the top of an article, as the site reads them. */
const fieldsOf = (file) => YAML.parse(/^---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(file, 'utf8'))?.[1] ?? '') ?? {}

const sitemap = read('sitemap.xml')
const llms = read('llms.txt')
const listed = new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]))

// The articles: one folder each under content/<section>.
let articles = 0
for (const section of ['changelog', 'guides', 'compare']) {
  const folder = path.join(here, 'content', section)
  const slugs = fs.existsSync(folder) ? fs.readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name) : []
  for (const slug of slugs) {
    articles++
    const at = `/${section}/${slug}`
    if (!exists(`${at}/index.html`)) wrong.push(`${at} has no page`)
    if (!exists(`${at}.md`)) wrong.push(`${at} has no Markdown version`)
    else if (!read(`${at}.md`).startsWith('# ')) wrong.push(`${at}.md does not start with its title`)
    if (!listed.has(SITE + at)) wrong.push(`${at} is not in the sitemap`)
    if (!llms.includes(`${SITE}${at}.md`)) wrong.push(`${at} is not in llms.txt`)
    if (exists(`${at}/index.html`) && !read(`${at}/index.html`).includes(`href="${SITE}${at}.md"`)) wrong.push(`${at} does not point to its Markdown version`)
    // A comparison with one other app has a picture of its own (npm run cards), and a shared link shows it.
    const vs = section === 'compare' && fieldsOf(path.join(folder, slug, 'index.md')).kind === 'vs'
    if (vs && exists(`${at}/index.html`) && !/<meta property="og:image" content="[^"]*\/_astro\/[^"]+\.png"/.test(read(`${at}/index.html`))) wrong.push(`${at} has no picture of its own for shared links: run npm run cards and set card: ./card.png`)
  }
  // A section's list is there when it has something to list, and only then.
  if (slugs.length > 0 !== exists(`${section}/index.html`)) wrong.push(slugs.length ? `/${section} has articles but no page` : `/${section} has a page but no articles`)
  if (slugs.length > 0 !== listed.has(`${SITE}/${section}`)) wrong.push(`/${section} is ${slugs.length ? 'missing from' : 'wrongly in'} the sitemap`)
}

// The pages that are not articles and have a Markdown version all the same.
for (const at of LANGUAGES.map((lang) => (lang === 'en' ? '/open-source' : `/${lang}/open-source`))) {
  if (!exists(`${at}.md`) || !read(`${at}.md`).startsWith('# ')) wrong.push(`${at} has no Markdown version that starts with its title`)
  if (!listed.has(SITE + at)) wrong.push(`${at} is not in the sitemap`)
  if (!llms.includes(`${SITE}${at}.md`)) wrong.push(`${at} is not in llms.txt`)
  if (exists(`${at}/index.html`) && !read(`${at}/index.html`).includes(`href="${SITE}${at}.md"`)) wrong.push(`${at} does not point to its Markdown version`)
}

// Every page.
const pages = []
;(function walk(folder) {
  for (const entry of fs.readdirSync(path.join(dist, folder), { withFileTypes: true })) {
    const file = path.join(folder, entry.name)
    if (entry.isDirectory()) walk(file)
    else if (entry.name.endsWith('.html')) pages.push(file)
  }
})('')
// Only a directory's index is served at its short address. A file such as chef.html
// is served at /chef.html, so a link to /chef must have chef/index.html behind it.
const pageAddress = (file) => `/${file}`.replace(/\/index\.html$/, '') || '/'
const addresses = new Set(pages.map(pageAddress))
for (const file of pages) {
  const html = read(file)
  const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? ''
  const length = description.replace(/&#\d+;|&\w+;/g, '.').length
  // The pages written before this check have longer ones, which search engines cut: only what is new is held to it.
  const held = /^(changelog|guides|compare)\//.test(file)
  if (!description) wrong.push(`/${file} has no description`)
  else if (held && length > 160) wrong.push(`/${file}: its description is ${length} characters, and search results show about 160`)
  for (const [, block] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      JSON.parse(block)
    } catch {
      wrong.push(`/${file}: its schema.org data is not valid JSON`)
    }
  }
  // A link to this site, however it is written: from the root, with the site's name, or from the page it is on.
  const from = new URL(pageAddress(file), SITE)
  for (const [, href] of html.matchAll(/<a\b[^>]*\shref="([^"]*)"/g)) {
    if (/^(#|mailto:|tel:|data:)/.test(href) || !URL.canParse(href.replace(/&amp;/g, '&'), from)) continue
    const url = new URL(href.replace(/&amp;/g, '&'), from)
    if (url.origin !== SITE) continue
    const to = decodeURIComponent(url.pathname).replace(/\/$/, '') || '/'
    if (!addresses.has(to) && !exists(to)) wrong.push(`/${file} links to ${href}, which is not there`)
  }
}

// The pages in every language (src/i18n): each is there in all of them, and says where the others are.
const inEvery = ['index.html', 'integrations/index.html', 'your-data/index.html', 'open-source/index.html', ...pages.filter((file) => /^integrations\/[^/]+\/index\.html$/.test(file))]
for (const file of inEvery) {
  const at = `/${file}`.replace(/\/?index\.html$/, '')
  for (const lang of LANGUAGES) {
    const own = lang === 'en' ? file : `${lang}/${file}`
    if (!exists(own)) {
      wrong.push(`/${own.replace(/\/?index\.html$/, '')} is missing: ${at || '/'} is in every language`)
      continue
    }
    const html = read(own)
    if (!html.includes(`<html lang="${lang}"`)) wrong.push(`/${own}: its <html> does not say it is in ${lang}`)
    if (!html.includes(`hreflang="x-default" href="${SITE}${at || '/'}"`)) wrong.push(`/${own} does not name its English as the default (x-default)`)
    for (const other of LANGUAGES) {
      const there = other === 'en' ? at || '/' : `/${other}${at}`
      if (!html.includes(`hreflang="${other}" href="${SITE}${there === '/' ? '/' : there}"`)) wrong.push(`/${own} does not say where it is in ${other} (${there})`)
    }
  }
}
wrong.push(...(await translationProblems()))

// The website counts its visits in the project the apps' usage reports go to (src/lib/analytics.ts).
const keyIn = (file, pattern) => pattern.exec(fs.readFileSync(path.resolve(here, file), 'utf8'))?.[1]
const siteKey = keyIn('src/lib/analytics.ts', /ANALYTICS_KEY = '([^']+)'/)
const appKey = keyIn('../server/src/telemetry.ts', /PROJECT_KEY = '([^']+)'/)
if (!siteKey || siteKey !== appKey) wrong.push(`src/lib/analytics.ts counts with the key ${siteKey}, and the apps' reports go with ${appKey} (apps/server/src/telemetry.ts): they are meant to be the same project`)

if (wrong.length) {
  console.error(`The built website has ${wrong.length} thing${wrong.length === 1 ? '' : 's'} wrong:\n${[...new Set(wrong)].map((line) => `  - ${line}`).join('\n')}`)
  process.exit(1)
}
console.log(`The built website is in order: ${pages.length} pages, ${articles} article${articles === 1 ? '' : 's'}, each with its Markdown version, in the sitemap and in llms.txt.`)
