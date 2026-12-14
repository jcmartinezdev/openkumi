// The French of part of the desktop window's text (see index.ts).
import type { Translations } from '@openkumi/shared/i18n'

export const fr: Translations = {
  // App.tsx
  'Menu': 'Menu',
  'Create a bot to get started.': 'Créez un bot pour commencer.',

  // BrowserPane.tsx
  'The page {name}': 'La page {name}',
  'Loading page': 'Chargement de la page',
  'Tap a field above, then type here': 'Sélectionnez un champ ci-dessus, puis tapez ici',
  'Text to type into the page': 'Texte à saisir dans la page',
  'Backspace': 'Retour arrière',
  'Type it': 'Saisir',
  'The password is kept encrypted, and the bot never sees it.': 'Le mot de passe est conservé chiffré, et le bot ne le voit jamais.',
  'User name of the login': 'Nom d’utilisateur à enregistrer',
  'User name': 'Nom d’utilisateur',
  'Not now': 'Pas maintenant',
  'Update': 'Mettre à jour',
  'Save login': 'Enregistrer l’identifiant',
  'You have control.': 'Vous avez le contrôle.',
  '{request}, then hand back to {name}.': '{request}, puis rendez le contrôle à {name}.',
  '{name} can’t act here until you hand it back.': '{name} ne peut rien faire ici tant que vous ne lui rendez pas le contrôle.',
  'Hand back': 'Rendre le contrôle',
  '{name} needs you:': '{name} a besoin de vous :',
  'Take control here': 'Prendre le contrôle ici',
  'Take control': 'Prendre le contrôle',
  'You have control on another device.': 'Vous avez le contrôle sur un autre appareil.',
  '{name} has control.': '{name} a le contrôle.',
  '{name}’s browser': 'Navigateur de {name}',
  'Back': 'Retour',
  'Reload': 'Recharger',
  'Search or enter address': 'Rechercher ou saisir une adresse',
  'Address': 'Adresse',
  'Picture in picture': 'Image dans l’image',
  'Leave full screen': 'Quitter le plein écran',
  'Full screen': 'Plein écran',
  'Hide browser': 'Masquer le navigateur',
  'New tab': 'Nouvel onglet',
  'Close tab': 'Fermer l’onglet',
  'Opening {name}’s browser': 'Ouverture du navigateur de {name}',
  'Open browser': 'Ouvrir le navigateur',
  '{name}’s browser, {session}': 'Navigateur de {name}, {session}',
  'Beside the chat': 'À côté du chat',
  'Dock beside the chat': 'Ancrer à côté du chat',
  'Close': 'Fermer',
  'Close picture in picture': 'Fermer l’image dans l’image',

  // Updates.tsx
  'It was started outside this app, so it is updated on its own. {how}': 'Il a été démarré en dehors de cette app, il se met donc à jour séparément. {how}',
  '{name} did not answer.': '{name} n’a pas répondu.',
  'Looks for a newer version by itself, and downloads it in the background.': 'Recherche automatiquement une version plus récente et la télécharge en arrière-plan.',
  'Downloading OpenKumi {version}… {progress}%': 'Téléchargement d’OpenKumi {version}… {progress} %',
  'OpenKumi {version} is downloaded. It takes this version’s place when you restart the app, or the next time you quit it.':
    'OpenKumi {version} est téléchargé. Il remplace cette version quand vous redémarrez l’app, ou la prochaine fois que vous la quittez.',
  'This copy of the app does not update itself: it runs from the repository, or was installed in a way the system looks after.':
    'Cette copie de l’app ne se met pas à jour seule : elle tourne depuis le dépôt, ou a été installée d’une manière que le système gère.',
  'This app': 'Cette app',
  'Restart to update': 'Redémarrer pour mettre à jour',
  'Check for updates': 'Rechercher des mises à jour',
  'This computer': 'Cet ordinateur',
  'this Mac': 'ce Mac',
  'this computer': 'cet ordinateur',
  'The environment': 'L’environnement',
  'Updates': 'Mises à jour',
  'OpenKumi on this computer': 'OpenKumi sur cet ordinateur',
  '{count, plural, one {# bot is} other {# bots are}} working {where, select, app {on that computer} other {there}}. Starting the new version now stops them; what they have done so far is kept. Start it now?':
    '{count, plural, one {# bot travaille} other {# bots travaillent}} {where, select, app {sur cet ordinateur-là} other {là-bas}}. Démarrer la nouvelle version maintenant les arrête ; ce qu’ils ont déjà fait est conservé. La démarrer maintenant ?',
  'Start it now': 'La démarrer maintenant',
  'Update by itself': 'Mise à jour automatique',
  'It fetches a new version when one is out, and starts it once no bot is working. Off, it only updates when you ask.':
    'Récupère une nouvelle version dès sa sortie, et la démarre quand aucun bot ne travaille. Désactivée, la mise à jour ne se fait que si vous la demandez.',
  '{about} OpenKumi on this computer comes with it.': '{about} OpenKumi sur cet ordinateur est mis à jour en même temps.',
  'Downloaded. Restarting the app puts it in place, and stops the bots at work on this computer for that moment.':
    'Téléchargée. Redémarrer l’app l’installe, et arrête un instant les bots au travail sur cet ordinateur.',
  'Asking…': 'Interrogation…',
  'Not asked yet.': 'Pas encore interrogé.',
  'Not reachable right now.': 'Injoignable pour le moment.',
  'No longer lets this computer in.': 'N’accepte plus cet ordinateur.',
  'Runs a newer OpenKumi than this app can work with. Update this app.': 'Utilise un OpenKumi plus récent que ce que cette app prend en charge. Mettez à jour cette app.',
  'Runs an older OpenKumi, which this app cannot work with until it is updated.': 'Utilise un OpenKumi plus ancien, avec lequel cette app ne peut pas fonctionner tant qu’il n’est pas mis à jour.',
  'Runs an OpenKumi this app cannot work with, and that cannot be updated from here. Update it on that computer.':
    'Utilise un OpenKumi avec lequel cette app ne peut pas fonctionner, et qui ne peut pas être mis à jour d’ici. Mettez-le à jour sur cet ordinateur-là.',
  'Did not say how it stands with its updates.': 'N’a pas indiqué où en sont ses mises à jour.',
  'Update: {what}': 'Mettre à jour : {what}',
  '{count, plural, one {# bot is} other {# bots are}} working on {name}. Starting the new version now stops them; what they have done so far is kept. Start it now?':
    '{count, plural, one {# bot travaille} other {# bots travaillent}} sur {name}. Démarrer la nouvelle version maintenant les arrête ; ce qu’ils ont déjà fait est conservé. La démarrer maintenant ?',
  'Update {count}': 'Mettre à jour ({count})',
  'Pick what to update. A server waits until its bots are done, then restarts into the new version. This app restarts last.':
    'Choisissez quoi mettre à jour. Un serveur attend que ses bots aient fini, puis redémarre avec la nouvelle version. Cette app redémarre en dernier.',
  'A new version waits until the bots are done. Start now does not wait for them; what they have done so far is kept.':
    'Une nouvelle version attend que les bots aient fini. « Démarrer maintenant » ne les attend pas ; ce qu’ils ont déjà fait est conservé.',
  'Asked. Each one goes on by itself from here, and this window can be closed.': 'C’est demandé. Chacun continue seul à partir d’ici, et vous pouvez fermer cette fenêtre.',
  'Nothing to update right now.': 'Rien à mettre à jour pour le moment.',
  'What there is to update': 'Ce qu’il y a à mettre à jour',
  'Up to date': 'À jour',
  'Start now': 'Démarrer maintenant',
  'Asked {when}.': 'Interrogés {when}.',
  'Asking the servers…': 'Interrogation des serveurs…',
  'Check again': 'Vérifier à nouveau',
  'Cancel': 'Annuler',
  'Updating…': 'Mise à jour…',

  // Welcome.tsx
  'Run them on this computer': 'Les faire tourner sur cet ordinateur',
  'OpenKumi starts here, and your bots, their memory and their browsers stay on this computer.':
    'OpenKumi démarre ici, et vos bots, leur mémoire et leurs navigateurs restent sur cet ordinateur.',
  'Connect to another computer': 'Se connecter à un autre ordinateur',
  'Your bots run on it. Pair with the code it shows in its settings.': 'Vos bots tournent dessus. Associez-le avec le code affiché dans ses réglages.',
  'This computer is set to reduce motion, so they keep still. Click one for a new outfit.':
    'Cet ordinateur est réglé pour réduire les animations, ils restent donc immobiles. Cliquez sur l’un d’eux pour une nouvelle tenue.',
  'Click one for a new outfit': 'Cliquez sur l’un d’eux pour une nouvelle tenue',
  'Welcome to OpenKumi <badge>Alpha</badge>': 'Bienvenue dans OpenKumi <badge>Alpha</badge>',
  'Your own crew<br/>of AI bots': 'Votre propre équipe<br/>de bots IA',
  'They get things done for you, each with its own memory and its own browser. Run them on this computer, or on another one of yours and work with them from here.':
    'Ils accomplissent des tâches pour vous, chacun avec sa propre mémoire et son propre navigateur. Faites-les tourner sur cet ordinateur, ou sur un autre des vôtres, et travaillez avec eux d’ici.',
  'Get started': 'Pour commencer',
  'Report a problem': 'Signaler un problème',
  'Your bots run on it, and you work with them from here.': 'Vos bots tournent dessus, et vous travaillez avec eux d’ici.',
  'Pair with it': 'Associer l’ordinateur',
  'What should we call you?': 'Comment devons-nous vous appeler ?',
  'Your bots, and everything they keep, go under this name on this computer. Someone else here can have bots of their own beside yours later.':
    'Vos bots, et tout ce qu’ils conservent, sont rangés sous ce nom sur cet ordinateur. Plus tard, quelqu’un d’autre pourra avoir ici ses propres bots à côté des vôtres.',
  'Your name here': 'Votre nom ici',
  'Name': 'Nom',
  'Small letters, digits and dashes. It can be changed later, in Settings under Environments.':
    'Lettres minuscules, chiffres et tirets. Vous pourrez le changer plus tard, dans Réglages, sous Environnements.',
  'such as ana': 'par ex. ana',
  'Starting…': 'Démarrage…',
  'Start OpenKumi here': 'Démarrer OpenKumi ici',
  'Your bots run on this computer, and only while OpenKumi is open on it.': 'Vos bots tournent sur cet ordinateur, et seulement tant qu’OpenKumi y est ouvert.',

  // LoginItem.tsx
  'FileVault is on, so after a restart it opens once someone logs in to this Mac.':
    'FileVault est activé : après un redémarrage, OpenKumi s’ouvre dès que quelqu’un ouvre une session sur ce Mac.',
  'This Mac doesn’t log in by itself, so after a restart it opens once someone logs in.':
    'Ce Mac n’ouvre pas de session automatiquement : après un redémarrage, OpenKumi s’ouvre dès que quelqu’un ouvre une session.',
  'When you log in to {computer}': 'Quand vous ouvrez une session sur {computer}',
  'Open OpenKumi': 'Ouvrir OpenKumi',
  'It opens with its window put away, and your bots carry on.': 'Il s’ouvre fenêtre masquée, et vos bots continuent leur travail.',
  'Don’t open it': 'Ne pas l’ouvrir',
  'Your bots stop when you quit OpenKumi or restart this computer, until you open it again.':
    'Vos bots s’arrêtent quand vous quittez OpenKumi ou redémarrez cet ordinateur, jusqu’à ce que vous le rouvriez.',
  'You can change this in Settings › Environments, here or from another computer.': 'Vous pouvez changer cela dans Réglages › Environnements, ici ou depuis un autre ordinateur.',
  'Keep your crew working after a restart?': 'Garder votre équipe au travail après un redémarrage ?',
  'Your bots run on {computer}, and only while OpenKumi is open on it.': 'Vos bots tournent sur {computer}, et seulement tant qu’OpenKumi y est ouvert.',
  'Only the installed app can open at login. This copy runs from its code.':
    'Seule l’app installée peut s’ouvrir à la connexion. Cette copie tourne depuis son code.',
  'Switched off in System Settings › General › Login Items. Switch it on there.':
    'Désactivé dans Réglages Système › Général › Ouverture. Activez-le là-bas.',
  'Your bots here were started outside this app, so they don’t wait for it to open.':
    'Vos bots ici ont été démarrés en dehors de cette app, ils n’attendent donc pas qu’elle s’ouvre.',
  'Open at login': 'Ouvrir à la connexion',
  'When you log in to {computer}, OpenKumi opens with its window put away, and your bots carry on.':
    'Quand vous ouvrez une session sur {computer}, OpenKumi s’ouvre fenêtre masquée, et vos bots continuent leur travail.',
  'Open Login Items': 'Ouvrir les réglages d’ouverture',
  'When someone logs in to {name}, OpenKumi opens there, and your bots carry on.':
    'Quand quelqu’un ouvre une session sur {name}, OpenKumi s’y ouvre, et vos bots continuent leur travail.',
  '{name} runs an older OpenKumi. Update it to change this from here.': '{name} utilise un OpenKumi plus ancien. Mettez-le à jour pour changer cela d’ici.',
  '{name} didn’t answer just now. Look again in a moment.': '{name} n’a pas répondu à l’instant. Réessayez dans un moment.',
  'OpenKumi runs as a service there, so it starts whenever someone logs in to {name}.':
    'OpenKumi y tourne en tant que service, il démarre donc dès que quelqu’un ouvre une session sur {name}.',
  'OpenKumi was started by hand there. “openkumi service install” on {name} keeps it running, also after a restart.':
    'OpenKumi y a été démarré à la main. « openkumi service install » sur {name} le garde en marche, même après un redémarrage.',
  'OpenKumi there runs from its code, so it can’t open at login.': 'Là-bas, OpenKumi tourne depuis son code, il ne peut donc pas s’ouvrir à la connexion.',
  'OpenKumi there has only just started. Look again in a moment.': 'OpenKumi vient tout juste de démarrer là-bas. Réessayez dans un moment.',
  'Switched off in System Settings on {name}. Only that Mac can switch it on again.':
    'Désactivé dans Réglages Système sur {name}. Seul ce Mac peut le réactiver.',
  'FileVault is on there, so after a restart someone has to log in first.': 'FileVault y est activé : après un redémarrage, quelqu’un doit d’abord ouvrir une session.',
  '{name} doesn’t log in by itself, so after a restart someone has to log in first.': '{name} n’ouvre pas de session automatiquement : après un redémarrage, quelqu’un doit d’abord ouvrir une session.',
  'Always': 'Toujours',
  'Open at login on {name}': 'Ouvrir à la connexion sur {name}',

  // PdfPages.tsx
  'This PDF is locked with a password, so it cannot be shown here. Download it to open it.':
    'Ce PDF est protégé par un mot de passe et ne peut pas être affiché ici. Téléchargez-le pour l’ouvrir.',
  'This PDF could not be shown: {reason}': 'Ce PDF n’a pas pu être affiché : {reason}',
  'Hide the pages on the side': 'Masquer les vignettes',
  'Show the pages on the side': 'Afficher les vignettes',
  'Pages on the side': 'Vignettes',
  'Page {number} of {pages}': 'Page {number} sur {pages}',
  'Page': 'Page',
  'Find in the PDF': 'Rechercher dans le PDF',
  'Find in PDF': 'Rechercher dans le PDF',
  '{current} of {total}': '{current} sur {total}',
  'no matches found::None': 'Aucun',
  'Previous match (⇧↩)': 'Résultat précédent (⇧↩)',
  'Previous match': 'Résultat précédent',
  'Next match (↩)': 'Résultat suivant (↩)',
  'Next match': 'Résultat suivant',
  'Smaller': 'Plus petit',
  'Zoom out': 'Zoom arrière',
  'Fit the width': 'Ajuster à la largeur',
  'Fit width': 'Ajuster à la largeur',
  'Larger': 'Plus grand',
  'Zoom in': 'Zoom avant',
  'Pages': 'Pages',
  'Loading…': 'Chargement…',
  'Page {number}': 'Page {number}',

  // Preview.tsx
  'The words {name} gets when it opens this PDF, as its read_file tool gives them. Pictures, signatures and the layout of tables are not in it.':
    'Le texte que {name} reçoit en ouvrant ce PDF, tel que le lui donne son outil read_file. Les images, les signatures et la mise en page des tableaux n’y figurent pas.',
  'This file is empty. Edit it to write something.': 'Ce fichier est vide. Modifiez-le pour y écrire quelque chose.',
  '{count, plural, one {{shown} row} other {{shown} rows}}': '{count, plural, one {{shown} ligne} other {{shown} lignes}}',
  '{count, plural, one {{shown} column} other {{shown} columns}}': '{count, plural, one {{shown} colonne} other {{shown} colonnes}}',
  'tab-separated': 'séparé par des tabulations',
  'comma-separated': 'séparé par des virgules',
  'showing the first {count} rows': 'affichage des {count} premières lignes',
  'showing the first {count} columns': 'affichage des {count} premières colonnes',
  'Row': 'Ligne',
  'This recording could not be played here. Download it to play it.': 'Cet enregistrement n’a pas pu être lu ici. Téléchargez-le pour l’écouter.',
  'This recording could not be loaded. Download it to play it.': 'Cet enregistrement n’a pas pu être chargé. Téléchargez-le pour l’écouter.',
  'Pause': 'Mettre en pause',
  'Play': 'Lire',
  'Where in {name}': 'Position dans {name}',
  'Speed': 'Vitesse',
  'This video could not be played here. Download it to play it.': 'Cette vidéo n’a pas pu être lue ici. Téléchargez-la pour la regarder.',
  'This video could not be loaded. Download it to play it.': 'Cette vidéo n’a pas pu être chargée. Téléchargez-la pour la regarder.',
  'Open on this Mac': 'Ouvrir sur ce Mac',
  'Download': 'Télécharger',

  // PageFrame.tsx
  'The page is taller than shown here. Open it full size to see all of it.': 'La page est plus haute que ce qui est affiché ici. Ouvrez-la en grand pour la voir en entier.',
  'Open full size': 'Ouvrir en grand',
  'Open {title} full size': 'Ouvrir {title} en grand',

  // Gate.tsx
  'No environment is turned on. Turn one on, or add one.': 'Aucun environnement n’est activé. Activez-en un, ou ajoutez-en un.',
  'Starting OpenKumi on this computer…': 'Démarrage d’OpenKumi sur cet ordinateur…',
  'Stopping OpenKumi on this computer…': 'Arrêt d’OpenKumi sur cet ordinateur…',
  'OpenKumi could not start on this computer.': 'OpenKumi n’a pas pu démarrer sur cet ordinateur.',
  'Waiting for {name}’s bots on this computer…': 'En attente des bots de {name} sur cet ordinateur…',
  '{name} no longer lets this computer in. Pair them again: “Add environment” below, with a new code from its Settings.':
    '{name} n’accepte plus cet ordinateur. Associez-les à nouveau : « Ajouter un environnement » ci-dessous, avec un nouveau code tiré de ses Réglages.',
  '{name} runs an older OpenKumi than this app can work with. Update it (“Update it” below, or “openkumi update” on that computer); this connects by itself once it is.':
    '{name} utilise un OpenKumi plus ancien que ce que cette app prend en charge. Mettez-le à jour (« Mettre à jour » ci-dessous, ou « openkumi update » sur cet ordinateur-là) ; la connexion se fera d’elle-même ensuite.',
  '{name} runs a newer OpenKumi than this app can work with. Update this app; it connects by itself once it is.':
    '{name} utilise un OpenKumi plus récent que ce que cette app prend en charge. Mettez à jour cette app ; elle se connectera d’elle-même ensuite.',
  '{name} cannot be reached. Still trying…': '{name} est injoignable. Nouvelle tentative…',
  'Connecting to {name}…': 'Connexion à {name}…',
  'Alpha': 'Alpha',
  'Show {name}’s bots instead': 'Afficher plutôt les bots de {name}',

  // main.tsx
  'OpenKumi is a desktop app. Start it with {command}.': 'OpenKumi est une app de bureau. Lancez-la avec {command}.',

  // signIn.ts
  'You switched to other bots while signing in. Start the sign-in again.': 'Vous avez changé de bots pendant la connexion. Relancez la connexion.',
}
