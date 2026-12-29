// A file of a conversation full screen, as a photo is (app/picture.tsx): its name at the top, ✕ to
// close, ⋯ for the rest, and along the bottom Share and the plain way to keep it (Save to Files, or
// Copy text for a text). The phone draws PDFs, Word, Excel, PowerPoint and Apple's own documents
// itself, from a copy fetched into the app's caches (src/FilePreview.tsx); a table, a text or a
// Markdown note are written out by the app; a sound plays where it is. Several files opened together
// are swiped through. A video is not here: it opens in the photo viewer, with its player.
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Attachment } from '@openkumi/shared'
import { keptAt, sizeOf } from '@openkumi/client/attachments'
import { type CardKind, cardKind, factsLine, pdfWordsAt, readsText, useFileFacts, useFileText } from '@openkumi/client/fileCards'
import type { PdfReading } from '@openkumi/client/workspace'
import { api, useStore } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { Badge, SoundCard, openedFiles } from '../src/FileCards'
import { LocalView, PdfWords, PhoneCard, PhoneTable, ScanNote, useKeptCopy } from '../src/FilePreview'
import { Glyph } from '../src/icons'
import { Markdown, copy } from '../src/Markdown'
import { canSave, canSaveToFiles, saveToFiles, share } from '../src/Save'
import { ToastHost, toast } from '../src/Toast'
import { useTheme } from '../src/theme'
import { chooseOne } from '../src/dialogs'
import { DRAWS_DOCUMENTS, MONO } from '../src/platform'

/** Kinds the phone draws itself from a copy of the file. */
const drawn = (kind: CardKind) => DRAWS_DOCUMENTS && (kind === 'pdf' || kind === 'document' || kind === 'sheet' || kind === 'slides')

export default function FileScreen() {
  const { key, at } = useLocalSearchParams<{ key: string; at?: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const theme = useTheme()
  const { width } = useWindowDimensions()
  const opened = openedFiles(key)
  const files = opened?.files ?? []
  const threadId = opened?.threadId ?? ''
  const first = Math.min(Math.max(0, files.length - 1), Math.max(0, Number(at) || 0))
  const [current, setCurrent] = useState(first)
  const [words, setWords] = useState<Set<string>>(new Set())
  const file = files[current]
  const kind = file ? cardKind(file.name, file.type) : 'other'
  const facts = useFileFacts(threadId, file ?? { id: '', name: '', type: '' })
  const bot = useStore((s) => s.bots.find((b) => b.id === s.threads.find((th) => th.id === threadId)?.botId))
  const list = useRef<FlatList<Attachment>>(null)
  // Opened again after the app was closed: the files it was opened on are gone with it.
  useEffect(() => {
    if (!opened) router.back()
  }, [opened, router])
  if (!opened || !file) return <View style={{ flex: 1, backgroundColor: theme.bg }} />
  const saveable = { path: keptAt(threadId, file.id), name: file.name }
  const asText = words.has(file.id)
  const actions: [string, () => void][] = [
    ...(kind === 'pdf' && DRAWS_DOCUMENTS ? [[asText ? t('Show the pages') : t('Show as text'), () => setWords((w) => (w.has(file.id) ? new Set([...w].filter((id) => id !== file.id)) : new Set([...w, file.id])))] as [string, () => void]] : []),
    ...(bot && file.path ? [[t('Show in {name}’s files', { name: bot.name }), () => router.push({ pathname: '/workspace/[botId]/file', params: { botId: bot.id, path: file.path } })] as [string, () => void]] : []),
    ...(canSave ? [[t('Share…'), () => void share([saveable])] as [string, () => void]] : []),
  ]
  const more = () => {
    chooseOne({ title: file.name, options: [...actions.map(([label]) => label), t('Cancel')], cancelButtonIndex: actions.length }, (choice) => actions[choice]?.[1]())
  }
  const text = readsText(kind)
  const button = [styles.button, { backgroundColor: theme.raised, borderColor: theme.border }]
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <FlatList
        ref={list}
        data={files}
        horizontal
        pagingEnabled
        scrollEnabled={files.length > 1}
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={first}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        // Only the files either side are kept drawn: each may be a document in a web view.
        windowSize={3}
        initialNumToRender={1}
        maxToRenderPerBatch={1}
        onMomentumScrollEnd={(e) => setCurrent(Math.round(e.nativeEvent.contentOffset.x / width))}
        keyExtractor={(f) => f.id}
        renderItem={({ item, index }) => (
          <View style={{ width, flex: 1, paddingTop: insets.top + 60 }}>
            <FilePage threadId={threadId} file={item} showing={index === current} words={words.has(item.id)} botName={bot?.name ?? t('the bot')} bottom={Math.max(insets.bottom, 16) + 72} />
          </View>
        )}
      />
      <View style={[styles.top, { top: insets.top + 6 }]} pointerEvents="box-none">
        {actions.length > 0 ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('More')} hitSlop={10} onPress={more} style={[styles.circle, { backgroundColor: theme.raised, borderColor: theme.border }]}>
            <Glyph name="more" size={22} color={theme.text} weight={3} />
          </Pressable>
        ) : (
          <View style={{ width: 44 }} />
        )}
        <View style={styles.title} pointerEvents="none">
          <Text style={[styles.name, { color: theme.text }]} numberOfLines={1} ellipsizeMode="middle">{file.name}</Text>
          <Text style={{ color: theme.faint, fontSize: 12.5 }} numberOfLines={1}>
            {files.length > 1 ? `${t('{at} of {count}', { at: current + 1, count: files.length })} · ` : ''}
            {factsLine(file, kind, facts)}
          </Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} hitSlop={10} onPress={() => router.back()} style={[styles.circle, { backgroundColor: theme.raised, borderColor: theme.border }]}>
          <Glyph name="x" size={16} color={theme.text} weight={2.4} />
        </Pressable>
      </View>
      <View style={[styles.actions, { bottom: Math.max(insets.bottom, 16) + 8 }]} pointerEvents="box-none">
        {canSave && (
          <Pressable accessibilityRole="button" accessibilityLabel={t('Share')} hitSlop={6} onPress={() => void share([saveable])} style={({ pressed }) => [...button, styles.round, pressed && { backgroundColor: theme.bubble }]}>
            <Glyph name="share" size={20} color={theme.text} weight={2} />
          </Pressable>
        )}
        {text ? (
          <CopyText threadId={threadId} file={file} />
        ) : (
          canSaveToFiles && (
            <Pressable accessibilityRole="button" hitSlop={6} onPress={() => void saveToFiles([saveable])} style={({ pressed }) => [...button, styles.pill, pressed && { backgroundColor: theme.bubble }]}>
              <Glyph name="saveFiles" size={20} color={theme.text} weight={1.9} />
              <Text style={[styles.label, { color: theme.text }]}>{t('Save to Files')}</Text>
            </Pressable>
          )
        )}
      </View>
      {/* Over the app's own: this screen covers everything, the app's toasts included. */}
      <ToastHost below={8} />
    </View>
  )
}

/** Copies a text file's words, for a text the bottom button. */
function CopyText({ threadId, file }: { threadId: string; file: Attachment }) {
  const theme = useTheme()
  const text = useFileText(threadId, file, true)
  if (typeof text !== 'string') return null
  return (
    <Pressable accessibilityRole="button" hitSlop={6} onPress={() => void copy(text).then(() => toast(t('Copied')))} style={({ pressed }) => [styles.button, styles.pill, { backgroundColor: pressed ? theme.bubble : theme.raised, borderColor: theme.border }]}>
      <Glyph name="copy" size={19} color={theme.text} weight={2} />
      <Text style={[styles.label, { color: theme.text }]}>{t('Copy text')}</Text>
    </Pressable>
  )
}

/** One file, as its kind is shown. */
function FilePage({ threadId, file, showing, words, botName, bottom }: { threadId: string; file: Attachment; showing: boolean; words: boolean; botName: string; bottom: number }) {
  const theme = useTheme()
  const kind = cardKind(file.name, file.type)
  const facts = useFileFacts(threadId, file)
  // Fetched once it is on screen, and kept while it is drawn beside it.
  const [wanted, setWanted] = useState(showing)
  useEffect(() => {
    if (showing) setWanted(true)
  }, [showing])
  const local = useKeptCopy(threadId, file, 'other', wanted && drawn(kind) && !words)
  if (kind === 'pdf' && (words || !DRAWS_DOCUMENTS)) return <ScrollView contentContainerStyle={{ paddingBottom: bottom }}><PdfText threadId={threadId} file={file} botName={botName} /></ScrollView>
  if (drawn(kind)) {
    return (
      <View style={{ flex: 1, paddingBottom: bottom - 16 }}>
        {/* The phone draws a PDF's pages on a grey of its own; Word, Excel and the rest on nothing, so they get the white of paper. */}
        <LocalView copy={local} label={file.name} media={false} scripts={kind === 'sheet'} dark={kind === 'pdf' ? theme.side : '#ffffff'} />
      </View>
    )
  }
  if (readsText(kind)) return <TextPage threadId={threadId} file={file} kind={kind} bottom={bottom} />
  if (kind === 'sound') {
    return (
      <View style={styles.middle}>
        {/* Only while it is on screen: swiped away, it stops. */}
        {showing && <SoundCard threadId={threadId} file={file} facts={facts} />}
      </View>
    )
  }
  if (kind === 'archive' && facts?.inside) {
    return (
      <ScrollView contentContainerStyle={[styles.none, { paddingBottom: bottom }]}>
        <Badge name={file.name} kind={kind} size={76} />
        <Text style={[styles.bigName, { color: theme.text }]}>{file.name}</Text>
        <Text style={{ color: theme.muted, fontSize: 14 }}>{factsLine(file, kind, facts)}</Text>
        <View style={[styles.inside, { backgroundColor: theme.raised, borderColor: theme.border }]}>
          <Text style={[styles.insideHead, { color: theme.faint }]}>{t('Inside')}</Text>
          {facts.inside.map((f) => (
            <View key={f.name} style={[styles.insideRow, { borderTopColor: theme.border }]}>
              <Text style={{ flex: 1, color: theme.text, fontSize: 15 }} numberOfLines={1} ellipsizeMode="middle">{f.name}</Text>
              <Text style={{ color: theme.faint, fontSize: 13 }}>{sizeOf(f.size)}</Text>
            </View>
          ))}
          {(facts.files ?? 0) > facts.inside.length && (
            <View style={[styles.insideRow, { borderTopColor: theme.border }]}>
              <Text style={{ color: theme.faint, fontSize: 14 }}>{t('{count, plural, one {# more file} other {# more files}}', { count: (facts.files ?? 0) - facts.inside.length })}</Text>
            </View>
          )}
        </View>
        <Text style={[styles.note, { color: theme.faint }]}>{canSaveToFiles ? t('OpenKumi cannot open a ZIP. Save it to Files, or ask the bot to unpack it and show you what is inside.') : t('OpenKumi cannot open a ZIP. Ask the bot to unpack it and show you what is inside.')}</Text>
      </ScrollView>
    )
  }
  return <PhoneCard path={file.name} size={file.size} note={canSaveToFiles ? t('This kind of file cannot be shown on the phone. Save it to Files, or share it to open it in another app.') : t('This kind of file cannot be shown on the phone. Open it on the computer.')} />
}

/** The words the bot reads of a PDF the conversation keeps. */
function PdfText({ threadId, file, botName }: { threadId: string; file: Attachment; botName: string }) {
  const [state, setState] = useState<{ reading: PdfReading | null; error: string }>({ reading: null, error: '' })
  useEffect(() => {
    let live = true
    api<PdfReading>('GET', pdfWordsAt(threadId, file.id)).then(
      (reading) => live && setState({ reading, error: '' }),
      (e) => live && setState({ reading: null, error: (e as Error).message }),
    )
    return () => void (live = false)
  }, [threadId, file.id])
  if (!DRAWS_DOCUMENTS && state.reading?.scanned) return <ScanNote pages={state.reading.pages} botName={botName} />
  return <PdfWords reading={state.reading} error={state.error} botName={botName} />
}

/** A table, a Markdown note written out, or any other text as it is. */
function TextPage({ threadId, file, kind, bottom }: { threadId: string; file: Attachment; kind: CardKind; bottom: number }) {
  const theme = useTheme()
  const text = useFileText(threadId, file, true)
  if (text instanceof Error) return <Text style={[styles.note, { color: theme.err, marginHorizontal: 20 }]}>{text.message}</Text>
  if (text === null) return <ActivityIndicator style={{ marginTop: 40 }} color={theme.muted} />
  if (kind === 'table') {
    return (
      <ScrollView contentContainerStyle={{ paddingBottom: bottom }}>
        <PhoneTable text={text} tabs={/\.tsv$/i.test(file.name)} />
      </ScrollView>
    )
  }
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: bottom }}>
      {kind === 'markdown' ? <Markdown text={text} /> : <Text selectable style={[styles.mono, { color: theme.text }]}>{text}</Text>}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  top: { position: 'absolute', left: 16, right: 16, height: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  circle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  title: { flex: 1, alignItems: 'center' },
  name: { fontSize: 16, fontWeight: '600', maxWidth: '100%' },
  actions: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 12 },
  button: { height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  round: { width: 48 },
  pill: { flexDirection: 'row', gap: 8, paddingHorizontal: 20 },
  label: { fontSize: 16, fontWeight: '600' },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 80 },
  none: { alignItems: 'center', paddingHorizontal: 28, paddingTop: 30, gap: 4 },
  bigName: { fontSize: 19, fontWeight: '600', marginTop: 14, textAlign: 'center' },
  inside: { alignSelf: 'stretch', marginTop: 24, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  insideHead: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 6, fontSize: 12, fontWeight: '600', letterSpacing: 0.5, textTransform: 'uppercase' },
  insideRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  note: { marginTop: 16, fontSize: 13.5, lineHeight: 19, textAlign: 'center' },
  mono: { fontFamily: MONO, fontSize: 12.5, lineHeight: 19 },
})
