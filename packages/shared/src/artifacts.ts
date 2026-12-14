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
  /** The one number its tile in the library leads with, worked out from the data at every refresh. */
  glance?: ArtifactGlance
}

/**
 * What a tile shows: a number, how it moved since the period before, and its recent values for a
 * small chart. The server works it out from the snapshot, so the apps draw it without the page.
 */
export interface ArtifactGlance {
  label: string
  value: number
  previous?: number
  series?: number[]
  chart: 'line' | 'bars'
  /** Which way is good news: down for a search position or a cost. */
  better: 'up' | 'down'
  prefix?: string
  suffix?: string
  /** For bars, how many of the last ones the number adds up, drawn stronger than the ones before. */
  recent?: number
}

/**
 * Where a number is read from: a source that is a number, or one row of a source's records (the
 * last left after `where` and `slice`), or the sum of a column over them. A series takes every row
 * left, or a numeric source's history.
 */
export interface HeadlinePick {
  source: string
  column?: string
  /** For a series: several columns added up on each row, e.g. the visits of three apps. */
  columns?: string[]
  where?: Record<string, string | number | boolean>
  /** Rows as in Array.prototype.slice, e.g. [-7] for the last seven or [-14, -7] for the seven before. */
  slice?: number[]
  sum?: boolean
}

/** The bot's choice of the number a tile leads with. Part of the design, like its sources. */
export interface ArtifactHeadline {
  label: string
  value: HeadlinePick
  previous?: HeadlinePick
  series?: HeadlinePick
  chart?: 'line' | 'bars'
  better?: 'up' | 'down'
  prefix?: string
  suffix?: string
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
