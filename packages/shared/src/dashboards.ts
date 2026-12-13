/** Sources, schedules and rules are declarative. Only the isolated viewer draws a bot's design. */
export type DashboardSource = 'runs' | 'tokens' | 'linear' | 'sentry' | 'posthog' | 'json' | 'report'
export interface Widget {
  id: string
  title: string
  source: DashboardSource
  chart: 'number' | 'line' | 'bars' | 'list'
  every: number
  /** Team, project ID, public URL or a JSON report in this bot's files. */
  target: string
  /** Organization, event or JSON field path. */
  field: string
  /** Name of a site-scoped secret. Never its value. */
  account: string
  region: 'us' | 'eu'
  /** Opaque connection generation returned by preview, checked before each read. */
  binding?: string
}
export interface DashboardView {
  html: string
  /** Stable positions in the design even when the owner reorders the widgets. */
  ids: string[]
  /** Optional rows from one of the reports, for filters and tables. */
  table?: { widget: string; field: string; columns: string[] }
}
export type DashboardRows = Record<string, string | number | boolean | null>[]
export interface DashboardSpec {
  title: string
  widgets: Widget[]
  view?: DashboardView
  mode: 'monitor' | 'alert' | 'investigate'
  rule?: { widget: string; below: boolean; threshold: number }
  commentary: boolean
}
export interface Sample {
  at: number
  value: number
  /** The report that supplied this reading, even when the dashboard checks more often. */
  report?: { file: string; modified: number; unit?: '%' | 's' | 'k' }
  rows?: { key: string; title: string; state: string }[]
  more?: boolean
}
/** A proposal in a chat. The reserved id lets every client open the same dashboard once saved. */
export interface DashboardDraft {
  type: 'dashboard_draft'
  dashboardId: string
  spec: DashboardSpec
  /** Local file values at the time of the proposal. Never used as the save baseline. */
  readings?: Record<string, Sample>
}
export interface SourceState {
  latest?: Sample
  attempted?: number
  error?: string
  failures: number
  next: number
}
/**
 * What a list shows of a dashboard without opening it: its first widget that draws a number (or its
 * first widget), the latest reading and the last few, oldest first. Gaps are left out.
 */
export interface DashboardHeadline {
  widget: string
  title: string
  source: DashboardSource
  chart: Widget['chart']
  every: number
  value?: number
  at?: number
  /** The latest read failed; `value` is the last good one. */
  error?: boolean
  recent: number[]
}
export interface DashboardSummary {
  id: string
  botId: string
  title: string
  pinned: boolean
  status: 'active' | 'paused' | 'archived'
  updated: number
  revision: number
  mode: DashboardSpec['mode']
  stale: boolean
  notice?: { id: string; body: string }
  /** Missing from servers before 0.0.27. */
  headline?: DashboardHeadline
  /** How many widgets it has. Missing from servers before 0.0.27. */
  widgets?: number
}
export interface Dashboard extends DashboardSummary {
  version: 1
  spec: DashboardSpec
  readings: Record<string, SourceState>
  /** The selected columns only. Never sent to a model or kept in the point history. */
  table?: DashboardRows
  tableError?: string
  breached?: boolean
  incident?: {
    id: string
    at: number
    body: string
    report?: string
    draft?: { draftId: string; title: string; description: string; widget: string }
    action?: string
    issueUrl?: string
  }
  comment?: string
  activity: { at: number; text: string }[]
  reads: number
  modelRuns: number
  tokens: number
}
export type DashboardDetail = Dashboard & { history: Record<string, { at: number; value: number | null }[]> }
export type DashboardPreview = { ticket: string; spec: DashboardSpec; readings: Record<string, Sample>; table?: DashboardRows }
/** The numbers in a public JSON feed, each with the path a widget reads it by. */
export type FeedNumbers = { address: string; numbers: { path: string; value: number }[]; more: number }
