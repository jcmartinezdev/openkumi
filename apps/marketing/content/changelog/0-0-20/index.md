---
version: 0.0.20
title: OpenKumi now speaks Spanish, and so do your bots
description: >-
  OpenKumi 0.0.20 puts the desktop app and the iPhone app in Spanish, and your bots write to you in the language you read OpenKumi in. On a call the bot now says hi first and hangs up when you say goodbye, Stats opens on a live Team View of you and your bots, and bots can run on a Google plan through Antigravity. It also keeps the card numbers typed into a bot's browser from the bot, and the iPhone app comes through TestFlight this time, as Before you update explains.
seoDescription: OpenKumi 0.0.20 puts the apps in Spanish, has your bots write in your language, and adds calls that say hello and goodbye and a live Team View.
publishedAt: 2026-12-08
intro: >-
  Hola, Kumi here. From today the whole app can be in Spanish, on your computer and on your iPhone, and I write to you in the language you read it in. Pick it in Settings, or let your computer decide. On a call I now say hi first and hang up when you say goodbye, and Stats has a new picture of how we all work together. Also new: I can run on a Google plan, and get a restock ready at the checkout for you to pay.
summary:
  - "**The apps are in Spanish**, and your bots write to you in the language you read OpenKumi in."
  - "**On a call, the bot says hi first** and hangs up when you say goodbye."
  - "**Stats opens on Team View**: a live picture of you and your bots working together."
  - "**Bots can run on a Google plan**, through Antigravity."
  - "**A page watch can fill the cart** and hand you the checkout to pay."
cover: ./spanish.webp
coverAlt: >-
  Kumi's conversation in the desktop app, all in Spanish: the sidebar says Buscar, Canales and Te necesita beside Inbox, and the message box Escribe a Kumi. Asked "¿Qué tiempo hará en Lisboa el fin de semana?", Kumi looked at ipma.pt and says Saturday is 19° and sunny, with a little rain on Sunday afternoon. Asked "¿Qué tengo mañana?", it lists the design review with Sam at 10:00, lunch with Ana at 13:30 and Leo's swimming lesson at 18:00, and offers to find an appointment to renew the passport before the Lisbon trip.
features:
  - id: spanish
    title: The apps are in Spanish, and your bots write to you in your language
    short: Spanish
    on: [bots, computer, iphone]
    prs: [145, 153]
    docs: /settings/#language
    docsLabel: Language in the docs
  - id: calls
    title: A call starts with a hello and ends with a goodbye
    short: Hello and goodbye on calls
    on: [bots, computer, iphone, car]
    prs: [149, 148]
    docs: /calls/#hello-and-goodbye
    docsLabel: Hello and goodbye, in the docs
  - id: team-view
    title: See how you and your bots work together
    short: Team View
    on: [computer, iphone]
    prs: [152]
    docs: /using/team-view/
    docsLabel: Team View in the docs
  - id: antigravity
    title: Run bots on a Google plan, through Antigravity
    short: Antigravity
    on: [bots, computer, iphone]
    prs: [146]
    docs: /setup/providers/#setting-one-up
    docsLabel: Setting up Antigravity, in the docs
  - id: watch-cart
    title: A page watch gets it ready, and you pay
    short: Watch fills the cart
    on: [bots]
    prs: [144]
    docs: /automations/#a-watch
    docsLabel: Watches in the docs
  - id: loose-ends
    title: Proactive updates follow up on what was left open
    short: Loose ends
    on: [bots]
    prs: [151]
    docs: /proactive-updates/#what-a-look-is
    docsLabel: What a look is, in the docs
  - id: select
    title: On the iPhone, select any part of a message
    short: Select text on iPhone
    on: [iphone]
    prs: [147]
    docs: /using/conversation/#what-a-reply-can-hold
    docsLabel: Copying from a conversation, in the docs
data: Your data stays as it is. Updating from 0.0.19 needs no step of its own.
---

::::feature{id="spanish"}

OpenKumi only spoke English. Now the desktop app and the iPhone app are in Spanish too, all of them: the window and its menus, the settings, the catalog of superpowers, the cards in a conversation, the call's screen. Each app follows the language of the computer or the phone it is on, or the one you pick in **Settings → Appearance → Language**.

Your bots follow you. The language you read OpenKumi in is told to every bot, so they write to you in it, in their conversations, in proactive updates and on calls, unless you write to them in another language: then they answer in yours. A new bot's instructions start in it, and so do the automations the app sets up for new mail and new YouTube comments.

![Settings in Spanish: Esta app › Apariencia, with Idioma set to Español, then Tema and Conversación. Down the left, Alex's pages as Perfil y dispositivos, Proveedores, Superpoderes, Prompt principal and the others.](./spanish-settings.webp "Settings → Appearance → Language, in Spanish.")

:::phones[On the iPhone: Kumi's conversation in Spanish, and the language under Settings → Appearance.]
![Kumi's conversation on the iPhone in Spanish: the weather in Lisbon, the table of tomorrow's plans, Copiar and Reaccionar under each reply, and Escribe a Kumi in the message box.](./spanish-iphone.webp)
![Apariencia on the iPhone: Tema, then Idioma with Teléfono (English), English and Español, Español picked, and under it: Teléfono sigue el idioma del iPhone. La app se vuelve a abrir en el que elijas.](./spanish-settings-iphone.webp)
:::

The website has its main pages in Spanish as well, at [openkumi.ai/es](https://openkumi.ai/es): the front page, the integrations, where your data goes and what open source means for you, with a language list in the header.

:::try
Open **Settings → Appearance** and pick **Español** under **Language**. The window loads again in Spanish. Then:

> ¿Qué tengo mañana?
:::

:::know
- English and Spanish so far. The Spanish is neutral, and says "tú".
- Still in English: skills, most of what a bot is told, some messages OpenKumi writes itself, the superpowers' READMEs and the docs. On the website, the changelog, the guides and the comparisons stay in English.
- A language picked while the computer that runs your bots can't be reached changes the app, but your bots aren't told later. Once that computer answers, pick another language and then yours again: picking the one already chosen does nothing.
- On the iPhone, Spanish comes with the new TestFlight build.
:::

::::

::::feature{id="calls"}

Until now a call began in silence after the ring, until you spoke first, and ended with nothing to say it was over. Now the bot speaks first: as soon as you can hear it, it says hi and asks a short question to get going. Say goodbye, or ask it to hang up, and it says goodbye and hangs up itself, once it has finished speaking. Whoever ends the call, a short sound says it is over: two notes going down, on the computer, on the iPhone and through the car.

Something asked along with the goodbye still reaches the bot. "Remind me at five. Thanks, bye!" ends the call, and the bot still sets the reminder.

In the car, the call's screen now looks like a call on an iPhone: the hang-up button is red with a white handset, the microphone button turns white while you are muted, and the bot is about a third taller.

:::try
Press the phone button at the top of a bot's conversation, and wait: the bot says hi. When you are done:

> Thanks, bye!
:::

:::know
- Calls need Codex on a ChatGPT plan.
- The bot knows a goodbye in English and Spanish, and the common ones in a few more languages. In any other, hang up yourself.
- The hello and the goodbye come with OpenKumi on your computer, and work with the iPhone app you have: there the bot says hi a moment after the call is answered. The sound on the iPhone and the new car screen come with the new TestFlight build.
- It hasn't been tried on a real iPhone or in a real car yet, only in the simulator and from the desktop app.
:::

::::

::::feature{id="team-view"}

Usage is now **Stats**, and it opens on **Team View**: your main assistant in the middle with you under it, your other bots around you, and a line between any two of you who wrote to each other, thicker the more you did. It is live. Envelopes travel along the lines about as often as those two really write, a clock pops up over a bot when one of its automations runs, a small copy of a bot goes round it when it sends out a subagent, a question mark flies to you when a bot asks you something, and a handset rings on a call. **Replay** tells the whole stretch from its start, a few seconds for each day.

![Team View over the last 30 days: Kumi in the middle with You under it, and Researcher, Inbox, Travel and Chef around them, each with a count, and lines between those who wrote to each other, the one between Kumi and Inbox the thickest. Across the top: From you, Between bots, Asks you, Call, Automation, Subagent and Share; at the foot, Replay and the speeds 1×, 2× and 4×.](./team-view.webp "A month of a team: Inbox and Kumi write to each other the most.")

Point at a bot (tap it on the iPhone) to see what it did and the superpowers it uses most. Over the picture are the totals, and under it a few fun facts: best friends, your go-to bot, the hardest-working automation. **Share** makes a picture of your team to save or post, with or without the bots' names. Usage is the other side of Stats, as it was.

:::try
Press the chart at the foot of the sidebar. On the iPhone, open **Settings → Stats**.
:::

:::know
- Only who, when and how much is read, never what anyone wrote, and nothing is counted or kept for it in between.
- Not on the picture yet: channels, approval cards, proactive updates and webhooks.
- On the iPhone, Stats comes with the new TestFlight build.
:::

::::

::::feature{id="antigravity"}

Bots couldn't run on a Google plan. Google moved free accounts and its Google AI Pro and Ultra plans from Gemini CLI to its Antigravity CLI, so OpenKumi now runs bots through that, as an engine beside Codex, Claude Code and Grok. Sign in to Antigravity once in a terminal, and **Settings → Providers** shows it. A bot on it has its own tools, model and thinking, as on any engine, and what it uses counts against your Google plan. On Pro and Ultra the models include Claude's as well as Gemini.

:::try
Install the [Antigravity CLI](https://antigravity.google/download), run `agy` in a terminal and sign in with your Google account. Then press **Check again** in **Settings → Providers**, and pick one of its models with the model button under a bot's message box.
:::

:::know
- So far it was tried against a stand-in for Antigravity, not a real signed-in account.
- What your own Antigravity settings let run without asking (commands, changes to files, your other MCP servers) OpenKumi doesn't stop, and your `~/.gemini/GEMINI.md` is still read.
- Antigravity keeps its own instructions: a bot's are added to them.
- There is no sign-in inside OpenKumi yet. Signed out, a bot says to run `agy` in a terminal.
:::

::::

::::feature{id="watch-cart"}

A page watch told you when a sold-out thing was back, and by the time you got there it was often gone again. Now it can get it ready. When your size is back, the bot puts exactly what you asked for in the cart in its own browser, goes to the checkout and stops there, with nothing filled in. Then it asks you to take over: it is marked **Needs you**, its browser comes up over the conversation, and the computer shows a notification. You pay and hand back, and the bot says whether the order went through and stops the watch. It never pays, places an order or sends anything itself.

![Kumi marked Needs you in the sidebar, ringed. In the conversation, the watch's run says Ready to pay: one pair of Trail Runner 2 in EU 42. Kumi's browser floats over it at the shop's checkout, with Kumi needs you: Pay for the Trail Runner 2, size EU 42 (€129), and Take control, ringed.](./watch-needs-you.webp "At the checkout, the bot hands its browser to you.")

The new guide, [Get it when it's back](https://openkumi.ai/guides/get-it-when-its-back), goes through it from start to finish.

:::try
Give a bot **Watch a page** in its settings, under **Superpowers**. Then:

> Watch this page: https://… When the Trail Runner 2 is back in EU 42, put one pair in your cart and get it ready for me to pay. Don't spend more than €140.
:::

:::know
- That the bot doesn't pay is a rule it is given, not a lock. Type your card each time, and don't save one in the bot's browser.
- The notification reaches a computer with OpenKumi open, not the iPhone yet.
- On **Not now**, or after 25 minutes, the bot says the item waits in its browser's cart. Shops seldom hold one for long.
- For tickets, use the seller's own alert. Big ticket sellers put sales behind queues and CAPTCHAs, and many forbid buying with a bot.
:::

::::

::::feature{id="loose-ends"}

Proactive updates often went over what was already taken care of. Ask a bot to remind you of something, it puts it in your to-do list, and the next day an update reminded you a second time. Now a look also sees what the bot did in its apps: a to-do or an event it added, a message to another bot, an automation it set up. What went there is left to it.

And what updates are for beyond reminders, they now come back to: a choice or a plan you left without an answer, "I'll think about it", a question or an offer of the bot's you never answered. Two to four days on, or before its date, the bot asks once, with one next step to say yes to:

> On Thursday you asked about the Model Y, and we left it there. Want me to pull prices and lease offers?

:::know
- A look sees what the bot did in its apps from the conversation, with the start of what the app answered. It never looks in your apps itself.
- An offer the bot made unasked and you let go by is dropped, not asked about again.
:::

::::

::::feature{id="select"}

On the iPhone, a message could only be copied whole. Now any part of one can be selected where it is, as in any other iPhone app: touch and hold a word, drag the handles, then **Copy**, **Copy as Markdown**, **Look Up**, **Translate** or **Share**. It works in a bot's replies, code included, in your own messages, in channel posts and in the lines of a call. Holding a link gives **Open link** and **Copy link**.

:::phones[A word picked out of a reply, with Copy, Copy as Markdown and Look Up.]
![Travel's conversation on the iPhone: its plan for Saturday in Porto as a numbered list. The word francesinha in "Lunch at Cantina 32: the francesinha is worth it" is selected, with a handle at each end, and over it a menu: Copy, Copy as Markdown, Look Up and an arrow for more.](./select-iphone.webp)
:::

:::know
- A table is copied whole, not a cell at a time.
- It comes with the new TestFlight build.
:::

::::

## Fixes

- **Card numbers in a bot's browser.** When you handed a bot's browser back with a card still typed into a checkout, the bot read its number, security code and expiry date, as it reads anything typed on a page but passwords. They now show to it as "(filled in)". A script the bot runs on the page can still read them. (#144)
- **Proactive updates.** A look that closed something and wrote to you about it in the same answer could keep a blank copy of it open for good, and an empty note from the model wiped the one kept. And when several things came due at once, those not written about lost their time; they now come up the next morning. (#151)
- **Model pickers.** Every provider was on, also ones not installed, so pickers offered models that couldn't run. Now a provider is on only when it was found and is ready, and you haven't switched it off. One that isn't says why in **Settings → Providers**, and comes on by itself once found. (#146)

:::before[If your computer or iPhone is in Spanish, or you use the iPhone app]
- **If your computer or iPhone is set to Spanish**, the app opens in Spanish after the update, and your bots start writing to you in Spanish. A bot whose instructions are still the ones OpenKumi wrote for it gets them in Spanish too. To stay in English, pick **English** under **Settings → Appearance → Language**.
- **On the iPhone**, this version changes the app itself, for Spanish, selecting text, the sound at the end of a call and the car's screen. So it comes as a new build in TestFlight's public beta once Apple's beta review passes it, instead of an update over the air. Until you install it, the app you have keeps working with 0.0.20 on your computer, in English and with Usage where Stats will be.
:::

## Also in this release

- **Website.** A page on what it means that OpenKumi is open source, at [openkumi.ai/open-source](https://openkumi.ai/open-source), with what the MIT License lets you do at home, at work and in a product of your own (#143). The footer links to OpenKumi on YouTube, X and LinkedIn (#150). The 0.0.19 article no longer says OpenKumi can be installed with Homebrew, which isn't set up (#142).
- **Working on OpenKumi.** `docs/translating.md` says how to add text in both languages (#145). `npm run eval:proactive` tries proactive updates on a real model, by hand (#151). `docs/development.md` lists what a build of your own still takes from OpenKumi (#143). A release puts its iPhone build in the public beta from the build's side, which Apple accepts (#142).
