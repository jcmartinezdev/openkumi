// A release as plain Markdown, at its address with `.md` added: what AI tools are pointed to
// (llms.txt, and the page's own <link rel="alternate">).
import type { APIRoute } from 'astro'
import { releases, type Release } from '../../lib/articles'
import { releaseMarkdown } from '../../lib/release-text'

export async function getStaticPaths() {
  return (await releases()).map((release) => ({ params: { slug: release.id }, props: { release } }))
}

export const GET: APIRoute = ({ props }) => {
  const release = props.release as Release
  return new Response(releaseMarkdown(release.data, release.body ?? ''), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } })
}
