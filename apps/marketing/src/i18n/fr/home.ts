// The French of the front page (pages/[...lang]/index.astro) and of what the crew says of itself
// (lib/crew.ts). The bots keep their names, as in the app's screenshots beside them.
export const fr: Record<string, string> = {
  // The crew, when poked.
  'I’m your first stop: everyday questions, and anything new.': 'Je suis votre premier interlocuteur : les questions du quotidien, et tout ce qui est nouveau.',
  'I read widely and answer with sources.': 'Je lis beaucoup et je réponds sources à l’appui.',
  'I sort your mail and draft the replies.': 'Je trie vos e-mails et je rédige les réponses.',
  'I plan the week’s meals and the shopping.': 'Je prévois les repas de la semaine et les courses.',
  'I find the flights and keep the itinerary.': 'Je trouve les vols et je tiens l’itinéraire à jour.',
  'I watch the bills and the subscriptions.': 'Je surveille les factures et les abonnements.',
  'I keep your training plan honest.': 'Je veille à ce que vous teniez votre programme d’entraînement.',
  'I brainstorm, then hand off the work.': 'Je trouve des idées, puis je répartis le travail.',

  // What a bot runs on.
  'your Claude plan': 'votre forfait Claude',
  'Your Claude plan. No API key.': 'Votre forfait Claude. Sans clé d’API.',
  'Your plan': 'Votre forfait',
  'your ChatGPT plan': 'votre forfait ChatGPT',
  'Your ChatGPT plan. No API key.': 'Votre forfait ChatGPT. Sans clé d’API.',
  'your Grok plan': 'votre forfait Grok',
  'Your Grok plan. No API key.': 'Votre forfait Grok. Sans clé d’API.',
  'free, on your computer': 'gratuit, sur votre ordinateur',
  'Free. The model runs on your computer.': 'Gratuit. Le modèle tourne sur votre ordinateur.',
  Local: 'Local',
  'An OpenAI-compatible API': 'Une API compatible OpenAI',
  'OpenRouter and more': 'OpenRouter et d’autres',
  'OpenRouter and the rest, with a key of your own.': 'OpenRouter et les autres, avec votre propre clé.',
  'Your key': 'Votre clé',

  // The first screen.
  'Open source · Runs on your computer': 'Open source · Sur votre ordinateur',
  'Your own <crew>crew</crew><br/>of <under>AI bots.</under>': 'Votre <crew>équipe</crew><br/>de <under>bots IA.</under>',
  'OpenKumi is a free app that runs AI bots on your own computer. Give each one a job, like your inbox, the week’s dinners or a trip, and talk to it from your laptop, your phone or your car. Bots run on the Claude, ChatGPT or Grok plan you already have, or on a free local model.':
    'OpenKumi est une app gratuite qui fait tourner des bots IA sur votre propre ordinateur. Confiez à chacun une tâche, comme votre boîte mail, les dîners de la semaine ou un voyage, et parlez-lui depuis votre ordinateur, votre téléphone ou votre voiture. Les bots fonctionnent avec le forfait Claude, ChatGPT ou Grok que vous avez déjà, ou avec un modèle local gratuit.',
  'Watch the film <small>{length}</small>': 'Voir le film <small>{length}</small>',
  '<b>You need:</b> a Mac with Apple silicon (or a Windows 10 or later PC, or Linux), Google Chrome, and a Claude, ChatGPT or Grok plan, or a local model (Ollama, LM Studio).':
    '<b>Il vous faut :</b> un Mac avec Apple silicon (ou un PC sous Windows 10 ou plus récent, ou Linux), Google Chrome et un forfait Claude, ChatGPT ou Grok, ou un modèle local (Ollama, LM Studio).',
  'Free and open source (MIT). No account to make. Also for <a>Windows, Linux and iPhone</a>.': 'Gratuit et open source (MIT). Aucun compte à créer. Aussi pour <a>Windows, Linux et iPhone</a>.',
  'New in {version}': 'Nouveau dans la {version}',
  'Poke them': 'Taquinez-les',
  'The OpenKumi window: a sidebar of bots, each shown by its mascot’s head, and Researcher comparing three cities with the help of three subagents.':
    'La fenêtre d’OpenKumi : une barre latérale de bots, chacun représenté par la tête de sa mascotte, et Researcher qui compare trois villes avec l’aide de trois sous-agents.',
  'This is the app itself: Researcher split a trip into three city checks, then picked Lisbon. <a>Read the code on GitHub →</a>':
    'C’est l’app elle-même : Researcher a découpé un voyage en trois recherches, une par ville, puis a choisi Lisbonne. <a>Lire le code sur GitHub →</a>',

  // Superpowers.
  'Give each bot <under>superpowers.</under>': 'Donnez à chaque bot des <under>superpouvoirs.</under>',
  'A superpower plugs a bot into an app you already use: your mail, your calendar, your notes, your tasks, your home.': 'Un superpouvoir branche un bot sur une app que vous utilisez déjà : vos e-mails, votre agenda, vos notes, vos tâches, votre maison.',
  '<b>One bot at a time.</b> Inbox gets your mail. Chef doesn’t.': '<b>Bot par bot.</b> Inbox a accès à vos e-mails. Chef, non.',
  '<b>You set the rules.</b> For the actions that change things, you choose: on its own, ask first, or never.': '<b>Vous fixez les règles.</b> Pour les actions qui changent quelque chose, vous choisissez : de lui-même, en demandant d’abord, ou jamais.',
  '<b>The list keeps growing.</b> New ones arrive all the time.': '<b>La liste ne cesse de s’allonger.</b> De nouveaux arrivent sans arrêt.',
  'See all superpowers →': 'Voir tous les superpouvoirs →',
  'and many more': 'et bien d’autres',
  'Gmail is on for Inbox, and nobody else': 'Gmail est activé pour Inbox, et pour personne d’autre',
  Answered: 'Répondu',
  '<b>{bot}</b> wants to send a mail': '<b>{bot}</b> veut envoyer un e-mail',
  'Needs you': 'Besoin de vous',
  To: 'À',
  Subject: 'Objet',
  'Re: Thursday’s workshop': 'Re: Atelier de jeudi',
  'Sent. One yes was all it took.': 'Envoyé. Un oui a suffi.',
  Send: 'Envoyer',
  'Not sent. Nothing went out.': 'Pas envoyé. Rien n’est parti.',
  'Don’t send': 'Ne pas envoyer',

  // Three cards: automations, memory, subagents.
  'At set times, when a page changes, or when Linear calls. Then it tells you what came of it.': 'À heures fixes, quand une page change, ou quand Linear le prévient. Ensuite, il vous dit ce que ça a donné.',
  '3 mails worth reading, 12 archived': '3 e-mails à lire, 12 archivés',
  'The Lisbon fare dropped to €168': 'Le vol pour Lisbonne est passé à 168 €',
  'Nothing new': 'Rien de nouveau',
  'A memory of its own': 'Une mémoire à lui',
  'It writes down how you like things done, in files you can read. With git, every change can be undone.': 'Il note comment vous aimez que les choses soient faites, dans des fichiers que vous pouvez lire. Avec git, chaque modification peut être annulée.',
  '{bot}’s memory': 'Mémoire de {bot}',
  '↺ Undo': '↺ Annuler',
  'No mushrooms. Ever.': 'Pas de champignons. Jamais.',
  'Shopping happens on Saturday.': 'Les courses se font le samedi.',
  'Likes dinner done in 30 minutes.': 'Aime les dîners prêts en 30 minutes.',
  'Big jobs get split': 'Les grosses tâches sont découpées',
  'Subagents work on the parts at the same time, and the bot brings the answers together.': 'Des sous-agents travaillent sur chaque partie en même temps, et le bot rassemble les réponses.',
  Lisbon: 'Lisbonne',
  Porto: 'Porto',
  Seville: 'Séville',
  'Brought together: Lisbon is the pick, Porto is the bargain.': 'En résumé : Lisbonne est le meilleur choix, Porto la bonne affaire.',
  '🔎 Finds anything you ever told it': '🔎 Retrouve tout ce que vous lui avez dit',
  '🔔 A mark when a bot needs you': '🔔 Une pastille quand un bot a besoin de vous',
  '🎨 A face of its own, picked by you or the bot': '🎨 Un visage à lui, choisi par vous ou par le bot',

  // Laptop, phone, car.
  'Wherever you are': 'Où que vous soyez',
  'Laptop, phone, car.<br/>Same crew.': 'Ordinateur, téléphone, voiture.<br/>La même équipe.',
  'Each bot keeps one conversation, and it follows you around. Here Researcher is comparing three cities: started at the desk, picked up on the phone, finished out loud in the car.':
    'Chaque bot a une seule conversation, et elle vous suit partout. Ici, Researcher compare trois villes : une conversation commencée au bureau, reprise sur le téléphone et terminée à voix haute en voiture.',
  '<b>Your computer</b>Mac, Windows or Linux': '<b>Votre ordinateur</b>Mac, Windows ou Linux',
  Synced: 'Synchronisé',
  'Which of the three is warmest in March?': 'Laquelle des trois est la plus chaude en mars ?',
  'Seville: 23° and the driest. Porto is the cheapest.': 'Séville : 23° et la plus sèche. Porto est la moins chère.',
  'Write that up for the team': 'Un résumé pour l’équipe, merci',
  'Done. The note is in my files.': 'C’est fait. La note est dans mes fichiers.',
  'Message {bot}': 'Écrire à {bot}',
  '<b>Your iPhone</b>A beta on TestFlight, paired with a one-time code': '<b>Votre iPhone</b>Une bêta sur TestFlight, associée avec un code à usage unique',
  'On a call': 'En appel',
  '<b>Your car</b>Call a bot with CarPlay, from the iPhone app (iOS 26.4 or later)': '<b>Votre voiture</b>Appelez un bot avec CarPlay, depuis l’app iPhone (iOS 26.4 ou plus récent)',
  '⌨️ Type, or dictate on the device (macOS 26 or iOS 26)': '⌨️ Tapez, ou dictez directement sur l’appareil (macOS 26 ou iOS 26)',
  '📞 Call it and cut in. Calls need Codex signed in with a ChatGPT plan': '📞 Appelez-le, et coupez-lui la parole quand vous voulez. Les appels demandent Codex, connecté avec un forfait ChatGPT',
  '🏠 Bots stay on a computer that’s on. Away from home, you reach it over your own https address': '🏠 Les bots restent sur un ordinateur allumé. Loin de chez vous, vous le joignez par votre propre adresse https',

  // People and channels.
  'For the whole house': 'Pour toute la maison',
  'One computer.<br/>Everybody’s <under>crew.</under>': 'Un ordinateur.<br/>Une équipe pour <under>chacun.</under>',
  'Add your partner, your family, your housemates. Everyone gets bots of their own, and a channel is where you and your bots work on something together.':
    'Ajoutez votre moitié, votre famille, vos colocataires. Chacun a ses propres bots, et un canal est l’endroit où vous et vos bots travaillez ensemble sur quelque chose.',
  'A crew for each person': 'Une équipe pour chaque personne',
  'Each person gets a profile with their own bots, conversations, settings and paired devices. Everyone’s bots run on what this computer is signed in to.':
    'Chaque personne a un profil avec ses propres bots, conversations, réglages et appareils associés. Les bots de tout le monde fonctionnent avec les comptes connectés sur cet ordinateur.',
  '＋ Add someone': '＋ Ajouter quelqu’un',
  '# family-week': '# semaine-en-famille',
  New: 'Nouveau',
  'Alex, Sam and their bots': 'Alex, Sam et leurs bots',
  '<at>@Chef</at> post this week’s dinners here': '<at>@Chef</at> les dîners de cette semaine ici, merci',
  '{person}’s bot': 'bot de {person}',
  'Mon lemon traybake · Tue pea risotto · Wed tacos · Thu lentil soup · Fri pizza night': 'Lun légumes rôtis au citron · Mar risotto aux petits pois · Mer tacos · Jeu soupe de lentilles · Ven soirée pizza',
  'Lovely. <at>@Travel</at> add Saturday’s train times': 'Super. <at>@Travel</at> et les horaires du train de samedi ?',
  'Out at 09:12, back at 18:40. The tickets are in the channel’s files.': 'Aller à 9 h 12, retour à 18 h 40. Les billets sont dans les fichiers du canal.',
  'version 2 · History': 'version 2 · Historique',
  '{bot} · {person}’s': '{bot} · de {person}',
  'Only you can ask your bots to act. Everyone in the channel reads what they post.': 'Vos bots n’agissent qu’à votre demande. Tout le monde dans le canal lit ce qu’ils publient.',
  '🙋 A bot works only for its owner': '🙋 Un bot ne travaille que pour son propriétaire',
  '🗂️ Shared files keep every version': '🗂️ Les fichiers partagés gardent chaque version',
  '📦 Done with a channel? Archive it. Its history stays': '📦 Un canal terminé ? Archivez-le. Son historique est conservé',

  // Browser, logins, vault.
  'Browser and keys': 'Navigateur et clés',
  'A browser of its own.<br/>A safe for its keys.': 'Un navigateur à lui.<br/>Un coffre pour ses clés.',
  'Every bot has its own Chrome, a password manager for the logins you save, and an encrypted vault for keys.': 'Chaque bot a son propre Chrome, un gestionnaire de mots de passe pour les identifiants que vous enregistrez, et un coffre-fort chiffré pour les clés.',
  'A browser that stays signed in': 'Un navigateur qui reste connecté',
  'Its own Chrome profile, never yours. Watch it work beside the chat and take over when you like.': 'Son propre profil Chrome, jamais le vôtre. Regardez-le travailler à côté du chat et prenez la main quand vous voulez.',
  'Working…': 'Au travail…',
  'Take control': 'Prendre le contrôle',
  'Saved logins': 'Identifiants enregistrés',
  'Save a login once. When a site signs the bot out, OpenKumi fills the form in again, and the model never gets the password. For a code, a CAPTCHA or a passkey, the bot still needs you.':
    'Enregistrez un identifiant une seule fois. Quand un site déconnecte le bot, OpenKumi remplit à nouveau le formulaire, et le modèle ne reçoit jamais le mot de passe. Pour un code, un CAPTCHA ou une clé d’accès, le bot a toujours besoin de vous.',
  Email: 'E-mail',
  Password: 'Mot de passe',
  'Sign in': 'Se connecter',
  '✓ Signed in': '✓ Connecté',
  '🔑 Filled in by OpenKumi, from the saved login.': '🔑 Rempli par OpenKumi, à partir de l’identifiant enregistré.',
  'A vault for secrets': 'Un coffre-fort pour les secrets',
  'Type a key into the bot’s own card. It is encrypted, kept out of the chat, and sent only to the address you allow.': 'Tapez une clé dans la carte du bot lui-même. Elle est chiffrée, tenue hors du chat, et envoyée uniquement à l’adresse que vous autorisez.',
  '{bot} needs a key<small>for {site}</small>': '{bot} a besoin d’une clé<small>pour {site}</small>',
  'Saved in {bot}’s vault.': 'Enregistrée dans le coffre-fort de {bot}.',
  'The bot uses the key by name. It goes to {site} and nowhere else.': 'Le bot utilise la clé par son nom. Elle part vers {site}, et nulle part ailleurs.',

  // What it runs on, and your models.
  'Runs on the plan you already pay for, or free on your own computer': 'Fonctionne avec le forfait que vous payez déjà, ou gratuitement sur votre propre ordinateur',
  Play: 'Lecture',
  Pause: 'Pause',
  'Private by design': 'Privé dès la conception',
  'Your computer.<br/>Your models.': 'Votre ordinateur.<br/>Vos modèles.',
  'There is no OpenKumi account and no OpenKumi cloud. Your conversations and your bots’ files are stored on your computer. The model you picked gets the conversation, and an app or a site gets what your bot does there.':
    'Il n’y a ni compte OpenKumi, ni cloud OpenKumi. Vos conversations et les fichiers de vos bots sont stockés sur votre ordinateur. Le modèle que vous avez choisi reçoit la conversation, et une app ou un site reçoit ce que votre bot y fait.',
  'Pick the brain, bot by bot': 'Choisissez le cerveau, bot par bot',
  'The plan you already have, a free model on your own computer, or an OpenAI-compatible API. Change it whenever you like.': 'Le forfait que vous avez déjà, un modèle gratuit sur votre propre ordinateur, ou une API compatible OpenAI. Changez quand vous voulez.',
  '{bot} runs on': '{bot} fonctionne avec',
  'Press one to see what it runs on.': 'Appuyez sur l’un d’eux pour voir avec quoi le bot fonctionne.',
  'It lives on your computer': 'Tout vit sur votre ordinateur',
  'Plain files and a database in <code>~/.openkumi</code>. No OpenKumi server keeps a copy.': 'De simples fichiers et une base de données dans <code>~/.openkumi</code>. Aucun serveur d’OpenKumi n’en garde de copie.',
  notes: 'notes',
  'Its own harness': 'Son propre harness',
  'On a local model or an OpenAI-compatible API, OpenKumi runs the loop itself. On Claude Code, Codex or Grok, their program runs it with OpenKumi’s tools. Either way the bot has the same browser, memory, superpowers and subagents.':
    'Avec un modèle local ou une API compatible OpenAI, OpenKumi fait tourner la boucle lui-même. Avec Claude Code, Codex ou Grok, c’est leur propre programme qui la fait tourner, avec les outils d’OpenKumi. Dans tous les cas, le bot a le même navigateur, la même mémoire, les mêmes superpouvoirs et sous-agents.',
  model: 'modèle',
  'Free models, on your own machine': 'Des modèles gratuits, sur votre propre machine',
  'Start Ollama or LM Studio with a model that can call tools, and OpenKumi finds it. The thinking happens on your computer too.': 'Lancez Ollama ou LM Studio avec un modèle capable d’appeler des outils, et OpenKumi le trouve. La réflexion se fait elle aussi sur votre ordinateur.',
  'Found ✓': 'Trouvé ✓',
  'No key, and nothing to pay.': 'Pas de clé, et rien à payer.',
  'A call uses OpenAI’s voice, so on a call your voice, the last few messages, the bot’s answers and anything the bot wrote down for the call go to OpenAI. OpenKumi asks before it tells its makers anything, and then only how it is used and where it breaks, never what you write.':
    'Un appel utilise la voix d’OpenAI : pendant un appel, votre voix, les quelques derniers messages, les réponses du bot et tout ce que le bot a noté pour l’appel partent donc chez OpenAI. OpenKumi vous demande avant de dire quoi que ce soit à ses créateurs, et ne leur dit alors que comment il est utilisé et où il plante, jamais ce que vous écrivez.',
  'Where your data goes →': 'Où vont vos données →',

  // Three steps.
  'Three steps': 'Trois étapes',
  'Start with one bot.': 'Commencez par un bot.',
  'Download OpenKumi': 'Télécharger OpenKumi',
  'Free, for Mac, Windows and Linux. There is no account to make.': 'Gratuit, pour Mac, Windows et Linux. Aucun compte à créer.',
  'Connect a model': 'Connecter un modèle',
  'Install and sign in to Claude Code, Codex or Grok, or start Ollama or LM Studio with a model that can call tools. An API works too, with its address and key.':
    'Installez Claude Code, Codex ou Grok et connectez-vous, ou lancez Ollama ou LM Studio avec un modèle capable d’appeler des outils. Une API fonctionne aussi, avec son adresse et sa clé.',
  'Say hi to Kumi': 'Dire bonjour à Kumi',
  'Your first bot. Ask it anything, or ask it to make you a bot for your inbox, your dinners or your next trip.': 'Votre premier bot. Posez-lui toutes vos questions, ou demandez-lui de vous créer un bot pour votre boîte mail, vos dîners ou votre prochain voyage.',
  '<b>A computer with no screen?</b> A Mac mini in a cupboard or a Linux machine needs no app. This line in its terminal installs OpenKumi there, keeps it running and keeps it up to date. It is for a Mac with Apple silicon or Linux only, not Windows.':
    '<b>Un ordinateur sans écran ?</b> Un Mac mini dans un placard ou une machine Linux n’a pas besoin de l’app. Cette ligne, dans son terminal, y installe OpenKumi, le fait tourner en continu et le tient à jour. C’est uniquement pour un Mac avec Apple silicon ou pour Linux, pas pour Windows.',
  Copy: 'Copier',
  '<b>What the app needs:</b> a Mac with Apple silicon, a Windows 10 or later PC, or Linux, and Google Chrome, which the bots browse with.':
    '<b>Ce qu’il faut à l’app :</b> un Mac avec Apple silicon, un PC sous Windows 10 ou plus récent, ou Linux, et Google Chrome, avec lequel les bots naviguent.',

  // Questions.
  Questions: 'Questions',
  'Is OpenKumi ready?': 'OpenKumi est-il prêt ?',
  'Not yet: OpenKumi is an alpha. It is early, it changes from one version to the next, and some things will not work yet. When something goes wrong, tell us in an issue on GitHub.':
    'Pas encore : OpenKumi est en alpha. C’est le début, il change d’une version à l’autre, et certaines choses ne marchent pas encore. Quand quelque chose ne va pas, dites-le-nous dans une issue sur GitHub.',
  'Is it free?': 'Est-ce gratuit ?',
  'Yes. OpenKumi is <a>open source under the MIT License</a>. Your bots run on a subscription you already have (Claude, ChatGPT or Grok), on free local models, or on an OpenAI-compatible API you pay for yourself. The limits of your plan still apply.':
    'Oui. OpenKumi est <a>open source, sous licence MIT</a>. Vos bots fonctionnent avec un abonnement que vous avez déjà (Claude, ChatGPT ou Grok), avec des modèles locaux gratuits, ou avec une API compatible OpenAI que vous payez vous-même. Les limites de votre forfait s’appliquent toujours.',
  'Do I need an API key?': 'Faut-il une clé d’API ?',
  'No. If Claude Code, Codex or Grok is installed and signed in on the computer, OpenKumi uses it. Local models through Ollama or LM Studio are found on their own. A key only comes in if you choose an OpenAI-compatible API.':
    'Non. Si Claude Code, Codex ou Grok est installé et connecté sur l’ordinateur, OpenKumi l’utilise. Les modèles locaux d’Ollama ou de LM Studio sont trouvés tout seuls. Une clé n’est nécessaire que si vous choisissez une API compatible OpenAI.',
  'Where does my data live?': 'Où sont mes données ?',
  'On the computer that runs your bots, in plain files and a database in ~/.openkumi. There is no OpenKumi account, and no OpenKumi server keeps a copy. What you write to a bot goes to the model that bot runs on, and what a bot does with a superpower or in its browser goes to that app or site. Those services keep their own records, as Claude Code, Codex and Grok do of the conversations they ran. On a call, your voice, the last few messages, the bot’s answers and anything the bot wrote down for the call also go to OpenAI, whose voice the call uses.':
    'Sur l’ordinateur qui fait tourner vos bots, dans de simples fichiers et une base de données dans ~/.openkumi. Il n’y a pas de compte OpenKumi, et aucun serveur d’OpenKumi n’en garde de copie. Ce que vous écrivez à un bot va au modèle avec lequel ce bot fonctionne, et ce qu’un bot fait avec un superpouvoir ou dans son navigateur va à cette app ou à ce site. Ces services gardent leurs propres traces, comme Claude Code, Codex et Grok le font des conversations qu’ils ont menées. Pendant un appel, votre voix, les quelques derniers messages, les réponses du bot et tout ce que le bot a noté pour l’appel partent aussi chez OpenAI, dont l’appel utilise la voix.',
  'Could a bot do something I did not want?': 'Un bot pourrait-il faire quelque chose que je ne voulais pas ?',
  'Yes, within what you gave it: a bot can be misled by what it reads, and then do what its superpowers and sign-ins allow. So a bot has only the superpowers you switch on, and cannot give itself more. For the actions that change things, you choose whether it acts on its own, asks first, or never does. When a bot edits its own instructions, you see the change and, with git installed, can undo it.':
    'Oui, dans la limite de ce que vous lui avez donné : un bot peut être trompé par ce qu’il lit, et faire alors ce que ses superpouvoirs et ses connexions permettent. C’est pourquoi un bot n’a que les superpouvoirs que vous activez, et ne peut pas s’en donner d’autres. Pour les actions qui changent quelque chose, vous choisissez s’il agit de lui-même, s’il demande d’abord, ou s’il ne le fait jamais. Quand un bot modifie ses propres instructions, vous voyez la modification et, si git est installé, vous pouvez l’annuler.',

  // The download.
  'Your crew is waiting.': 'Votre équipe vous attend.',
  'Free and open source. No account to make.': 'Gratuit et open source. Aucun compte à créer.',
  'Also for': 'Aussi pour',
  'iPhone · TestFlight beta': 'iPhone · bêta TestFlight',
  'It is early, and it changes from one version to the next. When something goes wrong, <a>tell us on GitHub</a>.': 'C’est le début, et il change d’une version à l’autre. Quand quelque chose ne va pas, <a>dites-le-nous sur GitHub</a>.',
  'The Windows and Linux apps are installed and tried automatically with every release, but nobody has used them day to day yet. Every file, with its checksum, is in the <a>newest release</a>.':
    'Les apps Windows et Linux sont installées et testées automatiquement à chaque version, mais personne ne les a encore utilisées au quotidien. Chaque fichier, avec sa somme de contrôle, se trouve dans la <a>dernière version</a>.',
  'Download for {system}': 'Télécharger pour {system}',
  Copied: 'Copié',
  Selected: 'Sélectionné',

  // The film.
  'OpenKumi in under a minute': 'OpenKumi en moins d’une minute',
  'Close the film': 'Fermer le film',
  'Close ✕': 'Fermer ✕',
  'A short film about OpenKumi, without sound: the crew of bots, a conversation with subagents, a bot browsing, a call, automations, superpowers, bots working together, the phone, and the plans it runs on.':
    'Un court film sur OpenKumi, sans le son : l’équipe de bots, une conversation avec des sous-agents, un bot qui navigue, un appel, des automatisations, des superpouvoirs, des bots qui travaillent ensemble, le téléphone, et les forfaits avec lesquels il fonctionne.',
  'No sound needed: everything is on screen.': 'Pas besoin de son : tout est à l’écran, en anglais.',
}
