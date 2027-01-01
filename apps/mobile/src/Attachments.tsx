// Files in a conversation on the phone: picking them (a photo, the camera, any file), the ones
// waiting in the composer, and the ones that went with the owner's messages, as the conversation
// keeps them whatever the bot did with its own copies, and the ones a bot showed its owner. Which
// files wait, and how they go up, is shared with the computer (@openkumi/client/attachments).
import { useState } from 'react'
import { ActivityIndicator, Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import * as DocumentPicker from 'expo-document-picker'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import * as ImagePicker from 'expo-image-picker'
import type { Attachment } from '@openkumi/shared'
import { type Pending, type Picked, MAX, PICTURE_SIDE, addFiles, isPicture, keptAt, kindOf, removeFile, tryAgain } from '@openkumi/client/attachments'
import { useServerFile, useStore } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { FileCards } from './FileCards'
import { Glyph } from './icons'
import { type Saveable, canSave, offerSave } from './Save'
import { useTheme } from './theme'
import { chooseOne } from './dialogs'

/** A file on the phone, as bytes to send. */
const bytesOf = async (uri: string) => (await fetch(uri)).blob()

/**
 * A photo as a JPEG no larger than models see. A phone's photos are HEIC, which models do not
 * take, and many times larger than they need.
 */
async function shrink(uri: string): Promise<{ body: Blob; uri: string }> {
  const image = await ImageManipulator.manipulate(uri).renderAsync()
  const long = Math.max(image.width, image.height)
  const sized = long > PICTURE_SIDE ? await ImageManipulator.manipulate(image).resize(image.width >= image.height ? { width: PICTURE_SIDE } : { height: PICTURE_SIDE }).renderAsync() : image
  const saved = await sized.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 })
  return { body: await bytesOf(saved.uri), uri: saved.uri }
}

/** A name for a photo the camera took, which has none: "Photo 2026-11-13 at 12.41.07.jpg", as the Mac names screenshots. */
const photoName = () => {
  const now = new Date()
  const two = (n: number) => String(n).padStart(2, '0')
  return `Photo ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} at ${two(now.getHours())}.${two(now.getMinutes())}.${two(now.getSeconds())}`
}

export function photo(uri: string, fileName?: string | null): Picked {
  // Only a name the photo came with has an extension to take off: the one made here ends in its seconds.
  const name = `${fileName ? fileName.replace(/\.[^.]+$/, '') : photoName()}.jpg`
  return { name, type: 'image/jpeg', preview: uri, read: async () => ({ ...(await shrink(uri)), name }) }
}

function document(asset: DocumentPicker.DocumentPickerAsset): Picked {
  const type = asset.mimeType ?? 'application/octet-stream'
  // A picture from Files is made smaller like one from Photos.
  if (type.startsWith('image/') && type !== 'image/gif' && type !== 'image/svg+xml') return photo(asset.uri, asset.name)
  return { name: asset.name, type, read: async () => ({ body: await bytesOf(asset.uri), name: asset.name, uri: asset.uri }) }
}

/**
 * Asks where the files should come from (Photos, the camera or Files), and hands over the ones picked.
 * `camera` opens a camera of the screen's own (src/ChatCamera.tsx), which adds the photo itself; without
 * one it is the phone's, over the whole screen.
 */
export function chooseFiles(room: number, add: (picked: Picked[]) => void, camera?: () => void) {
  if (room <= 0) return Alert.alert(t('That is as many as can go'), t('One message can take ten files. Send these first, or take some out.'))
  chooseOne({ options: [t('Photo Library'), t('Take Photo'), t('Choose Files'), t('Cancel')], cancelButtonIndex: 3 }, async (choice) => {
    try {
      if (choice === 0) {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: room, quality: 1 })
        if (!result.canceled) add(result.assets.map((a) => photo(a.uri, a.fileName)))
      } else if (choice === 1) {
        const { granted } = await ImagePicker.requestCameraPermissionsAsync()
        if (!granted) {
          return Alert.alert(t('OpenKumi cannot use the camera'), t('You can let it in the phone’s Settings.'), [{ text: t('Not now'), style: 'cancel' }, { text: t('Settings'), onPress: () => void Linking.openSettings() }])
        }
        if (camera) return camera()
        const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
        if (!result.canceled) add(result.assets.map((a) => photo(a.uri)))
      } else if (choice === 2) {
        const result = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true })
        if (!result.canceled) add(result.assets.slice(0, room).map(document))
      }
    } catch (e) {
      Alert.alert(t('The file could not be added'), (e as Error).message)
    }
  })
}

/**
 * Pictures pasted into a message (a screenshot, a photo copied in Photos, a GIF), as files the phone
 * wrote for them (expo-paste-input). Photos are made smaller as picked ones are; a GIF stays as it is.
 */
export function pasteFiles(room: number, uris: readonly string[], add: (picked: Picked[]) => void) {
  if (!uris.length) return
  if (room <= 0) return void Alert.alert(t('That is as many as can go'), t('One message can take ten files. Send these first, or take some out.'))
  const taken = uris.slice(0, room)
  add(
    taken.map((uri, i) => {
      // Several pasted at once are told apart by their place.
      const base = `${photoName()}${taken.length > 1 ? ` ${i + 1}` : ''}`
      if (!/\.gif$/i.test(uri)) return photo(uri, `${base}.jpg`)
      const name = `${base}.gif`
      return { name, type: 'image/gif', preview: uri, read: async () => ({ body: await bytesOf(uri), name, uri }) }
    }),
  )
}

/** What waits in the composer to go with the message, with a way to take each out. */
export function Tray({ files, remove }: { files: Pending[]; remove: (id: string) => void }) {
  const theme = useTheme()
  // Out of reach nothing is on its way: it goes with the message, whenever that is.
  const connected = useStore((s) => s.connected)
  if (!files.length) return null
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.tray}>
      {files.map((f) => (
        <View key={f.id} style={[styles.item, { borderColor: theme.border, backgroundColor: theme.bubble }, !!f.error && [styles.bad, { borderColor: theme.err }], f.lost && styles.lost]}>
          {f.preview ? (
            <>
              <Image source={{ uri: f.preview }} style={StyleSheet.absoluteFill} resizeMode="cover" />
              {!!f.error && <View style={styles.wait}><Glyph name="warn" size={22} color="#fff" weight={2} /></View>}
            </>
          ) : f.lost && f.type.startsWith('image/') ? (
            <View style={styles.middle}><Glyph name="imageOff" size={22} color={theme.err} /></View>
          ) : (
            <View style={styles.doc}>
              <Text style={{ color: theme.text, fontSize: 11.5, lineHeight: 14 }} numberOfLines={2}>{f.name}</Text>
              <Text style={{ color: f.error ? theme.err : theme.faint, fontSize: 10.5 }} numberOfLines={1}>{f.error ? t('Not sent') : kindOf(f.name, f.type)}</Text>
            </View>
          )}
          {!f.staged && !f.error && connected && <View style={styles.wait}><ActivityIndicator color="#fff" /></View>}
          <Pressable accessibilityRole="button" accessibilityLabel={t('Remove {name}', { name: f.name })} hitSlop={10} style={styles.x} onPress={() => remove(f.id)}>
            <Glyph name="x" size={10} color="#fff" weight={2.6} />
          </Pressable>
        </View>
      ))}
    </ScrollView>
  )
}

/**
 * Under the files that wait in the composer at a place, when some of them will not go with the
 * message: how many, and a button to send them up again; or, when the phone no longer has them
 * either, to pick them again in their place.
 */
export function NotGoing({ place, botId, files }: { place: string; /** Whose chat it is, '' in a channel. */ botId: string; files: Pending[] }) {
  const theme = useTheme()
  const line = (some: Pending[], words: (photos: boolean, count: number) => string, action: string, act: () => void) =>
    some.length > 0 && (
      <View style={styles.problem} accessibilityLiveRegion="polite">
        <Glyph name="warn" size={15} color={theme.err} weight={2} />
        <Text style={[styles.problemText, { color: theme.text }]}>{words(some.every((f) => f.type.startsWith('image/')), some.length)}</Text>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={act}>
          <Text style={{ color: theme.freshText, fontSize: 13.5, lineHeight: 18, fontWeight: '600' }}>{action}</Text>
        </Pressable>
      </View>
    )
  const lost = files.filter((f) => f.lost)
  return (
    <>
      {line(
        files.filter((f) => f.error && !f.lost),
        (photos, count) =>
          photos
            ? t('{count, plural, one {# photo could not be sent. The message goes without it.} other {# photos could not be sent. The message goes without them.}}', { count })
            : t('{count, plural, one {# file could not be sent. The message goes without it.} other {# files could not be sent. The message goes without them.}}', { count }),
        t('Try again'),
        () => tryAgain(place),
      )}
      {line(
        lost,
        (photos, count) =>
          photos
            ? t('{count, plural, one {# photo is no longer on this phone.} other {# photos are no longer on this phone.}}', { count })
            : t('{count, plural, one {# file is no longer on this phone.} other {# files are no longer on this phone.}}', { count }),
        t('{count, plural, one {Pick it again} other {Pick them again}}', { count: lost.length }),
        () =>
          chooseFiles(MAX - files.length + lost.length, (picked) => {
            lost.forEach((f) => removeFile(place, f.id))
            addFiles(place, botId, picked)
          }),
      )}
    </>
  )
}

/**
 * The files that went with a message, the owner's or one between bots, or that a bot showed its
 * owner: pictures as pictures in a row of their own, then anything else as cards that open the file
 * (src/FileCards.tsx; an HTML page opens as a page, with `show`). Pressed and held, a picture can be
 * saved to Photos or shared, with the others beside it. They sit at the side the message is on (`side`).
 */
export function SentFiles({ threadId, files, show, side = 'end' }: { threadId: string; files: Attachment[]; show: (name: string, text: string) => void; side?: 'start' | 'end' }) {
  const theme = useTheme()
  const router = useRouter()
  const saveable = (f: Attachment): Saveable => ({ path: keptAt(threadId, f.id), name: f.name })
  const pictures = files.filter((f) => isPicture(f.type))
  const others = files.filter((f) => !isPicture(f.type))
  // Save all counts every file Photos takes, a HEIC shown as a card among them.
  const hold = (f: Attachment) => (canSave ? () => offerSave(saveable(f), files.map(saveable)) : undefined)
  const row = [styles.sentRow, { justifyContent: `flex-${side}` as const }]
  return (
    <View style={[styles.sent, { alignItems: `flex-${side}` }]}>
      {!!pictures.length && (
        <View style={row}>
          {pictures.map((f) => (
            <SentPicture key={f.id} threadId={threadId} file={f} view={() => router.push({ pathname: '/picture', params: { threadId, id: f.id, name: f.name } })} hold={hold(f)} />
          ))}
        </View>
      )}
      {!!others.length && (
        <View style={row}>
          <FileCards threadId={threadId} files={others} showPage={show} />
        </View>
      )}
    </View>
  )
}

/** Pictures are shown at one height, as wide as they are, up to a point. */
const HEIGHT = 150

function SentPicture({ threadId, file, view, hold }: { threadId: string; file: Attachment; view: () => void; hold?: () => void }) {
  const theme = useTheme()
  const source = useServerFile(keptAt(threadId, file.id))
  const [shape, setShape] = useState(1)
  const [gone, setGone] = useState(false)
  if (gone) {
    return (
      <View style={[styles.card, { borderColor: theme.border, opacity: 0.6 }]}>
        <Text style={{ color: theme.text, fontSize: 14 }} numberOfLines={1}>{file.name}</Text>
        <Text style={{ color: theme.faint, fontSize: 12 }}>{t('Could not be loaded')}</Text>
      </View>
    )
  }
  return (
    <Pressable accessibilityRole="imagebutton" accessibilityLabel={t('Open {name}', { name: file.name })} accessibilityHint={hold ? t('Press and hold to save or share it') : undefined} onPress={view} onLongPress={hold} style={[styles.picture, { borderColor: theme.border, backgroundColor: theme.bubble }]}>
      {source && (
        <Image
          source={source}
          style={{ height: HEIGHT, width: Math.min(240, Math.max(90, HEIGHT * shape)) }}
          resizeMode="cover"
          onLoad={(e) => e.nativeEvent.source.height && setShape(e.nativeEvent.source.width / e.nativeEvent.source.height)}
          onError={() => setGone(true)}
        />
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  tray: { gap: 8, paddingHorizontal: 12, paddingTop: 12 },
  item: { width: 60, height: 60, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  // One that did not go up, and one the phone no longer has.
  bad: { borderWidth: 1.5 },
  lost: { borderStyle: 'dashed' },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  problem: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10, paddingLeft: 18, paddingRight: 16 },
  problemText: { flex: 1, fontSize: 13.5, lineHeight: 18 },
  doc: { flex: 1, padding: 6, justifyContent: 'space-between' },
  wait: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' },
  x: { position: 'absolute', top: 4, right: 4, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)' },
  sent: { gap: 6, marginTop: 6 },
  sentRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  picture: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', minWidth: 90, minHeight: HEIGHT },
  card: { maxWidth: 240, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, gap: 2 },
})
