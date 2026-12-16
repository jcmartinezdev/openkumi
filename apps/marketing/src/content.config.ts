// What the website's articles are made of. Each is a folder under content/ with an index.md in it
// and its pictures beside it; the folder's name is the article's address. The fields at the top of
// a file are checked here when the site is built, and a wrong or missing one stops the build.
// How to write one: content/WRITING.md.
import { defineCollection } from 'astro:content'
import { file, glob } from 'astro/loaders'
import { z } from 'astro/zod'
import type { BodyColor, ClothesColor, Creature, Extra, Hat } from '@openkumi/shared'
import { thingProblem } from './lib/drawings'

/** One article per folder: content/<section>/<slug>/index.md, addressed by the folder's name. */
const folders = (section: string) => glob({ base: `./content/${section}`, pattern: '*/index.md', generateId: ({ entry }) => entry.split('/')[0]! })

/** What every article has. */
const article = {
  title: z.string().min(8).max(90),
  /** The summary in lists, in llms.txt and at the top of the Markdown version: plain sentences, no voice. */
  description: z.string().min(40),
  /** For search results and shared links. Longer than 160 characters is cut there, so it fails here. */
  seoDescription: z.string().min(50).max(160),
  /** In place of the title in the browser tab and in search results, when the title is too long for them. */
  seoTitle: z.string().max(60).optional(),
  publishedAt: z.coerce.date(),
  /** Only when what the article says has changed: it is the date search engines are told. */
  updatedAt: z.coerce.date().optional(),
}

const changelog = defineCollection({
  loader: folders('changelog'),
  schema: ({ image }) =>
    z.object({
      ...article,
      /** As tagged, `0.0.17`. The folder is named for it with dashes, `0-0-17`: a dot would read as a file's ending. */
      version: z.string().regex(/^\d+\.\d+\.\d+$/),
      /** Kumi's words under the title. */
      intro: z.string().min(40),
      /** "In 30 seconds": a line per thing worth knowing. */
      summary: z.array(z.string()).min(1).max(5),
      /** The picture under the title, and beside the release in the list. */
      cover: image(),
      coverAlt: z.string().min(10),
      /** For a release written up after the fact: the version its pictures were taken in, said under the first of them. */
      pictures: z.string().regex(/^\d+\.\d+\.\d+$/).optional(),
      /** What is new, most important first. Each has a `::::feature{id="…"}` block in the text below. */
      features: z
        .array(
          z.object({
            id: z.string().regex(/^[a-z0-9-]+$/),
            title: z.string(),
            /** A few words, for the list of releases and the box beside the article. */
            short: z.string().max(40),
            /** Where it is: said above its title. */
            on: z.array(z.enum(['computer', 'iphone', 'car', 'server', 'bots'])).min(1),
            prs: z.array(z.number().int().positive()).default([]),
            /** Its page in the documentation, from the root: `/automations/#runs`. */
            docs: z.string().startsWith('/').optional(),
            /** What the link to that page says. Left out, it is "<short> in the docs". */
            docsLabel: z.string().optional(),
          }),
        )
        .min(1),
      /** Whether data stays as it is, or what happens to it: said where the download is, and in GitHub's notes. */
      data: z.string().min(10),
    }),
})

/** A bot's look, in the parts its mascot is drawn from, as in the app. */
const look = z.object({
  creature: z.enum(['bear', 'cat', 'bunny', 'blob', 'bug'] as const satisfies readonly Creature[]),
  color: z.enum(['berry', 'coral', 'tangerine', 'lemon', 'lime', 'mint', 'sky', 'periwinkle', 'grape', 'cocoa', 'slate', 'cloud'] as const satisfies readonly BodyColor[]),
  hat: z.enum(['none', 'party', 'beanie', 'top', 'crown', 'chef', 'cap', 'grad', 'wizard', 'hardhat', 'headphones', 'headband', 'flower'] as const satisfies readonly Hat[]).default('none'),
  extra: z.enum(['none', 'glasses', 'bowtie', 'scarf'] as const satisfies readonly Extra[]).default('none'),
  clothes: z.enum(['navy', 'red', 'orange', 'yellow', 'forest', 'teal', 'purple', 'pink', 'white', 'charcoal'] as const satisfies readonly ClothesColor[]).default('navy'),
})

const guides = defineCollection({
  loader: folders('guides'),
  schema: ({ image }) =>
    z.object({
      ...article,
      guideType: z.enum(['start', 'setup', 'automation', 'superpower']),
      /** What the reader has to have before starting, a line each. */
      needs: z.array(z.string()).default([]),
      /** About how long it takes, in minutes. */
      minutes: z.number().int().positive().optional(),
      /** The superpowers it uses, by folder name: their pages link back to it. */
      superpowers: z.array(z.string()).default([]),
      /** What the reader ends up with, shown first. */
      cover: image().optional(),
      coverAlt: z.string().optional(),
      /** The guide's picture in /guides, drawn (components/GuideArt.astro). */
      card: z.object({
        /** What the bot says when the job is done: its own words from the guide's pictures, where they fit. */
        says: z.string().min(20).max(80),
        /** Three drawings of the job (src/lib/drawings.ts), the largest first. */
        things: z
          .array(
            z.string().superRefine((thing, ctx) => {
              const problem = thingProblem(thing)
              if (problem) ctx.addIssue({ code: 'custom', message: problem })
            }),
          )
          .length(3),
        /** The bot that does the job, as the guide makes it, with the look it has there: without one it would be drawn as Kumi. Left out, Kumi. */
        bot: z.object({ name: z.string(), emoji: z.string(), look }).optional(),
      }),
    }),
})

/** A colour as #rrggbb. */
const hex = z.string().regex(/^#[0-9a-f]{6}$/i)

const compare = defineCollection({
  loader: folders('compare'),
  schema: ({ image }) =>
    z.object({
      ...article,
      /** `vs` sets OpenKumi beside one other app; `alternatives` lists several. */
      kind: z.enum(['vs', 'alternatives']),
      /** Shown first and large on /compare, and first wherever comparisons are listed. One at a time. */
      featured: z.boolean().default(false),
      /** The day every claim about the other apps was last read at its source. */
      checkedAt: z.coerce.date(),
      /** Where each claim about another app comes from: its own pages first. */
      sourceUrls: z.array(z.string().url()).min(1),
      /** Two or three sentences that answer the title as they stand. */
      answer: z.string().min(80),
      rival: z
        .object({
          name: z.string(),
          site: z.string().url(),
          /** How logo.svg, beside index.md, is drawn on the picture: in `color` (its currentColor), on a tile of `tile`. Left out, ink on white. */
          logo: z.object({ tile: hex.optional(), color: hex.optional() }).optional(),
        })
        .optional(),
      /** The picture, OpenKumi beside the other app's logo (`npm run cards`): on top of the page, on its card in /compare, and on a shared link. Every `vs` has one. */
      card: image().optional(),
      chooseOpenKumi: z.array(z.string()).default([]),
      chooseRival: z.array(z.string()).default([]),
      /** The table: a topic of content/compare/openkumi.yml, and what the other app does there. */
      rows: z.array(z.object({ topic: z.string(), rival: z.string() })).default([]),
      faq: z.array(z.object({ question: z.string(), answer: z.string() })).default([]),
      /** For `alternatives`: the apps, in the order they are shown. */
      apps: z.array(z.object({ name: z.string(), site: z.string().url(), summary: z.string(), bestFor: z.string(), compare: z.string().optional() })).default([]),
    }),
})

/** OpenKumi's side of every comparison's table, so each says the same of it. */
const facts = defineCollection({
  loader: file('./content/compare/openkumi.yml'),
  schema: z.object({ label: z.string(), text: z.string() }),
})

export const collections = { changelog, guides, compare, facts }
