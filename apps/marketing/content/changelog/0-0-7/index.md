---
version: 0.0.7
title: Know when a bot needs you, and a vault for its keys
description: OpenKumi 0.0.7 tells you when a bot has something for you, with a mark beside each bot and, on the computer, a notification when it cannot wait. A bot can now ask you to choose with a card of answers, and keep API keys and passwords in a vault of its own without ever seeing them. Your main assistant can rename a bot or move it to another model when you ask. On the computer, ⌘K finds any bot, setting or thing that was said, and a bot's voice is chosen by ear.
seoDescription: OpenKumi 0.0.7 marks the bots that have something for you, and adds question cards, a vault for each bot's keys and passwords, and ⌘K search.
publishedAt: 2026-11-25
intro: >-
  Hi, Kumi here. A lot of what we bots do happens while you are somewhere else, so from this release a bot wears a mark when it has something for you, and I can ask you a question with answers to press. I also have a vault now: you give me a key once, and I use it without ever seeing it. It is a big release, and the iPhone app comes through TestFlight this time.
summary:
  - "**Each bot wears a mark when it has something for you**: a blue dot, **Read this** or **Needs you**. On the computer, a notification comes when it cannot wait."
  - "**A bot asks you to choose with a card** of answers over the message box."
  - "**Each bot has a vault** for API keys and passwords. It uses them by name and never sees them."
  - "**Your main assistant changes a bot when you ask**, and **⌘K** on the computer finds bots, settings and anything that was said."
  - "**Also new**: a T3 Code superpower, voices chosen by ear, updating the app on another computer, and CarPlay made ready but not switched on."
cover: ./question.webp
coverAlt: >-
  A card over Inbox's message box in the desktop app, headed "Inbox needs you · Repair", the first of two questions. It asks when the engineer can come to fix the boiler. Tuesday morning is ticked, Wednesday after 16:00 and Saturday are not, and under them are a box for something else and the button Next.
pictures: 0.0.17
features:
  - id: attention-marks
    title: Know when a bot has something for you
    short: Marks and notifications
    on: [computer, iphone]
    prs: [58]
    docs: /using/conversation/#when-a-bot-has-something-for-you
    docsLabel: When a bot has something for you, in the docs
  - id: question-cards
    title: A bot asks you to choose with a card
    short: Question cards
    on: [computer, iphone]
    prs: [63]
    docs: /using/conversation/#when-it-asks-you-to-choose
    docsLabel: When it asks you to choose, in the docs
  - id: secrets-vault
    title: A vault for each bot's keys and passwords
    short: Secrets
    on: [computer, iphone]
    prs: [65]
    docs: /secrets/
  - id: update-bot
    title: Your main assistant changes a bot when you ask
    short: Change a bot by asking
    on: [computer, iphone]
    prs: [56]
    docs: /setup/bots/#what-you-can-set
    docsLabel: Making and shaping a bot, in the docs
  - id: t3-code
    title: Hand coding work to T3 Code
    short: T3 Code superpower
    on: [bots]
    prs: [57]
    docs: /superpowers/#t3-code
    docsLabel: T3 Code in the docs
  - id: search
    title: Find anything with ⌘K
    short: Search and shortcuts
    on: [computer]
    prs: [64]
    docs: /using/search/
  - id: voice-picker
    title: Choose a voice by ear
    short: Voices by ear
    on: [computer, iphone]
    prs: [61]
    docs: /calls/#hearing-a-voice-before-choosing-it
    docsLabel: Hearing a voice before choosing it, in the docs
  - id: remote-update
    title: Update the app on another computer
    short: Update another computer
    on: [computer]
    prs: [62]
    docs: /install/#updates
    docsLabel: Updates, in the docs
  - id: whole-face
    title: A bot's whole face in the lists
    short: Whole faces in the lists
    on: [computer, iphone]
    prs: [60]
  - id: carplay-ready
    title: "Call a bot from the car: made ready, not on yet"
    short: CarPlay, not on yet
    on: [car]
    prs: [55]
    docs: /calls/#in-a-car
    docsLabel: Calls in a car, in the docs
data: Your data stays as it is. Updating from 0.0.6 needs no step of its own.
---

::::feature{id="attention-marks"}

Much of what a bot does happens while you are elsewhere, and you should not have to open every conversation to find out what came of it. Each bot in the list now wears one mark, on the computer and the iPhone:

- a **blue dot** for something you have not read
- **Read this** for what should not wait
- **Needs you** when it cannot go on without you, with its reason over the message box

What you read on one device is read on the others.

![The list of bots in the sidebar. Kumi has a spinner, Researcher a time, Inbox is marked Needs you, Chef has a blue dot, and Travel is marked Read this.](./marks.webp "Inbox waits for you, Chef said something new, and Travel has news that should not wait.")

:::phones[The same marks in the iPhone's list.]
![The iPhone app's list of bots. Inbox and Travel are marked Needs you, each with what it waits for under its name, and Chef has a blue dot. Under the bots are a Channels section and Automations.](./list-iphone.webp)
:::

On the computer, the app's icon counts the bots with a mark, and a notification is shown for **Needs you** and **Read this** while OpenKumi is not in front. On a Mac, closing the window now leaves OpenKumi running, so the count and the notifications go on.

:::know
- **Settings → General → Notify me when a bot needs me** switches the notifications off.
- The iPhone shows the marks while the app is open. It has no notifications of its own yet.
:::

::::

::::feature{id="question-cards"}

Some things only you can decide: which of two times suits you, whether to go ahead. A paragraph that ends in a question is easy to miss, and a nuisance to answer on a phone.

When a bot needs a choice, it now asks with a card over the message box. A card holds up to four questions, each with answers to press and room for one of your own. The bot wears **Needs you** until you answer.

What you pick goes back to the bot as your reply, even hours later. Answering on one device closes the card on the other. Writing to the bot as usual works too, and so does closing the card.

:::phones[A question card on the iPhone: the first of two questions, with three answers and room for another.]
![Inbox's conversation on the iPhone. Over the message box, a card headed "Inbox needs you · Repair, 1 of 2" asks when the engineer can come to fix the boiler, with three answers to tick, a box for something else, and Skip.](./question-card-iphone.webp)
:::

:::try
Ask a bot for something it cannot do without a choice from you:

> Plan dinner for Saturday, and ask me first what I feel like.
:::

::::

::::feature{id="secrets-vault"}

Some work needs a key that only you can make, such as the API key for your site's statistics. A key pasted into a message is read by the AI service and stays in the conversation.

A bot that needs an API key or a password now asks for it in a card of its own, on the computer or the iPhone. What you type goes straight into the bot's vault, encrypted, and never into the conversation or to the AI service.

![Kumi's conversation on the computer. After the question "How many people visited my blog this week?", a card headed "Kumi needs a secret" asks for a Plausible API key. It says the key is kept encrypted as "plausible" and sent only to plausible.io, with a box to paste it in, Save and Not now.](./ask-secret.webp "Kumi asks for a key. What you paste goes into its vault, not into the conversation.")

The bot uses a secret by name, in its conversation, its subagents and its automations. OpenKumi puts the value in only on the sites it is for, and whatever comes back has the value taken out.

You can also add, replace and remove secrets yourself, under **Settings → Bots → the bot → Secrets**.

:::phones[A bot's secrets on the iPhone, each with what it is and the site it goes to.]
![Kumi's Secrets on the iPhone: github, a read-only GitHub token for api.github.com, and openweather, an OpenWeather API key for api.openweathermap.org, with Add a secret under them.](./secrets-iphone.webp)
:::

:::know
- The vault's key is kept apart from your data: in the Mac's keychain, Windows' protection for your account, or a Linux keyring. The last two have so far only been tried in tests.
- A key pasted into a message is moved into the vault and taken out of the saved conversation, but the AI service has already read it.
:::

::::

::::feature{id="update-bot"}

Ask your main assistant to rename a bot, say what it is for, give it another emoji, or move it to another model, and it does. The model can be from any provider you have ready. It can also switch a bot's web search and browser window.

A bot's rules and superpowers stay yours to change.

:::try
Say it to your main assistant in your own words:

> Put Scheduler on Haiku.
:::

::::

::::feature{id="t3-code"}

If you write software with T3 Code, a bot can now hand work to it. A new superpower lets a bot read your T3 Code projects and threads, and start work in them.

::superpower{id="t3-code"}

:::know
- T3 Code has to be open on the computer that runs the bot.
- The bot signs in inside its own browser, and you choose there what the work may do.
:::

::::

::::feature{id="search"}

In the desktop app, **⌘K** (Ctrl+K on Windows and Linux), or **Search** at the top of the sidebar, finds bots, settings, superpowers, automations and words said in any conversation, and opens what you pick.

![The search open over the app with the word boiler typed. Under "In messages" are three messages that mention it, each with Inbox's head, the words around it and the day.](./palette.webp "⌘K, then a word: here, every message about the boiler.")

**⌘1** to **⌘9** open your first nine bots from anywhere. Hold **⌘** to see their numbers.

![The search open with nothing typed. It lists the bots Kumi, Researcher, Inbox, Chef and Travel with ⌘1 to ⌘5 beside them, Inbox marked Needs you, and then Start fresh, Earlier conversations and Show the browser for the chat you're in.](./palette-empty.webp "The search with nothing typed, with each bot's number beside it.")

:::try
Press **⌘K** and type a word you remember from a conversation.
:::

::::

::::feature{id="voice-picker"}

A voice's name says little about how it sounds. On the computer, a bot's **Voice** now opens a page of every voice, grouped as Female, Male and by language, each with what it is like. There you hear the bot say its line before you pick. The iPhone gets the same groups and descriptions.

:::know
- Marin, Porto and Selva are left out: OpenAI refused every call made with them.
- A voice is for calls, and calls need Codex, signed in with a ChatGPT plan, on the computer that runs your bots.
:::

::::

::::feature{id="remote-update"}

This is for a computer nobody sits at, such as a Mac mini that runs your bots. While the app shows another computer of yours, **Settings → About** lists that computer's OpenKumi with **Update**. The app there fetches the new version and restarts into it once no bot on that computer is working. **Start it now** does not wait.

:::know
- That computer needs 0.0.7 first. Install this release there by hand once. From the next one, **Update** works from here.
:::

::::

::::feature{id="whole-face"}

In the sidebar and the iPhone's list, a bot's head now holds its sign under its chin, with a paw on each side, instead of covering its face from the corner. You can see it in the two lists pictured in the first section of this page.

::::

::::feature{id="carplay-ready"}

The iPhone app is made to show on CarPlay: your bots as a list, and a tap calls one through the car's microphone and loudspeakers.

It stays switched off until Apple gives OpenKumi permission to show on a car's screen.

::::

## Fixes

- **Adding an address on the iPhone.** One tap on Done kept it twice, and removing one removed both. Now it is added once, and a phone that has an address twice keeps one. (#54)
- **Restart to update on a Mac.** The app could stop its servers before the system had checked the new version, and a failure then left it unreachable. It now waits for that check. (#62)
- **A bot moving itself to another engine.** On a local or OpenAI-compatible model, the change was made twice. A turn now keeps the model it began with. (#56)

:::before[On the iPhone, and for a computer you update from here]
- **On the iPhone**, this version changes the app itself, so it comes as a new TestFlight build instead of an update over the air. The public beta gets it once Apple's beta review has passed it, usually within a day. Until then, the app you have keeps working with the new server, but it shows a bot's question only as a **Needs you** line, and its request for a key as a step with nowhere to type. Answer those on the computer.
- **To update another computer from this one**, that computer needs 0.0.7 or later. Install this release there by hand once. From the next one, **Update** works from here.
:::

## Also in this release

- **Website.** openkumi.ai was redesigned, with a film of under a minute and a catalog of every superpower at openkumi.ai/integrations (#53). It was then brought up to this release, with new screenshots. (#67)
- **Documentation.** CarPlay, secrets, notifications and updates across the docs, and new troubleshooting. (#67)
- **Working on OpenKumi.** A template for release notes, in `docs/release-notes.md`. (#59)
