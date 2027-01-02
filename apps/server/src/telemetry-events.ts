// Everything the server can tell OpenKumi's makers, and nothing else: the events, when each is
// recorded, and what each carries. telemetry.ts records and sends them and checks every value
// against this list; the page in the docs is written from it (apps/docs/scripts/telemetry.mjs),
// which is why nothing else is in this file and it starts nothing.

/**
 * What a value may be: one of the choices listed; a whole number; yes or no; a version of
 * OpenKumi; a name from OpenKumi's own code or catalog (never one a person chose); or several such names.
 */
export type Kind = readonly string[] | 'count' | 'flag' | 'version' | 'name' | 'names'
export interface Carried {
  is: Kind
  what: string
}
export interface Spec {
  when: string
  carries: Record<string, Carried>
  /**
   * Recorded by an app about itself, and handed to the server it is connected to, which checks it
   * like any other event and sends it. The apps send nothing on their own.
   */
  from?: 'app'
}

export const ENGINES = ['codex', 'claude-code', 'grok', 'antigravity', 'opencode', 'local', 'openai-compatible', 'other'] as const
/** What starts an automation: the clock, a change in something it watches, or a webhook. */
const TRIGGERS = ['time', 'watch', 'hook'] as const

/** The languages the apps are in (LANGUAGES in packages/shared/src/i18n.ts; a test keeps them the same). */
export const APP_LANGUAGES = ['en', 'es', 'de', 'fr', 'pt'] as const

/**
 * The languages a computer or phone may be set to, as an app sends the first of its own: the
 * language alone, with the country or script only where it decides which translation people need
 * (Brazil's Portuguese or Portugal's, simplified or traditional Chinese). Any other is "other".
 */
export const DEVICE_LANGUAGES = [
  'en', 'es', 'de', 'fr', 'pt-BR', 'pt-PT', 'pt', 'it', 'nl', 'pl', 'cs', 'sk', 'uk', 'ru', 'be', 'tr', 'el', 'sv', 'da', 'no', 'fi', 'is',
  'hu', 'ro', 'bg', 'hr', 'sr', 'sl', 'bs', 'mk', 'sq', 'et', 'lv', 'lt', 'ca', 'eu', 'gl', 'ga', 'cy', 'he', 'ar', 'fa', 'ur', 'hi', 'bn',
  'pa', 'gu', 'mr', 'ta', 'te', 'kn', 'ml', 'si', 'ne', 'id', 'ms', 'fil', 'th', 'vi', 'km', 'lo', 'my', 'ja', 'ko', 'zh-Hans', 'zh-Hant',
  'mn', 'kk', 'uz', 'az', 'ka', 'hy', 'sw', 'am', 'af', 'zu', 'yo', 'ha', 'other',
] as const

/**
 * The screens of the two apps, by the names they have in the code: the desktop app's welcome,
 * chat, automations, browser and pages of settings, and the phone app's routes (apps/mobile/app,
 * where "[botId]" stands for whichever bot: the bot itself is never named).
 */
export const SCREENS = [
  'welcome', 'today', 'chat', 'channel', 'automations', 'artifacts', 'usage', 'team', 'browser',
  ...['profile', 'general', 'appearance', 'chat', 'providers', 'bots', 'superpowers', 'prompt', 'browser', 'environments', 'connect', 'advanced', 'privacy', 'about'].map((page) => `settings/${page}`),
  'home', 'library', 'story', 'pair', 'scan', 'sign-in', 'telemetry', 'picture', 'file', 'call', 'chat/[id]', 'channel/[id]', 'channel/[id]/files', 'channel/[id]/members', 'channel/new', 'browser/[botId]', 'bot/[botId]', 'model/[botId]', 'automations/[id]', 'automations/prompt', 'artifacts/[id]',
  'settings', 'settings/server', 'settings/new-bots', 'settings/order', 'settings/usage', 'settings/stats', 'settings/bot/[botId]', 'settings/look/[botId]', 'settings/voice/[botId]', 'settings/secrets/[botId]/[name]',
  'settings/secrets/[botId]', 'settings/logins/[botId]', 'settings/channels/[botId]', 'settings/things/[botId]', 'settings/things/[botId]/[id]', 'settings/looks/[botId]',
  'superpowers/[botId]', 'superpowers/[botId]/[id]', 'superpowers/[botId]/[id]/file', 'superpowers/[botId]/[id]/files', 'superpowers/[botId]/[id]/problem', 'superpowers/[botId]/[id]/sign-in', 'superpowers/[botId]/[id]/folders', 'superpowers/[botId]/[id]/reading',
  'workspace/[botId]', 'workspace/[botId]/change', 'workspace/[botId]/changes', 'workspace/[botId]/file', 'workspace/[botId]/folder',
  'other',
] as const

/** Sent with every event an app recorded, besides what is sent with every event. */
export const FROM_APP = {
  app: { is: ['desktop', 'iphone', 'android', 'other'], what: 'Which app.' },
  app_version: { is: 'version', what: 'The version of the app.' },
  app_os: { is: ['macos', 'windows', 'linux', 'ios', 'android', 'other'], what: 'What the app runs on.' },
} as const satisfies Record<string, Carried>

/** Sent with every event. */
export const ALWAYS = {
  version: { is: 'version', what: 'The version of OpenKumi the server is.' },
  how: { is: ['app', 'installed', 'source'], what: 'How the server runs: inside the desktop app, installed on its own, or from its source.' },
  os: { is: ['darwin', 'linux', 'win32', 'other'], what: 'The kind of computer: a Mac, Linux or Windows.' },
  arch: { is: ['arm64', 'x64', 'other'], what: 'The kind of processor.' },
} as const satisfies Record<string, Carried>

export const EVENTS = {
  'server started': {
    when: 'Each time the server starts.',
    carries: {
      updated_from: { is: 'version', what: 'The version it ran as before, when this start is the first of a new one.' },
    },
  },
  'daily summary': {
    when: 'Once a day, and when the server starts on a day it has not sent one.',
    carries: {
      bots: { is: 'count', what: 'How many bots there are.' },
      conversations: { is: 'count', what: 'How many conversations there are.' },
      automations_time: { is: 'count', what: 'How many automations run at set times.' },
      automations_watch: { is: 'count', what: 'How many automations watch something.' },
      automations_hook: { is: 'count', what: 'How many automations are started by a webhook.' },
      superpowers: { is: 'names', what: 'Which superpowers of the catalog are switched on for at least one bot.' },
      engines: { is: 'names', what: 'Which engines the bots run on.' },
      paired: { is: 'count', what: 'How many other computers and phones are paired.' },
      lan: { is: 'flag', what: 'Whether other computers on the network may connect.' },
      public_address: { is: 'flag', what: 'Whether an address for webhooks has been set. The address itself is not sent.' },
      language: { is: ['unset', ...APP_LANGUAGES], what: 'The language the bots write to their person in, as an app told the server: “unset” until one has.' },
    },
  },
  'app connected': {
    when: 'When an app connects, at most once a day for each app.',
    carries: {
      app: { is: ['desktop', 'iphone', 'android', 'other'], what: 'Which app.' },
      app_version: { is: 'version', what: 'The version of the app.' },
      app_os: { is: ['macos', 'windows', 'linux', 'ios', 'android', 'other'], what: 'What the app runs on.' },
      local: { is: 'flag', what: 'Whether the app is on the same computer as the server.' },
    },
  },
  'message sent': {
    when: 'When a bot is given something to read.',
    carries: {
      from: { is: ['user', 'parent', 'subagent', 'trigger', 'automation', 'bot', 'follow', 'superpower'], what: 'Who it is from: you, a bot handing work to a subagent, a subagent reporting back, an automation starting or reporting, another bot, OpenKumi telling a bot how work it follows in an app stands, or OpenKumi telling a bot that a superpower it offered you is active.' },
      engine: { is: ENGINES, what: 'The engine the bot runs on.' },
      attachments: { is: 'count', what: 'How many files came with it.' },
      on_call: { is: 'flag', what: 'Whether it was said on a call.' },
    },
  },
  'run finished': {
    when: 'When a bot has worked through what was waiting for it.',
    carries: {
      engine: { is: ENGINES, what: 'The engine the bot runs on.' },
      outcome: { is: ['done', 'stopped', 'failed'], what: 'Whether it finished, was stopped, or failed.' },
      seconds: { is: 'count', what: 'How long it took.' },
      steps: { is: 'count', what: 'How many times the model was asked.' },
      error: { is: 'name', what: 'When it failed: the place in OpenKumi’s code where it did, such as “src/agent.ts:turn”.' },
    },
  },
  'tokens used': {
    when: 'When a bot has worked through what was waiting for it, once for each model it used.',
    carries: {
      engine: { is: ENGINES, what: 'The engine the bot runs on.' },
      model: { is: 'name', what: 'The model, as its maker names it, such as “claude-opus-5-5”. For a local model, or one reached at an address you gave, only “local” or “other”: what such a model is called is yours.' },
      input_tokens: { is: 'count', what: 'How many tokens the model was sent, as whatever runs it counts them.' },
      cached_tokens: { is: 'count', what: 'How many of those were read from a cache.' },
      output_tokens: { is: 'count', what: 'How many tokens the model wrote.' },
      total_tokens: { is: 'count', what: 'The two together: what it was sent and what it wrote.' },
    },
  },
  'tool failed': {
    when: 'When a tool a bot called came back with an error.',
    carries: {
      tool: { is: 'name', what: 'The tool, when it is one of OpenKumi’s own. For a tool of a superpower, only “service”.' },
      superpower: { is: 'name', what: 'For a tool of a superpower: which superpower of the catalog.' },
      error: { is: 'name', what: 'The place in OpenKumi’s code where it failed.' },
    },
  },
  'bot created': {
    when: 'When a bot is made.',
    carries: {
      by: { is: ['user', 'bot', 'server'], what: 'Whether you made it, a bot did, or it is the first bot, which the server makes itself.' },
      engine: { is: ENGINES, what: 'The engine it runs on.' },
    },
  },
  'bot deleted': { when: 'When a bot is deleted.', carries: {} },
  'superpower switched': {
    when: 'When a superpower is switched on or off for a bot.',
    carries: {
      superpower: { is: 'name', what: 'Which superpower of the catalog.' },
      on: { is: 'flag', what: 'On or off.' },
    },
  },
  'superpower offered': {
    when: 'When a bot offered you a superpower on a card in its conversation, to activate or to deactivate, once that card is answered or no longer waits.',
    carries: {
      superpower: { is: 'name', what: 'Which superpower of the catalog.' },
      on: { is: 'flag', what: 'Whether it was offered to activate (on) or to deactivate (off).' },
      outcome: { is: ['done', 'declined', 'timeout', 'hurried', 'stopped'], what: 'How the card ended: you did it, said not now, left it unanswered, had a message of yours read now instead (Read now), or the bot was stopped.' },
      for_other_bot: { is: 'flag', what: 'Whether the main bot offered it for another bot.' },
    },
  },
  'mail servers looked up': {
    when: 'When you give an email address to activate Email, and OpenKumi looks up where its mail servers are. The address, its domain and the servers are not sent.',
    carries: {
      how: { is: ['list', 'mx', 'domain', 'database', 'dns', 'guess', 'none'], what: 'Where the answer came from: OpenKumi’s own list of providers, the name of the server the domain’s mail goes to, the domain’s own settings file, Mozilla’s database of providers, the domain’s service records, a guess that answered, or nowhere.' },
      provider: { is: 'name', what: 'For a provider of OpenKumi’s own list: which one. Left out for any other.' },
    },
  },
  'approval asked': {
    when: 'When a bot wants to do something its owner set to “Ask me first”, and a card asks them.',
    carries: { superpower: { is: 'name', what: 'Which superpower of the catalog.' } },
  },
  'reaction added': {
    when: 'When an emoji is put on a message: by you on a bot’s reply, or by a bot on yours. Which emoji, and on which message, is not sent.',
    carries: { by: { is: ['user', 'bot'], what: 'Whether you put it there, or the bot.' } },
  },
  'proactive look': {
    when: 'When a bot has looked over its conversation for something to tell you unasked (a proactive update). What it read, kept an eye on or wrote is not sent.',
    carries: {
      kind: { is: ['routine', 'timed', 'asked'], what: 'What set it off: its pace, something it kept an eye on coming due, or you pressing “Look now”.' },
      outcome: { is: ['said', 'nothing', 'dropped', 'failed'], what: 'Whether it wrote to you, had nothing to say, wrote something that was not passed on, or could not look.' },
      engine: { is: ENGINES, what: 'The engine the bot runs on.' },
      searches: { is: 'count', what: 'How many times it searched the web.' },
    },
  },
  'proactive review': {
    when: 'When a week of a bot’s proactive updates has been read for how you took them.',
    carries: {
      updates: { is: 'count', what: 'How many updates it wrote that week.' },
      taken_up: { is: 'count', what: 'How many of them you took up.' },
      moved: { is: ['up', 'same', 'down'], what: 'Whether the bot looks more often, as often, or less often from then on.' },
    },
  },
  'proactive thing removed': { when: 'When you have a bot stop following something it kept an eye on.', carries: {} },
  'approval answered': {
    when: 'When the owner answers such a card.',
    carries: {
      superpower: { is: 'name', what: 'Which superpower of the catalog.' },
      answer: { is: ['allowed', 'drafted', 'declined', 'failed'], what: 'Done, kept as a draft instead, said no to, or said yes to and it failed.' },
    },
  },
  'automation created': {
    when: 'When an automation is made.',
    carries: {
      trigger: { is: TRIGGERS, what: 'What starts it: the clock (“time”), a change in something it watches, or a webhook (“hook”).' },
      by: { is: ['user', 'bot'], what: 'Whether you made it or a bot did.' },
    },
  },
  'automation ran': {
    when: 'When a run of an automation is over.',
    carries: {
      trigger: { is: TRIGGERS, what: 'What started it: the clock (“time”), a change in something it watches, or a webhook (“hook”).' },
      outcome: { is: ['done', 'failed'], what: 'Whether it finished or failed.' },
    },
  },
  'channel made': {
    when: 'When someone makes a channel.',
    carries: {
      people: { is: 'count', what: 'How many other people they asked to join it.' },
      bots: { is: 'count', what: 'How many of their bots they put in it.' },
    },
  },
  'channel run': {
    when: 'When work a person asked of their bot in a channel is over.',
    carries: {
      outcome: { is: ['posted', 'failed', 'stopped'], what: 'Whether the bot posted what it came to, failed, or was stopped.' },
    },
  },
  'call ended': {
    when: 'When a call with a bot is over.',
    carries: {
      seconds: { is: 'count', what: 'How long it lasted.' },
      failed: { is: 'flag', what: 'Whether it ended because something went wrong.' },
      botHungUp: { is: 'flag', what: 'Whether the bot hung up, after it was told goodbye.' },
    },
  },
  'browser taken over': { when: 'When you take control of a bot’s browser window.', carries: {} },
  'app opened': {
    from: 'app',
    when: 'When an app is opened, once it has reached a server.',
    carries: {
      first: { is: 'flag', what: 'Whether it is the first time the app was opened on that computer or phone.' },
      language: { is: APP_LANGUAGES, what: 'The language the app is shown in.' },
      device_language: { is: DEVICE_LANGUAGES, what: 'The first language the computer or phone is set to: the language alone, such as “fr”, with the country or script only for Portuguese and Chinese. One not on the list is sent as “other”.' },
    },
  },
  'language changed': {
    from: 'app',
    when: 'When a language is picked in the app’s settings.',
    carries: {
      from: { is: [...APP_LANGUAGES, 'device'], what: 'The language it was in before, or “device” when it followed the computer’s or phone’s.' },
      to: { is: [...APP_LANGUAGES, 'device'], what: 'The language picked, or “device” to follow the computer’s or phone’s.' },
    },
  },
  'welcome answered': {
    from: 'app',
    when: 'When a way to start is chosen on the app’s welcome.',
    carries: {
      choice: { is: ['local', 'pair'], what: 'Running the bots on this computer, or pairing with another one.' },
    },
  },
  'screen opened': {
    from: 'app',
    when: 'The first time a screen is opened each time the app runs.',
    carries: {
      screen: { is: SCREENS, what: 'Which screen, by its name in the code. Never which bot or conversation it shows.' },
    },
  },
  'dictation started': { from: 'app', when: 'When the microphone is pressed to dictate a message. What is said stays on the device.', carries: {} },
  'palette used': {
    from: 'app',
    when: 'When something is picked in the desktop app’s search (⌘K).',
    carries: {
      picked: { is: ['bot', 'action', 'place', 'command', 'setting', 'superpower', 'automation', 'conversation', 'message', 'person'], what: 'What kind of thing was picked. Never which one, nor what was typed.' },
      typed: { is: 'flag', what: 'Whether something was typed to find it.' },
    },
  },
  'bot opened by number': { from: 'app', when: 'When ⌘1–9 (Ctrl+1–9) opens one of the first nine bots in the desktop app.', carries: {} },
  'app error': {
    from: 'app',
    when: 'When something goes wrong in an app, at most ten times each time the app runs.',
    carries: {
      type: { is: 'name', what: 'The kind of error, such as “TypeError”.' },
      position: { is: 'name', what: 'Where in the app’s own program it happened: the file, line and column, such as “index-B7xk.js:12:3401”. Not the error’s message.' },
    },
  },
  $exception: {
    when: 'When something goes wrong in the server: a run fails, something in the background fails, or the server crashes (sent the next time it starts).',
    carries: {
      where: { is: ['run', 'background', 'crash'], what: 'What failed: a bot’s run, something the server does in the background, or the server itself.' },
      error: { is: 'name', what: 'The place in OpenKumi’s code where it failed.' },
      type: { is: 'name', what: 'The kind of error, such as “TypeError”.' },
      frames: { is: 'names', what: 'The trail through OpenKumi’s own code that led there: file, function and line. Not the error’s message, and nothing from outside OpenKumi’s code.' },
    },
  },
} as const satisfies Record<string, Spec>
