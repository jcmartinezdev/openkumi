// The Brazilian Portuguese of the Integrations catalog (pages/[...lang]/integrations/index.astro),
// each integration's page (pages/[...lang]/integrations/[id]/index.astro) and the catalog's groups
// (lib/superpowers.ts). The superpowers' own taglines and what they can do are in their folders
// (apps/server/superpowers/*/superpower.json, `translations`), as in the app.
export const pt: Record<string, string> = {
  // The catalog's groups, as the app says them (packages/client/src/es.ts).
  'catalog group::Productivity': 'Produtividade',
  'catalog group::Work': 'Trabalho',
  'catalog group::Creative': 'Criatividade',
  'catalog group::Marketing': 'Marketing',
  'catalog group::Travel': 'Viagens',
  'catalog group::Everyday': 'Dia a dia',
  'catalog group::Home': 'Casa',
  'catalog group::Fun': 'Diversão',
  'catalog group::Other': 'Outros',

  // What an app can call a bot's webhook about (lib/superpowers.ts, eventName).
  'webhook event::An issue is created': 'Uma issue é criada',
  'webhook event::An issue is changed': 'Uma issue é alterada',
  'webhook event::An issue is removed': 'Uma issue é removida',
  'webhook event::A comment is written': 'Um comentário é escrito',

  // The catalog.
  'Integrations: the apps and know-how your bots can have · OpenKumi': 'Integrações: os apps e os conhecimentos que seus bots podem ter · OpenKumi',
  '{all} superpowers an OpenKumi bot can have: {apps} apps it works in, such as Notion, Linear and Todoist, signed in with an account of its own, and {knowHow} kinds of know-how with nothing to sign in to. Switched on one bot at a time.':
    '{all} superpoderes que um bot do OpenKumi pode ter: {apps} apps em que ele trabalha, como Notion, Linear e Todoist, conectado com uma conta própria, e {knowHow} tipos de conhecimento que não pedem login. Ativados bot por bot.',
  'Superpowers for your bots': 'Superpoderes para seus bots',
  'The apps a bot can work in, and the know-how it can have. You switch each one on for one bot at a time. The ones that work in an app sign in with an account of the bot’s own, and a bot can use what you give it, but never give itself more.':
    'Os apps em que um bot pode trabalhar e os conhecimentos que ele pode ter. Você ativa cada um, bot por bot. Os que trabalham num app entram com uma conta própria do bot, e um bot pode usar o que você dá a ele, mas nunca dar mais a si mesmo.',
  '<b>{count}</b> apps, signed in with the bot’s own account': '<b>{count}</b> apps, conectados com a conta do próprio bot',
  '<b>{count}</b> kinds of know-how, with nothing to sign in to': '<b>{count}</b> tipos de conhecimento, sem login em nada',
  '<b>{count}</b> that can start a bot with a webhook':
    '{count, plural, one {<b>#</b> que pode acionar um bot com um webhook} other {<b>#</b> que podem acionar um bot com um webhook}}',
  'Every superpower': 'Todos os superpoderes',
  'Search the superpowers': 'Buscar nos superpoderes',
  'Search: Notion, meetings, weather…': 'Buscar: Notion, reuniões, clima…',
  Group: 'Grupo',
  'catalog filter::All': 'Todos',
  Kind: 'Tipo',
  'Apps and know-how': 'Apps e conhecimentos',
  Apps: 'Apps',
  'catalog filter::Know-how': 'Conhecimentos',
  App: 'App',
  'Know-how': 'Conhecimento',
  Webhooks: 'Webhooks',
  'No superpower matches that. <a>Tell us which one you are missing.</a>': 'Nenhum superpoder corresponde a isso. <a>Conte para a gente qual está faltando.</a>',
  'Missing an app?': 'Falta algum app?',
  'New superpowers come with new versions of OpenKumi. Tell us which app your bots should work in, and what they should do there.':
    'Novos superpoderes chegam com novas versões do OpenKumi. Conte para a gente em qual app seus bots deveriam trabalhar e o que deveriam fazer lá.',
  'Ask for one on GitHub': 'Peça um no GitHub',
  'How superpowers work': 'Como funcionam os superpoderes (em inglês)',

  // An integration's page.
  '{name} for your AI bots · OpenKumi': '{name} para seus bots de IA · OpenKumi',
  '{tagline} A superpower an OpenKumi bot can have, signed in to {name} with an account of its own.': '{tagline} Um superpoder que um bot do OpenKumi pode ter: o bot faz login em {name} com uma conta própria.',
  '{tagline} A superpower an OpenKumi bot can have, with nothing to sign in to.': '{tagline} Um superpoder que um bot do OpenKumi pode ter, sem precisar de login.',
  Breadcrumb: 'Trilha de navegação',
  'This part is in English, as it is in the app.': 'Esta parte está em inglês, como no app.',
  'What it can do': 'O que ele pode fazer',
  'Guides that use {name}': 'Guias que usam {name} (em inglês)',
  'At a glance': 'Visão geral',
  'How it connects': 'Como ele se conecta',
  'Through {name} itself, open on the same computer as your bots. Switching it on signs the bot in, with the access you choose there.':
    'Pelo próprio {name}, aberto no mesmo computador que seus bots. Ao ativar, o bot é conectado com o acesso que você escolher lá.',
  'Through your own {name}, at the address you give when you switch it on. The bot signs in there with an account of its own.':
    'Pelo seu próprio {name}, no endereço que você informar ao ativar. O bot entra lá com uma conta própria.',
  'Through {name}’s own service ({service}). Switching it on signs the bot in with an account of its own.': 'Pelo serviço oficial de {name} ({service}). Ao ativar, o bot é conectado com uma conta própria.',
  'Nothing to sign in to: switch it on for a bot and ask.': 'Não precisa de login: ative para um bot e peça.',
  '{name} can start an automation when something happens there: <events>{list}</events>. <a>Setting it up</a>':
    '{name} pode iniciar uma automação quando algo acontece lá: <events>{list}</events>. <a>Como configurar (em inglês)</a>',
  'Who can use it': 'Quem pode usar',
  'Only the bots you switch it on for. A bot cannot switch it on for itself.': 'Só os bots para os quais você o ativar. Um bot não pode ativá-lo para si mesmo.',
  'The app': 'O app',
  'Where it comes from': 'De onde vem',
  'More in {group}': 'Mais em {group}',
  'All {count} superpowers': 'Todos os {count} superpoderes',
}
