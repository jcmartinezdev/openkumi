// The app's widgets on the Home Screen and the Lock Screen (extension/), from the app's side
// (app/WidgetsModule.swift): what they are handed, and the tap on the call button in Control Center.
import { requireOptionalNativeModule } from 'expo'
import type { EmojiSpot } from '@openkumi/client/mascot'

/** A picture as Skia draws it: PNG in base64, without the bot's emoji, and where that goes. */
export interface Picture {
  png: string
  emoji: EmojiSpot | null
}

interface Native {
  /** Hands over the computer to reach. Gives back the pass the widgets' taps come with. */
  pair(server: { key: string; serverId?: string; addresses: { url: string; patience: number }[]; language: string; locale: string }): Promise<string>
  /** The phone has left the computer: the widgets forget it, and what the bots look like. */
  forget(): Promise<void>
  /** The bots there are pictures of, each with the label it was drawn with. */
  drawn(): Promise<Record<string, string>>
  draw(id: string, label: string, color: string, emoji: string, head: Picture, whole: Picture): Promise<void>
  erase(id: string): Promise<void>
  /** The owner wrote to this bot: iOS may offer it at the top of its share sheet. Missing from an app built before it had one of its own. */
  talked?(id: string, name: string): void
  /** It is not to offer this one there, whatever was written to it before. */
  untalked?(id: string): void
  /** Has every widget ask the computer again. */
  reload(): void
  /** When the call button was tapped, in seconds since 1970, if this was not asked since. */
  taken(): number | null
  addListener(name: 'onTap', listener: () => void): { remove(): void }
}

// Missing from an app built before it had widgets, and on Android.
export const widgets = requireOptionalNativeModule<Native>('OpenKumiWidgets')
