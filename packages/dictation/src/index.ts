// The phone's dictation: what is said is written down on the phone, and only the words come out of
// it. The iPhone's is here (apple/DictationModule.swift), with Apple's speech models. Android's goes by
// the same name and answers to the same calls, and is with the app's other Android code
// (apps/mobile/modules/dictation-android): what is in this folder decides whether the iPhone app needs a
// new build.
import { requireOptionalNativeModule } from 'expo'
import type { DictationEvent, Listener } from '@openkumi/shared/dictation'

interface Native {
  isAvailable(): boolean
  start(locale: string | null): Promise<void>
  stop(): Promise<void>
  cancel(): Promise<void>
  addListener(name: 'onDictation', listener: (event: DictationEvent) => void): { remove(): void }
}

// Missing from an app built before dictation was added.
const native = requireOptionalNativeModule<Native>('OpenKumiDictation')

/** The phone's way of taking dictation, or null where it has none (before iOS 26 or Android 13, or an Android phone that cannot write down speech on its own). */
export const listener: Listener | null = native?.isAvailable()
  ? {
      start: (locale) => native.start(locale ?? null),
      stop: () => native.stop(),
      cancel: () => native.cancel(),
      onEvent(fn) {
        const subscription = native.addListener('onDictation', fn)
        return () => subscription.remove()
      },
    }
  : null
