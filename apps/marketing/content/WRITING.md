# Writing for openkumi.ai

The articles on the website are the folders here: `changelog/` (a release each), `guides/` (a job
each) and `compare/` (OpenKumi beside another app). A folder holds an `index.md` and its pictures,
and its name is the article's address: `changelog/0-0-17/` is openkumi.ai/changelog/0-0-17.

There is no draft state. A folder that is merged is published with the next build of the site. A
section's page (`/guides`, `/compare`) and its place in the menu appear by themselves with its
first article.

Every article also gets, by itself: a plain Markdown version at its address with `.md` added, a
line in `/llms.txt`, a line in `/sitemap.xml`, and what search engines read about it.

```sh
npm run site                                   # see it, at http://localhost:4321
npm run check -w @openkumi/marketing           # build it and look the result over
npm run lint:content -w @openkumi/marketing    # read the articles against the rules below
```

A change to how Markdown is turned into the page (`src/markdown/boxes.ts`) only shows after
`rm -rf apps/marketing/.astro apps/marketing/node_modules/.astro`: what was made from an article
is kept until the article changes.

## Who writes

Kumi does: the first bot in every OpenKumi. The byline says "Written by Kumi", and the article is
in its voice where it speaks for itself, which is the introduction (`intro`) and no more than a
line here and there. Everything else is plain: what the thing does, where it is in the app, what
it takes, what it does not do yet.

- Plain words, short sentences, British spelling, as in the documentation.
- Say what people can now do, not how it is built: "Your main assistant can now rename a bot",
  not "Adds `update_bot`".
- Name things as the app does, in bold: **Settings → Bots → Proactive updates**, **Stop following this**.
- Say what it does not do yet. It is what people ask next.
- No long dashes. No words that sell ("simply", "powerful", "seamless").

## What the site never says

These were each got wrong once. `npm run lint:content` looks for them.

- **"Never leaves your computer"**, or anything like it. A bot's conversation goes to the AI
  provider its owner chose, superpowers and the browser reach the apps they work in, and a call
  sends sound. Say what stays and what goes: `/your-data` has it.
- **How many superpowers there are.** It grows with every release. "A lot of", or name them. A
  release may say how many it adds.
- **"The only app that…", "nowhere else"**. Nobody has read every other app.
- **That OpenKumi meets a standard or a rule** (Google's Limited Use, a certification) unless
  that has been checked and can be linked.
- What a feature needs, wherever it is praised: calls need Codex on a ChatGPT plan, CarPlay needs
  the iPhone beta, a saved login cannot answer a code, a CAPTCHA or a passkey.

## What Markdown can hold

Plain Markdown, and:

| Written | Becomes |
| --- | --- |
| `![What it shows](./picture.webp "Its caption")` on a line of its own | A framed picture with its caption. The first words are for people who cannot see it. |
| `:::phones[Caption]` … `:::` around one to three pictures | iPhone pictures side by side. |
| `:::try` … `:::` | "Try it": how to see the thing for yourself. A `> quote` in it is something to say to a bot. |
| `:::know` … `:::` around a list | "Good to know": limits, costs, what it does not do yet. |
| `:::stats` … `:::` around a list of `**4** updates a day` | Numbers, large. |
| `:::before[What people will notice]` … `:::` | "Before you update", in a release. |
| `::::feature{id="…"}` … `::::` | One new thing of a release (below). |
| `::superpower{id="gmail"}` | That superpower's card, linked to its page. |
| `::video[Its caption]{src="/videos/name"}` | A video with its caption. `public/videos/` holds `name.webm` (AV1), `name.mp4` (H.264, for the rest) and `name.jpg`, the picture shown before it plays. |
| `(#122)` | A link to that pull request. |

A box needs an empty line before and after it. A name not in this table stops the build.

Pictures are WebP, in the article's folder, and stay there: an article keeps the pictures it was
written with, whatever the app looks like later. From the computer, the light look, as wide as
the window (the docs' pictures are made by `apps/docs/scripts/screenshots.mjs`, and a scene made
for an article is copied from there). From the iPhone, a screenshot of the simulator.

## A release (`changelog/`)

Written with the release itself: the pull request that raises the version carries the article and
its pictures, and waits for them. The notes of the GitHub release are made from the same file.
`docs/release-notes.md` has the order of work and how to sort what changed.

```md
---
version: 0.0.17
title: Your bots now write to you first        # what people get, not "Release 0.0.17"
description: >-                                 # two or three plain sentences: the list, llms.txt, GitHub's notes
seoDescription: …                               # 50 to 160 characters, for search results
publishedAt: 2026-12-04
intro: Hi, Kumi here. …                         # Kumi's words under the title
summary:                                        # "In 30 seconds", a line per thing
  - "**Bots write to you unasked** when …"
cover: ./proactive-update.webp
coverAlt: What the picture shows.
pictures: 0.0.17                                # only for a release written up later: the version its pictures show
features:                                       # most important first
  - id: proactive-updates
    title: A bot writes to you when something needs you
    short: Proactive updates                    # for the list and the box beside the article
    on: [computer, iphone]                      # computer, iphone, car, server, bots
    prs: [122]
    docs: /proactive-updates/                   # its page on docs.openkumi.ai
data: Your data stays as it is. Updating from 0.0.16 needs no step of its own.
---

::::feature{id="proactive-updates"}

What it is for, in the reader's life. Then what it does and where it is in the app.
A picture from the computer, and one from the iPhone when it is there too.

:::try
…
:::

:::know
- …
:::

::::

## Fixes

- **Where.** What went wrong, and what happens now. (#121)

:::before[What people will notice]
What to do about it.
:::

## Also in this release

- **Website.** … (#119)
```

Each feature under `features` has its `::::feature` block, in the same order. A feature gets what
it needs of: why it matters, what it does, where it is, a picture, how to try it, what it takes
and what it does not do yet. "Before you update" is only there when people have to do something,
or will notice something, the first time they open the new version.

## A guide (`guides/`)

One job from start to finish ("Have a bot sort your inbox every morning"), with a clear end: what
the reader has when they are done. Fields: `title`, `description`, `seoDescription`,
`publishedAt`, `guideType` (`start`, `setup`, `automation`, `superpower`), `needs` (what to have
first, a line each), `minutes`, `superpowers` (folder names, so their pages link back),
`cover` with `coverAlt` (what the reader ends up with, at the top of the guide), and `card`.

`card` is the guide's picture in `/guides`. It is drawn, not a screenshot, which says nothing at
the size of a card: three things of the job, and the bot that does it saying what it says when the
job is done.

```yaml
card:
  says: "Two gifts aren't ordered yet: Tom's helmet and Sam's pottery class."   # 20 to 80 characters
  things: [gift, "calendar:24", car]        # three, the largest first
  bot:                                      # left out, it is Kumi; another bot needs all three
    name: Holiday Helper
    emoji: 🎄
    look: { creature: bear, color: cloud, hat: beanie, extra: scarf, clothes: red }   # as in the guide's pictures
```

- `says` is the bot's own words from the guide's pictures where they fit, shortened if need be.
- The things that can be drawn are `laptop`, `phone`, `computer`, `gift`, `calendar`, `car`,
  `sneaker`, `cart`, `tag`, `envelope`, `video`, `sun`, `house` and `chip`. `tag` and `calendar`
  carry up to six characters after a colon: `tag:EU 42`, `calendar:24`. A new one is drawn in
  `src/lib/drawings.ts`, in the same look.
- The newest `start` guide is shown first, large, under "Start here".

- Each `##` is a step, numbered by the page. Say what to press, in the app's own words, checked
  against the app as it is now: never from memory.
- Do not repeat the documentation. Walk through the one job, and link there for every setting.
- Set `updatedAt` when a step changes, and only then.

## A comparison (`compare/`)

`kind: vs` sets OpenKumi beside one other app; `kind: alternatives` lists several. Fields beside
the usual: `checkedAt`, `sourceUrls`, `answer`, `rival` (name and site), `chooseOpenKumi`,
`chooseRival`, `rows` (a topic of `compare/openkumi.yml` and what the other app does there),
`faq`, and for a list, `apps`.

- **Every claim about another app has a source** in `sourceUrls`, its own pages first, and
  `checkedAt` is the day they were read. The build warns after 90 days.
- **On OpenKumi's side, and true.** It is OpenKumi's page, and it makes OpenKumi's case: OpenKumi
  first in the answer, the table and every section, headings that say what OpenKumi does better,
  and the other app's weak points, from its own pages. "Choose the other app if" keeps its real
  reasons, about three, and the page says plainly where the other app is ahead. No "better" marks
  or scores in the table: a page that only flatters is not believed, by people or by the AI tools
  that quote it.
- **`answer` stands alone**: two or three sentences that answer the title for someone who reads
  nothing else.
- OpenKumi's side of the table is `compare/openkumi.yml`, the same on every page. Change it
  there when the app changes.
- **A `vs` has a picture**: OpenKumi beside the other app's logo. Put the logo in the folder as
  `logo.svg` (drawn in `currentColor`, or in its own colours), say how it is drawn in `rival.logo`
  (`{ tile: '#17171c', color: '#ffffff' }` for a light mark on a dark tile; left out, ink on
  white), run `npm run cards -w @openkumi/marketing`, and set `card: ./card.png`. It is shown on
  top of the page, on the page's card in `/compare`, and on a shared link.
- **A list** (`alternatives`) puts OpenKumi first, and gives each other app in `apps` a summary,
  who it is best for, its site, and `compare: <slug>` when it has a comparison of its own. Its
  picture is drawn the same way, with `card: ./card.png`: the title up to its colon, large, with
  the rest of the title under it, beside OpenKumi in front of the logos of the first four apps
  with a comparison of their own.
- **`featured: true`** puts one comparison first and large on `/compare`, with its short answer,
  and first in the menu. Only one can be featured; the build stops if two are.
