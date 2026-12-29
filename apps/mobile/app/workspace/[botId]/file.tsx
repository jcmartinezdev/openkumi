// One file of a bot's workspace, opened to read: Markdown drawn as in a conversation, other text as
// it is, pictures as pictures, tables as tables, a PDF as its pages (or the words the bot reads of
// it), sound and video in the phone's player, and a card for what the phone cannot show. Edit in the bar turns it into a field; Save writes it back. Above it,
// who changed it last (for the instructions and memory, which are recorded) or that it is a working
// file, whose changes are not. "edit" opens it ready to write, as a new note does. Share hands it
// to another app or to Files, and a picture can be saved to Photos.
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import { useBotId } from '@openkumi/client/bots'
import { sizeOf } from '@openkumi/client/attachments'
import { api, useChanges, useFiles, usePdfReading, useServerFile, useStore } from '@openkumi/client/store'
import { INSTRUCTIONS, authorOf, fileUrl, folderOf, isRecorded, kindOfFile, lastChange, nameOf, since } from '@openkumi/client/workspace'
import { locale, richText, t, tx } from '@openkumi/client/i18n'
import { Glyph } from '../../../src/icons'
import { FileLinks, Markdown } from '../../../src/Markdown'
import { canSave, isPhoto, saveToPhotos, share } from '../../../src/Save'
import { LocalView, MAX_ON_PHONE, PdfWords, PhoneCard, PhoneTable, ScanNote, useLocalCopy } from '../../../src/FilePreview'
import { ScreenTitle } from '../../../src/ScreenTitle'
import { Segments } from '../../../src/SettingsUi'
import { useTheme } from '../../../src/theme'
import { Toolbar } from '../../../src/Toolbar'
import { DRAWS_DOCUMENTS, MONO } from '../../../src/platform'

interface OpenFile {
  path: string
  content: string
  binary: boolean
  size: number
  /** When it last changed (a server before 0.0.15 does not say). */
  modified?: number
  /** Too large to be loaded as text (a server before 0.0.15 does not say). */
  large?: boolean
}

export default function FileScreen() {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { botId: given, path, edit } = useLocalSearchParams<{ botId: string; path: string; edit?: string }>()
  // Its id may change while this is open: the screen goes on with the bot.
  const botId = useBotId(given)
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  const version = useStore((s) => s.filesVersion[botId] ?? 0)
  // Above this the bot's instructions are cut off when they are loaded.
  const limit = useStore((s) => s.settings.instructionsLimit)
  const { entries } = useFiles(botId)
  const { data } = useChanges(botId)
  const picture = useServerFile(`${fileUrl(botId, path)}&download=1`)
  const [file, setFile] = useState<OpenFile | null>(null)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState(edit === '1')
  const [busy, setBusy] = useState(false)
  const [shape, setShape] = useState(1)
  /** Set once leaving is meant: after Discard, or once the file is deleted. */
  const [leaving, setLeaving] = useState(false)
  /** A PDF's pages, or the words the bot reads of it. */
  const [pdfShows, setPdfShows] = useState<'pages' | 'text'>('pages')
  const kind = kindOfFile(path)
  /** Shown as what it is (pages, a player), never as text to read or edit, whatever its bytes look like. */
  const previewed = kind === 'pdf' || kind === 'sound' || kind === 'video'
  const entry = entries?.find((e) => e.path === path)
  const tooLarge = !!file && file.size > MAX_ON_PHONE
  const pdf = usePdfReading(botId, path, kind === 'pdf')
  // Each PDF opens on its pages, and a scanned one has no words to show.
  useEffect(() => setPdfShows('pages'), [path])
  const showsText = kind === 'pdf' && (!DRAWS_DOCUMENTS || (pdfShows === 'text' && !pdf.reading?.scanned))
  const inView = previewed && !showsText
  const copy = useLocalCopy(botId, path, `${file?.modified ?? ''}:${file?.size ?? ''}`, kind, inView && !!file && !tooLarge)
  const dirty = editing && !!file && draft !== file.content
  const unsaved = useRef(false)
  unsaved.current = dirty

  // The file follows the bot's own edits, unless the owner is in the middle of changing it.
  useEffect(() => {
    if (unsaved.current) return
    let current = true
    // The screen can be given another file (a link opened while it shows): what it showed of the last one goes.
    setFile((f) => (f && f.path !== path ? null : f))
    api<OpenFile>('GET', fileUrl(botId, path)).then(
      (f) => current && (setFile(f), setDraft(f.content), setError('')),
      (e) => current && setError((e as Error).message),
    )
    return () => {
      current = false
    }
  }, [botId, path, version])

  usePreventRemove(dirty && !leaving, ({ repeat }) =>
    Alert.alert(t('Discard your changes?'), t('What you changed in {name} is not saved.', { name: nameOf(path) }), [
      { text: t('Keep editing'), style: 'cancel' },
      { text: t('Discard'), style: 'destructive', onPress: () => (setLeaving(true), repeat()) },
    ]),
  )
  useEffect(() => void (leaving && !dirty && router.back()), [leaving])

  if (!bot) return null
  const text = !!file && !file.binary && !previewed
  const last = isRecorded(path) ? lastChange(data?.changes ?? [], path) : undefined

  const save = async () => {
    setBusy(true)
    try {
      await api('PUT', fileUrl(bot.id, path), { content: draft })
      setFile((f) => f && { ...f, content: draft })
      setEditing(false)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    } catch (e) {
      Alert.alert(t('Not saved'), (e as Error).message)
    }
    setBusy(false)
  }
  const remove = () =>
    Alert.alert(tx('deleting a file', 'Delete {name}?', { name: nameOf(path) }), isRecorded(path) ? t('It can be brought back from its changes.') : t('Working files are not recorded, so it cannot be brought back.'), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Delete'),
        style: 'destructive',
        onPress: () => void api('DELETE', fileUrl(bot.id, path)).then(() => (setEditing(false), setLeaving(true)), (e) => Alert.alert(t('Not deleted'), (e as Error).message)),
      },
    ])
  const openLinked = (linked: string) => router.push({ pathname: '/workspace/[botId]/file', params: { botId: bot.id, path: linked } })
  // As it is on the computer, not as it is being edited here.
  const saveable = { path: `${fileUrl(bot.id, path)}&download=1`, name: nameOf(path) }
  const sharing = canSave && !!file && !editing

  const elsewhere = canSave
    ? t('Share it to open it in another app or save it to Files, or open it on the computer, in {name}’s workspace.', { name: bot.name })
    : t('It opens on the computer, in {name}’s workspace.', { name: bot.name })
  const pdfSwitch = kind === 'pdf' && DRAWS_DOCUMENTS && (
    <View style={styles.switch}>
      <Segments
        label={t('Pages or text')}
        value={showsText ? 'text' : 'pages'}
        options={[['pages', t('Pages')], ['text', t('Text')]]}
        onChange={setPdfShows}
        off={pdf.reading?.scanned ? ['text'] : []}
        offHint={t('This PDF has no words in it.')}
      />
    </View>
  )

  const meta = (
    <>
      {isRecorded(path) ? (
        <Pressable
          accessibilityRole={last ? 'button' : undefined}
          disabled={!last}
          onPress={() => last && router.push({ pathname: '/workspace/[botId]/change', params: { botId: bot.id, id: last.id, message: last.message, author: last.author, time: String(last.time) } })}
          style={[styles.meta, { backgroundColor: theme.bubble }]}
        >
          <Glyph name="history" size={16} color={theme.muted} weight={1.9} />
          <Text style={[styles.metaText, { color: theme.muted }]} numberOfLines={2}>
            {last
              ? richText('<b>{author}</b> changed this {when}', { b: (s) => <Text style={{ color: theme.text, fontWeight: '500' }}>{s}</Text>, author: authorOf(last, bot.name), when: since(last.time) })
              : entry
                ? t('Changed {when}', { when: since(entry.modified) })
                : ' '}
          </Text>
          {last && <Text style={[styles.metaAction, { color: theme.text }]}>{t('See change')}</Text>}
        </Pressable>
      ) : (
        <View style={[styles.meta, { backgroundColor: theme.bubble }]}>
          <Glyph name="file" size={16} color={theme.muted} weight={1.9} />
          <Text style={[styles.metaText, { color: theme.muted }]}>
            {t('Working file')}
            {entry ? ` · ${t('changed {when}', { when: since(entry.modified) })}` : ''}
            {file ? ` · ${sizeOf(file.size)}` : ''}
            {pdf.reading ? ` · ${t('{count, plural, one {# page} other {# pages}}', { count: pdf.reading.pages })}` : ''}. {t('Changes to working files are not recorded.')}
          </Text>
        </View>
      )}
    </>
  )

  return (
    <>
      <ScreenTitle title={nameOf(path)} subtitle={`${folderOf(path) || t('workspace')} · ${bot.name}`} buttons={(text ? 1 : 0) + (sharing ? 1 : 0) + 1} />
      <Toolbar placement="right">
        {sharing && <Toolbar.Button icon="square.and.arrow.up" accessibilityLabel={t('Share')} onPress={() => void share([saveable])}>{t('Share')}</Toolbar.Button>}
        {text &&
          (editing ? (
            <Toolbar.Button variant="done" disabled={busy} onPress={dirty ? save : () => setEditing(false)}>{dirty ? t('Save') : t('Done')}</Toolbar.Button>
          ) : (
            <Toolbar.Button onPress={() => setEditing(true)}>{t('Edit')}</Toolbar.Button>
          ))}
        <Toolbar.Menu icon="ellipsis" accessibilityLabel={t('More')}>
          <Toolbar.Label>{t('More')}</Toolbar.Label>
          {sharing && isPhoto(path) && (
            <Toolbar.MenuAction icon="square.and.arrow.down" onPress={() => void saveToPhotos([saveable])}>{t('Save to Photos')}</Toolbar.MenuAction>
          )}
          {isRecorded(path) && (
            <Toolbar.MenuAction icon="clock.arrow.circlepath" onPress={() => router.push({ pathname: '/workspace/[botId]/changes', params: { botId: bot.id } })}>
              {t('Changes')}
            </Toolbar.MenuAction>
          )}
          <Toolbar.MenuAction icon="trash" destructive onPress={remove}>{t('Delete file')}</Toolbar.MenuAction>
        </Toolbar.Menu>
      </Toolbar>

      {inView ? (
        <View style={{ flex: 1, backgroundColor: theme.bg }}>
          {meta}
          {kind === 'pdf' && pdf.reading?.scanned && <ScanNote pages={pdf.reading.pages} botName={bot.name} />}
          {pdfSwitch}
          {!file ? (
            error ? <Text style={[styles.note, { color: theme.err }]}>{error}</Text> : <ActivityIndicator style={{ marginTop: 40 }} color={theme.muted} />
          ) : tooLarge ? (
            <PhoneCard path={path} size={file.size} note={`${t('This file is too large to show on the phone.')} ${elsewhere}`} />
          ) : (
            <View style={styles.view}>
              <LocalView copy={copy} label={nameOf(path)} media={kind !== 'pdf'} />
            </View>
          )}
          <View style={{ height: Math.max(insets.bottom, 8) }} />
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1, backgroundColor: theme.bg }}
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 24 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
        >
          {meta}
          {path === INSTRUCTIONS && (
            <Text style={[styles.note, { color: theme.faint }]}>
              {t('{name}’s own instructions, read at the start of every conversation. It keeps this file up to date itself; you can edit it too.', { name: bot.name })}
              {draft.length > limit && <Text style={{ color: theme.err }}> {t('It is {length} characters long; only the first {limit} are read.', { length: draft.length.toLocaleString(locale()), limit: limit.toLocaleString(locale()) })}</Text>}
            </Text>
          )}

          {kind === 'pdf' && pdf.reading?.scanned && <ScanNote pages={pdf.reading.pages} botName={bot.name} />}
          {pdfSwitch}
          {kind === 'pdf' ? !pdf.reading?.scanned && (
            <PdfWords reading={pdf.reading} error={pdf.error} botName={bot.name} />
          ) : !file ? (
            error ? <Text style={[styles.note, { color: theme.err }]}>{error}</Text> : <ActivityIndicator style={{ marginTop: 40 }} color={theme.muted} />
          ) : file.binary ? (
            kind === 'picture' && picture ? (
              <Pressable accessibilityRole="imagebutton" accessibilityLabel={t('Open {name}', { name: nameOf(path) })} onPress={() => router.push({ pathname: '/picture', params: { path: `${fileUrl(bot.id, path)}&download=1`, name: nameOf(path) } })} style={styles.picture}>
                <Image source={picture} style={{ width: '100%', aspectRatio: shape, borderRadius: 12 }} resizeMode="contain" onLoad={(e) => e.nativeEvent.source.height && setShape(e.nativeEvent.source.width / e.nativeEvent.source.height)} />
              </Pressable>
            ) : (
              <PhoneCard path={path} size={file.size} note={`${(file.large ?? !(kind === 'other' || kind === 'text')) ? t('This file is too large to show on the phone.') : t('OpenKumi can’t show this kind of file on the phone yet.')} ${elsewhere}`} />
            )
          ) : editing ? (
            <TextInput
              accessibilityLabel={t('Contents of {name}', { name: nameOf(path) })}
              style={[styles.editor, { color: theme.text }, kind === 'text' || kind === 'table' ? styles.mono : null]}
              value={draft}
              onChangeText={setDraft}
              multiline
              autoFocus
              scrollEnabled={false}
              autoCapitalize="sentences"
              placeholder={t('Write here')}
              placeholderTextColor={theme.faint}
            />
          ) : kind === 'markdown' || kind === 'instructions' ? (
            <View style={styles.read}>
              <FileLinks.Provider value={openLinked}>
                <Markdown text={draft} />
              </FileLinks.Provider>
              {!draft.trim() && <Text style={{ color: theme.faint, fontSize: 15 }}>{t('This file is empty. Tap Edit to write something.')}</Text>}
            </View>
          ) : kind === 'table' ? (
            <PhoneTable text={draft} tabs={/\.tsv$/i.test(path)} />
          ) : (
            <Text selectable style={[styles.read, styles.mono, { color: theme.text }]}>{draft}</Text>
          )}
        </ScrollView>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  meta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12 },
  metaText: { flex: 1, fontSize: 13.5, lineHeight: 18 },
  metaAction: { fontSize: 13.5, fontWeight: '600' },
  note: { marginHorizontal: 20, marginTop: 12, fontSize: 13.5, lineHeight: 19 },
  read: { paddingHorizontal: 20, paddingTop: 12 },
  editor: { minHeight: 320, paddingHorizontal: 20, paddingTop: 14, fontSize: 16.5, lineHeight: 23, textAlignVertical: 'top' },
  mono: { fontFamily: MONO, fontSize: 13.5, lineHeight: 20 },
  picture: { margin: 16 },
  switch: { marginHorizontal: 16, marginTop: 10 },
  view: { flex: 1, marginTop: 10 },
})
