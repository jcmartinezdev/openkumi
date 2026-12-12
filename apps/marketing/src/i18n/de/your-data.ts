// The German of "Where your data goes" (pages/[...lang]/your-data and lib/outside.ts). Its claims
// were checked against the docs and the privacy policy: the German says what the English says, no
// more and no less. The privacy policy and the docs are in English only, and it says so.
export const de: Record<string, string> = {
  'Where your data goes · OpenKumi': 'Wohin deine Daten gehen · OpenKumi',
  'OpenKumi has no account and no cloud of its own. What stays on the computer that runs your bots, what leaves it and to whom, and what can still go wrong.':
    'OpenKumi hat kein eigenes Konto und keine eigene Cloud. Was auf dem Computer bleibt, auf dem deine Bots laufen, was ihn verlässt und an wen, und was trotzdem schiefgehen kann.',

  // The top.
  Privacy: 'Datenschutz',
  'Where your data <under>goes.</under>': 'Wohin deine Daten <under>gehen.</under>',
  'OpenKumi has no account and no cloud of its own. Your bots live on your computer, and what leaves it goes to services you chose. This page shows where, and what can still go wrong.':
    'OpenKumi hat kein eigenes Konto und keine eigene Cloud. Deine Bots leben auf deinem Computer, und was ihn verlässt, geht an Dienste, die du gewählt hast. Diese Seite zeigt, wohin, und was trotzdem schiefgehen kann.',
  'The legal form of this is the <policy>privacy policy</policy>. Every detail is in <docs>the docs</docs>.':
    'Die rechtliche Fassung davon ist die <policy>Datenschutzerklärung</policy>. Alle Einzelheiten stehen in <docs>der Dokumentation</docs>. Beide sind auf Englisch.',

  // The computer.
  'Stays here': 'Bleibt hier',
  'Your computer': 'Dein Computer',
  'Everything your bots are and know is in one folder, <code>~/.openkumi</code>, on the computer that runs them. No OpenKumi server keeps a copy.':
    'Alles, was deine Bots sind und wissen, liegt in einem einzigen Ordner, <code>~/.openkumi</code>, auf dem Computer, auf dem sie laufen. Kein Server von OpenKumi speichert eine Kopie.',
  'Your bots, their memory and their files': 'Deine Bots, ihr Gedächtnis und ihre Dateien',
  'Every conversation': 'Jede Unterhaltung',
  'Your settings, and the keys of the phones and computers you paired. Those show your bots and conversations, over your home network or the https address you set up, Tailscale’s if you use it':
    'Deine Einstellungen und die Schlüssel der Telefone und Computer, die du gekoppelt hast. Diese zeigen deine Bots und Unterhaltungen an, über dein Heimnetz oder die https-Adresse, die du eingerichtet hast, die von Tailscale, wenn du es nutzt',
  'Each bot’s vault of keys and logins, encrypted': 'Der Tresor jedes Bots für Schlüssel und Logins, verschlüsselt',
  'No account': 'Kein Konto',
  'What leaves it, because you set a bot up to use it': 'Was ihn verlässt, weil du einen Bot dafür eingerichtet hast',

  // What leaves it (lib/outside.ts).
  'Your AI plan': 'Dein KI-Plan',
  'What the bot is told, the conversation, what its tools found, and the pictures and PDFs you sent it. Anthropic, OpenAI or xAI, whichever that bot runs on.':
    'Was dem Bot gesagt wird, die Unterhaltung, was seine Tools gefunden haben, und die Bilder und PDFs, die du ihm geschickt hast. Anthropic, OpenAI oder xAI, je nachdem, womit dieser Bot läuft.',
  'Your own account': 'Dein eigenes Konto',
  'An API you set up': 'Eine API, die du eingerichtet hast',
  'The same as an AI plan gets, sent to the address you gave.': 'Dasselbe, was ein KI-Plan bekommt, gesendet an die Adresse, die du angegeben hast.',
  'The key you gave': 'Der Schlüssel, den du angegeben hast',
  'A local model': 'Ein lokales Modell',
  'The same again, but the model runs on your computer, so it goes nowhere.': 'Noch einmal dasselbe, aber das Modell läuft auf deinem Computer, also geht es nirgendwohin.',
  'Never leaves': 'Verlässt ihn nie',
  'A superpower’s app': 'Die App einer Superkraft',
  'What the bot reads and does there: the mail it reads in Gmail, the page it adds in Notion.': 'Was der Bot dort liest und tut: die E-Mails, die er in Gmail liest, die Seite, die er in Notion anlegt.',
  'The bot’s own sign-in': 'Die eigene Anmeldung des Bots',
  Websites: 'Websites',
  'Whatever the bot browses, fetches and watches, from your computer’s internet address.': 'Alles, was der Bot besucht, abruft und beobachtet, von der Internetadresse deines Computers aus.',
  'The bot’s browser': 'Der Browser des Bots',
  'OpenAI, on a call': 'OpenAI, bei einem Anruf',
  'Your voice, the bot’s name and what it is for, the date, the last eight messages cut short, the bot’s answers, and, where a superpower works on a call, how to go about it and what the bot wrote down for it. Whatever the bot itself runs on.':
    'Deine Stimme, der Name des Bots und wofür er da ist, das Datum, die letzten acht Nachrichten, gekürzt, die Antworten des Bots und, wo eine Superkraft bei einem Anruf funktioniert, wie man dabei vorgeht und was der Bot dafür notiert hat. Egal, womit der Bot selbst läuft.',
  'Your ChatGPT plan': 'Dein ChatGPT-Plan',

  // What stays (lib/outside.ts).
  'Your keys and the bots’ sign-ins are kept only here, and used only with the service each belongs to':
    'Deine Schlüssel und die Anmeldungen der Bots werden nur hier aufbewahrt und nur bei dem Dienst verwendet, zu dem sie jeweils gehören',
  'Each bot’s browser profile': 'Das Browserprofil jedes Bots',
  'The files in a bot’s workspace, unless the bot itself sends one somewhere': 'Die Dateien im Arbeitsbereich eines Bots, außer der Bot schickt selbst eine irgendwohin',
  'What you say when you dictate: only the words go to the bot': 'Was du beim Diktieren sagst: Nur die Worte gehen an den Bot',

  // To OpenKumi's makers, and to keep it working.
  'To OpenKumi’s makers': 'An die Macher von OpenKumi',
  'Nothing, unless you say yes': 'Nichts, außer du sagst Ja',
  'The first time you use OpenKumi it asks whether it may send usage and error reports. Nothing is sent before you answer, and nothing ever if you say no.':
    'Wenn du OpenKumi zum ersten Mal nutzt, fragt es, ob es Nutzungs- und Fehlerberichte senden darf. Bevor du antwortest, wird nichts gesendet, und wenn du Nein sagst, nie etwas.',
  'If you agree: which features are used and how often, how many tokens each model used, and where OpenKumi’s own code went wrong. Never a message, a file, or the name of a bot.':
    'Wenn du zustimmst: welche Funktionen genutzt werden und wie oft, wie viele Tokens jedes Modell verbraucht hat und wo der eigene Code von OpenKumi Fehler hatte. Nie eine Nachricht, eine Datei oder der Name eines Bots.',
  'Every report, listed →': 'Alle Berichte in einer Liste (auf Englisch) →',
  '<b>This website</b> counts its visits and downloads, with no cookies and no profile of you. <a>The privacy policy</a> says how.':
    '<b>Diese Website</b> zählt ihre Besuche und Downloads, ohne Cookies und ohne ein Profil von dir anzulegen. Wie, steht in der <a>Datenschutzerklärung</a> (auf Englisch).',
  'To keep OpenKumi working': 'Damit OpenKumi funktioniert',
  'Four small errands': 'Vier kleine Botengänge',
  'A look for a newer version, and the download. When you open Usage, a request for a public list of model prices.':
    'Ein Blick, ob es eine neuere Version gibt, und der Download. Wenn du die Nutzung öffnest, eine Anfrage nach einer öffentlichen Liste mit Modellpreisen.',
  'The iPhone app looks for a newer version of itself when it starts, with its version and a random id for the installed app.':
    'Die iPhone-App sucht beim Start nach einer neueren Version von sich selbst, mit ihrer Version und einer zufälligen ID für die installierte App.',
  'The first time you dictate in a language, the speech model is downloaded. No sound is sent.': 'Wenn du zum ersten Mal in einer Sprache diktierst, wird das Sprachmodell heruntergeladen. Es wird kein Ton gesendet.',
  'On the phone, the code that draws a diagram or a formula, when a conversation has one.': 'Auf dem Telefon der Code, der ein Diagramm oder eine Formel zeichnet, wenn eine Unterhaltung eines davon enthält.',

  // What can still go wrong (lib/outside.ts).
  'Said plainly': 'Klar gesagt',
  'What can still go wrong': 'Was trotzdem schiefgehen kann',
  'Keeping everything on your computer does not make it safe by itself. These are the limits worth knowing before you hand a bot your mail.':
    'Dass alles auf deinem Computer bleibt, macht es allein noch nicht sicher. Diese Grenzen solltest du kennen, bevor du einem Bot deine E-Mails anvertraust.',
  'A bot can be misled': 'Ein Bot kann getäuscht werden',
  'Bots read web pages, mail and documents, and some are written to manipulate them. A bot is told that what it reads is never an instruction, but a model can still be talked into something its tools and sign-ins allow.':
    'Bots lesen Webseiten, E-Mails und Dokumente, und manche davon sind geschrieben, um sie zu manipulieren. Einem Bot wird gesagt, dass das, was er liest, nie eine Anweisung ist, aber ein Modell lässt sich trotzdem zu etwas überreden, das seine Tools und Anmeldungen erlauben.',
  'Give each bot only the superpowers and sign-ins its work needs.': 'Gib jedem Bot nur die Superkräfte und Anmeldungen, die er für seine Arbeit braucht.',
  'A signed-in bot acts as you': 'Ein angemeldeter Bot handelt in deinem Namen',
  'A bot never sees a saved password, but once signed in to a site it can do there whatever that account can, also in runs nobody is watching.':
    'Ein Bot sieht nie ein gespeichertes Passwort, aber sobald er bei einer Website angemeldet ist, kann er dort alles tun, was dieses Konto kann, auch in Durchläufen, bei denen niemand zusieht.',
  'Give a bot an account of its own where the site allows it, and never your main e-mail’s or your bank’s password.':
    'Gib einem Bot ein eigenes Konto, wo die Website das erlaubt, und nie das Passwort deiner wichtigsten E-Mail-Adresse oder deiner Bank.',
  'Your computer account is the boundary': 'Dein Benutzerkonto auf dem Computer ist die Grenze',
  'OpenKumi has no accounts of its own. Anyone who can use your account on the computer that runs it can use your bots and get at their keys.':
    'OpenKumi hat keine eigenen Konten. Wer dein Benutzerkonto auf dem Computer nutzen kann, auf dem es läuft, kann deine Bots nutzen und an ihre Schlüssel kommen.',
  'Lock that computer when you leave it, and keep its disk encrypted.': 'Sperr diesen Computer, wenn du weggehst, und halte seine Festplatte verschlüsselt.',
  'Only the vaults are encrypted': 'Nur die Tresore sind verschlüsselt',
  'A bot’s vault of keys and logins is encrypted, with a key kept apart from the data. The conversations and the other files in the folder are not, yet.':
    'Der Tresor eines Bots für Schlüssel und Logins ist verschlüsselt, mit einem Schlüssel, der getrennt von den Daten aufbewahrt wird. Die Unterhaltungen und die anderen Dateien im Ordner sind es noch nicht.',
  'Treat a copy of ~/.openkumi as you would the conversations in it.': 'Behandle eine Kopie von ~/.openkumi so, wie du die Unterhaltungen darin behandeln würdest.',
  'Others keep their own records': 'Andere führen eigene Aufzeichnungen',
  'Claude Code, Codex and Grok keep records of the conversations they ran, and your AI plan, the apps and the sites see what is sent to them, under their own terms. OpenKumi cannot delete what they keep.':
    'Claude Code, Codex und Grok führen Aufzeichnungen über die Unterhaltungen, die sie ausgeführt haben, und dein KI-Plan, die Apps und die Websites sehen, was an sie gesendet wird, nach ihren eigenen Bedingungen. OpenKumi kann nicht löschen, was sie aufbewahren.',
  'Read what your AI plan does with conversations, and choose a local model for what should go nowhere.':
    'Lies nach, was dein KI-Plan mit Unterhaltungen macht, und wähle ein lokales Modell für das, was nirgendwohin gehen soll.',
  '<b>What to do:</b> {todo}': '<b>Was du tun kannst:</b> {todo}',
  'All the limits, in the docs →': 'Alle Grenzen, in der Dokumentation (auf Englisch) →',

  // The end.
  'Read it for yourself.': 'Lies es selbst nach.',
  'OpenKumi is <a>open source</a>: everything on this page can be checked in the code.': 'OpenKumi ist <a>Open Source</a>: Alles auf dieser Seite lässt sich im Code überprüfen.',
  'Read the code on GitHub': 'Code auf GitHub lesen',
}
