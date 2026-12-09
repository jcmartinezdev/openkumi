---
version: 0.0.22
title: OpenKumi now speaks French and Portuguese
description: >-
  OpenKumi 0.0.22 puts the desktop app and the iPhone app in French and Brazilian Portuguese, and your bots write to you in them when that is your language. On the iPhone, the app now opens on Today: the bots that wait for you first, with the button for a yes on their card, then what runs next and the last thing each bot told you. A bot's conversation has the bot at the top, with its card a tap away, and the phone can now update the computer that runs your bots. A call from the car now ends at once when you press End, and the iPhone app comes through TestFlight this time, as Before you update explains.
seoDescription: OpenKumi 0.0.22 puts the apps in French and Portuguese, opens the iPhone app on what waits for you, and updates your server from the phone.
publishedAt: 2026-12-09
intro: >-
  Bonjour, olá, Kumi here. The app now speaks French and Brazilian Portuguese, and so do I, if that is your language. On the iPhone you'll first see what waits for you: the bots that need you on top, a yes a tap away, then what runs next and what each of us said last. Tap one of us at the top of a conversation to see our card. And when a new OpenKumi is out, you can now update the computer we run on from your phone.
summary:
  - "**The apps are in French and Portuguese**, and your bots write to you in them when that is your language."
  - "**The iPhone opens on Today**: the bots that wait for you first, then what runs next and each bot's last line."
  - "**The bot sits at the top of its conversation** on the iPhone, with its card a tap away."
  - "**Update the computer that runs your bots from the iPhone**, when a new OpenKumi is out."
  - "**End ends a call from the car at once**, with the phone locked too."
cover: ./french.webp
coverAlt: >-
  Kumi's conversation in the desktop app, all in French: the sidebar says Rechercher, Canaux and Besoin de vous beside Inbox and Travel, and the message box Écrire à Kumi. Asked "Quel temps fera-t-il ce week-end à Lisbonne ?", Kumi says Saturday is sunny at 19 °C, with rain on Sunday afternoon. Asked "Qu'est-ce que j'ai demain ?", it lists three appointments in a table, Heure, Quoi and Où, and offers to find an appointment for the new passport in the free late afternoon.
features:
  - id: languages
    title: The apps are in French and Portuguese, and your bots write to you in them
    short: French and Portuguese
    on: [bots, computer, iphone]
    prs: [163]
    docs: /settings/#language
    docsLabel: Language in the docs
  - id: today
    title: The iPhone app opens on what waits for you
    short: Today on the iPhone
    on: [iphone]
    prs: [159]
    docs: /environments/#on-an-iphone
    docsLabel: The iPhone app in the docs
  - id: bot-card
    title: On the iPhone, the bot sits at the top of its conversation
    short: The bot's card
    on: [iphone]
    prs: [160]
    docs: /using/conversation/#starting-fresh-and-earlier-conversations
    docsLabel: The bot's card, in the docs
  - id: server-update
    title: Update the computer that runs your bots from the iPhone
    short: Update from the iPhone
    on: [iphone, server]
    prs: [162]
    docs: /environments/#on-an-iphone
    docsLabel: Updating from the iPhone, in the docs
data: Your data stays as it is. Updating from 0.0.21 needs no step of its own.
---

::::feature{id="languages"}

OpenKumi spoke English, Spanish and German. Now the desktop app and the iPhone app are in French and Brazilian Portuguese too: the window and its menus, the settings, the superpowers' catalog, the cards in a conversation and the call's screen, in the car as well. Each app follows the language of the computer or the phone it is on, or the one you pick in **Settings → Appearance → Language**. The French says "vous", and the Portuguese "você". A computer or phone set to Portugal's Portuguese gets the Brazilian one.

Your bots follow you. Read OpenKumi in French or Portuguese, and every bot is told so, and writes to you in it, in its conversations, in proactive updates and on calls, unless you write to it in another language. A new bot's instructions start in it, an automation that only tells you news knows that "Rien à signaler" and "Nada a relatar" mean there is none, and on a call "Au revoir" or "Tchau" ends it.

![Kumi's conversation in the desktop app in French: the sidebar says Rechercher, Canaux and Besoin de vous, and the message box Écrire à Kumi. Asked about the weekend's weather in Lisbon, Kumi says Saturday is sunny at 19 °C with rain on Sunday afternoon. Asked "Qu'est-ce que j'ai demain ?", it lists a team meeting at 9 h 30, lunch with Ana at 13 h and the dentist at 16 h 30 in a table, and offers to find an appointment for the new passport.](./french.webp "The desktop app, and Kumi, in French.")

:::phones[On the iPhone: Kumi's conversation in Portuguese, and the languages under Settings → Appearance, now a list.]
![Kumi's conversation on the iPhone in Portuguese: asked "Como vai estar o tempo no fim de semana em Lisboa?", Kumi says Saturday is sunny at 19 °C with rain on Sunday afternoon. Asked "O que eu tenho amanhã?", it lists three appointments in a table, Hora, O quê and Onde. Copiar and Reagir under each reply, and Mensagem para Kumi in the message box.](./portuguese-iphone.webp)
![Aparência on the iPhone in Portuguese: Fonte, Tamanho do texto das mensagens and Mascotes se mexem, then Idioma as a list, Celular (English), English, Español, Deutsch, Français and Português (Brasil), with a tick beside Português (Brasil).](./language-iphone.webp)
:::

The website has its main pages in both as well, at [openkumi.ai/fr](https://openkumi.ai/fr) and [openkumi.ai/pt](https://openkumi.ai/pt), and both are in the language list in the header.

:::try
Open **Settings → Appearance** and pick **Français** or **Português (Brasil)** under **Language**. The window loads again in it. Then:

> Qu’est-ce que j’ai demain ?
:::

:::know
- Still in English: skills, most of what a bot is told, some messages OpenKumi writes itself, the superpowers' READMEs and the docs. On the website, the changelog, the guides and the comparisons stay in English.
- "À demain", "Até amanhã", "Bonsoir" and "Boa noite" alone don't end a call, since they are as often said in passing. Said with a real goodbye, they do.
- If you said yes to sending usage reports, they now say which language the app is in, which language your computer or phone is set to, and which language your bots write in, so we can see which languages to add next. The words you write are never in them.
- On the iPhone, French and Portuguese come with the new TestFlight build.
:::

::::

::::feature{id="today"}

The iPhone app opened on a list of your bots' names, with a time beside each. It said who was there, not what there was to do. Now it opens on **Today**: a greeting and the day, then the bots that wait for you, on top. One or two get a card each, with why in the bot's own words; three or more fold into one card, a line each, the ones that need you first.

When a bot waits for your yes to something, such as a mail it wants to send, its card has the button for it: **Send** sends it from there, and **Look first** opens the conversation, where the whole mail is.

:::phones[Today, the iPhone app's first screen: two bots wait for you, and what runs next is under them.]
![Today on the iPhone: Wednesday 9 December and Good afternoon, Alex at the top. Under it two cards marked Needs you: Inbox asks "When can the engineer come to fix the boiler?", and Travel asks "Send this mail to Hotel Bairro Alto?" with Send and Look first. Then Up next, with Check my flight at 18:00 and What's new in OpenKumi at 22:59, and Your bots: Kumi, Researcher, Inbox, Chef and Travel, each with the first line of the last thing it said, an amber dot beside Inbox and Travel and a blue one beside Chef.](./today-iphone.webp)
:::

Under them, **Up next** has the automations that are running or run next, a tile each, and **All automations**. Then your bots, each with the first line of the last thing it told you, and a dot before the time: amber when it needs you, blue for something to read, red when its last run failed. A bot at work says so under its name. **Hidden** bots are now at the end of the list, and a hidden bot that waits for you shows on top with the others.

:::try
Ask a bot with iCloud Mail or Gmail, whose **Sending** is set to **Ask me each time**, to write a mail for you, then go back to the first screen: its card is on top, with **Send**.
:::

:::know
- The line under each bot comes from the computer that runs your bots, once it runs 0.0.22. Until then the list shows names only, as before.
- The greeting uses the first word of **Your name**, in the iPhone's **Settings**, and no name while that is only your account's name.
- With three or more waiting, the buttons are in each conversation, not on the shared card.
- It comes with the new TestFlight build.
:::

::::

::::feature{id="bot-card"}

A bot's conversation on the iPhone had a back button, the bot's name and three buttons in its top bar. With a long name, that didn't fit: iOS cut the name to a few letters and folded the other buttons into a menu of its own. Now the bot sits at the top of its conversation, as the person you write to does in Messages: its head in the middle of the bar, its whole name under it, and one button on each side, back and call. While it works, the head bobs and has a typing bubble beside it.

A tap on the head or the name opens the bot's card: whether it is ready or at work, its model, **Call**, **Browser**, **Start fresh** and **Settings**, and the way to its superpowers, automations, workspace and voice. **Start fresh** used to be in the **⋯** menu, and now asks first.

:::phones[On the iPhone: Kumi at the top of its conversation while it works, and its card.]
![Kumi's conversation on the iPhone: Kumi's head in the middle of the top bar with a typing bubble beside it, its name in a small pill under it, back on the left and call on the right. Below, Travel's answer about two hotels passed on by Kumi, then "Sort the photos from the Lisbon trip into a folder for each day." and Kumi at work.](./bot-top-iphone.webp)
![Kumi's card over its conversation on the iPhone: Kumi's head, its name, Ready and Claude Opus 5.5, four tiles, Call, Browser, Start fresh and Settings, and rows for Superpowers (1), Automations (2), Workspace and Voice.](./bot-card-iphone.webp)
:::

:::try
Open a bot's conversation on the iPhone and tap its head at the top.
:::

:::know
- Subagents, channels and an automation's runs keep their title beside the back button.
- It comes with the new TestFlight build.
:::

::::

::::feature{id="server-update"}

The desktop app could ask the computer that runs your bots to update itself, but the iPhone couldn't. Away from home, with your bots on a Mac mini, a new OpenKumi had to wait until you were back at a keyboard. Now, when a newer version is out, the server's row at the top of the iPhone's **Settings** is marked **Update**, and its page and **About** have **Update to** the new version.

:::phones[On the iPhone: the server's row in Settings marked Update, and its page with Update to the new version.]
![Settings on the iPhone: at the top, Alex on Mac mini, Connected, OpenKumi 0.0.22, with a blue Update mark. Under it This phone, with Appearance and Your name, and the list of bots.](./settings-update-iphone.webp)
![The server's page on the iPhone, Alex on Mac mini: its name and connection, then Updates: OpenKumi 0.0.22, "OpenKumi 0.0.23 is out.", Update to 0.0.23, and "It is part of the desktop app on that computer. Updating it has that app restart into the new version once no bot there is working."](./server-update-iphone.webp)
:::

The computer then fetches it and starts it once its bots are done, as it does when asked from the desktop app. While it waits, **Start it now** starts it at once, and while it restarts the phone says so and connects again by itself. A phone paired with a server too old for it has **Update** with the server's name on its first screen, instead of telling you to go and update it on that computer.

:::try
When the next OpenKumi is out, open **Settings** on the iPhone, tap the computer at the top, and press **Update to** the new version.
:::

:::know
- It updates the one computer the phone is paired with, when that computer can update itself: a server installed on its own, or the desktop app as installed from openkumi.ai.
- It comes with the new TestFlight build.
:::

::::

## Fixes

- **Calls from the car.** With the phone locked, a call could ring without connecting, **End** did nothing however often it was pressed, and the X in the corner closed the call's screen while it went on ringing. Now **End** ends the call at once, whatever stage it is at, the ringing stops and your bots are back; the X is gone; and a call that doesn't connect ends by itself, after 35 seconds without an answer from your computer. The app's timers stood still while the phone was locked and the app was on the car's screen, which very likely kept the call from connecting; they run now. It comes with the new TestFlight build, and hasn't been tried in a car yet. (#161)
- **Updates during a call.** A new version could start in the middle of a call, and cut it off. An open call now holds an update back, as a bot at work does. (#162)
- **Blank menu rows on the iPhone.** When iOS folded the buttons of a top bar into its own menu, the menu's rows had no words. Every button has one now. (#160)

:::before[If your computer or iPhone is in French or Portuguese, the app switches to it, and the iPhone app comes through TestFlight]
- **If your computer or iPhone is set to French or Portuguese**, the app opens in it after the update. Your bots go on writing to you in the language they were told before, English, until you pick **Français** or **Português (Brasil)** under **Settings → Appearance → Language**: then they write to you in it, and a bot whose instructions are still the ones OpenKumi wrote for it gets them in that language too. To keep the app in English, pick **English** there.
- **On the iPhone**, this version changes the app itself, for French, Portuguese and the car. So it comes as a new build in TestFlight's public beta once Apple's beta review passes it, instead of an update over the air. Until you install it, the app you have keeps working with 0.0.22 on your computer, without Today, the bot's card and the update from the phone.
:::

## Also in this release

- **Working on OpenKumi.** `docs/translating.md` has the French and Portuguese word lists and style, and the tests of the translations check all five languages (#163).
