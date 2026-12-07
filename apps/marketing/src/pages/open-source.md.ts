// What it means that OpenKumi is open source, as plain Markdown at /open-source.md: the same words
// as the page (lib/open-source.ts), with links from the site's root made whole.
import type { APIRoute } from 'astro'
import { ANSWER, FAQ, NOT_OURS, PARTS, PLACES, SOURCE_COMMANDS, SOURCE_MORE, SOURCE_NOTES, TERMS, TERMS_NOTE, TITLE, USES } from '../lib/open-source'
import { SITE } from '../lib/release-text'
import { GITHUB_URL, LICENSE_URL } from '../lib/site'

/** A link from the site's root works on the site, and not where this file is read. */
const whole = (text: string) => text.replace(/\]\(\//g, `](${SITE}/`)
const href = (to: string) => (to.startsWith('/') ? SITE + to : to)

export const GET: APIRoute = () => {
  const text = [
    `# ${TITLE}`,
    '',
    ANSWER,
    '',
    `- This page: ${SITE}/open-source`,
    `- License: MIT, ${LICENSE_URL}`,
    `- Source: ${GITHUB_URL}`,
    '',
    '## What the MIT License says',
    '',
    ...TERMS.map((term) => `- **${term.title}.** ${term.text}`),
    '',
    TERMS_NOTE,
    '',
    '## What it means for you',
    ...USES.flatMap((use) => [
      '',
      `### ${use.who}: ${use.title}`,
      '',
      ...use.text.flatMap((line) => [line, '']),
      ...(use.ticks ? [...use.ticks.map((tick) => `- ${tick}`), ''] : []),
      `[${use.link.label}](${href(use.link.href)})`,
    ]),
    '',
    '## What is in the code',
    '',
    `All of OpenKumi is in one repository, ${GITHUB_URL}:`,
    '',
    '| Folder | What it is |',
    '| --- | --- |',
    ...PARTS.map((part) => `| \`${part.folder}\` | ${part.what} |`),
    '',
    ...PLACES.map((place) => `- **[${place.name}](${place.href}).** ${place.text}`),
    '',
    '### Run it from the source',
    '',
    'You do not need to build OpenKumi to use it: the installers are the same code. To read it, change it or try a change:',
    '',
    '```sh',
    ...SOURCE_COMMANDS,
    '```',
    '',
    ...SOURCE_NOTES.map((note) => `- ${note}`),
    '',
    `[${SOURCE_MORE.label}](${SOURCE_MORE.href})`,
    '',
    NOT_OURS,
    '',
    '## Questions',
    ...FAQ.flatMap((item) => ['', `### ${item.question}`, '', item.answer]),
    '',
  ]
  return new Response(whole(text.join('\n')), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } })
}
