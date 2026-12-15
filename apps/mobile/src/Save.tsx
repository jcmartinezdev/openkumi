// Saving and sharing from the phone what is on the server: a picture or a video into Photos, any
// file through the share sheet (Save Image, Save to Files, AirDrop, Messages…), one or several at
// once. Each file is fetched into the app's caches first, in a folder of its own so it keeps its
// name, and thrown away once the system has it. The phone remembers which of a conversation's
// files it saved to Photos, so a gallery can say it is saved.
import { useSyncExternalStore } from 'react'
import { ActionSheetIOS, Alert, Linking } from 'react-native'
import * as Haptics from 'expo-haptics'
import { Directory, File, Paths } from 'expo-file-system'
import Storage from 'expo-sqlite/kv-store'
import { serverFile } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { saving } from '../modules/save'
import { clearToast, toast } from './Toast'

/** A file of the server to save or share: where it is fetched from, and its name. */
export interface Saveable {
  path: string
  name: string
}

/** Whether this build of the app can save and share; one built before it could shows no button for it. */
export const canSave = !!saving

/** Whether Photos takes a file, by its name: a photo or a picture, not a drawing (SVG) or a document. */
export const isPhoto = (name: string) => /\.(jpe?g|png|gif|heic|heif|webp|tiff?|bmp)$/i.test(name)

/** Whether this build of the app saves videos to Photos; one built before saves only pictures. */
export const savesVideos = typeof saving?.savesVideos === 'function'

/** Whether a file can be saved to Photos from this build: a photo, or a video Photos keeps (MP4, MOV). */
export const goesToPhotos = (name: string) => isPhoto(name) || (savesVideos && /\.(mp4|m4v|mov)$/i.test(name))

// ---- what this phone saved to Photos

/** A conversation's copy of a file never changes, so once saved from there it stays saved. A file of a bot's workspace can change, and is not remembered. */
const remembered = (path: string) => /^\/api\/threads\/[^/]+\/attachments\/[a-z0-9]+$/.test(path)
const SAVED = 'saved-to-photos:'
const marks = new Set<() => void>()
let marked = 0

/** Whether this phone saved the file to Photos. */
export function wasSaved(path: string): boolean {
  try {
    return Storage.getItemSync(SAVED + path) !== null
  } catch {
    return false
  }
}

function markSaved(paths: string[]) {
  const kept = paths.filter(remembered)
  if (!kept.length) return
  try {
    for (const path of kept) Storage.setItemSync(SAVED + path, String(Date.now()))
  } catch {
    return
  }
  marked++
  marks.forEach((fn) => fn())
}

/** Draws again when this phone saves something to Photos: what it gives changes each time. */
export const useSavedMarks = () =>
  useSyncExternalStore(
    (fn) => (marks.add(fn), () => void marks.delete(fn)),
    () => marked,
  )

/**
 * One save or share at a time: a second tap while a file is still coming would add the same
 * picture to Photos twice, or open a second share sheet over the first.
 */
let working = false
async function alone<T>(idle: T, job: () => Promise<T>): Promise<T> {
  if (working) return idle
  working = true
  try {
    return await job()
  } finally {
    working = false
  }
}

/** Fetches the files into a folder of the caches of their own. Says so at the top while it takes a while. */
async function fetchAll(files: Saveable[]): Promise<{ folder: Directory; uris: string[] }> {
  const folder = new Directory(Paths.cache, 'outgoing', `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
  let busy = 0
  const slow = setTimeout(() => (busy = toast(files.length === 1 ? t('Getting {name}…', { name: files[0].name }) : t('Getting {count} files…', { count: files.length }), true)), 400)
  try {
    folder.create({ intermediates: true })
    const uris: string[] = []
    for (const [n, file] of files.entries()) {
      const own = new Directory(folder, String(n))
      own.create()
      const { uri, headers } = await serverFile(file.path)
      const got = await File.downloadFileAsync(uri, new File(own, file.name.replace(/[/\\:]/g, '-') || 'file'), { headers })
      uris.push(got.uri)
    }
    return { folder, uris }
  } catch (e) {
    forget(folder)
    throw e
  } finally {
    clearTimeout(slow)
    clearToast(busy)
  }
}

function forget(folder: Directory) {
  try {
    if (folder.exists) folder.delete()
  } catch {
    // The caches are emptied by the system in time anyway.
  }
}

/**
 * Adds the pictures and videos among the files to Photos, as they are. The first time, the phone asks whether
 * OpenKumi may add to Photos (only add: it never sees what is there). Gives how many were saved.
 */
export function saveToPhotos(files: Saveable[]): Promise<number> {
  return alone(0, () => addToPhotos(files))
}

async function addToPhotos(files: Saveable[]): Promise<number> {
  const photos = files.filter((f) => goesToPhotos(f.name))
  if (!saving || !photos.length) return 0
  let got: Awaited<ReturnType<typeof fetchAll>>
  try {
    got = await fetchAll(photos)
  } catch (e) {
    Alert.alert(photos.length === 1 ? t('{name} was not saved', { name: photos[0].name }) : t('The photos were not saved'), (e as Error).message)
    return 0
  }
  try {
    const refused = new Set(await saving.saveToPhotos(got.uris))
    const saved = photos.length - refused.size
    if (saved) {
      markSaved(photos.filter((_, n) => !refused.has(got.uris[n])).map((f) => f.path))
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      toast(saved === 1 ? t('Saved to Photos') : photos.every((f) => isPhoto(f.name)) ? t('Saved {count} photos', { count: saved }) : t('Saved {count} to Photos', { count: saved }))
    }
    if (refused.size) {
      const names = photos.filter((_, n) => refused.has(got.uris[n])).map((f) => f.name)
      Alert.alert(
        names.length === 1 ? t('Photos did not take {name}', { name: names[0] }) : t('Photos did not take {count} of them', { count: names.length }),
        t('It may be a kind of picture Photos cannot keep. Share it instead, to save it to Files.'),
      )
    }
    return saved
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_DENIED') {
      Alert.alert(t('OpenKumi can’t add to Photos'), t('You can let it in Settings, under OpenKumi › Photos › Add Photos Only.'), [
        { text: t('Not now'), style: 'cancel' },
        { text: t('Open Settings'), onPress: () => void Linking.openSettings() },
      ])
    } else Alert.alert(t('Not saved'), (e as Error).message)
    return 0
  } finally {
    forget(got.folder)
  }
}

/** Opens the share sheet with the files: Save Image, Save to Files, AirDrop, Messages and the rest. Gives whether something was done with them. */
export function share(files: Saveable[]): Promise<boolean> {
  return alone(false, () => openShareSheet(files))
}

async function openShareSheet(files: Saveable[]): Promise<boolean> {
  if (!saving || !files.length) return false
  let got: Awaited<ReturnType<typeof fetchAll>>
  try {
    got = await fetchAll(files)
  } catch (e) {
    Alert.alert(files.length === 1 ? t('{name} could not be fetched', { name: files[0].name }) : t('The files could not be fetched'), (e as Error).message)
    return false
  }
  try {
    return await saving.share(got.uris)
  } catch (e) {
    Alert.alert(t('Could not share'), (e as Error).message)
    return false
  } finally {
    forget(got.folder)
  }
}

/** Whether this build saves into a folder of Files the owner picks; one built before only shares (the share sheet has Save to Files). */
export const canSaveToFiles = typeof saving?.saveToFiles === 'function'

/** Asks where in Files the files should go and puts copies there. Gives whether they were saved. */
export function saveToFiles(files: Saveable[]): Promise<boolean> {
  return alone(false, () => putInFiles(files))
}

async function putInFiles(files: Saveable[]): Promise<boolean> {
  if (!saving?.saveToFiles || !files.length) return false
  let got: Awaited<ReturnType<typeof fetchAll>>
  try {
    got = await fetchAll(files)
  } catch (e) {
    Alert.alert(files.length === 1 ? t('{name} could not be fetched', { name: files[0].name }) : t('The files could not be fetched'), (e as Error).message)
    return false
  }
  try {
    const saved = await saving.saveToFiles(got.uris)
    if (saved) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      toast(files.length === 1 ? t('Saved to Files') : t('Saved {count} to Files', { count: files.length }))
    }
    return saved
  } catch (e) {
    Alert.alert(t('Not saved'), (e as Error).message)
    return false
  } finally {
    forget(got.folder)
  }
}

/**
 * What can be done with a file pressed and held: save it to Photos when it is a picture, share it,
 * and save all the pictures it came with (`along`, itself among them) when there are more.
 */
export function offerSave(file: Saveable, along: Saveable[] = [file]) {
  if (!saving) return
  const photos = along.filter((f) => goesToPhotos(f.name))
  const actions: [string, () => void][] = [
    ...(goesToPhotos(file.name) ? [[t('Save to Photos'), () => void saveToPhotos([file])] as [string, () => void]] : []),
    [t('Share…'), () => void share([file])],
    ...(photos.length > 1 ? [[t('Save all {count} to Photos', { count: photos.length }), () => void saveToPhotos(photos)] as [string, () => void]] : []),
  ]
  ActionSheetIOS.showActionSheetWithOptions({ title: file.name, options: [...actions.map(([label]) => label), t('Cancel')], cancelButtonIndex: actions.length }, (choice) => actions[choice]?.[1]())
}

/** How many of what is chosen, in words: "4 photos", "1 file", "2 photos and a file". */
export function chosen(files: Saveable[]): string {
  const photos = files.filter((f) => isPhoto(f.name)).length
  const others = files.length - photos
  if (!files.length) return t('None selected')
  if (!others) return t('{count, plural, one {# photo} other {# photos}}', { count: photos })
  if (!photos) return t('{count, plural, one {# file} other {# files}}', { count: others })
  return t('{photos, plural, one {# photo} other {# photos}} and {files, plural, one {a file} other {# files}}', { photos, files: others })
}
