// The Spanish of the Integrations catalog (pages/[...lang]/integrations/index.astro), each
// integration's page (pages/[...lang]/integrations/[id]/index.astro) and the catalog's groups
// (lib/superpowers.ts). The superpowers' own taglines and what they can do are in their folders
// (apps/server/superpowers/*/superpower.json, `translations`), as in the app.
export const es: Record<string, string> = {
  // The catalog's groups, as the app says them (packages/client/src/es.ts).
  'catalog group::Productivity': 'Productividad',
  'catalog group::Work': 'Trabajo',
  'catalog group::Creative': 'Creatividad',
  'catalog group::Marketing': 'Marketing',
  'catalog group::Travel': 'Viajes',
  'catalog group::Everyday': 'Día a día',
  'catalog group::Home': 'Hogar',
  'catalog group::Fun': 'Diversión',
  'catalog group::Other': 'Otros',

  // What an app can call a bot's webhook about (lib/superpowers.ts, eventName).
  'webhook event::An issue is created': 'Se crea un issue',
  'webhook event::An issue is changed': 'Se cambia un issue',
  'webhook event::An issue is removed': 'Se elimina un issue',
  'webhook event::A comment is written': 'Se escribe un comentario',

  // The catalog.
  'Integrations: the apps and know-how your bots can have · OpenKumi': 'Integraciones: las apps y los conocimientos que pueden tener tus bots · OpenKumi',
  '{all} superpowers an OpenKumi bot can have: {apps} apps it works in, such as Notion, Linear and Todoist, signed in with an account of its own, and {knowHow} kinds of know-how with nothing to sign in to. Switched on one bot at a time.':
    '{all} superpoderes que puede tener un bot de OpenKumi: {apps} apps en las que trabaja, como Notion, Linear y Todoist, donde inicia sesión con una cuenta propia, y {knowHow} tipos de conocimientos que no piden iniciar sesión. Se activan bot por bot.',
  'Superpowers for your bots': 'Superpoderes para tus bots',
  'The apps a bot can work in, and the know-how it can have. You switch each one on for one bot at a time. The ones that work in an app sign in with an account of the bot’s own, and a bot can use what you give it, but never give itself more.':
    'Las apps en las que puede trabajar un bot y los conocimientos que puede tener. Tú activas cada uno, bot por bot. Los que trabajan en una app inician sesión con una cuenta propia del bot, y un bot puede usar lo que le das, pero nunca darse más a sí mismo.',
  '<b>{count}</b> apps, signed in with the bot’s own account': '<b>{count}</b> apps, en las que el bot inicia sesión con su propia cuenta',
  '<b>{count}</b> kinds of know-how, with nothing to sign in to': '<b>{count}</b> tipos de conocimientos, sin iniciar sesión en nada',
  '<b>{count}</b> that can start a bot with a webhook':
    '{count, plural, one {<b>#</b> que puede poner en marcha un bot con un webhook} other {<b>#</b> que pueden poner en marcha un bot con un webhook}}',
  'Every superpower': 'Todos los superpoderes',
  'Search the superpowers': 'Buscar en los superpoderes',
  'Search: Notion, meetings, weather…': 'Buscar: Notion, reuniones, clima…',
  Group: 'Grupo',
  'catalog filter::All': 'Todos',
  Kind: 'Tipo',
  'Apps and know-how': 'Apps y conocimientos',
  Apps: 'Apps',
  'catalog filter::Know-how': 'Conocimientos',
  App: 'App',
  'Know-how': 'Conocimiento',
  Webhooks: 'Webhooks',
  'No superpower matches that. <a>Tell us which one you are missing.</a>': 'Ningún superpoder coincide. <a>Dinos cuál te falta.</a>',
  'Missing an app?': '¿Te falta una app?',
  'New superpowers come with new versions of OpenKumi. Tell us which app your bots should work in, and what they should do there.':
    'Los superpoderes nuevos llegan con las versiones nuevas de OpenKumi. Dinos en qué app deberían trabajar tus bots, y qué deberían hacer allí.',
  'Ask for one on GitHub': 'Pídelo en GitHub',
  'How superpowers work': 'Cómo funcionan los superpoderes (en inglés)',

  // An integration's page.
  '{name} for your AI bots · OpenKumi': '{name} para tus bots de IA · OpenKumi',
  '{tagline} A superpower an OpenKumi bot can have, signed in to {name} with an account of its own.': '{tagline} Un superpoder que puede tener un bot de OpenKumi: el bot inicia sesión en {name} con su propia cuenta.',
  '{tagline} A superpower an OpenKumi bot can have, with nothing to sign in to.': '{tagline} Un superpoder que puede tener un bot de OpenKumi, sin iniciar sesión en nada.',
  Breadcrumb: 'Ruta de navegación',
  'This part is in English, as it is in the app.': 'Esta parte está en inglés, como en la app.',
  'What it can do': 'Lo que puede hacer',
  'Guides that use {name}': 'Guías que usan {name} (en inglés)',
  'At a glance': 'De un vistazo',
  'How it connects': 'Cómo se conecta',
  'Through {name} itself, open on the same computer as your bots. Switching it on signs the bot in, with the access you choose there.':
    'A través del propio {name}, abierto en la misma computadora que tus bots. Al activarlo, el bot inicia sesión con los permisos que elijas allí.',
  'Through your own {name}, at the address you give when you switch it on. The bot signs in there with an account of its own.':
    'A través de tu propio {name}, en la dirección que indiques al activarlo. El bot inicia sesión allí con una cuenta propia.',
  'Through {name}’s own service ({service}). Switching it on signs the bot in with an account of its own.': 'A través del propio servicio de {name} ({service}). Al activarlo, el bot inicia sesión con una cuenta propia.',
  'Nothing to sign in to: switch it on for a bot and ask.': 'No hace falta iniciar sesión: actívalo para un bot y pídele lo que quieras.',
  '{name} can start an automation when something happens there: <events>{list}</events>. <a>Setting it up</a>':
    '{name} puede iniciar una automatización cuando pasa algo allí: <events>{list}</events>. <a>Cómo configurarlo (en inglés)</a>',
  'Who can use it': 'Quién puede usarlo',
  'Only the bots you switch it on for. A bot cannot switch it on for itself.': 'Solo los bots para los que lo actives. Un bot no puede activárselo a sí mismo.',
  'The app': 'La app',
  'Where it comes from': 'De dónde viene',
  'More in {group}': 'Más en {group}',
  'All {count} superpowers': 'Los {count} superpoderes',
}
