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
}

export interface ArtifactCard {
  type: 'artifact'
  artifactId: string
  title: string
  revision: number
}
