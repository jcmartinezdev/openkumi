// What it means that OpenKumi is open source, as plain Markdown at /open-source.md (and in each
// language, at /es/open-source.md, /fr/open-source.md…): the same words as the page
// (lib/open-source.ts), with links from the site's root made whole.
import type { APIRoute } from 'astro'
import { everyLanguage, words, type Language } from '../../i18n'
import { ADDRESSES, ANSWER, FAQ, linkLabel, NOT_OURS, PARTS, PLACES, SOURCE_COMMANDS, SOURCE_MORE, SOURCE_NOTES, TERMS, TERMS_NOTE, TITLE, USES } from '../../lib/open-source'
import { SITE } from '../../lib/release-text'
import { GITHUB_URL, LICENSE_URL, SITE_NAME } from '../../lib/site'

export const getStaticPaths = everyLanguage

/** A link from the site's root works on the site, and not where this file is read. */
const whole = (text: string) => text.replace(/\]\(\//g, `](${SITE}/`)
const href = (to: string) => (to.startsWith('/') ? SITE + to : to)

export const GET: APIRoute = ({ props }) => {
  const { lang } = props as { lang: Language }
  const { t, link } = words(lang)
  /** A text from lib/open-source.ts in the page's language. */
  const say = (text: string) => t(text, ADDRESSES)
  const text = [
    `# ${t(TITLE)}`,
    '',
    t(ANSWER),
    '',
    `- ${t('This page: {address}', { address: `${SITE}${link('/open-source')}` })}`,
    `- ${t('License: MIT, {address}', { address: LICENSE_URL })}`,
    `- ${t('Source: {address}', { address: GITHUB_URL })}`,
    '',
    `## ${t('What the MIT License says')}`,
    '',
    ...TERMS.map((term) => `- **${t(term.title)}.** ${say(term.text)}`),
    '',
    say(TERMS_NOTE),
    '',
    `## ${t('What it means for you')}`,
    ...USES.flatMap((use) => [
      '',
      `### ${t(use.who)}: ${t(use.title)}`,
      '',
      ...use.text.flatMap((line) => [say(line), '']),
      ...(use.ticks ? [...use.ticks.map((tick) => `- ${say(tick)}`), ''] : []),
      `[${linkLabel(lang, use.link)}](${href(link(use.link.href))})`,
    ]),
    '',
    `## ${t('What is in the code')}`,
    '',
    t('All of {name} is in one repository, {address}:', { name: SITE_NAME, address: GITHUB_URL }),
    '',
    `| ${t('Folder')} | ${t('What it is')} |`,
    '| --- | --- |',
    ...PARTS.map((part) => `| \`${part.folder}\` | ${t(part.what)} |`),
    '',
    ...PLACES.map((place) => `- **[${t(place.name)}](${place.href}).** ${say(place.text)}`),
    '',
    `### ${t('Run it from the source')}`,
    '',
    t('You do not need to build {name} to use it: the installers are the same code. To read it, change it or try a change:', { name: SITE_NAME }),
    '',
    '```sh',
    ...SOURCE_COMMANDS,
    '```',
    '',
    ...SOURCE_NOTES.map((note) => `- ${say(note)}`),
    '',
    `[${linkLabel(lang, SOURCE_MORE)}](${SOURCE_MORE.href})`,
    '',
    say(NOT_OURS),
    '',
    `## ${t('Questions')}`,
    ...FAQ.flatMap((item) => ['', `### ${t(item.question)}`, '', say(item.answer)]),
    '',
  ]
  return new Response(whole(text.join('\n')), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } })
}
