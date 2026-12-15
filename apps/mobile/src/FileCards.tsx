// Files in a conversation that are no photo, on the phone: one as a card that shows what is in it (a
// page, a slide, the first rows or lines, a frame of a video, a sound to play where it is), several
// as one list with a button that saves them all to Files. A tap opens the file full screen
// (app/file.tsx; a video in the photo viewer, app/picture.tsx); pressed and held, a file can be
// opened, shared, saved to Files, or found among the bot's own files. What each kind shows is
// shared with the computer (@openkumi/client/fileCards).
import { useMemo, useRef, useState } from 'react'
import { ActionSheetIOS, ActivityIndicator, Alert, Image, type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import { WebView } from 'react-native-webview'
import type { Attachment, FileFacts } from '@openkumi/shared'
import { keptAt, mediaAt, previewAt, sizeOf } from '@openkumi/client/attachments'
import { CARD_TEXT, type CardKind, badgeOf, cardKind, clock, factsLine, firstLines, hasPicture, readsText, useFileFacts, useFileText } from '@openkumi/client/fileCards'
import { readTable } from '@openkumi/client/workspace'
import { api, request, serverFile, useServerFile, useStore } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { useOpenGallery } from './Gallery'
import { Glyph } from './icons'
import { type Saveable, canSave, canSaveToFiles, saveToFiles, share } from './Save'
import { type Theme, useTheme } from './theme'

/** A card is as wide as a lone photo. */
export const CARD_WIDTH = 272

/** A file of the conversation, to save or share. */
const saveable = (threadId: string, f: Attachment): Saveable => ({ path: keptAt(threadId, f.id), name: f.name })

// ---- opening files full screen

/** Files the full-screen view was opened on, by the key it was given. Kept while the app runs. */
export interface OpenedFiles {
  threadId: string
  files: Attachment[]
}
const opened = new Map<string, OpenedFiles>()
export const openedFiles = (key: string | undefined) => (key ? opened.get(key) : undefined)

/** Whether a file opens in the file view: a video opens in the photo viewer, with its player. */
const inFileView = (f: Attachment) => cardKind(f.name, f.type) !== 'video'

/** Opens one of the files: a video in the photo viewer, an HTML page as a page (`showPage`), anything else in the file view, with the others beside it to swipe to. */
export function useOpenFile(showPage?: (name: string, text: string) => void) {
  const router = useRouter()
  const openGallery = useOpenGallery()
  return (threadId: string, files: Attachment[], file: Attachment) => {
    if (!inFileView(file)) return openGallery(threadId, [file], 0)
    if (showPage && /\.html?$/i.test(file.name)) {
      return void request('GET', keptAt(threadId, file.id))
        .then((res) => res.text())
        .then((text) => showPage(file.name, text), (e) => Alert.alert(file.name, (e as Error).message))
    }
    const shown = files.filter(inFileView)
    const key = `${threadId}/${shown.map((f) => f.id).join(',')}`
    opened.set(key, { threadId, files: shown })
    router.push({ pathname: '/file', params: { key, at: String(Math.max(0, shown.indexOf(file))) } })
  }
}

/** What a file pressed and held offers: open it, share it, save it to Files, find the bot's own copy. */
export function useHoldFile() {
  const router = useRouter()
  const bots = useStore((s) => s.bots)
  const threads = useStore((s) => s.threads)
  return (threadId: string, file: Attachment, open: () => void) => {
    const bot = bots.find((b) => b.id === threads.find((th) => th.id === threadId)?.botId)
    const actions: [string, () => void][] = [
      [t('Open'), open],
      ...(canSave ? [[t('Share…'), () => void share([saveable(threadId, file)])] as [string, () => void]] : []),
      ...(canSaveToFiles ? [[t('Save to Files'), () => void saveToFiles([saveable(threadId, file)])] as [string, () => void]] : []),
      ...(bot && file.path ? [[t('Show in {name}’s files', { name: bot.name }), () => router.push({ pathname: '/workspace/[botId]/file', params: { botId: bot.id, path: file.path } })] as [string, () => void]] : []),
    ]
    ActionSheetIOS.showActionSheetWithOptions({ title: file.name, options: [...actions.map(([label]) => label), t('Cancel')], cancelButtonIndex: actions.length }, (choice) => actions[choice]?.[1]())
  }
}

// ---- the cards

/** The files that are no photo: one as a card, several as a list. */
export function FileCards({ threadId, files, showPage }: { threadId: string; files: Attachment[]; showPage?: (name: string, text: string) => void }) {
  const theme = useTheme()
  const open = useOpenFile(showPage)
  const hold = useHoldFile()
  if (!files.length) return null
  if (files.length === 1) {
    const f = files[0]
    return <FileCard threadId={threadId} file={f} open={() => open(threadId, files, f)} hold={() => hold(threadId, f, () => open(threadId, files, f))} />
  }
  const total = files.reduce((sum, f) => sum + f.size, 0)
  return (
    <View style={{ width: 304, maxWidth: '100%' }}>
      <View style={[styles.list, { backgroundColor: theme.raised, borderColor: theme.border }]}>
        {files.map((f, n) => (
          <FileRow key={f.id} threadId={threadId} file={f} first={n === 0} open={() => open(threadId, files, f)} hold={() => hold(threadId, f, () => open(threadId, files, f))} />
        ))}
      </View>
      <View style={styles.listFoot}>
        <Text style={{ flex: 1, color: theme.muted, fontSize: 13.5 }} numberOfLines={1}>{t('{count, plural, one {# file} other {# files}}', { count: files.length })} · {sizeOf(total)}</Text>
        {(canSaveToFiles || canSave) && (
          <Pressable accessibilityRole="button" onPress={() => void (canSaveToFiles ? saveToFiles : share)(files.map((f) => saveable(threadId, f)))} style={({ pressed }) => [styles.all, { borderColor: theme.border }, pressed && { backgroundColor: theme.bubble }]}>
            <Glyph name={canSaveToFiles ? 'saveFiles' : 'share'} size={16} color={theme.text} weight={1.9} />
            <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600' }}>{canSaveToFiles ? t('Save {count} to Files', { count: files.length }) : t('Share {count}', { count: files.length })}</Text>
          </Pressable>
        )}
      </View>
    </View>
  )
}

/** A file's badge: a few letters on its kind's colour. */
export function Badge({ name, kind, size = 30 }: { name: string; kind: CardKind; size?: number }) {
  const { tag, color } = badgeOf(name, kind)
  return (
    <View style={[styles.badge, { width: size, height: size, borderRadius: size / 3.7, backgroundColor: color }]}>
      {kind === 'archive' ? <Glyph name="archive" size={size * 0.5} color="#fff" weight={1.8} /> : <Text style={[styles.tag, { fontSize: size > 36 ? 11 : 9.5 }]}>{tag}</Text>}
    </View>
  )
}

/** One file: what is in it, then its name and what it is. */
function FileCard({ threadId, file, open, hold }: { threadId: string; file: Attachment; open: () => void; hold: () => void }) {
  const theme = useTheme()
  const kind = cardKind(file.name, file.type)
  const facts = useFileFacts(threadId, file)
  const [noPicture, setNoPicture] = useState(false)
  if (kind === 'sound') return <SoundCard threadId={threadId} file={file} facts={facts} hold={hold} />
  const picture = hasPicture(kind) && !noPicture
  const words = readsText(kind) && !/\.html?$/i.test(file.name)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('Open {name}', { name: file.name })}
      accessibilityHint={t('Press and hold to share or save it')}
      onPress={open}
      onLongPress={hold}
      style={({ pressed }) => [styles.card, { backgroundColor: theme.raised, borderColor: theme.border }, pressed && { opacity: 0.85 }]}
    >
      {picture && <PictureTop threadId={threadId} file={file} kind={kind} facts={facts} theme={theme} gone={() => setNoPicture(true)} />}
      {words && <TextTop threadId={threadId} file={file} kind={kind} theme={theme} />}
      <View style={[styles.foot, !picture && !words && styles.footSmall]}>
        {kind !== 'video' && <Badge name={file.name} kind={kind} size={picture || words ? 30 : 42} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: theme.text, fontSize: 15, fontWeight: '500', lineHeight: 19 }} numberOfLines={2}>{file.name}</Text>
          <Text style={{ color: theme.faint, fontSize: 12.5, marginTop: 2 }} numberOfLines={1}>{factsLine(file, kind, facts)}</Text>
        </View>
        {!picture && !words && <Glyph name="chevron" size={14} color={theme.faint} weight={2.2} />}
      </View>
    </Pressable>
  )
}

/** The first page, slide or sheet, or a frame of a video, as the computer drew it. */
function PictureTop({ threadId, file, kind, facts, theme, gone }: { threadId: string; file: Attachment; kind: CardKind; facts: FileFacts | null; theme: Theme; gone: () => void }) {
  const source = useServerFile(previewAt(threadId, file.id))
  const [shape, setShape] = useState(1.41)
  const wide = kind === 'video' || kind === 'slides'
  const pageWidth = CARD_WIDTH * 0.82
  return (
    <View style={[styles.thumb, wide && styles.wide, { backgroundColor: theme.bubble }]}>
      {source && (
        <Image
          source={source}
          accessibilityIgnoresInvertColors
          resizeMode="cover"
          style={wide ? StyleSheet.absoluteFill : [styles.page, { width: pageWidth, height: pageWidth * shape, left: (CARD_WIDTH - pageWidth) / 2 }]}
          onLoad={(e) => e.nativeEvent.source.width && setShape(e.nativeEvent.source.height / e.nativeEvent.source.width)}
          onError={gone}
        />
      )}
      {kind === 'video' && (
        <View style={styles.play}>
          <Glyph name="play" size={20} color="#fff" filled weight={1.2} />
        </View>
      )}
      {kind === 'video' && !!facts?.seconds && <Text style={styles.length}>{clock(facts.seconds)}</Text>}
    </View>
  )
}

/** A line of Markdown as the card writes it: headings bold, lists with their marks. No more is needed to recognise a note. */
function mdLine(line: string): { text: string; heading?: number; done?: boolean } {
  const heading = line.match(/^(#{1,6})\s+(.*)/)
  if (heading) return { text: heading[2], heading: heading[1].length }
  const task = line.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)/)
  if (task) return { text: `${task[1] === ' ' ? '☐' : '☑'} ${task[2]}`, done: task[1] !== ' ' }
  const item = line.match(/^(\s*)[-*+]\s+(.*)/)
  if (item) return { text: `${item[1]}•  ${item[2]}` }
  return { text: line.replace(/[*_`]/g, '') }
}

/** The first rows of a table, or the first lines of a text, written by the app. */
function TextTop({ threadId, file, kind, theme }: { threadId: string; file: Attachment; kind: CardKind; theme: Theme }) {
  const text = useFileText(threadId, file, true, CARD_TEXT)
  const table = useMemo(() => (kind === 'table' && typeof text === 'string' ? readTable(text, /\.tsv$/i.test(file.name), 5) : null), [kind, text, file.name])
  if (text instanceof Error || (typeof text === 'string' && !text.trim())) return null
  const body = { backgroundColor: theme.card }
  if (text === null) return <View style={[styles.thumb, body, { justifyContent: 'center' }]}><ActivityIndicator color={theme.muted} /></View>
  if (table) {
    const row = (cells: string[], head: boolean, key: string | number) => (
      <View key={key} style={[styles.miniRow, { borderBottomColor: theme.border }, head && { backgroundColor: theme.bubble }]}>
        {cells.slice(0, 3).map((cell, i) => (
          <Text key={i} numberOfLines={1} style={[styles.miniCell, { color: head ? theme.muted : theme.text, fontWeight: head ? '600' : '400', flex: i === 0 ? 1.6 : 1 }]}>{cell}</Text>
        ))}
      </View>
    )
    return (
      <View style={[styles.thumb, body]} pointerEvents="none">
        {row(table.header, true, 'head')}
        {table.rows.map((r, n) => row(r, false, n))}
      </View>
    )
  }
  return (
    <View style={[styles.thumb, body, styles.lines]} pointerEvents="none">
      {firstLines(text, 9)
        .split('\n')
        .map((line, n) => {
          if (kind !== 'markdown') return <Text key={n} numberOfLines={1} style={[styles.mono, { color: theme.text }]}>{line || ' '}</Text>
          const md = mdLine(line)
          return (
            <Text key={n} numberOfLines={1} style={{ color: md.done ? theme.faint : theme.text, fontSize: md.heading === 1 ? 15 : 12.5, fontWeight: md.heading ? '700' : '400', lineHeight: md.heading === 1 ? 21 : 17.5, textDecorationLine: md.done ? 'line-through' : 'none' }}>
              {md.text || ' '}
            </Text>
          )
        })}
    </View>
  )
}

/** One file of several, as a row: a small picture of it (or its badge), its name and what it is. */
function FileRow({ threadId, file, first, open, hold }: { threadId: string; file: Attachment; first: boolean; open: () => void; hold: () => void }) {
  const theme = useTheme()
  const kind = cardKind(file.name, file.type)
  const facts = useFileFacts(threadId, file)
  const preview = useServerFile(previewAt(threadId, file.id))
  const [gone, setGone] = useState(false)
  const source = hasPicture(kind) && !gone ? preview : null
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('Open {name}', { name: file.name })} onPress={open} onLongPress={hold} style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.bubble }]}>
      {!first && <View style={[styles.rule, { backgroundColor: theme.border }]} />}
      {source ? (
        <View style={[styles.mini, { backgroundColor: theme.bubble, borderColor: theme.border }]}>
          <Image source={source} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setGone(true)} accessibilityIgnoresInvertColors />
        </View>
      ) : (
        <Badge name={file.name} kind={kind} size={42} />
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: theme.text, fontSize: 14.5, fontWeight: '500' }} numberOfLines={1}>{file.name}</Text>
        <Text style={{ color: theme.faint, fontSize: 12.5, marginTop: 1 }} numberOfLines={1}>{factsLine(file, kind, facts)}</Text>
      </View>
    </Pressable>
  )
}

// ---- a sound, played where it is

/** The page the phone's player runs in, out of sight: it plays the sound and says how far it has got. */
const soundPage = (address: string) =>
  `<!doctype html><meta charset="utf-8"><audio id="a" src="${address.replace(/"/g, '&quot;')}" autoplay preload="auto"></audio><script>
const a = document.getElementById('a')
const say = (e) => window.ReactNativeWebView.postMessage(JSON.stringify({ e, at: a.currentTime, length: a.duration, paused: a.paused }))
for (const e of ['play', 'pause', 'ended', 'timeupdate', 'loadedmetadata', 'error']) a.addEventListener(e, () => say(e))
</script>`

/** A sound, played where it is: its wave to see where it is and tap to jump. It plays from an address the computer makes for it. */
export function SoundCard({ threadId, file, facts, hold }: { threadId: string; file: Attachment; facts: FileFacts | null; hold?: () => void }) {
  const theme = useTheme()
  const player = useRef<InstanceType<typeof WebView>>(null)
  const [address, setAddress] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')
  const [playing, setPlaying] = useState(false)
  const [at, setAt] = useState(0)
  const [length, setLength] = useState(0)
  const [width, setWidth] = useState(0)
  const total = length || facts?.seconds || 0
  const run = (js: string) => player.current?.injectJavaScript(`(() => { const a = document.getElementById('a'); ${js} })(); true;`)
  const toggle = () => {
    if (address) return run('a.paused ? a.play() : a.pause()')
    setAsking(true)
    setError('')
    api<{ address?: string; error?: string }>('POST', mediaAt(threadId, file.id))
      .then(async (r) => {
        if (!r.address) throw new Error(r.error ?? t('This recording could not be played here.'))
        setAddress((await serverFile(r.address)).uri)
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setAsking(false))
  }
  const peaks = facts?.peaks ?? Array.from({ length: 48 }, () => 0.22)
  const done = total ? at / total : 0
  return (
    <Pressable onLongPress={hold} style={[styles.card, styles.sound, { backgroundColor: theme.raised, borderColor: theme.border }]}>
      <View style={styles.soundRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={playing ? t('Pause') : t('Play {name}', { name: file.name })} onPress={toggle} disabled={asking} hitSlop={6} style={[styles.soundPlay, { backgroundColor: theme.primary }]}>
          {asking ? <ActivityIndicator color={theme.onPrimary} /> : <Glyph name={playing ? 'pause' : 'play'} size={16} color={theme.onPrimary} filled weight={1.2} />}
        </Pressable>
        <Pressable
          accessibilityRole="adjustable"
          accessibilityLabel={t('Where in {name}', { name: file.name })}
          accessibilityValue={{ text: t('{current} of {total}', { current: clock(at), total: clock(total) }) }}
          onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
          onPress={(e) => address && total && width && run(`a.currentTime = ${(e.nativeEvent.locationX / width) * total}`)}
          style={styles.wave}
        >
          {peaks.map((p, i) => (
            <View key={i} style={[styles.bar, { height: `${Math.max(10, p * 100)}%`, backgroundColor: (i + 0.5) / peaks.length <= done ? theme.text : theme.segment }]} />
          ))}
        </Pressable>
        <Text style={[styles.time, { color: theme.faint }]}>{clock(playing || at ? at : total)}</Text>
      </View>
      <Text style={[styles.soundName, { color: error ? theme.err : theme.muted }]} numberOfLines={1}>{error || file.name}</Text>
      {address && (
        <WebView
          ref={player}
          source={{ html: soundPage(address) }}
          originWhitelist={['*']}
          onShouldStartLoadWithRequest={(r) => r.url === 'about:blank' || r.url.startsWith('data:')}
          mediaPlaybackRequiresUserAction={false}
          allowsInlineMediaPlayback
          setSupportMultipleWindows={false}
          onMessage={(e) => {
            try {
              const m = JSON.parse(e.nativeEvent.data) as { e: string; at: number; length: number; paused: boolean }
              setAt(m.e === 'ended' ? 0 : m.at)
              if (Number.isFinite(m.length)) setLength(m.length)
              setPlaying(!m.paused && m.e !== 'ended')
              if (m.e === 'error') setError(t('This recording could not be played here.'))
            } catch {
              // Not one of the page's own messages.
            }
          }}
          style={styles.player}
        />
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: { width: CARD_WIDTH, maxWidth: '100%', borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  thumb: { height: 150, overflow: 'hidden' },
  wide: { height: 153 },
  page: { position: 'absolute', top: 14, borderRadius: 2, backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  play: { position: 'absolute', left: '50%', top: '50%', width: 46, height: 46, marginLeft: -23, marginTop: -23, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)', paddingLeft: 3 },
  length: { position: 'absolute', right: 8, bottom: 8, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, overflow: 'hidden', backgroundColor: 'rgba(0,0,0,0.55)', color: '#fff', fontSize: 12, fontWeight: '600' },
  foot: { flexDirection: 'row', alignItems: 'flex-start', gap: 11, paddingHorizontal: 13, paddingTop: 10, paddingBottom: 11 },
  footSmall: { alignItems: 'center', paddingVertical: 11, paddingHorizontal: 12 },
  badge: { alignItems: 'center', justifyContent: 'center' },
  tag: { color: '#fff', fontWeight: '800', letterSpacing: 0.3 },
  lines: { paddingHorizontal: 14, paddingTop: 12 },
  mono: { fontFamily: 'Menlo', fontSize: 11.5, lineHeight: 16.5 },
  miniRow: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  miniCell: { paddingHorizontal: 9, paddingVertical: 6, fontSize: 11.5, fontVariant: ['tabular-nums'] },
  list: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9, paddingLeft: 10, paddingRight: 12 },
  rule: { position: 'absolute', top: 0, left: 64, right: 0, height: StyleSheet.hairlineWidth },
  mini: { width: 42, height: 52, borderRadius: 6, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  listFoot: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  all: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingLeft: 11, paddingRight: 14, borderRadius: 17, borderWidth: StyleSheet.hairlineWidth },
  sound: { paddingTop: 12, paddingBottom: 10, paddingLeft: 12, paddingRight: 14 },
  soundRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  soundPlay: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', paddingLeft: 2 },
  wave: { flex: 1, height: 30, flexDirection: 'row', alignItems: 'center', gap: 2 },
  bar: { flex: 1, minHeight: 3, borderRadius: 2 },
  time: { width: 38, textAlign: 'right', fontSize: 12.5, fontVariant: ['tabular-nums'] },
  soundName: { marginTop: 7, marginLeft: 50, fontSize: 13.5 },
  player: { position: 'absolute', width: 1, height: 1, opacity: 0 },
})
