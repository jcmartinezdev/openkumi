// A video a bot puts on YouTube, as the phone shows it: on the card that asks the owner first, with
// the video itself to play (streamed from the bot's files once play is pressed, in the phone's own
// player), the rest of what goes with it behind Details, and what the owner can change before
// saying yes; and in the conversation as it goes up, which the computer does.
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { ActionSheetIOS, ActivityIndicator, type DimensionValue, Image, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, type TextInputInstance, View } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { WebView } from 'react-native-webview'
import type { Upload, VideoCard, VideoPrivacy } from '@openkumi/shared'
import { shortWhen } from '@openkumi/client/actionCards'
import { usePowerIcon } from '@openkumi/client/approvals'
import { api, serverFile, useServerFile, useStore } from '@openkumi/client/store'
import { fileUrl } from '@openkumi/client/workspace'
import { t, tx } from '@openkumi/client/i18n'
import { PRIVACY_ABOUT, PRIVACY_WORD, type VideoChanges, changedFrom, changesOf, chaptersOf, sentWords, timeLeft, upWords, uploadMark, videoFacts, videoLength, whenWords } from '@openkumi/client/youtube'
import { Glyph, type GlyphName, SuperpowerIcon } from './icons'
import { copy } from './Markdown'
import { Sheet } from './PageView'
import { Row, Section, Segments } from './SettingsUi'
import { type Theme, useAppearance } from './theme'

/** What the owner changed of a video on its card (shared with the computer, which reckons what changed the same way). */
export type VideoEdit = VideoChanges
export const editOf = changesOf
export { changedFrom }
/** The video as it would go up now: with the owner's changes in it. */
export const withEdit = (video: VideoCard, edit: VideoEdit | undefined): VideoCard =>
  edit ? { ...video, title: edit.title, description: edit.description, privacy: edit.privacy, publishAt: edit.publishAt ?? undefined } : video

/** A Short, or any video at least as tall as it is wide: shown upright. */
const isUpright = (video: VideoCard) => video.short || (!!video.width && !!video.height && video.height >= video.width)

const PRIVACY_GLYPH: Record<VideoPrivacy, GlyphName> = { public: 'globe', unlisted: 'link', private: 'lock' }
const PRIVACIES = (['public', 'unlisted', 'private'] as const).map((p) => [p, PRIVACY_WORD[p]] as const)
const WHEN = [
  ['now', t('Now')],
  ['later', t('Later')],
] as const

/** Who can see a video, from the sheet the phone slides up. One that goes public at a time is public then: another choice takes the time away. */
function choosePrivacy(video: VideoCard, chosen: (privacy: VideoPrivacy) => void) {
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title: t('Who can see it'),
      message: video.publishAt ? t('It goes public on {when}. Unlisted or Private take that time away.', { when: whenWords(video.publishAt) }) : undefined,
      options: [...PRIVACIES.map(([, word]) => word), t('Cancel')],
      cancelButtonIndex: PRIVACIES.length,
    },
    (i) => i < PRIVACIES.length && chosen(PRIVACIES[i][0]),
  )
}

/** A picture of the video: its own thumbnail from the bot's files, or the one YouTube has. None when YouTube picks one. */
function useCover(botId: string, video: VideoCard): { uri: string; headers?: Record<string, string> } | null {
  const path = video.thumbnail?.path
  const own = useServerFile(`${fileUrl(botId, path ?? '')}&download=1`)
  if (path) return own
  return video.thumbnail?.url ? { uri: video.thumbnail.url } : null
}

/** The video's picture, `width` wide and shaped as the video is, with its length on it; a blank with a video mark when it has none. */
function Cover({ botId, video, width, radius, theme, children }: { botId: string; video: VideoCard; width: DimensionValue; radius: number; theme: Theme; children?: ReactNode }) {
  const source = useCover(botId, video)
  const [gone, setGone] = useState(false)
  useEffect(() => setGone(false), [source?.uri])
  const length = videoLength(video.seconds)
  const shown = !!source && !gone
  return (
    <View style={{ width, aspectRatio: isUpright(video) ? 9 / 16 : 16 / 9, borderRadius: radius, overflow: 'hidden', backgroundColor: shown ? '#000000' : theme.bubble }}>
      {shown ? (
        <Image source={source} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setGone(true)} accessibilityIgnoresInvertColors />
      ) : (
        <View style={styles.middle}><Glyph name="video" size={22} color={theme.faint} weight={1.6} /></View>
      )}
      {children}
      {!!length && <Text style={styles.length}>{length}</Text>}
    </View>
  )
}

/**
 * The video, to play: its picture and length, with a play button on it. A tap plays it in the
 * phone's own player, in a sheet, streamed from the bot's files as it plays; one already on YouTube
 * opens there. `small` is the size of a line in the conversation.
 */
export function VideoPlayer({ botId, video, width, radius = 10, small, theme }: { botId: string; video: VideoCard; width: DimensionValue; radius?: number; small?: boolean; theme: Theme }) {
  const [playing, setPlaying] = useState(false)
  const onYouTube = !!video.id
  const playable = !!video.path
  const play = () => (onYouTube ? void Linking.openURL(`https://youtu.be/${video.id}`) : playable && setPlaying(true))
  const button = small ? 28 : isUpright(video) ? 46 : 54
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={onYouTube ? t('Watch {title} on YouTube', { title: video.title }) : t('Play {title}', { title: video.title })} disabled={!playable && !onYouTube} onPress={play}>
        <Cover botId={botId} video={video} width={width} radius={small ? 7 : radius} theme={theme}>
          {video.short && !small && (
            <View style={styles.kind}>
              <Glyph name="play" size={9} color="#ffffff" filled weight={0} />
              <Text style={styles.kindText}>Short</Text>
            </View>
          )}
          {(playable || onYouTube) && (
            <View style={styles.middle} pointerEvents="none">
              <View style={[styles.play, { width: button, height: button, borderRadius: button / 2 }]}>
                <Glyph name={onYouTube ? 'external' : 'play'} size={Math.round(button * 0.44)} color="#ffffff" filled={!onYouTube} weight={onYouTube ? 2 : 1.2} />
              </View>
            </View>
          )}
        </Cover>
      </Pressable>
      {playable && <PlayerSheet botId={botId} video={video} visible={playing} close={() => setPlaying(false)} theme={theme} />}
    </>
  )
}

/**
 * The video from the bot's files, in the phone's own player in a sheet. It streams from an address
 * the computer makes for that one file (the player cannot send the access code), so it starts at
 * once and can be skipped through, however large it is.
 */
function PlayerSheet({ botId, video, visible, close, theme }: { botId: string; video: VideoCard; visible: boolean; close: () => void; theme: Theme }) {
  const [address, setAddress] = useState<{ uri: string } | { error: string } | null>(null)
  useEffect(() => {
    if (!visible || !video.path) return
    let current = true
    setAddress(null)
    api<{ address: string }>('POST', `/api/bots/${encodeURIComponent(botId)}/media?path=${encodeURIComponent(video.path)}`)
      .then(async ({ address: at }) => current && setAddress({ uri: (await serverFile(at)).uri }))
      .catch((e: Error) => current && setAddress({ error: e.message }))
    return () => void (current = false)
  }, [visible, botId, video.path])
  return (
    <Sheet title={video.title} visible={visible} close={close}>
      {address && 'uri' in address ? (
        <WebView
          source={{ uri: address.uri }}
          accessibilityLabel={video.title}
          allowsInlineMediaPlayback
          allowsFullscreenVideo
          mediaPlaybackRequiresUserAction={false}
          allowsLinkPreview={false}
          setSupportMultipleWindows={false}
          style={{ flex: 1, backgroundColor: '#000000' }}
        />
      ) : (
        <View style={styles.fetching}>
          {address && 'error' in address ? (
            <Text style={{ color: theme.err, fontSize: 13.5, textAlign: 'center' }}>{address.error}</Text>
          ) : (
            <ActivityIndicator color={theme.muted} />
          )}
        </View>
      )}
    </Sheet>
  )
}

/** Who can see it, in a chip: for a video going up (`pick`), a tap picks it again. */
function PrivacyChip({ video, pick, busy, theme, scale }: { video: VideoCard; pick?: (privacy: VideoPrivacy) => void; busy?: boolean; theme: Theme; scale: number }) {
  const word = PRIVACY_WORD[video.privacy]
  const body = (
    <>
      <Glyph name={PRIVACY_GLYPH[video.privacy]} size={12} color={theme.muted} />
      <Text style={{ color: theme.text, fontSize: 13 * scale }}>{word}</Text>
      {pick && <Glyph name="down" size={11} color={theme.muted} weight={2.2} />}
    </>
  )
  if (!pick) return <View style={[styles.chip, { backgroundColor: theme.bubble }]}>{body}</View>
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('Who can see it: {privacy}', { privacy: word })}
      accessibilityHint={t('Picks who can see it')}
      accessibilityState={{ disabled: !!busy }}
      disabled={busy}
      hitSlop={6}
      onPress={() => choosePrivacy(video, pick)}
      style={({ pressed }) => [styles.chip, { backgroundColor: pressed ? theme.border : theme.bubble, opacity: busy ? 0.5 : 1 }]}
    >
      {body}
    </Pressable>
  )
}

/** The lines of a card under its video: what changes of one already on YouTube. */
function Changes({ lines, theme, scale }: { lines: { label: string; value: string }[]; theme: Theme; scale: number }) {
  return (
    <View style={[styles.fields, { borderTopColor: theme.border }]}>
      {lines.map((line, i) => (
        <View key={i} style={styles.field}>
          <Text style={{ width: 92, color: theme.muted, fontSize: 13 * scale }}>{line.label}</Text>
          <Text selectable style={{ flex: 1, color: theme.text, fontSize: 13 * scale }}>{line.value}</Text>
        </View>
      ))}
    </View>
  )
}

/**
 * A video on the card that asks about it: the video to play first, then its title, the channel, who
 * can see it (a tap picks it again, for one going up: `pick`) and when it goes public. A Short or any
 * upright video stands beside its words; a wide one is on top of them. The rest of what goes with it
 * is behind Details, so the card stays short; a change to one on YouTube says what changes (`lines`).
 */
export function VideoView({ botId, video, lines, pick, busy, theme, scale }: { botId: string; video: VideoCard; lines?: { label: string; value: string }[]; pick?: (privacy: VideoPrivacy) => void; busy?: boolean; theme: Theme; scale: number }) {
  const [details, setDetails] = useState(false)
  const upright = isUpright(video)
  const chapters = chaptersOf(video.description).length
  const inside = [video.description && t('description'), chapters > 0 && t('{count} chapters', { count: chapters }), video.captions && t('captions'), video.tags.length > 0 && t('tags')].filter(Boolean).join(', ')
  // What Details holds, where there is room to say it.
  const more = upright || !inside ? t('Details') : inside[0].toUpperCase() + inside.slice(1)
  const title = <Text selectable style={{ color: theme.text, fontSize: 15.5 * scale, lineHeight: 20 * scale, fontWeight: '600' }} numberOfLines={upright ? 5 : 2}>{video.title}</Text>
  const when = !!video.publishAt && (
    <View style={[styles.chip, { backgroundColor: theme.bubble }]}>
      <Glyph name="calendar" size={12} color={theme.muted} />
      <Text style={{ color: theme.text, fontSize: 13 * scale }}>{t('{when}, private until then', { when: whenWords(video.publishAt) })}</Text>
    </View>
  )
  const open = (
    <Pressable accessibilityRole="button" accessibilityHint={t('Shows the description and everything that goes up with the video')} hitSlop={8} style={styles.more} onPress={() => setDetails(true)}>
      <Text style={{ color: theme.muted, fontSize: 14 * scale, fontWeight: '500' }} numberOfLines={1}>{more}</Text>
      <Glyph name="chevron" size={12} color={theme.muted} />
    </Pressable>
  )
  return (
    <View>
      {upright ? (
        <View style={styles.upright}>
          <VideoPlayer botId={botId} video={video} width={148} theme={theme} />
          <View style={{ flex: 1, gap: 7 }}>
            {title}
            <Text style={{ color: theme.muted, fontSize: 13.5 * scale }} numberOfLines={1}>{video.channel}</Text>
            <View style={styles.chips}>
              <PrivacyChip video={video} pick={pick} busy={busy} theme={theme} scale={scale} />
              {when}
            </View>
            {open}
          </View>
        </View>
      ) : (
        <>
          <VideoPlayer botId={botId} video={video} width="100%" radius={0} theme={theme} />
          <View style={styles.wide}>
            {title}
            <View style={styles.chips}>
              <Text style={{ color: theme.muted, fontSize: 13.5 * scale, fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>{video.channel}</Text>
              <PrivacyChip video={video} pick={pick} busy={busy} theme={theme} scale={scale} />
              {when}
            </View>
            {!!video.description && <Text style={{ color: theme.muted, fontSize: 13.5 * scale, lineHeight: 19 * scale }} numberOfLines={2}>{video.description}</Text>}
            {open}
          </View>
        </>
      )}
      {!!lines?.length && <Changes lines={lines} theme={theme} scale={scale} />}
      <Details botId={botId} video={video} visible={details} close={() => setDetails(false)} theme={theme} scale={scale} />
    </View>
  )
}

/** All that goes up with a video, in a sheet: its title, who sees it, its description and chapters, and the facts YouTube is given with it. */
function Details({ botId, video, visible, close, theme, scale }: { botId: string; video: VideoCard; visible: boolean; close: () => void; theme: Theme; scale: number }) {
  const thumb = useCover(botId, video)
  const chapters = chaptersOf(video.description)
  const upright = isUpright(video)
  return (
    <Sheet title={t('Details')} visible={visible} close={close}>
      <ScrollView contentContainerStyle={styles.details}>
        <View style={{ gap: 4 }}>
          <Text selectable style={{ color: theme.text, fontSize: 17 * scale, lineHeight: 23 * scale, fontWeight: '600' }}>{video.title}</Text>
          <Text style={{ color: theme.muted, fontSize: 13.5 * scale }}>
            {video.channel} · {video.publishAt ? t('Private until {when}, then public', { when: whenWords(video.publishAt) }) : PRIVACY_WORD[video.privacy]}
          </Text>
        </View>
        {!!video.description && <Text selectable style={{ color: theme.text, fontSize: 15 * scale, lineHeight: 21 * scale }}>{video.description}</Text>}
        {chapters.length > 0 && (
          <View style={{ gap: 8 }}>
            <Text style={[styles.eyebrow, { color: theme.faint }]}>{t('{count} chapters', { count: chapters.length })}</Text>
            <View style={styles.chips}>
              {chapters.map((c) => (
                <View key={c.at} style={[styles.chip, { backgroundColor: theme.bubble }]}>
                  <Text style={{ color: theme.text, fontSize: 13 * scale, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{c.time}</Text>
                  <Text style={{ color: theme.muted, fontSize: 13 * scale, flexShrink: 1 }} numberOfLines={1}>{c.title}</Text>
                </View>
              ))}
            </View>
          </View>
        )}
        <View style={[styles.facts, { backgroundColor: theme.card, borderColor: theme.border }]}>
          {videoFacts(video).map((fact, i) => (
            <View key={fact.label} style={[styles.fact, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }]}>
              <Text style={{ width: 112, color: theme.muted, fontSize: 14 * scale }}>{fact.label}</Text>
              <View style={{ flex: 1, gap: 6 }}>
                {fact.thumbnail && thumb && <Image source={thumb} style={{ width: upright ? 54 : 112, aspectRatio: upright ? 9 / 16 : 16 / 9, borderRadius: 6, backgroundColor: theme.bubble }} resizeMode="cover" accessibilityIgnoresInvertColors />}
                <Text selectable style={{ color: theme.text, fontSize: 14 * scale }}>{fact.value}</Text>
              </View>
            </View>
          ))}
        </View>
        {video.short && !!video.path && !!video.thumbnail?.path && (
          <Text style={{ color: theme.faint, fontSize: 13 * scale, lineHeight: 18 * scale }}>{t('YouTube takes a Short’s thumbnail once it has processed it, which is done by itself.')}</Text>
        )}
      </ScrollView>
    </Sheet>
  )
}

/** The time a video is first put to go public at: the next whole hour, a day from now. */
const tomorrow = () => Math.ceil((Date.now() + 86_400_000) / 3_600_000) * 3_600_000

/**
 * A video as its owner changes it before it goes up, full screen: its title and description, who can
 * see it, and when it goes public. One that goes public later is public then, and private until.
 */
export function VideoEditor({ edit, set, theme, scale }: { edit: VideoEdit; set: (edit: VideoEdit) => void; theme: Theme; scale: number }) {
  const appearance = useAppearance()
  const text = useRef<TextInputInstance>(null)
  // The time it was put to go public at, to go back to after Now and Later again.
  const lastTime = useRef(edit.publishAt)
  if (edit.publishAt !== null) lastTime.current = edit.publishAt
  const later = edit.publishAt !== null
  const chapters = chaptersOf(edit.description).length
  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.group }} contentContainerStyle={styles.editPage} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets>
      <Section title={t('Title')}>
        <TextInput
          accessibilityLabel={t('Title')}
          value={edit.title}
          // One line, however long: a line break typed or pasted in is a space.
          onChangeText={(title) => set({ ...edit, title: title.replace(/\s*\n\s*/g, ' ') })}
          maxLength={100}
          multiline
          scrollEnabled={false}
          submitBehavior="submit"
          returnKeyType="next"
          onSubmitEditing={() => text.current?.focus()}
          placeholder={t('Title')}
          placeholderTextColor={theme.faint}
          style={[styles.input, { color: theme.text, fontSize: 16 * scale, lineHeight: 22 * scale, fontWeight: '600' }]}
        />
      </Section>
      <Section title={t('Description')} footer={chapters ? t('{count} chapters, from the lines that start with a time.', { count: chapters }) : undefined}>
        <TextInput
          ref={text}
          accessibilityLabel={t('Description')}
          value={edit.description}
          onChangeText={(description) => set({ ...edit, description })}
          multiline
          scrollEnabled={false}
          placeholder={t('Description')}
          placeholderTextColor={theme.faint}
          autoCapitalize="sentences"
          style={[styles.input, { minHeight: 180, color: theme.text, fontSize: 15 * scale, lineHeight: 21 * scale }]}
        />
      </Section>
      <Section title={t('Who can see it')} footer={later ? t('Private until {when}, then public.', { when: whenWords(edit.publishAt!) }) : PRIVACY_ABOUT[edit.privacy]}>
        <View style={styles.segmentsRow}>
          <Segments label={t('Who can see it')} value={edit.privacy} options={PRIVACIES} off={later ? ['unlisted', 'private'] : undefined} offHint={t('A video that goes public later is public then')} onChange={(privacy) => set({ ...edit, privacy })} />
        </View>
      </Section>
      <Section title={t('When')} footer={later ? undefined : t('It goes up once you say yes.')}>
        <View style={styles.segmentsRow}>
          <Segments
            label={t('When it goes public')}
            value={later ? 'later' : 'now'}
            options={WHEN}
            onChange={(when) => set(when === 'now' ? { ...edit, publishAt: null } : { ...edit, privacy: 'public', publishAt: lastTime.current ?? tomorrow() })}
          />
        </View>
        {later && (
          <Row label={t('Goes public')}>
            <DateTimePicker
              accessibilityLabel={t('When it goes public')}
              value={new Date(edit.publishAt!)}
              mode="datetime"
              display="compact"
              minimumDate={new Date(Date.now() + 5 * 60_000)}
              themeVariant={appearance}
              onValueChange={(_, d) => set({ ...edit, publishAt: d.getTime() })}
            />
          </Row>
        )}
      </Section>
    </ScrollView>
  )
}

/** A video as an answered card shows it: its picture (a tap plays it, or opens it on YouTube), its title, and who can see it on which channel. */
export function VideoLine({ botId, video, theme, scale }: { botId: string; video: VideoCard; theme: Theme; scale: number }) {
  return (
    <View style={styles.line}>
      <VideoPlayer botId={botId} video={video} width={isUpright(video) ? 54 : 112} small theme={theme} />
      <View style={{ flex: 1, gap: 3 }}>
        <Text selectable style={{ color: theme.text, fontSize: 14.5 * scale, lineHeight: 19 * scale, fontWeight: '600' }} numberOfLines={3}>{video.title}</Text>
        <Text style={{ color: theme.muted, fontSize: 12.5 * scale, lineHeight: 17 * scale }}>
          {video.publishAt ? t('Private until {when}, then public', { when: whenWords(video.publishAt) }) : PRIVACY_WORD[video.privacy]} · {video.channel}
        </Text>
      </View>
    </View>
  )
}

// ---- going up

/** How fast an upload goes, from when this phone first saw it going, for the time left. */
function useTimeLeft(item: number, sent: number, size: number, going: boolean): string {
  const first = useRef<{ at: number; sent: number } | null>(null)
  const [, tick] = useState(0)
  useEffect(() => {
    if (!going) return void (first.current = null)
    if (!first.current) first.current = { at: Date.now(), sent }
  }, [going, sent])
  useEffect(() => {
    if (!going) return
    const timer = setInterval(() => tick((n) => n + 1), 2000)
    return () => clearInterval(timer)
  }, [going, item])
  return going && first.current ? timeLeft(first.current, { at: Date.now(), sent }, size) : ''
}

/** The mark of how far an upload got, by its state; one still under way turns instead. */
const MARK_GLYPH: Partial<Record<Upload['state'], GlyphName>> = { done: 'check', scheduled: 'calendar', stopped: 'x', failed: 'warn', waiting: 'clock' }

/** A small button of an upload's card. */
function SmallButton({ label, glyph, onPress, disabled, raised, theme }: { label: string; glyph?: GlyphName; onPress: () => void; disabled?: boolean; raised?: boolean; theme: Theme }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.small, { borderColor: theme.border, backgroundColor: raised ? theme.raised : 'transparent', opacity: disabled ? 0.4 : pressed ? 0.6 : 1 }]}
    >
      {glyph && <Glyph name={glyph} size={12} color={theme.text} />}
      <Text style={{ color: theme.text, fontSize: 13, fontWeight: '500' }} numberOfLines={1}>{label}</Text>
    </Pressable>
  )
}

/**
 * A video going up to YouTube, in the conversation: its picture (a tap plays it) and title, and how
 * far it got: the bytes sent, live, as the computer sends them; YouTube processing it; up, with its
 * address; waiting for YouTube; failed or stopped. One still going, or waiting, can be stopped.
 */
export function UploadCard({ id, at, upload, botId, theme, scale }: { id: number; at: number; upload: Upload; botId: string; theme: Theme; scale: number }) {
  const live = useStore((s) => s.uploads[id])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const icon = usePowerIcon(upload.power)
  const { video } = upload
  const going = upload.state === 'uploading'
  const sent = going ? Math.max(live?.sent ?? 0, upload.sent) : upload.sent
  const left = useTimeLeft(id, sent, upload.size, going)
  const mark = uploadMark(upload)
  const [color, backgroundColor] = {
    running: [theme.runText, theme.runTint],
    later: [theme.freshText, theme.freshTint],
    allowed: [theme.okText, theme.okTint],
    declined: [theme.muted, theme.bubble],
    failed: [theme.err, theme.errTint],
  }[mark.tone]
  const glyph = MARK_GLYPH[upload.state]
  const stop = () => {
    setBusy(true)
    setError('')
    api('POST', `/api/bots/${encodeURIComponent(botId)}/uploads/${encodeURIComponent(upload.id)}/stop`).catch((e: Error) => (setError(e.message), setBusy(false)))
  }
  const copyLink = () => upload.url && void copy(upload.url).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))
  const scheduled = upload.state === 'scheduled'
  const words = { color: theme.muted, fontSize: 13 * scale, lineHeight: 18 * scale }
  const line = (key: string, sign: ReactNode, text: string, tint = theme.muted) => (
    <View key={key} style={styles.sub}>
      <View style={{ paddingTop: 2 * scale }}>{sign}</View>
      <Text style={[words, { flex: 1, color: tint }]}>{text}</Text>
    </View>
  )
  const percent = Math.min(100, (sent / Math.max(1, upload.size)) * 100)
  return (
    <View accessibilityLabel={`${upload.powerName}: ${mark.word}, ${video.title}`} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <View style={[styles.head, { backgroundColor: theme.side, borderBottomColor: theme.border }]}>
        <SuperpowerIcon power={{ icon, name: upload.powerName }} size={20} />
        <Text style={{ flexShrink: 1, color: theme.text, fontSize: 13.5 * scale, fontWeight: '600' }} numberOfLines={1}>{upload.powerName}</Text>
        <View style={{ flex: 1 }} />
        <View style={[styles.pill, { backgroundColor }]}>
          {glyph ? <Glyph name={glyph} size={12} color={color} weight={2.2} /> : <ActivityIndicator size="small" color={color} style={styles.turning} />}
          <Text style={{ flexShrink: 1, color, fontSize: 12.5, fontWeight: '600' }} numberOfLines={1}>{mark.word}</Text>
        </View>
        <Text style={{ color: theme.faint, fontSize: 12, fontVariant: ['tabular-nums'] }}>{shortWhen(at)}</Text>
      </View>
      <View style={[styles.body, { opacity: upload.state === 'stopped' ? 0.62 : 1 }]}>
        <VideoPlayer botId={botId} video={video} width={isUpright(video) ? 54 : 112} small theme={theme} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text selectable style={{ color: theme.text, fontSize: 14.5 * scale, lineHeight: 19 * scale, fontWeight: '600' }} numberOfLines={3}>{video.title}</Text>
          {going && (
            <View style={{ gap: 4 }}>
              <View accessibilityRole="progressbar" accessibilityLabel={tx('how much of an upload has been sent', 'Sent')} accessibilityValue={{ min: 0, max: 100, now: Math.round(percent) }} style={[styles.bar, { backgroundColor: theme.bubble }]}>
                <View style={{ width: `${percent}%`, height: '100%', borderRadius: 3, backgroundColor: theme.run }} />
              </View>
              <View style={styles.barText}>
                <Text style={{ color: theme.muted, fontSize: 12 * scale, fontVariant: ['tabular-nums'] }}>{sentWords(sent, upload.size)}</Text>
                <Text style={{ flexShrink: 1, color: theme.muted, fontSize: 12 * scale, textAlign: 'right' }} numberOfLines={1}>{left}</Text>
              </View>
            </View>
          )}
          {upload.state === 'processing' && (
            <View style={{ gap: 3 }}>
              {line('up', <Glyph name="check" size={13} color={theme.okText} weight={2.2} />, t('Uploaded'), theme.okText)}
              {(upload.steps ?? []).map((s) =>
                line(s.name, <Glyph name={s.ok ? 'check' : 'info'} size={13} color={s.ok ? theme.okText : theme.muted} weight={s.ok ? 2.2 : 1.8} />, s.ok || !s.note ? s.name : `${s.name}: ${s.note}`, s.ok ? theme.okText : theme.muted),
              )}
              {line('now', <ActivityIndicator size="small" color={theme.muted} style={styles.turning} />, t('YouTube is making it ready to watch.'))}
            </View>
          )}
          {(upload.state === 'done' || scheduled) && (
            <>
              {line('who', <Glyph name={scheduled || video.privacy === 'private' ? 'lock' : PRIVACY_GLYPH[video.privacy]} size={12} color={theme.muted} />, upWords(upload))}
              {(upload.steps ?? []).filter((s) => !s.ok).map((s) => line(s.name, <Glyph name="info" size={12} color={theme.muted} />, s.note ? `${s.name}: ${s.note}` : s.name))}
              {!!upload.note && line('note', <Glyph name="info" size={12} color={theme.muted} />, upload.note)}
              {!!upload.url && (
                <View style={styles.actions}>
                  <SmallButton
                    label={scheduled ? t('Open in YouTube Studio') : t('Open on YouTube')}
                    glyph="external"
                    raised
                    theme={theme}
                    onPress={() => void Linking.openURL(scheduled && upload.videoId ? `https://studio.youtube.com/video/${upload.videoId}/edit` : upload.url!)}
                  />
                  <SmallButton label={copied ? t('Copied') : t('Copy link')} glyph={copied ? 'check' : 'copy'} theme={theme} onPress={copyLink} />
                </View>
              )}
            </>
          )}
          {upload.state === 'waiting' && <Text style={words}>{upload.note}{upload.until ? ` ${t('It goes up by itself after {when}.', { when: whenWords(upload.until) })}` : ''}</Text>}
          {upload.state === 'failed' && <Text style={[words, { color: theme.err }]}>{upload.note || t('It could not be uploaded.')}</Text>}
          {upload.state === 'stopped' && <Text style={words}>{upload.note || t('You stopped it. Nothing of it is on YouTube.')}</Text>}
          {!!error && <Text style={[words, { color: theme.err }]}>{error}</Text>}
        </View>
      </View>
      {(going || upload.state === 'waiting') && (
        <View style={[styles.foot, { borderTopColor: theme.border }]}>
          {/* The computer sends it, not the phone. */}
          <Text style={{ flex: 1, color: theme.faint, fontSize: 12.5 * scale, lineHeight: 17 * scale }}>{going ? t('Uploading from your computer.') : t('Nothing of it is on YouTube yet.')}</Text>
          <SmallButton label={going ? t('Stop') : t('Don’t upload')} disabled={busy} theme={theme} onPress={stop} />
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  middle: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  play: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.35)' },
  length: { position: 'absolute', right: 5, bottom: 5, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, overflow: 'hidden', backgroundColor: 'rgba(0,0,0,0.72)', color: '#ffffff', fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  kind: { position: 'absolute', left: 6, top: 6, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5, backgroundColor: 'rgba(0,0,0,0.6)' },
  kindText: { color: '#ffffff', fontSize: 11, fontWeight: '600' },
  fetching: { alignItems: 'center', gap: 10, marginTop: 40, paddingHorizontal: 24 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 26, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 13, maxWidth: '100%' },
  more: { flexDirection: 'row', alignItems: 'center', gap: 3, alignSelf: 'flex-start', marginTop: 1 },
  upright: { flexDirection: 'row', gap: 12, padding: 10 },
  wide: { gap: 6, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12 },
  fields: { gap: 5, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  field: { flexDirection: 'row', gap: 12 },
  details: { gap: 18, padding: 18, paddingBottom: 48 },
  eyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 0.5, textTransform: 'uppercase' },
  facts: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, overflow: 'hidden' },
  fact: { flexDirection: 'row', gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  editPage: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 48, gap: 28 },
  input: { paddingHorizontal: 16, paddingTop: 13, paddingBottom: 13, textAlignVertical: 'top' },
  segmentsRow: { paddingHorizontal: 12, paddingVertical: 10 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 14, paddingTop: 12 },
  card: { marginVertical: 4, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12, paddingRight: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  pill: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 4, height: 24, paddingLeft: 7, paddingRight: 9, borderRadius: 12 },
  turning: { width: 12, height: 12, transform: [{ scale: 0.6 }] },
  body: { flexDirection: 'row', alignItems: 'flex-start', gap: 11, paddingHorizontal: 12, paddingVertical: 11 },
  bar: { height: 6, marginTop: 2, borderRadius: 3, overflow: 'hidden' },
  barText: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  sub: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  small: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 30, paddingHorizontal: 11, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 9, borderTopWidth: StyleSheet.hairlineWidth },
})
