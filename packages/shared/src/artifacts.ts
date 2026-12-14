/** A small library entry. Neither the design nor any of its data travels in app snapshots. */
export interface ArtifactSummary {
  id: string
  botId: string
  title: string
  description: string
  /** Increases only when the owner prompts the bot to change the artifact. */
  revision: number
  edited: number
  /** Minutes between reads. Zero means manual refresh only. */
  every: number
  refreshed: number
  attempted: number
  next?: number
  error?: string
}

export type ArtifactValue = string | number | boolean | null
export interface ArtifactSnapshot {
  data: Record<string, ArtifactValue | Record<string, ArtifactValue>[]>
  history: Record<string, { at: number; value: number }[]>
  reports: Record<string, { file: string; modified: number }>
}

export interface Artifact extends ArtifactSummary, ArtifactSnapshot {
  html: string
  collections?: RecordCollection[]
  records?: ArtifactRecords
  /**
   * The ids of the bot's automations whose prompt names where one of its reports is written, the
   * next to run first. Refresh only rereads a report; one of these writes a new one. Missing from
   * older servers and when there are none.
   */
  writers?: string[]
}

export interface ArtifactCard {
  type: 'artifact'
  artifactId: string
  draft?: RecordDraft
  title: string
  revision: number
}

/** These are descriptions of controls, never SQL identifiers or executable validation rules. */
export interface RecordField {
  name: string
  label: string
  type: 'text' | 'number' | 'date' | 'choice' | 'boolean'
  optional?: boolean
  options?: string[]
}
export interface RecordCollection {
  name: string
  label: string
  fields: RecordField[]
}
export type RecordValues = Record<string, string | number | boolean>
export interface ArtifactRecord {
  id: string
  collection: string
  values: RecordValues
}
export interface RecordChange {
  at: number
  before?: ArtifactRecord
  after?: ArtifactRecord
}
export interface ArtifactRecords {
  version: number
  rows: ArtifactRecord[]
  changes: RecordChange[]
  backups: string[]
}
export interface RecordDraft {
  collection: string
  values: RecordValues
  proposal?: string
}
