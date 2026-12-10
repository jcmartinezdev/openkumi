// Photos full screen, to be pinched and moved around: a gallery a bot showed (`gallery`, opened at
// `at`), swiped through one at a time with a strip of them along the bottom; one picture sent in a
// conversation (`threadId` and `id`); or one at a server path of its own, such as a file of a bot's
// workspace (`path`). Along the bottom, the one on screen can be shared or saved to Photos. A video
// in a gallery plays where it is, from an address the computer makes for it.
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { WebView } from 'react-native-webview'
import { isVideo, keptAt, mediaAt, previewAt } from '@openkumi/client/attachments'
import { api, serverFile, useServerFile } from '@openkumi/client/store'
import { Glyph } from '../src/icons'
import { openedGallery } from '../src/Gallery'
import { type Saveable, canSave, goesToPhotos, saveToPhotos, share, useSavedMarks, wasSaved } from '../src/Save'
import { ToastHost } from '../src/Toast'
import { t } from '@openkumi/client/i18n'

/** One page of the view: the file, where a small picture of it is, and where a video plays from. */
interface Page {
  key: string
  file: Saveable
  preview?: string
  media?: string
  video: boolean
}

export default function Picture() {
  const { gallery, at, threadId, id, path, name } = useLocalSearchParams<{ gallery?: string; at?: string; threadId?: string; id?: string; path?: string; name: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const opened = openedGallery(gallery)
  const pages: Page[] = opened
    ? opened.files.map((f) => ({ key: f.id, file: { path: keptAt(opened.threadId, f.id), name: f.name }, preview: previewAt(opened.threadId, f.id), media: mediaAt(opened.threadId, f.id), video: isVideo(f.type) }))
    : [{ key: 'one', file: { path: path ?? keptAt(threadId ?? '', id ?? ''), name }, video: false }]
  const first = Math.min(pages.length - 1, Math.max(0, Number(at) || 0))
  const [current, setCurrent] = useState(first)
  const [busy, setBusy] = useState(false)
  const list = useRef<FlatList<Page>>(null)
  useSavedMarks()
  const page = pages[current] ?? pages[0]
  const many = pages.length > 1
  const go = (n: number) => {
    setCurrent(n)
    list.current?.scrollToIndex({ index: n, animated: false })
  }
  const save = () => {
    setBusy(true)
    void saveToPhotos([page.file]).finally(() => setBusy(false))
  }
  const saved = wasSaved(page.file.path)
  return (
    <View style={styles.viewer}>
      <FlatList
        ref={list}
        data={pages}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={first}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        // Only the photos either side are kept drawn: each is several megabytes once open.
        windowSize={3}
        initialNumToRender={1}
        maxToRenderPerBatch={1}
        onMomentumScrollEnd={(e) => setCurrent(Math.round(e.nativeEvent.contentOffset.x / width))}
        keyExtractor={(p) => p.key}
        renderItem={({ item, index }) => <PageView page={item} width={width} showing={index === current} />}
      />
      <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} hitSlop={12} onPress={() => router.back()} style={[styles.close, { top: insets.top + 8 }]}>
        <Glyph name="x" size={16} color="#fff" weight={2.4} />
      </Pressable>
      {many && (
        <View style={[styles.title, { top: insets.top + 8 }]} pointerEvents="none">
          <Text style={styles.titleText}>{t('{at} of {count}', { at: current + 1, count: pages.length })}</Text>
        </View>
      )}
      <View style={[styles.foot, { bottom: Math.max(insets.bottom, 16) + 8 }]} pointerEvents="box-none">
        {many && <Strip pages={pages} current={current} go={go} />}
        {canSave && (
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Share')} hitSlop={6} onPress={() => void share([page.file])} style={({ pressed }) => [styles.button, styles.round, pressed && styles.pressed]}>
              <Glyph name="share" size={20} color="#fff" weight={2} />
            </Pressable>
            {goesToPhotos(page.file.name) && (
              <Pressable accessibilityRole="button" hitSlop={6} onPress={save} disabled={busy} style={({ pressed }) => [styles.button, styles.pill, pressed && styles.pressed]}>
                {busy ? <ActivityIndicator size="small" color="#fff" /> : <Glyph name={saved ? 'check' : 'save'} size={19} color={saved ? '#4ade80' : '#fff'} weight={saved ? 2.6 : 2} />}
                <Text style={[styles.label, saved && styles.done]}>{saved ? t('Saved') : page.video ? t('Save this video') : t('Save this photo')}</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
      {/* Over the app's own: this screen covers everything, the app's toasts included. */}
      <ToastHost below={8} />
    </View>
  )
}

/** A photo, to pinch and move; or a video, by a picture of it until it is played. */
function PageView({ page, width, showing }: { page: Page; width: number; showing: boolean }) {
  const source = useServerFile(page.file.path)
  const small = useServerFile(page.preview ?? '')
  if (page.video) return <VideoPage page={page} width={width} showing={showing} poster={page.preview ? small : null} />
  return (
    <ScrollView style={{ width }} maximumZoomScale={5} minimumZoomScale={1} centerContent showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
      {/* The small picture first, while the photo itself comes. */}
      {page.preview && small && <Image source={small} style={StyleSheet.absoluteFill} resizeMode="contain" accessibilityIgnoresInvertColors />}
      {source && <Image source={source} style={{ flex: 1 }} resizeMode="contain" accessibilityLabel={page.file.name} />}
    </ScrollView>
  )
}

/** A video: its picture with a play button, then the phone's own player, which stops when it is swiped away. */
function VideoPage({ page, width, showing, poster }: { page: Page; width: number; showing: boolean; poster: { uri: string; headers: Record<string, string> } | null }) {
  const [playing, setPlaying] = useState<{ uri: string } | { error: string } | 'asking' | null>(null)
  // An address that comes after the video was swiped away is not played.
  const asked = useRef(0)
  useEffect(() => {
    if (!showing) (asked.current++, setPlaying(null))
  }, [showing])
  const play = () => {
    const ask = ++asked.current
    setPlaying('asking')
    api<{ address?: string; error?: string }>('POST', page.media!)
      .then(async (r) => {
        if (!r.address) throw new Error(r.error ?? t('This video could not be played here.'))
        const { uri } = await serverFile(r.address)
        if (ask === asked.current) setPlaying({ uri })
      })
      .catch((e: Error) => ask === asked.current && setPlaying({ error: e.message }))
  }
  if (playing && typeof playing === 'object' && 'uri' in playing) {
    return (
      <View style={{ width, flex: 1, paddingVertical: 110 }}>
        <WebView source={{ uri: playing.uri }} accessibilityLabel={page.file.name} allowsInlineMediaPlayback allowsFullscreenVideo mediaPlaybackRequiresUserAction={false} allowsLinkPreview={false} setSupportMultipleWindows={false} style={{ flex: 1, backgroundColor: '#000000' }} />
      </View>
    )
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('Play {name}', { name: page.file.name })} onPress={play} disabled={playing === 'asking'} style={{ width, flex: 1, justifyContent: 'center' }}>
      {poster && <Image source={poster} style={StyleSheet.absoluteFill} resizeMode="contain" accessibilityIgnoresInvertColors />}
      <View style={styles.playWrap} pointerEvents="none">
        <View style={styles.play}>{playing === 'asking' ? <ActivityIndicator color="#fff" /> : <Glyph name="play" size={30} color="#ffffff" filled weight={1.2} />}</View>
        {!!playing && typeof playing === 'object' && 'error' in playing && <Text style={styles.error}>{playing.error}</Text>}
      </View>
    </Pressable>
  )
}

const THUMB = { width: 30, height: 40, gap: 2 }
const SLOT = THUMB.width + THUMB.gap

/** The gallery in small along the bottom, the one on screen marked: a tap goes to one. Only the ones near what is on screen are fetched. */
function Strip({ pages, current, go }: { pages: Page[]; current: number; go: (n: number) => void }) {
  const { width } = useWindowDimensions()
  const strip = useRef<FlatList<Page>>(null)
  useEffect(() => {
    // The one on screen in the middle.
    strip.current?.scrollToOffset({ offset: Math.max(0, current * SLOT + SLOT / 2 - width / 2 + 16), animated: true })
  }, [current, width])
  return (
    <FlatList
      ref={strip}
      data={pages}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.strip}
      contentContainerStyle={{ paddingHorizontal: 16, alignItems: 'center' }}
      getItemLayout={(_, index) => ({ length: SLOT, offset: 16 + SLOT * index, index })}
      // Opened with the one on screen near the middle, as the strip then keeps it.
      initialScrollIndex={Math.max(0, current - Math.floor((width / 2 - 16) / SLOT))}
      initialNumToRender={Math.ceil(width / SLOT) + 2}
      windowSize={3}
      keyExtractor={(p) => p.key}
      renderItem={({ item, index }) => <Thumb page={item} on={index === current} go={() => go(index)} />}
    />
  )
}

function Thumb({ page, on, go }: { page: Page; on: boolean; go: () => void }) {
  const [whole, setWhole] = useState(false)
  const source = useServerFile(whole || !page.preview ? page.file.path : page.preview)
  return (
    <Pressable accessibilityRole="imagebutton" accessibilityLabel={page.file.name} accessibilityState={{ selected: on }} onPress={go} style={styles.slot}>
      <View style={[styles.thumb, on && styles.thumbOn]}>
        {source && <Image source={source} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => !page.video && setWhole(true)} accessibilityIgnoresInvertColors />}
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  viewer: { flex: 1, backgroundColor: '#000' },
  close: { position: 'absolute', right: 16, width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)' },
  title: { position: 'absolute', left: 60, right: 60, height: 34, alignItems: 'center', justifyContent: 'center' },
  titleText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  foot: { position: 'absolute', left: 0, right: 0, gap: 14 },
  strip: { flexGrow: 0, height: 46 },
  slot: { width: SLOT, alignItems: 'flex-start' },
  thumb: { width: THUMB.width, height: THUMB.height, borderRadius: 3, overflow: 'hidden', backgroundColor: '#222', opacity: 0.6 },
  thumbOn: { height: 46, opacity: 1, borderWidth: 1.5, borderColor: '#fff' },
  actions: { flexDirection: 'row', justifyContent: 'center', gap: 12 },
  button: { height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.22)' },
  round: { width: 48 },
  pill: { flexDirection: 'row', gap: 8, paddingHorizontal: 20 },
  pressed: { backgroundColor: 'rgba(255,255,255,0.28)' },
  label: { color: '#fff', fontSize: 16, fontWeight: '600' },
  done: { color: '#d4d4d8' },
  playWrap: { alignItems: 'center', gap: 12 },
  play: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)', paddingLeft: 4 },
  error: { color: '#fca5a5', fontSize: 14, textAlign: 'center', paddingHorizontal: 32 },
})
