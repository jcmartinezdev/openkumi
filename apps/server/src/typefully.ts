// Typefully's posts, with the owner's settings held to. Typefully has no tool of its own for
// scheduling or publishing: what a call of its draft tools is given says when a post goes out.
// `publish_at` "now" publishes it, a time or "next-free-slot" schedules it, and leaving it out keeps
// a draft. So each call of create_draft and edit_draft is looked at for what it would really do,
// and is the owner's actions that are: writing a draft, scheduling, publishing (approvals.ts).
//
// A post the bot writes with no time goes where the owner set for new posts
// (PowerSettings.newPosts): it stays a draft, takes the next free slot of the queue, or goes out at
// once, each asked about or not as the owner set scheduling and publishing. Typefully also wants a
// yes of its own before a post goes out at once (`confirm_publish`); OpenKumi gives it, and only
// with the owner's yes or their leave for the bot to publish on its own, never because the bot says.
import type { CallToolResult } from '@modelcontextprotocol/client'
import type { NewPosts, PowerSettings } from '@openkumi/shared'
import type { Plan } from './approvals.ts'
import type { ServiceTool } from './mcp.ts'
import { allowanceOf, powerSettings } from './superpowers.ts'

const NEW_POSTS = new Set<string>(['drafts', 'queue', 'now'])
/** What sending new posts somewhere other than drafts needs the owner to allow. */
const NEEDS = { queue: 'schedule', now: 'publish' } as const
const NEXT = 'next-free-slot'
/** What says when a post goes out. Anything else a change gives changes the post itself. */
const TIMING = new Set(['publish_at', 'plan_at', 'confirm_publish'])
/** A draft in one of these goes out, or went out, by itself: changing it changes what is posted. */
const LIVE = new Set(['scheduled', 'publishing', 'published'])
const PLATFORMS: Record<string, string> = { x: 'X', linkedin: 'LinkedIn', threads: 'Threads', bluesky: 'Bluesky', mastodon: 'Mastodon', substack: 'Substack', x_article: 'X article' }
/** As much of one platform's post as a card shows; past it, the card says how much more there is. */
const SHOWN = 10_000

const isObject = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v)

/**
 * Where new posts go, after the owner changed it or one of the actions: the two are kept from
 * saying opposite things. New posts sent to the queue (or out at once) make scheduling (or
 * publishing) asked about, where it was never; and scheduling (or publishing) set to never sends
 * new posts back to drafts. `picked` is where the owner just said new posts go, if they did.
 */
export function settle(next: PowerSettings, picked: unknown): PowerSettings {
  let newPosts: NewPosts = next.newPosts ?? 'drafts'
  if (picked !== undefined) {
    if (typeof picked !== 'string' || !NEW_POSTS.has(picked)) throw new Error('newPosts is "drafts", "queue" or "now".')
    newPosts = picked as NewPosts
    if (newPosts !== 'drafts' && next.actions[NEEDS[newPosts]] === 'never') next.actions[NEEDS[newPosts]] = 'ask'
  } else if (newPosts !== 'drafts' && next.actions[NEEDS[newPosts]] === 'never') newPosts = 'drafts'
  return { ...next, newPosts }
}

/** What a tool gave, as data: what it says it is, or its text read as JSON. */
function dataOf(result: CallToolResult): Record<string, any> | null {
  if (isObject(result.structuredContent)) return result.structuredContent
  const text = result.content?.find((c) => c.type === 'text')
  try {
    const data = text && 'text' in text ? JSON.parse(text.text) : null
    return isObject(data) ? data : null
  } catch {
    return null
  }
}

/** A time as a card says it: "Fri 12 Dec, 09:00", in this computer's time zone. */
function timeOf(at: string): string {
  const day = new Date(at)
  if (Number.isNaN(day.getTime())) return at
  return day.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', ...(day.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })
}
const whenOf = (at: string) => (at === 'now' ? 'Now' : at === NEXT ? 'The next free slot in your queue' : timeOf(at))

/** A link a post is about, when it has one. */
const linked = (what: string, url: unknown) => (typeof url === 'string' && url ? [`[${what} ${url}]`] : [])

/** One part of a post as it goes out: its words, and what goes with them (pictures or files, a post it quotes or reshares). */
function partOf(post: any): string {
  const files = Array.isArray(post?.media_ids) ? post.media_ids.length : 0
  return [String(post?.text ?? ''), ...(files ? [`[${files} ${files === 1 ? 'attachment' : 'attachments'}]`] : []), ...linked('quotes', post?.quote_post_url), ...linked('reshares', post?.linkedin_reshare_target ?? post?.linkedin_reshare_urn)].filter(Boolean).join('\n')
}

/**
 * A post on each platform it is on, as it would go out: every part of a thread, what goes with
 * each, and what the platform's settings add (the post it replies to, a first comment). Platforms
 * where it says the same thing go together: "X, Bluesky" and the post once.
 */
function wordsOf(platforms: Record<string, any>): { label: string; value: string }[] {
  const texts = new Map<string, string[]>()
  for (const [id, platform] of Object.entries(platforms)) {
    if (!isObject(platform) || platform.enabled === false) continue
    const parts: string[] = id === 'x_article' ? [String(platform.content_markdown ?? ''), ...(platform.cover_media_id ? ['[a cover picture]'] : [])].filter(Boolean) : Array.isArray(platform.posts) ? platform.posts.map(partOf) : []
    if (!parts.length) continue
    const settings = isObject(platform.settings) ? platform.settings : {}
    const extra = [...linked('in reply to', settings.reply_to_url), ...(settings.community_id ? [`[in the X community ${settings.community_id}]`] : []), ...(typeof settings.first_comment === 'string' && settings.first_comment ? [`[first comment: ${settings.first_comment}]`] : [])]
    const text = [parts.length > 1 && id !== 'x_article' ? parts.map((p, i) => `${i + 1}/${parts.length}  ${p}`).join('\n\n') : parts.join('\n'), ...extra].join('\n')
    texts.set(text, [...(texts.get(text) ?? []), PLATFORMS[id] ?? id])
  }
  return [...texts].map(([text, names]) => ({ label: names.join(', '), value: text.length > SHOWN ? `${text.slice(0, SHOWN)}… [${text.length - SHOWN} more characters]` : text }))
}

/** The platforms a post is on, in a few words ("X and LinkedIn"). */
function onWhat(platforms: Record<string, any>): string {
  const names = Object.entries(platforms).flatMap(([id, p]) => (isObject(p) && p.enabled !== false ? [PLATFORMS[id] ?? id] : []))
  return names.length ? names.join(', ').replace(/, ([^,]+)$/, ' and $1') : 'no platform'
}

/** The start of a post, its first part on the first platform it is on, to tell it apart in a line: “Shipping today…”. */
function startOf(platforms: Record<string, any>): string {
  for (const [id, platform] of Object.entries(platforms)) {
    if (!isObject(platform) || platform.enabled === false) continue
    const text = id === 'x_article' ? String(platform.content_markdown ?? '') : Array.isArray(platform.posts) ? String(platform.posts[0]?.text ?? '') : ''
    const first = text.replace(/\s+/g, ' ').trim()
    if (first) return ` (“${first.length > 48 ? `${first.slice(0, 47)}…` : first}”)`
  }
  return ''
}

/** How Typefully's draft tools are reached and read, from mcp.ts, which speaks to the service. */
export interface DraftHelp {
  botId: string
  power: string
  /** Calls another of the service's tools, to look at what a call would change. */
  read(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<CallToolResult>
  /** A tool's result as the bot reads it. */
  text(result: CallToolResult): string
}

/**
 * One of Typefully's tools as the bot gets it, for the two that make or change a post, which say
 * themselves which actions each call is. Undefined for any other: the superpower's manifest says
 * which action each of those is. Null for making posts while the owner lets the bot write none:
 * like any tool whose action is never, the bot does not get it.
 */
export function draftTool(tool: ServiceTool, help: DraftHelp): ServiceTool | null | undefined {
  if (tool.own === 'create_draft') {
    if (allowanceOf(help.botId, help.power, 'write') === 'never') return null
    const props = isObject(tool.parameters.properties) ? tool.parameters.properties : {}
    return {
      ...tool,
      power: help.power,
      parameters: {
        ...tool.parameters,
        properties: {
          ...props,
          keep_draft: {
            type: 'boolean',
            description: 'OpenKumi: true keeps this post a draft, whatever the user set for new posts. Give it only when the user asked for a draft. Without it, a post with neither publish_at nor plan_at goes where the user set for new posts.',
          },
        },
      },
      plan: (args, ctx) => newPost(tool, help, args, ctx.signal),
    }
  }
  if (tool.own === 'edit_draft') return { ...tool, power: help.power, plan: (args, ctx) => changedPost(tool, help, args, ctx.signal) }
  return undefined
}

/** Calls a tool, and gives what it said, or throws what it said went wrong. */
async function callOf(tool: ServiceTool, help: DraftHelp, args: Record<string, unknown>, signal?: AbortSignal): Promise<{ result: CallToolResult; text: string }> {
  const result = await tool.call(args, signal)
  const text = help.text(result)
  if (result.isError) throw new Error(text.replace(/^Error: /, ''))
  return { result, text }
}

/** A post the bot writes: a draft, or scheduled or published as it said or as the owner set for new posts. */
async function newPost(tool: ServiceTool, help: DraftHelp, args: Record<string, any>, signal?: AbortSignal): Promise<Plan> {
  const { keep_draft: keep, ...given } = args
  const body: Record<string, any> = { ...(isObject(given.requestBody) ? given.requestBody : {}) }
  // Typefully's own yes to publishing now is the owner's to give, never the bot's.
  delete body.confirm_publish
  if (keep === true && body.publish_at != null) throw new Error('keep_draft keeps the post a draft, so it goes without publish_at. Give one or the other.')
  const set = powerSettings(help.botId, help.power).newPosts ?? 'drafts'
  // Given no time and no plan, the post goes where the owner sends new posts.
  const placed = keep !== true && body.publish_at == null && body.plan_at == null && set !== 'drafts' ? set : null
  if (placed) body.publish_at = placed === 'queue' ? NEXT : 'now'
  if (body.publish_at == null) delete body.publish_at
  const at: unknown = body.publish_at
  const goes = at === 'now' ? 'publish' : typeof at === 'string' ? 'schedule' : null
  const final: Record<string, any> & { requestBody: Record<string, any> } = { ...given, requestBody: { ...body, ...(goes === 'publish' ? { confirm_publish: true } : {}) } }
  const platforms = isObject(body.platforms) ? body.platforms : {}
  const on = onWhat(platforms)
  const start = startOf(platforms)
  const when = typeof at === 'string' ? whenOf(at) : typeof body.plan_at === 'string' ? `Planned for ${whenOf(body.plan_at).replace(/^The/, 'the')}. It goes out only once you confirm it in Typefully.` : 'Stays a draft'
  return {
    actions: ['write', ...(goes ? [goes] : [])],
    what:
      goes === 'publish'
        ? `Publish a post on ${on} now${start}, in Typefully`
        : goes === 'schedule'
          ? `Schedule a post on ${on} for ${at === NEXT ? 'the next free slot in the queue' : timeOf(String(at))}${start}, in Typefully`
          : `Write a draft for ${on}${start}, in Typefully`,
    key: JSON.stringify({ tool: tool.own, args: final }),
    card: () => ({
      kind: 'call' as const,
      question: goes === 'publish' ? 'Publish this post now?' : goes === 'schedule' ? 'Schedule this post?' : 'Add this draft to Typefully?',
      lines: [{ label: 'When', value: when }, ...wordsOf(platforms), ...(typeof body.draft_title === 'string' && body.draft_title ? [{ label: 'Title', value: body.draft_title }] : [])],
    }),
    run: async () => {
      const { text } = await callOf(tool, help, final, signal)
      return placed ? `[OpenKumi ${placed === 'queue' ? 'put it in the next free slot of the queue' : 'had Typefully publish it at once, which it does in the background'}, as the user set for new posts.]\n${text}` : text
    },
    // Scheduled or published only once the owner says yes, it can be kept as a draft instead.
    ...(goes
      ? {
          draft: async () => {
            const { publish_at, confirm_publish, ...rest } = final.requestBody
            const { result } = await callOf(tool, help, { ...final, requestBody: rest }, signal)
            const made = dataOf(result)
            const link = typeof made?.private_url === 'string' ? made.private_url : typeof made?.share_url === 'string' ? made.share_url : ''
            return `It waits in your drafts in Typefully${made?.id !== undefined ? ` (draft ${made.id}${link ? `, ${link}` : ''})` : ''}.`
          },
        }
      : {}),
  }
}

/**
 * A change to a post that is in Typefully already. What it is depends on the post as it is now: a
 * scheduled post whose words change goes out changed, so that is scheduling too. The post is read
 * first, and the owner's yes is for it as it was then.
 */
async function changedPost(tool: ServiceTool, help: DraftHelp, args: Record<string, any>, signal?: AbortSignal): Promise<Plan> {
  const body: Record<string, any> = { ...(isObject(args.requestBody) ? args.requestBody : {}) }
  delete body.confirm_publish
  const read = await help.read('get_draft', { social_set_id: args.social_set_id, draft_id: args.draft_id, exclude_comment_markers: true }, signal)
  if (read.isError) throw new Error(`Typefully could not give that draft: ${help.text(read).replace(/^Error: /, '')}`)
  const draft = dataOf(read)
  // A post whose state cannot be read is taken as one that goes out by itself.
  const status = typeof draft?.status === 'string' ? draft.status : 'unknown'
  // Typefully publishes in the background, and a post on its way out can still say it is a draft.
  const publishing = status === 'publishing' || draft?.publish_state === 'in_progress'
  const live = LIVE.has(status) || status === 'unknown' || publishing
  const scheduled = typeof draft?.scheduled_date === 'string' ? draft.scheduled_date : null
  const at: unknown = body.publish_at
  const content = Object.keys(body).some((k) => !TIMING.has(k) && body[k] !== undefined)
  // Changed words can resolve the comments on them: that is commenting too.
  const resolves = body.force_overwrite_comments === true
  const actions = new Set<string>()
  if (content) actions.add('write')
  if (resolves) actions.add('comment')
  if (at === 'now') actions.add('publish')
  else if (typeof at === 'string') actions.add('schedule')
  // Back to a draft, or planned: for a post that goes out by itself, that is scheduling alone, as taking it off the queue.
  else if ((at === null || body.plan_at !== undefined) && !live) actions.add('write')
  // Whatever is done to a post that goes out by itself changes what goes out, or when: published early, unscheduled, or changed.
  if (live) actions.add('schedule')
  if (!actions.size) actions.add('write')
  const final = { ...args, requestBody: { ...body, ...(at === 'now' ? { confirm_publish: true } : {}) } }
  // What the post will say: what it says now, with the platforms the change gives in its place.
  const platforms = { ...(isObject(draft?.platforms) ? draft.platforms : {}), ...(isObject(body.platforms) ? body.platforms : {}) }
  const on = onWhat(platforms)
  const start = startOf(platforms)
  const unscheduled = live && (at === null || (at === undefined && body.plan_at !== undefined))
  const when =
    typeof at === 'string'
      ? whenOf(at)
      : at === null
        ? 'Back to a draft'
        : typeof body.plan_at === 'string'
          ? `Planned for ${whenOf(body.plan_at).replace(/^The/, 'the')}. It goes out only once you confirm it in Typefully.`
          : body.plan_at === null
            ? 'Back to a draft'
            : publishing
              ? 'Being published now'
              : status === 'published'
                ? 'Already published'
                : scheduled && LIVE.has(status)
                  ? `As scheduled: ${timeOf(scheduled)}`
                  : 'Stays a draft'
  const question =
    at === 'now'
      ? 'Publish this post now?'
      : typeof at === 'string'
        ? 'Schedule this post?'
        : (at === null || body.plan_at === null) && live
          ? 'Move this post back to drafts?'
          : unscheduled
            ? 'Change when this post goes out?'
            : status === 'published'
              ? 'Change this published post?'
              : publishing
                ? 'Change this post?'
                : live
                  ? 'Change this scheduled post?'
                  : 'Change this draft?'
  return {
    actions: [...actions],
    what:
      at === 'now'
        ? `Publish a post on ${on} now${start}, in Typefully`
        : typeof at === 'string'
          ? `Schedule a post on ${on} for ${at === NEXT ? 'the next free slot in the queue' : timeOf(at)}${start}, in Typefully`
          : `${question.replace(/\?$/, '').replace('this', 'a')}${start}, in Typefully`,
    // The yes is for the post as it was read: changed since, in Typefully or by anyone, it is asked about again.
    key: JSON.stringify({ tool: tool.own, args: final, draft: { status, publishing, scheduled, updated: draft?.updated_at ?? null } }),
    card: () => ({ kind: 'call' as const, question, lines: [{ label: 'When', value: when }, ...wordsOf(platforms), ...(resolves ? [{ label: 'Comments', value: 'Those on words it changes are resolved' }] : [])] }),
    run: async () => (await callOf(tool, help, final, signal)).text,
  }
}
