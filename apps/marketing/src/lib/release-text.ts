// A release's article as plain Markdown, for the two places that cannot show its boxes and
// pictures: its `.md` version on the site (pages/changelog/[slug].md.ts), which AI tools read, and
// the notes of its GitHub release (scripts/release-notes.mjs). Nothing of Astro's is used here,
// so the release's own script can run it.
import { whereList } from '../markdown/words.ts'

export const SITE = 'https://openkumi.ai'
export const DOCS = 'https://docs.openkumi.ai'
export const REPO = 'https://github.com/jcmartinezdev/openkumi'

export interface ReleaseFeature {
  id: string
  title: string
  short: string
  on: string[]
  prs?: number[]
  docs?: string
  docsLabel?: string
}
/** The fields at the top of a release's file that its plain versions are made from. */
export interface ReleaseMeta {
  version: string
  title: string
  description: string
  intro: string
  summary: string[]
  features: ReleaseFeature[]
  data: string
  publishedAt: Date
}

/** `0-0-17`, the folder and the address of release `0.0.17`. */
export const releaseSlug = (version: string) => version.replaceAll('.', '-')
export const releaseUrl = (version: string) => `${SITE}/changelog/${releaseSlug(version)}`
/** Newest first, by the numbers of the version and not by its letters (0.0.10 is after 0.0.9). */
export const newestFirst = (a: string, b: string) => {
  const [x, y] = [a, b].map((version) => version.split('.').map(Number))
  for (let i = 0; i < 3; i++) if (x![i] !== y![i]) return y![i]! - x![i]!
  return 0
}
/** "4 December 2026". The dates in the files are days, not moments, so no time zone moves them. */
export const longDate = (date: Date) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** A piece of the text: lines of Markdown, or a box (`:::name[label]{id="…"}`) with pieces in it. */
export type Piece = { lines: string[] } | { box: string; label: string; id: string; inside: Piece[] }

const FENCE = /^(:{3,})\s*([a-z]+)?(?:\[([^\]]*)\])?(?:\{([^}]*)\})?\s*$/

/**
 * Which lines are code: inside a fenced block, its fences included. As CommonMark has it, a block
 * opens with three or more ``` or ~~~ (a ``` line with another ` after it is not one), and only the
 * same character, as many or more and nothing after, closes it. One opened in a list item, indented,
 * also ends with the item: at the first line that is not blank and is indented less than its fence.
 */
export function codeLines(lines: string[]): boolean[] {
  let fence: { char: string; length: number; indent: number } | null = null
  return lines.map((line) => {
    const marker = /^(\s*)(`{3,}|~{3,})(.*)$/.exec(line)
    if (fence) {
      const indent = /^\s*/.exec(line)![0].length
      if (fence.indent > 0 && line.trim() && indent < fence.indent) fence = null
      else {
        if (marker && marker[2][0] === fence.char && marker[2].length >= fence.length && !marker[3].trim()) fence = null
        return true
      }
    }
    if (marker && !(marker[2][0] === '`' && marker[3].includes('`'))) {
      fence = { char: marker[2][0], length: marker[2].length, indent: marker[1].length }
      return true
    }
    return false
  })
}

/** The text of an article, taken apart at its boxes. A box left open, or closed twice, is an error. */
export function pieces(body: string): Piece[] {
  const top: Piece[] = []
  const open: { inside: Piece[] }[] = [{ inside: top }]
  const lines = body.split('\n')
  const code = codeLines(lines)
  for (const [n, line] of lines.entries()) {
    // Inside a code block, a line of colons is code.
    const fence = code[n] ? null : FENCE.exec(line)
    const into = open.at(-1)!.inside
    if (!fence) {
      const last = into.at(-1)
      if (last && 'lines' in last) last.lines.push(line)
      else into.push({ lines: [line] })
    } else if (fence[2]) {
      const box = { box: fence[2], label: fence[3] ?? '', id: /id="([^"]*)"/.exec(fence[4] ?? '')?.[1] ?? '', inside: [] }
      into.push(box)
      open.push(box)
    } else {
      if (open.length === 1) throw new Error(`A line of colons closes a box, but none is open: "${line}"`)
      open.pop()
    }
  }
  if (open.length > 1) throw new Error('A box is opened with ":::" and never closed.')
  return top
}

/** The ids of the `::::feature` blocks, in the order they are written. */
export const featureIds = (body: string) => pieces(body).flatMap((piece) => ('box' in piece && piece.box === 'feature' ? [piece.id] : []))
/** How many lines the list under "## Fixes" has. */
export function fixCount(body: string): number {
  const fixes = /^## Fixes\s*$([\s\S]*?)(?=^## |^:::|(?![\s\S]))/m.exec(body)?.[1] ?? ''
  return fixes.split('\n').filter((line) => /^[-*] /.test(line)).length
}

const PICTURE = /^!\[([^\]]*)\]\([^)]*\)\s*$/
const POWER = /^::superpower\{id="([^"]+)"\}\s*$/
const VIDEO = /^::video(?:\[([^\]]*)\])?\{src="([^"]+)"\}\s*$/

function plainLines(lines: string[], pictures: boolean): string[] {
  const code = codeLines(lines)
  return lines.flatMap((line, n) => {
    // An example in a code block is shown as written.
    if (code[n]) return [line]
    const picture = PICTURE.exec(line)
    if (picture) return pictures ? [`*Picture: ${picture[1]}*`] : []
    const video = VIDEO.exec(line)
    if (video) return [`[Video${video[1] ? `: ${video[1]}` : ''}](${SITE}${video[2]}.mp4)`]
    const power = POWER.exec(line)
    if (power) return [`[The ${power[1]} superpower](${SITE}/integrations/${power[1]})`]
    return [line]
  })
}

const pulls = (prs: number[] = [], linked = true) => prs.map((pr) => (linked ? `[#${pr}](${REPO}/pull/${pr})` : `#${pr}`)).join(', ')

/**
 * The text as Markdown anyone can read: boxes become a bold word and what was in them, features a
 * heading with where they are, pictures their description (or nothing, for GitHub's notes).
 */
export function plainBody(body: string, features: ReleaseFeature[], style: 'article' | 'notes'): string {
  const article = style === 'article'
  const write = (list: Piece[]): string[] =>
    list.flatMap((piece): string[] => {
      if ('lines' in piece) return plainLines(piece.lines, article)
      const inside = write(piece.inside)
      switch (piece.box) {
        case 'feature': {
          const index = features.findIndex((feature) => feature.id === piece.id)
          const feature = features[index]
          if (!feature) throw new Error(`::::feature{id="${piece.id}"} has no entry under "features" at the top of the file.`)
          const docs = feature.docs ? `[${feature.docsLabel ?? `${feature.short} in the docs`}](${DOCS}${feature.docs})` : ''
          return article
            ? [`## ${index + 1}. ${feature.title}`, '', `New on ${whereList(feature.on)}.${feature.prs?.length ? ` Pull request${feature.prs.length > 1 ? 's' : ''} ${pulls(feature.prs)}.` : ''}`, ...inside, ...(docs ? [docs, ''] : [])]
            : [`**${feature.title}**${feature.prs?.length ? ` (${pulls(feature.prs, false)})` : ''}`, ...inside, ...(docs ? [docs, ''] : [])]
        }
        case 'try':
          return ['**Try it**', '', ...inside]
        case 'know':
          return ['**Good to know**', '', ...inside]
        case 'before':
          return ['## Before you update', '', ...(piece.label ? [`**${piece.label}**`, ''] : []), ...inside]
        case 'phones':
          return article && piece.label ? [...inside, `*${piece.label}*`, ''] : inside
        default:
          return inside
      }
    })
  return write(pieces(body))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** The article as a Markdown file of its own, at its address with `.md` added. */
export function releaseMarkdown(meta: ReleaseMeta, body: string): string {
  return [
    `# OpenKumi ${meta.version}: ${meta.title}`,
    '',
    meta.description,
    '',
    `- Version: ${meta.version}`,
    `- Released: ${longDate(meta.publishedAt)}`,
    `- This page: ${releaseUrl(meta.version)}`,
    `- Download: ${SITE}/#download`,
    `- On GitHub: ${REPO}/releases/tag/v${meta.version}`,
    `- Written by Kumi, the first bot in every OpenKumi`,
    '',
    '## In 30 seconds',
    '',
    ...meta.summary.map((line) => `- ${line}`),
    '',
    meta.intro,
    '',
    plainBody(body, meta.features, 'article'),
    '',
    meta.data,
    '',
  ].join('\n')
}

/**
 * The notes of the GitHub release: the summary, what is new, and whatever follows it in the
 * article (fixes, what to do before updating, the rest), then where the whole story is.
 * `before` is the version released before this one, for the link to every change.
 */
export function releaseNotes(meta: ReleaseMeta, body: string, before?: string): string {
  return [
    meta.description,
    '',
    "## What's new",
    '',
    plainBody(body, meta.features, 'notes'),
    '',
    meta.data,
    '',
    `**The whole story, with pictures:** ${releaseUrl(meta.version)}`,
    ...(before ? ['', `**Full Changelog**: ${REPO}/compare/v${before}...v${meta.version}`] : []),
    '',
  ].join('\n')
}
