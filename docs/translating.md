# Translating OpenKumi

The desktop app and the iPhone app are in English, Spanish, German, French and Brazilian
Portuguese. Each is in the language chosen in Settings › Appearance, or else in the first of the
computer's or phone's languages it is written in, else English. A change of language starts the
app again in it.

The text is written in English, in the code, and looked up as it is. The engine is
`packages/shared/src/i18n.ts`; the apps import it from `@openkumi/client/i18n`.

## Adding text

Put every word a person sees through `t`, whole:

```tsx
<h2>{t('Automations')}</h2>
<input placeholder={t('Search')} />
alert(t('{name} could not be saved.', { name }))
```

- **A whole sentence, never pieces.** Spanish puts words in another order: `t('Delete {name}?', { name })`,
  never `t('Delete') + ' ' + name + '?'`.
- **Numbers that change a word** say how, in the shape translators know as ICU:
  `t('{count, plural, one {# file} other {# files}}', { count })`. `#` is the number.
- **A choice between texts** by a value: `t('{kind, select, bot {Its bot} other {Its person}}', { kind })`.
- **Braces of its own** (`{{secret:name}}`) go in as a value: `t('Write {example} where it goes.', { example: '{{secret:name}}' })`.
- **Parts drawn differently** in a sentence (bold, a link, a name) are named like tags, and drawn
  with `richText`: `richText('Open <b>Settings</b> to change it.', { b: (s) => <strong>{s}</strong> })`.
  A value can be something drawn too: `richText('Made by {who}', { who: <Avatar /> })`.
- **The same English for two things** that are different in Spanish (a mark that says "New" on a
  bot, and "New" on a button) takes a few words on which: `tx('bot mark', 'New')`.
- **Text kept in a variable** and looked up later is marked with `msg` where it is written:
  `const LABELS = { daily: msg('Every day') }`, then `t(LABELS[kind])`.
- **Dates and numbers** are written with `locale()`: `date.toLocaleDateString(locale(), …)`, or
  `locale('en-GB')` where the English always used `en-GB`. In English that is what it always was.

The text has to be written out in the call itself, so it can be found. A file may work its text
out as it loads (`const TITLE = t('Settings')`): the language is set before any file is loaded,
and a change starts the app again. The desktop app's own process (apps/desktop/src) is the
exception: it learns its language once it is ready, so it looks text up only where it uses it.

Not translated: names (OpenKumi, Kumi, Codex, Claude Code, Google, Notion…), what is only for the
bot or the server to read (prompts, the words of the protocol), what goes to the logs, telemetry
event names, file names such as AGENTS.md, and keyboard keys.

Then add its translation in each language, beside the code it is for. `<lang>` is the language's
id: `es` for Spanish, `de` for German, `fr` for French, `pt` for Brazilian Portuguese.

| Text in | Its translation in |
| --- | --- |
| apps/web/src | apps/web/src/`<lang>`/ (a file for each part of the window) |
| apps/mobile | apps/mobile/src/`<lang>`/ |
| packages/client, packages/shared | packages/client/src/`<lang>`.ts |
| apps/desktop/src (menus, dialogs) | apps/desktop/src/`<lang>`.ts |
| a superpower's tagline and what it can do | its superpower.json, under `translations.<lang>` |
| the iPhone's questions for permission (camera, microphone…) | apps/mobile/locales/`<lang>`.json |
| the car's call screen, drawn in Swift | `said(…)` in apps/mobile/modules/car/apple/CarCallScreen.swift |
| the iPhone's widgets | apps/mobile/modules/widgets/extension/Localizable.xcstrings (a test looks for what is missing) |
| the iPhone's share sheet | apps/mobile/modules/share/extension/Localizable.xcstrings (likewise) |
| Android's widgets | apps/mobile/modules/widgets-android/android/src/main/res/values-`<lang>`/strings.xml, in the iPhone's words where it says the same (the same test looks) |

The permissions, the car's screen, the iPhone's widgets and its share sheet are part of the iPhone
app's build: a change to them comes with a new build from TestFlight, not over the air. Android's
widgets come with a new build of the Android app.

Still in English whatever the language: what the server writes itself (its error messages, a
superpower's sign-in steps and its page, its README), and what only the bots read: the master
prompt and the superpowers' instructions. A bot answers in the language it is written to, whatever
its instructions are in.

## What the bots are told

The server keeps the language its person reads OpenKumi in (`Settings.language`). An app tells it
when it finds it unsaid, and again when the person picks a language in it. The bots are told it, in
the master prompt, the proactive updates and on a call, and write to the person in it unless they
write in another. A new bot's AGENTS.md starts in it; one still as OpenKumi started it before the
language was said (Kumi's, on a first start) is written again in it
(`starterInLanguage` in apps/server/src/workspace.ts). Text an app writes as the person's own words,
such as the prompt of an automation it sets up, is translated like any other.

`npm test` checks that every text has its translation in every language, keeping the same values
and tags, and that no translation is left for a text that is gone
(`packages/client/test/translations.test.mjs`); and that every superpower has its tagline in every
language (apps/server/test/language.test.mjs).

## The website

openkumi.ai is in the same languages, written the same way: English text through `t`,
`tx` or `rich` from `words(lang)` (apps/marketing/src/i18n), English kept in a variable marked with
`msg`, and each language's words in apps/marketing/src/i18n/`<lang>`/, a file for each page. A text
with a link or a word in bold in it goes through `rich`, with the tags drawn in the page's template,
so the page's own styles reach them.

The pages in every language are those under apps/marketing/src/pages/[...lang]/: the front page, the
integrations, where your data goes and the open-source page. Each is made once for each language:
the English at its address (/your-data), each other language under its id (/es/your-data,
/pt/your-data). `link()` sends a link to the same page in the reader's language. The rest of the site is in English only, on purpose:
the changelog, the guides, the comparisons, the privacy policy and the imprint, and also each
superpower's README on its page, as in the app. A link to one of those from a page in another
language says that it is in English where it reads naturally.

The language list in the header shows every language in `LANGUAGES`.

`npm run check -w @openkumi/marketing` checks that every text has its translation with the same
values and tags (`node apps/marketing/scripts/translations.mjs` checks only that, without building),
and that each page is there in every language and says where the others are.

## Adding a language

A language is added in all these places at once; the tests say when one is missing.

- **The engine**: `Language` and `LANGUAGES` in packages/shared/src/i18n.ts (its id, its own name,
  its English name), and its country in `REGIONS`, for its dates and numbers when the computer names
  none.
- **The apps' words**: apps/web/src/`<lang>`/ (with an index.ts that gathers the files),
  apps/mobile/src/`<lang>`/ (likewise), packages/client/src/`<lang>`.ts (and its `./<lang>` export in
  packages/client/package.json), apps/desktop/src/`<lang>`.ts. Each app hands them to
  `startLanguage`: apps/web/src/language.ts, apps/mobile/src/language.ts, apps/desktop/src/main.ts.
  The tests (packages/client/test/translations.test.mjs) take the languages from `LANGUAGES`.
- **The superpowers**: `translations.<lang>` in every superpower.json under apps/server/superpowers.
- **The iPhone's build**: apps/mobile/locales/`<lang>`.json, its line under `locales` in
  apps/mobile/app.json and its id in `CFBundleLocalizations` there; the car's call screen, `said(…)`
  in apps/mobile/modules/car/apple/CarCallScreen.swift; the widgets and the
  share sheet, in the Localizable.xcstrings of apps/mobile/modules/widgets/extension and
  apps/mobile/modules/share/extension. These come with a new TestFlight build.
- **The Android app's build**: its widgets, in a folder `values-<lang>` beside the others in
  apps/mobile/modules/widgets-android/android/src/main/res.
- **The server**: its English name in `LANGUAGES` in apps/server/src/settings.ts (the server ships
  without the shared package); its AGENTS.md starter and OpenKumi's own purposes in `STARTERS` and
  `OWN_PURPOSES` in apps/server/src/workspace.ts; how a run says it has nothing to report
  (`NOTHING_SAID`, apps/server/src/automations.ts) and a call's look back that there is nothing to do
  (`NOTHING_FOUND`, apps/server/src/calls.ts); its goodbyes, ways to ask to hang up and courtesies in
  apps/server/src/spoken.ts, with cases in apps/server/test/spoken.test.mjs.
- **The website**: apps/marketing/src/i18n/`<lang>`/ (with its index.ts), `WORDS` and a tile colour in
  `TILE` in apps/marketing/src/i18n/index.ts, its id in `LANGUAGES` in scripts/translations.mjs and
  scripts/check-site.mjs, and a line for it in src/pages/llms.txt.ts.
- **These notes**: its style and the words it keeps to, below, and the docs that list the languages
  (apps/docs: settings, calls).

## The Spanish

Neutral Spanish, the kind read the same in Mexico, Argentina and Spain, said to "tú". Plain and
short, as the English is: everyday words, no jargon where a simple word does. Titles and buttons
are written as sentences ("Mensaje nuevo", never "Mensaje Nuevo"). Quotes are “ ” as in the
English, and "…" stays one character.

The words it keeps to:

| English | Spanish |
| --- | --- |
| bot | bot (bots) |
| superpower | superpoder (superpoderes) |
| automation | automatización |
| a run (of an automation) | ejecución |
| watch (an automation that watches) | vigilar |
| schedule | programar |
| conversation · chat · message | conversación · chat · mensaje |
| subagent | subagente |
| workspace · files · memory · notes | espacio de trabajo · archivos · memoria · notas |
| instructions | instrucciones |
| master prompt | prompt principal |
| Settings | Ajustes |
| Appearance · Theme | Apariencia · Tema |
| System · Light · Dark | Sistema · Claro · Oscuro |
| computer · this computer | computadora · esta computadora |
| phone | teléfono (or "iPhone" where the English says it) |
| device · pair | dispositivo · vincular |
| environment | entorno |
| provider · model · engine | proveedor · modelo · motor |
| sign in · sign out · signed in | iniciar sesión · cerrar sesión · con sesión iniciada |
| activate · active | activar · activo |
| approve · approval | aprobar · aprobación |
| Needs you · Read this · New (marks on a bot) | Te necesita · Lee esto · Nuevo |
| hidden (bots) | ocultos |
| channel · person · people · owner | canal · persona · personas · dueño |
| secret · vault · login (a saved one) | secreto · bóveda · acceso |
| update (of the app) | actualización |
| proactive updates | avisos proactivos |
| usage · plan limits | uso · límites del plan |
| voice · call | voz · llamada (to call: llamar) |
| dictation | dictado |
| browser · take control · hand back | navegador · tomar el control · devolver el control |
| report | informe |
| follow (a thread) | seguir |
| queue · Read now | cola · Leer ya |
| not sent yet (on the phone) · Couldn’t be sent | aún sin enviar · No se pudo enviar |
| reaction | reacción |
| beta | beta |
| Add · Remove · Delete | Añadir · Quitar · Eliminar |
| Save · Cancel · Done · Close | Guardar · Cancelar · Listo · Cerrar |
| Edit · Copy · Copied | Editar · Copiar · Copiado |
| Try again · Retry | Reintentar |
| Back · Next · Continue | Atrás · Siguiente · Continuar |
| Open · Show · Hide | Abrir · Mostrar · Ocultar |
| Stop · Pause · Resume | Detener · Pausar · Reanudar |
| Search | Buscar |
| Restore defaults | Restablecer valores predeterminados |

A date or a time is never spelled out by hand: `locale()` writes it the Spanish way.

## The German

German said to "du" (written small, as modern apps do: du, dich, dein), never "Sie". Plain and
short, as the English is: everyday words, no officialese, no long chains of nouns where a verb
does. Established computer words stay as people say them (App, Bot, Chat, Browser, Prompt, Update,
Login, Thread, Skill); otherwise the German word. Nouns are capitalised, as German has them; apart
from that, titles are written as sentences ("Neue Nachricht"). Buttons and menu items are an
infinitive ("Speichern", "Bot löschen"), not an order ("Speichere"). Quotes are „ “, and "…" stays
one character. Where German runs much longer than the English, on a button or a short label, take
the shorter of two good words.

The words it keeps to:

| English | German |
| --- | --- |
| bot | Bot (Bots), der Bot |
| superpower | Superkraft (Superkräfte) |
| automation | Automatisierung |
| a run (of an automation) | Durchlauf |
| watch (an automation that watches) | beobachten |
| schedule | planen |
| conversation · chat · message | Unterhaltung · Chat · Nachricht |
| subagent | Subagent |
| workspace · files · memory · notes | Arbeitsbereich · Dateien · Gedächtnis · Notizen |
| instructions | Anweisungen |
| master prompt | Hauptprompt |
| Settings | Einstellungen |
| Appearance · Theme | Darstellung · Design |
| System · Light · Dark | System · Hell · Dunkel |
| computer · this computer | Computer · dieser Computer |
| phone | Telefon (or "iPhone" where the English says it) |
| device · pair | Gerät · koppeln |
| environment | Umgebung |
| provider · model · engine | Anbieter · Modell · Engine |
| sign in · sign out · signed in | anmelden · abmelden · angemeldet |
| activate · active | aktivieren · aktiv |
| approve · approval | freigeben · Freigabe |
| Needs you · Read this · New (marks on a bot) | Braucht dich · Lies das · Neu |
| hidden (bots) | ausgeblendet |
| channel · person · people · owner | Kanal · Person · Personen · Besitzer |
| secret · vault · login (a saved one) | Geheimnis · Tresor · Login |
| update (of the app) | Update |
| proactive updates | proaktive Meldungen |
| usage · plan limits | Nutzung · Limits des Plans |
| Stats · Team View | Statistik · Team |
| voice · call | Stimme · Anruf (to call: anrufen) |
| dictation | Diktieren |
| browser · take control · hand back | Browser · Steuerung übernehmen · Steuerung zurückgeben |
| report | Bericht |
| follow (a thread) | folgen |
| queue · Read now | Warteschlange · Jetzt lesen |
| not sent yet (on the phone) · Couldn’t be sent | noch nicht gesendet · Konnte nicht gesendet werden |
| reaction | Reaktion |
| hand-over | Übergabe |
| beta | Beta |
| Add · Remove · Delete | Hinzufügen · Entfernen · Löschen |
| Save · Cancel · Done · Close | Speichern · Abbrechen · Fertig · Schließen |
| Edit · Copy · Copied | Bearbeiten · Kopieren · Kopiert |
| Try again · Retry | Erneut versuchen |
| Back · Next · Continue | Zurück · Weiter · Weiter |
| Open · Show · Hide | Öffnen · Anzeigen · Ausblenden |
| Stop · Pause · Resume | Stoppen · Pausieren · Fortsetzen |
| Search | Suchen |
| Restore defaults | Standardwerte wiederherstellen |

A date or a time is never spelled out by hand: `locale()` writes it the German way.

## The French

French said to "vous" (vous, votre, vos), never "tu", as French software is. Plain and short, as
the English is: everyday words, no officialese. Established computer words stay as people say them
(app, bot, chat, prompt, thread, skill, login); otherwise the French word. Titles are written as
sentences ("Nouveau message"). Buttons and menu items are an infinitive ("Enregistrer", "Supprimer
le bot"), not an order. Quotes are « » with a no-break space inside (« comme ceci »), and a
no-break space (U+00A0) goes before : ; ! ? and », so they never start a line. "…" stays one
character. Where French runs much longer than the English, on a button or a short label, take the
shorter of two good words.

The words it keeps to:

| English | French |
| --- | --- |
| bot | bot (bots), le bot |
| superpower | superpouvoir (superpouvoirs) |
| automation | automatisation |
| a run (of an automation) | exécution |
| watch (an automation that watches) | surveiller |
| schedule | planifier |
| conversation · chat · message | conversation · chat · message |
| subagent | sous-agent |
| workspace · files · memory · notes | espace de travail · fichiers · mémoire · notes |
| instructions | instructions |
| master prompt | prompt principal |
| Settings | Réglages |
| Appearance · Theme | Apparence · Thème |
| System · Light · Dark | Système · Clair · Sombre |
| computer · this computer | ordinateur · cet ordinateur |
| phone | téléphone (or "iPhone" where the English says it) |
| device · pair | appareil · associer |
| environment | environnement |
| provider · model · engine | fournisseur · modèle · moteur |
| sign in · sign out · signed in | se connecter · se déconnecter · connecté |
| activate · active | activer · actif |
| approve · approval | approuver · approbation |
| Needs you · Read this · New (marks on a bot) | Besoin de vous · À lire · Nouveau |
| hidden (bots) | masqués |
| channel · person · people · owner | canal · personne · personnes · propriétaire |
| secret · vault · login (a saved one) | secret · coffre-fort · identifiant |
| update (of the app) | mise à jour |
| proactive updates | messages proactifs |
| usage · plan limits | utilisation · limites du forfait |
| Stats · Team View | Statistiques · Équipe |
| voice · call | voix · appel (to call: appeler) |
| dictation | dictée |
| browser · take control · hand back | navigateur · prendre le contrôle · rendre le contrôle |
| report | rapport |
| follow (a thread) | suivre |
| queue · Read now | file d’attente · Lire maintenant |
| not sent yet (on the phone) · Couldn’t be sent | pas encore envoyé · Envoi impossible |
| reaction | réaction |
| hand-over | passation |
| beta | bêta |
| Add · Remove · Delete | Ajouter · Retirer · Supprimer |
| Save · Cancel · Done · Close | Enregistrer · Annuler · Terminé · Fermer |
| Edit · Copy · Copied · Undo | Modifier · Copier · Copié · Défaire |
| Try again · Retry | Réessayer |
| Back · Next · Continue | Retour · Suivant · Continuer |
| Open · Show · Hide | Ouvrir · Afficher · Masquer |
| Stop · Pause · Resume | Arrêter · Mettre en pause · Reprendre |
| Search | Rechercher |
| Restore defaults | Rétablir les valeurs par défaut |
| upload (a file, a video) · uploaded | envoyer · mis en ligne |
| YouTube channel | chaîne (an OpenKumi channel is a canal) |
| calendar (Google's, Apple's) | agenda |
| id | ID (identifiant is a saved login) |

A date or a time is never spelled out by hand: `locale()` writes it the French way.

## The Portuguese

Brazilian Portuguese, said to "você", never "tu" or "o senhor". Phones set to Portugal's Portuguese
get it too; it is named "Português (Brasil)" in the language list so nobody is surprised. Plain and
short, as the English is: everyday words, the way Brazilian apps talk. Established computer words
stay as people say them (app, bot, chat, prompt, login, thread, skill); otherwise the Portuguese
word. Titles are written as sentences ("Nova mensagem"). Buttons and menu items are an infinitive
("Salvar", "Excluir bot"). Quotes are “ ” as in the English, and "…" stays one character.

The words it keeps to:

| English | Portuguese |
| --- | --- |
| bot | bot (bots), o bot |
| superpower | superpoder (superpoderes) |
| automation | automação |
| a run (of an automation) | execução |
| watch (an automation that watches) | monitorar |
| schedule | agendar |
| conversation · chat · message | conversa · chat · mensagem |
| subagent | subagente |
| workspace · files · memory · notes | espaço de trabalho · arquivos · memória · notas |
| instructions | instruções |
| master prompt | prompt principal |
| Settings | Ajustes |
| Appearance · Theme | Aparência · Tema |
| System · Light · Dark | Sistema · Claro · Escuro |
| computer · this computer | computador · este computador |
| phone | celular (or "iPhone" where the English says it) |
| device · pair | dispositivo · parear |
| environment | ambiente |
| provider · model · engine | provedor · modelo · motor |
| sign in · sign out · signed in | entrar · sair · conectado |
| activate · active | ativar · ativo |
| approve · approval | aprovar · aprovação |
| Needs you · Read this · New (marks on a bot) | Precisa de você · Leia isto · Novo |
| hidden (bots) | ocultos |
| channel · person · people · owner | canal · pessoa · pessoas · dono |
| secret · vault · login (a saved one) | segredo · cofre · login |
| update (of the app) | atualização |
| proactive updates | avisos proativos |
| usage · plan limits | uso · limites do plano |
| Stats · Team View | Estatísticas · Equipe |
| voice · call | voz · chamada (to call: ligar) |
| dictation | ditado |
| browser · take control · hand back | navegador · assumir o controle · devolver o controle |
| report | relatório |
| follow (a thread) | acompanhar |
| queue · Read now | fila · Ler agora |
| not sent yet (on the phone) · Couldn’t be sent | ainda não enviada · Não foi possível enviar |
| reaction | reação |
| hand-over | repasse |
| beta | beta |
| Add · Remove · Delete | Adicionar · Remover · Excluir |
| Save · Cancel · Done · Close | Salvar · Cancelar · Concluído · Fechar |
| Edit · Copy · Copied | Editar · Copiar · Copiado |
| Try again · Retry | Tentar novamente |
| Back · Next · Continue | Voltar · Avançar · Continuar |
| Open · Show · Hide | Abrir · Mostrar · Ocultar |
| Stop · Pause · Resume | Parar · Pausar · Retomar |
| Search | Buscar |
| Restore defaults | Restaurar padrões |
| upload (a file, a video) · uploaded | enviar · enviado |
| a bot's look (its mascot) | visual (Appearance is Aparência) |
| run (software on a computer) | rodar (an automation's run is execução) |
| unpair | desparear |
| join (a channel) · posted | participar · publicado |

A date or a time is never spelled out by hand: `locale()` writes it the Brazilian way.
