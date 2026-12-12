// The German of the front page (pages/[...lang]/index.astro) and of what the crew says of itself
// (lib/crew.ts). The bots keep their names, as in the app's screenshots beside them.
export const de: Record<string, string> = {
  // The crew, when poked.
  'I’m your first stop: everyday questions, and anything new.': 'Ich bin deine erste Anlaufstelle: für Alltagsfragen und alles Neue.',
  'I read widely and answer with sources.': 'Ich lese viel und antworte mit Quellen.',
  'I sort your mail and draft the replies.': 'Ich sortiere deine E-Mails und entwerfe die Antworten.',
  'I plan the week’s meals and the shopping.': 'Ich plane die Mahlzeiten der Woche und den Einkauf.',
  'I find the flights and keep the itinerary.': 'Ich finde die Flüge und halte den Reiseplan aktuell.',
  'I watch the bills and the subscriptions.': 'Ich behalte Rechnungen und Abos im Blick.',
  'I keep your training plan honest.': 'Ich sorge dafür, dass du beim Training dranbleibst.',
  'I brainstorm, then hand off the work.': 'Ich sammle Ideen und verteile dann die Arbeit.',

  // What a bot runs on.
  'your Claude plan': 'dein Claude-Plan',
  'Your Claude plan. No API key.': 'Dein Claude-Plan. Kein API-Schlüssel.',
  'Your plan': 'Dein Plan',
  'your ChatGPT plan': 'dein ChatGPT-Plan',
  'Your ChatGPT plan. No API key.': 'Dein ChatGPT-Plan. Kein API-Schlüssel.',
  'your Grok plan': 'dein Grok-Plan',
  'Your Grok plan. No API key.': 'Dein Grok-Plan. Kein API-Schlüssel.',
  'free, on your computer': 'kostenlos, auf deinem Computer',
  'Free. The model runs on your computer.': 'Kostenlos. Das Modell läuft auf deinem Computer.',
  Local: 'Lokal',
  'An OpenAI-compatible API': 'Eine OpenAI-kompatible API',
  'OpenRouter and more': 'OpenRouter und mehr',
  'OpenRouter and the rest, with a key of your own.': 'OpenRouter und die übrigen, mit einem eigenen Schlüssel.',
  'Your key': 'Dein Schlüssel',

  // The first screen.
  'Open source · Runs on your computer': 'Open Source · Läuft auf deinem Computer',
  'Your own <crew>crew</crew><br/>of <under>AI bots.</under>': 'Dein eigenes <crew>Team</crew><br/>aus <under>KI-Bots.</under>',
  'OpenKumi is a free app that runs AI bots on your own computer. Give each one a job, like your inbox, the week’s dinners or a trip, and talk to it from your laptop, your phone or your car. Bots run on the Claude, ChatGPT or Grok plan you already have, or on a free local model.':
    'OpenKumi ist eine kostenlose App, die KI-Bots auf deinem eigenen Computer laufen lässt. Gib jedem eine Aufgabe, etwa dein Postfach, die Abendessen der Woche oder eine Reise, und sprich mit ihm vom Laptop, vom Telefon oder aus dem Auto. Die Bots laufen mit dem Claude-, ChatGPT- oder Grok-Plan, den du schon hast, oder mit einem kostenlosen lokalen Modell.',
  'Watch the film <small>{length}</small>': 'Film ansehen <small>{length}</small>',
  '<b>You need:</b> a Mac with Apple silicon (or a Windows 10 or later PC, or Linux), Google Chrome, and a Claude, ChatGPT or Grok plan, or a local model (Ollama, LM Studio).':
    '<b>Du brauchst:</b> einen Mac mit Apple silicon (oder einen PC mit Windows 10 oder neuer oder Linux), Google Chrome und einen Claude-, ChatGPT- oder Grok-Plan oder ein lokales Modell (Ollama, LM Studio).',
  'Free and open source (MIT). No account to make. Also for <a>Windows, Linux and iPhone</a>.': 'Kostenlos und Open Source (MIT). Kein Konto nötig. Auch für <a>Windows, Linux und iPhone</a>.',
  'New in {version}': 'Neu in {version}',
  'Poke them': 'Stups sie an',
  'The OpenKumi window: a sidebar of bots, each shown by its mascot’s head, and Researcher comparing three cities with the help of three subagents.':
    'Das OpenKumi-Fenster: eine Seitenleiste mit Bots, jeder als Kopf seines Maskottchens, und Researcher, der mit der Hilfe von drei Subagenten drei Städte vergleicht.',
  'This is the app itself: Researcher split a trip into three city checks, then picked Lisbon. <a>Read the code on GitHub →</a>':
    'Das ist die App selbst: Researcher hat eine Reise in drei Städte-Checks aufgeteilt und dann Lissabon gewählt. <a>Code auf GitHub lesen →</a>',

  // Superpowers.
  'Give each bot <under>superpowers.</under>': 'Gib jedem Bot <under>Superkräfte.</under>',
  'A superpower plugs a bot into an app you already use: your mail, your calendar, your notes, your tasks, your home.': 'Eine Superkraft verbindet einen Bot mit einer App, die du schon nutzt: deine E-Mails, dein Kalender, deine Notizen, deine Aufgaben, dein Zuhause.',
  '<b>One bot at a time.</b> Inbox gets your mail. Chef doesn’t.': '<b>Bot für Bot.</b> Inbox bekommt deine E-Mails. Chef nicht.',
  '<b>You set the rules.</b> For the actions that change things, you choose: on its own, ask first, or never.': '<b>Du machst die Regeln.</b> Bei Aktionen, die etwas ändern, entscheidest du: selbstständig, erst fragen oder nie.',
  '<b>The list keeps growing.</b> New ones arrive all the time.': '<b>Die Liste wächst weiter.</b> Ständig kommen neue dazu.',
  'See all superpowers →': 'Alle Superkräfte ansehen →',
  'and many more': 'und viele mehr',
  'Gmail is on for Inbox, and nobody else': 'Gmail ist für Inbox an, für niemanden sonst',
  Answered: 'Beantwortet',
  '<b>{bot}</b> wants to send a mail': '<b>{bot}</b> möchte eine E-Mail senden',
  'Needs you': 'Braucht dich',
  To: 'An',
  Subject: 'Betreff',
  'Re: Thursday’s workshop': 'Re: Workshop am Donnerstag',
  'Sent. One yes was all it took.': 'Gesendet. Ein Ja hat gereicht.',
  Send: 'Senden',
  'Not sent. Nothing went out.': 'Nicht gesendet. Nichts ist rausgegangen.',
  'Don’t send': 'Nicht senden',

  // Three cards: automations, memory, subagents.
  'At set times, when a page changes, or when Linear calls. Then it tells you what came of it.': 'Zu festen Zeiten, wenn sich eine Seite ändert oder wenn Linear sich meldet. Danach erfährst du, was dabei herauskam.',
  '3 mails worth reading, 12 archived': '3 E-Mails lesenswert, 12 archiviert',
  'The Lisbon fare dropped to €168': 'Der Flug nach Lissabon ist auf 168 € gefallen',
  'Nothing new': 'Nichts Neues',
  'A memory of its own': 'Ein eigenes Gedächtnis',
  'It writes down how you like things done, in files you can read. With git, every change can be undone.': 'Der Bot schreibt auf, wie du die Dinge gern hast, in Dateien, die du lesen kannst. Mit git lässt sich jede Änderung rückgängig machen.',
  '{bot}’s memory': 'Gedächtnis von {bot}',
  '↺ Undo': '↺ Rückgängig',
  'No mushrooms. Ever.': 'Keine Pilze. Niemals.',
  'Shopping happens on Saturday.': 'Eingekauft wird am Samstag.',
  'Likes dinner done in 30 minutes.': 'Abendessen soll in 30 Minuten fertig sein.',
  'Big jobs get split': 'Große Aufgaben werden aufgeteilt',
  'Subagents work on the parts at the same time, and the bot brings the answers together.': 'Subagenten arbeiten gleichzeitig an den Teilen, und der Bot führt die Antworten zusammen.',
  Lisbon: 'Lissabon',
  Porto: 'Porto',
  Seville: 'Sevilla',
  'Brought together: Lisbon is the pick, Porto is the bargain.': 'Zusammengeführt: Lissabon ist die Wahl, Porto das Schnäppchen.',
  '🔎 Finds anything you ever told it': '🔎 Findet alles, was du ihm je gesagt hast',
  '🔔 A mark when a bot needs you': '🔔 Ein Hinweis, wenn ein Bot dich braucht',
  '🎨 A face of its own, picked by you or the bot': '🎨 Ein eigenes Gesicht, ausgesucht von dir oder vom Bot',

  // Laptop, phone, car.
  'Wherever you are': 'Wo immer du bist',
  'Laptop, phone, car.<br/>Same crew.': 'Laptop, Telefon, Auto.<br/>Dasselbe Team.',
  'Each bot keeps one conversation, and it follows you around. Here Researcher is comparing three cities: started at the desk, picked up on the phone, finished out loud in the car.':
    'Jeder Bot führt eine einzige Unterhaltung, und die begleitet dich überallhin. Hier vergleicht Researcher drei Städte: am Schreibtisch begonnen, am Telefon weitergeführt, im Auto laut zu Ende besprochen.',
  '<b>Your computer</b>Mac, Windows or Linux': '<b>Dein Computer</b>Mac, Windows oder Linux',
  Synced: 'Synchronisiert',
  'Which of the three is warmest in March?': 'Welche der drei ist im März am wärmsten?',
  'Seville: 23° and the driest. Porto is the cheapest.': 'Sevilla: 23° und am trockensten. Porto ist am günstigsten.',
  'Write that up for the team': 'Schreib das fürs Team zusammen',
  'Done. The note is in my files.': 'Erledigt. Die Notiz liegt in meinen Dateien.',
  'Message {bot}': 'Nachricht an {bot}',
  '<b>Your iPhone</b>A beta on TestFlight, paired with a one-time code': '<b>Dein iPhone</b>Eine Beta auf TestFlight, gekoppelt mit einem Einmalcode',
  'On a call': 'Anruf läuft',
  '<b>Your car</b>Call a bot with CarPlay, from the iPhone app (iOS 26.4 or later)': '<b>Dein Auto</b>Ruf einen Bot mit CarPlay an, über die iPhone-App (iOS 26.4 oder neuer)',
  '⌨️ Type, or dictate on the device (macOS 26 or iOS 26)': '⌨️ Tippen oder direkt auf dem Gerät diktieren (macOS 26 oder iOS 26)',
  '📞 Call it and cut in. Calls need Codex signed in with a ChatGPT plan': '📞 Ruf ihn an und fall ihm ruhig ins Wort. Anrufe brauchen Codex, angemeldet mit einem ChatGPT-Plan',
  '🏠 Bots stay on a computer that’s on. Away from home, you reach it over your own https address': '🏠 Bots bleiben auf einem Computer, der eingeschaltet ist. Unterwegs erreichst du ihn über deine eigene https-Adresse',

  // People and channels.
  'For the whole house': 'Für den ganzen Haushalt',
  'One computer.<br/>Everybody’s <under>crew.</under>': 'Ein Computer.<br/>Für jeden ein <under>Team.</under>',
  'Add your partner, your family, your housemates. Everyone gets bots of their own, and a channel is where you and your bots work on something together.':
    'Hol deine bessere Hälfte, deine Familie, deine WG dazu. Alle bekommen eigene Bots, und in einem Kanal arbeiten du und deine Bots gemeinsam an etwas.',
  'A crew for each person': 'Ein Team für jede Person',
  'Each person gets a profile with their own bots, conversations, settings and paired devices. Everyone’s bots run on what this computer is signed in to.':
    'Jede Person bekommt ein Profil mit eigenen Bots, Unterhaltungen, Einstellungen und gekoppelten Geräten. Die Bots aller laufen mit den Anmeldungen dieses Computers.',
  '＋ Add someone': '＋ Person hinzufügen',
  '# family-week': '# familienwoche',
  New: 'Neu',
  'Alex, Sam and their bots': 'Alex, Sam und ihre Bots',
  '<at>@Chef</at> post this week’s dinners here': '<at>@Chef</at> poste hier die Abendessen für diese Woche',
  '{person}’s bot': 'Bot von {person}',
  'Mon lemon traybake · Tue pea risotto · Wed tacos · Thu lentil soup · Fri pizza night': 'Mo Zitronen-Ofengericht · Di Erbsenrisotto · Mi Tacos · Do Linsensuppe · Fr Pizzaabend',
  'Lovely. <at>@Travel</at> add Saturday’s train times': 'Super. <at>@Travel</at> füg die Zugzeiten für Samstag hinzu',
  'Out at 09:12, back at 18:40. The tickets are in the channel’s files.': 'Hin um 09:12, zurück um 18:40. Die Tickets liegen in den Dateien des Kanals.',
  'version 2 · History': 'Version 2 · Verlauf',
  '{bot} · {person}’s': '{bot} · von {person}',
  'Only you can ask your bots to act. Everyone in the channel reads what they post.': 'Nur du kannst deinen Bots Aufträge geben. Alle im Kanal lesen, was sie posten.',
  '🙋 A bot works only for its owner': '🙋 Ein Bot arbeitet nur für seinen Besitzer',
  '🗂️ Shared files keep every version': '🗂️ Geteilte Dateien behalten jede Version',
  '📦 Done with a channel? Archive it. Its history stays': '📦 Fertig mit einem Kanal? Archivier ihn. Sein Verlauf bleibt',

  // Browser, logins, vault.
  'Browser and keys': 'Browser und Schlüssel',
  'A browser of its own.<br/>A safe for its keys.': 'Ein eigener Browser.<br/>Ein Safe für seine Schlüssel.',
  'Every bot has its own Chrome, a password manager for the logins you save, and an encrypted vault for keys.': 'Jeder Bot hat sein eigenes Chrome, einen Passwortmanager für die Logins, die du speicherst, und einen verschlüsselten Tresor für Schlüssel.',
  'A browser that stays signed in': 'Ein Browser, der angemeldet bleibt',
  'Its own Chrome profile, never yours. Watch it work beside the chat and take over when you like.': 'Ein eigenes Chrome-Profil, nie deins. Sieh ihm neben dem Chat bei der Arbeit zu und übernimm, wann du willst.',
  'Working…': 'Arbeitet…',
  'Take control': 'Steuerung übernehmen',
  'Saved logins': 'Gespeicherte Logins',
  'Save a login once. When a site signs the bot out, OpenKumi fills the form in again, and the model never gets the password. For a code, a CAPTCHA or a passkey, the bot still needs you.':
    'Speichere einen Login einmal. Wenn eine Website den Bot abmeldet, füllt OpenKumi das Formular wieder aus, und das Modell bekommt das Passwort nie. Bei einem Code, einem CAPTCHA oder einem Passkey braucht der Bot weiterhin dich.',
  Email: 'E-Mail',
  Password: 'Passwort',
  'Sign in': 'Anmelden',
  '✓ Signed in': '✓ Angemeldet',
  '🔑 Filled in by OpenKumi, from the saved login.': '🔑 Von OpenKumi ausgefüllt, mit dem gespeicherten Login.',
  'A vault for secrets': 'Ein Tresor für Geheimnisse',
  'Type a key into the bot’s own card. It is encrypted, kept out of the chat, and sent only to the address you allow.': 'Gib einen Schlüssel in die eigene Karte des Bots ein. Er wird verschlüsselt, bleibt aus dem Chat heraus und geht nur an die Adresse, die du erlaubst.',
  '{bot} needs a key<small>for {site}</small>': '{bot} braucht einen Schlüssel<small>für {site}</small>',
  'Saved in {bot}’s vault.': 'Im Tresor von {bot} gespeichert.',
  'The bot uses the key by name. It goes to {site} and nowhere else.': 'Der Bot nutzt den Schlüssel über seinen Namen. Er geht an {site} und nirgendwohin sonst.',

  // What it runs on, and your models.
  'Runs on the plan you already pay for, or free on your own computer': 'Läuft mit dem Plan, den du schon bezahlst, oder kostenlos auf deinem eigenen Computer',
  Play: 'Abspielen',
  Pause: 'Pausieren',
  'Private by design': 'Privat von Grund auf',
  'Your computer.<br/>Your models.': 'Dein Computer.<br/>Deine Modelle.',
  'There is no OpenKumi account and no OpenKumi cloud. Your conversations and your bots’ files are stored on your computer. The model you picked gets the conversation, and an app or a site gets what your bot does there.':
    'Es gibt kein OpenKumi-Konto und keine OpenKumi-Cloud. Deine Unterhaltungen und die Dateien deiner Bots liegen auf deinem Computer. Das Modell, das du gewählt hast, bekommt die Unterhaltung, und eine App oder Website bekommt mit, was dein Bot dort tut.',
  'Pick the brain, bot by bot': 'Such das Gehirn aus, Bot für Bot',
  'The plan you already have, a free model on your own computer, or an OpenAI-compatible API. Change it whenever you like.': 'Den Plan, den du schon hast, ein kostenloses Modell auf deinem eigenen Computer oder eine OpenAI-kompatible API. Wechsle, wann immer du willst.',
  '{bot} runs on': '{bot} läuft mit',
  'Press one to see what it runs on.': 'Tipp einen an und sieh, womit der Bot dann läuft.',
  'It lives on your computer': 'Alles lebt auf deinem Computer',
  'Plain files and a database in <code>~/.openkumi</code>. No OpenKumi server keeps a copy.': 'Einfache Dateien und eine Datenbank in <code>~/.openkumi</code>. Kein Server von OpenKumi speichert eine Kopie.',
  notes: 'notizen',
  'Its own harness': 'Ein eigenes Harness',
  'On a local model or an OpenAI-compatible API, OpenKumi runs the loop itself. On Claude Code, Codex or Grok, their program runs it with OpenKumi’s tools. Either way the bot has the same browser, memory, superpowers and subagents.':
    'Mit einem lokalen Modell oder einer OpenAI-kompatiblen API steuert OpenKumi die Schleife selbst. Mit Claude Code, Codex oder Grok steuert sie deren eigenes Programm, mit den Tools von OpenKumi. So oder so hat der Bot denselben Browser, dasselbe Gedächtnis, dieselben Superkräfte und Subagenten.',
  model: 'Modell',
  'Free models, on your own machine': 'Kostenlose Modelle, auf deinem eigenen Rechner',
  'Start Ollama or LM Studio with a model that can call tools, and OpenKumi finds it. The thinking happens on your computer too.': 'Starte Ollama oder LM Studio mit einem Modell, das Tools aufrufen kann, und OpenKumi findet es. Auch das Denken passiert dann auf deinem Computer.',
  'Found ✓': 'Gefunden ✓',
  'No key, and nothing to pay.': 'Kein Schlüssel, nichts zu bezahlen.',
  'A call uses OpenAI’s voice, so on a call your voice, the last few messages, the bot’s answers and anything the bot wrote down for the call go to OpenAI. OpenKumi asks before it tells its makers anything, and then only how it is used and where it breaks, never what you write.':
    'Ein Anruf nutzt die Stimme von OpenAI, also gehen bei einem Anruf deine Stimme, die letzten paar Nachrichten, die Antworten des Bots und alles, was der Bot für den Anruf notiert hat, an OpenAI. OpenKumi fragt, bevor es seinen Machern irgendetwas erzählt, und dann nur, wie es genutzt wird und wo es hakt, nie, was du schreibst.',
  'Where your data goes →': 'Wohin deine Daten gehen →',

  // Three steps.
  'Three steps': 'Drei Schritte',
  'Start with one bot.': 'Fang mit einem Bot an.',
  'Download OpenKumi': 'OpenKumi herunterladen',
  'Free, for Mac, Windows and Linux. There is no account to make.': 'Kostenlos, für Mac, Windows und Linux. Du musst kein Konto anlegen.',
  'Connect a model': 'Ein Modell verbinden',
  'Install and sign in to Claude Code, Codex or Grok, or start Ollama or LM Studio with a model that can call tools. An API works too, with its address and key.':
    'Installiere Claude Code, Codex oder Grok und melde dich an, oder starte Ollama oder LM Studio mit einem Modell, das Tools aufrufen kann. Eine API geht auch, mit ihrer Adresse und ihrem Schlüssel.',
  'Say hi to Kumi': 'Kumi Hallo sagen',
  'Your first bot. Ask it anything, or ask it to make you a bot for your inbox, your dinners or your next trip.': 'Dein erster Bot. Frag ihn, was du willst, oder bitte ihn, dir einen Bot für dein Postfach, deine Abendessen oder deine nächste Reise zu bauen.',
  '<b>A computer with no screen?</b> A Mac mini in a cupboard or a Linux machine needs no app. This line in its terminal installs OpenKumi there, keeps it running and keeps it up to date. It is for a Mac with Apple silicon or Linux only, not Windows.':
    '<b>Ein Computer ohne Bildschirm?</b> Ein Mac mini im Schrank oder ein Linux-Rechner braucht keine App. Diese Zeile in seinem Terminal installiert OpenKumi dort, hält es am Laufen und auf dem neuesten Stand. Das geht nur auf einem Mac mit Apple silicon oder unter Linux, nicht unter Windows.',
  Copy: 'Kopieren',
  '<b>What the app needs:</b> a Mac with Apple silicon, a Windows 10 or later PC, or Linux, and Google Chrome, which the bots browse with.':
    '<b>Was die App braucht:</b> einen Mac mit Apple silicon, einen PC mit Windows 10 oder neuer oder Linux, dazu Google Chrome, mit dem die Bots surfen.',

  // Questions.
  Questions: 'Fragen',
  'Is OpenKumi ready?': 'Ist OpenKumi schon fertig?',
  'Not yet: OpenKumi is an alpha. It is early, it changes from one version to the next, and some things will not work yet. When something goes wrong, tell us in an issue on GitHub.':
    'Noch nicht: OpenKumi ist eine Alpha. Es ist noch früh, es ändert sich von Version zu Version, und manches funktioniert noch nicht. Wenn etwas schiefgeht, sag es uns in einem Issue auf GitHub.',
  'Is it free?': 'Ist es kostenlos?',
  'Yes. OpenKumi is <a>open source under the MIT License</a>. Your bots run on a subscription you already have (Claude, ChatGPT or Grok), on free local models, or on an OpenAI-compatible API you pay for yourself. The limits of your plan still apply.':
    'Ja. OpenKumi ist <a>Open Source unter der MIT-Lizenz</a>. Deine Bots laufen mit einem Abo, das du schon hast (Claude, ChatGPT oder Grok), mit kostenlosen lokalen Modellen oder mit einer OpenAI-kompatiblen API, die du selbst bezahlst. Die Limits deines Plans gelten weiterhin.',
  'Do I need an API key?': 'Brauche ich einen API-Schlüssel?',
  'No. If Claude Code, Codex or Grok is installed and signed in on the computer, OpenKumi uses it. Local models through Ollama or LM Studio are found on their own. A key only comes in if you choose an OpenAI-compatible API.':
    'Nein. Wenn Claude Code, Codex oder Grok auf dem Computer installiert und angemeldet ist, nutzt OpenKumi es. Lokale Modelle über Ollama oder LM Studio werden von selbst gefunden. Einen Schlüssel brauchst du nur, wenn du eine OpenAI-kompatible API wählst.',
  'Where does my data live?': 'Wo liegen meine Daten?',
  'On the computer that runs your bots, in plain files and a database in ~/.openkumi. There is no OpenKumi account, and no OpenKumi server keeps a copy. What you write to a bot goes to the model that bot runs on, and what a bot does with a superpower or in its browser goes to that app or site. Those services keep their own records, as Claude Code, Codex and Grok do of the conversations they ran. On a call, your voice, the last few messages, the bot’s answers and anything the bot wrote down for the call also go to OpenAI, whose voice the call uses.':
    'Auf dem Computer, auf dem deine Bots laufen, in einfachen Dateien und einer Datenbank in ~/.openkumi. Es gibt kein OpenKumi-Konto, und kein Server von OpenKumi speichert eine Kopie. Was du einem Bot schreibst, geht an das Modell, mit dem dieser Bot läuft, und was ein Bot mit einer Superkraft oder in seinem Browser tut, geht an diese App oder Website. Diese Dienste führen eigene Aufzeichnungen, so wie Claude Code, Codex und Grok über die Unterhaltungen, die sie ausgeführt haben. Bei einem Anruf gehen außerdem deine Stimme, die letzten paar Nachrichten, die Antworten des Bots und alles, was der Bot für den Anruf notiert hat, an OpenAI, dessen Stimme der Anruf nutzt.',
  'Could a bot do something I did not want?': 'Könnte ein Bot etwas tun, das ich nicht wollte?',
  'Yes, within what you gave it: a bot can be misled by what it reads, and then do what its superpowers and sign-ins allow. So a bot has only the superpowers you switch on, and cannot give itself more. For the actions that change things, you choose whether it acts on its own, asks first, or never does. When a bot edits its own instructions, you see the change and, with git installed, can undo it.':
    'Ja, im Rahmen dessen, was du ihm gegeben hast: Ein Bot kann sich von dem, was er liest, täuschen lassen und dann tun, was seine Superkräfte und Anmeldungen erlauben. Deshalb hat ein Bot nur die Superkräfte, die du einschaltest, und kann sich keine weiteren geben. Bei Aktionen, die etwas ändern, entscheidest du, ob er selbstständig handelt, erst fragt oder es nie tut. Wenn ein Bot seine eigenen Anweisungen ändert, siehst du die Änderung und kannst sie, wenn git installiert ist, rückgängig machen.',

  // The download.
  'Your crew is waiting.': 'Dein Team wartet.',
  'Free and open source. No account to make.': 'Kostenlos und Open Source. Kein Konto nötig.',
  'Also for': 'Auch für',
  'iPhone · TestFlight beta': 'iPhone · Beta auf TestFlight',
  'It is early, and it changes from one version to the next. When something goes wrong, <a>tell us on GitHub</a>.': 'Es ist noch früh, und es ändert sich von Version zu Version. Wenn etwas schiefgeht, <a>sag es uns auf GitHub</a>.',
  'The Windows and Linux apps are installed and tried automatically with every release, but nobody has used them day to day yet. Every file, with its checksum, is in the <a>newest release</a>.':
    'Die Apps für Windows und Linux werden mit jeder Version automatisch installiert und ausprobiert, aber noch niemand hat sie im Alltag benutzt. Jede Datei findest du mit ihrer Prüfsumme im <a>neuesten Release</a>.',
  'Download for {system}': 'Für {system} herunterladen',
  Copied: 'Kopiert',
  Selected: 'Ausgewählt',

  // The film.
  'OpenKumi in under a minute': 'OpenKumi in unter einer Minute',
  'Close the film': 'Film schließen',
  'Close ✕': 'Schließen ✕',
  'A short film about OpenKumi, without sound: the crew of bots, a conversation with subagents, a bot browsing, a call, automations, superpowers, bots working together, the phone, and the plans it runs on.':
    'Ein kurzer Film über OpenKumi, ohne Ton: das Team aus Bots, eine Unterhaltung mit Subagenten, ein Bot im Browser, ein Anruf, Automatisierungen, Superkräfte, Bots, die zusammenarbeiten, das Telefon und die Pläne, mit denen es läuft.',
  'No sound needed: everything is on screen.': 'Kein Ton nötig: Alles steht auf dem Bildschirm, auf Englisch.',
}
