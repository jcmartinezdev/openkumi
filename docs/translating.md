# Translating OpenKumi

The desktop app and the iPhone app are in English and Spanish. Each is in the language chosen in
Settings › Appearance, or else in the first of the computer's or phone's languages it is written
in, else English. A change of language starts the app again in it.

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

Then add the Spanish, beside the code it is for:

| Text in | Its Spanish in |
| --- | --- |
| apps/web/src | apps/web/src/es/ (a file for each part of the window) |
| apps/mobile | apps/mobile/src/es/ |
| packages/client, packages/shared | packages/client/src/es.ts |
| apps/desktop/src (menus, dialogs) | apps/desktop/src/es.ts |
| a superpower's tagline and what it can do | its superpower.json, under `translations.es` |
| the iPhone's questions for permission (camera, microphone…) | apps/mobile/locales/es.json |
| the car's call screen, drawn in Swift | `said(…)` in apps/mobile/modules/car/apple/Car.swift |

The last two are part of the iPhone app's build: a change to them comes with a new build from
TestFlight, not over the air.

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

`npm test` checks that every text has its Spanish, keeping the same values and tags, and that no
Spanish is left for a text that is gone (`packages/client/test/translations.test.mjs`).

## The website

openkumi.ai is in English and Spanish too, written the same way: English text through `t`, `tx` or
`rich` from `words(lang)` (apps/marketing/src/i18n), English kept in a variable marked with `msg`, and
the Spanish in apps/marketing/src/i18n/es/, a file for each page. A text with a link or a word in
bold in it goes through `rich`, with the tags drawn in the page's template, so the page's own styles
reach them.

The pages in every language are those under apps/marketing/src/pages/[...lang]/: the front page, the
integrations, where your data goes and the open-source page. Each is made once for each language:
the English at its address (/your-data), the Spanish under /es (/es/your-data). `link()` sends a link
to the same page in the reader's language. The rest of the site is in English only, on purpose:
the changelog, the guides, the comparisons, the privacy policy and the imprint, and also each
superpower's README on its page, as in the app. A link to one of those from a Spanish page says that
it is in English where it reads naturally.

The language list in the header shows every language in `LANGUAGES`. A new language there needs its
folder under src/i18n/, its tile colour (`TILE`) and its addresses in the site's check.

`npm run check -w @openkumi/marketing` checks that every text has its translation with the same
values and tags (`node apps/marketing/scripts/translations.mjs` checks only that, without building),
and that each page is there in every language and says where the others are.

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
| queue · Send now | cola · Enviar ya |
| reaction | reacción |
| alpha | alfa |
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
