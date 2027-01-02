// What the desktop app's window and the app behind it say to each other. The window is the
// interface (apps/web); the app behind it (apps/desktop) keeps the list of environments, runs the
// one on this computer, and tells the window which environment to connect to.
import type { Listener } from './dictation'
import type { Language } from './i18n'
import type { ServerLoginItem, ServerUpdate } from './types'

/** An OpenKumi server on another computer, reached over the network. */
export interface RemoteEnvironment {
  id: string
  name: string
  /** Where it can be reached. `found` ones were reported by the server; the others were put in by hand. */
  addresses: { url: string; found?: boolean }[]
  enabled: boolean
  /** Whose bots it holds, by the name they have on that computer, once it has said. */
  person?: string
  /** It was added by signing in to OpenKumi Connect, not with a pairing code: as whom, when, and which of that account's places it is (SignedInPlace). */
  signedIn?: { email?: string; at: number; place: string }
}

/**
 * Somewhere the account that signed in to OpenKumi Connect has bots: a person on a computer.
 * - `added`: this app got in there, and it is one of the environments (`environment`) from now on;
 * - `waiting`: it cannot be reached from where this computer is, and is added by itself once it can;
 * - `here`: it is this computer, whose bots the app shows already;
 * - `failed`: it was there and did not take the sign-in (`error`).
 */
export interface SignedInPlace {
  id: string
  /** What it is called: "Juan on Mac mini". */
  name: string
  computer: string
  group: string
  state: 'added' | 'waiting' | 'here' | 'failed'
  environment?: string
  error?: string
}

/** OpenKumi on this computer, run by the app in a process of its own while it is turned on. */
export interface LocalEnvironment {
  enabled: boolean
  state: 'off' | 'starting' | 'running' | 'failed'
  /** Why it could not start, when it failed. */
  error: string
  /** False when OpenKumi was already running here and the app joined it instead of starting it. */
  startedHere: boolean
  /**
   * Nobody has bots on this computer yet. Whoever turns the local environment on is the first
   * person here, and this is what they are called unless they give another name: the name of
   * their account on the computer. Missing once someone has, and from older apps.
   */
  nobodyYet?: string
  /**
   * Who has bots on this computer, the first person first. Each one's bots are shown in this app
   * by picking them. Known only while the local environment runs.
   */
  people?: string[]
  /** Whose bots the window shows when it shows this computer: one of `people`. */
  person?: string
  /** The first person here, whose server the local environment is: it starts the others', and cannot be removed. */
  first?: string
}

/**
 * Someone with bots on this computer. Each person has a server of their own here, apart from the
 * others' (apps/server/src/people.ts); the local environment is the first person's.
 */
export interface PersonHere {
  /** What they are called here, which is also their folder's name: small letters, digits and dashes. */
  name: string
  /** The port their server listens on. */
  port: number
  /** The person the local environment is: whoever sits at this app. */
  me: boolean
  running: boolean
}

/** What the window needs to talk to the environment it shows. */
export interface Link {
  /** "local", or the id of a remote environment. */
  id: string
  name: string
  /**
   * The server's addresses, like http://192.168.1.20:4317, in the order they are tried. A remote
   * one is only sent the key once it has shown it is the server (packages/client/src/addresses.ts).
   */
  addresses: string[]
  /** The key sent with every request: the server's own access code on this computer, or the key this computer was given when it was paired. */
  token: string
  /** The server is on this computer. */
  local: boolean
  /** The server's own id, once known: another server answering at one of the addresses is not it. */
  serverId?: string
  /**
   * Whose bots these are, when the server is on this computer: each person there has a server of
   * their own, so another person here is another environment to the window.
   */
  person?: string
}

/**
 * Whether the app opens when someone logs in to the computer it is on (apps/desktop/src/loginItem.ts).
 * Its servers start with it, so this is what keeps the bots there working after a restart. Each
 * computer has its own: asked in the welcome, on the computer that runs the bots, and changed in
 * Settings › Environments, there or from another computer paired with it.
 */
export interface LoginItem {
  /** Whether it can be changed: not in a copy run from the repository, nor on a system the app has no way to do it on. */
  can: boolean
  on: boolean
  /** On a Mac: switched off in System Settings › Login Items, where alone it can be switched on again. */
  blocked?: boolean
  /**
   * On a Mac: after a restart nobody is logged in until someone types the password, so the app
   * opens only then. `fileVault` when that is why: with FileVault on, a Mac never logs in by itself.
   */
  needsLogin?: boolean
  fileVault?: boolean
  /** The question was answered on this computer, in the welcome or once afterwards. */
  asked: boolean
  /** What this computer is called, as its owner named it (a Mac's Computer Name). */
  computer: string
}

/** How the app stands with its own updates (apps/desktop/src/updates.ts). */
export interface AppUpdate {
  /**
   * - `none`: nothing newer is known;
   * - `checking`: looking for a newer version;
   * - `downloading`: fetching it, `progress` percent done;
   * - `ready`: it is downloaded, and takes this version's place when the app next quits or is restarted for it;
   * - `failed`: see `error`;
   * - `unsupported`: this copy cannot update itself (it runs from the repository, or was installed as a package the system updates).
   */
  state: 'none' | 'checking' | 'downloading' | 'ready' | 'failed' | 'unsupported'
  /** The newer version, once one is found. */
  version: string | null
  progress: number
  error: string
  /** When it last looked, in milliseconds, or 0. */
  checkedAt: number
}

/**
 * What a server the app runs tells the app, over the channel between the two processes
 * (apps/desktop/src/local.ts, apps/server/src/update.ts). Both come in the same app, so they
 * are always the same version.
 * - `ready`: it listens;
 * - `working`: how many of its bots are at work, said again whenever that changes;
 * - `update`: it was asked over the network to update (POST /api/update), which is the app's to
 *   do. The app answers with `updated` once it has looked for its new version and fetched it.
 * - `login-item`: it was asked over the network to have the app open at login, or not
 *   (POST /api/login-item). The app answers with a `login-item` of the same `id`.
 * - `person`: someone's server here is to be started (`run`) or stopped, which is the app's to do,
 *   since it runs them: the first person's server says so when OpenKumi Connect had someone made,
 *   brought back or removed (apps/server/src/connect/piece.ts). The list of people is the
 *   server's own to change. The app answers with a `person` of the same `id`.
 * - `people`: the list of people here has just changed that way, for the app to show.
 */
export type FromServer =
  | { type: 'ready'; port: number }
  | { type: 'working'; working: number }
  | { type: 'update'; id: number; now: boolean }
  | { type: 'login-item'; id: number; on: boolean }
  | { type: 'person'; id: number; name: string; run: boolean }
  | { type: 'people' }

/**
 * What the app tells each server it runs (apps/desktop/src/updateAsked.ts).
 * - `app-update`: how the app stands with its update, which the server reports as its own;
 *   `asked` once it was asked to restart into it, and `elsewhere`, the bots at work in the app's
 *   other servers, which that restart would stop too;
 * - `updated`: the answer to an `update` of the same `id`, sent after the `app-update` it ended with.
 * - `login-item`: whether the app opens at login, told when the server starts and whenever it
 *   changes; with the `id` of the `login-item` it answers, and the `error` that stopped it, if any.
 * - `person`: the answer to a `person` of the same `id`: done, or the `error` that stopped it.
 */
export type ToServer =
  | { type: 'app-update'; update: AppUpdate; asked: boolean; elsewhere: number }
  | { type: 'updated'; id: number }
  | { type: 'login-item'; item: LoginItem; id?: number; error?: string }
  | { type: 'person'; id: number; error?: string }

export const SCREEN_KEYS = ['Alt+Space', 'CommandOrControl+Shift+Space', 'CommandOrControl+Shift+K', ''] as const
export type ScreenKey = (typeof SCREEN_KEYS)[number]

export interface DesktopState {
  screenKey?: { key: ScreenKey; taken: boolean }
  /** Only the temporary window that owns a single screen selection. */
  screenAsk?: { botId: string }
  version: string
  /** Missing from older apps. */
  update?: AppUpdate
  platform: string
  fullScreen: boolean
  local: LocalEnvironment
  environments: RemoteEnvironment[]
  /** The environment the window shows ("local" or a remote one's id), or null when none is turned on. */
  current: string | null
  /** Null while there is nothing to connect to: no environment turned on, or the local one still starting. */
  connection: Link | null
  /**
   * This app is what the computer opens the way back from a sign-in in its own browser with, so a
   * superpower's sign-in can happen there. Only an installed app can be. Missing from older apps.
   */
  catchesSignIns?: boolean
  /**
   * This app can wait on this computer for a sign-in to come back from its browser (`listenForSignIn`),
   * as services that send it back only to the computer itself want (Google). Missing from older apps.
   */
  listensForSignIns?: boolean
  /**
   * The language the app is in (`now`), whether it was chosen in Settings rather than taken from
   * the computer, and the languages the computer is set to, most wanted first. Missing from older apps.
   */
  language?: { now: Language; chosen: boolean; system: string[] }
  /** Whether the app opens when someone logs in to this computer. Missing from older apps. */
  loginItem?: LoginItem
  /**
   * Signing in is offered as a way to add environments: a setting names where OpenKumi Connect is.
   * `waiting` are the places a sign-in found that this computer could not reach yet, `email` who
   * signed in, and `until` when that sign-in runs out, with whatever still waits then. All kept only
   * while something waits. Missing when no setting does, and from older apps.
   */
  connect?: { email?: string; waiting: { id: string; name: string; computer: string; group: string }[]; until?: number }
}

export type EnvironmentStatus = 'connected' | 'unreachable' | 'refused' | 'outdated' | 'newer' | 'off'

/** How a remote environment stands, and what each of its addresses said (see `Answer` in packages/client/src/addresses.ts). */
export interface EnvironmentReport {
  status: EnvironmentStatus
  addresses: Record<string, 'ok' | 'refused' | 'other' | 'outdated' | 'newer' | 'unreachable' | 'blocked'>
  /** The version of OpenKumi there, when it said. */
  version?: string
  /** It runs an older OpenKumi but showed it is the paired computer, so it can be asked to update itself (`updateEnvironment`). */
  canUpdate?: boolean
  /** What it said of its updates (GET /api/update), when it was asked (`serverUpdates`) and is connected. */
  update?: ServerUpdate
  /**
   * Whether OpenKumi there opens at login (GET /api/login-item), when it is connected: null when it
   * runs a version too old to say, missing when it did not answer the question just then.
   */
  loginItem?: ServerLoginItem | null
}

/** A notification about one bot: that it needs its owner, or has something for them to read now. */
export interface Notice {
  /** The bot's id: one notification per bot, and where a click on it leads. */
  id: string
  title: string
  body: string
}

/** What the window can ask of the app (see apps/desktop/src/preload.ts). */
export interface DesktopBridge {
  screen: {
    open(botId?: string): Promise<void>
    shortcut(key: ScreenKey): Promise<void>
    snapshot(): Promise<Uint8Array>
    ready(): void
    float(x: number, y: number, width: number, height: number): void
    chat(botId: string, threadId?: string): void
  }
  /** The state as it was when the window loaded, so the first thing drawn is already right. */
  initial: DesktopState
  /** Called with the new state whenever it changes. Returns a function that stops the calls. */
  onState(listener: (state: DesktopState) => void): () => void
  /** Asks each remote environment, at each of its addresses, whether it is there and still accepts this computer. */
  statuses(): Promise<Record<string, EnvironmentReport>>
  /** Show another environment. On this computer ("local"), `person` picks whose bots it shows. */
  open(id: string, person?: string): Promise<void>
  /**
   * Turn the local environment on (OpenKumi runs on this computer) or off (it does not). `name` is
   * what the first person here is called, when nobody has bots here yet (`nobodyYet`).
   */
  setLocal(on: boolean, name?: string): Promise<void>
  /**
   * The people with bots on this computer, looked after from here: only the app on the computer
   * that runs the bots can, never one connected from elsewhere. Every change resolves with the
   * list as it is then, and needs the local environment to have been started by this app.
   * Missing from older apps.
   */
  people?: {
    /** Bots of their own for someone else: their server is started, and the window shows them. */
    add(name: string): Promise<PersonHere[]>
    rename(name: string, to: string): Promise<PersonHere[]>
    /** Stops their server. What it held is kept. The window goes back to the first person's bots if it showed theirs. */
    remove(name: string): Promise<PersonHere[]>
  }
  /** Start the local environment again after it failed. */
  retry(): Promise<void>
  /** Pair with OpenKumi on another computer, using the code that computer shows, and add it. */
  add(input: { address: string; code: string; name: string }): Promise<void>
  /**
   * Signing in to OpenKumi Connect, when `connect` is in the state. `signIn` opens the computer's
   * browser to sign in, then adds every computer that has bots of that account and can be reached;
   * it resolves with what it found, and who signed in. `forget` stops waiting for a place that could
   * not be reached, and throws the sign-in away once nothing waits. Missing from older apps.
   */
  connect?: {
    signIn(): Promise<{ email?: string; places: SignedInPlace[] }>
    forget(id: string): Promise<void>
  }
  /** Rename a remote environment, or turn it on or off. */
  update(id: string, patch: { name?: string; enabled?: boolean }): Promise<void>
  remove(id: string): Promise<void>
  /**
   * Adds an address to a remote environment, once whatever answers there has shown it is that
   * environment (or nothing answers yet). `checked` says whether it answered.
   */
  addAddress(id: string, address: string): Promise<{ checked: boolean }>
  /** Forgets an address that was put in by hand. */
  removeAddress(id: string, url: string): Promise<void>
  /** Keeps what the window learned about the environment it shows: its server's id, the addresses the server reports, and whose bots it holds. */
  learn(id: string, learned: { serverId?: string; addresses?: string[]; person?: string }): Promise<void>
  /**
   * Asks a server this app does not run to fetch its newest version and start it once its bots
   * are done, or at once (`now`): a remote environment, by its id, or "local" for OpenKumi on this
   * computer started outside this app. A remote one's key only goes to an address that has shown
   * it is that environment. Resolves with what it said it will do. Missing from older apps.
   */
  updateEnvironment?(id: string, now?: boolean): Promise<string>
  /**
   * How every server this app does not run stands with its updates: each remote environment that
   * is turned on, by its id, and OpenKumi on this computer as "local" when it was started outside
   * this app. Each is asked as `statuses` does, and then, with its key, what it says of its updates
   * (`update`). Missing from older apps.
   */
  serverUpdates?(): Promise<Record<string, EnvironmentReport>>
  /**
   * Has the app open when someone logs in to this computer, or not, and notes that the question was
   * answered here. Resolves with how it stands then. Missing from older apps.
   */
  setLoginItem?(on: boolean): Promise<LoginItem>
  /**
   * The same for OpenKumi on another computer, a remote environment by its id: its server has the
   * app it runs in do it. Its key only goes to an address that has shown it is that environment.
   * Missing from older apps.
   */
  setEnvironmentLoginItem?(id: string, on: boolean): Promise<ServerLoginItem>
  /** Opens System Settings at Login Items, where a Mac switches what opens at login. Missing from older apps. */
  openLoginItems?(): Promise<void>
  /** Looks for a newer version of this app now. Missing from older apps. */
  checkForUpdate?(): Promise<void>
  /** Quits, puts the downloaded version in place and opens it. The local environment is stopped first. Missing from older apps. */
  installUpdate?(): Promise<void>
  /**
   * Puts the app in a language, or back to the computer's (null): its menus at once, the window
   * once it loads again. Missing from older apps.
   */
  setLanguage?(language: Language | null): Promise<void>
  /**
   * Asks the person for a folder to put files in that they download together (a gallery's photos).
   * Gives the folder by an id this window writes to it with, and its name to show; null when they
   * picked none. The window never learns where on the computer it is. Missing from older apps.
   */
  chooseFolder?(): Promise<{ id: string; name: string } | null>
  /**
   * Starts a file in a folder picked with chooseFolder, never over a file there: gives an id to
   * write it with, a part at a time (a video can be larger than the window can hold), and the name
   * it is saved under. Missing from older apps.
   */
  startFile?(folder: string, name: string): Promise<{ id: string; name: string }>
  /** Adds the next part of a file started with startFile. */
  writeFile?(id: string, data: Uint8Array): Promise<void>
  /** Ends a file started with startFile: kept when `ok`, else taken away again. */
  endFile?(id: string, ok: boolean): Promise<void>
  /**
   * Gives the address of a page to show in a frame (a page a bot showed, wrapped for drawing).
   * The address is a site of its own, so the page cannot reach the window.
   */
  showPage(html: string): Promise<string>
  /**
   * Dictation on this computer: what is said is written down here, with the Mac's speech models,
   * and only the words reach the window. Missing from older apps.
   */
  dictation?: Listener & {
    /** Whether this computer can take dictation: a Mac with macOS 26 or later. */
    available(): Promise<boolean>
    /** Opens the place in System Settings where the app can be allowed to use the microphone. */
    openMicrophoneSettings(): Promise<void>
  }
  /**
   * Asks the person, the first time, whether the app may use the microphone, for a call. Resolves
   * with whether it may. Missing from older apps.
   */
  microphone?(): Promise<boolean>
  /**
   * What the bots the window shows have for their owner, for the app to show outside the window:
   * `count` on the app's icon, and each of `notices` as a notification, shown while the window is
   * not in front and taken back once it is no longer among them. Missing from older apps.
   */
  attention?(count: number, notices: Notice[]): Promise<void>
  /** Opens a notification or a particular conversation from a floating reply. */
  onNotice?(listener: (id: string, threadId?: string) => void): () => void
  /**
   * Called when the window's search is asked for: ⌘K (Ctrl+K) wherever the keyboard is in the
   * window, or Search… in the menu bar. Missing from older apps.
   */
  onPalette?(listener: () => void): () => void
  /** An untrusted request to preview an installed template, separate from account sign-ins. */
  onTemplate?(listener: (request: import('./templates.ts').TemplateRequest) => void): () => void
  /**
   * Called with the address a sign-in in this computer's own browser came back to, for the window
   * to pass on to its environment. One that came before anything listened goes to the first listener.
   * Missing from older apps.
   */
  onSignIn?(listener: (url: string) => void): () => void
  /**
   * Starts waiting, on this computer alone, for a sign-in in its browser to come back, and gives the
   * address the service is to send the browser to. Called again with the value the sign-in was
   * started with (`expect`, its `state`), once that is known: only a way back that carries it is
   * taken, once, and reaches `onSignIn`. Missing from older apps.
   */
  listenForSignIn?(expect?: string): Promise<string>
}
