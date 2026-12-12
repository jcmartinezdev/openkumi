/** Declarative, versioned data only. Widgets and model proposals never supply executable code. */
export type DashboardSource = 'runs' | 'tokens' | 'linear' | 'sentry' | 'posthog' | 'json'
export interface Widget {
  id: string
  title: string
  source: DashboardSource
  chart: 'number' | 'line' | 'bars' | 'list'
  every: number
  /** Team, project ID or public URL. */
  target: string
  /** Organization, event or JSON field path. */
  field: string
  /** Name of a site-scoped secret. Never its value. */
  account: string
  region: 'us' | 'eu'
  /** Opaque connection generation returned by preview, checked before each read. */
  binding?: string
}
export interface DashboardSpec {
  title: string
  widgets: Widget[]
  mode: 'monitor' | 'alert' | 'investigate'
  rule?: { widget: string; below: boolean; threshold: number }
  commentary: boolean
}
export interface Sample {
  at: number
  value: number
  rows?: { key: string; title: string; state: string }[]
  more?: boolean
}
export interface SourceState {
  latest?: Sample
  attempted?: number
  error?: string
  failures: number
  next: number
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
}
export interface Dashboard extends DashboardSummary {
  version: 1
  spec: DashboardSpec
  readings: Record<string, SourceState>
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
export type DashboardPreview = { ticket: string; spec: DashboardSpec; readings: Record<string, Sample> }
