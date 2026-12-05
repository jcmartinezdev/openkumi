// A guide as plain Markdown, at its address with `.md` added.
import type { APIRoute } from 'astro'
import { GUIDE_TYPES, changed, guides, type Guide } from '../../lib/articles'
import { SITE, longDate, plainBody } from '../../lib/release-text'

export async function getStaticPaths() {
  return (await guides()).map((guide) => ({ params: { slug: guide.id }, props: { guide } }))
}

export const GET: APIRoute = ({ props }) => {
  const { id, data, body } = props.guide as Guide
  const text = [
    `# ${data.title}`,
    '',
    data.description,
    '',
    `- Kind of guide: ${GUIDE_TYPES[data.guideType]}`,
    `- ${data.updatedAt ? 'Updated' : 'Written'}: ${longDate(changed(props.guide as Guide))}`,
    `- This page: ${SITE}/guides/${id}`,
    `- Written by Kumi, the first bot in every OpenKumi`,
    ...(data.needs.length ? ['', '## You will need', '', ...data.needs.map((need) => `- ${need}`)] : []),
    '',
    numberSteps(plainBody(body ?? '', [], 'article')),
    '',
  ]
  return new Response(text.join('\n'), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } })
}

/** Each `##` of a guide is a step, which the page numbers. Numbered here too, since steps say "as in step 4". */
function numberSteps(text: string): string {
  let step = 0
  // The fence a code block was opened with, as CommonMark has it: ``` or ~~~, three or more, indented
  // up to three spaces. Only the same character, as many or more and nothing after, closes it.
  let fence: { char: string; length: number } | null = null
  return text
    .split('\n')
    .map((line) => {
      const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
      if (fence) {
        if (marker && marker[1][0] === fence.char && marker[1].length >= fence.length && !marker[2].trim()) fence = null
        return line
      }
      if (marker && !(marker[1][0] === '`' && marker[2].includes('`'))) {
        fence = { char: marker[1][0], length: marker[1].length }
        return line
      }
      return line.startsWith('## ') ? `## ${++step}. ${line.slice(3)}` : line
    })
    .join('\n')
}
