// Dashboard inputs are a closed set of operations. No arbitrary tool arguments, SQL or scripts.
import type { DashboardSpec, Sample, Widget } from '@openkumi/shared'
import { localMetric } from './db.ts'
import { connectionId, toolName } from './mcp.ts'
import * as secrets from './secrets.ts'
import { getPublic, publicUrl, readTool } from './watch.ts'

/** Only fixed diagnostics from these adapters are safe to show in the activity log. */
export class SourceError extends Error {}
const invalid = (message: string): never => {
  throw new SourceError(message)
}
export function field(value: unknown, limit: number, label: string) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit) return invalid(`Check ${label} (1–${limit} characters).`)
  return value.trim()
}

export function cleanSpec(raw: DashboardSpec): DashboardSpec {
  const title = field(raw?.title, 80, 'the dashboard name')
  if (!Array.isArray(raw.widgets) || !raw.widgets.length || raw.widgets.length > 8) return invalid('Choose between one and eight widgets.')
  const ids = new Set<string>()
  const widgets = raw.widgets.map((w): Widget => {
    const id = field(w?.id, 48, 'the widget ID')
    if (!/^[a-zA-Z0-9-]+$/.test(id) || id in Object.prototype || ids.has(id)) return invalid('Use a unique widget ID.')
    ids.add(id)
    const { source, chart, every } = w
    if (!['tokens', 'runs', 'linear', 'sentry', 'posthog', 'json'].includes(source) || ![15, 30, 60, 1440].includes(every))
      return invalid('Check the data source and frequency.')
    if (!(source === 'linear' ? chart === 'list' : ['line', 'bars', 'number'].includes(chart))) return invalid('Choose a chart for this data source.')
    let target = '',
      account = '',
      key = ''
    if (source === 'json') {
      const url = publicUrl(field(w.target, 700, 'the public address'))
      if (url.search || url.hash) return invalid('Use a public JSON address with no query, fragment or credentials.')
      target = url.href
      key = field(w.field, 100, 'the field path')
      if (!/^[\w.-]+$/.test(key)) return invalid('Use dot-separated field names.')
    } else if (source !== 'tokens' && source !== 'runs') {
      target = field(w.target, 90, 'the team or project')
      if (source !== 'linear' || w.account) account = secrets.nameOf(w.account)
      if (source === 'linear' && account && !/^[a-f0-9-]{36}$/i.test(target)) return invalid('Enter the Linear team UUID for this API key.')
      if (source !== 'linear') {
        if (!/^\d+$/.test(target)) return invalid('Enter the numeric project ID.')
        key = field(w.field, 100, source === 'sentry' ? 'the organization slug' : 'the event name')
        if (!(source === 'sentry' ? /^[a-z0-9_-]+$/i : /^[a-z0-9 _$.:/-]+$/i).test(key)) return invalid('Check the organization or event name.')
      }
    }
    return {
      id,
      title: field(w.title, 64, 'the widget title'),
      source,
      chart,
      target,
      every,
      field: key,
      account,
      region: w.region === 'eu' ? 'eu' : 'us',
      binding: typeof w.binding === 'string' ? w.binding.slice(0, 100) : undefined,
    }
  })
  const { mode, rule } = raw
  if (!['monitor', 'alert', 'investigate'].includes(mode)) return invalid('Choose a dashboard mode.')
  const result: DashboardSpec = { title, widgets, mode, commentary: raw.commentary === true }
  if (mode !== 'monitor') {
    if (
      !rule ||
      !widgets.some((w) => w.id === rule.widget && w.source !== 'linear') ||
      !Number.isFinite(rule.threshold) ||
      typeof rule.below !== 'boolean'
    )
      return invalid('Choose a numeric widget and a threshold.')
    result.rule = { widget: rule.widget, threshold: rule.threshold, below: rule.below }
  }
  return result
}

export const sourceKey = (w: Widget) => JSON.stringify([w.source, w.target, w.field, w.account, w.region, w.binding])

function host(w: Widget) {
  if (w.source === 'linear') return 'api.linear.app'
  if (w.source === 'sentry') return 'sentry.io'
  return w.region + '.posthog.com'
}

export function binding(botId: string, w: Widget) {
  if (w.account) {
    return secrets.keyVersion(botId, w.account, host(w)) ?? invalid(`Choose a key saved for ${host(w)} in this bot’s Secrets.`)
  }
  if (w.source === 'linear') return connectionId(botId, 'linear') ?? invalid('Connect Linear in this bot’s Superpowers.')
  return 'local'
}

export function checkBinding(botId: string, w: Widget) {
  if (binding(botId, w) !== w.binding) invalid('Connection changed. Review sources and preview again.')
}

async function request(botId: string, w: Widget, path: string, signal: AbortSignal, body?: unknown) {
  const url = new URL('https://' + host(w) + path)
  const key = await secrets.use(botId, w.account, url)
  checkBinding(botId, w)
  signal.throwIfAborted()
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    signal,
    redirect: 'error',
    headers: { Authorization: (w.source === 'linear' ? '' : 'Bearer ') + key, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok)
    return invalid([401, 403].includes(res.status) ? 'Check the account and API key permissions.' : `The service returned HTTP ${res.status}.`)
  const data = (await res.json()) as any
  if (data?.errors?.length || data?.error) return invalid('The service rejected this query. Check the project and permissions.')
  return data
}

export function issueList(data: any): Omit<Sample, 'at'> {
  const list = data?.issues ?? data
  if (!Array.isArray(list)) return invalid('Linear did not return a structured list of issues.')
  const rows = list.slice(0, 20).map((issue) => ({
    key: field(issue?.identifier, 64, 'the issue identifier'),
    title: field(issue?.title, 1024, 'the issue title').slice(0, 180),
    state: String(issue?.state?.name ?? issue?.status ?? '').slice(0, 60),
  }))
  return { rows, value: rows.length, more: list.length > rows.length || data.hasNextPage === true }
}

export async function readSource(botId: string, w: Widget, signal: AbortSignal): Promise<Sample> {
  const at = Date.now()
  checkBinding(botId, w)
  if (w.source === 'tokens' || w.source === 'runs') return { at, value: localMetric(botId, w.source, at) }
  let value: unknown
  if (w.source === 'linear') {
    if (!w.account) {
      const result = await readTool(botId, toolName('linear', 'list_issues'), { team: w.target, limit: 20 }, signal)
      return { at, ...issueList(result.data) }
    }
    const query =
      'query($id: String!) { team(id: $id) { issues(first: 20, orderBy: updatedAt, filter: {state: {type: {in: ["unstarted","started","backlog"]}}}) { nodes { identifier title state { name } } pageInfo { hasNextPage } } } }'
    const { data } = await request(botId, w, '/graphql', signal, { query, variables: { id: w.target } })
    const issues = data?.team?.issues
    return { at, ...issueList({ issues: issues?.nodes, hasNextPage: issues?.pageInfo?.hasNextPage }) }
  } else if (w.source === 'sentry') {
    const params = new URLSearchParams({ project: w.target, statsPeriod: '1h', dataset: 'errors', field: 'count()' })
    const { data } = await request(botId, w, `/api/0/organizations/${w.field}/events/?${params}`, signal)
    value = data?.[0]?.['count()']
  } else if (w.source === 'posthog') {
    const query = `SELECT count() FROM events WHERE event = '${w.field}' AND timestamp >= now() - INTERVAL 24 HOUR`
    const data = await request(botId, w, `/api/projects/${w.target}/query/`, signal, { query: { kind: 'HogQLQuery', query } })
    value = data?.results?.[0]?.[0]
  } else {
    const res = await getPublic(w.target, signal)
    if (res.status !== 200) return invalid(`Public feed returned HTTP ${res.status}.`)
    value = JSON.parse(res.body)
    for (const key of w.field.split('.')) {
      if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) return invalid('The feed no longer contains that field.')
      value = (value as Record<string, unknown>)[key]
    }
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) return invalid('No numeric value was returned.')
  return { at, value }
}

/** Check the whole team, beyond the dashboard's most recent page, at the time of approval. */
export async function matchingIssue(botId: string, w: Widget, title: string, signal: AbortSignal) {
  if (w.source !== 'linear' || !w.account) return invalid('Select a Linear API connection.')
  const query =
    'query($id: String!, $title: String!) { team(id: $id) { issues(first: 1, filter: {title: {eq: $title}}) { nodes { identifier url } } } }'
  const { data } = await request(botId, w, '/graphql', signal, { query, variables: { id: w.target, title } })
  const issues = data?.team?.issues?.nodes
  if (!Array.isArray(issues)) return invalid('Could not check Linear for existing issues.')
  if (!issues.length) return
  const issue = issues[0]
  if (typeof issue?.url !== 'string' || !issue.url.startsWith('https://linear.app/')) return invalid('Check the existing issue in Linear.')
  return { key: field(issue.identifier, 64, 'the issue identifier'), url: issue.url }
}

// Only the owner's explicit review endpoint can reach this fixed mutation. Never retry an
// ambiguous write. The caller persists the approval as consumed before dispatch.
export async function fileIssue(botId: string, w: Widget, title: string, description: string, signal: AbortSignal) {
  if (w.source !== 'linear' || !w.account) return invalid('Select a Linear API connection.')
  const query = 'mutation($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { identifier url } } }'
  const { data } = await request(botId, w, '/graphql', signal, { query, variables: { input: { teamId: w.target, title, description } } })
  const result = data?.issueCreate
  if (!result?.success || !/^https:\/\/linear\.app\//.test(result.issue?.url)) return invalid('Verify the result in Linear.')
  return { key: field(result.issue.identifier, 64, 'the issue identifier'), url: String(result.issue.url) }
}
