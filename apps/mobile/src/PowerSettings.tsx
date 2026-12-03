// How a bot may use one of its superpowers, on that superpower's page: the phone's version of the
// settings on the computer. Every superpower with actions has a choice for each: on its own, ask me
// first, or never. The calendars and the mailboxes have more: the calendars or folders the bot sees,
// and what happens to a mail it writes. Each change is saved as it is made, and shows at once; what
// the computer answers is what stays. Activating one with a password or a Google sign-in is still
// done on the computer, where the password is typed and the sign-in comes back.
import { useEffect, useRef, useState } from 'react'
import { ActionSheetIOS, Linking, StyleSheet, Switch, Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import type { Allowance, Bot, CalendarChoice, PowerSettingsView, Superpower } from '@openkumi/shared'
import { ALLOWANCES, SENDING, passwordName, usePowerSettings } from '@openkumi/client/approvals'
import { ICON_INSET, Field, Note, Row, Section, Segments, Slot } from './SettingsUi'
import { useTheme } from './theme'

type Change = (patch: Record<string, unknown>) => Promise<void>

/** A day as the settings say it ("1 Mar", with its year when it is not this one). */
const dayOf = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(new Date(at).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })

const DAYS: readonly (readonly [number, string])[] = [
  [30, 'Last 30 days'],
  [90, 'Last 90 days'],
  [365, 'Last year'],
  [0, 'All mail'],
]
const LIMITS: readonly (readonly [number, string])[] = [5, 10, 20, 50, 100].map((n) => [n, `${n} a day`] as const)
const OTHERWISE: readonly (readonly ['ask' | 'drafts', string])[] = [
  ['ask', 'Ask me each time'],
  ['drafts', 'Drafts only'],
]

/** One of a few choices, from the sheet the phone slides up. */
function choose<T>(title: string, options: readonly (readonly [T, string])[], chosen: (value: T) => void, message?: string) {
  ActionSheetIOS.showActionSheetWithOptions({ title, message, options: [...options.map(([, name]) => name), 'Cancel'], cancelButtonIndex: options.length }, (i) => i < options.length && chosen(options[i][0]))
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
      <Switch accessibilityLabel={label} value={shown} onValueChange={(on) => show(on, set(on))} trackColor={{ true: theme.ok }} />
    </Row>
  )
}

/** How far a bot may go with a calendar, in words, and the choices for it. A read-only one can't be changed by anyone. */
const seeing = (c: CalendarChoice) => (c.sees ? (c.changes ? 'Sees and changes' : 'Only sees') : 'Doesn’t see')
const SEEING: readonly (readonly [Pick<CalendarChoice, 'sees' | 'changes'>, string])[] = [
  [{ sees: true, changes: true }, 'Sees and changes it'],
  [{ sees: true, changes: false }, 'Only sees it'],
  [{ sees: false, changes: false }, 'Doesn’t see it'],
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
      <Section title="Calendars" inset={ICON_INSET} footer={`A calendar ${bot.name} doesn’t see doesn’t exist for it: not its events, not its name.`}>
        {calendars.length === 0 && <Row label="No calendars" detail="The account has no calendars with events in them." />}
        {calendars.map((c) => (
          <Row
            key={c.id}
            leading={<Swatch color={c.color} />}
            label={c.name}
            detail={c.readOnly ? `Read-only at ${where}` : undefined}
            value={seeing(c)}
            opens
            accessibilityHint={`Chooses whether ${bot.name} sees and changes it`}
            onPress={() => choose(c.name, c.readOnly ? SEEING.slice(1) : SEEING, (patch) => quiet({ calendars: [{ id: c.id, ...patch }] }))}
          />
        ))}
      </Section>
      <Section>
        {!!into && (
          <Row
            label="New events go to"
            detail="When you don’t say which calendar."
            value={into.name}
            opens
            onPress={() => choose('New events go to', changeable.map((c) => [c.id, c.name] as const), (newEventsTo) => quiet({ newEventsTo }))}
          />
        )}
        <ChoiceRow
          label="What it reads in an event"
          detail={`Only busy times keeps titles, places, notes and guests from ${bot.name}: it sees when you’re free, nothing more.`}
          value={settings.busyOnly ? 'busy' : 'all'}
          options={[['all', 'Everything'], ['busy', 'Only busy times']]}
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
  const folders = settings.folders ?? []
  const read = folders.filter((f) => f.reads)
  const sendsAs = view.sendsAs ?? []
  const sendAs = settings.sendAs ?? sendsAs[0]?.address
  const remove = (address: string) =>
    ActionSheetIOS.showActionSheetWithOptions(
      { title: address, message: `${bot.name} asks again before it writes to this address on its own.`, options: ['Remove', 'Cancel'], destructiveButtonIndex: 0, cancelButtonIndex: 1 },
      (i) => i === 0 && void editList((now) => now.filter((a) => a !== address)),
    )
  return (
    <>
      <Section title="Sending">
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
          title="Sends on its own to"
          footer={`${bot.name} can’t add anyone to this list; someone you say yes to once is added.${first ? ` The first mail to each person, ${first} asks you about once.` : ''}`}
        >
          <Row label="You" detail={own.join(', ') || 'Your addresses'} />
          {list.map((address) => (
            <Row key={address} label={address} accessibilityHint="Removes it from the list" onPress={() => remove(address)} />
          ))}
          {/* Emptied once the address typed in it is saved: a new field takes its place. */}
          <Field
            key={added}
            label="Add"
            value=""
            placeholder="name@example.com"
            autoCapitalize="none"
            keyboardType="email-address"
            onCommit={(address) => address && void editList((now) => [...now, address.toLowerCase()]).then((saved) => saved && setAdded((n) => n + 1))}
          />
        </Section>
      )}
      <Section>
        {sending === 'own' && (
          <Row
            label="Anyone else"
            detail={`Someone ${bot.name} hasn’t written to with your OK before.`}
            value={OTHERWISE.find(([id]) => id === (settings.otherwise ?? 'ask'))?.[1]}
            opens
            onPress={() => choose('Anyone else', OTHERWISE, (otherwise) => quiet({ otherwise }))}
          />
        )}
        {sending === 'own' && (
          <Row
            label="At most"
            detail="A stop in case something goes wrong: past it, each mail is asked about."
            value={`${settings.dailyLimit ?? 20} a day`}
            opens
            onPress={() => choose('Mails a day, at most', LIMITS, (dailyLimit) => quiet({ dailyLimit }))}
          />
        )}
        {sendsAs.length > 0 && !!sendAs && (
          <Row label="Send as" detail="Any address your mailbox sends from." value={sendAs} opens onPress={() => choose('Send as', sendsAs.map((a) => [a.address, a.address] as const), (address) => quiet({ sendAs: address }))} />
        )}
        <SwitchSetting
          label={`Say it was ${bot.name}`}
          detail={signed ? 'Ends each mail with the line below.' : `Mails ${bot.name} writes end without saying it wrote them.`}
          value={signed}
          set={(on) => change({ signature: on ? `Sent by ${bot.name}` : '' })}
        />
        {signed && <Field label="Line" value={settings.signature ?? ''} required onCommit={(signature) => quiet({ signature })} />}
        {labels && (
          <SwitchSetting
            label={`Add my ${power.name} signature`}
            detail={`The one you set in ${power.name}, under what ${bot.name} wrote.`}
            value={!!settings.ownSignature}
            set={(ownSignature) => change({ ownSignature })}
          />
        )}
      </Section>
      <Section title="Reading">
        <Row
          label={labels ? 'Labels it reads' : 'Folders it reads'}
          detail={
            labels
              ? `${bot.name} reads a mail that has one of them. Reading a mail never marks it as read.`
              : 'A folder it doesn’t read doesn’t exist for it. Reading a mail never marks it as read.'
          }
          value={!read.length ? 'None' : read.length <= 2 ? read.map((f) => f.name).join(', ') : `${read.length} of ${folders.length}`}
          opens
          onPress={() => router.push({ pathname: '/superpowers/[botId]/[id]/folders', params: { botId: bot.id, id: power.id } })}
        />
        <Row label="How far back" value={DAYS.find(([n]) => n === (settings.days ?? 90))?.[1]} opens onPress={() => choose('How far back', DAYS, (days) => quiet({ days }))} />
        {!labels && <SwitchSetting label="Attachments" detail={`Opens the ones a task needs; copies go to ${bot.name}’s files/inbox.`} value={settings.files !== false} set={(files) => change({ files })} />}
        {view.reading && <ReadingRow bot={bot} power={power} view={view} />}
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
  const detail = `${by} asks before an app may read ${calendar ? 'an event someone else put in your calendar' : 'mail someone sent you'}, and keeps your yes for 90 days. Until you say yes, it leaves ${calendar ? 'those events' : 'that mail'} out of what ${bot.name} finds.`
  return until ? (
    <Row label={calendar ? 'Events other people made' : 'Mail from other people'} detail={detail} value={`Until ${dayOf(until)}`} />
  ) : (
    <Row
      label={calendar ? 'Events other people made' : 'Mail from other people'}
      detail={detail}
      value="Not allowed"
      opens
      accessibilityHint={`Shows ${by}’s questions about reading`}
      onPress={() => router.push({ pathname: '/superpowers/[botId]/[id]/reading', params: { botId: bot.id, id: power.id } })}
    />
  )
}

/**
 * Everything the owner sets for a bot's use of a superpower that is active for it: its own
 * settings, the choice for each action, and, for one activated with a password or an account, its
 * sign-in. `replace` is giving it a new password or signing in again, which is done on the computer.
 */
export function PowerSettingsSections({ bot, power, replace }: { bot: Bot; power: Superpower; replace: () => void }) {
  const { view, error, change } = usePowerSettings(bot.id, power.id, !!power.builtin)
  const actions = power.actions ?? []
  if (!view) return error ? <Note tone="error">{error}</Note> : null
  const name = power.password ? passwordName(power.password.name, bot.name) : ''
  return (
    <>
      {!!error && <Note tone="error">{error}</Note>}
      {power.builtin === 'calendar' && <CalendarSettings bot={bot} power={power} view={view} change={change} />}
      {power.builtin === 'mail' && <MailSettings bot={bot} power={power} view={view} change={change} />}
      {actions.length > 0 && (
        <Section title={power.builtin === 'mail' ? 'Tidying' : `What ${bot.name} may do`}>
          {actions.map((action) => (
            <ChoiceRow<Allowance>
              key={action.id}
              label={action.name}
              detail={action.about || undefined}
              value={view.settings.actions[action.id] ?? action.default}
              options={ALLOWANCES}
              off={action.noOwn ? ['own'] : undefined}
              offHint="It always needs your yes"
              set={(value) => change({ actions: { [action.id]: value } })}
            />
          ))}
        </Section>
      )}
      {power.password && view.account && view.mail && (
        <Section title="Sign-in" inset={ICON_INSET}>
          <Row icon="key" label={power.password.account} detail={`${view.account}, with ${view.mail.signIn === 'app-password' ? `the app password “${name}”` : 'the password of the mailbox'}. Encrypted in ${bot.name}’s vault; ${bot.name} never sees it.`} />
          <Row icon="globe" label="Mail servers" detail={`${view.mail.provider}${view.mail.servers ? ` · ${[...new Set([view.mail.servers.imap.host, view.mail.servers.smtp.host])].join(' and ')}, encrypted` : ''}. They are changed on your computer.`} />
          <Row icon="retry" label="Replace password" tone="action" onPress={replace} />
        </Section>
      )}
      {power.password && view.account && !view.mail && (
        <Section title="Sign-in" inset={ICON_INSET}>
          <Row icon="key" label={power.password.account} detail={`${view.account}, with the app-specific password “${name}”. Encrypted in ${bot.name}’s vault; ${bot.name} never sees it.`} />
          <Row icon="retry" label="Replace password" tone="action" onPress={replace} />
          <Row
            icon="globe"
            label="Revoke it at Apple too"
            detail={`Deactivating forgets the password here. To be sure it works nowhere, also delete it at Apple. Changing your Apple Account password deletes every app password at once. Opens ${new URL(power.password.link.url).host} in Safari.`}
            onPress={() => void Linking.openURL(power.password!.link.url)}
          />
        </Section>
      )}
      {power.signInWith && view.account && (
        <Section title="Sign-in" inset={ICON_INSET}>
          <Row icon="key" label={`${power.signInWith.name} Account`} detail={`${view.account}. The sign-in is encrypted in ${bot.name}’s vault; ${bot.name} never sees it.`} />
          <Row icon="retry" label="Sign in again" tone="action" onPress={replace} />
          <Row
            icon="globe"
            label={`Remove OpenKumi at ${power.signInWith.name} too`}
            detail={`Deactivating forgets the sign-in here. To be sure it works nowhere, also remove OpenKumi under your ${power.signInWith.name} Account’s connections. Opens ${new URL(power.signInWith.manage).host} in Safari.`}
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
})
