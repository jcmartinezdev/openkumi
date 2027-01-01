// Sharing a picture the app made from an Android phone, and keeping it in the phone's pictures
// (android/…/ShareModule.kt). The iPhone's is modules/save, which also saves files of the server's;
// this has a name of its own so that the buttons for those do not show before Android can do them.
import { requireOptionalNativeModule } from 'expo'

interface Native {
  /** Whether pictures can be kept without asking for the phone's storage: from Android 10 on. */
  keeps(): boolean
  /** Opens the phone's share sheet with a picture, given by its content:// address. Resolves once it is open: Android does not say what was done with it. */
  share(uri: string): Promise<void>
  /** Puts a copy of the picture in the phone's pictures, under Pictures/OpenKumi. */
  keep(uri: string, name: string): Promise<void>
}

/** Missing on the iPhone, and from an app built before it was added. */
export const sharing = requireOptionalNativeModule<Native>('OpenKumiShare')
