// What an article's Markdown can hold beyond plain Markdown (content/WRITING.md has the list):
// boxes written as `:::name … :::`, a release's features as `::::feature{id="…"} … ::::`, pictures
// as figures with their caption, a superpower's card as `::superpower{id="…"}`, and a video as
// `::video[Its caption]{src="/videos/…"}`.
// A name this file does not know stops the build, so a typing mistake cannot go out as text.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import type { MdastPluginDefinition } from 'satteri'
import { whereList } from './words.ts'

/** Markdown read by the site without a base address, so `site.ts` is not needed here. */
const DOCS = 'https://docs.openkumi.ai'
const PULLS = 'https://github.com/jcmartinezdev/openkumi/pull'
const SUPERPOWERS = path.resolve(import.meta.dirname, '../../../server/superpowers')
/** Where videos are: too large to go through the build like pictures, they are served as they are. */
const PUBLIC = path.resolve(import.meta.dirname, '../../public')

/** The colours the numbered tiles go through. */
export const TILE_COLORS = ['var(--sky)', 'var(--berry)', 'var(--mint)', 'var(--lemon)', 'var(--peri)', 'var(--tang)']

export const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

interface Feature {
  id: string
  title: string
  short: string
  on: string[]
  prs?: number[]
  docs?: string
  docsLabel?: string
}

const html = (value: string) => ({ type: 'html' as const, value })
const element = (hName: string, className: string, more: Record<string, string> = {}) => ({ hName, hProperties: { class: className, ...more } })
const DOC_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/></svg>'

/** A paragraph that holds pictures and nothing else. */
const onlyPictures = (node: { children: { type: string; value?: string }[] }) => {
  const parts = node.children.filter((child) => !(child.type === 'text' && !child.value?.trim()) && child.type !== 'break')
  return parts.length > 0 && parts.every((child) => child.type === 'image')
}

export const boxes: MdastPluginDefinition = {
  name: 'openkumi-boxes',

  containerDirective(node, ctx) {
    const attributes = node.attributes ?? {}
    switch (node.name) {
      case 'feature': {
        const features: Feature[] = (ctx.data as { astro?: { frontmatter?: { features?: Feature[] } } }).astro?.frontmatter?.features ?? []
        const index = features.findIndex((feature) => feature.id === attributes.id)
        const feature = features[index]
        if (!feature) throw new Error(`::::feature{id="${attributes.id}"} has no entry under "features" at the top of the file.`)
        ctx.setField(node, 'data', element('section', 'feature', { id: feature.id }))
        ctx.prependChild(
          node,
          html(
            `<p class="kicker"><span class="num" style="--c:${TILE_COLORS[index % TILE_COLORS.length]}">${index + 1}</span><span>New on ${escapeHtml(whereList(feature.on))}</span></p>` +
              `<h2>${escapeHtml(feature.title)}</h2>`,
          ),
        )
        const pulls = (feature.prs ?? []).map((pr) => `<a href="${PULLS}/${pr}">#${pr}</a>`)
        const docs = feature.docs ? `<a class="docs" href="${DOCS}${feature.docs}">${DOC_ICON}${escapeHtml(feature.docsLabel ?? `${feature.short} in the docs`)}</a>` : ''
        const built = pulls.length ? `<span>Pull request${pulls.length > 1 ? 's' : ''} ${pulls.join(', ')}</span>` : ''
        if (docs || built) ctx.appendChild(node, html(`<p class="more">${docs}${built}</p>`))
        return
      }
      case 'try':
        ctx.setField(node, 'data', element('div', 'box try'))
        ctx.prependChild(node, html('<img class="kumi" src="/kumi.svg" alt="" width="54" height="55" loading="lazy" /><h4>Try it</h4>'))
        return
      case 'know':
        ctx.setField(node, 'data', element('div', 'box know'))
        ctx.prependChild(node, html('<h4>Good to know</h4>'))
        return
      case 'stats':
        ctx.setField(node, 'data', element('div', 'box stats'))
        return
      case 'before':
        ctx.setField(node, 'data', element('aside', 'box before', { id: 'before-you-update' }))
        ctx.prependChild(node, html('<p class="lab">Before you update</p>'))
        return
      case 'phones':
        ctx.setField(node, 'data', element('figure', 'phones'))
        return
      default:
        throw new Error(`There is no box called ":::${node.name}". The ones there are: feature, try, know, stats, before, phones.`)
    }
  },

  paragraph(node, ctx) {
    const parent = ctx.parent(node) as { type: string; name?: string } | undefined
    const inPhones = parent?.type === 'containerDirective' && parent.name === 'phones'
    // The words in a box's square brackets: `:::before[Its title]`.
    if ((node.data as { directiveLabel?: boolean } | undefined)?.directiveLabel) {
      ctx.setField(node, 'data', inPhones ? { hName: 'figcaption' } : { hName: 'h3' })
      return
    }
    if (!onlyPictures(node)) return
    if (inPhones) {
      ctx.setField(node, 'data', element('div', 'row'))
      return
    }
    // A picture on a line of its own is a figure, and the words in its quotes are its caption.
    ctx.setField(node, 'data', element('figure', 'shot'))
    const caption = node.children.find((child) => child.type === 'image' && child.title) as { title?: string } | undefined
    if (caption?.title) ctx.appendChild(node, html(`<figcaption>${escapeHtml(caption.title)}</figcaption>`))
  },

  async image(node, ctx) {
    // The caption is under the picture, so it does not also have to show on hover.
    if (node.title) ctx.setField(node, 'title', null as unknown as string)
    // A picture from the computer is taken at twice its size on the screen, and is shown no larger
    // than it was there: a dialog stays the size of a dialog, however wide the page is.
    const paragraph = ctx.parent(node)
    const around = paragraph && (ctx.parent(paragraph) as { type: string; name?: string } | undefined)
    if (around?.type === 'containerDirective' && around.name === 'phones') return
    if (!ctx.fileURL || !node.url.startsWith('.')) return
    const { width } = await sharp(fileURLToPath(new URL(node.url, ctx.fileURL))).metadata()
    if (width) ctx.setField(node, 'data', { hProperties: { style: `max-width:${Math.round(width / 2)}px` } })
  },

  leafDirective(node, ctx) {
    if (node.name === 'video') {
      // `::video[Its caption]{src="/videos/name"}`: name.webm, name.mp4 and name.jpg (its poster) in public/.
      const src = node.attributes?.src ?? ''
      const missing = ['webm', 'mp4', 'jpg'].filter((ending) => !fs.existsSync(path.join(PUBLIC, `${src}.${ending}`)))
      if (!/^\/videos\/[a-z0-9-]+$/.test(src) || missing.length) throw new Error(`::video{src="${src}"}: it needs public${src}.webm, .mp4 and .jpg${missing.length ? `, and has no .${missing.join(', .')}` : ''}.`)
      const caption = ctx.textContent(node)
      ctx.replaceNode(
        node,
        html(
          `<figure class="video"><video controls playsinline preload="none" poster="${src}.jpg" width="1920" height="1080"${caption ? ` aria-label="${escapeHtml(caption)}"` : ''}>` +
            `<source src="${src}.webm" type="video/webm" /><source src="${src}.mp4" type="video/mp4" /></video>` +
            `${caption ? `<figcaption>${escapeHtml(caption)}</figcaption>` : ''}</figure>`,
        ),
      )
      return
    }
    if (node.name !== 'superpower') throw new Error(`There is no "::${node.name}". The ones there are: ::superpower{id="…"} and ::video[…]{src="…"}.`)
    const id = node.attributes?.id ?? ''
    const folder = path.join(SUPERPOWERS, id)
    if (!/^[a-z0-9-]+$/.test(id) || !fs.existsSync(path.join(folder, 'superpower.json'))) throw new Error(`::superpower{id="${id}"}: the app has no superpower with that folder name.`)
    const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'superpower.json'), 'utf8')) as { name: string; tagline: string }
    const icon = fs.existsSync(path.join(folder, 'icon.svg')) ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(fs.readFileSync(path.join(folder, 'icon.svg'), 'utf8'))}` : null
    ctx.replaceNode(
      node,
      html(
        `<a class="superpower-card" href="/integrations/${id}">${icon ? `<img src="${icon}" alt="" width="52" height="52" loading="lazy" />` : ''}` +
          `<span><b>${escapeHtml(manifest.name)}</b><small>${escapeHtml(manifest.tagline)}</small></span><em>See the superpower</em></a>`,
      ),
    )
  },

  // "(#121)" is the pull request that made it.
  text(node, ctx) {
    if (!/#\d+\b/.test(node.value)) return
    // Not in what is a link already, however far up: `[see #122](…)`, `[**#122**][pr]`.
    for (let above: { type: string } | undefined = ctx.parent(node); above; above = ctx.parent(above as Parameters<typeof ctx.parent>[0])) if (above.type === 'link' || above.type === 'linkReference') return
    const parts = node.value.split(/(#\d+\b)/)
    ctx.replaceNode(
      node,
      parts.filter(Boolean).map((part) => (/^#\d+$/.test(part) ? { type: 'link' as const, url: `${PULLS}/${part.slice(1)}`, children: [{ type: 'text' as const, value: part }] } : { type: 'text' as const, value: part })),
    )
  },

  // `:word` in running text ("Re:Saturday") is no box: it stays as it was written.
  textDirective(node, ctx) {
    const label = ctx.textContent(node)
    ctx.replaceNode(node, { type: 'text', value: `:${node.name}${label ? `[${label}]` : ''}` })
  },
}
