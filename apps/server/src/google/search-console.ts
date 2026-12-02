// Google Search Console's tools: how the owner's sites do in Google Search (the searches they show
// up for, clicks, impressions, position), whether Google has a page in its index and why not, and
// the sitemaps Google read. Read only: OpenKumi asks Google for Search Console's read-only access
// and nothing more, so a bot can change nothing there.
//
// Google has no server for agents for Search Console, as it has for Gmail and Calendar, so these
// tools are OpenKumi's own, over Search Console's web API (searchconsole.googleapis.com), with the
// owner's sign-in (account.ts). Google asks its owner nothing here: there is nothing in Search
// Console that someone else wrote. Its limits are per site, and generous, but one is not: Google
// inspects at most 2,000 pages of a site a day.
import type { CallToolResult } from '@modelcontextprotocol/client'
import type { PowerSettings, SiteChoice, SuperpowerStatus } from '@openkumi/shared'
import type { ServiceTool } from '../mcp.ts'
import { powerSettings, savePowerSettings } from '../superpowers.ts'
import { writeIn } from '../workspace.ts'
import * as account from './account.ts'
import type { At } from './call.ts'

export interface Setup extends At {
  botName: string
  /** The Google Account the bot is signed in with. */
  account: string
  settings: PowerSettings
  report(status: SuperpowerStatus): void
}

const text = (value: string): CallToolResult => ({ content: [{ type: 'text', text: value }] })

/**
 * Asks Search Console's API for something with the bot's key, and gives what it answered. The key
 * is the same account's from first try to last; a key Google turned down is renewed once, and
 * then `account.Refused` says the sign-in is gone.
 */
async function ask<T = any>(at: At, method: 'GET' | 'POST', path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let fresh = false
  for (;;) {
    const { token, account: signed } = await account.session(at.botId, at.id, fresh)
    if (at.account !== undefined && signed !== at.account) throw new Error(`${at.name} was signed in to again while this was under way. Try again.`)
    const timeout = AbortSignal.timeout(60_000)
    const answer = await fetch(new URL(path, account.serverAt(at.url)), {
      method,
      headers: { authorization: `Bearer ${token}`, accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    const raw = await answer.text()
    if (answer.status === 401 && !fresh) {
      // This hour's key may have been taken back early: once more with a new one.
      fresh = true
      continue
    }
    if (answer.status === 401) throw new account.Refused(`Google no longer takes ${at.name}’s sign-in.`)
    // An answer that came cut short is no answer: not, say, a list of no sites.
    if (answer.ok) {
      try {
        return JSON.parse(raw) as T
      } catch {
        throw new Error(`${at.name} answered with something that is not an answer. Try again.`)
      }
    }
    let json: any = {}
    try {
      json = JSON.parse(raw)
    } catch {
      // Said below without Google's words.
    }
    const said = String(json?.error?.message ?? '').slice(0, 400)
    if (answer.status === 429) throw new Error(`Google’s limit for ${at.name} was reached${said ? ` (${said})` : ''}. Try again in a few minutes; a site’s page inspections stop for the day after 2,000.`)
    throw new Error(`${at.name}: ${said || `Google answered ${answer.status}.`}`)
  }
}

// ---- the sites, which is what an account has in Search Console

/** What the account may do in a site, by Google's name for it: `siteOwner` in its answers, `SITE_OWNER` in its reference, so both, written alike. */
const ACCESS: Record<string, SiteChoice['access']> = {
  siteowner: 'owner',
  sitefulluser: 'full',
  siterestricteduser: 'restricted',
  siteunverifieduser: 'unverified',
}
const ACCESS_SAID: Record<SiteChoice['access'], string> = {
  owner: 'owner',
  full: 'full user',
  restricted: 'restricted user: most data, read only',
  unverified: 'not verified: Google shows nothing of it until the user verifies it in Search Console',
}

/** The sites the account has in Search Console, whole domains first, each with what the account may do there. */
export async function sitesOf(at: At, signal?: AbortSignal): Promise<SiteChoice[]> {
  const found = await ask<{ siteEntry?: { siteUrl?: unknown; permissionLevel?: unknown }[] }>(at, 'GET', 'webmasters/v3/sites', undefined, signal)
  return (Array.isArray(found?.siteEntry) ? found.siteEntry : [])
    .filter((s) => typeof s?.siteUrl === 'string' && s.siteUrl)
    .map((s) => ({ url: String(s.siteUrl), access: ACCESS[String(s.permissionLevel).replace(/_/g, '').toLowerCase()] ?? 'unverified' }))
    .sort((a, b) => Number(b.url.startsWith('sc-domain:')) - Number(a.url.startsWith('sc-domain:')) || a.url.localeCompare(b.url))
}

/** Signs in and lists the sites, which is all a check of the account is. */
export const check = async (at: At) => void (await sitesOf(at))

/** The settings, with the sites the account has now. */
export const withSites = (settings: PowerSettings, sites: SiteChoice[]): PowerSettings => ({ ...settings, sites })

/**
 * The site a bot means, out of the account's: the one it named exactly, else the one an address
 * it gave is under. A bare domain ("example.com") is the whole domain where the account has it;
 * an address is the site most closely around it.
 */
export function siteFor(sites: SiteChoice[], given: string): SiteChoice | undefined {
  const exact = sites.find((s) => s.url === given)
  if (exact) return exact
  let where: URL
  try {
    where = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(given) ? given : `https://${given.replace(/^sc-domain:/i, '')}`)
  } catch {
    return undefined
  }
  const host = where.hostname.toLowerCase().replace(/\.$/, '')
  const domains = sites
    .filter((s) => s.url.startsWith('sc-domain:'))
    .filter((s) => {
      const d = s.url.slice('sc-domain:'.length).toLowerCase()
      return host === d || host.endsWith(`.${d}`)
    })
    .sort((a, b) => b.url.length - a.url.length)
  const prefixes = sites
    .filter((s) => !s.url.startsWith('sc-domain:'))
    .filter((s) => {
      try {
        const site = new URL(s.url)
        return site.protocol === where.protocol && site.host.toLowerCase() === where.host.toLowerCase() && where.pathname.startsWith(site.pathname)
      } catch {
        return false
      }
    })
    .sort((a, b) => b.url.length - a.url.length)
  // Given as a bare name, or the home page: the whole domain. A page deeper in: the site around it.
  const whole = /^[a-z][a-z0-9+.-]*:\/\//i.test(given) ? where.pathname === '/' : true
  return whole ? (domains[0] ?? prefixes[0]) : (prefixes[0] ?? domains[0])
}

// ---- days, as Search Console counts them

/** Search Console's day: in California time. */
const todayThere = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const plusDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const DAY = /^\d{4}-\d{2}-\d{2}$/
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1

/** The last day each site has full figures for, found out once an hour, by the bot, site and account. */
const lastDays = new Map<string, { day: string; at: number }>()

// ---- what the bot may ask for

const DIMENSIONS: Record<string, string> = {
  query: 'QUERY',
  page: 'PAGE',
  country: 'COUNTRY',
  device: 'DEVICE',
  date: 'DATE',
  searchAppearance: 'SEARCH_APPEARANCE',
  brandedClassification: 'BRANDED_CLASSIFICATION',
}
const FILTERED_BY = ['query', 'page', 'country', 'device', 'searchAppearance', 'brandedClassification']
const OPERATORS: Record<string, string> = {
  equals: 'EQUALS',
  notEquals: 'NOT_EQUALS',
  contains: 'CONTAINS',
  notContains: 'NOT_CONTAINS',
  includingRegex: 'INCLUDING_REGEX',
  excludingRegex: 'EXCLUDING_REGEX',
}
const TYPES: Record<string, string> = {
  web: 'WEB',
  image: 'IMAGE',
  video: 'VIDEO',
  news: 'NEWS',
  discover: 'DISCOVER',
  googleNews: 'GOOGLE_NEWS',
  webMultimodal: 'WEB_MULTIMODAL',
}
const TYPE_SAID: Record<string, string> = {
  web: 'web search',
  image: 'image search',
  video: 'video search',
  news: 'the News tab',
  discover: 'Discover',
  googleNews: 'Google News',
  webMultimodal: 'Lens and Circle to Search',
}

/** The most rows written into the reply; more go to a file. */
const SHOWN = 200
/** How many rows a reply with a file shows. */
const SHOWN_WITH_FILE = 50
/** The most rows Google gives at a time. */
const MOST_ROWS = 25_000

interface Row {
  keys?: string[]
  clicks?: number
  impressions?: number
  ctr?: number
  position?: number
}

const whole = new Intl.NumberFormat('en-US')
// Discover gives no position: none is made up.
const figures = (r: Row) => [whole.format(r.clicks ?? 0), whole.format(r.impressions ?? 0), `${((r.ctr ?? 0) * 100).toFixed(1)}%`, r.position === undefined ? 'n/a' : r.position.toFixed(1)]
const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

const VERDICT: Record<string, string> = {
  PASS: 'yes',
  PARTIAL: 'yes, with warnings',
  FAIL: 'no, because of an error',
  NEUTRAL: 'no (left out, not an error)',
}

/** Search Console's names for a state, as words ("BLOCKED_BY_META_TAG" → "blocked by meta tag"). */
const words = (value: unknown) => String(value ?? '').toLowerCase().replace(/_/g, ' ')
const dayOf = (value: unknown) => (typeof value === 'string' && value ? value.slice(0, 10) : 'never')

/** The tools a bot gets for Search Console. They only read. */
export function tools(setup: Setup): ServiceTool[] {
  const { name } = setup
  const toolName = (own: string) => `mcp__${setup.id}__${own}`

  /** Does what asks Search Console, and says plainly when Google no longer takes the sign-in. */
  async function plainly<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work()
    } catch (e) {
      if (e instanceof account.Refused) {
        setup.report({ state: 'needs-login', tools: 0 })
        throw new Error(`${name} is not signed in any more. The user signs you in again, under Superpowers in your settings.`)
      }
      throw e
    }
  }
  const sc = <T = any>(method: 'GET' | 'POST', path: string, body?: unknown, signal?: AbortSignal) => plainly(() => ask<T>(setup, method, path, body, signal))

  /** The account's sites, as last found, or found now when a bot names one that was not there then. */
  async function siteOf(given: unknown, signal?: AbortSignal): Promise<SiteChoice> {
    const want = String(given ?? '').trim()
    if (!want) throw new Error('Say which site, as `sites` lists it.')
    let sites = setup.settings.sites ?? []
    let site = siteFor(sites, want)
    if (!site) {
      sites = await sitesFound(signal)
      site = siteFor(sites, want)
    }
    if (!site) throw new Error(`“${want}” is not a site the user’s account (${setup.account}) has in Search Console. ${sites.length ? `It has: ${sites.map((s) => s.url).join(', ')}.` : 'It has none.'} The user adds a site in Search Console itself.`)
    if (site.access === 'unverified') throw new Error(`${setup.account} is not verified for ${site.url} in Search Console, so Google shows nothing of it. The user verifies it there first.`)
    return site
  }

  /** Lists the account's sites again, and keeps them in the settings while it is still this account's. */
  async function sitesFound(signal?: AbortSignal): Promise<SiteChoice[]> {
    const sites = await plainly(() => sitesOf(setup, signal))
    try {
      const now = powerSettings(setup.botId, setup.id)
      if (JSON.stringify(now.sites) !== JSON.stringify(sites)) savePowerSettings(setup.botId, setup.id, withSites(now, sites))
    } catch {
      // Gone meanwhile: nothing to keep them in.
    }
    return sites
  }

  /**
   * The last day Google's figures for a site are final: the day before the first it says is still
   * incomplete, whatever the site's own traffic was. When Google does not say, three days ago: its
   * figures are two or three days behind.
   */
  async function lastDayOf(site: SiteChoice, type: string, signal?: AbortSignal): Promise<string> {
    const key = `${setup.botId}\n${setup.id}\n${setup.account}\n${site.url}\n${type}`
    const kept = lastDays.get(key)
    if (kept && Date.now() - kept.at < 3_600_000) return kept.day
    const today = todayThere()
    // Google says where its incomplete days begin only for all data, grouped by day.
    const found = await sc<{ metadata?: { firstIncompleteDate?: unknown } }>('POST', `webmasters/v3/sites/${encodeURIComponent(site.url)}/searchAnalytics/query`, { startDate: plusDays(today, -10), endDate: today, dimensions: ['DATE'], type: TYPES[type], dataState: 'ALL', rowLimit: 20 }, signal)
    const first = found?.metadata?.firstIncompleteDate
    const day = typeof first === 'string' && DAY.test(first) ? plusDays(first, -1) : plusDays(today, -3)
    lastDays.set(key, { day, at: Date.now() })
    return day
  }

  const read = (own: string, description: string, parameters: Record<string, unknown>, required: string[], work: (args: Record<string, any>, signal?: AbortSignal) => Promise<string>): ServiceTool => ({
    name: toolName(own),
    own,
    description: `[${name}] ${description}`,
    parameters: { type: 'object', properties: parameters, required, additionalProperties: false },
    app: name,
    readOnly: true,
    call: async (args, signal) => text(await work(args, signal)),
    run: (args, ctx) => work(args, ctx.signal),
  })
  const str = (description: string) => ({ type: 'string', description })

  return [
    read('sites', 'The sites the user’s Google Account has in Search Console, and what it may see in each. A site is a whole domain (sc-domain:example.com) or an address and what is under it (https://example.com/blog/).', {}, [], async (_args, signal) => {
      const sites = await sitesFound(signal)
      if (!sites.length) return `${setup.account} has no sites in Search Console. The user adds one at https://search.google.com/search-console.`
      return [`Sites of ${setup.account} in Search Console:`, ...sites.map((s) => `- ${s.url} (${ACCESS_SAID[s.access]})`)].join('\n')
    }),

    read(
      'search_performance',
      'How a site does in Google Search: clicks, impressions, click-through rate and average position, in total or grouped by search query, page, country, device, day, search appearance or branded/non-branded. Figures are two or three days behind; without dates you get the 28 days up to the last full day. Rows come most clicked first (by day, in order of days). Queries few people search are left out of rows by Google for privacy, so rows add up to less than the totals, which are given too. More than 200 rows are saved to a CSV file in your files and only the first 50 shown.',
      {
        site: str('The site, as `sites` lists it, or its domain or an address in it'),
        startDate: str('First day, YYYY-MM-DD, California time. Google keeps 16 months.'),
        endDate: str('Last day, YYYY-MM-DD. Leave out for the last full day.'),
        dimensions: { type: 'array', items: { type: 'string', enum: Object.keys(DIMENSIONS) }, description: 'What to group by, in order. None for the totals. searchAppearance can only be grouped on its own; to see the queries of one appearance, filter by it instead.' },
        filters: {
          type: 'array',
          description: 'Only rows that match all of these. Countries are ISO 3166-1 alpha-3 codes in lower case (usa, deu); devices DESKTOP, MOBILE or TABLET; brandedClassification BRANDED or NON_BRANDED.',
          items: {
            type: 'object',
            properties: {
              dimension: { type: 'string', enum: FILTERED_BY },
              operator: { type: 'string', enum: Object.keys(OPERATORS), description: 'equals when left out' },
              expression: { type: 'string' },
            },
            required: ['dimension', 'expression'],
            additionalProperties: false,
          },
        },
        type: { type: 'string', enum: Object.keys(TYPES), description: 'Which results: web search (the default), image, video, news (the News tab), discover, googleNews, webMultimodal (Lens, Circle to Search)' },
        rows: { type: 'number', description: 'How many rows, most first: 50 when left out, up to 25,000' },
        startRow: { type: 'number', description: 'Rows to skip, for the next page of rows' },
        fresh: { type: 'boolean', description: 'Include the last days, whose figures are not complete yet' },
      },
      ['site'],
      async (args, signal) => {
        const site = await siteOf(args.site, signal)
        const type = args.type === undefined ? 'web' : String(args.type)
        if (!TYPES[type]) throw new Error(`type is one of: ${Object.keys(TYPES).join(', ')}.`)
        const dims: string[] = Array.isArray(args.dimensions) ? args.dimensions.map(String) : []
        for (const d of dims) if (!DIMENSIONS[d]) throw new Error(`“${d}” is not something to group by. It is one of: ${Object.keys(DIMENSIONS).join(', ')}.`)
        if (new Set(dims).size !== dims.length) throw new Error('Group by each thing once.')
        const filters = (Array.isArray(args.filters) ? args.filters : []).map((f: any) => {
          const dimension = String(f?.dimension ?? '')
          const operator = f?.operator === undefined ? 'equals' : String(f.operator)
          if (!FILTERED_BY.includes(dimension)) throw new Error(`A filter’s dimension is one of: ${FILTERED_BY.join(', ')}.`)
          if (!OPERATORS[operator]) throw new Error(`A filter’s operator is one of: ${Object.keys(OPERATORS).join(', ')}.`)
          if (typeof f?.expression !== 'string' || !f.expression) throw new Error('Give each filter an expression.')
          return { dimension: DIMENSIONS[dimension], operator: OPERATORS[operator], expression: f.expression }
        })
        const wanted = args.rows === undefined ? 50 : Number(args.rows)
        if (!Number.isInteger(wanted) || wanted < 1 || wanted > MOST_ROWS) throw new Error('rows is a whole number from 1 to 25,000.')
        const skip = args.startRow === undefined ? 0 : Number(args.startRow)
        if (!Number.isInteger(skip) || skip < 0) throw new Error('startRow is a whole number, 0 or more.')
        for (const key of ['startDate', 'endDate']) if (args[key] !== undefined && !(typeof args[key] === 'string' && DAY.test(args[key]))) throw new Error(`${key} is a day written YYYY-MM-DD.`)
        const fresh = args.fresh === true
        const endDate: string = args.endDate ?? (fresh ? todayThere() : await lastDayOf(site, type, signal))
        const startDate: string = args.startDate ?? plusDays(endDate, -27)
        if (startDate > endDate) throw new Error(`startDate comes after endDate (${endDate}${args.endDate === undefined ? ', the last day with full figures' : ''}).`)

        const path = `webmasters/v3/sites/${encodeURIComponent(site.url)}/searchAnalytics/query`
        const base = { startDate, endDate, type: TYPES[type], dataState: fresh ? 'ALL' : 'FINAL', ...(filters.length ? { dimensionFilterGroups: [{ groupType: 'AND', filters }] } : {}) }
        // The rows asked for, and beside them, the totals they are part of. Google counts rows by page differently (each
        // page shown is an impression), so their totals are counted that way too.
        const byPage = dims.includes('page')
        const [found, totals] = await Promise.all([
          sc<{ rows?: Row[]; metadata?: { firstIncompleteDate?: string } }>('POST', path, { ...base, dimensions: dims.map((d) => DIMENSIONS[d]), rowLimit: wanted, startRow: dims.length ? skip : 0 }, signal),
          dims.length ? sc<{ rows?: Row[] }>('POST', path, { ...base, ...(byPage ? { aggregationType: 'BY_PAGE' } : {}) }, signal) : null,
        ])
        const rows = Array.isArray(found?.rows) ? found.rows : []
        const total = dims.length ? totals?.rows?.[0] : rows[0]

        const days = daysBetween(startDate, endDate)
        const head = [
          `${site.url}, ${TYPE_SAID[type]}, ${startDate} to ${endDate} (${days} day${days === 1 ? '' : 's'}${fresh ? ', with the last days still incomplete' : ''})${dims.length ? `, by ${dims.join(' and ')}` : ''}${filters.length ? `, filtered` : ''}.`,
          total ? `In total${byPage ? ', counted by page' : ''}: ${figures(total)[0]} clicks, ${figures(total)[1]} impressions, click-through rate ${figures(total)[2]}, average position ${figures(total)[3]}.` : 'No clicks or impressions in these days.',
          ...(found?.metadata?.firstIncompleteDate ? [`Figures from ${found.metadata.firstIncompleteDate} on are not complete yet.`] : []),
        ]
        if (!dims.length) return head.join('\n')
        if (!rows.length) return [...head, skip ? 'No more rows.' : 'No rows.'].join('\n')
        const header = [...dims, 'clicks', 'impressions', 'ctr', 'position']
        const lines = rows.map((r) => [...(r.keys ?? []).map(String), ...figures(r)])
        const more = rows.length === wanted ? `There may be more: ask again with startRow ${skip + rows.length}.` : ''
        if (rows.length <= SHOWN) return [...head, '', header.join(' | '), ...lines.map((l) => l.join(' | ')), ...(more ? ['', more] : [])].join('\n')
        const csv = [header, ...rows.map((r) => [...(r.keys ?? []).map(String), String(r.clicks ?? 0), String(r.impressions ?? 0), String(r.ctr ?? 0), r.position === undefined ? '' : String(r.position)])].map((l) => l.map(csvCell).join(',')).join('\n')
        const file = writeIn(setup.botId, `search-console ${site.url.replace(/^sc-domain:|^https?:\/\//, '').replace(/[^a-z0-9.-]+/gi, '-').replace(/-+$/, '')} ${startDate} to ${endDate} by ${dims.join('-')}.csv`, Buffer.from(`${csv}\n`))
        return [...head, `${rows.length} rows, saved in full to ${file} (the click-through rate there is a fraction, not a percentage). The first ${SHOWN_WITH_FILE}:`, '', header.join(' | '), ...lines.slice(0, SHOWN_WITH_FILE).map((l) => l.join(' | ')), ...(more ? ['', more] : [])].join('\n')
      },
    ),

    read(
      'inspect_page',
      'What Google knows of one page: whether it is in Google’s index and why not, when Google last crawled it, the canonical Google chose, the sitemaps listing it, and its rich results. One page a call; Google inspects at most 2,000 pages of a site a day, so inspect the pages that matter, not a whole site.',
      { url: str('The page’s full address'), site: str('The site it is in, as `sites` lists it; found from the address when left out') },
      ['url'],
      async (args, signal) => {
        const url = String(args.url ?? '').trim()
        if (!URL.canParse(url) || !/^https?:$/.test(new URL(url).protocol)) throw new Error('Give the page’s full address, starting with https://.')
        const site = await siteOf(args.site ?? url, signal)
        const found = await sc<{ inspectionResult?: any }>('POST', 'v1/urlInspection/index:inspect', { inspectionUrl: url, siteUrl: site.url }, signal)
        const r = found?.inspectionResult ?? {}
        const index = r.indexStatusResult ?? {}
        const lines = [
          `${url} (in ${site.url}):`,
          `- In Google’s index: ${VERDICT[index.verdict] ?? 'unknown'}${index.coverageState ? ` (${index.coverageState})` : ''}.`,
          `- Last crawled: ${dayOf(index.lastCrawlTime)}${index.crawledAs ? `, as ${words(index.crawledAs)}` : ''}; fetching it: ${words(index.pageFetchState) || 'unknown'}.`,
          `- robots.txt: ${words(index.robotsTxtState) || 'unknown'}; indexing: ${words(index.indexingState) || 'unknown'}.`,
          `- Canonical: the page says ${index.userCanonical ?? 'none'}; Google chose ${index.googleCanonical ?? 'none (not indexed)'}.`,
        ]
        if (Array.isArray(index.sitemap) && index.sitemap.length) lines.push(`- Listed in sitemaps: ${index.sitemap.join(', ')}.`)
        if (Array.isArray(index.referringUrls) && index.referringUrls.length) lines.push(`- Linked from (some): ${index.referringUrls.slice(0, 5).join(', ')}${index.referringUrls.length > 5 ? `, and ${index.referringUrls.length - 5} more` : ''}.`)
        const rich = r.richResultsResult
        if (rich) {
          const kinds = (Array.isArray(rich.detectedItems) ? rich.detectedItems : []).map((d: any) => {
            const issues = (Array.isArray(d.items) ? d.items : []).flatMap((i: any) => (Array.isArray(i.issues) ? i.issues : []).map((x: any) => `${words(x.severity)}: ${x.issueMessage}`))
            return `${d.richResultType}${issues.length ? ` (${[...new Set(issues)].join('; ')})` : ''}`
          })
          lines.push(`- Rich results: ${VERDICT[rich.verdict] ?? words(rich.verdict)}${kinds.length ? `: ${kinds.join(', ')}` : ''}.`)
        }
        if (r.ampResult) lines.push(`- AMP page ${r.ampResult.ampUrl ?? ''}: ${VERDICT[r.ampResult.verdict] ?? words(r.ampResult.verdict)}.`)
        if (typeof r.inspectionResultLink === 'string') lines.push(`- In Search Console: ${r.inspectionResultLink}`)
        return lines.join('\n')
      },
    ),

    read('sitemaps', 'The sitemaps Google knows for a site: when each was submitted and last read, how many pages it lists, and its errors and warnings.', { site: str('The site, as `sites` lists it, or its domain') }, ['site'], async (args, signal) => {
      const site = await siteOf(args.site, signal)
      const found = await sc<{ sitemap?: any[] }>('GET', `webmasters/v3/sites/${encodeURIComponent(site.url)}/sitemaps`, undefined, signal)
      const maps = Array.isArray(found?.sitemap) ? found.sitemap : []
      if (!maps.length) return `Google knows no sitemaps for ${site.url}. Someone with full access submits one in Search Console (Indexing › Sitemaps), or lists it in robots.txt.`
      return [
        `Sitemaps of ${site.url}:`,
        ...maps.map((m) => {
          const contents = (Array.isArray(m.contents) ? m.contents : []).map((c: any) => `${whole.format(Number(c.submitted ?? 0))} ${words(c.type)}`).join(', ')
          return `- ${m.path}${m.isSitemapsIndex ? ' (a list of sitemaps)' : ''}: submitted ${dayOf(m.lastSubmitted)}, last read ${m.isPending ? 'not yet' : dayOf(m.lastDownloaded)}; ${Number(m.errors ?? 0)} errors, ${Number(m.warnings ?? 0)} warnings${contents ? `; lists ${contents}` : ''}.`
        }),
      ].join('\n')
    }),
  ]
}
