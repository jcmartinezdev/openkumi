// The French of the Integrations catalog (pages/[...lang]/integrations/index.astro), each
// integration's page (pages/[...lang]/integrations/[id]/index.astro) and the catalog's groups
// (lib/superpowers.ts). The superpowers' own taglines and what they can do are in their folders
// (apps/server/superpowers/*/superpower.json, `translations`), as in the app.
export const fr: Record<string, string> = {
  // The catalog's groups, as the app says them (packages/client/src/es.ts).
  'catalog group::Productivity': 'Productivité',
  'catalog group::Work': 'Travail',
  'catalog group::Creative': 'Création',
  'catalog group::Marketing': 'Marketing',
  'catalog group::Travel': 'Voyage',
  'catalog group::Everyday': 'Quotidien',
  'catalog group::Home': 'Maison',
  'catalog group::Fun': 'Loisirs',
  'catalog group::Other': 'Autres',

  // What an app can call a bot's webhook about (lib/superpowers.ts, eventName).
  'webhook event::An issue is created': 'Un ticket est créé',
  'webhook event::An issue is changed': 'Un ticket est modifié',
  'webhook event::An issue is removed': 'Un ticket est supprimé',
  'webhook event::A comment is written': 'Un commentaire est écrit',

  // The catalog.
  'Integrations: the apps and know-how your bots can have · OpenKumi': 'Intégrations : les apps et le savoir-faire que vos bots peuvent avoir · OpenKumi',
  '{all} superpowers an OpenKumi bot can have: {apps} apps it works in, such as Notion, Linear and Todoist, signed in with an account of its own, and {knowHow} kinds of know-how with nothing to sign in to. Switched on one bot at a time.':
    '{all} superpouvoirs qu’un bot OpenKumi peut avoir : {apps} apps dans lesquelles il travaille, comme Notion, Linear et Todoist, connecté avec un compte à lui, et {knowHow} savoir-faire sans aucune connexion. Activés bot par bot.',
  'Superpowers for your bots': 'Des superpouvoirs pour vos bots',
  'The apps a bot can work in, and the know-how it can have. You switch each one on for one bot at a time. The ones that work in an app sign in with an account of the bot’s own, and a bot can use what you give it, but never give itself more.':
    'Les apps dans lesquelles un bot peut travailler, et le savoir-faire qu’il peut avoir. Vous activez chacun d’eux bot par bot. Ceux qui travaillent dans une app s’y connectent avec un compte propre au bot, et un bot peut utiliser ce que vous lui donnez, mais jamais s’en donner davantage.',
  '<b>{count}</b> apps, signed in with the bot’s own account': '<b>{count}</b> apps, avec le propre compte du bot',
  '<b>{count}</b> kinds of know-how, with nothing to sign in to': '<b>{count}</b> savoir-faire, sans aucune connexion',
  '<b>{count}</b> that can start a bot with a webhook':
    '{count, plural, one {<b>#</b> qui peut lancer un bot par webhook} other {<b>#</b> qui peuvent lancer un bot par webhook}}',
  'Every superpower': 'Tous les superpouvoirs',
  'Search the superpowers': 'Rechercher dans les superpouvoirs',
  'Search: Notion, meetings, weather…': 'Rechercher : Notion, réunions, météo…',
  Group: 'Groupe',
  'catalog filter::All': 'Tous',
  Kind: 'Type',
  'Apps and know-how': 'Apps et savoir-faire',
  Apps: 'Apps',
  'catalog filter::Know-how': 'Savoir-faire',
  App: 'App',
  'Know-how': 'Savoir-faire',
  Webhooks: 'Webhooks',
  'No superpower matches that. <a>Tell us which one you are missing.</a>': 'Aucun superpouvoir ne correspond. <a>Dites-nous lequel vous manque.</a>',
  'Missing an app?': 'Il vous manque une app ?',
  'New superpowers come with new versions of OpenKumi. Tell us which app your bots should work in, and what they should do there.':
    'Les nouveaux superpouvoirs arrivent avec les nouvelles versions d’OpenKumi. Dites-nous dans quelle app vos bots devraient travailler, et ce qu’ils devraient y faire.',
  'Ask for one on GitHub': 'En demander un sur GitHub',
  'How superpowers work': 'Comment fonctionnent les superpouvoirs (en anglais)',

  // An integration's page.
  '{name} for your AI bots · OpenKumi': '{name} pour vos bots IA · OpenKumi',
  '{tagline} A superpower an OpenKumi bot can have, signed in to {name} with an account of its own.': '{tagline} Un superpouvoir qu’un bot OpenKumi peut avoir, connecté à {name} avec un compte à lui.',
  '{tagline} A superpower an OpenKumi bot can have, with nothing to sign in to.': '{tagline} Un superpouvoir qu’un bot OpenKumi peut avoir, sans aucune connexion.',
  Breadcrumb: 'Fil d’Ariane',
  'This part is in English, as it is in the app.': 'Cette partie est en anglais, comme dans l’app.',
  'What it can do': 'Ce qu’il permet',
  'Guides that use {name}': 'Guides qui utilisent {name} (en anglais)',
  'At a glance': 'En bref',
  'How it connects': 'Comment il se connecte',
  'Through {name} itself, open on the same computer as your bots. Switching it on signs the bot in, with the access you choose there.':
    'Par {name} lui-même, ouvert sur le même ordinateur que vos bots. L’activer connecte le bot, avec l’accès que vous y choisissez.',
  'Through your own {name}, at the address you give when you switch it on. The bot signs in there with an account of its own.':
    'Par votre propre {name}, à l’adresse que vous indiquez en l’activant. Le bot s’y connecte avec un compte à lui.',
  'Through {name}’s own service ({service}). Switching it on signs the bot in with an account of its own.': 'Par le service de {name} lui-même ({service}). L’activer connecte le bot avec un compte à lui.',
  'Nothing to sign in to: switch it on for a bot and ask.': 'Aucune connexion : activez-le pour un bot et demandez.',
  '{name} can start an automation when something happens there: <events>{list}</events>. <a>Setting it up</a>':
    '{name} peut lancer une automatisation quand quelque chose s’y passe : <events>{list}</events>. <a>La mettre en place (en anglais)</a>',
  'Who can use it': 'Qui peut l’utiliser',
  'Only the bots you switch it on for. A bot cannot switch it on for itself.': 'Seulement les bots pour lesquels vous l’activez. Un bot ne peut pas l’activer pour lui-même.',
  'The app': 'L’app',
  'Where it comes from': 'D’où il vient',
  'More in {group}': 'Également dans {group}',
  'All {count} superpowers': 'Les {count} superpouvoirs',
}
