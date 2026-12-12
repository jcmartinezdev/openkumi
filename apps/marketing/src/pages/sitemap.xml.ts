// The one list of the site's pages for search engines. An article says when it last changed
// (the date in its file, never the day the site was built), and a list of articles says when its
// newest did. A page in every language is listed in each (src/i18n).
import type { APIRoute } from 'astro'
import { LANGUAGES, inEveryLanguage, localized } from '../i18n'
import { changed, comparisons, guides, isoDay, releases } from '../lib/articles'
import { templates, packs } from '@openkumi/shared/templates'
import { superpowers } from '../lib/superpowers'

export const GET: APIRoute = async ({ site }) => {
  const sections = [
    { at: '/changelog', articles: await releases() },
    { at: '/guides', articles: await guides() },
    { at: '/compare', articles: await comparisons() },
  ]
  const english = ['/', '/templates', ...[...templates, ...packs].map((item) => '/templates/' + item.id), '/integrations', ...superpowers.map((power) => `/integrations/${power.id}`), '/your-data', '/open-source', '/privacy', '/imprint']
  const pages: { at: string; day?: string }[] = [...english, ...LANGUAGES.filter(({ id }) => id !== 'en').flatMap(({ id }) => english.filter(inEveryLanguage).map((at) => localized(id, at)))].map((at) => ({ at }))
  // A section with nothing in it yet has no page.
  for (const { at, articles } of sections.filter((section) => section.articles.length)) {
    const days = articles.map((article) => isoDay(changed(article)))
    pages.push({ at, day: days.toSorted().at(-1) }, ...articles.map((article, index) => ({ at: `${at}/${article.id}`, day: days[index] })))
  }
  const xml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
  const urls = pages.map(({ at, day }) => `<url><loc>${xml(new URL(at, site).href)}</loc>${day ? `<lastmod>${day}</lastmod>` : ''}</url>`)
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>\n`, {
    headers: { 'Content-Type': 'application/xml' },
  })
}
