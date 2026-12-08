// The German of the open-source page (pages/[...lang]/open-source/), its Markdown version and its
// words (lib/open-source.ts). The MIT License is explained, not translated: each term says what
// the English says. Links to pages in every language go to their German (/de/…).
export const de: Record<string, string> = {
  // What the page is.
  'OpenKumi is open source. Here’s what that means for you': 'OpenKumi ist Open Source. Was das für dich bedeutet',
  'OpenKumi is free and open source under the MIT License. What that lets you do at home, at work or in a product, and where the code is on GitHub.':
    'OpenKumi ist kostenlos und Open Source unter der MIT-Lizenz. Was du damit zu Hause, bei der Arbeit oder in einem Produkt tun darfst, und wo der Code auf GitHub liegt.',
  'You may use OpenKumi, change it, share it and sell it, at home or at work, as long as its copyright line and license go with every copy. All of it is on GitHub. The license covers OpenKumi itself: the AI plan your bots run on and the services they sign in to keep their own terms.':
    'Du darfst OpenKumi nutzen, ändern, weitergeben und verkaufen, zu Hause oder bei der Arbeit, solange seine Copyright-Zeile und seine Lizenz jeder Kopie beiliegen. Alles davon liegt auf GitHub. Die Lizenz gilt für OpenKumi selbst: Für den KI-Plan, mit dem deine Bots laufen, und die Dienste, bei denen sie sich anmelden, gelten weiter deren eigene Bedingungen.',

  // The top of the page.
  '{name} is <under>open source.</under>': '{name} ist <under>Open Source.</under>',
  'Here’s what that means for you.': 'Was das für dich bedeutet.',
  'Read the code on GitHub': 'Code auf GitHub lesen',
  'Read the license': 'Lizenz lesen',
  'Under the MIT License, at <a>{repository}</a>.': 'Unter der MIT-Lizenz, auf <a>{repository}</a>.',

  // The license in plain words.
  'In plain words': 'In einfachen Worten',
  'What the MIT License says': 'Was die MIT-Lizenz sagt',
  'You may': 'Du darfst',
  'Use OpenKumi for anything, at home or at work. Read and change the code, copy it and give it away, sell it or ship it inside something you sell, and put your own version under other terms.':
    'OpenKumi für alles nutzen, zu Hause oder bei der Arbeit. Den Code lesen und ändern, ihn kopieren und verschenken, ihn verkaufen oder in etwas einbauen, das du verkaufst, und deine eigene Version unter andere Bedingungen stellen.',
  'You must': 'Du musst',
  'Keep the copyright line and the license text with every copy, and with any large part of the code you take. The line is **Copyright (c) 2026 Juan Cruz Martinez**, who makes OpenKumi.':
    'Die Copyright-Zeile und den Lizenztext bei jeder Kopie mitgeben, und bei jedem großen Teil des Codes, den du übernimmst. Die Zeile lautet **Copyright (c) 2026 Juan Cruz Martinez**, der OpenKumi macht.',
  'You get no warranty': 'Du bekommst keine Garantie',
  'OpenKumi comes “as is”: if something goes wrong, those who made it are not liable for it. It is also an alpha, so expect rough edges.':
    'OpenKumi kommt „so, wie es ist“: Wenn etwas schiefgeht, haften die, die es gemacht haben, nicht dafür. Außerdem ist es eine Alpha, also rechne mit Ecken und Kanten.',
  'That is all of it: no fee, no registration, no limit on people or computers, and no duty to publish what you change. The [Open Source Initiative](https://opensource.org/license/mit) approves the MIT License, and this is a plain reading of it, not legal advice. For a decision that matters to your business, read [the license]({license}) itself, or ask a lawyer.':
    'Das ist schon alles: keine Gebühr, keine Registrierung, keine Grenze bei Personen oder Computern und keine Pflicht, deine Änderungen zu veröffentlichen. Die [Open Source Initiative](https://opensource.org/license/mit) erkennt die MIT-Lizenz an, und das hier ist eine Lesart in einfachen Worten, keine Rechtsberatung. Für eine Entscheidung, die für dein Unternehmen zählt, lies [die Lizenz]({license}) selbst (auf Englisch) oder lass dich rechtlich beraten.',

  // What it means, by who is asking.
  'For you': 'Für dich',
  'What it means for you': 'Was es für dich heißt',
  'At home': 'Zu Hause',
  'Free, with nothing to sign up for': 'Kostenlos, ganz ohne Registrierung',
  'There is no price, no paid version, no OpenKumi account and no OpenKumi cloud. You install it, and your bots live on your computer.':
    'Es gibt keinen Preis, keine Bezahlversion, kein OpenKumi-Konto und keine OpenKumi-Cloud. Du installierst es, und deine Bots leben auf deinem Computer.',
  'What can cost money is the model your bots think with: a Claude, ChatGPT or Grok plan you already have, an API key, or nothing at all with a local model in Ollama or LM Studio.':
    'Geld kosten kann das Modell, mit dem deine Bots denken: ein Claude-, ChatGPT- oder Grok-Plan, den du schon hast, ein API-Schlüssel oder gar nichts mit einem lokalen Modell in Ollama oder LM Studio.',
  'Set up your first bot': 'Deinen ersten Bot einrichten',
  'At work': 'Bei der Arbeit',
  'Allowed, with no fee or license key': 'Erlaubt, ohne Gebühr oder Lizenzschlüssel',
  'A business may install OpenKumi on as many computers as it wants, for as many people. What to check is outside OpenKumi’s license:':
    'Ein Unternehmen darf OpenKumi auf so vielen Computern installieren, wie es will, für so viele Personen, wie es will. Was zu prüfen ist, liegt außerhalb der Lizenz von OpenKumi:',
  '**Your AI plan’s terms.** What a plan allows at work is for its provider to say, and OpenKumi does not change it.':
    '**Die Bedingungen deines KI-Plans.** Was ein Plan bei der Arbeit erlaubt, entscheidet sein Anbieter, und OpenKumi ändert daran nichts.',
  '**Who shares a plan.** Everyone’s bots on one computer run on what that computer is signed in to: the same plans, and the same limits.':
    '**Wer sich einen Plan teilt.** Die Bots aller Personen auf einem Computer laufen mit den Anmeldungen dieses Computers: denselben Plänen und denselben Limits.',
  '**Where the data goes.** A bot’s conversation goes to the AI provider its owner chose, and a superpower talks to the service it is for.':
    '**Wohin die Daten gehen.** Die Unterhaltung eines Bots geht an den KI-Anbieter, den sein Besitzer gewählt hat, und eine Superkraft spricht mit dem Dienst, für den sie da ist.',
  'In your own product': 'In deinem eigenen Produkt',
  'Change it, sell it, ship your own': 'Ändern, verkaufen, selbst anbieten',
  'Build a product on OpenKumi, sell setting it up or looking after it, or offer a changed version, open or closed. The copyright line and the license go with what you ship: in its files, and in its About window, for example.':
    'Bau ein Produkt auf OpenKumi auf, verkauf die Einrichtung oder die Betreuung, oder biete eine geänderte Version an, offen oder geschlossen. Die Copyright-Zeile und die Lizenz gehören zu dem, was du auslieferst: zum Beispiel in seine Dateien und in sein „Über“-Fenster.',
  'Give your version a name of its own: the license is about the code, and says nothing about names. And point it at your own services, since a build made from the repository still takes its updates, usage reports and Google sign-in from OpenKumi’s.':
    'Gib deiner Version einen eigenen Namen: Die Lizenz betrifft den Code und sagt nichts über Namen. Und lass sie auf deine eigenen Dienste zeigen, denn ein Build aus dem Repository bezieht seine Updates, Nutzungsberichte und die Google-Anmeldung weiterhin über die von OpenKumi.',
  'Shipping a build of your own': 'Einen eigenen Build ausliefern',
  'As a contributor': 'Wenn du mitmachst',
  'Send a change': 'Eine Änderung schicken',
  'Issues and pull requests are welcome. What you send is shared under the same MIT License: [GitHub’s terms]({terms}) say so for any repository with a license, and there is nothing else to sign.':
    'Issues und Pull Requests sind willkommen. Was du schickst, wird unter derselben MIT-Lizenz geteilt: [Die Bedingungen von GitHub]({terms}) sagen das für jedes Repository mit einer Lizenz, und es gibt nichts weiter zu unterschreiben.',
  'A change reaches `main` only through a pull request, once the **Run the tests** check has passed, and every commit in it has to be signed. A security problem is reported privately, on the [security page]({security}), not in a public issue.':
    'Eine Änderung kommt nur über einen Pull Request in `main`, nachdem die Prüfung **Run the tests** bestanden ist, und jeder Commit darin muss signiert sein. Ein Sicherheitsproblem wird privat gemeldet, auf der [Sicherheitsseite]({security}), nicht in einem öffentlichen Issue.',
  'Working on OpenKumi': 'An OpenKumi arbeiten',

  // What is in the code.
  'On GitHub': 'Auf GitHub',
  'What is in the code': 'Was im Code steckt',
  'All of {name} is in one repository, <a>{repository}</a>.': '{name} liegt komplett in einem einzigen Repository, <a>{repository}</a>.',
  'All of {name} is in one repository, {address}:': '{name} liegt komplett in einem einzigen Repository, {address}:',
  Folder: 'Ordner',
  'What it is': 'Was es ist',
  'The desktop app, for Mac, Windows and Linux.': 'Die Desktop-App, für Mac, Windows und Linux.',
  'The server that runs your bots: their conversations, memory, browser, superpowers and automations.':
    'Der Server, auf dem deine Bots laufen: ihre Unterhaltungen, ihr Gedächtnis, Browser, Superkräfte und Automatisierungen.',
  'What you see in the desktop app’s window.': 'Was du im Fenster der Desktop-App siehst.',
  'The iPhone app.': 'Die iPhone-App.',
  'Dictation on a Mac and an iPhone, written down on the device itself.': 'Diktieren auf Mac und iPhone, direkt auf dem Gerät in Text umgewandelt.',
  'The documentation at docs.openkumi.ai.': 'Die Dokumentation unter docs.openkumi.ai (auf Englisch).',
  'This website, this page included.': 'Diese Website, diese Seite eingeschlossen.',
  Releases: 'Releases',
  'Every version’s installers and server archives. GitHub builds them from the code at that version’s tag, following `.github/workflows/release.yml`, and the Mac app is signed and then notarized by Apple.':
    'Die Installer und Server-Archive jeder Version. GitHub baut sie aus dem Code, der mit dieser Version getaggt ist, nach `.github/workflows/release.yml`, und die Mac-App wird signiert und dann von Apple notarisiert.',
  Issues: 'Issues',
  'Where problems are reported and ideas asked for, and answered in the open.': 'Wo Probleme gemeldet und Ideen gewünscht werden, und wo sie öffentlich beantwortet werden.',
  Security: 'Sicherheit',
  'Where a security problem is reported privately, rather than in a public issue.': 'Wo ein Sicherheitsproblem privat gemeldet wird statt in einem öffentlichen Issue.',

  // Run it from the source.
  'Run it from the source': 'Aus dem Quellcode starten',
  'You do not need to build {name} to use it: the installers are the same code. To read it, change it or try a change:':
    'Du musst {name} nicht selbst bauen, um es zu nutzen: Die Installer sind derselbe Code. Um ihn zu lesen, zu ändern oder eine Änderung auszuprobieren:',
  'It needs Node.js 22.18 or later, and Xcode’s command line tools on a Mac.': 'Es braucht Node.js 22.18 oder neuer und auf einem Mac die Befehlszeilentools von Xcode.',
  'It keeps its data in `~/.openkumi-dev` and listens on port 4417, apart from an OpenKumi installed on the same computer.':
    'Es legt seine Daten in `~/.openkumi-dev` ab und lauscht auf Port 4417, getrennt von einem OpenKumi, das auf demselben Computer installiert ist.',
  'It sends no usage reports and does not ask to, unless `OPENKUMI_TELEMETRY_URL` names a place of your own to send them to.':
    'Es sendet keine Nutzungsberichte und fragt auch nicht danach, außer `OPENKUMI_TELEMETRY_URL` nennt einen eigenen Ort, an den sie gehen sollen.',
  'Signing in with a Google Account, for Gmail, Google Calendar and the other Google superpowers, needs a Google client of your own: the released app’s is not in the repository.':
    'Die Anmeldung mit einem Google-Konto, für Gmail, Google Calendar und die anderen Google-Superkräfte, braucht einen eigenen Google-Client: Der Client der veröffentlichten App liegt nicht im Repository.',
  'Working on OpenKumi: the tests, and how a release is made': 'An OpenKumi arbeiten: die Tests und wie ein Release entsteht',
  'A few files in the repository keep the license they came with: the list of mail servers the Email superpower reads (`apps/server/src/mail/ispdb.json`) comes from Mozilla’s ISPDB, under the Mozilla Public License 2.0, and says so. And OpenKumi is built on other people’s open-source work, such as Electron, React and Expo, each under its own license.':
    'Ein paar Dateien im Repository behalten die Lizenz, mit der sie gekommen sind: Die Liste der Mailserver, die die Superkraft Email liest (`apps/server/src/mail/ispdb.json`), stammt aus der ISPDB von Mozilla, steht unter der Mozilla Public License 2.0 und sagt das auch. Und OpenKumi baut auf der Open-Source-Arbeit anderer auf, etwa Electron, React und Expo, jeweils unter ihrer eigenen Lizenz.',

  // Questions.
  Questions: 'Fragen',
  'Is OpenKumi free?': 'Ist OpenKumi kostenlos?',
  'Yes. There is no price, no paid version, no account to make and no OpenKumi cloud. What can cost money is the model your bots think with: a Claude, ChatGPT or Grok plan you already have, an API key, or nothing at all with a local model in Ollama or LM Studio.':
    'Ja. Es gibt keinen Preis, keine Bezahlversion, kein Konto, das du anlegen musst, und keine OpenKumi-Cloud. Geld kosten kann das Modell, mit dem deine Bots denken: ein Claude-, ChatGPT- oder Grok-Plan, den du schon hast, ein API-Schlüssel oder gar nichts mit einem lokalen Modell in Ollama oder LM Studio.',
  'Can I use OpenKumi for my business?': 'Darf ich OpenKumi für mein Unternehmen nutzen?',
  'Yes. The MIT License allows commercial use, with no fee, no license key and no limit on people or computers. What to check is outside OpenKumi: your AI plan’s terms for work use, and your company’s rules on which services may see its data.':
    'Ja. Die MIT-Lizenz erlaubt die kommerzielle Nutzung, ohne Gebühr, ohne Lizenzschlüssel und ohne Grenze bei Personen oder Computern. Was zu prüfen ist, liegt außerhalb von OpenKumi: die Bedingungen deines KI-Plans für die Nutzung bei der Arbeit und die Regeln deines Unternehmens dazu, welche Dienste seine Daten sehen dürfen.',
  'Do I have to publish my changes?': 'Muss ich meine Änderungen veröffentlichen?',
  'No. The MIT License does not ask for that. You may keep a changed version to yourself, or ship it as a closed product. Only the copyright line and the license have to go with it.':
    'Nein. Das verlangt die MIT-Lizenz nicht. Du darfst eine geänderte Version für dich behalten oder als geschlossenes Produkt ausliefern. Nur die Copyright-Zeile und die Lizenz müssen dabei sein.',
  'Is the iPhone app open source too?': 'Ist die iPhone-App auch Open Source?',
  'Yes. Its source is in the same repository, in `apps/mobile`, under the same license. The app itself is a public beta on TestFlight. To build and install your own copy you need an Apple developer account.':
    'Ja. Der Quellcode liegt im selben Repository, in `apps/mobile`, unter derselben Lizenz. Die App selbst ist eine öffentliche Beta auf TestFlight. Um deine eigene Kopie zu bauen und zu installieren, brauchst du ein Apple-Entwicklerkonto.',
  'Does open source mean my bots’ data is public?': 'Heißt Open Source, dass die Daten meiner Bots öffentlich sind?',
  'No. The code is public, and what your bots keep is not: their memory, conversations and files are plain files on the computer that runs them. What leaves that computer, and to whom, is on [Where your data goes](/your-data), and the code is there to check it against.':
    'Nein. Der Code ist öffentlich, was deine Bots aufbewahren, ist es nicht: Gedächtnis, Unterhaltungen und Dateien der Bots sind einfache Dateien auf dem Computer, auf dem sie laufen. Was diesen Computer verlässt, und an wen, steht unter [Wohin deine Daten gehen](/de/your-data), und am Code kannst du es überprüfen.',
  'Is there a warranty, or support?': 'Gibt es eine Garantie oder Support?',
  'No warranty: the license gives OpenKumi “as is”, and it is still an alpha. Help is the [documentation](https://docs.openkumi.ai) and the [issues on GitHub]({issues}), where problems are reported and answered in the open.':
    'Keine Garantie: Die Lizenz gibt OpenKumi „so, wie es ist“, und es ist noch eine Alpha. Hilfe gibt es in der [Dokumentation](https://docs.openkumi.ai) (auf Englisch) und in den [Issues auf GitHub]({issues}), wo Probleme öffentlich gemeldet und beantwortet werden.',
  'Who makes OpenKumi?': 'Wer macht OpenKumi?',
  'Juan Cruz Martinez, whose name is on the copyright line. Anyone can report a problem or send a change on GitHub.':
    'Juan Cruz Martinez, dessen Name in der Copyright-Zeile steht. Alle können auf GitHub ein Problem melden oder eine Änderung schicken.',

  // The end of the page.
  'Read it for yourself.': 'Lies es selbst nach.',
  'Every line of {name} is on GitHub, under the MIT License.': 'Jede Zeile von {name} liegt auf GitHub, unter der MIT-Lizenz.',

  // The Markdown version.
  'This page: {address}': 'Diese Seite: {address}',
  'License: MIT, {address}': 'Lizenz: MIT, {address}',
  'Source: {address}': 'Quellcode: {address}',
}
