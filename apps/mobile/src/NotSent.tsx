// Messages that were sent from this phone and are not on the computer yet (@openkumi/client/outbox),
// as a chat, a channel and the list of bots show them. In a chat each stands in its place, drawn as an
// outline that fills in once it has gone, and one line under the last says what happens next. It is
// not what waits for the bot (the chat's Waiting card): that is on the computer already.
import { type ReactNode, useState } from 'react'
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import { kindOf } from '@openkumi/client/attachments'
import { useBotOrder } from '@openkumi/client/bots'
import { MARK_KEYS, type Mark, type Shown, deleteKept, moveTo, tryAgain, useStranded } from '@openkumi/client/outbox'
import { t } from '@openkumi/client/i18n'
import { Glyph } from './icons'
import { Markdown, copy } from './Markdown'
import { BotHead } from './Mascot'
import { type Theme, useTheme } from './theme'

/** What is said under one that is not sent yet, by what it waits for. `name` is the bot's; missing in a channel. */
function wordsFor({ standing, file, message }: Shown, name: string | undefined, then: string | undefined): string {
  if (standing === 'sending') {
    if (!file || file.of < 2) return file ? (message.files.every((f) => f.type.startsWith('image/')) ? t('Sending the photo…') : t('Sending the file…')) : t('Sending…')
    return t('Sending {at} of {of}…', { at: file.at, of: file.of })
  }
  if (standing === 'model') return t('Not sent yet. Goes once {name} can answer again.', { name: name ?? '' })
  if (standing === 'full') return t('Not sent yet. {name} has ten messages to read first.', { name: name ?? '' })
  const words = t('Not sent yet. Goes once OpenKumi is open and can reach your computer.')
  return then ? `${words} ${then}` : words
}

interface Under {
  place: string
  shown: Shown
  /** The ones it stands among: only the last of those that wait for the same says so. */
  among: Shown[]
  /** The bot's name. Missing in a channel. */
  name?: string
  /** In a channel: what its going sets off. */
  then?: string
  /** Why the computer said no, when that can be said better than in its own words. */
  why?: string
  /** Takes it back into the composer. Missing where there is none. */
  change?: () => void
}

/** What is under a message that is not sent: how it stands, and what its owner can do. Nothing under one that is just on its way. */
export function UnderKept({ place, shown, among, name, then, why, change }: Under) {
  const theme = useTheme()
  const { message, standing } = shown
  if (standing === 'going') return null
  const refused = standing === 'refused'
  const last = among.filter((s) => s.standing === standing).at(-1) === shown
  const link = (label: string, onPress: () => void, strong = false) => (
    <Pressable accessibilityRole="button" hitSlop={9} onPress={onPress}>
      <Text style={{ color: strong ? theme.freshText : theme.muted, fontSize: 13, fontWeight: strong ? '600' : '500' }}>{label}</Text>
    </Pressable>
  )
  return (
    <View style={[styles.under, name === undefined && styles.underPost]}>
      {(refused || last) && (
        <View style={styles.line} accessible accessibilityLiveRegion="polite">
          {standing === 'sending' && <ActivityIndicator size="small" color={theme.faint} style={styles.spinner} />}
          <Text style={[styles.words, { color: refused ? theme.err : theme.faint, textAlign: name === undefined ? 'left' : 'right' }]}>
            {refused ? t('Couldn’t be sent: {reason}', { reason: why ?? message.refused!.reason }) : wordsFor(shown, name, then)}
          </Text>
        </View>
      )}
      {standing !== 'sending' && !shown.changing && (
        <View style={styles.links}>
          {refused && link(t('Try again'), () => tryAgain(place, message.id), true)}
          {change ? link(t('Change'), change) : !!message.text && <CopyWords text={message.text} />}
          {link(t('Delete'), () => deleteKept(place, message.id))}
        </View>
      )}
    </View>
  )
}

function CopyWords({ text }: { text: string }) {
  const theme = useTheme()
  const [copied, setCopied] = useState(false)
  return (
    <Pressable accessibilityRole="button" hitSlop={9} onPress={() => copy(text).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}>
      <Text style={{ color: theme.muted, fontSize: 13, fontWeight: '500' }}>{copied ? t('Copied') : t('Copy')}</Text>
    </Pressable>
  )
}

/** The edge of what is not sent, and how much fainter it is while it is being changed. One just on its way is as it will be. */
const edgeOf = ({ standing }: Shown, theme: Theme) => (standing === 'going' ? 'transparent' : standing === 'refused' ? theme.err : theme.faint)

/** The photos and files of a message that is not sent, from the phone's own copies. */
export function KeptFiles({ shown, side = 'end' }: { shown: Shown; side?: 'start' | 'end' }) {
  const theme = useTheme()
  const { files } = shown.message
  if (!files.length) return null
  const edge = { borderColor: shown.standing === 'going' ? theme.border : edgeOf(shown, theme) }
  return (
    <View style={[styles.files, { justifyContent: `flex-${side}` }]}>
      {files.map((f) =>
        f.preview ? (
          <View key={f.id} accessible accessibilityRole="image" accessibilityLabel={f.name} style={[styles.photo, edge]}>
            <Image source={{ uri: f.preview }} style={[StyleSheet.absoluteFill, shown.standing !== 'going' && { opacity: 0.55 }]} resizeMode="cover" />
          </View>
        ) : (
          <View key={f.id} style={[styles.file, edge]}>
            <Text style={{ color: theme.text, fontSize: 14, fontWeight: '500' }} numberOfLines={1}>{f.name}</Text>
            <Text style={{ color: theme.muted, fontSize: 12 }}>{kindOf(f.name, f.type)}</Text>
          </View>
        ),
      )}
    </View>
  )
}

/** In a channel: the words of a post that is not sent, in their outline. */
export function KeptWords({ shown, children }: { shown: Shown; children: ReactNode }) {
  const theme = useTheme()
  if (shown.standing === 'going') return <>{children}</>
  return <View style={[styles.post, { borderColor: edgeOf(shown, theme) }, shown.changing && styles.changing]}>{children}</View>
}

/** The messages to a bot that are not sent, in the order they were written, at the end of its chat. */
export function KeptMessages({ place, list, name, change }: { place: string; list: Shown[]; name: string; /** Missing once the bot is gone. */ change?: (id: string) => void }) {
  const theme = useTheme()
  return list.map((shown) => (
    <View key={shown.message.id} style={styles.said}>
      <View style={[styles.saidWhat, shown.changing && styles.changing]}>
        <KeptFiles shown={shown} />
        {!!shown.message.text && (
          <View style={[styles.bubble, { borderColor: edgeOf(shown, theme) }, shown.standing === 'going' && { backgroundColor: theme.bubble }]}>
            <Markdown text={shown.message.text} own />
          </View>
        )}
      </View>
      <UnderKept place={place} shown={shown} among={list} name={name} change={change && (() => change(shown.message.id))} />
    </View>
  ))
}

/** At the top of the composer while a message that is not sent is changed in it, with the way out that leaves it as it was. */
export function ChangingHead({ leave }: { leave: () => void }) {
  const theme = useTheme()
  return (
    <View style={[styles.head, { borderBottomColor: theme.border }]}>
      <Glyph name="pencil" size={13} color={theme.muted} weight={2} />
      <Text style={{ flex: 1, color: theme.muted, fontSize: 13, fontWeight: '600' }} numberOfLines={1}>{t('Changing a message not sent yet')}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Leave it as it was')} hitSlop={10} onPress={leave}>
        <Glyph name="x" size={13} color={theme.muted} weight={2} />
      </Pressable>
    </View>
  )
}

// ---- the list of bots

/** In a bot's or a channel's row: how many messages to it wait on this phone, and how many the computer said no to. */
export function NotSentSign({ mark, most }: { mark: Mark | undefined; /** How much the phone's text size may enlarge it. */ most: number }) {
  const theme = useTheme()
  if (!mark) return null
  return MARK_KEYS.map((key) => {
    const color = key === 'refused' ? theme.err : theme.muted
    return (
      mark[key] > 0 && (
        <View key={key} style={styles.sign}>
          <Glyph name={key === 'refused' ? 'warn' : 'phone'} size={15} color={color} weight={2} />
          <Text maxFontSizeMultiplier={most} style={[styles.count, { color }]}>{mark[key]}</Text>
        </View>
      )
    )
  })
}

/** What unpairing the phone takes along, when messages wait on it: nothing when none do. */
export const goesToo = (count: number): string => (count ? t('{count, plural, one {A message that is not sent yet goes with it.} other {# messages that are not sent yet go with it.}}', { count }) : '')

/** A row read out, with what of it is not sent. */
export const withNotSent = (mark: Mark | undefined, row: string): string => {
  if (!mark) return row
  return [
    row,
    mark.waiting > 0 && t('{count, plural, one {# message not sent yet} other {# messages not sent yet}}', { count: mark.waiting }),
    mark.refused > 0 && t('{count, plural, one {# message couldn’t be sent} other {# messages couldn’t be sent}}', { count: mark.refused }),
  ]
    .filter(Boolean)
    .join(', ')
}

/**
 * Over the list: a message whose bot was deleted, or whose channel is no longer its writer's to see,
 * before it could go. It can go to another bot, whose composer it is put into to look over first.
 * One at a time, until none is left.
 */
export function StrandedCard() {
  const theme = useTheme()
  const router = useRouter()
  const stranded = useStranded()
  const { bots } = useBotOrder()
  const [choosing, setChoosing] = useState('')
  const [one] = stranded
  if (!one) return null
  const { place, name, channel, message } = one
  const photos = message.files.length
  return (
    <View style={[styles.card, { borderColor: theme.err }]}>
      <View style={styles.cardHead}>
        <Glyph name="warn" size={16} color={theme.err} weight={2} />
        <Text style={{ flex: 1, color: theme.err, fontSize: 14, fontWeight: '600' }}>{t('Couldn’t be sent')}</Text>
        {stranded.length > 1 && <Text style={{ color: theme.faint, fontSize: 13 }}>{t('1 of {count}', { count: stranded.length })}</Text>}
      </View>
      <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 19 }}>
        {channel ? t('You are no longer in #{name}, so this has nowhere to go.', { name }) : t('{name} was deleted, so this has nowhere to go.', { name })}
      </Text>
      {!!message.text && <Text style={{ color: theme.text, fontSize: 15, lineHeight: 20 }} numberOfLines={4}>{message.text}</Text>}
      {photos > 0 && <Text style={{ color: theme.faint, fontSize: 13 }} numberOfLines={1}>{message.files.map((f) => f.name).join(', ')}</Text>}
      {choosing === message.id ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bots}>
          {bots.map((bot) => (
            <Pressable
              key={bot.id}
              accessibilityRole="button"
              accessibilityLabel={t('Send to {name}', { name: bot.name })}
              style={styles.bot}
              onPress={() => {
                setChoosing('')
                moveTo(place, message.id, bot.id)
                router.push({ pathname: '/chat/[id]', params: { id: `bot:${bot.id}` } })
              }}
            >
              <BotHead bot={bot} size={40} sign={false} />
              <Text style={{ color: theme.text, fontSize: 12.5 }} numberOfLines={1}>{bot.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <View style={[styles.links, styles.cardLinks]}>
          {bots.length > 0 && (
            <Pressable accessibilityRole="button" hitSlop={9} onPress={() => setChoosing(message.id)}>
              <Text style={{ color: theme.freshText, fontSize: 14, fontWeight: '600' }}>{t('Send to another bot')}</Text>
            </Pressable>
          )}
          {!!message.text && <CopyWords text={message.text} />}
          <Pressable accessibilityRole="button" hitSlop={9} onPress={() => deleteKept(place, message.id)}>
            <Text style={{ color: theme.muted, fontSize: 13, fontWeight: '500' }}>{t('Delete')}</Text>
          </Pressable>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  // As the chat's own messages (styles.said and styles.user there), less the edge, so that nothing moves when it fills in.
  said: { alignSelf: 'flex-end', alignItems: 'flex-end', maxWidth: '86%', marginVertical: 6, gap: 5 },
  saidWhat: { alignItems: 'flex-end', gap: 6 },
  bubble: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, borderWidth: 1 },
  changing: { opacity: 0.45 },
  files: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  photo: { width: 132, height: 132, borderRadius: 14, borderWidth: 1, overflow: 'hidden' },
  file: { maxWidth: 240, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1 },
  post: { alignSelf: 'flex-start', marginTop: 2, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 14, borderWidth: 1 },
  under: { alignItems: 'flex-end', gap: 6 },
  underPost: { alignItems: 'flex-start' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  words: { flexShrink: 1, fontSize: 12.5, lineHeight: 17 },
  spinner: { transform: [{ scale: 0.7 }] },
  links: { flexDirection: 'row', alignItems: 'center', gap: 18, minHeight: 20 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  sign: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  count: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  card: { marginHorizontal: 12, marginTop: 8, marginBottom: 4, padding: 12, gap: 6, borderWidth: 1, borderRadius: 14 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  cardLinks: { marginTop: 4 },
  bots: { gap: 14, paddingTop: 6, paddingRight: 12 },
  bot: { width: 62, alignItems: 'center', gap: 4 },
})
