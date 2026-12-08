// The German of part of the desktop window's text (see index.ts).
import type { Translations } from '@openkumi/shared/i18n'

export const de: Translations = {
  // App.tsx
  'Menu': 'Menü',
  'Create a bot to get started.': 'Erstelle einen Bot, um loszulegen.',

  // BrowserPane.tsx
  'The page {name}': 'Die Seite {name}',
  'Loading page': 'Seite wird geladen',
  'Tap a field above, then type here': 'Tippe oben auf ein Feld und schreib dann hier',
  'Text to type into the page': 'Text, der in die Seite getippt wird',
  'Backspace': 'Rücktaste',
  'Type it': 'Eintippen',
  'The password is kept encrypted, and the bot never sees it.': 'Das Passwort wird verschlüsselt gespeichert, und der Bot sieht es nie.',
  'User name of the login': 'Benutzername des Logins',
  'User name': 'Benutzername',
  'Not now': 'Nicht jetzt',
  'Update': 'Aktualisieren',
  'Save login': 'Login speichern',
  'You have control.': 'Du hast die Steuerung.',
  '{request}, then hand back to {name}.': '{request}, dann gib {name} die Steuerung zurück.',
  '{name} can’t act here until you hand it back.': '{name} kann hier nichts tun, bis du die Steuerung zurückgibst.',
  'Hand back': 'Steuerung zurückgeben',
  '{name} needs you:': '{name} braucht dich:',
  'Take control here': 'Steuerung hier übernehmen',
  'Take control': 'Steuerung übernehmen',
  'You have control on another device.': 'Du hast die Steuerung auf einem anderen Gerät.',
  '{name} has control.': '{name} hat die Steuerung.',
  '{name}’s browser': 'Browser von {name}',
  'Back': 'Zurück',
  'Reload': 'Neu laden',
  'Search or enter address': 'Suchen oder Adresse eingeben',
  'Address': 'Adresse',
  'Picture in picture': 'Bild-in-Bild',
  'Leave full screen': 'Vollbild beenden',
  'Full screen': 'Vollbild',
  'Hide browser': 'Browser ausblenden',
  'New tab': 'Neuer Tab',
  'Close tab': 'Tab schließen',
  'Opening {name}’s browser': 'Browser von {name} wird geöffnet',
  'Open browser': 'Browser öffnen',
  '{name}’s browser, {session}': 'Browser von {name}, {session}',
  'Beside the chat': 'Neben dem Chat',
  'Dock beside the chat': 'Neben dem Chat andocken',
  'Close': 'Schließen',
  'Close picture in picture': 'Bild-in-Bild schließen',

  // Updates.tsx
  'just now': 'gerade eben',
  '{minutes} min ago': 'vor {minutes} Min.',
  '{hours} h ago': 'vor {hours} Std.',
  '{days} days ago': 'vor {days} Tagen',
  'OpenKumi {version} is downloaded there, and the app restarts into it once {count, plural, one {# bot is} other {# bots are}} done working.':
    'OpenKumi {version} ist dort heruntergeladen, und die App startet damit neu, sobald {count, plural, one {# Bot fertig ist} other {# Bots fertig sind}}.',
  'OpenKumi {version} is downloaded there. The app is restarting into it.': 'OpenKumi {version} ist dort heruntergeladen. Die App startet gerade damit neu.',
  'OpenKumi {version} is in place, and starts once {count, plural, one {# bot is} other {# bots are}} done working.':
    'OpenKumi {version} ist installiert und startet, sobald {count, plural, one {# Bot fertig ist} other {# Bots fertig sind}}.',
  'OpenKumi {version} is in place and is starting.': 'OpenKumi {version} ist installiert und startet gerade.',
  'It was started outside this app, so it is updated on its own. {how}': 'Es wurde außerhalb dieser App gestartet und wird deshalb separat aktualisiert. {how}',
  '{name} did not answer.': '{name} hat nicht geantwortet.',
  'This is the newest version. Looked {when}.': 'Das ist die neueste Version, {when} geprüft.',
  'Looks for a newer version by itself, and downloads it in the background.': 'Sucht selbst nach einer neueren Version und lädt sie im Hintergrund herunter.',
  'Looking for a newer version…': 'Suche nach einer neueren Version…',
  'Downloading OpenKumi {version}… {progress}%': 'OpenKumi {version} wird heruntergeladen… {progress} %',
  'OpenKumi {version} is downloaded. It takes this version’s place when you restart the app, or the next time you quit it.':
    'OpenKumi {version} ist heruntergeladen. Es ersetzt diese Version, wenn du die App neu startest oder das nächste Mal beendest.',
  'This copy of the app does not update itself: it runs from the repository, or was installed in a way the system looks after.':
    'Diese Kopie der App aktualisiert sich nicht selbst: sie läuft aus dem Repository oder wurde so installiert, dass sich das System darum kümmert.',
  'It is part of the desktop app on that computer, and is updated with the app.': 'Es ist dort Teil der Desktop-App und wird mit ihr aktualisiert.',
  'It runs from its source, and is updated there with git.': 'Es läuft aus seinem Quellcode und wird dort mit git aktualisiert.',
  'It was installed on its own, and keeps itself up to date.': 'Es wurde eigenständig installiert und hält sich selbst aktuell.',
  'It is part of the desktop app on that computer. Updating it has that app restart into the new version once no bot there is working.':
    'Es ist dort Teil der Desktop-App. Beim Aktualisieren startet diese App mit der neuen Version neu, sobald dort kein Bot mehr arbeitet.',
  'This app': 'Diese App',
  'Restart to update': 'Zum Aktualisieren neu starten',
  'Check for updates': 'Nach Updates suchen',
  'This computer': 'Dieser Computer',
  'The environment': 'Die Umgebung',
  'Downloading OpenKumi {version}…': 'OpenKumi {version} wird heruntergeladen…',
  'OpenKumi {version} is out.': 'OpenKumi {version} ist da.',
  'Updates': 'Updates',
  'OpenKumi on this computer': 'OpenKumi auf diesem Computer',
  '{count, plural, one {# bot is} other {# bots are}} working {where, select, app {on that computer} other {there}}. Starting the new version now stops them; what they have done so far is kept. Start it now?':
    '{count, plural, one {# Bot arbeitet} other {# Bots arbeiten}} {where, select, app {auf dem Computer dort} other {dort}}. Startest du die neue Version jetzt, wird die Arbeit gestoppt; was bisher erledigt ist, bleibt erhalten. Jetzt starten?',
  'Start it now': 'Jetzt starten',
  'Update by itself': 'Automatisch aktualisieren',
  'It fetches a new version when one is out, and starts it once no bot is working. Off, it only updates when you ask.':
    'Holt eine neue Version, sobald sie erscheint, und startet sie, wenn kein Bot arbeitet. Ausgeschaltet wird nur aktualisiert, wenn du darum bittest.',
  '{about} OpenKumi on this computer comes with it.': '{about} OpenKumi auf diesem Computer wird mit aktualisiert.',
  'Downloaded. Restarting the app puts it in place, and stops the bots at work on this computer for that moment.':
    'Heruntergeladen. Beim Neustart der App wird das Update installiert; die Bots auf diesem Computer halten dafür kurz an.',
  'Asking…': 'Wird abgefragt…',
  'Not asked yet.': 'Noch nicht abgefragt.',
  'Not reachable right now.': 'Gerade nicht erreichbar.',
  'No longer lets this computer in.': 'Lässt diesen Computer nicht mehr zu.',
  'Runs a newer OpenKumi than this app can work with. Update this app.': 'Läuft mit einem neueren OpenKumi, als diese App unterstützt. Aktualisiere diese App.',
  'Runs an older OpenKumi, which this app cannot work with until it is updated.': 'Läuft mit einem älteren OpenKumi, mit dem diese App erst nach einem Update arbeiten kann.',
  'Runs an OpenKumi this app cannot work with, and that cannot be updated from here. Update it on that computer.':
    'Läuft mit einem OpenKumi, mit dem diese App nicht arbeiten kann und das sich von hier aus nicht aktualisieren lässt. Aktualisiere es auf dem Computer dort.',
  'Did not say how it stands with its updates.': 'Hat nicht gesagt, wie es um seine Updates steht.',
  'It was installed on its own. Updating fetches the new version and starts it once no bot there is working.':
    'Es wurde eigenständig installiert. Beim Aktualisieren wird die neue Version geholt und gestartet, sobald dort kein Bot mehr arbeitet.',
  'Update: {what}': 'Aktualisieren: {what}',
  '{count, plural, one {# bot is} other {# bots are}} working on {name}. Starting the new version now stops them; what they have done so far is kept. Start it now?':
    '{count, plural, one {# Bot arbeitet} other {# Bots arbeiten}} auf {name}. Startest du die neue Version jetzt, wird die Arbeit gestoppt; was bisher erledigt ist, bleibt erhalten. Jetzt starten?',
  'Update {count}': '{count} aktualisieren',
  'Pick what to update. A server waits until its bots are done, then restarts into the new version. This app restarts last.':
    'Wähle, was aktualisiert werden soll. Ein Server wartet, bis seine Bots fertig sind, und startet dann mit der neuen Version neu. Diese App startet zuletzt neu.',
  'A new version waits until the bots are done. Start now does not wait for them; what they have done so far is kept.':
    'Eine neue Version wartet, bis die Bots fertig sind. „Jetzt starten“ wartet nicht auf sie; was sie bisher erledigt haben, bleibt erhalten.',
  'Asked. Each one goes on by itself from here, and this window can be closed.': 'Angefragt. Ab hier macht jeder allein weiter, und du kannst dieses Fenster schließen.',
  'Nothing to update right now.': 'Gerade gibt es nichts zu aktualisieren.',
  'What there is to update': 'Was es zu aktualisieren gibt',
  'Up to date': 'Aktuell',
  'Start now': 'Jetzt starten',
  'Asked {when}.': 'Zuletzt {when} abgefragt.',
  'Asking the servers…': 'Server werden abgefragt…',
  'Check again': 'Erneut prüfen',
  'Cancel': 'Abbrechen',
  'Updating…': 'Wird aktualisiert…',

  // Welcome.tsx
  'Run them on this computer': 'Auf diesem Computer ausführen',
  'OpenKumi starts here, and your bots, their memory and their browsers stay on this computer.':
    'OpenKumi startet hier, und deine Bots, ihr Gedächtnis und ihre Browser bleiben auf diesem Computer.',
  'Connect to another computer': 'Mit einem anderen Computer verbinden',
  'Your bots run on it. Pair with the code it shows in its settings.': 'Deine Bots laufen dort. Kopple ihn mit dem Code, den er in seinen Einstellungen zeigt.',
  'This computer is set to reduce motion, so they keep still. Click one for a new outfit.':
    'Auf diesem Computer ist „Bewegung reduzieren“ an, deshalb halten sie still. Klick auf einen für ein neues Outfit.',
  'Click one for a new outfit': 'Klick auf einen für ein neues Outfit',
  'Welcome to OpenKumi <badge>Alpha</badge>': 'Willkommen bei OpenKumi <badge>Alpha</badge>',
  'Your own crew<br/>of AI bots': 'Deine eigene Crew<br/>aus KI-Bots',
  'They get things done for you, each with its own memory and its own browser. Run them on this computer, or on another one of yours and work with them from here.':
    'Sie erledigen Dinge für dich, jeder mit eigenem Gedächtnis und eigenem Browser. Lass sie auf diesem Computer laufen oder auf einem anderen von dir, und arbeite von hier aus mit ihnen.',
  'Get started': 'Los geht’s',
  'Report a problem': 'Problem melden',
  'Your bots run on it, and you work with them from here.': 'Deine Bots laufen dort, und du arbeitest von hier aus mit ihnen.',
  'Pair with it': 'Computer koppeln',
  'What should we call you?': 'Wie sollen wir dich nennen?',
  'Your bots, and everything they keep, go under this name on this computer. Someone else here can have bots of their own beside yours later.':
    'Deine Bots und alles, was sie speichern, stehen auf diesem Computer unter diesem Namen. Später kann hier auch jemand anderes eigene Bots neben deinen haben.',
  'Your name here': 'Dein Name hier',
  'Name': 'Name',
  'Small letters, digits and dashes. It can be changed later, in Settings under Environments.':
    'Kleinbuchstaben, Ziffern und Bindestriche. Du kannst ihn später ändern, in den Einstellungen unter Umgebungen.',
  'such as ana': 'z. B. ana',
  'Starting…': 'Wird gestartet…',
  'Start OpenKumi here': 'OpenKumi hier starten',
  'Your bots run on this computer, and only while OpenKumi is open on it.': 'Deine Bots laufen auf diesem Computer, und nur solange OpenKumi darauf geöffnet ist.',

  // LoginItem.tsx
  'FileVault is on, so after a restart it opens once someone logs in to this Mac.':
    'FileVault ist an, also öffnet es sich nach einem Neustart erst, wenn sich jemand an diesem Mac anmeldet.',
  'This Mac doesn’t log in by itself, so after a restart it opens once someone logs in.':
    'Dieser Mac meldet sich nicht von selbst an, also öffnet es sich nach einem Neustart erst, wenn sich jemand anmeldet.',
  'When you log in to {computer}': 'Wenn du dich an {computer} anmeldest',
  'Open OpenKumi': 'OpenKumi öffnen',
  'It opens with its window put away, and your bots carry on.': 'Es öffnet sich mit ausgeblendetem Fenster, und deine Bots arbeiten weiter.',
  'Don’t open it': 'Nicht öffnen',
  'Your bots stop when you quit OpenKumi or restart this computer, until you open it again.':
    'Deine Bots halten an, wenn du OpenKumi beendest oder diesen Computer neu startest, bis du es wieder öffnest.',
  'You can change this in Settings › Environments, here or from another computer.': 'Du kannst das in Einstellungen › Umgebungen ändern, hier oder von einem anderen Computer aus.',
  'Keep your crew working after a restart?': 'Soll deine Crew nach einem Neustart weiterarbeiten?',
  'Your bots run on {computer}, and only while OpenKumi is open on it.': 'Deine Bots laufen auf {computer}, und nur solange OpenKumi darauf geöffnet ist.',
  'Only the installed app can open at login. This copy runs from its code.':
    'Nur die installierte App kann sich bei der Anmeldung öffnen. Diese Kopie läuft aus ihrem Code.',
  'Switched off in System Settings › General › Login Items. Switch it on there.':
    'In Systemeinstellungen › Allgemein › Anmeldeobjekte ausgeschaltet. Schalte es dort ein.',
  'Your bots here were started outside this app, so they don’t wait for it to open.':
    'Deine Bots hier wurden außerhalb dieser App gestartet, also warten sie nicht darauf, dass sie sich öffnet.',
  'Open at login': 'Bei Anmeldung öffnen',
  'When you log in to {computer}, OpenKumi opens with its window put away, and your bots carry on.':
    'Wenn du dich an {computer} anmeldest, öffnet sich OpenKumi mit ausgeblendetem Fenster, und deine Bots arbeiten weiter.',
  'Open Login Items': 'Anmeldeobjekte öffnen',
  'When someone logs in to {name}, OpenKumi opens there, and your bots carry on.':
    'Wenn sich jemand an {name} anmeldet, öffnet sich OpenKumi dort, und deine Bots arbeiten weiter.',
  '{name} runs an older OpenKumi. Update it to change this from here.': 'Auf {name} läuft ein älteres OpenKumi. Aktualisiere es, um das hier zu ändern.',
  '{name} didn’t answer just now. Look again in a moment.': '{name} hat gerade nicht geantwortet. Schau gleich noch mal.',
  'OpenKumi runs as a service there, so it starts whenever someone logs in to {name}.':
    'OpenKumi läuft dort als Dienst, also startet es, sobald sich jemand an {name} anmeldet.',
  'OpenKumi was started by hand there. “openkumi service install” on {name} keeps it running, also after a restart.':
    'OpenKumi wurde dort von Hand gestartet. „openkumi service install“ auf {name} hält es am Laufen, auch nach einem Neustart.',
  'OpenKumi there runs from its code, so it can’t open at login.': 'OpenKumi läuft dort aus seinem Code, also kann es sich nicht bei der Anmeldung öffnen.',
  'OpenKumi there has only just started. Look again in a moment.': 'OpenKumi ist dort gerade erst gestartet. Schau gleich noch mal.',
  'Switched off in System Settings on {name}. Only that Mac can switch it on again.':
    'In den Systemeinstellungen auf {name} ausgeschaltet. Nur dieser Mac kann es wieder einschalten.',
  'FileVault is on there, so after a restart someone has to log in first.': 'FileVault ist dort an, also muss sich nach einem Neustart erst jemand anmelden.',
  '{name} doesn’t log in by itself, so after a restart someone has to log in first.': '{name} meldet sich nicht von selbst an, also muss sich nach einem Neustart erst jemand anmelden.',
  'Always': 'Immer',
  'Open at login on {name}': 'Bei Anmeldung auf {name} öffnen',

  // PdfPages.tsx
  'This PDF is locked with a password, so it cannot be shown here. Download it to open it.':
    'Dieses PDF ist mit einem Passwort geschützt und kann hier nicht angezeigt werden. Lade es herunter, um es zu öffnen.',
  'This PDF could not be shown: {reason}': 'Dieses PDF konnte nicht angezeigt werden: {reason}',
  'Hide the pages on the side': 'Miniaturen ausblenden',
  'Show the pages on the side': 'Miniaturen anzeigen',
  'Pages on the side': 'Miniaturen',
  'Page {number} of {pages}': 'Seite {number} von {pages}',
  'Page': 'Seite',
  'Find in the PDF': 'Im PDF suchen',
  'Find in PDF': 'Im PDF suchen',
  '{current} of {total}': '{current} von {total}',
  'no matches found::None': 'Keine',
  'Previous match (⇧↩)': 'Vorheriger Treffer (⇧↩)',
  'Previous match': 'Vorheriger Treffer',
  'Next match (↩)': 'Nächster Treffer (↩)',
  'Next match': 'Nächster Treffer',
  'Smaller': 'Kleiner',
  'Zoom out': 'Verkleinern',
  'Fit the width': 'An Breite anpassen',
  'Fit width': 'An Breite anpassen',
  'Larger': 'Größer',
  'Zoom in': 'Vergrößern',
  'Pages': 'Seiten',
  'Loading…': 'Wird geladen…',
  'Page {number}': 'Seite {number}',

  // Preview.tsx
  'The words {name} gets when it opens this PDF, as its read_file tool gives them. Pictures, signatures and the layout of tables are not in it.':
    'Der Text, den {name} beim Öffnen dieses PDFs bekommt, so wie sein Tool read_file ihn liefert. Bilder, Unterschriften und das Layout von Tabellen fehlen darin.',
  'This file is empty. Edit it to write something.': 'Diese Datei ist leer. Bearbeite sie, um etwas hineinzuschreiben.',
  '{count, plural, one {{shown} row} other {{shown} rows}}': '{count, plural, one {{shown} Zeile} other {{shown} Zeilen}}',
  '{count, plural, one {{shown} column} other {{shown} columns}}': '{count, plural, one {{shown} Spalte} other {{shown} Spalten}}',
  'tab-separated': 'tabulatorgetrennt',
  'comma-separated': 'kommagetrennt',
  'showing the first {count} rows': 'die ersten {count} Zeilen werden gezeigt',
  'showing the first {count} columns': 'die ersten {count} Spalten werden gezeigt',
  'Row': 'Zeile',
  'This recording could not be played here. Download it to play it.': 'Diese Aufnahme konnte hier nicht abgespielt werden. Lade sie herunter, um sie abzuspielen.',
  'This recording could not be loaded. Download it to play it.': 'Diese Aufnahme konnte nicht geladen werden. Lade sie herunter, um sie abzuspielen.',
  'Pause': 'Pausieren',
  'Play': 'Abspielen',
  'Where in {name}': 'Position in {name}',
  'Speed': 'Tempo',
  'This video could not be played here. Download it to play it.': 'Dieses Video konnte hier nicht abgespielt werden. Lade es herunter, um es abzuspielen.',
  'This video could not be loaded. Download it to play it.': 'Dieses Video konnte nicht geladen werden. Lade es herunter, um es abzuspielen.',
  'Open on this Mac': 'Auf diesem Mac öffnen',
  'Download': 'Herunterladen',

  // PageFrame.tsx
  'The page is taller than shown here. Open it full size to see all of it.': 'Die Seite ist höher als hier gezeigt. Öffne sie in voller Größe, um alles zu sehen.',
  'Open full size': 'In voller Größe öffnen',
  'Open {title} full size': '{title} in voller Größe öffnen',

  // Gate.tsx
  'No environment is turned on. Turn one on, or add one.': 'Keine Umgebung ist eingeschaltet. Schalte eine ein oder füge eine hinzu.',
  'Starting OpenKumi on this computer…': 'OpenKumi wird auf diesem Computer gestartet…',
  'Stopping OpenKumi on this computer…': 'OpenKumi wird auf diesem Computer gestoppt…',
  'OpenKumi could not start on this computer.': 'OpenKumi konnte auf diesem Computer nicht starten.',
  'Waiting for {name}’s bots on this computer…': 'Warte auf die Bots von {name} auf diesem Computer…',
  '{name} no longer lets this computer in. Pair them again: “Add environment” below, with a new code from its Settings.':
    '{name} lässt diesen Computer nicht mehr zu. Kopple sie neu: unten mit „Umgebung hinzufügen“ und einem neuen Code aus den Einstellungen dort.',
  '{name} runs an older OpenKumi than this app can work with. Update it (“Update it” below, or “openkumi update” on that computer); this connects by itself once it is.':
    '{name} läuft mit einem älteren OpenKumi, als diese App unterstützt. Aktualisiere es („Aktualisieren“ unten oder „openkumi update“ auf dem Computer dort); danach verbindet sich das hier von selbst.',
  '{name} runs a newer OpenKumi than this app can work with. Update this app; it connects by itself once it is.':
    '{name} läuft mit einem neueren OpenKumi, als diese App unterstützt. Aktualisiere diese App; danach verbindet sie sich von selbst.',
  '{name} cannot be reached. Still trying…': '{name} ist nicht erreichbar. Es wird weiter versucht…',
  'Connecting to {name}…': 'Verbindet mit {name}…',
  'Alpha': 'Alpha',
  'Show {name}’s bots instead': 'Stattdessen die Bots von {name} anzeigen',

  // main.tsx
  'OpenKumi is a desktop app. Start it with {command}.': 'OpenKumi ist eine Desktop-App. Starte sie mit {command}.',

  // signIn.ts
  'You switched to other bots while signing in. Start the sign-in again.': 'Du hast während der Anmeldung zu anderen Bots gewechselt. Starte die Anmeldung neu.',
}
