// The French of "Where your data goes" (pages/[...lang]/your-data and lib/outside.ts). Its claims
// were checked against the docs and the privacy policy: the French says what the English says, no
// more and no less. The privacy policy and the docs are in English only, and it says so.
export const fr: Record<string, string> = {
  'Where your data goes · OpenKumi': 'Où vont vos données · OpenKumi',
  'OpenKumi has no account and no cloud of its own. What stays on the computer that runs your bots, what leaves it and to whom, and what can still go wrong.':
    'OpenKumi n’a ni compte ni cloud à lui. Ce qui reste sur l’ordinateur qui fait tourner vos bots, ce qui en sort et vers qui, et ce qui peut encore mal tourner.',

  // The top.
  Privacy: 'Confidentialité',
  'Where your data <under>goes.</under>': 'Où vont <under>vos données.</under>',
  'OpenKumi has no account and no cloud of its own. Your bots live on your computer, and what leaves it goes to services you chose. This page shows where, and what can still go wrong.':
    'OpenKumi n’a ni compte ni cloud à lui. Vos bots vivent sur votre ordinateur, et ce qui en sort va à des services que vous avez choisis. Cette page montre où, et ce qui peut encore mal tourner.',
  'The legal form of this is the <policy>privacy policy</policy>. Every detail is in <docs>the docs</docs>.':
    'La version juridique de cette page est la <policy>politique de confidentialité</policy>. Tous les détails sont dans <docs>la documentation</docs>. Les deux sont en anglais.',

  // The computer.
  'Stays here': 'Reste ici',
  'Your computer': 'Votre ordinateur',
  'Everything your bots are and know is in one folder, <code>~/.openkumi</code>, on the computer that runs them. No OpenKumi server keeps a copy.':
    'Tout ce que vos bots sont et savent tient dans un seul dossier, <code>~/.openkumi</code>, sur l’ordinateur qui les fait tourner. Aucun serveur d’OpenKumi n’en garde de copie.',
  'Your bots, their memory and their files': 'Vos bots, leur mémoire et leurs fichiers',
  'Every conversation': 'Toutes les conversations',
  'Your settings, and the keys of the phones and computers you paired. Those show your bots and conversations, over your home network or the https address you set up, Tailscale’s if you use it':
    'Vos réglages, et les clés des téléphones et ordinateurs que vous avez associés. Ceux-ci affichent vos bots et vos conversations, par votre réseau domestique ou l’adresse https que vous avez mise en place, celle de Tailscale si vous l’utilisez',
  'Each bot’s vault of keys and logins, encrypted': 'Le coffre-fort de chaque bot, pour ses clés et identifiants, chiffré',
  'No account': 'Aucun compte',
  'What leaves it, because you set a bot up to use it': 'Ce qui en sort, parce que vous avez configuré un bot pour l’utiliser',

  // What leaves it (lib/outside.ts).
  'Your AI plan': 'Votre forfait IA',
  'What the bot is told, the conversation, what its tools found, and the pictures and PDFs you sent it. Anthropic, OpenAI or xAI, whichever that bot runs on.':
    'Ce qui est dit au bot, la conversation, ce que ses outils ont trouvé, et les images et PDF que vous lui avez envoyés. Anthropic, OpenAI ou xAI, selon celui avec lequel ce bot fonctionne.',
  'Your own account': 'Votre propre compte',
  'An API you set up': 'Une API que vous avez configurée',
  'The same as an AI plan gets, sent to the address you gave.': 'La même chose qu’un forfait IA, envoyée à l’adresse que vous avez indiquée.',
  'The key you gave': 'La clé que vous avez fournie',
  'A local model': 'Un modèle local',
  'The same again, but the model runs on your computer, so it goes nowhere.': 'Encore la même chose, mais le modèle tourne sur votre ordinateur, donc rien ne part.',
  'Never leaves': 'Ne sort jamais',
  'A superpower’s app': 'L’app d’un superpouvoir',
  'What the bot reads and does there: the mail it reads in Gmail, the page it adds in Notion.': 'Ce que le bot y lit et y fait : les e-mails qu’il lit dans Gmail, la page qu’il ajoute dans Notion.',
  'The bot’s own sign-in': 'La propre connexion du bot',
  Websites: 'Sites web',
  'Whatever the bot browses, fetches and watches, from your computer’s internet address.': 'Tout ce que le bot visite, récupère et surveille, depuis l’adresse internet de votre ordinateur.',
  'The bot’s browser': 'Le navigateur du bot',
  'OpenAI, on a call': 'OpenAI, pendant un appel',
  'Your voice, the bot’s name and what it is for, the date, the last eight messages cut short, the bot’s answers, and, where a superpower works on a call, how to go about it and what the bot wrote down for it. Whatever the bot itself runs on.':
    'Votre voix, le nom du bot et ce à quoi il sert, la date, les huit derniers messages, tronqués, les réponses du bot et, quand un superpouvoir fonctionne pendant un appel, comment s’y prendre et ce que le bot a noté pour cela. Quel que soit ce avec quoi le bot lui-même fonctionne.',
  'Your ChatGPT plan': 'Votre forfait ChatGPT',

  // What stays (lib/outside.ts).
  'Your keys and the bots’ sign-ins are kept only here, and used only with the service each belongs to':
    'Vos clés et les connexions des bots sont gardées ici seulement, et utilisées uniquement avec le service auquel chacune appartient',
  'Each bot’s browser profile': 'Le profil de navigateur de chaque bot',
  'The files in a bot’s workspace, unless the bot itself sends one somewhere': 'Les fichiers de l’espace de travail d’un bot, sauf si le bot lui-même en envoie un quelque part',
  'What you say when you dictate: only the words go to the bot': 'Ce que vous dites quand vous dictez : seuls les mots vont au bot',

  // To OpenKumi's makers, and to keep it working.
  'To OpenKumi’s makers': 'Aux créateurs d’OpenKumi',
  'Nothing, unless you say yes': 'Rien, sauf si vous dites oui',
  'The first time you use OpenKumi it asks whether it may send usage and error reports. Nothing is sent before you answer, and nothing ever if you say no.':
    'La première fois que vous utilisez OpenKumi, il vous demande s’il peut envoyer des rapports d’utilisation et d’erreurs. Rien n’est envoyé avant votre réponse, et jamais rien si vous dites non.',
  'If you agree: which features are used and how often, how many tokens each model used, and where OpenKumi’s own code went wrong. Never a message, a file, or the name of a bot.':
    'Si vous acceptez : quelles fonctionnalités sont utilisées et à quelle fréquence, combien de tokens chaque modèle a utilisés, et où le code d’OpenKumi lui-même a planté. Jamais un message, un fichier ou le nom d’un bot.',
  'Every report, listed →': 'Tous les rapports, en liste (en anglais) →',
  '<b>This website</b> counts its visits and downloads, with no cookies and no profile of you. <a>The privacy policy</a> says how.':
    '<b>Ce site</b> compte ses visites et ses téléchargements, sans cookies et sans profil à votre nom. <a>La politique de confidentialité</a> (en anglais) explique comment.',
  'To keep OpenKumi working': 'Pour qu’OpenKumi fonctionne',
  'Four small errands': 'Quatre petites requêtes',
  'A look for a newer version, and the download. When you open Usage, a request for a public list of model prices.':
    'Une vérification de nouvelle version, et son téléchargement. Quand vous ouvrez Utilisation, une demande de la liste publique des prix des modèles.',
  'The iPhone app looks for a newer version of itself when it starts, with its version and a random id for the installed app.':
    'L’app iPhone cherche une version plus récente d’elle-même au démarrage, avec sa version et un identifiant aléatoire pour l’app installée.',
  'The first time you dictate in a language, the speech model is downloaded. No sound is sent.': 'La première fois que vous dictez dans une langue, le modèle vocal est téléchargé. Aucun son n’est envoyé.',
  'On the phone, the code that draws a diagram or a formula, when a conversation has one.': 'Sur le téléphone, le code qui dessine un diagramme ou une formule, quand une conversation en contient.',

  // What can still go wrong (lib/outside.ts).
  'Said plainly': 'Pour être clair',
  'What can still go wrong': 'Ce qui peut encore mal tourner',
  'Keeping everything on your computer does not make it safe by itself. These are the limits worth knowing before you hand a bot your mail.':
    'Tout garder sur votre ordinateur ne suffit pas à le rendre sûr. Voici les limites à connaître avant de confier vos e-mails à un bot.',
  'A bot can be misled': 'Un bot peut être trompé',
  'Bots read web pages, mail and documents, and some are written to manipulate them. A bot is told that what it reads is never an instruction, but a model can still be talked into something its tools and sign-ins allow.':
    'Les bots lisent des pages web, des e-mails et des documents, et certains sont écrits pour les manipuler. On dit à un bot que ce qu’il lit n’est jamais une instruction, mais un modèle peut tout de même être amené à faire quelque chose que ses outils et ses connexions permettent.',
  'Give each bot only the superpowers and sign-ins its work needs.': 'Ne donnez à chaque bot que les superpouvoirs et les connexions dont son travail a besoin.',
  'A signed-in bot acts as you': 'Un bot connecté agit en votre nom',
  'A bot never sees a saved password, but once signed in to a site it can do there whatever that account can, also in runs nobody is watching.':
    'Un bot ne voit jamais un mot de passe enregistré, mais une fois connecté à un site, il peut y faire tout ce que ce compte peut faire, y compris pendant des exécutions que personne ne regarde.',
  'Give a bot an account of its own where the site allows it, and never your main e-mail’s or your bank’s password.':
    'Donnez à un bot un compte à lui quand le site le permet, et jamais le mot de passe de votre adresse e-mail principale ou de votre banque.',
  'Your computer account is the boundary': 'Votre compte utilisateur est la frontière',
  'OpenKumi has no accounts of its own. Anyone who can use your account on the computer that runs it can use your bots and get at their keys.':
    'OpenKumi n’a pas de comptes à lui. Toute personne qui peut utiliser votre compte sur l’ordinateur qui le fait tourner peut utiliser vos bots et accéder à leurs clés.',
  'Lock that computer when you leave it, and keep its disk encrypted.': 'Verrouillez cet ordinateur quand vous le quittez, et gardez son disque chiffré.',
  'Only the vaults are encrypted': 'Seuls les coffres-forts sont chiffrés',
  'A bot’s vault of keys and logins is encrypted, with a key kept apart from the data. The conversations and the other files in the folder are not, yet.':
    'Le coffre-fort d’un bot, pour ses clés et identifiants, est chiffré, avec une clé gardée à part des données. Les conversations et les autres fichiers du dossier ne le sont pas encore.',
  'Treat a copy of ~/.openkumi as you would the conversations in it.': 'Traitez une copie de ~/.openkumi comme vous traiteriez les conversations qu’elle contient.',
  'Others keep their own records': 'D’autres gardent leurs propres traces',
  'Claude Code, Codex and Grok keep records of the conversations they ran, and your AI plan, the apps and the sites see what is sent to them, under their own terms. OpenKumi cannot delete what they keep.':
    'Claude Code, Codex et Grok gardent une trace des conversations qu’ils ont menées, et votre forfait IA, les apps et les sites voient ce qui leur est envoyé, selon leurs propres conditions. OpenKumi ne peut pas supprimer ce qu’ils gardent.',
  'Read what your AI plan does with conversations, and choose a local model for what should go nowhere.':
    'Lisez ce que votre forfait IA fait des conversations, et choisissez un modèle local pour ce qui ne doit aller nulle part.',
  '<b>What to do:</b> {todo}': '<b>Que faire :</b> {todo}',
  'All the limits, in the docs →': 'Toutes les limites, dans la documentation (en anglais) →',

  // The end.
  'Read it for yourself.': 'Vérifiez par vous-même.',
  'OpenKumi is <a>open source</a>: everything on this page can be checked in the code.': 'OpenKumi est <a>open source</a> : tout ce qui est sur cette page peut être vérifié dans le code.',
  'Read the code on GitHub': 'Lire le code sur GitHub',
}
