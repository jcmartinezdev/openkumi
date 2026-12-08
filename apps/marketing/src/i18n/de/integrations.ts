// The German of the Integrations catalog (pages/[...lang]/integrations/index.astro), each
// integration's page (pages/[...lang]/integrations/[id]/index.astro) and the catalog's groups
// (lib/superpowers.ts). The superpowers' own taglines and what they can do are in their folders
// (apps/server/superpowers/*/superpower.json, `translations`), as in the app.
export const de: Record<string, string> = {
  // The catalog's groups, as the app says them (packages/client/src/es.ts).
  'catalog group::Productivity': 'Produktivität',
  'catalog group::Work': 'Arbeit',
  'catalog group::Creative': 'Kreativ',
  'catalog group::Marketing': 'Marketing',
  'catalog group::Travel': 'Reisen',
  'catalog group::Everyday': 'Alltag',
  'catalog group::Home': 'Zuhause',
  'catalog group::Fun': 'Spaß',
  'catalog group::Other': 'Sonstiges',

  // What an app can call a bot's webhook about (lib/superpowers.ts, eventName).
  'webhook event::An issue is created': 'Ein Issue wird erstellt',
  'webhook event::An issue is changed': 'Ein Issue wird geändert',
  'webhook event::An issue is removed': 'Ein Issue wird entfernt',
  'webhook event::A comment is written': 'Ein Kommentar wird geschrieben',

  // The catalog.
  'Integrations: the apps and know-how your bots can have · OpenKumi': 'Integrationen: die Apps und das Know-how, die deine Bots haben können · OpenKumi',
  '{all} superpowers an OpenKumi bot can have: {apps} apps it works in, such as Notion, Linear and Todoist, signed in with an account of its own, and {knowHow} kinds of know-how with nothing to sign in to. Switched on one bot at a time.':
    '{all} Superkräfte, die ein OpenKumi-Bot haben kann: {apps} Apps, in denen er arbeitet, etwa Notion, Linear und Todoist, angemeldet mit einem eigenen Konto, und {knowHow} Arten von Know-how, ganz ohne Anmeldung. Eingeschaltet wird Bot für Bot.',
  'Superpowers for your bots': 'Superkräfte für deine Bots',
  'The apps a bot can work in, and the know-how it can have. You switch each one on for one bot at a time. The ones that work in an app sign in with an account of the bot’s own, and a bot can use what you give it, but never give itself more.':
    'Die Apps, in denen ein Bot arbeiten kann, und das Know-how, das er haben kann. Du schaltest jede einzeln ein, Bot für Bot. Die, die in einer App arbeiten, melden sich mit einem eigenen Konto des Bots an, und ein Bot kann nutzen, was du ihm gibst, sich aber nie selbst mehr geben.',
  '<b>{count}</b> apps, signed in with the bot’s own account': '<b>{count}</b> Apps, angemeldet mit dem eigenen Konto des Bots',
  '<b>{count}</b> kinds of know-how, with nothing to sign in to': '<b>{count}</b> Arten von Know-how, ganz ohne Anmeldung',
  '<b>{count}</b> that can start a bot with a webhook':
    '{count, plural, one {<b>#</b>, die einen Bot per Webhook starten kann} other {<b>#</b>, die einen Bot per Webhook starten können}}',
  'Every superpower': 'Alle Superkräfte',
  'Search the superpowers': 'Superkräfte durchsuchen',
  'Search: Notion, meetings, weather…': 'Suchen: Notion, Meetings, Wetter…',
  Group: 'Gruppe',
  'catalog filter::All': 'Alle',
  Kind: 'Art',
  'Apps and know-how': 'Apps und Know-how',
  Apps: 'Apps',
  'catalog filter::Know-how': 'Know-how',
  App: 'App',
  'Know-how': 'Know-how',
  Webhooks: 'Webhooks',
  'No superpower matches that. <a>Tell us which one you are missing.</a>': 'Keine Superkraft passt dazu. <a>Sag uns, welche dir fehlt.</a>',
  'Missing an app?': 'Fehlt dir eine App?',
  'New superpowers come with new versions of OpenKumi. Tell us which app your bots should work in, and what they should do there.':
    'Neue Superkräfte kommen mit neuen Versionen von OpenKumi. Sag uns, in welcher App deine Bots arbeiten sollen und was sie dort tun sollen.',
  'Ask for one on GitHub': 'Auf GitHub vorschlagen',
  'How superpowers work': 'Wie Superkräfte funktionieren (auf Englisch)',

  // An integration's page.
  '{name} for your AI bots · OpenKumi': '{name} für deine KI-Bots · OpenKumi',
  '{tagline} A superpower an OpenKumi bot can have, signed in to {name} with an account of its own.': '{tagline} Eine Superkraft, die ein OpenKumi-Bot haben kann, bei {name} angemeldet mit einem eigenen Konto.',
  '{tagline} A superpower an OpenKumi bot can have, with nothing to sign in to.': '{tagline} Eine Superkraft, die ein OpenKumi-Bot haben kann, ganz ohne Anmeldung.',
  Breadcrumb: 'Navigationspfad',
  'This part is in English, as it is in the app.': 'Dieser Teil ist auf Englisch, wie in der App.',
  'What it can do': 'Was sie kann',
  'Guides that use {name}': 'Anleitungen mit {name} (auf Englisch)',
  'At a glance': 'Auf einen Blick',
  'How it connects': 'Wie sie sich verbindet',
  'Through {name} itself, open on the same computer as your bots. Switching it on signs the bot in, with the access you choose there.':
    'Über {name} selbst, geöffnet auf demselben Computer wie deine Bots. Beim Einschalten wird der Bot angemeldet, mit dem Zugriff, den du dort wählst.',
  'Through your own {name}, at the address you give when you switch it on. The bot signs in there with an account of its own.':
    'Über dein eigenes {name}, unter der Adresse, die du beim Einschalten angibst. Der Bot meldet sich dort mit einem eigenen Konto an.',
  'Through {name}’s own service ({service}). Switching it on signs the bot in with an account of its own.': 'Über den eigenen Dienst von {name} ({service}). Beim Einschalten wird der Bot mit einem eigenen Konto angemeldet.',
  'Nothing to sign in to: switch it on for a bot and ask.': 'Keine Anmeldung nötig: für einen Bot einschalten und fragen.',
  '{name} can start an automation when something happens there: <events>{list}</events>. <a>Setting it up</a>':
    '{name} kann eine Automatisierung starten, wenn dort etwas passiert: <events>{list}</events>. <a>Zur Einrichtung (auf Englisch)</a>',
  'Who can use it': 'Wer sie nutzen kann',
  'Only the bots you switch it on for. A bot cannot switch it on for itself.': 'Nur die Bots, für die du sie einschaltest. Ein Bot kann sie sich nicht selbst einschalten.',
  'The app': 'Die App',
  'Where it comes from': 'Woher sie kommt',
  'More in {group}': 'Mehr aus {group}',
  'All {count} superpowers': 'Alle {count} Superkräfte',
}
