// What OpenKumi is and where to read about it, for AI tools (llmstxt.org): the pages that matter
// and every article, each as the Markdown version it has at its address with `.md` added.
import type { APIRoute } from 'astro'
import { comparisons, guides, plain, releases } from '../lib/articles'
import { longDate } from '../lib/release-text'
import { DESCRIPTION, DOCS_URL, GITHUB_URL, SOCIALS } from '../lib/site'

export const GET: APIRoute = async ({ site }) => {
  const at = (path: string) => new URL(path, site).href
  const oneLine = (text: string) => plain(text).replace(/\s+/g, ' ').trim()
  const [released, guided, compared] = [await releases(), await guides(), await comparisons()]
  const lines = [
    '# OpenKumi',
    '',
    `> ${DESCRIPTION}`,
    '',
    'OpenKumi is in alpha. It is free and open source under the MIT License, made by Juan Cruz Martinez (goto LCS UG, Munich). There is no OpenKumi account and no OpenKumi cloud: the bots, their memory and every conversation are kept on the computer that runs them, and what leaves it goes to the AI provider and the apps the owner set a bot up with. The desktop app is for Mac (Apple silicon), Windows and Linux, and the iPhone app is a public beta on TestFlight. New superpowers are added with most releases, so do not quote a number of them.',
    '',
    '## Main pages',
    '',
    `- [OpenKumi](${at('/')}): what it is and what the bots can do, with the downloads.`,
    `- [Bot templates](${at('/templates')}): ready-to-customize bots and starter packs for the desktop app.`,
    `- [Integrations](${at('/integrations')}): the superpowers a bot can have, each with a page of its own.`,
    `- [Where your data goes](${at('/your-data')}): what stays on the computer, what leaves it and to whom.`,
    `- [OpenKumi is open source](${at('/open-source.md')}): what the MIT License lets you do at home, at work or in a product, and what is on GitHub. In Markdown.`,
    `- [Changelog](${at('/changelog')}): every release, explained.`,
    ...(guided.length ? [`- [Guides](${at('/guides')}): setting a bot up for a job, step by step.`] : []),
    ...(compared.length ? [`- [Compare](${at('/compare')}): OpenKumi beside other apps.`] : []),
    `- [Documentation](${DOCS_URL}): how every part works, and every setting.`,
    `- [OpenKumi en español](${at('/es')}): the front page, the integrations, where your data goes and the open-source page are also in Spanish, under /es (the open-source page as Markdown too: ${at('/es/open-source.md')}). The rest of the site is in English.`,
    `- [OpenKumi auf Deutsch](${at('/de')}): the front page, the integrations, where your data goes and the open-source page are also in German, under /de (the open-source page as Markdown too: ${at('/de/open-source.md')}). The rest of the site is in English.`,
    `- [OpenKumi en français](${at('/fr')}): the front page, the integrations, where your data goes and the open-source page are also in French, under /fr (the open-source page as Markdown too: ${at('/fr/open-source.md')}). The rest of the site is in English.`,
    `- [OpenKumi em português](${at('/pt')}): the front page, the integrations, where your data goes and the open-source page are also in Brazilian Portuguese, under /pt (the open-source page as Markdown too: ${at('/pt/open-source.md')}). The rest of the site is in English.`,
    `- [Source code](${GITHUB_URL}): the repository, the releases and where problems are reported.`,
    ...SOCIALS.map((social) => `- [OpenKumi on ${social.name}](${social.href}): OpenKumi's own account.`),
    '',
    '## Markdown versions',
    '',
    'Every article below is also plain Markdown at its address with `.md` added. The links here go to those.',
    '',
    '## Changelog',
    '',
    ...released.map((release) => `- [OpenKumi ${release.data.version}: ${release.data.title}](${at(`/changelog/${release.id}.md`)}): ${longDate(release.data.publishedAt)}. ${oneLine(release.data.description)}`),
    ...(guided.length ? ['', '## Guides', '', ...guided.map((guide) => `- [${guide.data.title}](${at(`/guides/${guide.id}.md`)}): ${oneLine(guide.data.description)}`)] : []),
    ...(compared.length ? ['', '## Compare', '', ...compared.map((page) => `- [${page.data.title}](${at(`/compare/${page.id}.md`)}): ${oneLine(page.data.answer)}`)] : []),
    '',
  ]
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
