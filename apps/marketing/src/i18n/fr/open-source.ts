// The French of the open-source page (pages/[...lang]/open-source/), its Markdown version and its
// words (lib/open-source.ts). The MIT License is explained, not translated: each term says what
// the English says. Links to pages in every language go to their French (/fr/…).
export const fr: Record<string, string> = {
  // What the page is.
  'OpenKumi is open source. Here’s what that means for you': 'OpenKumi est open source. Voici ce que cela signifie pour vous',
  'OpenKumi is free and open source under the MIT License. What that lets you do at home, at work or in a product, and where the code is on GitHub.':
    'OpenKumi est gratuit et open source, sous licence MIT. Ce que cela vous permet de faire chez vous, au travail ou dans un produit, et où se trouve le code sur GitHub.',
  'You may use OpenKumi, change it, share it and sell it, at home or at work, as long as its copyright line and license go with every copy. All of it is on GitHub. The license covers OpenKumi itself: the AI plan your bots run on and the services they sign in to keep their own terms.':
    'Vous pouvez utiliser OpenKumi, le modifier, le partager et le vendre, chez vous ou au travail, tant que sa ligne de copyright et sa licence accompagnent chaque copie. Tout est sur GitHub. La licence couvre OpenKumi lui-même : le forfait IA avec lequel fonctionnent vos bots et les services auxquels ils se connectent gardent leurs propres conditions.',

  // The top of the page.
  '{name} is <under>open source.</under>': '{name} est <under>open source.</under>',
  'Here’s what that means for you.': 'Voici ce que cela signifie pour vous.',
  'Read the code on GitHub': 'Lire le code sur GitHub',
  'Read the license': 'Lire la licence',
  'Under the MIT License, at <a>{repository}</a>.': 'Sous licence MIT, sur <a>{repository}</a>.',

  // The license in plain words.
  'In plain words': 'En termes simples',
  'What the MIT License says': 'Ce que dit la licence MIT',
  'You may': 'Vous pouvez',
  'Use OpenKumi for anything, at home or at work. Read and change the code, copy it and give it away, sell it or ship it inside something you sell, and put your own version under other terms.':
    'Utiliser OpenKumi pour tout, chez vous ou au travail. Lire et modifier le code, le copier et le donner, le vendre ou l’intégrer à quelque chose que vous vendez, et placer votre propre version sous d’autres conditions.',
  'You must': 'Vous devez',
  'Keep the copyright line and the license text with every copy, and with any large part of the code you take. The line is **Copyright (c) 2026 Juan Cruz Martinez**, who makes OpenKumi.':
    'Garder la ligne de copyright et le texte de la licence avec chaque copie, et avec toute partie importante du code que vous reprenez. La ligne est **Copyright (c) 2026 Juan Cruz Martinez**, qui développe OpenKumi.',
  'You get no warranty': 'Vous n’avez aucune garantie',
  'OpenKumi comes “as is”: if something goes wrong, those who made it are not liable for it. It is also an alpha, so expect rough edges.':
    'OpenKumi est fourni « tel quel » : si quelque chose tourne mal, ceux qui l’ont fait n’en sont pas responsables. C’est aussi une alpha, alors attendez-vous à quelques imperfections.',
  'That is all of it: no fee, no registration, no limit on people or computers, and no duty to publish what you change. The [Open Source Initiative](https://opensource.org/license/mit) approves the MIT License, and this is a plain reading of it, not legal advice. For a decision that matters to your business, read [the license]({license}) itself, or ask a lawyer.':
    'C’est tout : pas de frais, pas d’inscription, pas de limite de personnes ou d’ordinateurs, et aucune obligation de publier ce que vous modifiez. L’[Open Source Initiative](https://opensource.org/license/mit) approuve la licence MIT, et ceci en est une lecture en termes simples, pas un conseil juridique. Pour une décision qui compte pour votre entreprise, lisez [la licence]({license}) elle-même (en anglais), ou demandez à un avocat.',

  // What it means, by who is asking.
  'For you': 'Pour vous',
  'What it means for you': 'Ce que cela signifie pour vous',
  'At home': 'Chez vous',
  'Free, with nothing to sign up for': 'Gratuit, sans inscription',
  'There is no price, no paid version, no OpenKumi account and no OpenKumi cloud. You install it, and your bots live on your computer.':
    'Il n’y a ni prix, ni version payante, ni compte OpenKumi, ni cloud OpenKumi. Vous l’installez, et vos bots vivent sur votre ordinateur.',
  'What can cost money is the model your bots think with: a Claude, ChatGPT or Grok plan you already have, an API key, or nothing at all with a local model in Ollama or LM Studio.':
    'Ce qui peut coûter de l’argent, c’est le modèle avec lequel vos bots réfléchissent : un forfait Claude, ChatGPT ou Grok que vous avez déjà, une clé d’API, ou rien du tout avec un modèle local dans Ollama ou LM Studio.',
  'Set up your first bot': 'Configurer votre premier bot',
  'At work': 'Au travail',
  'Allowed, with no fee or license key': 'Autorisé, sans frais ni clé de licence',
  'A business may install OpenKumi on as many computers as it wants, for as many people. What to check is outside OpenKumi’s license:':
    'Une entreprise peut installer OpenKumi sur autant d’ordinateurs qu’elle veut, pour autant de personnes qu’elle veut. Ce qu’il faut vérifier sort du cadre de la licence d’OpenKumi :',
  '**Your AI plan’s terms.** What a plan allows at work is for its provider to say, and OpenKumi does not change it.':
    '**Les conditions de votre forfait IA.** Ce qu’un forfait permet au travail, c’est à son fournisseur de le dire, et OpenKumi n’y change rien.',
  '**Who shares a plan.** Everyone’s bots on one computer run on what that computer is signed in to: the same plans, and the same limits.':
    '**Qui partage un forfait.** Les bots de tout le monde sur un même ordinateur fonctionnent avec les comptes connectés sur cet ordinateur : les mêmes forfaits, et les mêmes limites.',
  '**Where the data goes.** A bot’s conversation goes to the AI provider its owner chose, and a superpower talks to the service it is for.':
    '**Où vont les données.** La conversation d’un bot va au fournisseur d’IA choisi par son propriétaire, et un superpouvoir parle au service pour lequel il est fait.',
  'In your own product': 'Dans votre propre produit',
  'Change it, sell it, ship your own': 'Le modifier, le vendre, distribuer le vôtre',
  'Build a product on OpenKumi, sell setting it up or looking after it, or offer a changed version, open or closed. The copyright line and the license go with what you ship: in its files, and in its About window, for example.':
    'Construisez un produit sur OpenKumi, vendez son installation ou sa maintenance, ou proposez une version modifiée, ouverte ou fermée. La ligne de copyright et la licence accompagnent ce que vous distribuez : dans ses fichiers, et dans sa fenêtre « À propos », par exemple.',
  'Give your version a name of its own: the license is about the code, and says nothing about names. And point it at your own services, since a build made from the repository still takes its updates, usage reports and Google sign-in from OpenKumi’s.':
    'Donnez à votre version un nom bien à elle : la licence porte sur le code, et ne dit rien des noms. Et faites-la pointer vers vos propres services, car un build fait à partir du dépôt prend toujours ses mises à jour, ses rapports d’utilisation et sa connexion Google chez OpenKumi.',
  'Shipping a build of your own': 'Distribuer votre propre build',
  'As a contributor': 'Si vous contribuez',
  'Send a change': 'Proposer une modification',
  'Issues and pull requests are welcome. What you send is shared under the same MIT License: [GitHub’s terms]({terms}) say so for any repository with a license, and there is nothing else to sign.':
    'Les issues et les pull requests sont les bienvenues. Ce que vous envoyez est partagé sous la même licence MIT : [les conditions de GitHub]({terms}) le disent pour tout dépôt qui a une licence, et il n’y a rien d’autre à signer.',
  'A change reaches `main` only through a pull request, once the **Run the tests** check has passed, and every commit in it has to be signed. A security problem is reported privately, on the [security page]({security}), not in a public issue.':
    'Une modification n’arrive dans `main` que par une pull request, une fois que la vérification **Run the tests** est passée, et chaque commit doit y être signé. Un problème de sécurité se signale en privé, sur la [page de sécurité]({security}), pas dans une issue publique.',
  'Working on OpenKumi': 'Travailler sur OpenKumi',

  // What is in the code.
  'On GitHub': 'Sur GitHub',
  'What is in the code': 'Ce qu’il y a dans le code',
  'All of {name} is in one repository, <a>{repository}</a>.': 'Tout {name} est dans un seul dépôt, <a>{repository}</a>.',
  'All of {name} is in one repository, {address}:': 'Tout {name} est dans un seul dépôt, {address} :',
  Folder: 'Dossier',
  'What it is': 'Ce que c’est',
  'The desktop app, for Mac, Windows and Linux.': 'L’app de bureau, pour Mac, Windows et Linux.',
  'The server that runs your bots: their conversations, memory, browser, superpowers and automations.':
    'Le serveur qui fait tourner vos bots : leurs conversations, leur mémoire, leur navigateur, leurs superpouvoirs et leurs automatisations.',
  'What you see in the desktop app’s window.': 'Ce que vous voyez dans la fenêtre de l’app de bureau.',
  'The iPhone app.': 'L’app iPhone.',
  'Dictation on a Mac and an iPhone, written down on the device itself.': 'La dictée sur Mac et iPhone, transcrite sur l’appareil lui-même.',
  'The documentation at docs.openkumi.ai.': 'La documentation sur docs.openkumi.ai (en anglais).',
  'This website, this page included.': 'Ce site web, y compris cette page.',
  Releases: 'Versions',
  'Every version’s installers and server archives. GitHub builds them from the code at that version’s tag, following `.github/workflows/release.yml`, and the Mac app is signed and then notarized by Apple.':
    'Les installateurs et les archives du serveur de chaque version. GitHub les construit à partir du code au tag de cette version, en suivant `.github/workflows/release.yml`, et l’app Mac est signée puis notarisée par Apple.',
  Issues: 'Issues',
  'Where problems are reported and ideas asked for, and answered in the open.': 'Là où l’on signale des problèmes et propose des idées, et où l’on y répond publiquement.',
  Security: 'Sécurité',
  'Where a security problem is reported privately, rather than in a public issue.': 'Là où l’on signale un problème de sécurité en privé, plutôt que dans une issue publique.',

  // Run it from the source.
  'Run it from the source': 'Le lancer depuis le code source',
  'You do not need to build {name} to use it: the installers are the same code. To read it, change it or try a change:':
    'Pas besoin de compiler {name} pour l’utiliser : les installateurs sont le même code. Pour le lire, le modifier ou essayer une modification :',
  'It needs Node.js 22.18 or later, and Xcode’s command line tools on a Mac.': 'Il faut Node.js 22.18 ou plus récent, et sur un Mac les outils en ligne de commande de Xcode.',
  'It keeps its data in `~/.openkumi-dev` and listens on port 4417, apart from an OpenKumi installed on the same computer.':
    'Il garde ses données dans `~/.openkumi-dev` et écoute sur le port 4417, séparément d’un OpenKumi installé sur le même ordinateur.',
  'It sends no usage reports and does not ask to, unless `OPENKUMI_TELEMETRY_URL` names a place of your own to send them to.':
    'Il n’envoie aucun rapport d’utilisation et ne demande pas à le faire, sauf si `OPENKUMI_TELEMETRY_URL` indique un endroit à vous où les envoyer.',
  'Signing in with a Google Account, for Gmail, Google Calendar and the other Google superpowers, needs a Google client of your own: the released app’s is not in the repository.':
    'La connexion avec un compte Google, pour Gmail, Google Calendar et les autres superpouvoirs Google, demande votre propre client Google : celui de l’app publiée n’est pas dans le dépôt.',
  'Working on OpenKumi: the tests, and how a release is made': 'Travailler sur OpenKumi : les tests, et comment une version est publiée',
  'A few files in the repository keep the license they came with: the list of mail servers the Email superpower reads (`apps/server/src/mail/ispdb.json`) comes from Mozilla’s ISPDB, under the Mozilla Public License 2.0, and says so. And OpenKumi is built on other people’s open-source work, such as Electron, React and Expo, each under its own license.':
    'Quelques fichiers du dépôt gardent la licence avec laquelle ils sont arrivés : la liste des serveurs de messagerie que lit le superpouvoir Email (`apps/server/src/mail/ispdb.json`) vient de l’ISPDB de Mozilla, sous Mozilla Public License 2.0, et le dit. Et OpenKumi est construit sur le travail open source d’autres personnes, comme Electron, React et Expo, chacun sous sa propre licence.',

  // Questions.
  Questions: 'Questions',
  'Is OpenKumi free?': 'OpenKumi est-il gratuit ?',
  'Yes. There is no price, no paid version, no account to make and no OpenKumi cloud. What can cost money is the model your bots think with: a Claude, ChatGPT or Grok plan you already have, an API key, or nothing at all with a local model in Ollama or LM Studio.':
    'Oui. Il n’y a ni prix, ni version payante, ni compte à créer, ni cloud OpenKumi. Ce qui peut coûter de l’argent, c’est le modèle avec lequel vos bots réfléchissent : un forfait Claude, ChatGPT ou Grok que vous avez déjà, une clé d’API, ou rien du tout avec un modèle local dans Ollama ou LM Studio.',
  'Can I use OpenKumi for my business?': 'Puis-je utiliser OpenKumi pour mon entreprise ?',
  'Yes. The MIT License allows commercial use, with no fee, no license key and no limit on people or computers. What to check is outside OpenKumi: your AI plan’s terms for work use, and your company’s rules on which services may see its data.':
    'Oui. La licence MIT autorise l’usage commercial, sans frais, sans clé de licence et sans limite de personnes ou d’ordinateurs. Ce qu’il faut vérifier est en dehors d’OpenKumi : les conditions de votre forfait IA pour un usage professionnel, et les règles de votre entreprise sur les services qui peuvent voir ses données.',
  'Do I have to publish my changes?': 'Dois-je publier mes modifications ?',
  'No. The MIT License does not ask for that. You may keep a changed version to yourself, or ship it as a closed product. Only the copyright line and the license have to go with it.':
    'Non. La licence MIT ne le demande pas. Vous pouvez garder une version modifiée pour vous, ou la distribuer comme un produit fermé. Seules la ligne de copyright et la licence doivent l’accompagner.',
  'Is the iPhone app open source too?': 'L’app iPhone est-elle aussi open source ?',
  'Yes. Its source is in the same repository, in `apps/mobile`, under the same license. The app itself is a public beta on TestFlight. To build and install your own copy you need an Apple developer account.':
    'Oui. Son code source est dans le même dépôt, dans `apps/mobile`, sous la même licence. L’app elle-même est une bêta publique sur TestFlight. Pour compiler et installer votre propre copie, il vous faut un compte développeur Apple.',
  'Does open source mean my bots’ data is public?': 'Open source, cela veut-il dire que les données de mes bots sont publiques ?',
  'No. The code is public, and what your bots keep is not: their memory, conversations and files are plain files on the computer that runs them. What leaves that computer, and to whom, is on [Where your data goes](/your-data), and the code is there to check it against.':
    'Non. Le code est public, ce que gardent vos bots ne l’est pas : leur mémoire, leurs conversations et leurs fichiers sont de simples fichiers sur l’ordinateur qui les fait tourner. Ce qui sort de cet ordinateur, et vers qui, est expliqué sur [Où vont vos données](/fr/your-data), et le code est là pour le vérifier.',
  'Is there a warranty, or support?': 'Y a-t-il une garantie, ou du support ?',
  'No warranty: the license gives OpenKumi “as is”, and it is still an alpha. Help is the [documentation](https://docs.openkumi.ai) and the [issues on GitHub]({issues}), where problems are reported and answered in the open.':
    'Pas de garantie : la licence fournit OpenKumi « tel quel », et c’est encore une alpha. Pour l’aide, il y a la [documentation](https://docs.openkumi.ai) (en anglais) et les [issues sur GitHub]({issues}), où les problèmes sont signalés et reçoivent une réponse publiquement.',
  'Who makes OpenKumi?': 'Qui fait OpenKumi ?',
  'Juan Cruz Martinez, whose name is on the copyright line. Anyone can report a problem or send a change on GitHub.':
    'Juan Cruz Martinez, dont le nom figure sur la ligne de copyright. Tout le monde peut signaler un problème ou proposer une modification sur GitHub.',

  // The end of the page.
  'Read it for yourself.': 'Vérifiez par vous-même.',
  'Every line of {name} is on GitHub, under the MIT License.': 'Chaque ligne de {name} est sur GitHub, sous licence MIT.',

  // The Markdown version.
  'This page: {address}': 'Cette page : {address}',
  'License: MIT, {address}': 'Licence : MIT, {address}',
  'Source: {address}': 'Code source : {address}',
}
