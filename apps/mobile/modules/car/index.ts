// A car's screen, through CarPlay (apple/Car.swift): what the app shows there, and what is tapped.
import { requireOptionalNativeModule } from 'expo'
import type { CarScreen } from '@openkumi/client/car'
import type { EmojiSpot } from '@openkumi/client/mascot'

export type CarAction =
  | { id: 'noScreen' | 'mute' | 'unmute' | 'dismiss'; of: string }
  /** The call with `of` was ended on the car's screen, where it is over already. `end` counts those endings. */
  | { id: 'hangUp'; of: string; end: number }

interface Native {
  /**
   * The app hears what is tapped from now on. Says whether a car's screen is there, the bot tapped
   * there before the app could hear it ("" for none) with the number of that tap, and how many calls
   * were ended on the car's screen so far.
   */
  start(): Promise<{ connected: boolean; tapped: string; tap: number; ends: number }>
  /**
   * What the car shows now. A bot tapped there is shown as being called, ringing, from the tap on:
   * `tap` is the tap the app has looked into by now (0 for none), after which the screen handed over
   * says how the call stands. A call ended on the car's screen is over there at once, before the app
   * has hung up: `heard` is how many of those endings the app had heard of when it worked the screen
   * out, and a call told of from before the last of them is not shown.
   */
  show(screen: CarScreen, tap: number, heard: number): Promise<void>
  /** Forgets the list kept for the next car, and the one shown: the phone has left the computer it was of. */
  forget(): Promise<void>
  /** A picture for rows and calls to name, and where the bot's emoji goes on it. */
  keep(name: string, png: string, emoji: EmojiSpot | null): Promise<void>
  addListener(name: 'onConnected', listener: (event: { connected: boolean }) => void): { remove(): void }
  addListener(name: 'onPick', listener: (event: { id: string; tap: number }) => void): { remove(): void }
  addListener(name: 'onAction', listener: (event: CarAction) => void): { remove(): void }
}

// Missing from an app built before it could be shown in a car.
export const car = requireOptionalNativeModule<Native>('OpenKumiCar')
