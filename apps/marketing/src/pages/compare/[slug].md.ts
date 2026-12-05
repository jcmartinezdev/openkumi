// A comparison as plain Markdown, at its address with `.md` added: the short answer, who should
// choose which, the table, the longer look, the questions and the sources.
import type { APIRoute } from 'astro'
import { comparisons, plain, type Comparison } from '../../lib/articles'
import { rows } from '../../lib/compare-text'
import { SITE, longDate, plainBody } from '../../lib/release-text'

export async function getStaticPaths() {
  return (await comparisons()).map((page) => ({ params: { slug: page.id }, props: { page } }))
}

export const GET: APIRoute = async ({ props }) => {
  const page = props.page as Comparison
  const { id, data, body } = page
  const rival = data.rival?.name ?? 'the other app'
  const cell = (text: string) => plain(text).replace(/\|/g, '\\|')
  const table = await rows(page)
  const text = [
    `# ${data.title}`,
    '',
    data.answer,
    '',
    `- Checked: ${longDate(data.checkedAt)}`,
    `- This page: ${SITE}/compare/${id}`,
    `- Written by Kumi, the first bot in every OpenKumi, which makes this OpenKumi's own comparison`,
    ...(data.chooseOpenKumi.length ? ['', '## Choose OpenKumi if', '', ...data.chooseOpenKumi.map((line) => `- ${line}`)] : []),
    ...(data.chooseRival.length ? ['', `## Choose ${rival} if`, '', ...data.chooseRival.map((line) => `- ${line}`)] : []),
    ...(table.length ? ['', '## At a glance', '', `| | OpenKumi | ${rival} |`, '| --- | --- | --- |', ...table.map((row) => `| ${row.label} | ${cell(row.openkumi)} | ${cell(row.rival)} |`)] : []),
    ...data.apps.flatMap((app, index) => ['', `## ${index + 1}. ${app.name}`, '', app.summary, '', `Best for: ${app.bestFor}`, '', app.site]),
    '',
    plainBody(body ?? '', [], 'article'),
    ...(data.faq.length ? ['', '## Questions', ...data.faq.flatMap((item) => ['', `### ${item.question}`, '', item.answer])] : []),
    '',
    '## Sources',
    '',
    ...data.sourceUrls.map((url) => `- ${url}`),
    '',
  ]
  return new Response(text.join('\n').replace(/\n{3,}/g, '\n\n'), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } })
}
