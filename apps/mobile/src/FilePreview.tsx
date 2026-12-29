// How a file of a bot's workspace is shown on the phone when it is no text to read or edit: a PDF
// in place (iOS draws it, pinch to zoom), or the words the bot reads of it; sound and video in the
// phone's own player; a table; and a card for the rest. A PDF, sound or video is fetched into the
// app's caches first, and shown from there in a web view, which can draw and play them all.
import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View } from 'react-native'
import { WebView } from 'react-native-webview'
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes'
import { Directory, File, Paths } from 'expo-file-system'
import { keptAt, sizeOf } from '@openkumi/client/attachments'
import { serverFile, serverOf } from '@openkumi/client/store'
import { locale, t } from '@openkumi/client/i18n'
import { type FileKind, type PdfReading, fileUrl, isNumberColumn, kindInWords, nameOf, readTable, tagOf } from '@openkumi/client/workspace'
import { Glyph } from './icons'
import { useTheme } from './theme'
import { MONO } from './platform'

/** The most fetched onto the phone to show; a larger file is shared to another app instead. */
export const MAX_ON_PHONE = 200 * 1024 * 1024
/** The rows of a table shown on the phone. */
const PHONE_ROWS = 200

/** A name for a folder of the caches: what is in it, and when it last changed, so a change fetches it again. */
const folderName = (text: string) => {
  let hash = 0
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) | 0
  return `${(hash >>> 0).toString(36)}-${text.length}`
}

/** The copies being fetched, so that one asked for again while it comes is not fetched twice. */
const fetching = new Map<string, Promise<{ uri: string; folder: string }>>()
/** The folders of the copies a screen is showing or fetching now, with how many screens: the others are thrown away as new ones come. */
const held = new Map<string, number>()
const hold = (folder: string) => held.set(folder, (held.get(folder) ?? 0) + 1)
const release = (folder: string) => ((held.get(folder) ?? 1) > 1 ? held.set(folder, held.get(folder)! - 1) : held.delete(folder))
const folderOf = (key: string) => new Directory(Paths.cache, 'previews', folderName(key))

/** Fetches a file of the server (`source`) into a folder of the caches of its own, with a page beside it for sound and video. */
async function fetchCopy(key: string, source: string, named: string, kind: FileKind): Promise<{ uri: string; folder: string }> {
  const previews = new Directory(Paths.cache, 'previews')
  const folder = folderOf(key)
  const name = named.replace(/[/\\:]/g, '-') || 'file'
  const file = new File(folder, name)
  // Kept until the copy is ready, whether or not a screen still waits for it.
  hold(folder.uri)
  try {
    if (!file.exists) await download(previews, folder, file, source)
    if (kind !== 'sound' && kind !== 'video') return { uri: file.uri, folder: folder.uri }
    const page = new File(folder, 'player.html')
    if (!page.exists) await page.write(player(kind, name))
    return { uri: page.uri, folder: folder.uri }
  } finally {
    release(folder.uri)
  }
}

/** Fetches the file into its folder, then throws away the copies no screen shows or fetches. */
async function download(previews: Directory, folder: Directory, file: File, source: string) {
  if (folder.exists) folder.delete()
  folder.create({ intermediates: true })
  try {
    const { uri, headers } = await serverFile(source)
    await File.downloadFileAsync(uri, file, { headers })
  } catch (e) {
    if (folder.exists) folder.delete()
    throw e
  }
  // Only what a screen shows or is fetching stays: the caches are not to fill up with every version of every file looked at.
  for (const stale of previews.list()) {
    if (!(stale instanceof Directory) || held.has(stale.uri)) continue
    try {
      stale.delete()
    } catch {
      // Gone already: the system empties the caches in time anyway.
    }
  }
}

/**
 * The file fetched into the app's caches, to be shown from there. Fetched again when it changed
 * (`version`: when it changed and how big it is); a copy fetched before is used again.
 */
export function useLocalCopy(botId: string, path: string, version: string, kind: FileKind, wanted: boolean): LocalCopy | null {
  return useCopyOf(`${fileUrl(botId, path)}&download=1`, nameOf(path), `${botId}\n${path}\n${version}`, kind, wanted)
}

/** A file a conversation keeps, fetched into the app's caches to be shown from there: it never changes, so one copy does. */
export const useKeptCopy = (threadId: string, file: { id: string; name: string }, kind: FileKind, wanted: boolean) => useCopyOf(keptAt(threadId, file.id), file.name, `${threadId}\n${file.id}`, kind, wanted)

export type LocalCopy = { uri: string; folder: string; error: string }

/** A file of the server (`source`, named `name`), fetched into the caches unless a copy of it is there (by `id`). */
function useCopyOf(source: string, name: string, id: string, kind: FileKind, wanted: boolean): LocalCopy | null {
  const [got, setGot] = useState<{ key: string; uri: string; folder: string; error: string } | null>(null)
  // Whose server it is matters too: another one paired with later may have a bot and file of the same name.
  const key = `${serverOf()}\n${id}`
  useEffect(() => {
    if (!wanted) return
    let current = true
    // Kept while this screen shows it (fetchCopy holds it too, until the copy is ready).
    const folder = folderOf(key).uri
    hold(folder)
    let job = fetching.get(key)
    if (!job) {
      job = fetchCopy(key, source, name, kind).finally(() => fetching.delete(key))
      fetching.set(key, job)
    }
    job.then(
      (copy) => current && setGot({ key, ...copy, error: '' }),
      (e) => current && setGot({ key, uri: '', folder: '', error: (e as Error).message }),
    )
    return () => {
      current = false
      release(folder)
      // Given up, the copy may be thrown away for another: when it is wanted again, wait for it again.
      setGot(null)
    }
  }, [key, kind, wanted])
  return got?.key === key ? got : null
}

/** A page with nothing on it but the phone's own player for the file beside it. */
function player(kind: 'sound' | 'video', name: string) {
  const src = encodeURIComponent(name)
  const media = kind === 'video' ? `<video src="${src}" controls playsinline preload="metadata"></video>` : `<audio src="${src}" controls preload="metadata"></audio>`
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;height:100%;background:transparent}body{display:flex;align-items:${kind === 'video' ? 'flex-start' : 'center'};justify-content:center}video{width:100%;max-height:100%;background:#000}audio{width:calc(100% - 32px)}</style>${media}`
}

/** The copy is all the view shows; a link in a PDF that is tapped opens in Safari, and no other kind of link opens at all. */
const stayWithin = (folder: string) => (request: ShouldStartLoadRequest) => {
  if (request.url.startsWith(folder) || request.url === 'about:blank') return true
  if (/^https?:/.test(request.url) && request.navigationType === 'click') void Linking.openURL(request.url)
  return false
}

/** A PDF, sound or video from the caches, in a web view that fills the room. */
export function LocalView({ copy, label, media, scripts = media, dark }: { copy: LocalCopy | null; label: string; media: boolean; scripts?: boolean; dark?: string }) {
  const theme = useTheme()
  if (!copy) return <ActivityIndicator style={{ marginTop: 40 }} color={theme.muted} />
  if (copy.error) return <Text style={[styles.note, { color: theme.err }]}>{copy.error}</Text>
  return (
    <WebView
      accessibilityLabel={label}
      source={{ uri: copy.uri }}
      allowingReadAccessToURL={copy.folder}
      allowFileAccess
      // Every address goes through stayWithin: one left out of the list would be opened by the web view's own code instead.
      originWhitelist={['*']}
      onShouldStartLoadWithRequest={stayWithin(copy.folder)}
      // A PDF needs no script: the phone draws it. The phone's player for sound and video works with
      // scripts of its own, as do the sheet tabs the phone draws over a spreadsheet; the page around
      // a player (player()) has none, and a spreadsheet carries none the phone would run.
      javaScriptEnabled={scripts}
      setSupportMultipleWindows={false}
      allowsInlineMediaPlayback
      allowsLinkPreview={false}
      style={{ flex: 1, backgroundColor: dark ?? theme.bg }}
    />
  )
}

/** The words the bot gets from a PDF, page by page, as its read_file tool gives them. */
export function PdfWords({ reading, error, botName }: { reading: PdfReading | null; error: string; botName: string }) {
  const theme = useTheme()
  if (error) return <Text style={[styles.note, { color: theme.err }]}>{error}</Text>
  if (!reading) return <ActivityIndicator style={{ marginTop: 40 }} color={theme.muted} />
  return (
    <View style={styles.read}>
      <Text style={[styles.lead, { color: theme.faint }]}>{t('The words {name} gets when it opens this PDF. Pictures, signatures and the layout of tables are not in it.', { name: botName })}</Text>
      <Text selectable style={[styles.mono, { color: theme.text }]}>
        {reading.text.split('\n').map((line, i) => (
          <Text key={i} style={/^--- Page \d+ of \d+ ---$/.test(line) ? { color: theme.faint } : undefined}>{line + '\n'}</Text>
        ))}
      </Text>
    </View>
  )
}

/** A CSV or TSV file as a table, scrolled sideways when it is wider than the phone. */
export function PhoneTable({ text, tabs }: { text: string; tabs: boolean }) {
  const theme = useTheme()
  const { header, rows, total, columns } = useMemo(() => readTable(text, tabs, PHONE_ROWS), [text, tabs])
  // Each column as wide as its longest cell, within reason.
  const widths = useMemo(() => header.map((cell, i) => Math.min(220, Math.max(56, 24 + 9 * rows.reduce((most, r) => Math.max(most, (r[i] ?? '').length), cell.length)))), [header, rows])
  const numbers = useMemo(() => header.map((_, i) => isNumberColumn(rows, i)), [header, rows])
  if (!header.length) return <Text style={[styles.note, { color: theme.faint }]}>{t('This file is empty. Tap Edit to write something.')}</Text>
  const line = (cells: string[], head: boolean, key: string | number) => (
    <View key={key} style={[styles.tableRow, { borderBottomColor: theme.border }, head && { backgroundColor: theme.bubble }]}>
      {cells.map((cell, i) => (
        <Text key={i} numberOfLines={2} style={[styles.cell, { width: widths[i], color: head ? theme.muted : theme.text, fontWeight: head || i === 0 ? '600' : '400', textAlign: numbers[i] ? 'right' : 'left' }]}>{cell}</Text>
      ))}
    </View>
  )
  return (
    <View style={{ marginTop: 12 }}>
      <Text style={[styles.lead, styles.tableLead, { color: theme.faint }]}>
        {t('{count, plural, one {{shown} row} other {{shown} rows}}', { count: total, shown: total.toLocaleString(locale()) })} · {t('{count, plural, one {# column} other {# columns}}', { count: columns })}
        {total > rows.length ? ` · ${t('showing the first {count} rows', { count: PHONE_ROWS })}` : ''}
        {columns > header.length ? ` · ${t('showing the first {count} columns', { count: header.length })}` : ''}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tableScroll}>
        <View style={[styles.table, { borderColor: theme.border }]}>
          {line(header, true, 'head')}
          {rows.map((row, r) => line(row, false, r))}
        </View>
      </ScrollView>
    </View>
  )
}

/** A file that cannot be shown on the phone: what kind of file it is, and a way to another app. */
export function PhoneCard({ path, size, note }: { path: string; size: number; note: string }) {
  const theme = useTheme()
  return (
    <View style={styles.card}>
      <View style={[styles.badge, { backgroundColor: theme.bubble, borderColor: theme.border }]}>
        <Glyph name="file" size={30} color={theme.muted} weight={1.6} />
        {!!tagOf(path) && <Text style={[styles.tag, { color: theme.bg, backgroundColor: theme.text }]}>{tagOf(path)}</Text>}
      </View>
      <Text style={[styles.cardName, { color: theme.text }]}>{nameOf(path)}</Text>
      <Text style={{ color: theme.muted, fontSize: 14 }}>{kindInWords(path)} · {sizeOf(size)}</Text>
      <Text style={[styles.cardNote, { color: theme.faint }]}>{note}</Text>
    </View>
  )
}

/** A word above a file about what the bot can do with it: here, that a scanned PDF gives it nothing. */
export function ScanNote({ pages, botName }: { pages: number; botName: string }) {
  const theme = useTheme()
  return (
    <View style={[styles.warn, { backgroundColor: theme.runTint }]}>
      <Glyph name="info" size={16} color={theme.run} weight={1.9} />
      <Text style={{ flex: 1, color: theme.text, fontSize: 13.5, lineHeight: 18 }}>
        {t('{count, plural, one {No words in this PDF: its page is a scanned picture, so {name} gets no text from it.} other {No words in this PDF: its pages are scanned pictures, so {name} gets no text from it.}}', { count: pages, name: botName })}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  note: { marginHorizontal: 20, marginTop: 12, fontSize: 13.5, lineHeight: 19 },
  read: { paddingHorizontal: 20, paddingTop: 12 },
  lead: { fontSize: 13, lineHeight: 18, marginBottom: 10 },
  mono: { fontFamily: MONO, fontSize: 12.5, lineHeight: 19 },
  tableLead: { marginHorizontal: 20, marginBottom: 8 },
  tableScroll: { paddingHorizontal: 16 },
  table: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, overflow: 'hidden' },
  tableRow: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  cell: { paddingHorizontal: 10, paddingVertical: 9, fontSize: 14, fontVariant: ['tabular-nums'] },
  card: { alignItems: 'center', marginTop: 36, marginHorizontal: 28, gap: 6 },
  badge: { width: 76, height: 92, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  tag: { position: 'absolute', bottom: 10, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, overflow: 'hidden', fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  cardName: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  cardNote: { marginTop: 10, fontSize: 13.5, lineHeight: 19, textAlign: 'center' },
  warn: { flexDirection: 'row', gap: 8, marginHorizontal: 16, marginTop: 10, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12 },
})
