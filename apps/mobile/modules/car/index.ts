// A car's screen, through CarPlay (apple/Car.swift): what the app shows there, and what is tapped.
import { requireOptionalNativeModule } from 'expo'
import type { CarScreen } from '@openkumi/client/car'
import type { EmojiSpot } from '@openkumi/client/mascot'

export type CarAction = { id: 'hangUp' | 'noScreen' | 'mute' | 'unmute' | 'dismiss'; of: string }

interface Native {
  /** The app hears what is tapped from now on. Says whether a car's screen is there, and the bot tapped there before the app could hear it ("" for none). */
  start(): Promise<{ connected: boolean; tapped: string }>
  show(screen: CarScreen): Promise<void>
  /** Forgets the list kept for the next car, and the one shown: the phone has left the computer it was of. */
  forget(): Promise<void>
  /** A picture for rows and calls to name, and where the bot's emoji goes on it. */
  keep(name: string, png: string, emoji: EmojiSpot | null): Promise<void>
  addListener(name: 'onConnected', listener: (event: { connected: boolean }) => void): { remove(): void }
  addListener(name: 'onPick', listener: (event: { id: string }) => void): { remove(): void }
  addListener(name: 'onAction', listener: (event: CarAction) => void): { remove(): void }
}

// Missing from an app built before it could be shown in a car.
export const car = requireOptionalNativeModule<Native>('OpenKumiCar')
