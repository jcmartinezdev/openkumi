// Types shared by the server and the web UI. Import with `import type` only.
import type { ArtifactCard, ArtifactSummary } from './artifacts'
export type * from './artifacts'
import type { LoginItem } from './desktop'
import type { Language } from './i18n'

/** How hard a model should think. Empty leaves it to the model's own default. Which levels a model takes varies. */
export type Effort = '' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'

/** One model a provider offers. The first in a provider's list is the one it uses by default. */
export interface ModelInfo {
  /** What the provider calls it. */
  id: string
  /** Its name for people, with its version when the provider tells it: "Claude Opus 5.5". */
  name: string
  description?: string
  /** The reasoning levels it takes, lightest first. Missing when the provider does not say. */
  efforts?: Exclude<Effort, ''>[]
  /** The level it uses when none is chosen, when the provider tells it. */
  defaultEffort?: Exclude<Effort, ''>
  /** An earlier model of a kind that has a newer one: kept out of the way until asked for. */
  older?: boolean
}

/**
 * What a bot, or a single run, works on: a provider, one of its models (empty for the provider's
 * default, so it follows that if it changes) and how hard the model thinks.
 */
export interface RunsOn {
  provider: string
  model: string
  effort: Effort
}

/**
 * A bot is a folder (see server/bots.ts). These fields are what its owner controls: they live in
 * bot.md, next to the list of its superpowers, where the bot itself cannot write.
 * What the bot knows (its instructions, memory and files) lives in its workspace instead.
 */
export interface Bot {
  /**
   * Also the name of the bot's folder. Made from the name the bot was given first, and changed only
   * when its owner changes it (POST /api/bots/:id/move).
   */
  id: string
  /**
   * The ids it had before, the latest first. They still reach it: other bots' notes, automations and
   * links from before name it that way. Missing from servers from before ids could change.
   */
  formerIds?: string[]
  /** Which starter supplied the first prompts. Confers no access. */
  templateId?: string
  name: string
  emoji: string
  /**
   * What the bot is for, in a line. The other bots are told it, so they know what to pass on to it.
   * The owner's, like the rules: no bot can change how the others see it, but the main assistant
   * when the owner asks it to (update_bot).
   */
  description: string
  /** Rules from the owner. The bot reads them on every turn and cannot change them. */
  rules: string
  provider: string
  /** Empty string means "use the provider's default model". */
  model: string
  effort: Effort
  webSearch: boolean
  /** Run this bot's browser without a visible window (it is still viewable in the UI). */
  headless: boolean
  /** Ids of the superpowers switched on for this bot. */
  superpowers: string[]
  /** How its mascot looks. The mascot holds a sign with `emoji` on it. */
  look: Look
  /** The voice it speaks with on a call (see Call), by name. Empty means the usual one. */
  voice: string
  /** Set while the bot's model is choosing its look, just after the bot was made. */
  choosingLook?: boolean
  /**
   * Whether it sends proactive updates (see ProactiveState), and how often it looks. Until its owner
   * chooses, the main assistant does and the other bots do not. Missing from older servers.
   */
  proactive?: { on: boolean; pace: ProactivePace }
  createdAt: number
}

/**
 * How often a bot looks for something to tell its owner unasked: so many times a day (0.5 is every
 * other day), or 'auto', which starts at twice a day and follows how often its updates are taken up.
 */
export type ProactivePace = 'auto' | 0.5 | 1 | 2 | 3 | 4

/**
 * What stands over a proactive update: a message a bot wrote to its owner without being asked,
 * after looking over their conversation and its notes (server/proactive.ts). `because` are the
 * messages of the conversation it goes back to, by item id; `thing` is the open thing it is about,
 * which the owner can have the bot stop following (`stopped` once they did); `searched` says that
 * the web was looked at for it, and `sources` are the pages it names.
 */
export interface ProactiveMark {
  because: number[]
  thing?: string
  stopped?: boolean
  searched?: boolean
  sources?: { title: string; url: string }[]
}

/** Something a bot keeps an eye on for its owner, to come back to unasked: a deadline, something left unfinished, news they asked about. */
export interface ProactiveThing {
  id: string
  title: string
  /** What there is to know about it, in a line. */
  note: string
  /** When it is due, as the bot noted it ("2026-12-05", or with a time "2026-12-05T18:30"), or empty. */
  due: string
  /** When the bot looks at it again, or null. */
  lookAt: number | null
  /** The messages of the conversation it comes from, by item id; none when it comes from the bot's notes. */
  because: number[]
  /** When the message it comes from was written, or null when it comes from the bot's notes. */
  since: number | null
  /** The conversation that message is in, to show it from there. Missing when it comes from the bot's notes, and from servers before 0.0.18. */
  threadId?: string
  /** When the bot last wrote to its owner about it, or null. */
  raisedAt: number | null
  createdAt: number
}

/** How the owner took a proactive update, as the weekly review read it. */
export type ProactiveVerdict = 'taken_up' | 'passed_over' | 'pushed_back' | 'unread'

/** One look a bot took over its conversation and notes, for its owner to see what it did. */
export interface ProactiveLook {
  id: number
  at: number
  /** What set it off: the pace, a thing that came due, or the owner pressing Look now. */
  kind: 'routine' | 'timed' | 'asked'
  /** It wrote to the owner, had nothing to say, wrote something that was not passed on (`why`), or could not look (`why`). */
  outcome: 'said' | 'nothing' | 'dropped' | 'failed'
  /** What it wrote, when it did, and the message it is in the conversation. */
  text?: string
  itemId?: number
  why?: string
  /** How many times it searched the web. */
  searches: number
  /** How the owner took what it wrote, once a weekly review has read it. */
  verdict?: ProactiveVerdict
}

/** What a weekly review came to: how the week's updates were taken, and what that did to the pace. */
export interface ProactiveReview {
  at: number
  /** The updates it read, and how many of them were taken up. */
  total: number
  taken: number
  /** Looks a day before and after. The same when it stayed, or when the owner set the pace. */
  before: number
  after: number
  /** The updates of that week, each with how it was taken. */
  updates: { itemId: number; at: number; text: string; verdict: ProactiveVerdict }[]
}

/** Everything about one bot's proactive updates, for its settings (GET /api/bots/:id/proactive). */
export interface ProactiveState {
  on: boolean
  pace: ProactivePace
  /** Looks a day right now: what 'auto' stands at, or the pace its owner set. */
  current: number
  /** Why it cannot look at the moment, in a sentence, or empty. */
  trouble: string
  lastLook: ProactiveLook | null
  /** When it looks next, or null when it does not (switched off, or nothing to look at). */
  nextLookAt: number | null
  review: ProactiveReview | null
  /** When the next weekly review is, or null. */
  nextReviewAt: number | null
  things: ProactiveThing[]
  /** The latest looks, newest first, and whether there are older ones. */
  looks: ProactiveLook[]
  more: boolean
}

/** The parts a bot's mascot is put together from. Every app draws them the same way (@openkumi/client/mascot). */
export type Creature = 'bear' | 'cat' | 'bunny' | 'blob' | 'bug'
export type BodyColor = 'berry' | 'coral' | 'tangerine' | 'lemon' | 'lime' | 'mint' | 'sky' | 'periwinkle' | 'grape' | 'cocoa' | 'slate' | 'cloud'
export type Hat = 'none' | 'party' | 'beanie' | 'top' | 'crown' | 'chef' | 'cap' | 'grad' | 'wizard' | 'hardhat' | 'headphones' | 'headband' | 'flower'
export type Extra = 'none' | 'glasses' | 'bowtie' | 'scarf'
/** The colour of its hat, bow tie or scarf. None of these names is also a body colour. */
export type ClothesColor = 'navy' | 'red' | 'orange' | 'yellow' | 'forest' | 'teal' | 'purple' | 'pink' | 'white' | 'charcoal'
export interface Look {
  creature: Creature
  color: BodyColor
  hat: Hat
  extra: Extra
  clothes: ClothesColor
}

/**
 * Something a bot can do beyond its own tools, such as working in the user's Notion. Every one ships
 * with OpenKumi, and the owner switches it on for one bot at a time. It brings instructions the bot
 * reads when a task calls for them, a service the bot signs in to and works in, or both.
 */
export interface Superpower {
  id: string
  name: string
  /** Its app icon, as SVG markup on a square, or empty when it has none. Each app rounds its corners. */
  icon: string
  /** The catalog's groups it is in, in the catalog's order. */
  categories: string[]
  tagline: string
  /** Its own page, in Markdown. */
  about: string
  /** What a bot with it is able to do, in plain words. */
  can: string[]
  /** Its tagline and what it can do in other languages, by language ("es"), when its folder has them. Missing from older servers. */
  translations?: Record<string, { tagline: string; can?: string[] }>
  /** It comes with instructions the bot reads when a task calls for them. */
  instructions: boolean
  /** The files a bot with it can read, by path in its folder, its instructions first. */
  files: string[]
  /** It works in an app the bot signs in to, and is active only once the bot is signed in. */
  signIn: boolean
  /** The bot signs in to it only inside its own browser: the app refuses any other way back. */
  botBrowserOnly: boolean
  /**
   * With `botBrowserOnly`: the owner's own browser can sign in after all, from the desktop app,
   * which waits for it to come back to the computer it is on (`listenForSignIn`). Missing from older
   * environments.
   */
  loopback?: boolean
  /**
   * What the owner does to sign a bot in, a step each, shown before and during the sign-in, for a
   * service whose sign-in page asks for something the owner has to make first (T3 Code's pairing
   * code). "{bot}" stands for the bot's name. Missing from older servers.
   */
  signInSteps?: string[]
  /** Where its tools come from, for display ("mcp.notion.com", "T3 Code on this computer", "your Home Assistant"), when it brings a service. */
  service: string | null
  /**
   * Its service is one each owner runs themselves, so activating it asks where it is: what to ask,
   * and an address like the one wanted. Null for a service that is at the same address for everyone.
   */
  address: { ask: string; example: string } | null
  /** Where the service is on the web. */
  site: string
  /** Ids of the bots it is switched on for. */
  onFor: string[]
  /** Its app can call OpenKumi when something happens there (a webhook): what it can call about, and how the owner sets that up in the app. */
  hooks: { events: { id: string; name: string }[]; setup: string[] } | null
  /**
   * What it lets a bot do that the owner decides about, one choice each: on its own, only once
   * they said yes, or never. Empty when there is nothing to decide. Missing from older servers.
   */
  actions?: SuperpowerAction[]
  /** It is activated with an account and a password made for it (an app-specific password), not with a sign-in page. Missing from older servers. */
  password?: PasswordSignIn | null
  /**
   * It works in a service OpenKumi itself speaks to, and has settings of its own beyond its actions
   * (see PowerSettings): a calendar, a mailbox, Google Search Console or a YouTube channel. Missing
   * from older servers.
   */
  builtin?: 'calendar' | 'mail' | 'search-console' | 'youtube' | null
  /**
   * It publishes posts (Typefully), and OpenKumi sends each new post the bot writes where the owner
   * set (PowerSettings.newPosts). Missing from older servers.
   */
  posts?: boolean
  /**
   * It is activated by signing in with an account at the service's maker ("Google"), in the browser
   * of the computer the owner is at, which comes back to the OpenKumi app there. `ready` is false in
   * a build of OpenKumi that was not given what that sign-in needs; `manage` is where the owner takes
   * OpenKumi's access away at the service. Missing from older servers.
   */
  signInWith?: { name: string; ready: boolean; manage: string } | null
}

/** How far a bot may go with one of a superpower's actions: by itself, only once its owner said yes, or not at all. */
export type Allowance = 'own' | 'ask' | 'never'

/** One thing a superpower lets a bot do, which its owner allows, has it ask about, or forbids. */
export interface SuperpowerAction {
  id: string
  /** What it is, as the owner reads it ("Delete events"). */
  name: string
  /** More about it, in a line, or empty. */
  about: string
  default: Allowance
  /** The service asks its owner every time, so a bot can never do it on its own. Missing from older servers. */
  noOwn?: boolean
}

/** How the owner activates a superpower that takes an account and an app-specific password. */
export interface PasswordSignIn {
  /** What the account is called there ("Apple Account"). */
  account: string
  /** An example of one ("you@icloud.com"). */
  placeholder: string
  /** What the password is called there ("App-specific password"). */
  password: string
  /** What the owner does to make one, a step each. "{name}" stands for the name to give it. */
  steps: string[]
  /** The name to give the password, "{bot}" standing for the bot's name. */
  name: string
  /** Where the owner makes it. */
  link: { label: string; url: string }
  /** What the owner should know before giving it, such as that it opens more than this superpower uses. */
  warning: string
  /**
   * The account can be at any mail provider: the owner gives only its address, and OpenKumi finds
   * where its servers are and how one signs in there (see MailFound), which replaces `steps`,
   * `link` and what the password is called. Missing from older servers.
   */
  find?: boolean
}

/** One of a mailbox's two servers. `secure` is encrypted from the start (TLS); without it the connection turns encrypted before anyone signs in (STARTTLS). There is no third way. */
export interface MailServerAt {
  host: string
  port: number
  secure: boolean
}

/** Where a mailbox is: the server its mail is read from (IMAP), and the one mail is sent through (SMTP). */
export interface MailServersAt {
  imap: MailServerAt
  smtp: MailServerAt
}

/**
 * What OpenKumi found out about the mailbox of an address: who runs it, where its servers are, and
 * how one signs in there. Shown to the owner before a password is asked for, and kept as how the
 * account stands once it is signed in.
 */
export interface MailFound {
  /** Who runs the mailbox: a provider's name, or the address's domain. */
  provider: string
  /**
   * Where this was learned: OpenKumi's own list of providers, the name of the server the domain's
   * mail goes to, the settings the domain itself publishes, Mozilla's database of providers, the
   * domain's service records, server names that were guessed and answered, the owner's own typing,
   * or nowhere.
   */
  source: 'list' | 'mx' | 'domain' | 'database' | 'dns' | 'guess' | 'hand' | 'none'
  /** Its servers, when they are known. */
  servers: MailServersAt | null
  /** The name to sign in with, which is nearly always the address. */
  user: string
  /**
   * How one signs in: with a password made at the provider for this alone, with the mailbox's own
   * password, not at all with a password ('none', 'no-imap'), or in a superpower of its own.
   */
  signIn: 'app-password' | 'password' | 'none' | 'no-imap' | 'superpower'
  /** What the password is called there ("App password"). */
  password: string
  /** What the owner does to make an app password, a step each, "{name}" standing for the name to give it. */
  steps: string[]
  /** Where the owner makes it, or takes it back. */
  link: { label: string; url: string } | null
  /** Why it cannot be signed in to here, or which superpower is for it. */
  note: string
  /** The superpower that is for this provider, by its id, and what it is called. */
  superpower: { id: string; name: string } | null
}

/** One of an account's calendars, and what a bot may do with it. */
export interface CalendarChoice {
  id: string
  name: string
  color: string
  /** The service lets nobody change it, such as a subscription. */
  readOnly: boolean
  sees: boolean
  changes: boolean
}

/** One of a mailbox's folders, and whether a bot reads it. */
export interface FolderChoice {
  path: string
  name: string
  /** What the folder is for, when the mail service says. */
  use?: string
  reads: boolean
}

export type VideoBackend = 'remotion' | 'hyperframes'

/** Where a post the bot writes goes when it gives no time: a draft, the next free slot of the queue, or out at once. */
export type NewPosts = 'drafts' | 'queue' | 'now'

/**
 * How a bot may use one of its superpowers, as its owner set it. `actions` is for every superpower
 * that has any; the rest is for the superpowers OpenKumi speaks to itself (Superpower.builtin), and
 * `newPosts` for one that publishes posts (Superpower.posts).
 */
export interface PowerSettings {
  /** Video Studio default for new projects only. */
  videoBackend?: VideoBackend
  /** Each action's choice, by its id. One that is missing has its default. */
  actions: Record<string, Allowance>
  /** A calendar: the account's calendars and what the bot may do with each. */
  calendars?: CalendarChoice[]
  /** A calendar: where an event goes when no calendar is named, by id. */
  newEventsTo?: string
  /** A calendar: the bot sees only when the owner is busy, nothing about what. */
  busyOnly?: boolean
  /**
   * Posts: where a post the bot writes goes when it gives no time: left as a draft (the default), put
   * in the next free slot of the queue, or published at once. Scheduling and publishing are still
   * the owner's actions, asked about or not as they set them.
   */
  newPosts?: NewPosts
  /** Mail: what happens to a mail the bot writes: left as a draft, sent once the owner says yes, or sent by the bot. */
  sending?: 'drafts' | 'ask' | 'own'
  /** Mail: who the bot may write to without asking, when it sends on its own. The owner's own addresses always count. */
  sendTo?: string[]
  /** Mail: a mail to anyone else, when the bot sends on its own: asked about, or left as a draft. */
  otherwise?: 'ask' | 'drafts'
  /** Mail: the most mails a day the bot sends without asking. */
  dailyLimit?: number
  /** Mail: the address it sends from. */
  sendAs?: string
  /**
   * YouTube: the line added at the end of each description, or empty for none. Mail had one too,
   * until the line became one setting for every mailbox (Settings' `mailSignature`): it is still
   * in what older versions kept, and not read.
   */
  signature?: string
  /** Mail: the mailbox's folders, and which the bot reads. */
  folders?: FolderChoice[]
  /** Mail: how many days back the bot reads, 0 for all. */
  days?: number
  /** Mail: the bot may open what is attached to a mail and keep a copy. */
  files?: boolean
  /** Mail: the addresses the account sends from, as last found in its Sent folder, most used first. */
  sendsAs?: { name: string; address: string }[]
  /** Mail: the owner's own signature, as they set it at the service, is added to what the bot sends (Gmail). */
  ownSignature?: boolean
  /** Search Console: the sites the account has there, and what it may do in each, as last found. */
  sites?: SiteChoice[]
  /** YouTube: the channel the account signed in with, as last found. */
  channel?: YouTubeChannel
  /** YouTube: the channel's playlists, as last found. */
  playlists?: { id: string; title: string }[]
  /** YouTube: who can watch a new video once it is up, unless its card says otherwise. */
  privacy?: VideoPrivacy
  /** YouTube: subscribers are told when a public video goes up. */
  notify?: boolean
  /** YouTube: what every video says when YouTube asks whether it is made for kids. */
  forKids?: boolean
  /** YouTube: whether a video says it has realistic content made or changed with AI: as the bot says for each video, or always yes or always no. */
  altered?: 'bot' | 'yes' | 'no'
  /** YouTube: the playlist new videos go into, by id, or empty for none. */
  playlist?: string
  /** YouTube: the playlist new Shorts go into, by id, or empty for none. */
  shortsPlaylist?: string
  /** YouTube: the category of a new video, by YouTube's id for it ("28" is Science & Technology). */
  category?: string
  /** YouTube: the language videos are in ("en"), or empty when not said. */
  language?: string
  /** YouTube: the most videos a day the bot uploads without asking; past it, each one is asked about. */
  uploadsPerDay?: number
  /** YouTube: the bot reads the comments under the channel's videos. */
  comments?: boolean
  /** YouTube: the bot reads how the channel does (views, watch time, where viewers come from). */
  analytics?: boolean
}

/** Who can watch a video on YouTube. */
export type VideoPrivacy = 'public' | 'unlisted' | 'private'

/** A YouTube channel, as its page shows it. */
export interface YouTubeChannel {
  id: string
  title: string
  /** Its handle ("@openkumi"), or empty when it has none. */
  handle: string
  /** How many subscribe to it; null when the channel hides that. */
  subscribers: number | null
  videos: number
  /** Its picture, an address at YouTube, or empty. */
  picture: string
}

/** A site in Google Search Console, as the account signed in sees it. */
export interface SiteChoice {
  /** Search Console's name for it: `sc-domain:example.com` for a whole domain, or an address such as `https://example.com/`. */
  url: string
  /** What the account may do there: 'owner', 'full' (everything but managing it), 'restricted' (most data, read only) or 'unverified' (none yet). */
  access: 'owner' | 'full' | 'restricted' | 'unverified'
}

/** A superpower's settings for one bot, with who it is signed in as and what there is to choose from. */
export interface PowerSettingsView {
  videoBackends?: VideoBackend[]
  settings: PowerSettings
  /** The account it is signed in as, for one that takes a password; null when there is none. */
  account: string | null
  /** Mail: the addresses the account sends from. */
  sendsAs?: { name: string; address: string }[]
  /** Mail at any provider (PasswordSignIn.find): who runs the mailbox, and the servers it is signed in to. Missing from older servers. */
  mail?: MailFound
  /**
   * For a service that itself asks its owner before a bot reads what other people sent or made
   * (Google): until when the owner's yes holds, or null when the service asks each time. Missing
   * where the service does not ask.
   */
  reading?: { until: number | null }
  /** YouTube: what can be chosen for every video, by YouTube's ids for them. Missing for any other superpower. */
  youtube?: { categories: { id: string; name: string }[]; languages: { id: string; name: string }[] }
}

/**
 * What a service asks its owner itself before it lets a bot go on, in the service's own words and
 * with its own choices, which are shown as it gives them (Google's "Allow once", "Always allow this tool").
 */
export interface ServiceQuestion {
  /** Who asks ("Google"). */
  by: string
  /** What it asks, in a line. */
  title: string
  /** What it is about, as the service wrote it, in Markdown. */
  message: string
  /** Its choices, in its order. `no` marks the one that refuses. */
  options: { id: string; name: string; no?: boolean }[]
}

/**
 * Something a bot wants to do that its owner said it has to ask about first: it waits on the bot's
 * conversation (Thread.approvals), shown over the composer, until the owner answers. Nothing is
 * done until then. What they answer reaches the bot as a message.
 */
export interface Approval {
  id: string
  /** The superpower it is part of. */
  power: string
  powerName: string
  /** The tool the bot called, and what it called it with. */
  tool: string
  args: Record<string, unknown>
  /** What it is, in a line, as it was worked out when asked: what is done once the owner says yes has to be the same. */
  what?: string
  /** What it would do, exactly, as a digest: what is done once the owner says yes has to come out the same. */
  key?: string
  /** The account it would be done with, for a superpower signed in to one: the owner's yes is for that account alone. Missing from older servers. */
  account?: string
  card: ApprovalCard
  at: number
  /** Asked from elsewhere than the conversation, such as a run of an automation: where, in a few words. */
  from?: string
  /**
   * It is the service that asks, not a rule of the owner's: its question, answered with one of its
   * choices (`option`). An app that does not know of these answers yes or no, which stand for the
   * service's "once" and its refusal. Missing from older servers.
   */
  asks?: ServiceQuestion
  /** What the server answers the service with, for a question of the service's. Of no use to an app. */
  reply?: string
  /**
   * It can be kept as a draft instead of done: a post that would be scheduled or published. A
   * mail's card always can. Missing from older servers.
   */
  orDraft?: true
}

/** What the owner is shown of what a bot wants to do, by what it is. */
export type ApprovalCard = { question: string; why: string } & (
  | { kind: 'mail'; from: string; to: string[]; cc: string[]; bcc: string[]; subject: string; body: string }
  | { kind: 'event'; calendar: string; /** The calendar's colour, as its service gives it ('#ff9500'). Missing from older servers. */ color?: string; before?: EventCard; after?: EventCard }
  | {
      kind: 'call'
      lines: { label: string; value: string }[]
      /** When it is done to mails (tidied, deleted, marked as spam): the first of them, each as a mailbox lists it. `lines` says the same for an app that does not know these. */
      mails?: MailRow[]
      /** How many more mails there are than `mails` shows. */
      moreMails?: number
      /**
       * When it is a video going up to YouTube, or one there being changed: the video, for the apps
       * to show and play. `lines` says the same for an app that does not know these. Missing from older servers.
       */
      video?: VideoCard
    }
)

/**
 * A video as a card shows it: one going up to YouTube, from a file of the bot's workspace (`path`),
 * or one already there being changed (`id`), with everything that goes with it.
 */
export interface VideoCard {
  /** The file of the bot's workspace it is, for one going up. */
  path?: string
  /** YouTube's id for it, for one already there. */
  id?: string
  title: string
  description: string
  privacy: VideoPrivacy
  /** When YouTube makes it public, for one that goes up private until then (ms since 1970). */
  publishAt?: number
  /** It goes up as a Short: vertical or square, and at most three minutes long. */
  short: boolean
  /** Its picture: a file of the workspace (`path`), or one YouTube has (`url`). Missing when YouTube picks one. */
  thumbnail?: { path?: string; url?: string }
  /** The channel it goes to. */
  channel: string
  /** The playlist it goes into, by name. */
  playlist?: string
  /** Captions that go with it, in words ("English, from tour.srt"). */
  captions?: string
  tags: string[]
  forKids: boolean
  /** It says it has realistic content made or changed with AI. */
  altered: boolean
  /** It says it has paid product placement. */
  paid: boolean
  /** The file's size in bytes, when it was last changed (ms since 1970), its length in seconds, and its picture's width and height, when known. */
  size?: number
  modified?: number
  seconds?: number
  width?: number
  height?: number
}

/** A mail as a list of mails shows it, on a card about something done to it. */
export interface MailRow {
  from: string
  subject: string
  /** When it came, in words ("28 Nov", "07:12"). */
  when: string
}

/** An event as an approval shows it. */
export interface EventCard {
  title: string
  /** When, in words ("Thu 3 Dec · 13:20–14:00"). */
  when: string
  /** The day it starts on, as its calendar reads it ("2026-12-03"), for the apps to draw. Missing from older servers. */
  day?: string
  where?: string
  people?: string[]
  /** What else is set or changed, a line each ("Notes: …", "Alerts: 15 min before"). */
  details?: string[]
}

/** The owner's answer to an approval, as the conversation keeps it (Said.approval). */
export interface AnswerSaid {
  answer: ApprovalAnswer
  /** What it was, in a line ("Move “Physio” to Fri 4 Dec, 09:00"). */
  what: string
  powerName: string
  /** What came of it, when it was done or failed. */
  outcome?: string
  /** The superpower it was part of, for its icon. Missing from older servers. */
  power?: string
  /** What was asked, as it was answered: a mail with the owner's changes in it. Missing from older servers, whose answers are shown in a line. */
  card?: ApprovalCard
  /** The owner changed the mail before saying yes. */
  edited?: true
  /**
   * It started an upload, or says how one ended: its id. The conversation shows the upload itself
   * (an 'upload' item), which an app that knows those shows instead of this. Missing from older servers.
   */
  upload?: string
}

/** How the owner answered an approval: did it, left a mail as a draft instead, said no, or said yes and it failed. */
export type ApprovalAnswer = 'allowed' | 'drafted' | 'declined' | 'failed'

/**
 * A webhook: the way one bot's app (a superpower) calls OpenKumi the moment something happens
 * there. The owner sets it up once, in the app, with the address OpenKumi gives and the secret the
 * app signs its calls with; automations of that bot can then start on its calls.
 */
export interface Hook {
  /** Also the end of its address, which nobody can guess. */
  id: string
  botId: string
  /** The superpower whose app calls. */
  power: string
  /** The secret has been given: until then every call is refused. It is never sent to an app. */
  secret: boolean
  createdAt: number
  /** When the app last called, and how often it has. */
  lastCallAt: number | null
  calls: number
  /** When a call was last refused because it was not signed with the secret. */
  refusedAt: number | null
}

/** Where the key that a person's secrets are encrypted with is kept: the Mac's keychain, the Linux desktop's keyring, Windows' protection for the account, or a file only the account can read. */
export type VaultKeeper = 'keychain' | 'keyring' | 'windows' | 'file'

/**
 * A secret in a bot's vault (an API key, a password, a token), as the apps are shown it: never
 * its value. The bot uses it by name and does not see the value either; the server puts it in as
 * a request leaves, and only to the sites the secret is for.
 */
export interface Secret {
  name: string
  /** What it is, in a few words: "Plausible API key". */
  what: string
  /** The sites it may be sent to: each a host, with its port when that is not the usual one. */
  sites: string[]
  /** Who put it there: the owner, or the bot itself (a key a page showed it, a password it had made up). */
  by: 'owner' | 'bot'
  createdAt: number
  /** When its value was last given. */
  changedAt: number
  usedAt: number | null
  /** Why it cannot be read right now, when it cannot: its key is not on this computer, or cannot be had. */
  problem?: string
  /**
   * With a user name it is a login: an account on its site, whose password is the value. The bot
   * signs in with it by itself (browser_sign_in), and is told the user name, never the password.
   */
  user?: string
  /** A login's sign-in page, when it is known. */
  page?: string
}

/**
 * What the owner typed into a sign-in form in a bot's browser window while they had control of
 * it, offered to be kept as that bot's login. The password stays on the server until they say yes.
 */
export interface LoginOffer {
  id: string
  /** The site the form was on, as a login names it: its host. */
  site: string
  /** The user name as it was read from the form: empty when none was found, and the owner's to correct. */
  user: string
  /** The login it would give a new password, when the bot has one for this account. */
  replaces?: string
}

/** A bot's secrets, and where the key they are encrypted with is kept (null before the first one). */
export interface Secrets {
  secrets: Secret[]
  kept: VaultKeeper | null
}

/** How a bot's connection to a superpower's service stands. */
export interface SuperpowerStatus {
  state: 'connecting' | 'connected' | 'needs-login' | 'error'
  /** How many tools the service offers, once connected. */
  tools: number
  /** This bot has an account saved for the service (so it can be signed out). */
  signedIn?: boolean
  /** Where the owner said the service is, for a service each owner runs themselves ("http://192.168.1.20:8123"). */
  address?: string
  error?: string
}

export interface FileEntry {
  /** Path inside the bot's workspace, with forward slashes. */
  path: string
  dir: boolean
  size: number
  modified: number
}

/** One recorded change to a bot's workspace. */
export interface HistoryEntry {
  id: string
  time: number
  author: 'bot' | 'you' | 'system'
  message: string
  files: string[]
}

/**
 * A file sent with a message, by the owner or by another bot: a photo, a PDF, anything. The
 * conversation keeps it, and the bot gets a copy of its own in files/inbox/, which it may file
 * away, rename or delete. Pictures and PDFs are also shown to its model with the message, when the
 * model can take them. A file the bot showed its owner (show_files) is kept the same way.
 */
export interface Attachment {
  /** The conversation's copy, at /api/threads/<thread>/attachments/<id>. */
  id: string
  /** Its name, as it was sent. */
  name: string
  /** Where the bot's copy was put ("files/inbox/receipt.jpg"). It may have moved it since. */
  path: string
  /** Its media type ("image/jpeg", "application/pdf"); "application/octet-stream" when it is not known. */
  type: string
  size: number
}

/**
 * What the apps say about a file a conversation keeps, besides its name and size, on its card: worked
 * out by the computer the first time an app asks (GET …/attachments/<id>/about). Only what could be
 * worked out is there: a computer that is no Mac gives less.
 */
export interface FileFacts {
  /** How many pages a PDF or Word document has, slides a presentation, sheets a spreadsheet. */
  pages?: number
  slides?: number
  sheets?: number
  /** How long a sound or video lasts, in seconds. */
  seconds?: number
  /** How loud a sound is along its length, in slices from 0 to 1, for its wave. */
  peaks?: number[]
  /** What a ZIP holds: its first files, and how many there are in all. */
  inside?: { name: string; size: number }[]
  files?: number
}

export type ThreadStatus = 'idle' | 'running' | 'error'

/**
 * What a bot raised on its conversation to reach its owner (notify_user, ask_user), put there when its turn
 * was over. 'answer': it cannot go on without their answer, decision or go-ahead, and it stays
 * until they write to the bot or clear it. 'read': it told them something that should not wait
 * until they next look, and it goes once they have read up to it.
 */
export interface Flag {
  kind: 'answer' | 'read'
  /** What it is about, in the bot's few words, to show beside its name. */
  reason: string
  /**
   * What the bot asked with ask_user, for the owner to answer by choosing: the apps show them over
   * the composer for as long as this stands, and the answers go to the bot as a message from the
   * owner, which clears it like anything they write. Missing when the bot only said it needs them.
   */
  questions?: Question[]
  /** Keep a design question tied to the artifact that the owner selected. */
  artifactId?: string
  /** Raised for something the bot waits for the owner's yes to (Thread.approvals): its id. It goes once nothing waits any more. */
  approval?: string
  /** The last thing the bot had said when it raised it (see Thread.told). */
  item: number
  at: number
}

/**
 * One thing a bot asks its owner with ask_user: a question and the answers it offers. The owner
 * chooses among them, or writes an answer of their own, which is always possible; a question with
 * no options is answered in writing only.
 */
export interface Question {
  /** What it is about, in a word or two ("Flight"), shown over the question. Empty when the bot gave none. */
  header: string
  question: string
  options: { label: string; /** What choosing it means, when the label does not say it all. May be empty. */ description: string }[]
  /** More than one of the options may be chosen. */
  multiple: boolean
}

/**
 * A call: the owner talks with a bot, out loud, and it talks back at once. The voice on the line
 * is a speech model of the owner's ChatGPT plan, reached through Codex; it speaks as the bot and
 * makes small talk itself. Whatever needs the bot (its tools, its memory, its accounts) it passes
 * to the bot's own conversation as a message, and it reads the bot's answer out when it comes.
 * Sound goes between the device and the speech model directly, never through the OpenKumi server.
 * There is one call at a time.
 */
export interface Call {
  id: string
  botId: string
  /** 'connecting' until the voice is on the line. */
  state: 'connecting' | 'live'
  startedAt: number
  /** How many things the owner asked for on the call are still being worked on: by the bot, or by a subagent it started for one. */
  working: number
}

/** Whether bots can be called, and why not when they cannot. */
export interface CallsInfo {
  available: boolean
  /** What is missing, when calls are not available. */
  reason: string
}

/**
 * A bot has one conversation with its owner: the thread of kind 'chat' that is not archived.
 * Starting fresh archives it and begins an empty one. Subagents work in threads beneath it.
 */
export interface Thread {
  id: string
  botId: string
  /** Set for subagent threads and runs of automations: the thread they belong under. */
  parentId: string | null
  title: string
  /**
   * 'automation' is one run of an automation, beneath the bot's conversation. 'channel' is work its
   * owner asked of the bot in a channel (see Channel), beneath its conversation too. Apps from
   * before channels take one for a subagent.
   */
  kind: 'chat' | 'subagent' | 'automation' | 'channel'
  /** For a run of an automation: which one. */
  automationId: string | null
  /** For work asked of the bot in a channel: which channel. Missing from older servers. */
  channelId?: string | null
  /** When the owner started fresh and left this conversation behind; null for the current one. Archived ones are read-only. */
  archivedAt: number | null
  status: ThreadStatus
  /**
   * The provider this thread runs on, when that was chosen for it rather than left to its bot: a
   * run of an automation with a model of its own, and the subagents of such a run. `model` and
   * `effort` are then that provider's, an empty model being its default.
   */
  provider: string | null
  /** The model this thread runs on. Without `provider`, one of the bot's provider that a subagent was given in place of the bot's. */
  model: string | null
  /** How hard the model thinks, when `provider` is set. */
  effort: Effort | null
  /** Subagents and runs of automations: whether the latest result has been delivered. */
  reported: boolean
  /**
   * A run of an automation that ended with "Nothing to report.", and so was not passed on to the
   * conversation. Missing from older servers.
   */
  nothingNew?: boolean
  /** Its latest turn was stopped before it was done. Missing from older servers. */
  stopped?: boolean
  /**
   * Subagents and runs of automations whose work is over: the thread above has finished a turn
   * since, so what it came to has been taken in, or the owner put it out of sight. Until then the
   * apps keep it in the tray at the foot of the conversation. Missing from older servers.
   */
  settled?: boolean
  /**
   * The messages waiting for the bot in this thread (see Queued) are held back: it was stopped, or
   * failed, while they waited. They go in once the owner writes to it or lets them go.
   */
  held: boolean
  /**
   * A bot's conversation: the id of the last reply, page or live artifact the bot showed its
   * owner as of when it last finished. With `readTo` it says whether there is something
   * new to read. Missing from older servers, like the two below.
   */
  told?: number
  /**
   * A bot's current conversation: how what it last said (the item `told`) opens, as the bot wrote
   * it (Markdown), or the title of the page or live artifact. Enough for a line beside the bot in a list;
   * '' when it has said nothing yet. Missing from older servers.
   */
  last?: string
  /** When the preview was written, independent of later activity on the thread. */
  lastAt?: number
  /** A bot's conversation: how far its owner has read, on any device. The id of an item, 0 when they have read nothing. */
  readTo?: number
  /** A bot's conversation: what the bot raised to reach its owner, until that is dealt with. */
  flag?: Flag | null
  /** A bot's conversation: what the bot wants to do and waits for its owner's yes to, oldest first. Missing from older servers. */
  approvals?: Approval[]
  /**
   * How often something that was already in the thread was rewritten (a secret taken out of it).
   * An app that holds items of the thread from before a rewrite fetches them afresh. Missing from older servers.
   */
  rewrites?: number
  createdAt: number
  updatedAt: number
}

/** A bot as a message names it: its name is kept as it was, for when the bot is gone. */
export interface BotRef {
  id: string
  name: string
}

/**
 * What began the work a message between bots belongs to, however many bots passed it on: the
 * owner, by something they wrote or said (`threadId` and `itemId` are where), or an automation
 * (`threadId` is its run, `title` its name). `bot` is the one the owner wrote to, or the one that
 * does the automation. `threadId` is missing when nothing ran (a watch that was paused).
 */
export interface Origin {
  kind: 'user' | 'automation'
  bot: BotRef
  title?: string
  threadId?: string
  itemId?: number
  /** The owner said it on a call. */
  via?: 'call'
}

/**
 * Something said to a bot. Who it is from: the owner; the thread above, handing a subagent its
 * task; a subagent reporting back; an automation handing a run its prompt ('trigger'); a run of
 * one reporting back to the bot's conversation ('automation'); another bot ('bot'); or OpenKumi,
 * waking the bot about work it follows for it in an app ('follow', with `follow`), or once its owner
 * activated a superpower it offered them on a card ('superpower', with `power`).
 */
export interface Said {
  /** Matches an in-place screen question to its turn, including while it waits in the queue. */
  screenAskId?: string
  /** A request from the artifact library. Its target stays attached while queued. */
  artifactId?: string
  type: 'message'
  role: 'user'
  text: string
  source: 'user' | 'parent' | 'subagent' | 'trigger' | 'automation' | 'bot' | 'follow' | 'superpower'
  attachments?: Attachment[]
  /** From another bot: which one. */
  bot?: BotRef
  /** From another bot: it asked to be written back to. Only then may this bot message it in answer. */
  replyWanted?: boolean
  /** From another bot: what this message and the sender's record of it (a 'sent' item) have in common, to find one from the other. */
  key?: string
  /** From another bot: how many messages between bots in a row led to this one, the owner having said nothing in between. */
  chain?: number
  /** From another bot: the `key` of the message it answers, when that message asked this bot for a reply. */
  answers?: string
  /** From another bot, or an automation's report: what began it. Missing from older servers. */
  origin?: Origin
  /**
   * From another bot: what the owner wrote to that bot in the turn it sent this from, word for
   * word and oldest first. The server put it there from its own record, at the sender's asking, so
   * the bot that gets it has the owner's request as they made it, not as it was retold.
   */
  userSaid?: OwnWords[]
  /** The owner said it on a call (see Call), and the bot's answer is read out to them. */
  via?: 'call'
  /** Said on a call: what was said on the call just before, for the bot to understand the request. Not shown as part of the message. */
  before?: string
  /**
   * The owner's answer to something the bot asked them to allow (an Approval): the text tells the
   * bot, and the apps show this instead: the card as it was answered, or, from older servers, a line.
   */
  approval?: AnswerSaid
  /**
   * Waking the bot about work it follows (see Follow): which, and where it stands, for the apps to
   * show in a line. The text is the bot's to read. Missing from older servers.
   */
  follow?: FollowNote
  /**
   * Waking the bot once its owner activated a superpower it offered them on a card in the
   * conversation (activate_superpower): which. The card says the rest, so the apps show nothing more
   * of it. Missing from older servers.
   */
  power?: { id: string; name: string; promptId?: number }
  /**
   * The name the app gave it, when it came from the messages an app keeps until they have arrived
   * (Unsent): how the app knows its own again. Missing from older servers, and from what was sent
   * any other way.
   */
  sentId?: string
  /** The owner had written it well before it arrived, or before they saw what the bot said since. Missing from older servers. */
  late?: Late
  /** It arrived in one go with others, which the bot reads in the same turn: the same for each of them. */
  together?: string
}

/**
 * A message that reached the server some time after its owner wrote it: their phone could not reach
 * it until then. `written` is by the server's clock, whatever the phone's says.
 */
export interface Late {
  written: number
  sent: number
  /**
   * What they had not seen when they wrote it: something the bot said since, or something it asked
   * them, which still waits for an answer.
   */
  unseen?: 'reply' | 'question'
}

/** What a message that wakes a bot about work it follows says of it, for the apps (see Said.follow). */
export interface FollowNote {
  id: string
  power: string
  powerName: string
  noun: string
  title: string
  state: FollowState
  note?: string
}

/** Something the owner wrote to a bot, as the server recorded it, and when. */
export interface OwnWords {
  text: string
  at: number
}

/** One thing said on a call, by the owner or by the bot's voice. */
export interface CallLine {
  role: 'user' | 'assistant'
  text: string
}

export type ItemData =
  | Said
  /** `stopped`: cut off before it was finished (stopped, failed, or the server shut down); `text` is what had been written. */
  /** `proactive`: the bot wrote it unasked (see ProactiveMark). Missing from older servers, and an app from before them shows it as any reply. */
  | { type: 'message'; role: 'assistant'; text: string; stopped?: true; proactive?: ProactiveMark }
  | { type: 'reasoning'; summary: string; encrypted?: string | null; model?: string }
  /** call_id pairs a call with its result and card. A provider's own id is only for replaying the conversation to it. */
  | { type: 'function_call'; name: string; arguments: string; call_id: string; providerCallId?: string }
  | { type: 'function_call_output'; call_id: string; output: string }
  | { type: 'web_search_call'; action: unknown; status?: string }
  | { type: 'notice'; level: 'info' | 'error'; text: string }
  /**
   * A page the bot showed with show_page (a chart, a table, a diagram), drawn in the
   * conversation. Self-contained HTML; `height` is the bot's guess, until the page is measured.
   */
  | { type: 'page'; title: string; html: string; height: number }
  | ArtifactCard
  /** Stands in, for the model, for every item of the thread up to and including item `upTo`. */
  | { type: 'summary'; text: string; upTo: number }
  /**
   * A message this bot sent to another bot with message_bot, for the owner to read here. It went to
   * the conversation `threadId`, where the message with the same `key` is. `attachments` are the
   * files that went with it: that conversation's copies, each with the `path` it had in this bot's workspace.
   * One sent by a run of an automation is kept twice: in the run's thread, and in the bot's
   * conversation with `run` saying which run, since that is where its owner reads and a reply arrives.
   */
  | { type: 'sent'; to: BotRef; threadId: string; text: string; replyWanted: boolean; key: string; attachments?: Attachment[]; /** What the owner wrote in this turn went with it (see Said.userSaid). */ userSaid?: boolean; /** It answers a message of that bot's that asked for a reply: that message's `key` (see Said.answers). Missing from older servers. */ answers?: string; /** What began it. Missing from older servers. */ origin?: Origin; /** In the bot's conversation: a run of an automation sent it, this one. */ run?: { id: string; title: string } }
  /**
   * Files from the bot's workspace that it showed its owner with show_files: photos, pictures it
   * made, PDFs. The conversation keeps a copy of each, at /api/threads/<thread>/attachments/<id>,
   * so they stay as they were shown; `path` is where the bot had it. Missing from older servers,
   * and an app from before them shows nothing of them.
   */
  | { type: 'shown'; attachments: Attachment[] }
  /**
   * The record of a call that ended, for the owner to read: how long it lasted and what was said.
   * What the owner asked the bot to do on it is in the conversation as messages of its own.
   */
  | { type: 'call'; seconds: number; lines: CallLine[] }
  /**
   * What the bot posted in a channel (see Channel), kept in its own conversation for its owner to
   * read: what they asked of it there (`asked`, empty when it posted on its own, from its
   * conversation or an automation), what it posted, and the files that went with it. `threadId` is
   * the run it did the work in, when the owner asked in the channel. `outcome` says how that run
   * ended: a run that failed or was stopped posted nothing. It is a record for the owner, not a
   * message to the bot. Missing from older servers, and an app from before them shows nothing of it.
   */
  | { type: 'posted'; channel: { id: string; name: string }; asked: string; text: string; files?: ChannelFile[]; messageId: number | null; threadId: string | null; outcome: 'posted' | 'failed' | 'stopped' }
  /**
   * An emoji put on a message of a bot's conversation: the owner's on a reply of the bot's, or the
   * bot's on a message of the owner's. It is kept where it happened, so a reaction travels like any
   * other item; the latest one `by` each on message `on` is the one that stands, and one with an
   * empty `emoji` takes it away. The owner's reach the bot with what is said to it next.
   * Missing from older servers, and an app from before them shows nothing of them.
   */
  | Reaction
  /**
   * A video going up to YouTube, from a file of the bot's workspace, and how far it got: changed in
   * place as it goes, with how many bytes went told live as `upload.progress` events. Missing from
   * older servers, and an app from before them shows nothing of it.
   */
  | Upload
  /**
   * Work a bot handed to an app (a T3 Code thread it started) that OpenKumi follows for it, until it
   * ends: changed in place as it goes. Missing from older servers, and an app from before them
   * shows nothing of it.
   */
  | Follow

/**
 * Where followed work stands: followed; followed and waiting for the owner in the app (an approval,
 * a question); ended there (done, failed, or stopped in the app: 'interrupted'); no longer followed,
 * because the owner or the bot stopped following it ('unfollowed'); or no longer followed because it
 * could not be ('lost', with why in `note`).
 */
export type FollowState = 'following' | 'needs_you' | 'done' | 'failed' | 'interrupted' | 'unfollowed' | 'lost'

/** Work a bot has OpenKumi follow in an app (see ItemData). No model runs while it is followed. */
export interface Follow {
  type: 'follow'
  /** Its own id, to stop following it by. */
  id: string
  power: string
  powerName: string
  /** What it is, in a word: "thread". */
  noun: string
  title: string
  state: FollowState
  /** When following it began, and when it ended. */
  since: number
  ended?: number
  /** What stands in the way while it is followed (the app is not open), or why following it ended. */
  note?: string
}

/** A video a bot sends to YouTube (see ItemData). */
export interface Upload {
  type: 'upload'
  /** Its own id, to stop it by. */
  id: string
  power: string
  powerName: string
  video: VideoCard
  /**
   * Sending the file; YouTube processing it; up (or, scheduled, up and private until it goes public);
   * waiting for YouTube to take uploads again; failed; or stopped by the owner.
   */
  state: 'uploading' | 'processing' | 'done' | 'scheduled' | 'waiting' | 'failed' | 'stopped'
  /** Bytes sent, as of the last change. */
  sent: number
  size: number
  /** YouTube's id for the video, and its address, once it is there. */
  videoId?: string
  url?: string
  /** Why it failed or waits, or what is left to do, in words. */
  note?: string
  /** Until when it waits (ms since 1970). */
  until?: number
  /** What was done beside the video (its picture, captions, a playlist), each done or not, with why not. */
  steps?: { name: string; ok: boolean; note?: string }[]
}

/** An emoji put on a message, or taken off it (see ItemData). */
export interface Reaction {
  type: 'reaction'
  /** The id of the message it is on. */
  on: number
  /** One emoji, or empty when the one before is taken away. */
  emoji: string
  by: 'user' | 'bot'
}

/**
 * A message waiting for a bot. Everything said to a bot (by the owner, another bot, a subagent or a
 * run of an automation reporting back) waits in its thread's queue, and the server lets one in at a time:
 * the bot answers it in a turn of its own before the next goes in.
 */
export interface Queued {
  id: number
  threadId: string
  /** The message as it will go into the conversation. Its files have no path until then: the bot gets its copies when it reads the message. */
  message: Said
  /** The owner asked for it to be read now, ahead of the others, by the bot as it works. */
  now: boolean
  createdAt: number
}

/**
 * Messages an app kept until it could reach the server (POST /api/outbox): to one bot, one of its
 * threads, or one channel, in the order they were written. Each has a name of its own, by which the
 * server knows one it already has, so that an app which never got the answer can send it again.
 * What is sent to a bot in one go is read by it in one turn.
 */
export interface Outbox {
  to: OutboxTo
  messages: Unsent[]
}

export interface OutboxTo {
  kind: 'bot' | 'thread' | 'channel'
  id: string
}

/** One message as an app sends it from what it kept. */
export interface Unsent {
  /** The app's own name for it, made when it was written and never used again. */
  id: string
  text: string
  /** How long ago it was written, in milliseconds: a length of time, since the two clocks may differ. */
  age: number
  /** To a bot or a thread: the ids of its files, which wait on the server by now (POST /api/bots/:id/attachments). */
  attachments?: string[]
  /** To a bot or a thread: what the app held of the conversation when it was written: its last item, and when what the bot had raised was raised (Flag.at). */
  seen?: { item: number; flag: number | null }
  /** To a channel: whom it names, the files it names there, and what it answers. */
  mentions?: ChannelMention[]
  files?: { path: string }[]
  replyTo?: number
  /** Only asks whether the message of this name is there, which was sent before without an answer: 'taken' when it is, 'files' when it has to be sent. */
  ask?: true
}

/**
 * What became of one message of an outbox. 'taken': the server has it, now or from before. 'later':
 * it cannot be taken yet, because as many messages as may already wait for the bot, or because one
 * before it did not get in. 'files': some of its files no longer wait here, so they have to go up
 * again. 'refused': it cannot be taken, and why, in words.
 */
export interface OutboxResult {
  id: string
  state: 'taken' | 'later' | 'files' | 'refused'
  /** Why it was refused: there is no such bot, thread or channel for them any more; it is archived; or something else. */
  why?: 'gone' | 'archived' | 'other'
  reason?: string
  /** To a channel: the message as it was posted just now. */
  posted?: ChannelMessage
}

/**
 * What a phone's share sheet sends, with its files, in one sealed piece (POST /api/parcel, read by
 * apps/server/src/parcels.ts): what it is, which comes first in it. Its files follow in this order.
 */
export interface Parcel {
  to: OutboxTo
  message: Omit<Unsent, 'attachments' | 'files' | 'seen' | 'replyTo'>
  files: { name: string; size: number }[]
}

/** What became of a parcel. What was posted is not in it: the answer is not sealed. */
export interface ParcelResult extends Omit<OutboxResult, 'posted'> {
  /** With 'taken': shows the phone that its own computer says so. Only then does it let go of what it sent. */
  receipt?: string
}

export interface Item {
  id: number
  threadId: string
  data: ItemData
  createdAt: number
}

/**
 * When an automation that goes by the clock runs. Times of day are in the time zone of the computer running OpenKumi.
 * 'daily' runs at `time` ("HH:MM") on the days of the week in `days` (0 is Sunday), every day when it is empty.
 * 'interval' runs every `minutes`, counted from when it was turned on or from the run before; with `between`, only within those hours.
 */
export type Schedule =
  | { type: 'once'; at: number }
  | { type: 'daily'; time: string; days: number[] }
  | { type: 'interval'; minutes: number; between?: Between }

/**
 * The hours of the day an automation that repeats keeps to: it runs at `from`, then every so many
 * minutes up to `until` itself, which is later the same day ("HH:MM" both), on the days of the week
 * in `days` (0 is Sunday), every day when it is empty. Outside them it does not run, also after the
 * computer was asleep. Missing from servers from before (see `About.hours`), which run at all hours.
 * An app sends null to take them away; an interval sent without them keeps the ones it had.
 */
export interface Between {
  from: string
  until: string
  days: number[]
}

/**
 * What an automation that runs "when something changes" looks at. OpenKumi itself, not a model,
 * looks every `every` minutes and starts a run only when what it finds differs from last time.
 * `track` is for a result in JSON that lists items: the objects in a list that have the first field
 * are the items, that field tells them apart, and the others are what counts as an item changing.
 * The run is then told which items are new, updated or gone. Without it, any change counts.
 */
export type Watch = {
  every: number
  track: string[]
  /** With `track`: a run starts only when an item is new, not when one changed or is gone (new mail, not mail that was filed away). Missing from older servers. */
  only?: 'new'
} & (
  /** One of the bot's superpower tools that only reads, called with the same arguments each time. `app` is the service it belongs to, for display. */
  | { on: 'tool'; tool: string; arguments: Record<string, unknown>; app: string }
  /** A public web address, fetched without a sign-in. */
  | { on: 'page'; url: string }
)

/**
 * What starts an automation: the clock, a change in something it watches, or a call from one of
 * the bot's apps (its webhook) about one of `events`, or about anything when none is named. `app`
 * is the superpower's name, for display.
 */
export type Trigger =
  | { kind: 'time'; schedule: Schedule }
  | { kind: 'watch'; watch: Watch }
  | { kind: 'hook'; hook: { power: string; app: string; events: string[] } }

/** How a watch's latest look went. 'baseline' is a look that only noted where things stand. */
export interface WatchCheck {
  at: number
  outcome: 'baseline' | 'unchanged' | 'changed' | 'failed'
  /** What changed, or why the look failed. */
  detail: string | null
}

/**
 * A prompt a bot is given without being asked: at set times, or when something it watches changes.
 * Each run happens in the background, in a thread of its own beneath the bot's conversation, and
 * what came of it is passed to the conversation for the bot to tell the user. The owner makes
 * automations in the app; bots make them with their tools.
 */
export interface Automation {
  id: string
  /** The bot that does it. */
  botId: string
  title: string
  prompt: string
  trigger: Trigger
  /**
   * What its runs work on, when that is not what its bot runs on. Null follows the bot: whatever
   * the bot runs on at the time.
   */
  runsOn: RunsOn | null
  /**
   * Only when there's news: a run that finds nothing worth telling ends with "Nothing to report."
   * and is not passed on to the conversation. A run that failed always is. Missing from older
   * servers, where it is off.
   */
  onlyNews?: boolean
  /**
   * Whether the phone's first screen names it when it runs next, or while it runs: true or false as
   * its owner or a bot set it, null to follow the rule (`onHomeByRule` in @openkumi/client/automations):
   * named, unless it is a watch, starts when an app calls, or runs more often than once an hour.
   * Missing from older servers, where the rule is followed and it cannot be changed.
   */
  onHome?: boolean | null
  /** Paused when false. */
  enabled: boolean
  /** Who made it: 'user' for the owner, or the id of the bot that made it. */
  createdBy: string
  /** When it runs next, or for a watch when it looks next. Null when it is paused, will not run again, or waits for its app to call. */
  nextRunAt: number | null
  lastRunAt: number | null
  /** How the last run went. 'missed' when the computer was off or asleep at the time it was due. */
  lastStatus: 'running' | 'completed' | 'failed' | 'stopped' | 'missed' | null
  lastError: string | null
  /** The thread of the last run. */
  lastThreadId: string | null
  /** For a watch: how its latest look went. */
  lastCheck: WatchCheck | null
  createdAt: number
  updatedAt: number
}

/**
 * What a phone's widgets show (GET /api/widgets): an artifact's number, and the bots and automations
 * they are shortcuts to. The widgets ask for it themselves, with the app closed, and the phone gives
 * them little time and memory: so this and no more, rather than the whole AppState.
 */
export interface WidgetState {
  /** The main assistant's id. */
  main: string
  /** In the owner's order, or as they were made. The ones hidden from the lists are marked. */
  bots: (Pick<Bot, 'id' | 'name' | 'emoji' | 'formerIds'> & { hidden?: true })[]
  /** The one changed last first, as in the library. */
  artifacts: (Pick<ArtifactSummary, 'id' | 'botId' | 'title' | 'every' | 'refreshed' | 'glance'> & { failed?: true })[]
  automations: Pick<Automation, 'id' | 'botId' | 'title' | 'lastRunAt' | 'lastStatus'>[]
}

/** A message found by searching a bot's conversations, the current one and the archived ones. */
export interface HistoryMatch {
  /** The bot whose conversation it is in. Missing from older servers. */
  botId?: string
  threadId: string
  itemId: number
  /** Who said it: the owner, the bot, a subagent reporting back, a run of an automation reporting back, or another bot (named in `name`). */
  from: 'user' | 'bot' | 'subagent' | 'automation' | 'other'
  /** The other bot's name. */
  name?: string
  /** The part of the message around the first word that matched. */
  snippet: string
  createdAt: number
}

export interface BriefingSettings {
  /** After the owner accepts the expanded summary, include the bots' own notes and recent chat. */
  team?: boolean
  chatTasks?: boolean
  tomorrow?: boolean
  /** Opaque agenda source keys. */
  excluded?: string[]
  /** null follows the visible bot list. An explicit selection keeps only those bots. */
  bots: string[] | null
  topics: ('attention' | 'replies' | 'automations')[]
  focus: string
  schedule: 'off' | 'daily' | 'weekdays'
  /** HH:mm on the computer running the bots. */
  time: string
}

export interface BriefingLine {
  item: number
  text: string
  kind: 'news' | 'needs' | 'task' | 'event'
  /** Dates and times in the computer's local zone. */
  day?: string
  time?: string
  end?: string
}

export interface BriefingSource {
  botId: string
  threadId: string
  item: number
  flagAt?: number
  answered?: boolean
  lines?: BriefingLine[]
  failed?: boolean
}

export interface AgendaSource {
  key: string
  botId: string
  service: 'apple-calendar' | 'google-calendar' | 'todoist'
  name: string
  color?: string
}

export interface AgendaItem {
  source: string
  /** Opaque identity for the same record read through two bots. */
  identity?: string
  title: string
  day: string
  time?: string
  end?: string
  location?: string
  priority?: number
  /** Only issued by the server for an open, completable Todoist task. */
  ticket?: string
  ask?: boolean
}

export interface Agenda {
  sources: AgendaSource[]
  items: AgendaItem[]
  unavailable: string[]
  day: string
  tomorrow: string
}

/** Today’s short, read-only summary, separate from the bots’ conversations. */
export interface DailySummary {
  at: number
  status: 'working' | 'ready' | 'failed' | 'empty'
  text: string
  /** A zero item opens the live conversation. A question expires when its flag changes. */
  sources: BriefingSource[]
}

/** Settings for the whole app, stored on the server. Things that belong to one device (theme, text size) are kept in the browser instead. */
export interface Settings {
  briefing: BriefingSettings
  /** Let other devices on the local network use OpenKumi (they need the access code). */
  lan: boolean
  /** Which browser program the bots drive. "chromium" is the one that comes with Playwright. */
  browserChannel: 'chrome' | 'msedge' | 'chromium'
  /** What a new bot runs on. Empty means what the main assistant runs on, model and effort too. */
  defaultProvider: string
  defaultWebSearch: boolean
  defaultShowBrowser: boolean
  /** Providers switched off: they are not offered for bots. */
  disabledProviders: string[]
  /** Where the Claude Code, Codex, Grok and Antigravity programs are, when they should not be looked up. */
  claudePath: string
  codexPath: string
  grokPath: string
  agyPath: string
  opencodePath: string
  /** The address of a local model server, when it is not Ollama or LM Studio at their usual place. */
  localUrl: string
  /** How many model steps one turn may take before it is stopped. */
  maxSteps: number
  /** How many subagents of one chat may run at the same time. */
  maxSubagents: number
  /** How many levels of subagents may spawn subagents. 0 switches subagents off. */
  maxDepth: number
  /** Bots may send each other messages (message_bot), and a new bot may be given a first one. */
  botMessages: boolean
  /** Where the internet reaches this computer's webhook port, such as "https://my-mac.example.ts.net". Empty until the owner gives it. */
  hookAddress: string
  /** How much of a bot's AGENTS.md is loaded into each conversation, in characters. */
  instructionsLimit: number
  /**
   * How long a conversation may get, in tokens (roughly), before its older part is replaced by a
   * summary. For bots on an API or a local model; Claude Code, Codex and Grok look after this themselves.
   */
  historyLimit: number
  /** Write everything Claude Code, Codex and Grok print to the server log. */
  debugEngines: boolean
  /**
   * A server installed on its own fetches a new version by itself and starts it once no bot is
   * working. Off, it only updates when asked. One inside the desktop app updates with the app.
   */
  autoUpdate: boolean
  /**
   * Whether this server tells OpenKumi's makers how it is used and what goes wrong in it
   * (apps/server/src/telemetry.ts). Null until its owner has been asked: nothing is sent before.
   */
  telemetry: boolean | null
  /**
   * The order the bots are listed in, in the sidebar and on the phone: as they were made, the one
   * last talked with first, or the owner's own order (`botOrder`). The same on every device.
   */
  botSort: BotSort
  /** The owner's own order, as bot ids. A bot that is not in it comes after the ones that are, as they were made. */
  botOrder: string[]
  /**
   * Bots their owner hid from the list, as bot ids: ones they use through their other bots. Both
   * apps list them apart, folded away under Hidden; they work as any other bot does. Never the
   * main assistant, which the apps list whatever this says.
   */
  hiddenBots: string[]
  /**
   * Channels this person hid from the list, as channel ids: ones their bots use between them. Both
   * apps list them under Hidden, beside the hidden bots, and do not count what is new in them; a
   * message that names the person shows and notifies them as anywhere. Missing from older servers.
   */
  hiddenChannels: string[]
  /**
   * The language the person reads OpenKumi in ("en", "es"), which their bots write to them in:
   * "" until an app has said. An app says it when it first finds it unsaid, and when the person
   * picks a language in it. Missing from older servers.
   */
  language: Language | ''
  /**
   * The colour themes the person made (Settings › Appearance › Theme), offered on every device
   * beside the built-in ones. Which theme a device wears is its own choice. Missing from older servers.
   */
  themes: CustomTheme[]
  /**
   * The mail bots write, in every mailbox, ends with “Sent with OpenKumi, my AI assistant”, in the
   * language the person reads OpenKumi in (apps/server/src/mail/line.ts). Null, which is on, until
   * the person switches it; false from a start that found they had emptied the line a mail
   * superpower used to have of its own. Missing from older servers.
   */
  mailSignature: boolean | null
}

export type BotSort = 'created' | 'recent' | 'manual'

/**
 * A colour theme of the person's own: a colour, how much of it the backgrounds take, and whether
 * buttons are in it or black and white. Each app works the rest out, light and dark
 * (packages/client/src/themes.ts).
 */
export interface CustomTheme {
  /** Made by the app that made the theme, as "mine-" and a few letters and digits. */
  id: string
  name: string
  /** As "#rrggbb". */
  color: string
  background: 'plain' | 'touch' | 'more'
  buttons: 'accent' | 'plain'
}

/** One thing a server sent to OpenKumi's makers, as it was sent. */
export interface TelemetryEvent {
  event: string
  /** When it happened, as an ISO date. */
  at: string
  properties: Record<string, unknown>
}

/** What a server shows its owner about what it sends: its id (null while it sends nothing), what went last (newest first), and how much waits. */
export interface TelemetryReport {
  id: string | null
  sent: TelemetryEvent[]
  waiting: number
}

/** What an app says about itself when it connects, for the server to count which apps are in use. */
export interface AppInfo {
  app: 'desktop' | 'iphone' | 'android'
  version: string
  os: 'macos' | 'windows' | 'linux' | 'ios' | 'android' | 'other'
}

/**
 * What an app records about itself, for the server it is connected to to send (never what a
 * screen shows, only that it was opened). The server has the list of what each may carry
 * (apps/server/src/telemetry-events.ts) and leaves out anything else; a test holds the two together.
 */
export type AppEvent =
  | { event: 'app opened'; first: boolean; language: Language; device_language: string }
  | { event: 'language changed'; from: Language | 'device'; to: Language | 'device' }
  | { event: 'welcome answered'; choice: 'local' | 'pair' }
  | { event: 'screen opened'; screen: string }
  | { event: 'dictation started' }
  | { event: 'palette used'; picked: PalettePick; typed: boolean }
  | { event: 'bot opened by number' }
  | { event: 'app error'; type: string; position: string }

/** What kind of thing was picked in the desktop app's search (⌘K): never which one. */
export type PalettePick = 'bot' | 'action' | 'place' | 'command' | 'setting' | 'superpower' | 'automation' | 'conversation' | 'message' | 'person'

/**
 * Whether OpenKumi opens when someone logs in to the computer a server runs on (GET /api/login-item).
 * - `app`: the server runs inside the desktop app there, which can be opened at login (`item`,
 *   once the app has said so, a moment after the server starts);
 * - `service`: it was installed on its own as a service, which starts at login by itself;
 * - `installed`: it was installed on its own and started by hand;
 * - `source`: it runs from the repository.
 */
export interface ServerLoginItem {
  how: 'app' | 'service' | 'installed' | 'source'
  item?: LoginItem
}

/** How a server stands with its own updates (apps/server/src/update.ts). */
export interface ServerUpdate {
  /**
   * How this server gets a new version:
   * - `installed`: it was installed on its own (openkumi.ai/install.sh) and can update itself;
   * - `app`: it runs inside the desktop app and is updated with it: asked to update, it has the
   *   app fetch its new version and restart into it, when that app can update itself (`updatable`);
   * - `source`: it runs from the repository, where a new version is fetched with git.
   */
  how: 'installed' | 'app' | 'source'
  /**
   * Whether asking it to update (POST /api/update) does anything: always for one installed on its
   * own, and for one inside a desktop app that updates itself. Missing from older servers, of which
   * only an installed one could be asked.
   */
  updatable?: boolean
  /** The newest version there is, once it has been looked up. The same as the server's own when it is up to date. */
  latest: string | null
  /**
   * The version that is in place and is started next, when that is newer than the one running.
   * Not always `latest`: a newer one still may have come out since, and not have been fetched.
   * Missing from older servers.
   */
  staged?: string | null
  /**
   * - `idle`: nothing is going on;
   * - `checking`: looking up the newest version;
   * - `downloading`: fetching it;
   * - `ready`: the new version is in place, and the server starts it as soon as no bot is working
   *   (inside the desktop app: the app has it, and was asked to restart into it);
   * - `failed`: see `error`.
   */
  state: 'idle' | 'checking' | 'downloading' | 'ready' | 'failed'
  error: string
  /** When the newest version was last looked up, in milliseconds, or 0. */
  checkedAt: number
  /**
   * How many conversations, subagents and runs are at work right now: what a restart would cut off.
   * Inside the desktop app, that is the bots of every server the app runs, since it restarts them all.
   */
  working: number
}

/** Facts about this installation, for the About and Access pages. */
export interface About {
  version: string
  node: string
  platform: string
  port: number
  /** Started with --lan, so the network setting cannot be switched off from the app. */
  lanForced: boolean
  /** The time zone automations keep to, such as "Europe/Berlin". */
  timeZone: string
  /** Whether an automation that repeats can be kept to hours of the day (`Between`). Missing from older servers, which would drop them. */
  hours?: boolean
  /** Whether the owner can react to a bot's replies with an emoji (Reaction). Missing from older servers, which have nowhere to keep one. */
  reactions?: boolean
  /** Screen questions have their own identity and cannot dismiss a pending answer. */
  screenAsk?: boolean
  /** Whether it takes messages an app kept (Outbox). Missing from older servers, which are sent them one at a time, as they always were. */
  outbox?: boolean
  /** The port, on this computer only, that takes the calls of webhooks: what a tunnel from the internet points at. */
  hooksPort: number
  /** The number the apps compare with their own (packages/shared/src/protocol.ts). */
  protocol: number
  /**
   * The person whose server this is, by the name they have on its computer ("juan-cruz"): each
   * person there has a server of their own. Missing from servers from before people had names.
   */
  person?: string
  /** The name of the computer it runs on ("mac-mini"), without the network's part. Missing from older servers. */
  computer?: string
  /**
   * OpenKumi Connect is set up for this computer: a setting names the service, or the computer is
   * registered with it (ConnectStatus). Its page in Settings is shown by the app on the computer
   * itself. Missing when it is not, and from older servers.
   */
  connect?: boolean
  /**
   * Whether this server would send anything to OpenKumi's makers if its owner agreed, and why not
   * when it would not (it runs from its source, say). Only a server that can is asked about.
   * A server from before there was any of this says nothing here.
   */
  telemetry?: { can: boolean; why: string }
}

export interface ProviderInfo {
  id: string
  name: string
  /** 'cli' is an agent program installed on this computer (Claude Code, Codex, Grok, Antigravity) that OpenKumi drives. */
  kind: 'apikey' | 'cli' | 'local'
  connected: boolean
  detail: string
  /** What to do to connect it, when it is not connected. */
  hint?: string
  /**
   * Offered for bots: it is connected, and not switched off in Settings. A provider that is not
   * found is off until it is. Missing (a server from before) means switched on.
   */
  enabled?: boolean
  /** For a program on this computer: where it was found, and which version it is. */
  path?: string
  version?: string
  baseUrl?: string
  /**
   * The ids of its models, where a bot on any other one cannot answer: Ollama runs only what was
   * downloaded. Missing where that is not known, as with the programs, which take models they do not list.
   */
  models?: string[]
}

/**
 * What the bots' models used in one stretch of time, on one provider and model, for one bot. The
 * server counts it as each model reports it (apps/server/src/usage.ts).
 */
export interface UsageRow {
  /** Which stretch of time: its place in `Usage.starts`. */
  at: number
  /** The bot it was for. It may have been deleted since. */
  botId: string
  provider: string
  /** The model as whatever ran it names it ("claude-opus-5-5"), or "default" when it did not say. */
  model: string
  /** The tokens the model was sent, of which `cached` were read from a cache, and the tokens it wrote. */
  input: number
  cached: number
  output: number
  /**
   * What that would have cost at the API's list prices, in US dollars: as the program that ran the
   * model says, or else worked out from a public list of prices. Null when there is no price to go
   * by: a model on this computer, or one the list does not have.
   */
  cost: number | null
}

/** What the bots' models used over the last hours or days: how many tokens, and what they would have cost as API calls. */
export interface Usage {
  /** Divided by the day, or for the last 24 hours by the hour. */
  step: 'hour' | 'day'
  /**
   * Where each stretch begins, oldest first. A day is a date on the calendar of the computer that
   * runs the bots ("2026-11-23"); an hour is a moment ("2026-11-23T14:00:00.000Z").
   */
  starts: string[]
  rows: UsageRow[]
  /** When this server began to count: what was used before is not known. Null when nothing has been counted yet. */
  since: number | null
  /** When the list of prices was last fetched, or null when there is none to go by (the server could not reach it). */
  pricedAt: number | null
}

/**
 * How the owner and their bots worked together over a stretch of time, for Stats › Team View: who
 * wrote to whom and when, the automations that ran, the helpers bots sent out, the owner's calls,
 * the questions bots put to the owner, and the superpowers each bot used. Only who, when and how
 * much: nothing anyone wrote is in it.
 */
export interface Team {
  /** Where the time it covers begins and ends. */
  from: number
  to: number
  /** The bots there are now, and the deleted ones that took part, by the name they last had. */
  bots: TeamBot[]
  /** What happened, oldest first. */
  events: TeamEvent[]
  /** How often each bot used each superpower (and its browser and the web), added up. `name` is the superpower's, when it is one. */
  powers: { bot: string; power: string; name?: string; uses: number }[]
}

export interface TeamBot {
  id: string
  name: string
  emoji: string
  look: Look
  /** When it was made. */
  joined: number
  /** Deleted since: it is shown as it was. */
  gone?: boolean
}

/**
 * One thing that happened. `message` is one bot writing to another (`ask` when it wanted a reply),
 * `mine` the owner writing to a bot, `question` a bot asking the owner something, `call` the
 * owner calling a bot, `run` one of a bot's automations running, `helper` a bot sending out a helper.
 */
export type TeamEvent =
  | { at: number; kind: 'message'; from: string; to: string; ask: boolean }
  | { at: number; kind: 'mine'; to: string }
  | { at: number; kind: 'question'; from: string }
  | { at: number; kind: 'call'; bot: string }
  | { at: number; kind: 'run'; bot: string; title: string }
  | { at: number; kind: 'helper'; bot: string }

/** One allowance of a plan: how much of it is used up, and when it starts over. */
export interface UsageLimit {
  /** What it covers, for people: "5-hour session", "Week", "Week, Opus only". */
  label: string
  /** How much of it is used, from 0 to 100. */
  used: number
  /** When it starts over, or null when the provider does not say. */
  resetsAt: number | null
}

/** The limits of the plan a provider is signed in with, as its own program reports them. */
export interface ProviderLimits {
  provider: string
  /** The plan, as far as the program names it: "Max plan". Empty otherwise. */
  plan: string
  limits: UsageLimit[]
  /** Why there are none, when there are none, for people. Empty otherwise. */
  note: string
  checkedAt: number
}

export interface BrowserTab {
  id: string
  url: string
  title: string
  /** The thread whose window the tab is in (the window says so too; kept for older apps). */
  threadId: string | null
  windowId: string
}

/**
 * A window of a bot's browser. Every thread that browses (the conversation, a subagent, a run of an
 * automation) has one of its own, so sessions running at once never get in each other's way, while all of
 * them share the bot's profile: its cookies and logins.
 */
export interface BrowserWindow {
  id: string
  /** The thread that works in it; null for the window the browser starts with, until a thread needs one. */
  threadId: string | null
  /** The tab the bot works in. */
  activeTab: string | null
  /**
   * The view of an app that has taken control of it (each app view makes up an id of its own), or
   * null while the bot has it. Only that view can use the page; the bot can then only read it.
   */
  controller: string | null
  /** What the bot asked the owner to do in it, such as signing in, while it waits for them. */
  request: string | null
  /** A login the owner typed in it, which they are asked whether to keep. Not sent by servers from before logins. */
  offer?: LoginOffer | null
  /** When the bot last used it. */
  usedAt: number
}

export interface BrowserState {
  running: boolean
  headless: boolean
  tabs: BrowserTab[]
  windows: BrowserWindow[]
}

export interface Partial {
  text: string
  reasoning: string
}

export type ServerEvent =
  | { type: 'briefing'; summary: DailySummary | null }
  | { type: 'bot.upsert'; bot: Bot }
  | { type: 'bot.delete'; id: string }
  /**
   * A bot's id changed from `from` to `bot.id`: the same bot, in the same place in the list. Apps
   * from before this event are sent a bot.delete and a bot.upsert after it, which say as much to them.
   */
  | { type: 'bot.move'; from: string; bot: Bot }
  /** `seq`: the number of the change, from one count for every thread (see AppState.seq). */
  | { type: 'thread.upsert'; thread: Thread; seq: number }
  | { type: 'thread.delete'; id: string; seq: number }
  | { type: 'artifact.upsert'; artifact: ArtifactSummary }
  | { type: 'artifact.records'; id: string }
  | { type: 'artifact.delete'; id: string }
  | { type: 'automation.upsert'; automation: Automation }
  | { type: 'automation.delete'; id: string }
  | { type: 'hook.upsert'; hook: Hook }
  | { type: 'hook.delete'; id: string }
  | { type: 'item.add'; item: Item }
  /** Something already in a conversation was rewritten: a secret that had been written out in it was taken out. */
  | { type: 'item.change'; item: Item }
  /** How much of a video going up to YouTube was sent (see Upload): the item it is, in thread `threadId`. Not kept: the item has where it was at its last change. */
  | { type: 'upload.progress'; threadId: string; item: number; sent: number; size: number }
  /** A message began to wait for a bot, or one that waits changed. */
  | { type: 'queue.upsert'; message: Queued }
  /** A waiting message went into its conversation, or was taken back. */
  | { type: 'queue.remove'; id: number }
  | { type: 'stream.delta'; threadId: string; kind: 'text' | 'reasoning'; delta: string }
  /** `calls` is sent along because whether bots can be called depends on the providers. */
  | { type: 'providers'; providers: ProviderInfo[]; calls: CallsInfo }
  /** The call under way began, changed or ended (null). `error` is why it ended, when it was not hung up. */
  | { type: 'call'; call: Call | null; error?: string }
  /** Something was said on the call: `text` is the next few words, or with `done` the whole of what was just said. */
  | { type: 'call.words'; callId: string; role: 'user' | 'assistant'; text: string; done: boolean }
  | { type: 'settings'; settings: Settings }
  | { type: 'update'; update: ServerUpdate }
  /** The superpower catalog changed. Sent to an app that fetches the catalog itself (see AppState.superpowers) as `superpowers.changed` instead. */
  | { type: 'superpowers'; superpowers: Superpower[]; categories: string[] }
  /** The superpower catalog changed, for an app that connected with `without=superpowers`: one that shows it fetches it again. */
  | { type: 'superpowers.changed' }
  | { type: 'superpower.status'; botId: string; id: string; status: SuperpowerStatus | null }
  /** The owner changed how a bot may use one of its superpowers: an app showing those settings fetches them again. */
  | { type: 'superpower.settings'; botId: string; id: string }
  | { type: 'files.changed'; botId: string }
  /** A bot's secrets changed: one was added, replaced or removed. */
  | { type: 'secrets.changed'; botId: string }
  /** Something about a bot's proactive updates changed (a look, what it keeps an eye on, its pace): an app showing them fetches them again. */
  | { type: 'proactive.changed'; botId: string }
  | { type: 'browser.state'; botId: string; state: BrowserState }
  /** A channel this server's person is in, or is asked to join, is new or changed. */
  | { type: 'channel.upsert'; channel: Channel }
  /** A channel is no longer listed: its person declined it or left it. */
  | { type: 'channel.remove'; id: string }
  /** Something new was posted in a channel this server's person is in. */
  | { type: 'channel.message'; message: ChannelMessage }
  /** The people on this computer changed: one was added, renamed or removed, or chose another name to be shown by. */
  | { type: 'people'; people: PersonCard[] }
  /**
   * The server is still there. Sent as a connection opens, every 20 seconds after, and in answer to
   * an app's own ping. An app that hears nothing for a while asks, and takes a connection that does
   * not answer as gone (packages/client/src/connection.ts); one that never heard a ping does not ask.
   */
  | { type: 'ping' }

/**
 * Someone with bots on this computer, as others are shown them: by the name they go by here (their
 * folder's name, "jcmartinezdev") and the name they chose to be shown by ("Juan").
 */
export interface PersonCard {
  name: string
  display: string
}

/**
 * A bot as a channel shows it, written there by its owner's server when the bot was added and
 * whenever it changes, so nobody else's server ever reads the bot's own folder.
 */
export interface ChannelBot {
  /** The person whose bot it is. */
  owner: string
  id: string
  name: string
  emoji: string
  look: Look
  description: string
  addedAt: number
  /** When it left the channel: its owner took it out, left, or deleted it, or its id changed. Its posts stay. Null while it is in. */
  removedAt: number | null
}

/** Who posted something in a channel: a person, or a person's bot. */
export type ChannelAuthor = { kind: 'person'; person: string } | { kind: 'bot'; owner: string; botId: string }

/** Someone or some bot named in a message with @, as the app picked them. */
export type ChannelMention = { kind: 'person'; person: string } | { kind: 'bot'; owner: string; botId: string }

/** A file in a channel's files, as a message names it: where it is, and which version it was when it was posted. */
export interface ChannelFile {
  path: string
  size: number
  /** The recorded version it was posted as (a change in the channel's history), or '' when there is no history. */
  version: string
}

/** One message in a channel. Nothing posted in a channel is ever changed or taken away. */
export interface ChannelMessage {
  /** One count for the channel, in the order things were posted. */
  id: number
  channelId: string
  at: number
  author: ChannelAuthor
  text: string
  files: ChannelFile[]
  mentions: ChannelMention[]
  /**
   * A bot's post: who asked it for what it posted, and where. 'channel' is its owner mentioning
   * it in the channel; 'chat' its owner asking in its own conversation; 'automation' a run of one
   * of its automations, which nobody asked for at the time.
   */
  asked?: { by: string; via: 'channel' | 'chat' | 'automation'; /** For 'channel': the run it was posted from, in its owner's server. */ run?: string }
  /** The message it answers, with who wrote that and its start in a line, so it can be shown without fetching it. */
  reply?: { id: number; author: ChannelAuthor; text: string }
}

/** A person in a channel, and how they stand: asked to join, in it, or gone. */
export interface ChannelPerson {
  person: string
  state: 'invited' | 'joined' | 'declined' | 'left'
  /** Who asked them in; empty for whoever made the channel. */
  invitedBy: string
  /** When they last changed: invited, joined, declined or left. */
  at: number
}

/**
 * A channel: a place on this computer where its people and their bots post messages and files. It
 * has no model and is not a bot. A bot only ever works for its owner: in a channel it reads what
 * others post, and does something only when its owner asks. Channels are kept in a folder of
 * their own beside the people's, and every person's server reads and writes it.
 */
export interface Channel {
  id: string
  name: string
  /** What it is for, in a line. */
  purpose: string
  createdBy: string
  createdAt: number
  /** Made read-only for everyone: nothing new can be posted, nothing is taken away. Null while open. */
  archivedAt: number | null
  archivedBy: string | null
  people: ChannelPerson[]
  /** Every bot that has been in it, for its posts to be shown by: the ones in it now have no `removedAt`. */
  bots: ChannelBot[]
  /** How this server's person stands in it: invited, or in it. Channels they declined or left are not listed. */
  me: 'invited' | 'joined'
  /** The last message, for the list. */
  last: Pick<ChannelMessage, 'id' | 'at' | 'author' | 'text'> | null
  /** How far this server's person has read, and how many messages after that are not theirs. */
  readTo: number
  unread: number
  /** Among the unread ones, one names this server's person or one of their bots. */
  mentioned: boolean
  /** The server keeps what a message answers. Missing from older servers, which would drop it. */
  replies?: boolean
  /** The newest message that names this server's person (or a bot of theirs) and is unread, for a notification. */
  mention: Pick<ChannelMessage, 'id' | 'at' | 'author' | 'text'> | null
  /** How many files it has. */
  files: number
  /** Counts every file shared in it, a new version too: a view of its files fetches them again when it changes. Missing from older servers. */
  filesRev?: number
}

/** A file in a channel's files, as its list shows it. */
export interface ChannelFileEntry {
  path: string
  size: number
  modifiedAt: number
  /** How many versions are recorded; 1 when there is no history. */
  versions: number
  /** Who shared its latest version. */
  by: ChannelAuthor | null
}

/** One recorded version of a file in a channel. */
export interface ChannelFileVersion {
  version: string
  at: number
  by: ChannelAuthor | null
  /** What was said of it when it was shared. */
  note: string
}

/** Another computer that was paired with this server and may use it. */
export interface PairedComputer {
  id: string
  name: string
  pairedAt: number
  lastSeenAt: number
  /** It got in by signing in to OpenKumi Connect (ConnectStatus), not with a pairing code. Missing from every other one. */
  via?: 'sign-in'
}

/**
 * How the computer a server runs on stands with OpenKumi Connect: a service people sign in to, so
 * that their own devices reach their bots without a pairing code, and an admin says who has bots on
 * which computer (apps/server/src/connect/). The computer registers there with a key of its own;
 * no account is ever signed in on it. Only the app on that computer itself is told any of this.
 * - `unregistered`: the service does not know this computer;
 * - `asking`: a code is shown, waiting to be typed on the service's web page;
 * - `registered`: it is in a group there;
 * - `gone`: the service no longer takes its key (`why`), and the computer has stopped asking.
 */
export interface ConnectStatus {
  state: 'unregistered' | 'asking' | 'registered' | 'gone'
  /** The service's web page, once it has said. */
  web?: string
  /** The computer's public key, which is how the service knows it, while it has one. */
  key?: string
  /** While asking: the code, and until when it works. */
  code?: string
  expiresAt?: number
  /** While asking: who here the one registering said they are, by their name on this computer; null for nobody. */
  claims?: string | null
  /** Why the last code is no longer there to type, when it was not used. */
  ended?: 'expired' | 'refused'
  /** Once registered: what the service calls this computer and its group, since when, and the account that added it, as the identity provider signed it. */
  computer?: string
  group?: string
  registeredAt?: number
  by?: string
  /** Once registered: the account the person this server runs for is tied to, by its email. Their devices get in by signing in with it. Missing while they are tied to none. */
  account?: string
  /** When the service last answered this computer. */
  touchedAt?: number
  /** The account that typed the code, waiting for a yes at this computer before `person` here is tied to it. `id` is sent back with the answer, so that it is taken for this question and no other. */
  claim?: { id: string; person: string; email: string }
  /** Someone here said they are the one registering, but who typed the code could not be checked, so they were not tied to an account. */
  unchecked?: string
  /** Why the service stopped taking this computer's key. */
  why?: 'replaced' | 'forgotten'
}

export type BrowserInput =
  | { kind: 'move' | 'down' | 'up'; x: number; y: number; button?: 'left' | 'right' | 'middle' }
  | { kind: 'wheel'; x: number; y: number; dx: number; dy: number }
  | { kind: 'keydown' | 'keyup'; key: string }
  | { kind: 'text'; text: string }

export type ClientEvent =
  | { type: 'browser.subscribe'; botId: string; tabId: string }
  | { type: 'browser.unsubscribe'; botId: string; tabId: string }
  /** Only reaches the page from the connection whose view has control of the tab's window. */
  | { type: 'browser.input'; botId: string; tabId: string; input: BrowserInput }
  /**
   * Taking control of a window for the view `viewer`, handing it back to the bot, or saying no to
   * what the bot asked. Control goes back to the bot by itself when the connection closes.
   */
  | { type: 'browser.control'; botId: string; windowId: string; viewer: string; action: 'take' | 'give' | 'decline' }
  /** Whether the connection is still there: the server answers with a ping of its own. Sent only to a server that sends pings. */
  | { type: 'ping' }

export interface AppState {
  /** Missing on servers from before Today. */
  briefing?: DailySummary | null
  bots: Bot[]
  /**
   * The threads an app keeps a list of: every conversation, and the subagents and runs that are
   * at work or changed in the last hour. Any other is fetched when it is opened.
   */
  threads: Thread[]
  /** The id of the server's database. Change numbers from another database (one started afresh) mean nothing here. */
  database: string
  /** The number of the latest change to any thread. Asked for with `?since=` and this database's id, only what changed after it is sent. */
  seq: number
  /**
   * Present in the answer to `?since=`: `threads` then holds only the threads of the list that
   * changed after that change, and these are the ones removed since.
   */
  removed?: string[]
  artifacts?: ArtifactSummary[]
  automations: Automation[]
  /** The webhooks that are set up, for every bot. */
  hooks: Hook[]
  /** Every message that waits for a bot, oldest first. */
  queue: Queued[]
  providers: ProviderInfo[]
  /** Whether bots can be called. */
  calls: CallsInfo
  /** The call under way, if there is one. */
  call: Call | null
  browsers: Record<string, BrowserState>
  /**
   * The superpower catalog, and the groups it shows in their order. Left out for an app that asks
   * with `without=superpowers`: it fetches them from /api/superpowers/catalog when a view shows them.
   */
  superpowers?: Superpower[]
  superpowerCategories?: string[]
  /** How each bot's superpowers with a service stand, by bot id then superpower id. */
  superpowerStatus: Record<string, Record<string, SuperpowerStatus>>
  /** Where everything is stored, for display (e.g. "~/.openkumi"). */
  home: string
  settings: Settings
  /** What every setting is when nothing has been changed, for "reset to default". */
  defaults: Settings
  about: About
  update: ServerUpdate
  /** The channels this server's person is in or is asked to join. Missing from older servers. */
  channels?: Channel[]
  /** Everyone with bots on this computer, this server's person among them. Missing from older servers. */
  people?: PersonCard[]
}

