import { randomUUID } from 'node:crypto'
import type { Artifact, ArtifactHeadline, ArtifactSnapshot } from '@openkumi/shared'
import { getBot } from './bots.ts'
import * as db from './db.ts'
import { cleanSources, collect, field, namesReport, reportStamp, SourceError, type Source } from './artifact-sources.ts'
import { cleanHeadline, glance, PICK_HEADLINE, readPick, shapes } from './artifact-headline.ts'
import * as records from './artifact-records.ts'
import { emit } from './config.ts'
import { askOnce, getProvider } from './providers/index.ts'
import { settings } from './settings.ts'
import { failed } from './telemetry.ts'
import { count } from './usage.ts'

export interface StoredArtifact extends Omit<Artifact, 'records'> {
  sources: Source[]
  /** Where the tile's number is read from, as the bot chose it. */
  headline?: ArtifactHeadline
  /** Its bot was asked once to choose a headline it saved without. Asked again only for new sources. */
  headlineAsked?: boolean
}

export function get(id: string, botId?: string) {
  const artifact = typeof id === 'string' && db.artifact(id)
  if (!artifact || (botId !== undefined && artifact.botId !== botId) || !getBot(artifact.botId))
    throw new Error('Artifact no longer available.')
  return artifact
}

export function view(id: string): Artifact {
  const { sources, headline, headlineAsked, ...page } = get(id)
  const writers = reportWriters(page.botId, sources)
  return { ...page, ...(writers.length && { writers }), ...(page.collections?.length && { records: records.read(id) }) }
}

/**
 * The bot's automations whose prompt says where one of the page's reports is written, so Refresh can
 * offer to run one for new data. Ones that will run again come first, the soonest first.
 */
export function reportWriters(botId: string, sources: Source[]) {
  const targets = [...new Set(sources.flatMap(s => s.kind === 'report' ? [s.target!] : []))]
  if (!targets.length) return []
  return db.listAutomations()
    .filter(a => a.botId === botId && targets.some(target => namesReport(a.prompt, target)))
    .sort((a, b) => (a.nextRunAt ?? Infinity) - (b.nextRunAt ?? Infinity))
    .map(a => a.id)
}

export function editRecord(id: string, input: Parameters<typeof records.commit>[2] & { revision: number }) {
  const page = get(id)
  if (page.revision !== input.revision) throw new Error('The design changed. Reopen this entry.')
  const result = records.commit(id, page.collections ?? [], input)
  emit({ type: 'artifact.records', id })
  return result
}

// Only the app can remove a design with local data, after showing its own confirmation.
export function eraseArtifact(id: string, revision: number, version: number) {
  const page = get(id)
  current(page.botId, id, revision)
  if (records.read(id).version !== version) throw new Error('Records changed. Review them before deleting.')
  cancel(id)
  records.erase(id)
  db.deleteArtifacts(page.botId, id)
}

/** The model edits the definition. It does not get the viewer's readings or account identifiers. */
export function definition(botId: string, id: string) {
  const { title, description, revision, html, every, collections, sources, headline } = get(id, botId)
  return { id, revision, title, description, html, every, collections, headline, sources: sources.map(({ binding, ...source }) => source) }
}

function current(botId: string, id: string, revision?: number) {
  const page = get(id, botId)
  if (page.revision !== revision) throw new Error('The design changed. Read the artifact again before editing it.')
  return page
}

const due = (every: number, from: number) => every ? from + every * 60_000 : undefined

function snapshot(sources: Source[], reading: Pick<ArtifactSnapshot, 'data' | 'reports'>, at: number, previous?: StoredArtifact, headline?: ArtifactHeadline) {
  const history: ArtifactSnapshot['history'] = {}
  for (const source of sources) {
    const { name } = source
    const value = reading.data[name]
    const same = previous?.sources.some(s => JSON.stringify(s) === JSON.stringify(source))
    const points = same ? previous?.history[name] ?? [] : []
    if (typeof value === 'number') history[name] = [...points.slice(-287), { at, value }]
    else if (points.length) history[name] = points
  }
  // Data that came in does not hide the page's last good number, so the tile shows none instead.
  const tile = headline && glance(headline, { data: reading.data, history }, sources, false)
  return { ...reading, history, glance: tile, attempted: at, refreshed: at, error: undefined }
}

type Design = Pick<StoredArtifact, 'title' | 'description' | 'html' | 'every' | 'sources' | 'collections'> & { headline: ArtifactHeadline | null }
export async function save(botId: string, input: Partial<Design> & { id?: string; revision?: number }, signal: AbortSignal) {
  signal.throwIfAborted()
  const previous = input.id === undefined ? undefined : current(botId, input.id, input.revision)
  if (!previous && input.revision !== undefined) throw new Error('Include the artifact ID to change an existing artifact.')
  const title = field(input.title ?? previous?.title, 100, 'the title')
  const description = field(input.description ?? previous?.description, 220, 'the short description')
  const html = field(input.html ?? previous?.html, 30_000, 'the HTML')
  if (/[\d.][dsl]?vh\b/i.test(html)) throw new Error('Use pixel heights or content-sized sections, without vh units.')
  const sources = input.sources === undefined ? previous?.sources ?? [] : cleanSources(botId, input.sources)
  if (sources.length && !html.includes('window.artifact')) throw new Error('Read your live data from window.artifact.data.')
  const collections = input.collections === undefined ? previous?.collections : records.schema(input.collections, previous?.collections)
  const interval = previous?.sources.length ? previous.every : 60
  const every = input.every ?? (sources.length ? interval : 0)
  if (!Number.isInteger(every) || (every !== 0 && (every < 5 || every > 10080 || !sources.length)))
    throw new Error('Choose a refresh interval of 5–10080 minutes with sources, or 0 for manual only.')
  if (JSON.stringify({ html, sources, collections }).length > 38_000) throw new Error('Shorten the design or source definitions so the bot can read them back.')
  // {} or null leaves the tile without a number.
  const none = input.headline === null || (typeof input.headline === 'object' && !Object.keys(input.headline).length)
  const given = input.headline && !none ? cleanHeadline(input.headline, sources) : undefined

  // A cosmetic edit works during a source outage and does not add a history point.
  const changed = !previous || JSON.stringify(sources) !== JSON.stringify(previous.sources)
  const reading = changed ? await collect(botId, sources, signal) : undefined
  signal.throwIfAborted()
  if (!getBot(botId)) throw new Error('Bot no longer available.')
  const latest = previous && current(botId, previous.id, previous.revision)
  // One kept from before, perhaps chosen in the background meanwhile, has to fit new sources too.
  const kept = input.headline === undefined ? latest?.headline : undefined
  const headline = given ?? (kept && fits(() => cleanHeadline(kept, sources)))
  const edited = Math.max(Date.now(), (latest?.edited ?? 0) + 1)
  const page: StoredArtifact = {
    ...(reading ? snapshot(sources, reading, edited, latest) : latest!),
    id: latest?.id ?? randomUUID(), botId, title, description, html, sources, collections, every, edited, headline,
    // Saved without a number on purpose: no one asks for one later.
    headlineAsked: none || (!changed && latest?.headlineAsked) || undefined,
    revision: (latest?.revision ?? 0) + 1,
    next: !changed && latest?.every === every ? latest.next : due(every, edited),
  }
  // A new one is checked against the data just read, so the bot hears now what does not fit and can
  // fix it. One kept from before is not: a figure missing today leaves the tile without a number
  // without failing an edit the owner asked for.
  page.glance = headline && glance(headline, page, sources, !kept)
  if (latest) cancel(latest.id)
  db.saveArtifact(page)
  if (!headline && !none && sources.length) void choose(page.id)
  return page
}

/** A headline kept from before, which new sources or data may no longer fit. */
function fits<T>(check: () => T): T {
  try {
    return check()
  } catch (e) {
    throw new Error(`The headline no longer fits: ${(e as Error).message} Give a new headline, or {} for none.`)
  }
}

// ---- A headline for a page saved without one (and for those made before tiles had numbers):
// its bot is asked once, in the background, one page at a time.
let choosing = Promise.resolve()

function choose(id: string) {
  choosing = choosing.then(() => chooseHeadline(id)).catch(e => failed(e, 'background'))
  return choosing
}

async function chooseHeadline(id: string) {
  const page = db.artifact(id)
  if (!page || page.headline || page.headlineAsked || !page.sources.length) return
  const bot = getBot(page.botId)
  if (!bot) return
  const provider = getProvider(bot.provider)
  // Unavailable now: asked again when the server next starts.
  if (settings().disabledProviders.includes(provider.id) || !provider.info().connected) return
  const answer = await askOnce(provider, {
    botId: bot.id,
    model: bot.model, instructions: PICK_HEADLINE, signal: AbortSignal.timeout(120_000),
    text: JSON.stringify({ title: page.title, description: page.description, sources: shapes(page.sources, page.data) }),
    used: ev => count(bot.id, provider.id, { ...ev, model: ev.model || bot.model }),
  })
  let headline: ArtifactHeadline | undefined
  try {
    const pick = readPick(answer)
    if (pick && Object.keys(pick).length) {
      headline = cleanHeadline(pick, page.sources)
      glance(headline, page, page.sources)
    }
  } catch {
    // An answer that does not fit leaves the tile as it is: the page asks no more.
    headline = undefined
  }
  // Not a change the owner asked for: the design's revision and the time it was edited stay.
  const latest = db.artifact(id)
  if (!latest || latest.revision !== page.revision || latest.headline || latest.headlineAsked) return
  // A refresh may have come in while the model thought: the tile reads the data as it is now.
  db.saveArtifact({ ...latest, headline, glance: headline && glance(headline, latest, latest.sources, false), headlineAsked: true })
}

/** Asks for every page that still has no headline. The server does it a little after it starts. */
export function chooseMissing() {
  for (const { id } of db.artifactSummaries()) void choose(id)
  return choosing
}

// A manual refresh joining a scheduled check shares the same read. A newer revision,
// deletion, or change of owner always wins over a late result.
const running = new Map<string, { abort: AbortController; task: Promise<void> }>()

async function check(page: StoredArtifact, signal: AbortSignal) {
  let reading
  try {
    reading = await collect(page.botId, page.sources, signal)
  } catch (error) {
    if (!(error instanceof SourceError)) throw error
    page.error = error.message
  }
  if (signal.aborted) return
  const latest = db.artifact(page.id)
  if (!latest || latest.botId !== page.botId || latest.revision !== page.revision) return
  const at = Math.max(Date.now(), page.attempted + 1)
  // Refresh now doesn't push back a scheduled check.
  const next = page.next && page.next > at ? page.next : due(page.every, at)
  // A headline chosen in the background while this read went on is kept.
  const { headline, headlineAsked, glance: tile } = latest
  db.saveArtifact({ ...page, headline, headlineAsked, glance: tile, ...(reading && snapshot(page.sources, reading, at, page, headline)), attempted: at, next })
}

export function refresh(id: string) {
  const active = running.get(id)
  if (active) return active.task
  const abort = new AbortController()
  const task = check(get(id), abort.signal).finally(() => {
    if (running.get(id)?.abort === abort) running.delete(id)
  })
  running.set(id, { abort, task })
  return task
}

function cancel(id: string) {
  running.get(id)?.abort.abort()
  running.delete(id)
}

export function remove(botId: string, id: string, revision: number) {
  current(botId, id, revision)
  if (records.hasStorage(id)) throw new Error('Only the user can delete this artifact. Open Records and select Delete artifact.')
  cancel(id)
  db.deleteArtifacts(botId, id)
}

export function forget(botId: string) {
  for (const page of db.artifactSummaries(botId)) {
    cancel(page.id)
    records.erase(page.id)
  }
  db.deleteArtifacts(botId)
}

/**
 * The report files each page read last, and the ones a read was last started for, so a page is read
 * again soon after its automation (or the bot in chat) saves a new report, whatever its own schedule.
 * A report that fails to read is not tried again until it is written again.
 */
const reads = new Map<string, { key: string; botId: string; targets: string[]; read: string }>()
const tried = new Map<string, string>()
// A file still being written is left for the next tick.
const SETTLE = 5_000

function rewritten(now: number) {
  const changed = new Map<string, string>()
  const present = new Set<string>()
  for (const summary of db.artifactSummaries()) {
    present.add(summary.id)
    const key = summary.revision + ':' + summary.attempted
    let last = reads.get(summary.id)
    if (last?.key !== key) {
      const page = db.artifact(summary.id)
      if (!page) continue
      const sources = page.sources.filter(s => s.kind === 'report')
      const targets = [...new Set(sources.map(s => s.target!))]
      const read = targets.map(target => {
        const report = page.reports?.[sources.find(s => s.target === target)!.name]
        return report ? report.file + '@' + report.modified : ''
      }).join('\n')
      last = { key, botId: page.botId, targets, read }
      reads.set(summary.id, last)
    }
    if (!last.targets.length) continue
    const stamps = last.targets.map(target => reportStamp(last.botId, target))
    const stamp = stamps.map(s => s.stamp).join('\n')
    if (stamp !== last.read && tried.get(summary.id) !== stamp && stamps.every(s => s.modified <= now - SETTLE)) changed.set(summary.id, stamp)
  }
  for (const id of reads.keys()) if (!present.has(id)) (reads.delete(id), tried.delete(id))
  return changed
}

export function startArtifacts() {
  const tick = () => {
    const now = Date.now()
    let reports = new Map<string, string>()
    try {
      reports = rewritten(now)
    } catch (e) {
      failed(e, 'background')
    }
    for (const id of new Set([...db.dueArtifacts(now), ...reports.keys()])) {
      if (running.size >= 6) break
      if (running.has(id)) continue
      // A page whose read is already under way is looked at again once it ends.
      const stamp = reports.get(id)
      if (stamp !== undefined) tried.set(id, stamp)
      try {
        void refresh(id).catch(e => failed(e, 'background'))
      } catch (e) {
        failed(e, 'background')
      }
    }
  }
  tick()
  const timer = setInterval(tick, 15_000)
  timer.unref()
  // Out of the way of starting up and of the first checks.
  const later = setTimeout(() => void chooseMissing(), 60_000)
  later.unref()
  return () => {
    clearInterval(timer)
    clearTimeout(later)
    for (const id of running.keys()) cancel(id)
  }
}
