// How a bot may use one of its superpowers, on that superpower's page: the phone's version of the
// settings on the computer. Every superpower with actions has a choice for each: on its own, ask me
// first, or never. The calendars and the mailboxes have more: the calendars or folders the bot sees,
// and what happens to a mail it writes. YouTube has the channel, and what every video goes up with.
// Typefully has where a new post goes.
// Each change is saved as it is made, and shows at once; what the computer answers is what stays.
// Activating one with a password or a Google sign-in is still done on the computer, where the
// password is typed and what the bot may use is picked first. One signed out of Google signs in
// again on the phone (signInWithAccount in superpowers.ts).
import { useEffect, useRef, useState } from 'react'
import { ActionSheetIOS, Image, Linking, StyleSheet, Switch, Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import type { Allowance, Bot, CalendarChoice, PowerSettingsView, Superpower, VideoPrivacy } from '@openkumi/shared'
import { ALLOWANCES, MAIL_LINE_SWITCH, NEW_POSTS, VIDEO_RENDERERS, VIDEO_RENDERER_NOTE, SENDING, passwordName, usePowerSettings } from '@openkumi/client/approvals'
import { useStore } from '@openkumi/client/store'
import { locale, t, tx } from '@openkumi/client/i18n'
import { Glyph } from './icons'
import { ICON_INSET, Field, Note, Row, Section, Segments, Slot } from './SettingsUi'
import { useTheme } from './theme'

type Change = (patch: Record<string, unknown>) => Promise<void>

/** A day as the settings say it ("1 Mar", with its year when it is not this one). */
const dayOf = (at: number) => new Date(at).toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(new Date(at).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })

const DAYS: readonly (readonly [number, string])[] = [
  [30, t('Last 30 days')],
  [90, t('Last 90 days')],
  [365, t('Last year')],
  [0, t('All mail')],
]
const LIMITS: readonly (readonly [number, string])[] = [5, 10, 20, 50, 100].map((n) => [n, t('{count} a day', { count: n })] as const)
const OTHERWISE: readonly (readonly ['ask' | 'drafts', string])[] = [
  ['ask', t('Ask me each time')],
  ['drafts', t('Drafts only')],
]

/** One of a few choices, from the sheet the phone slides up. */
function choose<T>(title: string, options: readonly (readonly [T, string])[], chosen: (value: T) => void, message?: string) {
  ActionSheetIOS.showActionSheetWithOptions({ title, message, options: [...options.map(([, name]) => name), t('Cancel')], cancelButtonIndex: options.length }, (i) => i < options.length && chosen(options[i][0]))
}

/**
 * What a control shows: what was picked, at once, until the computer's answer says how it is. While
 * the last pick is being saved it stays, whatever else comes in; once saved it stays, and refused it
 * goes back to what the computer last said. For a plain value (a word, a yes or no).
 */
export function useShown<T>(value: T): [T, (next: T, saving: Promise<unknown>) => void] {
  const [shown, setShown] = useState(value)
  const saved = useRef(value)
  saved.current = value
  const pending = useRef<Promise<unknown> | null>(null)
  useEffect(() => void (!pending.current && setShown(value)), [value])
  const show = (next: T, saving: Promise<unknown>) => {
    pending.current = saving
    setShown(next)
    const settled = (to: () => T) => () => void (pending.current === saving && ((pending.current = null), setShown(to())))
    saving.then(settled(() => next), settled(() => saved.current))
  }
  return [shown, show]
}

/** A setting with a few choices: its name and what it means, with the choices side by side under them. */
function ChoiceRow<T extends string>({ label, detail, value, options, set, off, offHint }: { label: string; detail?: string; value: T; options: readonly (readonly [T, string])[]; set: (value: T) => Promise<unknown>; off?: readonly T[]; offHint?: string }) {
  const theme = useTheme()
  const [shown, show] = useShown(value)
  return (
    <View style={styles.choice}>
      <View style={{ gap: 2 }}>
        <Text style={[styles.label, { color: theme.text }]}>{label}</Text>
        {!!detail && <Text style={[styles.detail, { color: theme.faint }]}>{detail}</Text>}
      </View>
      <Segments label={label} value={shown} options={options} off={off} offHint={offHint} onChange={(next) => show(next, set(next))} />
    </View>
  )
}

/** A setting that is on or off, which shows the change at once. */
function SwitchSetting({ label, detail, value, set }: { label: string; detail?: string; value: boolean; set: (on: boolean) => Promise<unknown> }) {
  const theme = useTheme()
  const [shown, show] = useShown(value)
  return (
    <Row label={label} detail={detail}>
      <Switch accessibilityLabel={label} value={shown} onValueChange={(on) => show(on, set(on))} trackColor={{ true: theme.switch }} />
    </Row>
  )
}

/** How far a bot may go with a calendar, in words, and the choices for it. A read-only one can't be changed by anyone. */
const seeing = (c: CalendarChoice) => (c.sees ? (c.changes ? t('Sees and changes') : t('Only sees')) : t('Doesn’t see'))
const SEEING: readonly (readonly [Pick<CalendarChoice, 'sees' | 'changes'>, string])[] = [
  [{ sees: true, changes: true }, t('Sees and changes it')],
  [{ sees: true, changes: false }, t('Only sees it')],
  [{ sees: false, changes: false }, t('Doesn’t see it')],
]

/** A calendar's colour, where a row's icon goes. */
function Swatch({ color }: { color: string }) {
  const theme = useTheme()
  return (
    <Slot>
      <View style={[styles.swatch, { backgroundColor: color || theme.faint }]} />
    </Slot>
  )
}

/** Apple Calendar's and Google Calendar's own settings: the calendars, where new events go, and what the bot reads in one. */
function CalendarSettings({ bot, power, view, change }: { bot: Bot; power: Superpower; view: PowerSettingsView; change: Change }) {
  const { settings } = view
  const calendars = settings.calendars ?? []
  const changeable = calendars.filter((c) => c.changes)
  const where = power.signInWith?.name ?? 'iCloud'
  const into = changeable.find((c) => c.id === settings.newEventsTo) ?? changeable[0]
  const quiet = (patch: Record<string, unknown>) => void change(patch).catch(() => {})
  return (
    <>
      <Section title={t('Calendars')} inset={ICON_INSET} footer={t('A calendar {name} doesn’t see doesn’t exist for it: not its events, not its name.', { name: bot.name })}>
        {calendars.length === 0 && <Row label={t('No calendars')} detail={t('The account has no calendars with events in them.')} />}
        {calendars.map((c) => (
          <Row
            key={c.id}
            leading={<Swatch color={c.color} />}
            label={c.name}
            detail={c.readOnly ? t('Read-only at {where}', { where }) : undefined}
            value={seeing(c)}
            opens
            accessibilityHint={t('Chooses whether {name} sees and changes it', { name: bot.name })}
            onPress={() => choose(c.name, c.readOnly ? SEEING.slice(1) : SEEING, (patch) => quiet({ calendars: [{ id: c.id, ...patch }] }))}
          />
        ))}
      </Section>
      <Section>
        {!!into && (
          <Row
            label={t('New events go to')}
            detail={t('When you don’t say which calendar.')}
            value={into.name}
            opens
            onPress={() => choose(t('New events go to'), changeable.map((c) => [c.id, c.name] as const), (newEventsTo) => quiet({ newEventsTo }))}
          />
        )}
        <ChoiceRow
          label={t('What it reads in an event')}
          detail={t('Only busy times keeps titles, places, notes and guests from {name}: it sees when you’re free, nothing more.', { name: bot.name })}
          value={settings.busyOnly ? 'busy' : 'all'}
          options={[['all', t('Everything')], ['busy', t('Only busy times')]]}
          set={(which) => change({ busyOnly: which === 'busy' })}
        />
        {view.reading && <ReadingRow bot={bot} power={power} view={view} />}
      </Section>
    </>
  )
}

/** A mailbox's own settings: what happens to a mail the bot writes, and what it reads. Gmail has labels where iCloud Mail has folders. */
function MailSettings({ bot, power, view, change }: { bot: Bot; power: Superpower; view: PowerSettingsView; change: Change }) {
  const router = useRouter()
  const { settings } = view
  const labels = !!power.signInWith
  const quiet = (patch: Record<string, unknown>) => void change(patch).catch(() => {})
  // The check moves at once, and what goes with sending on its own shows with it.
  const [sending, showSending] = useShown(settings.sending ?? 'ask')
  const list = settings.sendTo ?? []
  // Each change to the list waits for the one before, and starts from what that one saved: two made
  // quickly would otherwise each start from the list as it was, and the second would undo the first.
  const latest = useRef(list)
  latest.current = list
  const queue = useRef<Promise<boolean>>(Promise.resolve(true))
  /** Whether the edit was saved. */
  const editList = (edit: (list: string[]) => string[]) =>
    (queue.current = queue.current.then(() => {
      const next = edit(latest.current)
      return change({ sendTo: next }).then(() => ((latest.current = next), true), () => false)
    }))
  // The field to add an address is emptied once what was typed in it is saved, and not before.
  const [added, setAdded] = useState(0)
  // The owner's own addresses: the account, and the one it sends as.
  const own = [...new Set([view.account ?? '', settings.sendAs ?? ''].filter(Boolean))]
  const first = power.signInWith?.name
  const signed = !!settings.signature
  // The line at the end is one setting for every bot and mailbox; an older server keeps one for each mailbox of each bot.
  const mailSignature = useStore((s) => s.settings.mailSignature)
  const folders = settings.folders ?? []
  const read = folders.filter((f) => f.reads)
  const sendsAs = view.sendsAs ?? []
  const sendAs = settings.sendAs ?? sendsAs[0]?.address
  const remove = (address: string) =>
    ActionSheetIOS.showActionSheetWithOptions(
      { title: address, message: t('{name} asks again before it writes to this address on its own.', { name: bot.name }), options: [t('Remove'), t('Cancel')], destructiveButtonIndex: 0, cancelButtonIndex: 1 },
      (i) => i === 0 && void editList((now) => now.filter((a) => a !== address)),
    )
  return (
    <>
      <Section title={t('Sending')}>
        {SENDING.map((choice) => (
          <Row
            key={choice.id}
            label={choice.name}
            detail={choice.about(bot.name, labels ? power.name : undefined)}
            checked={sending === choice.id}
            onPress={() => sending !== choice.id && showSending(choice.id, change({ sending: choice.id }))}
          />
        ))}
      </Section>
      {sending === 'own' && (
        <Section
          title={t('Sends on its own to')}
          footer={`${t('{name} can’t add anyone to this list; someone you say yes to once is added.', { name: bot.name })}${first ? ` ${t('The first mail to each person, {service} asks you about once.', { service: first })}` : ''}`}
        >
          <Row label={t('You')} detail={own.join(', ') || t('Your addresses')} />
          {list.map((address) => (
            <Row key={address} label={address} accessibilityHint={t('Removes it from the list')} onPress={() => remove(address)} />
          ))}
          {/* Emptied once the address typed in it is saved: a new field takes its place. */}
          <Field
            key={added}
            label={t('Add')}
            value=""
            placeholder={t('name@example.com')}
            autoCapitalize="none"
            keyboardType="email-address"
            onCommit={(address) => address && void editList((now) => [...now, address.toLowerCase()]).then((saved) => saved && setAdded((n) => n + 1))}
          />
        </Section>
      )}
      <Section>
        {sending === 'own' && (
          <Row
            label={t('Anyone else')}
            detail={t('Someone {name} hasn’t written to with your OK before.', { name: bot.name })}
            value={OTHERWISE.find(([id]) => id === (settings.otherwise ?? 'ask'))?.[1]}
            opens
            onPress={() => choose(t('Anyone else'), OTHERWISE, (otherwise) => quiet({ otherwise }))}
          />
        )}
        {sending === 'own' && (
          <Row
            label={t('At most')}
            detail={t('A stop in case something goes wrong: past it, each mail is asked about.')}
            value={t('{count} a day', { count: settings.dailyLimit ?? 20 })}
            opens
            onPress={() => choose(t('Mails a day, at most'), LIMITS, (dailyLimit) => quiet({ dailyLimit }))}
          />
        )}
        {sendsAs.length > 0 && !!sendAs && (
          <Row label={t('Send as')} detail={t('Any address your mailbox sends from.')} value={sendAs} opens onPress={() => choose(t('Send as'), sendsAs.map((a) => [a.address, a.address] as const), (address) => quiet({ sendAs: address }))} />
        )}
        {mailSignature !== undefined ? (
          <Row label={MAIL_LINE_SWITCH.name} detail={t('For every bot and mailbox, in Settings.')} value={mailSignature === false ? t('Off') : t('On')} opens onPress={() => router.push('/settings')} />
        ) : (
          <>
            <SwitchSetting
              label={t('Say it was {name}', { name: bot.name })}
              detail={signed ? t('Ends each mail with the line below.') : t('Mails {name} writes end without saying it wrote them.', { name: bot.name })}
              value={signed}
              set={(on) => change({ signature: on ? t('Sent by {name}', { name: bot.name }) : '' })}
            />
            {signed && <Field label={t('Line')} value={settings.signature ?? ''} required onCommit={(signature) => quiet({ signature })} />}
          </>
        )}
        {labels && (
          <SwitchSetting
            label={t('Add my {name} signature', { name: power.name })}
            detail={t('The one you set in {power}, under what {bot} wrote.', { power: power.name, bot: bot.name })}
            value={!!settings.ownSignature}
            set={(ownSignature) => change({ ownSignature })}
          />
        )}
      </Section>
      <Section title={t('Reading')}>
        <Row
          label={labels ? t('Labels it reads') : t('Folders it reads')}
          detail={
            labels
              ? t('{name} reads a mail that has one of them. Reading a mail never marks it as read.', { name: bot.name })
              : t('A folder it doesn’t read doesn’t exist for it. Reading a mail never marks it as read.')
          }
          value={!read.length ? t('None') : read.length <= 2 ? read.map((f) => f.name).join(', ') : t('{count} of {total}', { count: read.length, total: folders.length })}
          opens
          onPress={() => router.push({ pathname: '/superpowers/[botId]/[id]/folders', params: { botId: bot.id, id: power.id } })}
        />
        <Row label={t('How far back')} value={DAYS.find(([n]) => n === (settings.days ?? 90))?.[1]} opens onPress={() => choose(t('How far back'), DAYS, (days) => quiet({ days }))} />
        {!labels && <SwitchSetting label={t('Attachments')} detail={t('Opens the ones a task needs; copies go to {name}’s files/inbox.', { name: bot.name })} value={settings.files !== false} set={(files) => change({ files })} />}
        {view.reading && <ReadingRow bot={bot} power={power} view={view} />}
      </Section>
    </>
  )
}

const PRIVACIES: readonly (readonly [VideoPrivacy, string])[] = [
  ['public', t('Public')],
  ['unlisted', t('Unlisted')],
  ['private', t('Private')],
]
const PER_DAY: readonly (readonly [number, string])[] = [1, 2, 3, 5, 10, 20, 50].map((n) => [n, t('{count} a day', { count: n })] as const)
/** The name a choice is shown by, at the end of its row. */
const nameIn = <T,>(options: readonly (readonly [T, string])[], value: T) => options.find(([id]) => id === value)?.[1]

/** A channel's picture, round, where a row's icon goes; its first letter while it has none. */
function ChannelPicture({ uri, title }: { uri: string; title: string }) {
  const theme = useTheme()
  const [gone, setGone] = useState(false)
  if (!uri || gone)
    return (
      <View style={[styles.channel, { backgroundColor: theme.bubble }]}>
        <Text style={{ color: theme.muted, fontSize: 16, fontWeight: '600' }}>{title.slice(0, 1)}</Text>
      </View>
    )
  return <Image source={{ uri }} style={[styles.channel, { backgroundColor: theme.bubble }]} onError={() => setGone(true)} accessibilityIgnoresInvertColors />
}

/** YouTube's own settings: the channel, what every video goes up with, and what the bot reads. */
function YouTubeSettings({ bot, power, view, change }: { bot: Bot; power: Superpower; view: PowerSettingsView; change: Change }) {
  const theme = useTheme()
  const { settings } = view
  const quiet = (patch: Record<string, unknown>) => void change(patch).catch(() => {})
  const channel = settings.channel
  const lists = [['', t('None')] as const, ...(settings.playlists ?? []).map((p) => [p.id, p.title] as const)]
  const categories = (view.youtube?.categories ?? []).map((c) => [c.id, c.name] as const)
  const languages = [['', t('Not said')] as const, ...(view.youtube?.languages ?? []).map((l) => [l.id, l.name] as const)]
  const altered = [
    ['bot', t('{name} says', { name: bot.name })],
    ['yes', t('Always yes')],
    ['no', t('Always no')],
  ] as const
  const signed = !!settings.signature
  return (
    <>
      {channel && (
        <Section title={tx('YouTube', 'Channel')} footer={t('To use another channel, sign in again on your computer and pick it on Google’s page.')}>
          <Row
            leading={<ChannelPicture uri={channel.picture} title={channel.title} />}
            label={channel.title}
            detail={[
              channel.handle,
              channel.subscribers === null ? t('subscribers hidden') : t('{count, plural, one {{shown} subscriber} other {{shown} subscribers}}', { count: channel.subscribers, shown: channel.subscribers.toLocaleString(locale()) }),
              t('{count, plural, one {{shown} video} other {{shown} videos}}', { count: channel.videos, shown: channel.videos.toLocaleString(locale()) }),
            ].filter(Boolean).join(' · ')}
            trailing={<Glyph name="external" size={16} color={theme.faint} />}
            accessibilityHint={t('Opens YouTube Studio')}
            onPress={() => void Linking.openURL(power.site)}
          />
        </Section>
      )}
      <Section title={t('Uploads')} footer={t('A vertical or square video of up to 3 minutes goes up as a Short. YouTube gives OpenKumi a set number of uploads a day; when they are used up, an upload waits for the next day by itself.')}>
        <Row
          label={t('New videos go up as')}
          detail={t('You can change it on each card before you say yes.')}
          value={nameIn(PRIVACIES, settings.privacy ?? 'public')}
          opens
          onPress={() => choose(t('New videos go up as'), PRIVACIES, (privacy) => quiet({ privacy }), t('Who can watch a video once it is up.'))}
        />
        <SwitchSetting label={t('Tell subscribers')} detail={t('YouTube lets subscribers know when a public video goes up.')} value={settings.notify !== false} set={(notify) => change({ notify })} />
        <Row
          label={t('Made for kids')}
          value={settings.forKids ? t('Yes') : t('No')}
          opens
          onPress={() => choose(t('Made for kids'), [['no', t('No')], ['yes', t('Yes')]] as const, (kids) => quiet({ forKids: kids === 'yes' }), t('YouTube asks this of every video. A video made for kids has no comments and no personalised ads.'))}
        />
        <Row
          label={t('AI-altered content')}
          detail={settings.altered === 'yes' || settings.altered === 'no' ? t('Every video says what you pick here.') : t('{name} says it for each video, and the card shows its answer.', { name: bot.name })}
          value={nameIn(altered, settings.altered ?? 'bot')}
          opens
          onPress={() => choose(t('AI-altered content'), altered, (value) => quiet({ altered: value }), t('Realistic people, places or events made or changed with AI must be marked.'))}
        />
        <Row label={t('Playlist for videos')} value={nameIn(lists, settings.playlist ?? '') ?? t('None')} opens onPress={() => choose(t('Playlist for videos'), lists, (playlist) => quiet({ playlist }))} />
        <Row label={t('Playlist for Shorts')} value={nameIn(lists, settings.shortsPlaylist ?? '') ?? t('None')} opens onPress={() => choose(t('Playlist for Shorts'), lists, (shortsPlaylist) => quiet({ shortsPlaylist }))} />
        {categories.length > 0 && <Row label={t('Category')} value={nameIn(categories, settings.category ?? '22')} opens onPress={() => choose(t('Category'), categories, (category) => quiet({ category }))} />}
        <Row label={t('Language')} value={nameIn(languages, settings.language ?? '') ?? settings.language} opens onPress={() => choose(t('Language'), languages, (language) => quiet({ language }), t('The language your videos are in.'))} />
        <SwitchSetting
          label={t('Say it was {name}', { name: bot.name })}
          detail={signed ? t('Ends each description with the line below.') : t('Descriptions end without saying {name} uploaded the video.', { name: bot.name })}
          value={signed}
          set={(on) => change({ signature: on ? t('Uploaded by {name}, an assistant', { name: bot.name }) : '' })}
        />
        {signed && <Field label={t('Line')} value={settings.signature ?? ''} required onCommit={(signature) => quiet({ signature })} />}
        {settings.actions.upload === 'own' && (
          <Row
            label={t('At most')}
            detail={t('A stop in case something goes wrong: past this many uploads in a day, each one is asked about.')}
            value={t('{count} a day', { count: settings.uploadsPerDay ?? 3 })}
            opens
            onPress={() => choose(t('Uploads a day, at most'), PER_DAY, (uploadsPerDay) => quiet({ uploadsPerDay }))}
          />
        )}
      </Section>
      <Section title={t('Reading')}>
        <SwitchSetting label={t('Comments')} detail={t('The comments under your videos. Off, {name} neither reads nor answers them.', { name: bot.name })} value={settings.comments !== false} set={(comments) => change({ comments })} />
        <SwitchSetting label={t('Analytics')} detail={t('Views, watch time, how long people watch, and where they come from. Never what the channel earns.')} value={settings.analytics !== false} set={(analytics) => change({ analytics })} />
      </Section>
    </>
  )
}

/**
 * What a service itself asks before a bot reads what other people sent or made: until when the
 * owner's yes holds, and, while the service still asks each time, its questions to answer now.
 */
function ReadingRow({ bot, power, view }: { bot: Bot; power: Superpower; view: PowerSettingsView }) {
  const router = useRouter()
  const by = power.signInWith?.name ?? power.name
  const calendar = power.builtin === 'calendar'
  const until = view.reading?.until ?? null
  const detail = calendar
    ? t('{by} asks before an app may read an event someone else put in your calendar, and keeps your yes for 90 days. Until you say yes, it leaves those events out of what {bot} finds.', { by, bot: bot.name })
    : t('{by} asks before an app may read mail someone sent you, and keeps your yes for 90 days. Until you say yes, it leaves that mail out of what {bot} finds.', { by, bot: bot.name })
  const label = calendar ? t('Events other people made') : t('Mail from other people')
  return until ? (
    <Row label={label} detail={detail} value={t('Until {day}', { day: dayOf(until) })} />
  ) : (
    <Row
      label={label}
      detail={detail}
      value={t('Not allowed')}
      opens
      accessibilityHint={t('Shows {by}’s questions about reading', { by })}
      onPress={() => router.push({ pathname: '/superpowers/[botId]/[id]/reading', params: { botId: bot.id, id: power.id } })}
    />
  )
}

function VideoSettings({ view, change }: { view: PowerSettingsView; change: Change }) {
  const [value, show] = useShown(view.settings.videoBackend)
  return (
    <Section title={t('Video renderer')} footer={VIDEO_RENDERER_NOTE}>
      {view.videoBackends?.map((id) => (
        <Row key={id} label={VIDEO_RENDERERS[id].name} detail={VIDEO_RENDERERS[id].about} checked={value === id} onPress={() => value !== id && show(id, change({ videoBackend: id }))} />
      ))}
    </Section>
  )
}

/**
 * Where a post the bot writes goes when it gives no time, for a superpower that publishes posts:
 * a checked row each, saying what it means as scheduling and publishing are set below.
 */
function NewPostsSettings({ bot, power, view, change }: { bot: Bot; power: Superpower; view: PowerSettingsView; change: Change }) {
  const [value, show] = useShown(view.settings.newPosts ?? 'drafts')
  return (
    <Section title={t('New posts')} footer={t('When you name a time, or ask for a draft, {name} does that instead.', { name: bot.name })}>
      {NEW_POSTS.map((choice) => (
        <Row
          key={choice.id}
          label={choice.name}
          detail={choice.about(bot.name, power.name, choice.needs ? (view.settings.actions[choice.needs] ?? 'ask') : 'own')}
          checked={value === choice.id}
          onPress={() => value !== choice.id && show(choice.id, change({ newPosts: choice.id }))}
        />
      ))}
    </Section>
  )
}

/**
 * Everything the owner sets for a bot's use of a superpower that is active for it: its own
 * settings, the choice for each action, and, for one activated with a password or an account, its
 * sign-in. `replace` is giving it a new password, which is done on the computer, or signing in again.
 */
export function PowerSettingsSections({ bot, power, replace }: { bot: Bot; power: Superpower; replace: () => void }) {
  const { view, error, change } = usePowerSettings(bot.id, power.id, !!power.builtin)
  const actions = power.actions ?? []
  if (!view) return error ? <Note tone="error">{error}</Note> : null
  const name = power.password ? passwordName(power.password.name, bot.name) : ''
  const hosts = view.mail?.servers ? [...new Set([view.mail.servers.imap.host, view.mail.servers.smtp.host])] : []
  return (
    <>
      {!!error && <Note tone="error">{error}</Note>}
      {power.builtin === 'calendar' && <CalendarSettings bot={bot} power={power} view={view} change={change} />}
      {power.builtin === 'mail' && <MailSettings bot={bot} power={power} view={view} change={change} />}
      {power.builtin === 'youtube' && <YouTubeSettings bot={bot} power={power} view={view} change={change} />}
      {!!view.videoBackends?.length && <VideoSettings view={view} change={change} />}
      {power.posts && <NewPostsSettings bot={bot} power={power} view={view} change={change} />}
      {actions.length > 0 && (
        <Section title={power.builtin === 'mail' ? t('Tidying') : t('What {name} may do', { name: bot.name })} footer={power.builtin === 'youtube' ? t('{name} can’t delete videos or change the channel itself. Do that in YouTube Studio.', { name: bot.name }) : undefined}>
          {actions.map((action) => (
            <ChoiceRow<Allowance>
              key={action.id}
              label={action.name}
              detail={action.about || undefined}
              value={view.settings.actions[action.id] ?? action.default}
              options={ALLOWANCES}
              off={action.noOwn ? ['own'] : undefined}
              offHint={t('It always needs your yes')}
              set={(value) => change({ actions: { [action.id]: value } })}
            />
          ))}
        </Section>
      )}
      {power.password && view.account && view.mail && (
        <Section title={t('Sign-in')} inset={ICON_INSET}>
          <Row
            icon="key"
            label={power.password.account}
            detail={
              view.mail.signIn === 'app-password'
                ? t('{account}, with the app password “{password}”. Encrypted in {bot}’s vault; {bot} never sees it.', { account: view.account, password: name, bot: bot.name })
                : t('{account}, with the password of the mailbox. Encrypted in {bot}’s vault; {bot} never sees it.', { account: view.account, bot: bot.name })
            }
          />
          <Row
            icon="globe"
            label={t('Mail servers')}
            detail={
              hosts.length > 1
                ? t('{provider} · {imap} and {smtp}, encrypted. They are changed on your computer.', { provider: view.mail.provider, imap: hosts[0], smtp: hosts[1] })
                : hosts.length
                  ? t('{provider} · {host}, encrypted. They are changed on your computer.', { provider: view.mail.provider, host: hosts[0] })
                  : t('{provider}. They are changed on your computer.', { provider: view.mail.provider })
            }
          />
          <Row icon="retry" label={t('Replace password')} tone="action" onPress={replace} />
        </Section>
      )}
      {power.password && view.account && !view.mail && (
        <Section title={t('Sign-in')} inset={ICON_INSET}>
          <Row icon="key" label={power.password.account} detail={t('{account}, with the app-specific password “{password}”. Encrypted in {bot}’s vault; {bot} never sees it.', { account: view.account, password: name, bot: bot.name })} />
          <Row icon="retry" label={t('Replace password')} tone="action" onPress={replace} />
          <Row
            icon="globe"
            label={t('Revoke it at Apple too')}
            detail={t('Deactivating forgets the password here. To be sure it works nowhere, also delete it at Apple. Changing your Apple Account password deletes every app password at once. Opens {site} in Safari.', { site: new URL(power.password.link.url).host })}
            onPress={() => void Linking.openURL(power.password!.link.url)}
          />
        </Section>
      )}
      {power.signInWith && view.account && (
        <Section title={t('Sign-in')} inset={ICON_INSET}>
          <Row icon="key" label={t('{name} Account', { name: power.signInWith.name })} detail={t('{account}. The sign-in is encrypted in {bot}’s vault; {bot} never sees it.', { account: view.account, bot: bot.name })} />
          <Row icon="retry" label={t('Sign in again')} tone="action" onPress={replace} />
          <Row
            icon="globe"
            label={t('Remove OpenKumi at {name} too', { name: power.signInWith.name })}
            detail={t('Deactivating forgets the sign-in here. To be sure it works nowhere, also remove OpenKumi under your {name} Account’s connections. Opens {site} in Safari.', { name: power.signInWith.name, site: new URL(power.signInWith.manage).host })}
            onPress={() => void Linking.openURL(power.signInWith!.manage)}
          />
        </Section>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  choice: { gap: 10, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 12 },
  label: { fontSize: 16.5, lineHeight: 21 },
  detail: { fontSize: 13.5, lineHeight: 18 },
  swatch: { width: 12, height: 12, borderRadius: 6 },
  channel: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
})
