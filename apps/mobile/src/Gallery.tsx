// The photos and videos a bot showed its owner, as one gallery in the conversation: one photo
// large, with a button on it that saves it; a few side by side; many as six tiles, the last saying
// how many more there are. Under a gallery of more than one, what it holds and one button that
// saves exactly those to Photos. A tile opens them all full screen (app/picture.tsx), to swipe
// through. Tiles are drawn from the small previews the computer makes, or the photo itself where
// it makes none.
import { useState } from 'react'
import { ActivityIndicator, ActionSheetIOS, Image, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native'
import { useRouter } from 'expo-router'
import type { Attachment } from '@openkumi/shared'
import { galleryTiles, galleryWords, isVideo, keptAt, previewAt } from '@openkumi/client/attachments'
import { useServerFile } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { Glyph } from './icons'
import { type Saveable, canSave, goesToPhotos, offerSave, saveToPhotos, useSavedMarks, wasSaved } from './Save'
import { useTheme } from './theme'

/** A gallery the full-screen view was opened on, by the key it was given. Kept while the app runs. */
export interface Opened {
  threadId: string
  files: Attachment[]
}
const opened = new Map<string, Opened>()
export const openedGallery = (key: string | undefined) => (key ? opened.get(key) : undefined)

/** Opens the gallery full screen, at one of its files. */
export function useOpenGallery() {
  const router = useRouter()
  return (threadId: string, files: Attachment[], at: number) => {
    const key = `${threadId}/${files[0]?.id}/${files.length}`
    opened.set(key, { threadId, files })
    router.push({ pathname: '/picture', params: { gallery: key, at: String(at), name: files[at]?.name ?? '' } })
  }
}

/** A file of the conversation, to save or share. */
export const saveable = (threadId: string, f: Attachment): Saveable => ({ path: keptAt(threadId, f.id), name: f.name })

const GAP = 2
/** The shape a lone photo is shown in, before it has loaded, and the bounds it is kept within. */
const LONE = { first: 4 / 3, tallest: 3 / 4, widest: 16 / 9 }

export function Gallery({ threadId, files }: { threadId: string; files: Attachment[] }) {
  const theme = useTheme()
  const open = useOpenGallery()
  const [width, setWidth] = useState(0)
  useSavedMarks()
  const all = files.map((f) => saveable(threadId, f))
  const hold = (n: number) => (canSave ? () => offerSave(all[n], all) : undefined)
  const { shown, more } = galleryTiles(files.length)
  const tile = (n: number, style: ViewStyle) => (
    <Tile key={files[n].id} threadId={threadId} file={files[n]} style={style} more={n === shown - 1 ? more : 0} view={() => open(threadId, files, n)} hold={hold(n)} />
  )
  if (files.length === 1) return <Lone threadId={threadId} file={files[0]} view={() => open(threadId, files, 0)} hold={hold(0)} />
  // A third of the width, in the shape of a photo; the large tile is two of them across and down.
  const third = (width - 2 * GAP) / 3
  const short = third * 0.75
  const rows = (() => {
    if (!width) return null
    if (files.length === 2) {
      const half = (width - GAP) / 2
      return <View style={styles.row}>{[0, 1].map((n) => tile(n, { width: half, height: half }))}</View>
    }
    if (files.length === 4) {
      const half = (width - GAP) / 2
      return (
        <View style={{ gap: GAP }}>
          {[0, 2].map((first) => <View key={first} style={styles.row}>{[first, first + 1].map((n) => tile(n, { width: half, height: half * 0.75 }))}</View>)}
        </View>
      )
    }
    const bottom = Array.from({ length: shown - 3 }, (_, k) => k + 3)
    const across = bottom.length ? (width - (bottom.length - 1) * GAP) / bottom.length : 0
    return (
      <View style={{ gap: GAP }}>
        <View style={styles.row}>
          {tile(0, { width: 2 * third + GAP, height: 2 * short + GAP })}
          <View style={{ gap: GAP }}>{[1, 2].map((n) => tile(n, { width: third, height: short }))}</View>
        </View>
        {!!bottom.length && <View style={styles.row}>{bottom.map((n) => tile(n, { width: across, height: short }))}</View>}
      </View>
    )
  })()
  return (
    <View style={styles.gallery} onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
      <View style={[styles.tiles, { borderColor: theme.border }]}>{rows}</View>
      <View style={styles.foot}>
        <Text style={{ flex: 1, color: theme.muted, fontSize: 13.5 }} numberOfLines={1}>{galleryWords(files)}</Text>
        <SaveAll files={all} />
      </View>
    </View>
  )
}

/**
 * The one button under a gallery: it saves to Photos exactly what is in it, then says it did. Only
 * for a gallery Photos takes all of: one with a video this build cannot save has none. What this
 * phone saved from it already (one photo, or the rest of a save Photos took only part of) is not
 * saved twice; once all are saved, saving them again is asked first.
 */
function SaveAll({ files }: { files: Saveable[] }) {
  const theme = useTheme()
  const [busy, setBusy] = useState(false)
  if (!canSave || !files.every((f) => goesToPhotos(f.name))) return null
  const photos = files
  const left = photos.filter((f) => !wasSaved(f.path))
  const saved = !left.length
  const save = (which: Saveable[]) => {
    setBusy(true)
    void saveToPhotos(which).finally(() => setBusy(false))
  }
  if (saved) {
    const again = () =>
      ActionSheetIOS.showActionSheetWithOptions(
        { title: t('These are in Photos already'), options: [t('{count, plural, one {Save it again} other {Save all # again}}', { count: photos.length }), t('Cancel')], cancelButtonIndex: 1 },
        (choice) => choice === 0 && save(photos),
      )
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={t('Saved to Photos')} accessibilityHint={t('Saves them again')} onPress={again} disabled={busy} style={[styles.button, { borderColor: theme.border }]}>
        <Glyph name="check" size={15} color={theme.ok} weight={2.6} />
        <Text style={{ color: theme.muted, fontSize: 14, fontWeight: '600' }}>{t('Saved to Photos')}</Text>
      </Pressable>
    )
  }
  return (
    <Pressable accessibilityRole="button" onPress={() => save(left)} disabled={busy} style={({ pressed }) => [styles.button, { backgroundColor: theme.primary, borderColor: theme.primary, opacity: pressed || busy ? 0.7 : 1 }]}>
      {busy ? <ActivityIndicator size="small" color={theme.onPrimary} /> : <Glyph name="save" size={16} color={theme.onPrimary} weight={2.1} />}
      <Text style={{ color: theme.onPrimary, fontSize: 14, fontWeight: '600' }}>{t('Save {count} to Photos', { count: photos.length })}</Text>
    </Pressable>
  )
}

/** A tile: the preview of a photo or video, or the photo itself where the computer makes no preview. */
function Tile({ threadId, file, style, more, view, hold }: { threadId: string; file: Attachment; style: ViewStyle; more: number; view: () => void; hold?: () => void }) {
  const theme = useTheme()
  const video = isVideo(file.type)
  const [whole, setWhole] = useState(false)
  const [gone, setGone] = useState(false)
  const source = useServerFile(whole ? keptAt(threadId, file.id) : previewAt(threadId, file.id))
  const label = more ? t('{count} more photos and videos', { count: more }) : video ? t('Play {name}', { name: file.name }) : t('Open {name}', { name: file.name })
  return (
    <Pressable accessibilityRole="imagebutton" accessibilityLabel={label} accessibilityHint={hold ? t('Press and hold to save or share it') : undefined} onPress={view} onLongPress={hold} style={[style, styles.tile, { backgroundColor: theme.bubble }]}>
      {source && !gone && (
        <Image
          source={source}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          // No preview from this computer: the photo itself, or for a video only its mark.
          onError={() => (whole || video ? setGone(true) : setWhole(true))}
          accessibilityIgnoresInvertColors
        />
      )}
      {video && !more && <PlayMark />}
      {!!more && (
        <View style={styles.more}>
          <Text style={styles.moreText}>+{more}</Text>
        </View>
      )}
    </Pressable>
  )
}

const PlayMark = ({ size = 34 }: { size?: number }) => (
  <View style={styles.middle} pointerEvents="none">
    <View style={[styles.play, { width: size, height: size, borderRadius: size / 2 }]}>
      <Glyph name="play" size={Math.round(size * 0.46)} color="#ffffff" filled weight={1.2} />
    </View>
  </View>
)

/** One photo or video on its own: as wide as the conversation, in its own shape, with a button on it that saves it. */
function Lone({ threadId, file, view, hold }: { threadId: string; file: Attachment; view: () => void; hold?: () => void }) {
  const theme = useTheme()
  const video = isVideo(file.type)
  const [shape, setShape] = useState(LONE.first)
  const [whole, setWhole] = useState(false)
  const [gone, setGone] = useState(false)
  const [busy, setBusy] = useState(false)
  useSavedMarks()
  const source = useServerFile(whole ? keptAt(threadId, file.id) : previewAt(threadId, file.id))
  const own = saveable(threadId, file)
  const saved = wasSaved(own.path)
  const save = () => {
    setBusy(true)
    void saveToPhotos([own]).finally(() => setBusy(false))
  }
  return (
    <View style={styles.gallery}>
      {/* The button that saves it sits beside the photo's own, over it: inside it, it could not be reached on its own (VoiceOver reads a button as one). */}
      <View style={[styles.lone, styles.tiles, { aspectRatio: shape, borderColor: theme.border, backgroundColor: theme.bubble }]}>
        <Pressable
          accessibilityRole="imagebutton"
          accessibilityLabel={video ? t('Play {name}', { name: file.name }) : t('Open {name}', { name: file.name })}
          accessibilityHint={hold ? t('Press and hold to save or share it') : undefined}
          onPress={view}
          onLongPress={hold}
          style={StyleSheet.absoluteFill}
        >
          {source && !gone && (
            <Image
              source={source}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
              onLoad={(e) => e.nativeEvent.source.height && setShape(Math.min(LONE.widest, Math.max(LONE.tallest, e.nativeEvent.source.width / e.nativeEvent.source.height)))}
              onError={() => (whole || video ? setGone(true) : setWhole(true))}
              accessibilityIgnoresInvertColors
            />
          )}
          {video && <PlayMark size={52} />}
        </Pressable>
        {canSave && goesToPhotos(file.name) && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={saved ? t('Saved to Photos') : t('Save to Photos')}
            hitSlop={8}
            onPress={save}
            disabled={busy}
            style={({ pressed }) => [styles.onPhoto, pressed && { backgroundColor: 'rgba(40,40,44,0.92)' }]}
          >
            {busy ? <ActivityIndicator size="small" color="#ffffff" /> : <Glyph name={saved ? 'check' : 'save'} size={18} color={saved ? '#4ade80' : '#ffffff'} weight={saved ? 2.6 : 2} />}
          </Pressable>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  gallery: { alignSelf: 'stretch', marginVertical: 6 },
  tiles: { borderRadius: 18, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', gap: GAP },
  tile: { overflow: 'hidden' },
  lone: { width: '100%' },
  more: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)' },
  moreText: { color: '#ffffff', fontSize: 26, fontWeight: '600' },
  middle: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  play: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)', paddingLeft: 3 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  button: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingLeft: 11, paddingRight: 14, borderRadius: 17, borderWidth: StyleSheet.hairlineWidth },
  onPhoto: { position: 'absolute', right: 10, bottom: 10, width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(28,28,31,0.72)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.2)' },
})
