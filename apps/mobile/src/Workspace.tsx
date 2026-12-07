// What the screens of a bot's workspace share: a row for a file or folder, the search field, who
// made a change, and adding a note or a file from the phone.
import { useState } from 'react'
import { Alert, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { FileEntry, HistoryEntry } from '@openkumi/shared'
import { sizeOf } from '@openkumi/client/attachments'
import { api, request, useServerFile } from '@openkumi/client/store'
import { fileUrl, isRecorded, kindOfFile, lastChange, nameOf, since, authorOf } from '@openkumi/client/workspace'
import { t } from '@openkumi/client/i18n'
import { chooseFiles } from './Attachments'
import { Glyph, type GlyphName } from './icons'
import { type Saveable, chosen, isPhoto, saveToPhotos, share } from './Save'
import { Row } from './SettingsUi'
import { useTheme } from './theme'

const ICONS: Record<ReturnType<typeof kindOfFile>, GlyphName> = { instructions: 'book', markdown: 'file', picture: 'image', table: 'table', text: 'file', pdf: 'pdf', sound: 'sound', video: 'video', other: 'file' }

/** How far in the lines between rows start when the rows have a circle to choose them by before their icon. */
export const CHOOSING_INSET = 52 + 34

/** Choosing files among the rows of a folder, to save or share them together (see useChoosing). */
export interface Choosing {
  chosen: boolean
  toggle: () => void
}

/**
 * A file or folder, opening to its own screen. A file says who changed it last and when, from the
 * recorded changes, or for a working file only when; a folder says how many files are in it. A
 * picture shows itself, small, in place of an icon. While files are being chosen (`choosing`), a
 * file is chosen with a tap instead, and a folder cannot be; `hold` is for a press and hold.
 */
export function FileRow({ botId, botName, entry, count = 0, changes, detail, choosing, hold }: {
  botId: string
  botName: string
  entry: FileEntry
  count?: number
  changes: HistoryEntry[]
  detail?: string
  choosing?: Choosing | false
  hold?: () => void
}) {
  const router = useRouter()
  const theme = useTheme()
  // A circle to choose it by, empty for a folder, so the rows line up.
  const circle = choosing && (
    <View style={[styles.circle, entry.dir ? styles.noCircle : choosing.chosen ? { backgroundColor: theme.fresh, borderWidth: 0 } : { borderColor: theme.faint }]}>
      {!entry.dir && choosing.chosen && <Glyph name="check" size={13} color="#fff" weight={3} />}
    </View>
  )
  if (entry.dir) {
    const said = entry.path === 'files/inbox' ? t('{count, plural, one {# file you sent} other {# files you sent}}', { count }) : t('{count, plural, one {# file} other {# files}}', { count })
    return (
      <Row
        icon={choosing ? undefined : entry.path === 'files/inbox' ? 'inbox' : 'folder'}
        leading={choosing && <>{circle}<View style={styles.icon}><Glyph name={entry.path === 'files/inbox' ? 'inbox' : 'folder'} size={20} color={theme.text} weight={1.7} /></View></>}
        label={nameOf(entry.path)}
        detail={detail ?? said}
        opens={!choosing}
        disabled={!!choosing}
        onPress={() => router.push({ pathname: '/workspace/[botId]/folder', params: { botId, path: entry.path } })}
      />
    )
  }
  const last = isRecorded(entry.path) ? lastChange(changes, entry.path) : undefined
  const said = last ? `${authorOf(last, botName)} · ${since(last.time)}` : `${sizeOf(entry.size)} · ${since(entry.modified)}`
  const picture = kindOfFile(entry.path) === 'picture'
  const mark = picture ? <Thumbnail botId={botId} path={entry.path} /> : <View style={styles.icon}><Glyph name={ICONS[kindOfFile(entry.path)]} size={20} color={theme.text} weight={1.7} /></View>
  return (
    <Row
      leading={<>{circle}{mark}</>}
      label={nameOf(entry.path)}
      detail={detail ?? said}
      opens={!choosing}
      accessibilityHint={choosing ? (choosing.chosen ? t('Selected. Tap to deselect it.') : t('Tap to select it.')) : undefined}
      onPress={choosing ? choosing.toggle : () => router.push({ pathname: '/workspace/[botId]/file', params: { botId, path: entry.path } })}
      onLongPress={hold}
    />
  )
}

/** A picture of the workspace, small, where a file's icon would be. Its icon, if it cannot be loaded. */
function Thumbnail({ botId, path }: { botId: string; path: string }) {
  const theme = useTheme()
  const source = useServerFile(`${fileUrl(botId, path)}&download=1`)
  const [gone, setGone] = useState(false)
  if (!source || gone) return <View style={styles.icon}><Glyph name="image" size={20} color={theme.text} weight={1.7} /></View>
  return <Image source={source} style={[styles.thumbnail, { backgroundColor: theme.bubble }]} resizeMode="cover" onError={() => setGone(true)} accessibilityIgnoresInvertColors />
}

/**
 * Choosing files of a folder to save or share together: off until "Select" is tapped or a file is
 * pressed and held. `files` are the folder's files, by path.
 */
export function useChoosing(botId: string, files: string[]) {
  const [chosen, setChosen] = useState<Set<string> | null>(null)
  // A file that is gone (the bot moved it, say) is no longer among those chosen.
  const kept = chosen && new Set([...chosen].filter((path) => files.includes(path)))
  const toggle = (path: string) => setChosen((was) => {
    const next = new Set(was ?? [])
    if (next.has(path)) next.delete(path)
    else next.add(path)
    return next
  })
  const saveable = (paths: Iterable<string>): Saveable[] => [...paths].map((path) => ({ path: `${fileUrl(botId, path)}&download=1`, name: nameOf(path) }))
  return {
    on: !!kept,
    chosen: kept ?? new Set<string>(),
    start: () => setChosen(new Set()),
    /**
     * A file pressed and held: choosing starts with it, or, while choosing, it is chosen or left
     * out as with a tap. It stays a press and hold all along, or lifting the finger would count
     * as a tap too and leave it out again.
     */
    hold: (path: string) => (kept ? toggle(path) : setChosen(new Set([path]))),
    stop: () => setChosen(null),
    all: () => setChosen(new Set(files)),
    none: () => setChosen(new Set()),
    of: (path: string): Choosing | false => !!kept && { chosen: kept.has(path), toggle: () => toggle(path) },
    files: saveable(kept ?? []),
  }
}

/**
 * At the foot of a folder while files are chosen: share them, how many there are, and save the
 * pictures among them to Photos. Done with either, choosing ends.
 */
export function ChoosingBar({ files, done }: { files: Saveable[]; done: () => void }) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const photos = files.filter((f) => isPhoto(f.name)).length
  const [busy, setBusy] = useState(false)
  const act = (job: Promise<unknown>, finished: (result: unknown) => boolean) => {
    setBusy(true)
    void job.then((result) => (setBusy(false), finished(result) && done()))
  }
  const button = [styles.barButton, { backgroundColor: theme.raised, borderColor: theme.border }]
  return (
    <View style={[styles.bar, { bottom: Math.max(insets.bottom, 12) + 4 }]} pointerEvents="box-none">
      <Pressable accessibilityRole="button" accessibilityLabel={t('Share')} accessibilityState={{ disabled: busy || !files.length }} disabled={busy || !files.length} onPress={() => act(share(files), (shared) => shared === true)} style={[button, styles.barRound, (busy || !files.length) && styles.off]}>
        <Glyph name="share" size={20} color={theme.text} weight={1.9} />
      </Pressable>
      <Text style={[styles.barCount, { color: theme.muted }]} numberOfLines={1}>{chosen(files)}</Text>
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy || !photos }} disabled={busy || !photos} onPress={() => act(saveToPhotos(files), (saved) => (saved as number) > 0)} style={[button, styles.barPill, (busy || !photos) && styles.off]}>
        <Glyph name="save" size={18} color={theme.text} weight={1.9} />
        <Text style={[styles.barText, { color: theme.text }]}>{t('Save to Photos')}</Text>
      </Pressable>
    </View>
  )
}

/** Finds files by name as it is typed. */
export function SearchField({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  const theme = useTheme()
  return (
    <View style={[styles.search, { backgroundColor: theme.bubble }]}>
      <Glyph name="search" size={17} color={theme.faint} weight={2} />
      <TextInput
        accessibilityLabel={t('Find a file')}
        style={[styles.searchInput, { color: theme.text }]}
        value={value}
        onChangeText={onChange}
        placeholder={t('Find a file')}
        placeholderTextColor={theme.faint}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
      />
    </View>
  )
}

/** Who made a change: the bot stands out from you and from OpenKumi itself. */
export function Author({ change, botName }: { change: HistoryEntry; botName: string }) {
  const theme = useTheme()
  const bot = change.author === 'bot'
  return (
    <Text style={[styles.tag, { color: bot ? theme.run : theme.muted, backgroundColor: bot ? `${theme.run}26` : theme.bubble }]}>{authorOf(change, botName)}</Text>
  )
}

/** Adding to a bot's workspace from the phone: a new note in memory/, or files from Photos, the camera or Files into files/. */
export function useAdd(botId: string) {
  const router = useRouter()
  const newNote = () =>
    Alert.prompt(t('New note'), t('A note in the bot’s memory. What is it about?'), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Create'),
        onPress: (name?: string) => {
          const title = (name ?? '').trim().replace(/[/\\]/g, '-')
          if (!title) return
          const path = `memory/${/\.(md|markdown|txt)$/i.test(title) ? title : `${title}.md`}`
          api<{ content: string }>('GET', fileUrl(botId, path)).then(
            () => Alert.alert(t('{name} is there already', { name: nameOf(path) }), t('Give the note another name, or open that one.')),
            () =>
              api('PUT', fileUrl(botId, path), { content: '' }).then(
                () => router.push({ pathname: '/workspace/[botId]/file', params: { botId, path, edit: '1' } }),
                (e) => Alert.alert(t('The note was not made'), (e as Error).message),
              ),
          )
        },
      },
    ])
  const addFile = () =>
    chooseFiles(10, (picked) => {
      for (const file of picked) {
        void (async () => {
          try {
            const { body, name } = await file.read()
            await request('POST', `/api/bots/${encodeURIComponent(botId)}/upload?name=${encodeURIComponent(name)}`, body)
          } catch (e) {
            Alert.alert(t('{name} was not added', { name: file.name }), (e as Error).message)
          }
        })()
      }
    })
  return { newNote, addFile }
}

const styles = StyleSheet.create({
  icon: { width: 24, alignItems: 'center' },
  thumbnail: { width: 28, height: 28, marginHorizontal: -2, borderRadius: 6 },
  circle: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  noCircle: { borderWidth: 0 },
  bar: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  barButton: { height: 48, borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.14, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
  barRound: { width: 48 },
  barPill: { flexDirection: 'row', gap: 8, paddingHorizontal: 18 },
  barCount: { flex: 1, textAlign: 'center', fontSize: 14 },
  barText: { fontSize: 16, fontWeight: '600' },
  off: { opacity: 0.45 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 12, borderRadius: 12 },
  searchInput: { flex: 1, height: 40, fontSize: 16.5 },
  tag: { fontSize: 11.5, fontWeight: '600', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, overflow: 'hidden' },
})
