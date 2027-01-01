// What OpenKumi shows when something is shared with it from another app (extension/), from the app's
// side (app/ShareModule.swift): whom the sheet offers, and what it could not send.
import { requireOptionalNativeModule } from 'expo'
import type { ChannelMention } from '@openkumi/shared'

/** One message the sheet left for the app to send. */
export interface Left {
  /** What the server knows it by: the sheet may have got it through without hearing of it. */
  id: string
  to: { kind: 'bot' | 'channel'; id: string }
  text: string
  mentions: ChannelMention[]
  files: { uri: string; name: string; type: string; size: number }[]
  writtenAt: number
}

interface Native {
  /** Tells the sheet whom it can offer: a `Whom` (shared/Whom.swift), as JSON. */
  whom(whom: string): Promise<void>
  /** What is left for the app to send, the oldest first, and whether iOS is still sending something. `tag` is the phone's name at its computer. */
  left(tag: string): Promise<{ kept: Left[]; busy: boolean }>
  /** The app has this one now. */
  taken(id: string): Promise<void>
  /** The phone has left its computer: nobody is offered, and nothing waits. */
  forget(): Promise<void>
  addListener(name: 'onLeft', listener: () => void): { remove(): void }
}

// Missing from an app built before it had a share sheet, and on Android, where `OpenKumiShare` is something else (modules/share-android).
export const share = requireOptionalNativeModule<Native>('OpenKumiShareSheet')
