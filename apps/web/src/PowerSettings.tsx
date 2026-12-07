// How a bot may use one of its superpowers, on that superpower's page in the bot's settings. Every
// superpower with actions has a choice for each: on its own, ask me first, or never. The calendars
// and the mailboxes have more: the calendars or folders the bot sees, and what happens to a mail it
// writes. Google Search Console shows the sites the account has there, which only Google decides.
// YouTube has the channel, and what every video goes up with. Typefully has where a new post goes. Apple's are activated with an app-specific password, which the owner makes at Apple and
// gives here (PasswordActivate); it is tried before it is kept, and the bot never sees it. Email can
// be at any mail provider: its owner gives the address, sees the servers OpenKumi found for it, and
// only then a password (MailActivate). Google's
// are activated by signing in with a Google Account in the owner's own browser (AccountActivate),
// and Google has questions of its own about what a bot reads, which the owner answers here too.
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Allowance, Bot, CalendarChoice, MailFound, MailServersAt, PowerSettings, PowerSettingsView, SiteChoice, Superpower } from '@openkumi/shared'
import { ALLOWANCES, NEW_POSTS, type ReadingQuestion, SENDING, aboutReading, findMail, givePassword, giveUpPassword, mailServerLabel, mailSource, passwordName, usePowerSettings } from '@openkumi/client/approvals'
import { ServiceQuestionCard } from './Approvals'
import { desktop, reason } from './desktop'
import { Icon } from './Icon'
import { Dialog } from './Modals'
import { Field, Pick as Select, Row, Section, Switch } from './settingsUi'
import { onSignInReturned, serverNow, startedHere, stateOf } from './signIn'
import { api, useStore } from './store'

/** On its own, ask me first, or never: one action's choice. `noOwn` when the service asks every time, so the bot can never do it alone. */
function Choice({ value, set, label, noOwn }: { value: Allowance; set: (value: Allowance) => void; label: string; noOwn?: boolean }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {ALLOWANCES.map(([id, name]) => (
        <button key={id} className={value === id ? 'active' : ''} aria-pressed={value === id} disabled={noOwn && id === 'own'} title={noOwn && id === 'own' ? 'It always needs your yes' : undefined} onClick={() => value !== id && set(id)}>
          {name}
        </button>
      ))}
    </div>
  )
}

/** A day as the settings say it ("1 Mar", with its year when it is not this one). */
const dayOf = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(new Date(at).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })

/**
 * The questions a service has for the owner before a bot may read what others sent or made, put to
 * them one at a time, each with the service's own words and choices. `settled` once it asks no more.
 */
function ReadingQuestions({ bot, power, settled }: { bot: Bot; power: Superpower; settled: () => void }) {
  const by = power.signInWith?.name ?? power.name
  const [now, setNow] = useState<ReadingQuestion | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const take = (next: ReadingQuestion) => {
    setNow(next)
    if (next.done || !next.question) settled()
  }
  useEffect(() => {
    let current = true
    aboutReading(bot.id, power.id).then(
      (next) => current && take(next),
      (e: Error) => current && (setError(e.message), settled()),
    )
    return () => {
      current = false
    }
  }, [bot.id, power.id])
  const answer = (option: string) => {
    if (!now?.token || busy) return
    setBusy(true)
    setError('')
    aboutReading(bot.id, power.id, { token: now.token, option })
      .then(take, (e: Error) => (setError(e.message), settled()))
      .finally(() => setBusy(false))
  }
  if (error) return <div className="notice error">{error}</div>
  if (!now) return <p className="activate-wait"><span className="spinner" /> Asking {by}…</p>
  if (now.done || !now.question) return <p className="activate-done"><Icon name="check" size={16} /> {by} has nothing more to ask about reading.</p>
  return <ServiceQuestionCard question={now.question} where={power.name} busy={busy} prefer="ALLOW_TOOL_ALWAYS" answer={answer} />
}

/**
 * What a service itself asks before a bot reads what other people sent or made: until when the
 * owner's yes holds, and, while the service still asks each time, a way to answer its questions now.
 */
function ReadingRow({ bot, power, view }: { bot: Bot; power: Superpower; view: PowerSettingsView }) {
  const [asking, setAsking] = useState(false)
  const [settled, setSettled] = useState(false)
  const by = power.signInWith?.name ?? power.name
  const calendar = power.builtin === 'calendar'
  const until = view.reading?.until ?? null
  const close = () => (setAsking(false), setSettled(false))
  return (
    <>
      <Row
        title={calendar ? 'Events other people made' : 'Mail from other people'}
        description={`${by} asks before an app may read ${calendar ? 'an event someone else put in your calendar' : 'mail someone sent you'}, and keeps your yes for 90 days. Until you say yes, it leaves ${calendar ? 'those events' : 'that mail'} out of what ${bot.name} finds.`}
        control={until ? <span className="pill good">Allowed until {dayOf(until)}</span> : <button onClick={() => setAsking(true)}>Answer {by}’s questions</button>}
      />
      {asking &&
        createPortal(
          <Dialog title={`${by}’s questions about reading`} close={close} wide>
            <div className="form activate">
              <p className="muted">Pick “Always allow this tool” and {by} stops asking for 90 days, which {by} has no way to take back sooner. These are {by}’s words and {by}’s choices.</p>
              <ReadingQuestions bot={bot} power={power} settled={() => setSettled(true)} />
              <div className="actions">
                <span className="grow" />
                <button className={settled ? 'primary' : 'ghost'} onClick={close}>{settled ? 'Done' : 'Not now'}</button>
              </div>
            </div>
          </Dialog>,
          document.body,
        )}
    </>
  )
}

/** The calendars of an account, and whether the bot sees and changes each. */
function CalendarTable({ bot, calendars, change, where = 'iCloud' }: { bot: Bot; calendars: CalendarChoice[]; change: (patch: Record<string, unknown>) => void; where?: string }) {
  if (!calendars.length) return <Row title="No calendars" description="The account has no calendars with events in them." />
  const set = (c: CalendarChoice, patch: Partial<Pick<CalendarChoice, 'sees' | 'changes'>>) => change({ calendars: [{ id: c.id, ...patch }] })
  return (
    <div className="cal-table">
      <div className="cal-row cal-headrow">
        <span>Calendar</span>
        <span>Sees it</span>
        <span>Changes it</span>
      </div>
      {calendars.map((c) => (
        <div key={c.id} className="cal-row">
          <span className="cal-name">
            <i style={{ background: c.color || 'var(--faint)' }} />
            {c.name}
            {c.readOnly && <small>Read-only at {where}</small>}
          </span>
          <span>
            <Switch label={`${bot.name} sees ${c.name}`} checked={c.sees} onChange={(sees) => set(c, { sees, ...(sees ? {} : { changes: false }) })} />
          </span>
          <span>
            <Switch label={`${bot.name} changes ${c.name}`} checked={c.changes} disabled={c.readOnly || !c.sees} onChange={(changes) => set(c, { changes })} />
          </span>
        </div>
      ))}
    </div>
  )
}

/** The folders of a mailbox, as chips to tick: the ones the bot reads. */
function FolderChips({ folders, change }: { folders: NonNullable<PowerSettings['folders']>; change: (patch: Record<string, unknown>) => void }) {
  return (
    <div className="power-chips" role="group" aria-label="Folders it reads">
      {folders.map((f) => (
        <button key={f.path} className={`power-chip ${f.reads ? 'on' : ''}`} aria-pressed={f.reads} onClick={() => change({ folders: [{ path: f.path, reads: !f.reads }] })}>
          {f.reads && <Icon name="check" size={12} />}
          {f.name}
        </button>
      ))}
    </div>
  )
}

/** What happens to a mail the bot writes: three choices, each with what it means. */
function SendingChoice({ bot, value, set, app }: { bot: Bot; value: PowerSettings['sending']; set: (value: NonNullable<PowerSettings['sending']>) => void; app?: string }) {
  return (
    <div className="power-choices" role="radiogroup" aria-label="Sending">
      {SENDING.map((choice) => {
        const on = (value ?? 'ask') === choice.id
        return (
          <button key={choice.id} role="radio" aria-checked={on} className={`power-choice ${on ? 'on' : ''}`} onClick={() => !on && set(choice.id)}>
            <span className="question-mark">{on && <Icon name="check" size={11} />}</span>
            <strong>
              {choice.name}
              {choice.id === 'ask' && <span className="pill">Default</span>}
            </strong>
            <span className="power-choice-about">{choice.about(bot.name, app)}</span>
          </button>
        )
      })}
    </div>
  )
}

/**
 * Where a post the bot writes goes when it gives no time, for a superpower that publishes posts:
 * three choices, each saying what it means as scheduling and publishing are set below.
 */
function NewPostsSettings({ bot, power, view, change }: { bot: Bot; power: Superpower; view: PowerSettingsView; change: (patch: Record<string, unknown>) => Promise<void> }) {
  const value = view.settings.newPosts ?? 'drafts'
  return (
    <Section title="New posts" note={`When you name a time, or ask for a draft, ${bot.name} does that instead.`}>
      <div className="power-choices" role="radiogroup" aria-label="New posts">
        {NEW_POSTS.map((choice) => {
          const on = value === choice.id
          return (
            <button key={choice.id} role="radio" aria-checked={on} className={`power-choice ${on ? 'on' : ''}`} onClick={() => !on && void change({ newPosts: choice.id }).catch(() => {})}>
              <span className="question-mark">{on && <Icon name="check" size={11} />}</span>
              <strong>
                {choice.name}
                {choice.id === 'drafts' && <span className="pill">Default</span>}
              </strong>
              <span className="power-choice-about">{choice.about(bot.name, power.name, choice.needs ? (view.settings.actions[choice.needs] ?? 'ask') : 'own')}</span>
            </button>
          )
        })}
      </div>
    </Section>
  )
}

/** The people a bot may write to on its own, with a box to add one. */
function SendToList({ bot, view, change, first }: { bot: Bot; view: PowerSettingsView; change: (patch: Record<string, unknown>) => Promise<void>; first?: string }) {
  const [adding, setAdding] = useState('')
  const list = view.settings.sendTo ?? []
  // The owner's own addresses: the account, and the one it sends as.
  const own = [...new Set([view.account ?? '', view.settings.sendAs ?? ''].filter(Boolean))]
  const add = (e: FormEvent) => {
    e.preventDefault()
    const address = adding.trim().toLowerCase()
    if (!address) return
    change({ sendTo: [...list, address] }).then(() => setAdding(''), () => {})
  }
  return (
    <Row title="Sends on its own to" description={`You (${own.join(', ') || 'your addresses'}), and the people you add. ${bot.name} can’t add anyone to this list; someone you say yes to once is added.${first ? ` The first mail to each person, ${first} asks you about once.` : ''}`}>
      <div className="power-chips">
        {list.map((address) => (
          <span key={address} className="power-chip on">
            {address}
            <button className="icon" title={`Remove ${address}`} aria-label={`Remove ${address}`} onClick={() => change({ sendTo: list.filter((a) => a !== address) }).catch(() => {})}>
              <Icon name="x" size={11} />
            </button>
          </span>
        ))}
        <form className="power-chip-add" onSubmit={add}>
          <input className="set-input" type="email" placeholder="Add an address" aria-label="Add an address" value={adding} onChange={(e) => setAdding(e.target.value)} />
          <button type="submit" disabled={!adding.trim()}>
            <Icon name="plus" size={12} /> Add
          </button>
        </form>
      </div>
    </Row>
  )
}

const ACCESS: Record<SiteChoice['access'], string> = { owner: 'Owner', full: 'Full user', restricted: 'Restricted user', unverified: 'Not verified' }

/** The sites a Search Console account has, as Google says it has them: nothing to choose, only to see. */
function SiteRows({ bot, sites }: { bot: Bot; sites: SiteChoice[] }) {
  if (!sites.length) return <Row title="No sites" description={`This Google Account has no sites in Search Console. Add one there, and ${bot.name} sees it.`} />
  return (
    <>
      {sites.map((s) => (
        <Row
          key={s.url}
          title={s.url.startsWith('sc-domain:') ? s.url.slice('sc-domain:'.length) : s.url}
          description={s.access === 'unverified' ? 'Not verified in Search Console yet, so Google shows nothing of it.' : s.url.startsWith('sc-domain:') ? 'The whole domain' : 'This address and what is under it'}
          control={<span className={s.access === 'unverified' ? 'pill warn' : 'pill good'}>{ACCESS[s.access]}</span>}
        />
      ))}
    </>
  )
}

/** Google Search Console's own settings: the sites the account has, and that the bot only reads them. */
function SiteSettings({ bot, power, view }: { bot: Bot; power: Superpower; view: PowerSettingsView }) {
  return (
    <Section title="Sites">
      <SiteRows bot={bot} sites={view.settings.sites ?? []} />
      <Row
        title="Read only"
        description={`${bot.name} reads search figures, page indexing and sitemaps, and changes nothing in Search Console. A site you add there shows here the next time you open this page.`}
        control={
          power.site ? (
            <a className="button" href={power.site} target="_blank" rel="noreferrer">
              Open Search Console
            </a>
          ) : undefined
        }
      />
    </Section>
  )
}

const PRIVACIES = [
  ['public', 'Public'],
  ['unlisted', 'Unlisted'],
  ['private', 'Private'],
] as const
const PER_DAY = [1, 2, 3, 5, 10, 20, 50] as const
const count = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`

/** When a comment comes: an automation that watches the comments without a model, and wakes the bot for new ones. */
function NewCommentRow({ bot, power }: { bot: Bot; power: Superpower }) {
  const tool = `mcp__${power.id}__comments`
  const made = useStore((s) => s.automations).find((a) => a.botId === bot.id && a.trigger.kind === 'watch' && a.trigger.watch.on === 'tool' && a.trigger.watch.tool === tool && a.trigger.watch.only === 'new' && !Object.keys(a.trigger.watch.arguments).length)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const make = () => {
    setBusy(true)
    setError('')
    api('POST', '/api/automations', {
      botId: bot.id,
      title: `New comments (${power.name})`,
      prompt: 'New comments came in under my YouTube videos. Read them and tell me, in a line each, who wrote, on which video, and what they want. Answer only what I asked you to answer.',
      trigger: { kind: 'watch', watch: { on: 'tool', tool, arguments: {}, track: ['id'], only: 'new', every: 15 } },
      onlyNews: true,
    })
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false))
  }
  return (
    <Row
      title="When a comment arrives"
      description={
        made
          ? `${bot.name} starts by itself when a new comment comes in: “${made.title}”${made.enabled ? '' : ', which is paused'}. What it does then is under Automations.`
          : `${bot.name} can start by itself when a new comment comes in. OpenKumi looks every 15 minutes, without a model, and only wakes ${bot.name} for a new one.`
      }
      status={error || undefined}
      control={
        made ? (
          <a className="button" href={`#/automations/${encodeURIComponent(made.id)}`}>Open the automation</a>
        ) : (
          <button disabled={busy || !bot.superpowers.includes(power.id)} onClick={make}>
            <Icon name="bolt" size={13} /> Make an automation
          </button>
        )
      }
    />
  )
}

/** YouTube's own settings: the channel, what every video goes up with, and what the bot reads. */
function YouTubeSettings({ bot, power, view, change }: { bot: Bot; power: Superpower; view: PowerSettingsView; change: (patch: Record<string, unknown>) => Promise<void> }) {
  const { settings } = view
  const quiet = (patch: Record<string, unknown>) => void change(patch).catch(() => {})
  const channel = settings.channel
  const lists = [['', 'None'] as const, ...(settings.playlists ?? []).map((p) => [p.id, p.title] as const)]
  const signed = !!settings.signature
  return (
    <>
      {channel && (
        <Section title="Channel" note="To use another channel, sign in again and pick it on Google’s page.">
          <Row
            title={
              <>
                {channel.picture && <img className="power-channel" src={channel.picture} alt="" />}
                {channel.title}
              </>
            }
            description={[channel.handle, channel.subscribers === null ? 'subscribers hidden' : count(channel.subscribers, 'subscriber'), count(channel.videos, 'video')].filter(Boolean).join(' · ')}
            control={
              <a className="button ghost" href={power.site} target="_blank" rel="noreferrer">
                <Icon name="external" size={13} /> YouTube Studio
              </a>
            }
          />
        </Section>
      )}
      <Section title="Uploads" note="A vertical or square video of up to 3 minutes goes up as a Short. YouTube gives OpenKumi a set number of uploads a day; when they are used up, an upload waits for the next day by itself.">
        <Row title="New videos go up as" description="Who can watch a video once it is up. You can change it on each card before you say yes." control={<Select label="New videos go up as" value={settings.privacy ?? 'public'} options={PRIVACIES} onChange={(privacy) => quiet({ privacy })} />} />
        <Row title="Tell subscribers" description="YouTube lets subscribers know when a public video goes up." control={<Switch label="Tell subscribers" checked={settings.notify !== false} onChange={(notify) => quiet({ notify })} />} />
        <Row title="Made for kids" description="YouTube asks this of every video. A video made for kids has no comments and no personalised ads." control={<Select label="Made for kids" value={settings.forKids ? 'yes' : 'no'} options={[['no', 'No'], ['yes', 'Yes']] as const} onChange={(v) => quiet({ forKids: v === 'yes' })} />} />
        <Row
          title="AI-altered content"
          description={`Realistic people, places or events made or changed with AI must be marked. ${settings.altered === 'yes' || settings.altered === 'no' ? 'Every video says what you pick here.' : `${bot.name} says it for each video, and the card shows its answer.`}`}
          control={<Select label="AI-altered content" value={settings.altered ?? 'bot'} options={[['bot', `${bot.name} says`], ['yes', 'Always yes'], ['no', 'Always no']] as const} onChange={(altered) => quiet({ altered })} />}
        />
        <Row title="Playlist for videos" control={<Select label="Playlist for videos" value={settings.playlist ?? ''} options={lists} onChange={(playlist) => quiet({ playlist })} />} />
        <Row title="Playlist for Shorts" control={<Select label="Playlist for Shorts" value={settings.shortsPlaylist ?? ''} options={lists} onChange={(shortsPlaylist) => quiet({ shortsPlaylist })} />} />
        <Row
          title="Category and language"
          control={
            <span className="power-pair">
              <Select label="Category" value={settings.category ?? '22'} options={(view.youtube?.categories ?? []).map((c) => [c.id, c.name] as const)} onChange={(category) => quiet({ category })} />
              <Select label="Language" value={settings.language ?? ''} options={[['', 'Not said'] as const, ...(view.youtube?.languages ?? []).map((l) => [l.id, l.name] as const)]} onChange={(language) => quiet({ language })} />
            </span>
          }
        />
        <Row
          title={`Say it was ${bot.name}`}
          description={signed ? 'Ends each description with this line.' : `Descriptions end without saying ${bot.name} uploaded the video.`}
          control={<Switch label={`Say it was ${bot.name}`} checked={signed} onChange={(on) => quiet({ signature: on ? `Uploaded by ${bot.name}, an assistant` : '' })} />}
        >
          {signed && <Field className="set-input set-line" label="The line it ends with" value={settings.signature ?? ''} onCommit={(signature) => change({ signature })} />}
        </Row>
        {settings.actions.upload === 'own' && (
          <Row title="At most" description="A stop in case something goes wrong: past this many uploads in a day, each one is asked about." control={<Select label="At most" value={settings.uploadsPerDay ?? 3} options={PER_DAY.map((n) => [n, `${count(n, 'upload')} a day`] as const)} onChange={(uploadsPerDay) => quiet({ uploadsPerDay })} />} />
        )}
      </Section>
      <Section title="Reading">
        <Row title="Comments" description={`The comments under your videos. Off, ${bot.name} neither reads nor answers them.`} control={<Switch label="Comments" checked={settings.comments !== false} onChange={(comments) => quiet({ comments })} />} />
        {settings.comments !== false && <NewCommentRow bot={bot} power={power} />}
        <Row title="Analytics" description="Views, watch time, how long people watch, and where they come from. Never what the channel earns." control={<Switch label="Analytics" checked={settings.analytics !== false} onChange={(analytics) => quiet({ analytics })} />} />
      </Section>
    </>
  )
}

/** Who can watch new videos, and whether each upload is asked about: the two things picked when YouTube is activated. */
function UploadChoices({ bot, view, change }: { bot: Bot; view: PowerSettingsView; change: (patch: Record<string, unknown>) => void }) {
  const privacy = view.settings.privacy ?? 'public'
  const upload = view.settings.actions.upload ?? 'ask'
  const ABOUT = { public: 'Everyone can find and watch them.', unlisted: 'Only people with the link.', private: 'Only you, until you change it in YouTube Studio.' }
  return (
    <>
      <p className="pick-head">New videos go up as</p>
      <div className="power-choices" role="radiogroup" aria-label="New videos go up as">
        {PRIVACIES.map(([id, name]) => (
          <button key={id} role="radio" aria-checked={privacy === id} className={`power-choice ${privacy === id ? 'on' : ''}`} onClick={() => privacy !== id && change({ privacy: id })}>
            <span className="question-mark">{privacy === id && <Icon name="check" size={11} />}</span>
            <strong>
              {name}
              {id === 'public' && <span className="pill">Default</span>}
            </strong>
            <span className="power-choice-about">{ABOUT[id]}</span>
          </button>
        ))}
      </div>
      <p className="pick-head">Uploads</p>
      <div className="power-choices" role="radiogroup" aria-label="Uploads">
        {(
          [
            ['ask', 'Ask me first', 'Each upload waits on a card with the video, for your yes.'],
            ['own', 'On its own', `${bot.name} uploads when you ask it to, or when an automation does, up to a few a day.`],
          ] as const
        ).map(([id, name, about]) => (
          <button key={id} role="radio" aria-checked={upload === id} className={`power-choice ${upload === id ? 'on' : ''}`} onClick={() => upload !== id && change({ actions: { upload: id } })}>
            <span className="question-mark">{upload === id && <Icon name="check" size={11} />}</span>
            <strong>
              {name}
              {id === 'ask' && <span className="pill">Default</span>}
            </strong>
            <span className="power-choice-about">{about}</span>
          </button>
        ))}
      </div>
    </>
  )
}

const DAYS: readonly (readonly [number, string])[] = [
  [30, 'Last 30 days'],
  [90, 'Last 90 days'],
  [365, 'Last year'],
  [0, 'All mail'],
]
const LIMITS = [5, 10, 20, 50, 100] as const

/** Apple Calendar's own settings: the calendars, where new events go, and what the bot reads in one. */
function CalendarSettings({ bot, power, view, change }: { bot: Bot; power: Superpower; view: PowerSettingsView; change: (patch: Record<string, unknown>) => Promise<void> }) {
  const { settings } = view
  const changeable = (settings.calendars ?? []).filter((c) => c.changes)
  const quiet = (patch: Record<string, unknown>) => void change(patch).catch(() => {})
  return (
    <Section title="Calendars">
      <CalendarTable bot={bot} calendars={settings.calendars ?? []} change={quiet} where={power.signInWith?.name} />
      {changeable.length > 0 && (
        <Row
          title="New events go to"
          description="When you don’t say which calendar."
          control={<Select label="New events go to" value={settings.newEventsTo ?? changeable[0].id} options={changeable.map((c) => [c.id, c.name] as const)} onChange={(newEventsTo) => quiet({ newEventsTo })} />}
        />
      )}
      <Row
        title="What it reads in an event"
        description={`Only busy times keeps titles, places, notes and guests from ${bot.name}: it sees when you’re free, nothing more.`}
        control={
          <div className="segmented" role="group" aria-label="What it reads in an event">
            {[
              [false, 'Everything'],
              [true, 'Only busy times'],
            ].map(([busy, name]) => (
              <button key={String(busy)} className={!!settings.busyOnly === busy ? 'active' : ''} aria-pressed={!!settings.busyOnly === busy} onClick={() => quiet({ busyOnly: busy })}>
                {name}
              </button>
            ))}
          </div>
        }
      />
      {view.reading && <ReadingRow bot={bot} power={power} view={view} />}
    </Section>
  )
}

/**
 * New mail starting the bot by itself: an automation that watches the mailbox's search. OpenKumi
 * looks every few minutes without a model, tells mails apart by their own ids, and only wakes the
 * bot when one arrived. Made here in one press; what it says and how often it looks is changed
 * under Automations like any other.
 */
function NewMailRow({ bot, power, folders }: { bot: Bot; power: Superpower; folders: NonNullable<PowerSettings['folders']> }) {
  const tool = `mcp__${power.id}__search_mail`
  const inbox = folders.find((f) => f.use === 'inbox' && f.reads)
  // The one made here, or one like it: a watch for new mail in the inbox. Any other watch on the search is its own thing.
  const made = useStore((s) => s.automations).find((a) => a.botId === bot.id && a.trigger.kind === 'watch' && a.trigger.watch.on === 'tool' && a.trigger.watch.tool === tool && a.trigger.watch.only === 'new' && Object.keys(a.trigger.watch.arguments).every((key) => key === 'folder') && (a.trigger.watch.arguments.folder ?? inbox?.path) === inbox?.path)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const make = () => {
    setBusy(true)
    setError('')
    api('POST', '/api/automations', {
      botId: bot.id,
      title: `New mail (${power.name})`,
      prompt: 'New mail arrived in my inbox. Read the new mails and tell me, in a line each, who wrote and what they want from me. Do nothing else with them.',
      trigger: { kind: 'watch', watch: { on: 'tool', tool, arguments: { folder: inbox?.path }, track: ['id'], only: 'new', every: 5 } },
      onlyNews: true,
    })
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false))
  }
  return (
    <Row
      title="When mail arrives"
      description={
        made
          ? `${bot.name} starts by itself when new mail comes into your inbox: “${made.title}”${made.enabled ? '' : ', which is paused'}. What it does then, and how often OpenKumi looks, is under Automations.`
          : `${bot.name} can start by itself when new mail comes into your inbox. OpenKumi looks every 5 minutes, without a model, and only wakes ${bot.name} when a mail arrived: reading or filing mail away starts nothing.`
      }
      status={error || undefined}
      control={
        made ? (
          <a className="button" href={`#/automations/${encodeURIComponent(made.id)}`}>Open the automation</a>
        ) : (
          <button disabled={busy || !inbox || !bot.superpowers.includes(power.id)} title={inbox ? undefined : `${bot.name} does not read your inbox`} onClick={make}>
            <Icon name="bolt" size={13} /> Make an automation
          </button>
        )
      }
    />
  )
}

/** A mailbox's own settings: what happens to a mail the bot writes, and what it reads. Gmail has labels where iCloud Mail has folders. */
function MailSettings({ bot, power, view, change }: { bot: Bot; power: Superpower; view: PowerSettingsView; change: (patch: Record<string, unknown>) => Promise<void> }) {
  const { settings } = view
  const labels = !!power.signInWith
  const quiet = (patch: Record<string, unknown>) => void change(patch).catch(() => {})
  const signed = !!settings.signature
  return (
    <>
      <Section title="Sending">
        <SendingChoice bot={bot} value={settings.sending} set={(sending) => quiet({ sending })} app={labels ? power.name : undefined} />
        {settings.sending === 'own' && (
          <div className="power-sub">
            <SendToList bot={bot} view={view} change={change} first={power.signInWith?.name} />
            <Row
              title="Anyone else"
              description={`Someone ${bot.name} hasn’t written to with your OK before.`}
              control={<Select label="Anyone else" value={settings.otherwise ?? 'ask'} options={[['ask', 'Ask me each time'], ['drafts', 'Drafts only']] as const} onChange={(otherwise) => quiet({ otherwise })} />}
            />
            <Row
              title="At most"
              description="A stop in case something goes wrong: past it, each mail is asked about."
              control={<Select label="At most" value={settings.dailyLimit ?? 20} options={LIMITS.map((n) => [n, `${n} mails a day`] as const)} onChange={(dailyLimit) => quiet({ dailyLimit })} />}
            />
          </div>
        )}
        {(view.sendsAs?.length ?? 0) > 0 && (
          <Row
            title="Send as"
            description="Any address your mailbox sends from."
            control={<Select label="Send as" value={settings.sendAs ?? view.sendsAs![0].address} options={view.sendsAs!.map((a) => [a.address, a.address] as const)} onChange={(sendAs) => quiet({ sendAs })} />}
          />
        )}
        <Row
          title={`Say it was ${bot.name}`}
          description={signed ? 'Ends each mail with this line.' : `Mails ${bot.name} writes end without saying it wrote them.`}
          control={<Switch label={`Say it was ${bot.name}`} checked={signed} onChange={(on) => quiet({ signature: on ? `Sent by ${bot.name}` : '' })} />}
        >
          {signed && <Field className="set-input set-line" label="The line it ends with" value={settings.signature ?? ''} onCommit={(signature) => change({ signature })} />}
        </Row>
        {labels && (
          <Row
            title={`Add my ${power.name} signature`}
            description={`The one you set in ${power.name}, under what ${bot.name} wrote.`}
            control={<Switch label={`Add my ${power.name} signature`} checked={!!settings.ownSignature} onChange={(ownSignature) => quiet({ ownSignature })} />}
          />
        )}
      </Section>
      <Section title="Reading">
        {labels ? (
          <Row title="Labels it reads" description={`${bot.name} reads a mail that has one of the ticked labels. Mail in a category, in Spam or in Trash that is not ticked stays hidden, whatever else it has. Reading a mail never marks it as read.`}>
            <FolderChips folders={settings.folders ?? []} change={quiet} />
          </Row>
        ) : (
          <Row title="Folders it reads" description="A folder it doesn’t read doesn’t exist for it. Reading a mail never marks it as read.">
            <FolderChips folders={settings.folders ?? []} change={quiet} />
          </Row>
        )}
        <Row title="How far back" control={<Select label="How far back" value={settings.days ?? 90} options={DAYS} onChange={(days) => quiet({ days })} />} />
        {!labels && <Row title="Attachments" description={`Opens the ones a task needs; copies go to ${bot.name}’s files/inbox.`} control={<Switch label="Attachments" checked={settings.files !== false} onChange={(files) => quiet({ files })} />} />}
        {!labels && <NewMailRow bot={bot} power={power} folders={settings.folders ?? []} />}
        {view.reading && <ReadingRow bot={bot} power={power} view={view} />}
      </Section>
    </>
  )
}

/**
 * Everything the owner sets for a bot's use of a superpower that is active for it: its own
 * settings, the choice for each action, and, for one activated with a password, its sign-in.
 */
export function PowerSettingsSections({ bot, power, replace }: { bot: Bot; power: Superpower; replace: () => void }) {
  const { view, error, change } = usePowerSettings(bot.id, power.id, !!power.builtin)
  const actions = power.actions ?? []
  if (!view) return error ? <div className="notice error">{error}</div> : null
  const set = (id: string, value: Allowance) => void change({ actions: { [id]: value } }).catch(() => {})
  const name = power.password ? passwordName(power.password.name, bot.name) : ''
  return (
    <>
      {error && <div className="notice error">{error}</div>}
      {power.builtin === 'calendar' && <CalendarSettings bot={bot} power={power} view={view} change={change} />}
      {power.builtin === 'mail' && <MailSettings bot={bot} power={power} view={view} change={change} />}
      {power.builtin === 'search-console' && <SiteSettings bot={bot} power={power} view={view} />}
      {power.builtin === 'youtube' && <YouTubeSettings bot={bot} power={power} view={view} change={change} />}
      {power.posts && <NewPostsSettings bot={bot} power={power} view={view} change={change} />}
      {actions.length > 0 && (
        <Section title={power.builtin === 'mail' ? 'Tidying' : `What ${bot.name} may do`} note={power.builtin === 'youtube' ? `${bot.name} can’t delete videos or change the channel itself. Do that in YouTube Studio.` : undefined}>
          {actions.map((action) => (
            <Row key={action.id} title={action.name} description={action.about || undefined} control={<Choice label={action.name} noOwn={action.noOwn} value={view.settings.actions[action.id] ?? action.default} set={(value) => set(action.id, value)} />} />
          ))}
        </Section>
      )}
      {power.password && view.account && view.mail && (
        <Section title="Sign-in">
          <Row
            title={<><Icon name="key" size={15} />{power.password.account}</>}
            description={`${view.account}, with ${view.mail.signIn === 'app-password' ? `the app password “${name}”` : 'the password of the mailbox'}. Encrypted in ${bot.name}’s vault; ${bot.name} never sees it.`}
            control={<button className="ghost" onClick={replace}>Replace password</button>}
          />
          <Row
            title={<><Icon name="plug" size={15} />Mail servers</>}
            description={`${view.mail.provider} · ${view.mail.servers ? [...new Set([view.mail.servers.imap.host, view.mail.servers.smtp.host])].join(' and ') : ''}, encrypted.${mailSource(view.mail, view.account) ? ` Learned ${mailSource(view.mail, view.account)}.` : ''} The password is tied to them: changing them asks for it again.`}
            control={<button className="ghost" onClick={replace}>Change</button>}
          />
          {view.mail.signIn === 'app-password' && view.mail.link && (
            <Row
              title={<><Icon name="power" size={15} />Revoke it at {view.mail.provider} too</>}
              description={`Deactivating forgets the password here. To be sure it works nowhere, also delete the app password at ${view.mail.provider}.`}
              control={
                <a className="button" href={view.mail.link.url} target="_blank" rel="noreferrer">
                  {view.mail.link.label}
                </a>
              }
            />
          )}
        </Section>
      )}
      {power.password && view.account && !view.mail && (
        <Section title="Sign-in">
          <Row
            title={<><Icon name="key" size={15} />{power.password.account}</>}
            description={`${view.account}, with the app-specific password “${name}”. Encrypted in ${bot.name}’s vault; ${bot.name} never sees it.`}
            control={<button className="ghost" onClick={replace}>Replace password</button>}
          />
          <Row
            title={<><Icon name="power" size={15} />Revoke it at Apple too</>}
            description="Deactivating forgets the password here. To be sure it works nowhere, also delete it at Apple. Changing your Apple Account password deletes every app password at once."
            control={
              <a className="button" href={power.password.link.url} target="_blank" rel="noreferrer">
                {power.password.link.label}
              </a>
            }
          />
        </Section>
      )}
      {power.signInWith && view.account && (
        <Section title="Sign-in">
          <Row
            title={<><Icon name="key" size={15} />{power.signInWith.name} Account</>}
            description={`${view.account}. The sign-in is encrypted in ${bot.name}’s vault; ${bot.name} never sees it.`}
            control={<button className="ghost" onClick={replace}>Sign in again</button>}
          />
          <Row
            title={<><Icon name="power" size={15} />Remove OpenKumi at {power.signInWith.name} too</>}
            description={`Deactivating forgets the sign-in here. To be sure it works nowhere, also remove OpenKumi under your ${power.signInWith.name} Account’s connections.`}
            control={
              <a className="button" href={power.signInWith.manage} target="_blank" rel="noreferrer">
                Open {new URL(power.signInWith.manage).host}
              </a>
            }
          />
        </Section>
      )}
    </>
  )
}

/**
 * Activating a superpower by signing in with an account at the service's maker (Google), or signing
 * it in again. One button opens the sign-in in the owner's own browser, and the OpenKumi app on this
 * computer waits for it to come back. What the account has (calendars, labels) is then chosen from
 * before the superpower is active, and once it is, the service's own questions about reading are
 * put to the owner right here, so the bot does not run into them later. Giving up leaves nothing behind.
 */
export function AccountActivate({ bot, power, again, close }: { bot: Bot; power: Superpower; again: boolean; close: () => void }) {
  const sign = power.signInWith!
  const [step, setStep] = useState<'ask' | 'browser' | 'pick' | 'reading' | 'done'>('ask')
  const [page, setPage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [settled, setSettled] = useState(false)
  const live = usePowerSettings(bot.id, power.id)
  const path = `/api/bots/${bot.id}/superpowers/${power.id}`
  const canWait = !!desktop?.listenForSignIn

  // The browser came back by way of the app, and the environment finished the sign-in, or said why not.
  // Only the sign-in this popup started is its to hear of.
  useEffect(
    () =>
      onSignInReturned((problem, url) => {
        if (step !== 'browser' || !page || stateOf(url) !== stateOf(page)) return
        if (problem) return void (setError(problem), setStep('ask'))
        setStep(again ? 'done' : 'pick')
      }),
    [step, again, page],
  )

  const begin = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      // Whose bots the window shows now: the sign-in is theirs, whoever it shows by the time the browser comes back.
      const server = serverNow()
      // The app waits on this computer for the browser to come back, and says where.
      const redirect = await desktop.listenForSignIn!()
      const { url } = await api<{ url: string }>('POST', `${path}/login`, { via: 'app', redirect })
      if (serverNow() !== server) throw new Error('You switched to other bots while signing in. Start the sign-in again.')
      // It takes only the way back of the sign-in that was just started.
      startedHere(url, server)
      await desktop.listenForSignIn!(stateOf(url))
      setPage(url)
      // Opens in the computer's own browser.
      window.open(url)
      setStep('browser')
    } catch (e) {
      setError(reason(e))
    } finally {
      setBusy(false)
    }
  }
  const activate = () => {
    setBusy(true)
    setError('')
    api('PUT', path, { on: true }).then(
      () => (setBusy(false), setStep(live.view?.reading ? 'reading' : 'done')),
      (e: Error) => (setError(e.message), setBusy(false)),
    )
  }
  const cancel = () => {
    // One that was being activated goes with what was kept for it; an active one stays signed in as it was.
    if (step === 'ask' || step === 'browser' || step === 'pick') void api('DELETE', `${path}/login`).catch(() => {})
    close()
  }
  const change = (patch: Record<string, unknown>) => void live.change(patch).catch((e: Error) => setError(e.message))
  const shown = live.view
  const title = again ? `Sign ${bot.name} in to ${power.name} again` : `Activate ${power.name} for ${bot.name}`

  return createPortal(
    <Dialog title={title} close={cancel} wide>
      <div className="form activate">
        {step === 'ask' && (
          <>
            <div className="activate-head">
              <span className="power-tile card" aria-hidden>
                {power.icon ? <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(power.icon)}`} alt="" /> : power.name.slice(0, 1)}
              </span>
              <p>{power.tagline}</p>
            </div>
            <p className="muted">
              {again ? `${bot.name} is not signed in to ${power.name} any more.` : `${bot.name} signs in to ${power.name} with your ${sign.name} Account. ${power.builtin === 'search-console' ? 'You see the sites it reads before it is active.' : power.builtin === 'youtube' ? 'You pick the channel on Google’s page, then who can watch new videos and whether each upload is asked about.' : 'You pick what it may see and do before it is active.'}`}
            </p>
            {error && <div className="notice error">{error}</div>}
            {!sign.ready ? (
              <div className="notice">This copy of OpenKumi was built without what signing in with {sign.name} needs. Use a released version of OpenKumi.</div>
            ) : !canWait ? (
              <div className="notice">Signing in with {sign.name} needs the latest OpenKumi app on this computer. Update it, then try again.</div>
            ) : (
              <div className="sign-in-choices">
                <button className="primary" disabled={busy} onClick={() => void begin()}>
                  <strong>Sign in with {sign.name}</strong>
                  <span>Opens your browser. Pick the account, allow what it asks, and you are back here.</span>
                </button>
              </div>
            )}
            <div className="actions">
              <span className="grow" />
              <button className="ghost" onClick={cancel}>Cancel</button>
            </div>
          </>
        )}
        {step === 'browser' && (
          <>
            <p className="activate-wait"><span className="spinner" /> Finish signing in with {sign.name} in your browser. This updates by itself when you are done.</p>
            <div className="actions">
              <button onClick={cancel}>Cancel</button>
              <button onClick={() => window.open(page)}>Open the page again</button>
            </div>
          </>
        )}
        {step === 'pick' && (
          <>
            {!shown?.account ? (
              <p className="activate-wait"><span className="spinner" /> Looking at what the account has…</p>
            ) : (
              <>
                <p className="activate-done">
                  <Icon name="check" size={16} /> Signed in as {shown.account}.
                </p>
                {power.builtin === 'calendar' && (
                  <>
                    <p className="muted">Pick what {bot.name} may use. A calendar it doesn’t see doesn’t exist for it: not its events, not its name.</p>
                    <div className="set-group">
                      <CalendarTable bot={bot} calendars={shown.settings.calendars ?? []} change={change} where={sign.name} />
                    </div>
                    {(shown.settings.calendars ?? []).some((c) => c.changes) && (
                      <label className="pick-line">
                        New events go to
                        <Select
                          label="New events go to"
                          value={shown.settings.newEventsTo ?? ''}
                          options={(shown.settings.calendars ?? []).filter((c) => c.changes).map((c) => [c.id, c.name] as const)}
                          onChange={(newEventsTo) => change({ newEventsTo })}
                        />
                      </label>
                    )}
                  </>
                )}
                {power.builtin === 'mail' && (
                  <>
                    <p className="muted">Pick what happens to a mail {bot.name} writes. The labels it reads, and everything else, are on {power.name}’s page afterwards.</p>
                    <SendingChoice bot={bot} value={shown.settings.sending} set={(sending) => change({ sending })} app={power.name} />
                  </>
                )}
                {power.builtin === 'youtube' && shown.settings.channel && (
                  <>
                    <div className="pick-line">
                      <p className="muted grow">
                        {bot.name} uploads to <b>{shown.settings.channel.title}</b>
                        {shown.settings.channel.handle ? ` (${shown.settings.channel.handle})` : ''}.
                      </p>
                      {/* Another channel is picked on Google's page, in a sign-in of its own. */}
                      <button className="ghost" disabled={busy} onClick={() => void begin()}>Not this channel</button>
                    </div>
                    <UploadChoices bot={bot} view={shown} change={change} />
                    <p className="faint">You can change both, and everything else a video goes up with, on {power.name}’s page.</p>
                  </>
                )}
                {power.builtin === 'search-console' && (
                  <>
                    <p className="muted">{bot.name} sees these sites, as this account has them in Search Console. It only reads: it changes nothing there.</p>
                    <div className="set-group">
                      <SiteRows bot={bot} sites={shown.settings.sites ?? []} />
                    </div>
                  </>
                )}
              </>
            )}
            {error && <div className="notice error">{error}</div>}
            <div className="actions">
              <span className="grow" />
              <button className="ghost" onClick={cancel}>Cancel</button>
              <button className="primary" disabled={busy || !shown?.account} onClick={activate}>Activate superpower</button>
            </div>
          </>
        )}
        {step === 'reading' && (
          <>
            <p className="activate-done">
              <Icon name="check" size={16} /> {power.name} is active for {bot.name}.
            </p>
            <p className="muted">
              One more thing: {sign.name} asks you itself before an app reads what other people {power.builtin === 'calendar' ? 'put in your calendar' : 'sent you'}. Pick “Always allow this tool” and it stops asking for 90 days, which {sign.name} has no way to take back sooner; otherwise it asks whenever {bot.name} reads.
            </p>
            <ReadingQuestions bot={bot} power={power} settled={() => setSettled(true)} />
            <div className="actions">
              <span className="grow" />
              <button className={settled ? 'primary' : 'ghost'} onClick={close}>{settled ? 'Done' : 'Not now'}</button>
            </div>
          </>
        )}
        {step === 'done' && (
          <>
            <p className="activate-done">
              <Icon name="check" size={16} /> {again ? `${bot.name} is signed in to ${power.name} again.` : `${power.name} is active for ${bot.name}.`}
            </p>
            {!again && <p className="faint">Everything else {bot.name} may do with it is on this page.</p>}
            <div className="actions">
              <span className="grow" />
              <button className="primary" onClick={close}>Done</button>
            </div>
          </>
        )}
      </div>
    </Dialog>,
    document.body,
  )
}

/**
 * Activating a superpower that takes an app-specific password, or giving it a new one. The owner
 * makes the password at the service, gives it here, and it is tried before it is kept; what the
 * account has (calendars, folders) is then chosen from before the superpower is active. Giving up
 * leaves nothing behind.
 */
function AppPasswordActivate({ bot, power, again, close }: { bot: Bot; power: Superpower; again: boolean; close: () => void }) {
  const sign = power.password!
  const name = passwordName(sign.name, bot.name)
  const [step, setStep] = useState<'password' | 'pick' | 'done'>('password')
  const [account, setAccount] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [view, setView] = useState<PowerSettingsView | null>(null)
  const live = usePowerSettings(bot.id, power.id)
  const shown = live.view ?? view

  const check = (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    givePassword(bot.id, power.id, account, password)
      .then((found) => {
        setView(found)
        setPassword('')
        setStep(again ? 'done' : 'pick')
      }, (e: Error) => setError(e.message))
      .finally(() => setBusy(false))
  }
  const activate = () => {
    setBusy(true)
    setError('')
    api('PUT', `/api/bots/${bot.id}/superpowers/${power.id}`, { on: true }).then(
      () => setStep('done'),
      (e: Error) => (setError(e.message), setBusy(false)),
    )
  }
  const cancel = () => {
    if (!again && step !== 'done') void giveUpPassword(bot.id, power.id).catch(() => {})
    close()
  }
  const change = (patch: Record<string, unknown>) => void live.change(patch).catch((e: Error) => setError(e.message))
  const title = again ? `A new password for ${power.name}` : `Activate ${power.name} for ${bot.name}`
  const steps = sign.steps.map((s) => s.replace('{name}', name))

  return createPortal(
    <Dialog title={title} close={cancel} wide>
      <div className="form activate">
        {step === 'password' && (
          <form className="form nested password-form" onSubmit={check}>
            <div className="activate-head">
              <span className="power-tile card" aria-hidden>
                {power.icon ? <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(power.icon)}`} alt="" /> : power.name.slice(0, 1)}
              </span>
              <p>{power.tagline}</p>
            </div>
            <ol className="password-steps">
              {steps.map((s, i) => (
                <li key={i}>
                  {s}
                  {i === 0 && (
                    <a className="button" href={sign.link.url} target="_blank" rel="noreferrer">
                      {sign.link.label} <Icon name="expand" size={12} />
                    </a>
                  )}
                </li>
              ))}
            </ol>
            <div className="password-fields">
              <label>
                {sign.account}
                <input className="set-input" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder={sign.placeholder} value={account} onChange={(e) => setAccount(e.target.value)} />
              </label>
              <label>
                {sign.password}
                <input className="set-input" type="password" autoComplete="off" spellCheck={false} placeholder="xxxx-xxxx-xxxx-xxxx" value={password} onChange={(e) => setPassword(e.target.value)} />
              </label>
            </div>
            <div className="callout warn">
              <Icon name="info" size={15} />
              <span>{sign.warning}</span>
            </div>
            <div className="callout">
              <Icon name="key" size={15} />
              <span>
                Kept encrypted in <b>{bot.name}’s vault</b>. {bot.name} never sees it, and no other bot can use it.
              </span>
            </div>
            {error && <div className="notice error">{error}</div>}
            <div className="actions">
              <span className="grow" />
              <button type="button" className="ghost" onClick={cancel}>Cancel</button>
              <button type="submit" className="primary" disabled={busy || !account.trim() || !password.trim()}>
                {busy ? 'Checking…' : 'Check and continue'}
              </button>
            </div>
          </form>
        )}
        {step === 'pick' && shown && (
          <>
            <p className="activate-done">
              <Icon name="check" size={16} /> Signed in as {shown.account}.
              {power.builtin === 'calendar' ? ` ${(shown.settings.calendars ?? []).length} calendars found.` : ` ${(shown.settings.folders ?? []).length} folders found.`}
            </p>
            {power.builtin === 'calendar' && (
              <>
                <p className="muted">Pick what {bot.name} may use. A calendar it doesn’t see doesn’t exist for it: not its events, not its name.</p>
                <div className="set-group">
                  <CalendarTable bot={bot} calendars={shown.settings.calendars ?? []} change={change} />
                </div>
                {(shown.settings.calendars ?? []).some((c) => c.changes) && (
                  <label className="pick-line">
                    New events go to
                    <Select
                      label="New events go to"
                      value={shown.settings.newEventsTo ?? ''}
                      options={(shown.settings.calendars ?? []).filter((c) => c.changes).map((c) => [c.id, c.name] as const)}
                      onChange={(newEventsTo) => change({ newEventsTo })}
                    />
                  </label>
                )}
              </>
            )}
            {power.builtin === 'mail' && (
              <>
                <p className="muted">Pick the folders {bot.name} reads, and what happens to a mail it writes. A folder it doesn’t read doesn’t exist for it.</p>
                <FolderChips folders={shown.settings.folders ?? []} change={change} />
                <SendingChoice bot={bot} value={shown.settings.sending} set={(sending) => change({ sending })} />
              </>
            )}
            {error && <div className="notice error">{error}</div>}
            <div className="actions">
              <button className="ghost" onClick={() => setStep('password')}>Back</button>
              <span className="grow" />
              <button className="ghost" onClick={cancel}>Cancel</button>
              <button className="primary" disabled={busy} onClick={activate}>Activate superpower</button>
            </div>
          </>
        )}
        {step === 'done' && (
          <>
            <p className="activate-done">
              <Icon name="check" size={16} /> {again ? `${power.name} has its new password.` : `${power.name} is active for ${bot.name}.`}
            </p>
            <p className="faint">{again ? `Delete the old one at Apple, if it is still there.` : `Everything else ${bot.name} may do with it is on this page.`}</p>
            <div className="actions">
              <span className="grow" />
              <button className="primary" onClick={close}>Done</button>
            </div>
          </>
        )}
      </div>
    </Dialog>,
    document.body,
  )
}

/** Activating a superpower that takes a password, or giving it a new one: at the one service it names, or, for a mailbox that can be anywhere, wherever its address is. */
export function PasswordActivate(props: { bot: Bot; power: Superpower; again: boolean; close: () => void }) {
  return props.power.password?.find ? <MailActivate {...props} /> : <AppPasswordActivate {...props} />
}

/** The two servers of a mailbox, as they are shown before a password is typed. */
function ServersBox({ servers }: { servers: MailServersAt }) {
  return (
    <div className="found-box">
      <div>
        <span>Incoming</span>
        <code>{servers.imap.host}</code>
        <span className="faint">{mailServerLabel(servers.imap)}</span>
      </div>
      <div>
        <span>Outgoing</span>
        <code>{servers.smtp.host}</code>
        <span className="faint">{mailServerLabel(servers.smtp)}</span>
      </div>
    </div>
  )
}

/** Who runs a mailbox, with the address it is for and where that was learned. */
function FoundHead({ found, address, change }: { found: MailFound; address: string; change?: () => void }) {
  const source = mailSource(found, address)
  return (
    <div className="found-head">
      <span className="found-letter" aria-hidden>{found.provider.slice(0, 1).toUpperCase()}</span>
      <span className="grow">
        {found.source === 'list' ? `Found it: ${found.provider}` : found.source === 'hand' ? found.provider : `Found the mail servers of ${found.provider}`}
        <small>{[address, source].filter(Boolean).join(' · ')}</small>
      </span>
      {change && <button type="button" className="ghost" onClick={change}>Change</button>}
    </div>
  )
}

const ENCRYPTIONS = [['tls', 'TLS'], ['starttls', 'STARTTLS']] as const

/**
 * Activating Email, whose mailbox can be at any provider, or giving it a new password. The owner
 * gives only the address; OpenKumi finds the servers and shows them, with where it learned them,
 * before any password is typed. A provider that takes no password, or has a superpower of its own,
 * is said so and nothing is sent to it. The servers are typed in only when the owner asks for that,
 * or nothing was found. The password is tried on both servers before it is kept.
 */
function MailActivate({ bot, power, again, close }: { bot: Bot; power: Superpower; again: boolean; close: () => void }) {
  const sign = power.password!
  const name = passwordName(sign.name, bot.name)
  const [step, setStep] = useState<'address' | 'password' | 'hand' | 'stop' | 'pick' | 'done'>('address')
  const [address, setAddress] = useState('')
  const [found, setFound] = useState<MailFound | null>(null)
  const [password, setPassword] = useState('')
  const [user, setUser] = useState('')
  const [hand, setHand] = useState({ imapHost: '', imapPort: '993', imapHow: 'tls', smtpHost: '', smtpPort: '587', smtpHow: 'starttls' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [view, setView] = useState<PowerSettingsView | null>(null)
  const live = usePowerSettings(bot.id, power.id)
  // The check of a password that is under way: giving up waits for it, so that what it keeps is given up too.
  const checking = useRef<Promise<unknown> | null>(null)
  const shown = live.view ?? view
  const domain = address.trim().split('@').pop() ?? ''

  /** The fields for setting it up by hand, filled with what is known, or the usual names when nothing is. */
  const byHand = (from: MailFound | null, at: string) => {
    const d = at.trim().split('@').pop() ?? ''
    const s = from?.servers
    setHand({
      imapHost: s?.imap.host ?? (d ? `imap.${d}` : ''),
      imapPort: String(s?.imap.port ?? 993),
      imapHow: s && !s.imap.secure ? 'starttls' : 'tls',
      smtpHost: s?.smtp.host ?? (d ? `smtp.${d}` : ''),
      smtpPort: String(s?.smtp.port ?? 587),
      smtpHow: s?.smtp.secure ? 'tls' : 'starttls',
    })
    setUser(from?.user || at.trim())
    setError('')
    setStep('hand')
  }

  // A new password for one that is active: the account and its servers are the ones it has.
  const kept = again ? live.view : null
  useEffect(() => {
    if (!kept?.account || !kept.mail || found) return
    setAddress(kept.account)
    setFound(kept.mail)
    setStep('password')
  }, [kept, found])

  const lookUp = (e?: FormEvent) => {
    e?.preventDefault()
    setBusy(true)
    setError('')
    findMail(bot.id, power.id, address.trim())
      .then((next) => {
        setFound(next)
        setPassword('')
        if (next.signIn === 'none' || next.signIn === 'no-imap' || next.signIn === 'superpower') setStep('stop')
        else if (next.servers) setStep('password')
        else byHand(next, address)
      }, (e: Error) => setError(e.message))
      .finally(() => setBusy(false))
  }
  const give = (servers: MailServersAt, as: string, source: MailFound['source']) => {
    setBusy(true)
    setError('')
    checking.current = givePassword(bot.id, power.id, address.trim(), password, { servers, user: as, source })
      .then((next) => {
        setView(next)
        setPassword('')
        setStep(again ? 'done' : 'pick')
      }, (e: Error) => setError(e.message))
      .finally(() => (setBusy(false), (checking.current = null)))
  }
  const check = (e: FormEvent) => {
    e.preventDefault()
    if (found?.servers) give(found.servers, found.user, found.source)
  }
  const checkHand = (e: FormEvent) => {
    e.preventDefault()
    give({ imap: { host: hand.imapHost.trim(), port: Number(hand.imapPort), secure: hand.imapHow === 'tls' }, smtp: { host: hand.smtpHost.trim(), port: Number(hand.smtpPort), secure: hand.smtpHow === 'tls' } }, user.trim() || address.trim(), 'hand')
  }
  const activate = () => {
    setBusy(true)
    setError('')
    api('PUT', `/api/bots/${bot.id}/superpowers/${power.id}`, { on: true }).then(
      () => setStep('done'),
      (e: Error) => (setError(e.message), setBusy(false)),
    )
  }
  const cancel = () => {
    if (!again && step !== 'done') void (checking.current ?? Promise.resolve()).then(() => giveUpPassword(bot.id, power.id)).catch(() => {})
    close()
  }
  const change = (patch: Record<string, unknown>) => void live.change(patch).catch((e: Error) => setError(e.message))
  const startOver = () => (setFound(null), setPassword(''), setError(''), setStep('address'))
  const title = step === 'hand' ? `Set up ${power.name} by hand` : again ? `A new password for ${power.name}` : `Activate ${power.name} for ${bot.name}`
  const app = found?.signIn === 'app-password'
  const vault = (
    <div className="callout">
      <Icon name="key" size={15} />
      <span>
        Kept encrypted in <b>{bot.name}’s vault</b>. {bot.name} never sees it, and no other bot can use it.
      </span>
    </div>
  )

  return createPortal(
    <Dialog title={title} close={cancel} wide>
      <div className="form activate">
        {step === 'address' && (again ? (
          live.error || (live.view && !live.view.mail) ? <div className="notice error">{live.error || `${power.name} has no account for ${bot.name} any more. Deactivate it and activate it again.`}</div> : <p className="activate-wait"><span className="spinner" /> Looking at the account…</p>
        ) : (
          <form className="form nested password-form" onSubmit={lookUp}>
            <div className="activate-head">
              <span className="power-tile card" aria-hidden>
                {power.icon ? <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(power.icon)}`} alt="" /> : power.name.slice(0, 1)}
              </span>
              <p>{power.tagline}</p>
            </div>
            <label>
              {sign.account}
              <input className="set-input mail-field" type="email" autoFocus autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder={sign.placeholder} value={address} disabled={busy} onChange={(e) => setAddress(e.target.value)} />
            </label>
            <div className="callout">
              <Icon name="info" size={15} />
              <span>OpenKumi finds your mail servers from the part after the @. Your password is asked next, once you have seen where it goes.</span>
            </div>
            {error && <div className="notice error">{error}</div>}
            <div className="actions">
              <button type="button" className="ghost" disabled={busy || !address.includes('@')} onClick={() => (setFound(null), byHand(null, address))}>Set up by hand</button>
              <span className="grow" />
              <button type="button" className="ghost" onClick={cancel}>Cancel</button>
              <button type="submit" className="primary" disabled={busy || !address.trim()}>{busy ? 'Looking…' : 'Continue'}</button>
            </div>
          </form>
        ))}
        {step === 'password' && found?.servers && (
          <form className="form nested password-form" onSubmit={check}>
            <FoundHead found={found} address={address.trim()} change={busy ? undefined : () => byHand(found, address)} />
            <ServersBox servers={found.servers} />
            {app && found.steps.length > 0 && (
              <ol className="password-steps">
                {found.steps.map((s, i) => (
                  <li key={i}>
                    {s.replace('{name}', name)}
                    {i === 0 && found.link && (
                      <a className="button" href={found.link.url} target="_blank" rel="noreferrer">
                        {found.link.label} <Icon name="expand" size={12} />
                      </a>
                    )}
                  </li>
                ))}
              </ol>
            )}
            <label>
              {found.password}
              <input className="set-input mail-field" type="password" autoFocus autoComplete="off" spellCheck={false} placeholder={app ? 'Paste it here' : 'The password of this mailbox'} value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            {!app && (
              <div className="callout warn">
                <Icon name="info" size={15} />
                <span>This is most likely the mailbox’s own password, which opens everything in it. If your provider lets you make an app password, make one for OpenKumi and use that instead.</span>
              </div>
            )}
            {vault}
            {error && <div className="notice error">{error}</div>}
            <div className="actions">
              {!again && <button type="button" className="ghost" disabled={busy} onClick={startOver}><Icon name="back" size={14} /> Back</button>}
              <span className="grow" />
              <button type="button" className="ghost" onClick={cancel}>Cancel</button>
              <button type="submit" className="primary" disabled={busy || !password.trim()}>{busy ? 'Checking…' : 'Check and continue'}</button>
            </div>
          </form>
        )}
        {step === 'hand' && (
          <form className="form nested password-form" onSubmit={checkHand}>
            {found?.source === 'none' && (
              <div className="notice">OpenKumi found no mail servers for <b>{domain}</b>. Your provider’s help page lists them, often under “IMAP settings”.</div>
            )}
            <div className="password-fields">
              <label>
                {sign.account}
                <input className="set-input" type="email" autoComplete="off" spellCheck={false} placeholder={sign.placeholder} value={address} disabled={again} onChange={(e) => (user.trim() === address.trim() && setUser(e.target.value), setAddress(e.target.value))} />
              </label>
              <label>
                User name
                <input className="set-input" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="Usually the whole address" value={user} onChange={(e) => setUser(e.target.value)} />
              </label>
            </div>
            {(['imap', 'smtp'] as const).map((kind) => (
              <div key={kind} className="hand-server">
                <div className="hand-title">{kind === 'imap' ? 'Incoming mail (IMAP)' : 'Outgoing mail (SMTP)'}</div>
                <div className="hand-grid">
                  <label>
                    Server
                    <input className="set-input" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder={kind === 'imap' ? 'imap.example.com' : 'smtp.example.com'} value={hand[`${kind}Host`]} onChange={(e) => setHand({ ...hand, [`${kind}Host`]: e.target.value })} />
                  </label>
                  <label>
                    Port
                    <input className="set-input" inputMode="numeric" value={hand[`${kind}Port`]} onChange={(e) => setHand({ ...hand, [`${kind}Port`]: e.target.value.replace(/\D/g, '') })} />
                  </label>
                  <label>
                    Encryption
                    <Select label={`Encryption of the ${kind === 'imap' ? 'incoming' : 'outgoing'} server`} value={hand[`${kind}How`] as 'tls' | 'starttls'} options={ENCRYPTIONS} onChange={(how) => setHand({ ...hand, [`${kind}How`]: how, [`${kind}Port`]: kind === 'imap' ? (how === 'tls' ? '993' : '143') : how === 'tls' ? '465' : '587' })} />
                  </label>
                </div>
              </div>
            ))}
            <label>
              Password
              <input className="set-input mail-field" type="password" autoComplete="off" spellCheck={false} placeholder="The password of this mailbox, or an app password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <div className="callout">
              <Icon name="info" size={15} />
              <span>There is no choice without encryption: OpenKumi never sends a password over an open connection, and checks the server’s certificate.</span>
            </div>
            {vault}
            {error && <div className="notice error">{error}</div>}
            <div className="actions">
              {!again && <button type="button" className="ghost" disabled={busy} onClick={startOver}>Look it up again</button>}
              <span className="grow" />
              <button type="button" className="ghost" onClick={cancel}>Cancel</button>
              <button type="submit" className="primary" disabled={busy || !address.trim() || !password.trim() || !hand.imapHost.trim() || !hand.smtpHost.trim() || !hand.imapPort || !hand.smtpPort}>{busy ? 'Checking…' : 'Check and continue'}</button>
            </div>
          </form>
        )}
        {step === 'stop' && found && (
          <>
            <FoundHead found={found} address={address.trim()} />
            <div className="callout warn">
              <Icon name="info" size={15} />
              <span>{found.note} Nothing was sent to {found.provider}.</span>
            </div>
            <div className="actions">
              <button className="ghost" onClick={startOver}><Icon name="back" size={14} /> Try another address</button>
              <span className="grow" />
              {found.superpower ? (
                <a className="button primary" href={`#/settings/bots/${encodeURIComponent(bot.id)}/superpowers/${encodeURIComponent(found.superpower.id)}`} onClick={cancel}>Open {found.superpower.name}</a>
              ) : (
                <button className="primary" onClick={cancel}>Close</button>
              )}
            </div>
          </>
        )}
        {step === 'pick' && shown && (
          <>
            <p className="activate-done">
              <Icon name="check" size={16} /> Signed in as {shown.account}. Reading and sending work; {(shown.settings.folders ?? []).length} folders found.
            </p>
            <p className="muted">Pick the folders {bot.name} reads, and what happens to a mail it writes. A folder it doesn’t read doesn’t exist for it.</p>
            <FolderChips folders={shown.settings.folders ?? []} change={change} />
            <SendingChoice bot={bot} value={shown.settings.sending} set={(sending) => change({ sending })} />
            {error && <div className="notice error">{error}</div>}
            <div className="actions">
              <span className="grow" />
              <button className="ghost" onClick={cancel}>Cancel</button>
              <button className="primary" disabled={busy} onClick={activate}>Activate superpower</button>
            </div>
          </>
        )}
        {step === 'done' && (
          <>
            <p className="activate-done">
              <Icon name="check" size={16} /> {again ? `${power.name} has its new password.` : `${power.name} is active for ${bot.name}.`}
            </p>
            <p className="faint">{again ? (found?.signIn === 'app-password' ? `Delete the old one at ${found.provider}, if it is still there.` : '') : `Everything else ${bot.name} may do with it is on this page.`}</p>
            <div className="actions">
              <span className="grow" />
              <button className="primary" onClick={close}>Done</button>
            </div>
          </>
        )}
      </div>
    </Dialog>,
    document.body,
  )
}
