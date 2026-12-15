// Saving pictures and videos into Photos and sharing files from the iPhone (apple/SaveModule.swift). The app
// downloads the files first (src/Save.tsx); this hands them to the system.
import { requireOptionalNativeModule } from 'expo'

interface Native {
  /** There in a build that adds videos to Photos as videos (MP4, M4V, MOV); missing from one built before. */
  savesVideos?(): boolean
  /** Adds pictures and videos on the phone to Photos. Gives back the paths Photos would not take; rejects with code ERR_DENIED when not allowed to add. */
  saveToPhotos(paths: string[]): Promise<string[]>
  /** Opens the share sheet with files on the phone. Resolves when it is closed: whether something was done with them. */
  share(paths: string[]): Promise<boolean>
  /** There in a build that saves files into Files: asks for a folder and copies the files there. Resolves with whether they were saved. */
  saveToFiles?(paths: string[]): Promise<boolean>
}

// Missing from an app built before saving was added: the buttons are then not shown.
export const saving = requireOptionalNativeModule<Native>('OpenKumiSave')
