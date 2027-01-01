import { requireOptionalNativeModule } from 'expo'

/**
 * Android's widgets answer to what the iPhone's do, which modules/widgets describes. This is the one
 * thing of their own: Android keeps the link the app was opened with, and is told once it was read.
 */
const native = requireOptionalNativeModule<{ linkDone?(): void }>('OpenKumiWidgets')
export const linkDone = () => native?.linkDone?.()
