---
version: 0.0.21
title: Dress OpenKumi in your own colours
description: >-
  OpenKumi 0.0.21 lets you dress the desktop app and the iPhone app in a colour theme: eight built in, your own, or one your main assistant picks from a few words, with each bot's conversation in its own colour if you like. The apps and the website are now in German too, and your bots write to you in German when that is your language. And each computer that runs your bots can now open OpenKumi when you log in, so the bots keep working after a restart. The iPhone app comes through TestFlight this time, and each computer asks about opening at login once, as Before you update explains.
seoDescription: OpenKumi 0.0.21 adds colour themes, your own themes and bots in their own colour, puts the apps in German, and opens at login.
publishedAt: 2026-12-09
intro: >-
  Hi, Kumi here. OpenKumi doesn't have to be grey any more: pick a colour for the whole app, make one of your own, or tell me what you'd like and I'll pick it. Each of us bots can wear our own colour too. The app also speaks German now, and so do I, if you'd like. And on the computer we run on, OpenKumi can open when you log in, so a restart no longer stops us until you notice.
summary:
  - "**Colour themes**: eight built in, your own, or one Kumi picks from a few words."
  - "**Bots in their own colour**, a font for messages, and mascots that keep still if you like."
  - "**The apps are in German**, and your bots write to you in German when that is your language."
  - "**OpenKumi opens at login**, on each computer you choose, so your bots carry on after a restart."
cover: ./themes.webp
coverAlt: >-
  Kumi's conversation in the desktop app, dressed in the Berry theme: the sidebar and the page are tinted pink, and Alex's question, "What is on the front page of Hacker News? Show me the five most discussed as a table.", sits in a pink bubble. Kumi answers with a table of five stories with their points and comments, and the send button in the message box is pink too.
features:
  - id: themes
    title: Dress the app in a colour, or in your own
    short: Colour themes
    on: [computer, iphone]
    prs: [155]
    docs: /settings/#themes
    docsLabel: Themes in the docs
  - id: german
    title: The apps are in German, and your bots write to you in German
    short: German
    on: [bots, computer, iphone]
    prs: [156]
    docs: /settings/#language
    docsLabel: Language in the docs
  - id: login
    title: OpenKumi opens when you log in, so your bots carry on after a restart
    short: Open at login
    on: [computer]
    prs: [157]
    docs: /environments/#environments
    docsLabel: Open at login, in the docs
data: Your data stays as it is. Updating from 0.0.20 needs no step of its own.
---

::::feature{id="themes"}

OpenKumi came in grey and white, and nothing else. Now **Settings → Appearance → Theme** dresses it in a colour. OpenKumi's own greys are still the first theme; the other eight are named after the mascots' colours: Berry, Tangerine, Lemon, Mint, Sky, Grape, Cocoa and Slate. A theme leans the greys a little towards its colour and puts the colour on buttons, switches and what is picked, in light and in dark. Each computer and each phone wears its own pick, as each keeps its own light or dark.

![Settings → Appearance in the Berry theme: Light or dark as three little windows, System picked, and under Theme nine tiles, each a jelly on light and on dark: OpenKumi, Berry (ticked), Tangerine, Lemon, Mint, Sky, Grape, Cocoa and Slate. Under them, Bots in their own colour, switched off, and New theme at the top right.](./themes-settings.webp "Settings → Appearance → Theme.")

**New theme** makes one of your own: one of the mascots' colours or any other, how much of it the backgrounds take (**Plain**, **A touch of colour** or **More colour**), and whether buttons are **In the colour** or **Black and white**, with a light and a dark preview beside it. Or write a few words, like "a calm forest at dusk", and press **Ask Kumi**: your main assistant picks a name, a colour and a background for you to keep or change. Your themes are kept on the computer that runs your bots, so your other computers and your phone offer them too.

![The New theme window: "A calm forest at dusk" written beside Kumi, with Ask Kumi. Below, what Kumi picked: the name Forest at dusk, a dark green from Any colour, More colour for the background and In the colour for the buttons, with a light and a dark preview in green, and Add theme.](./themes-new.webp "Kumi picked a forest green for “a calm forest at dusk”.")

The same page has three more things to try:

- **Bots in their own colour** gives each bot's conversation its mascot's colour, for its buttons and your own messages. It is off at first.
- **Font**, for messages: the app's own, **Rounded**, **Serif** or **Mono**. Menus and settings keep the app's font.
- **Mascots move**, switched off, keeps the bots still: no blinking, and no bobbing while they work.

:::phones[On the iPhone: the themes under Settings → Appearance, Forest at dusk from the computer among them, and Travel's conversation in its own colour, in Serif.]
![Appearance on the iPhone in the Berry theme: Light or dark, then the themes as round jellies, Berry picked, and Forest at dusk last, made on the computer. Under them, Bots in their own colour, switched on.](./themes-iphone.webp)
![Travel's conversation on the iPhone with Bots in their own colour on: Alex's message about trains from Lisbon to Porto in a mint bubble, the file name in Travel's answer marked in mint, and messages in a serif font.](./themes-chat-iphone.webp)
:::

:::try
Open **Settings → Appearance** and pick **Berry** under **Theme**. Or press **New theme**, write what you'd like it to be, and press **Ask Kumi**.
:::

:::know
- Themes are made on the computer. The phone wears them, and offers the ones you made, but doesn't make them.
- **Ask Kumi** asks your main assistant's model, so it counts against that plan like any message. When its program isn't connected, the words go to the first one in **Settings → Providers** that is.
- The iPhone has no Rounded font, and offers the phone's own, Serif and Mono.
- On the iPhone, themes come with the new TestFlight build.
:::

::::

::::feature{id="german"}

OpenKumi spoke English and Spanish. Now the desktop app and the iPhone app are in German too: the window and its menus, the settings, the superpowers' catalog, the cards in a conversation and the call's screen, in the car as well. Each app follows the language of the computer or the phone it is on, or the one you pick in **Settings → Appearance → Language**. The German says "du", never "Sie".

Your bots follow you. Read OpenKumi in German, and every bot is told so, and writes to you in German, in its conversations, in proactive updates and on calls, unless you write to it in another language. A new bot's instructions start in German, an automation that only tells you news knows that "Nichts zu berichten" means there is none, and on a call "Tschüss" or "Leg auf" ends it.

![Kumi's conversation in the desktop app in German: the sidebar says Suchen, Braucht dich and Kanäle, and the message box Nachricht an Kumi. Asked "Wie wird das Wetter am Wochenende in Lissabon?", Kumi says Saturday is sunny at 19° with a little rain on Sunday afternoon. Asked "Was steht morgen an?", it lists three appointments in a table, Uhrzeit, Was and Wo, and offers to find an appointment for the new passport in the free afternoon.](./german.webp "The desktop app, and Kumi, in German.")

:::phones[On the iPhone: Kumi's conversation in German, and the language under Settings → Appearance.]
![Kumi's conversation on the iPhone in German: the weather in Lisbon, the table of tomorrow's appointments, Kopieren and Reagieren under each reply, and Nachricht an Kumi in the message box.](./german-iphone.webp)
![Darstellung on the iPhone: Unterhaltung with a sample in German, Schrift, Textgröße der Nachrichten and Maskottchen bewegen sich, then Sprache with Telefon (English), English, Español and Deutsch, Deutsch picked.](./german-settings-iphone.webp)
:::

The website has its main pages in German as well, at [openkumi.ai/de](https://openkumi.ai/de), with DE in the language list in the header.

:::try
Open **Settings → Appearance** and pick **Deutsch** under **Language**. The window loads again in German. Then:

> Was steht morgen an?
:::

:::know
- Still in English: skills, most of what a bot is told, some messages OpenKumi writes itself, the superpowers' READMEs and the docs. On the website, the changelog, the guides and the comparisons stay in English.
- "Bis morgen" alone doesn't end a call, since it is as often the answer to "Bis wann?". Said with a real goodbye, it does.
- On the iPhone, German comes with the new TestFlight build.
:::

::::

::::feature{id="login"}

Your bots only work while OpenKumi is open. After a restart, an update of the computer or a power cut, they stopped until someone opened the app again, which on a Mac mini in a cupboard could be days. Now the welcome asks, on the computer that will run your bots, whether OpenKumi opens when you log in to it, and names that computer. Opened at login, OpenKumi starts with its window put away, and your bots carry on. On a Mac the Dock brings the window back; on Windows and Linux it opens minimised.

![The welcome on a Mac, after Run them on this computer: the three mascots, the computer's name, Alex's Mac mini, and "Keep your crew working after a restart? Your bots run on this computer, and only while OpenKumi is open on it." Under "When you log in to Alex's Mac mini", two choices: Open OpenKumi, which opens with its window put away, and Don't open it.](./login.webp "The welcome asks on the computer that will run your bots.")

Each computer keeps its own answer, and **Settings → Environments** has an **Open at login** switch under this computer and under each other computer that runs your bots, so the Mac mini's can be changed from the laptop. A computer that already ran your bots asks once, the next time OpenKumi opens on it.

![Settings → Environments, This computer: Local environment, switched on and Showing now, and under it Open at login, switched on: When you log in to Alex's Mac mini, OpenKumi opens with its window put away, and your bots carry on.](./login-switch.webp "Open at login, under this computer in Settings → Environments.")

:::try
Open **Settings → Environments** and switch on **Open at login** under this computer.
:::

:::know
- A Mac that doesn't log in by itself after a restart opens OpenKumi only once someone logs in, and the switch says so. With FileVault on, a Mac never logs in by itself.
- Another computer's switch can be changed from here once that computer runs 0.0.21. Until then it says to update it.
- A server installed on its own as a service starts at login already, and shows **Always**.
- So far it was tried with a stand-in for the computer's login items, not at a real login.
:::

::::

:::before[If your computer or iPhone is in German, each computer asks about opening at login, and the iPhone app comes through TestFlight]
- **If your computer or iPhone is set to German**, the app opens in German after the update. Your bots go on writing to you in the language they were told before, English, until you pick **Deutsch** under **Settings → Appearance → Language**: then they write to you in German, and a bot whose instructions are still the ones OpenKumi wrote for it gets them in German too. To keep the app in English, pick **English** there.
- **Each computer that runs your bots asks once**, the next time OpenKumi opens on it, whether it should open when you log in there. Closing the question counts as no, and **Settings → Environments** changes it later.
- **On the iPhone**, this version changes the app itself, for German. So it comes as a new build in TestFlight's public beta once Apple's beta review passes it, instead of an update over the air. Until you install it, the app you have keeps working with 0.0.21 on your computer, without themes and German.
:::

## Also in this release

- **Working on OpenKumi.** `docs/translating.md` has the German word list and style, and a list of what adding another language takes. The tests of the translations now check every language (#156).
