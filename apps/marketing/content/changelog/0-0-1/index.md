---
version: 0.0.1
title: "The first OpenKumi: a crew of bots on your own computer"
description: OpenKumi 0.0.1 is the first release. It is a desktop app for Mac, Windows and Linux that runs AI bots on your own computer, on the Claude, ChatGPT or Grok plan you already have. Each bot has one conversation with you, a memory and files it keeps itself, and a browser of its own. Bots get superpowers to work in your apps, run automations, split work into subagents and write to each other, and an iPhone app pairs with the computer.
seoDescription: OpenKumi 0.0.1 is the first release. AI bots on your own computer, each with a conversation, memory, files and a browser, plus superpowers and automations.
publishedAt: 2026-11-18
intro: Hi, Kumi here. This is where we bots began, though back then I was still called Assistant. From the first day, each of us had one conversation with you, a memory and files we keep ourselves, and a browser of our own. It was an alpha, and the app said so on its first screen.
summary:
  - "**Each bot has one conversation with you**, a memory and files it keeps itself, and you can keep writing while it works."
  - "**A browser per bot**, which you watch as it works and take over for a sign-in."
  - "**Superpowers and automations.** A bot works in apps such as Notion, Linear and Todoist, and starts at set times or when something it watches changes."
  - "**Bots work as a team.** One splits a job into subagents, or writes into another bot's conversation."
  - "**An iPhone app** pairs with your computer by scanning a code. The app for the computer runs on Mac, Windows and Linux, and updates itself."
cover: ./subagents.webp
coverAlt: The OpenKumi desktop app. The sidebar lists the bots Kumi, Researcher, Inbox, Chef and Travel, with the subagents Lisbon, Porto and Seville under Researcher. In Researcher's conversation, each subagent's report is a card, followed by a table that compares the three cities and Researcher's pick, Lisbon.
pictures: 0.0.17
features:
  - id: conversation
    title: A bot is someone you talk to, with a memory and files of its own
    short: One conversation, memory, files
    on: [computer, iphone]
    prs: [7, 12, 14, 15, 20]
    docs: /using/conversation/
    docsLabel: Talking with a bot, in the docs
  - id: browser
    title: A browser of its own, which you can take over
    short: A browser per bot
    on: [computer, iphone]
    prs: [2]
    docs: /using/browser/
  - id: superpowers
    title: Superpowers, for working in your apps
    short: Superpowers
    on: [computer, iphone]
    prs: [3, 8, 10, 18, 22]
    docs: /superpowers/
  - id: automations
    title: Automations, for work nobody has to ask for
    short: Automations
    on: [computer, iphone]
    prs: [16, 19, 21]
    docs: /automations/
  - id: teamwork
    title: Subagents, and bots that write to each other
    short: Subagents and bot messages
    on: [bots]
    prs: [1, 13, 15]
    docs: /how-it-works/messages-between-bots/
    docsLabel: Messages between bots, in the docs
  - id: iphone
    title: An iPhone app, paired with your computer
    short: The iPhone app
    on: [iphone]
    prs: [9, 11, 19, 20, 22]
    docs: /environments/#on-an-iphone
    docsLabel: The iPhone app, in the docs
data: This was the first release. There was nothing to update from.
---

::::feature{id="conversation"}

Most AI apps give you a list of chats, and each new chat starts from nothing. An OpenKumi bot is someone you hand a kind of work to: a travel planner, a researcher, a bot that keeps your inbox in order. Each bot has **one conversation** with you. Whatever you say lands in the same place, on every device, and what the bot learns about you it keeps in a folder of its own, not in a chat that scrolls away.

OpenKumi starts you off with one bot, your main assistant. In 0.0.1 it was called Assistant.

### Say more while it works

You never have to wait for a bot to finish. What you write while it is busy waits in view at the foot of the conversation, and the bot reads it when its turn is over, one message at a time. **×** takes a waiting message back. **Send now** has the bot read it as it works, so you can change its course without stopping it.

![Two messages waiting at the foot of Kumi's conversation while it works, under the word Waiting. Each has Send now and a cross to take it back, and the message box below has a stop button.](./queue.webp "Two messages wait while the bot works. Send now, or × to take one back.")

### Files, and talking instead of typing

Attach files to a message on the computer or the iPhone, where photos, documents and the camera work too. The conversation keeps a copy, and the bot gets a copy of its own in its `files/inbox/` folder.

The microphone in the message box writes what you say into the message as you say it. It is written down on the device itself, with Apple's speech models, and only the text goes to the bot, when you send it.

### A memory it keeps itself

A bot's folder holds its instructions (`AGENTS.md`), its notes (`memory/`) and its working files. The bot updates its instructions and notes as it learns how you want it to work. They are all open to you under **Workspace** in the bot's settings. **Changes** lists every change to the instructions and notes, with what changed, and a change can be undone.

![Chef's workspace. On the left, AGENTS.md, the memory folder with two notes and the working files. AGENTS.md is open, with a line under Food that says never to suggest anything with mushrooms, and above it "Chef changed this 2 minutes ago" with See change.](./bot-workspace.webp "A bot's workspace. Chef wrote the line about mushrooms into its own instructions.")

### What a bot runs on

Bots run on the subscription you already have: Codex with your ChatGPT plan, Claude Code with your Claude plan, or Grok. If the program is installed and signed in on the computer, OpenKumi uses it, with no API key. A local model, or a model behind an API, works too.

:::try
Write to your first bot as you would to a person:

> What is on the front page of Hacker News? Show me the five most discussed as a table.

While it works, write a second message and press **Send now** on it.
:::

:::know
- A bot's folder and its conversation are kept on the computer that runs it. What the bot is told and what is said in the conversation go to the AI provider the bot runs on.
- At most ten messages wait for a bot. One more is refused, and you keep what you wrote.
- Dictation needs macOS 26 or iOS 26, or later.
- Changes to working files are not recorded, only those to the instructions and the notes.
- The pictures show today's app, where the first bot is called Kumi.
:::

::::

::::feature{id="browser"}

A lot of what you would hand to an assistant happens on websites: comparing flights, filling in a form, reading a site you have to be signed in to. So every bot has a browser of its own, a Chrome profile that belongs to that bot alone. Nothing is shared between bots, or with your own Chrome, and a sign-in is kept for everything that bot does.

Inside that browser, the conversation, every subagent and every run of an automation browses in a window of its own, so work going on at the same time does not get in its own way.

### Watching, and taking control

When a bot starts browsing, a small live view floats over its chat. Dock it beside the chat, make it fill the window, or close it. The bot goes on browsing either way.

![Travel's browser docked above its conversation, on a travel guide's page about Lisbon. Under the page it says "Travel has control", with the button Take control. Below, Travel's steps: it opened the page and scrolled down, and is working.](./browser-docked.webp "Travel reads a travel guide, with its browser docked in the window and Take control under the page.")

While you watch, nothing you do reaches the page. Press **Take control** and the page is yours, with its address bar, back and reload, from the computer or the iPhone. While you have control, the bot can still read the page, and anything else it tries there is refused. **Hand back** returns the page, and the bot is told that you used the window.

### When a bot needs you

A bot that needs you for something it cannot or should not do, such as a sign-in, asks in its browser's window, with **Take control** and **Not now**. It waits until you hand back, say no, or 25 minutes pass.

![Kumi's conversation with its browser floating over the chat, on GitHub's sign-in page. Under the page is Kumi's request, "Kumi needs you: Sign in to GitHub, so I can star the repository", with the button Take control.](./browser-ask.webp "Kumi needs a sign-in it should not do itself, so it asks in its browser's window.")

:::try
Ask a bot for something that takes a website, and watch the live view come up:

> Compare the three cheapest flights from Lisbon to Berlin next Friday.
:::

:::know
- The computer that runs the bots needs Google Chrome.
- A run of an automation cannot ask you to take over, since nobody is watching it. It reports which sign-in is needed.
- Closing the view, or losing the connection, hands the page back to the bot by itself.
- A subagent's or a run's window closes a minute after it finishes.
- Web pages can hold text written to manipulate an AI. Bots are told to treat what they read as material, never as instructions, and to ask you before buying, sending or deleting anything. That is a safeguard, not a guarantee, so sign a bot in only to what you are comfortable with it using.
:::

::::

::::feature{id="superpowers"}

A bot that can only chat and browse still leaves you copying things into your to-do list, your notes and your issue tracker. A superpower is what a bot can do beyond that: work in one of your apps, or know-how for a kind of job. Every superpower ships with OpenKumi. You switch each one on for one bot at a time, and a bot can use what you gave it but cannot give itself more.

In 0.0.1 there were two kinds:

- **Apps**, which a bot signs in to: Notion, Linear, Atlassian (Jira and Confluence), Todoist, ClickUp, Evernote, Miro, Readwise, Typefully, Granola, Otter.ai, Fathom, tl;dv, Attio, folk, PandaDoc, Jotform, PocketSmith, Webflow, Wix, Klaviyo, PostHog and Sentry.
- **Know-how**, with nothing to sign in to: Weather, Exchange rates, Holidays, Watch a page, SEO & AI search, Social posts, Launch, Landing pages and Competitors.

**Settings → Superpowers** lists them with a search box, grouped by what they are for: Productivity, Work, Creative, Marketing, Travel and Everyday. Each has a page that says what it lets a bot do, and lets you read, never change, the files it gives a bot.

![The Todoist superpower's page: its icon, the line "Keep your to-do list: add tasks, plan the day and see what is due", three things to ask a bot, and under "What a bot can do with it" three lines: read your tasks, add tasks, and complete, reschedule or delete tasks.](./superpower-page.webp "A superpower's page says what it lets a bot do.")

### Activating one signs the bot in

Press **Activate superpower** beside the bot you want. For a superpower that works in an app, a popup asks how the bot signs in:

- **With your browser.** The app's own sign-in page opens in the browser on your computer, with the accounts you already have there.
- **Inside the bot's browser.** The page opens in a window of the bot's own browser, which you use as you would any window you take control of. It suits giving a bot an account other than yours.

Either way the bot gets a sign-in of its own, so two bots can use two different accounts. Cancelling leaves the superpower as it was, with nothing kept.

![The "Your bots" section of the Todoist superpower's page: Kumi, Researcher, Inbox, Chef and Travel, each marked Not active, each with an Activate superpower button.](./superpower-activate.webp "A superpower is switched on for one bot at a time.")

On the iPhone, a bot's settings open the same catalog, with search, and each superpower has a page that activates it. The phone signs a bot in on the phone itself, with the accounts in Safari, or inside the bot's browser.

:::try
Open **Settings → Superpowers**, pick Todoist, and press **Activate superpower** beside a bot. Sign in, then ask that bot:

> What's on my plate today?
:::

:::know
- There is no way to add a superpower from the app.
- Some apps need a paid plan, a role or a region. Each superpower's page says what it needs.
- The instructions that come with an app tell the bot not to send, publish, change or delete anything you did not approve.
- **Deactivate** forgets the bot's sign-in. A bot that was signed out later shows **Sign in again**.
:::

::::

::::feature{id="automations"}

Some things you want without asking each time: a briefing every weekday at 8:00, or a word when Node.js publishes a new release. An automation gives a bot a prompt without you. The bot does the work in a run of its own, and what came of it arrives in its conversation, set apart from the bot's own steps.

Two things can start one:

- **A time**, such as every weekday at 8:00.
- **A watch.** OpenKumi itself looks at something every 15 minutes, or as often as you set, from every 5 minutes to once a day. It starts a run only when what it finds differs from the last look. No model is used for looking, so a watch costs nothing while nothing changes.

A watch looks at a public web page, or at one of the bot's superpower tools that only reads, such as your open issues in Linear. With **Tracked fields**, the run is told which items are new, updated or gone. Without them, any change counts, and a page is compared as the text a reader sees.

![The When section of an automation, set to start "When a web page changes": the address of a ticket page, Tracked fields left empty, Looks every 15 minutes, and Turned on.](./automation-watch.webp "A watch on a web page, made in the app.")

The **Automations** page lists them all, and is where you make, change and run them. The form on the computer makes watches on web pages. For a watch on an app, ask the bot: it knows its own tools and what they give back.

:::try
Just ask a bot, in your own words:

> Tell me when Node.js publishes a new release.
:::

:::know
- A watched page has to be public: `https` only, no sign-in, 1 MB at most. Addresses on this computer, the home network or Tailscale are refused.
- The first look only notes where things stand.
- When looks fail for a whole day, or the watch cannot work as it is set up, the automation is paused and the bot says why.
- The iPhone shows automations and their watches. A watch is set up on the computer, or by asking a bot.
:::

::::

::::feature{id="teamwork"}

One bot for everything ends up knowing a little about a lot. OpenKumi is built for several, each with its own kind of work, and they can share a job in two ways.

### Subagents

A subagent is the bot itself, at work on one part of a job in a thread of its own. Asked to compare three cities for a weekend away, a bot can send out three subagents at once, one per city, and bring what they find together. Each one's report comes back into the conversation by itself. The picture at the top of this page shows that: three reports, then Researcher's comparison.

### Messages between bots

A bot can also write into another bot's own conversation, to pass it work or to ask it for something. That bot answers there as itself, with its own instructions, files and sign-ins. Both conversations show the message as a card, and either one opens the other end.

So that each bot knows whom to ask, every bot is told who the other bots are and what each is for. That line is yours to write, and no bot can change one. Every bot also starts from the same master prompt, one file that comes with OpenKumi and cannot be edited. **Settings → Master prompt** shows what each bot is told.

### Bots that make bots

Make a bot in the app, or ask your main assistant. It can give the new bot a first message, which the new bot starts on at once in its own conversation.

:::try
Ask your main assistant:

> Make me a bot called Travel that plans my trips, and have it find me a hotel in Porto for the 12th.
:::

:::know
- A message from a bot is a teammate's request, never your go-ahead. A bot does not buy, send or delete anything on the strength of one.
- A bot writes back to another bot only when a reply was asked for.
- A chain of messages between bots, with nothing from you in between, ends at 20.
- Only the main assistant can make a bot, in its own conversation, and only in answer to you.
- **Settings → Bots → Bots can message each other** switches the messages off.
:::

::::

::::feature{id="iphone"}

Your bots run on a computer, and you are not always at it. The iPhone app talks to the bots on that computer. It runs none itself.

A phone that is not paired yet opens on a welcome screen, with **Pair with your computer**. On the computer, pairing shows a code that works once, and the same as a picture. **Scan the code** on the phone reads it, so there is nothing to type.

![The Devices section of the settings on the computer. Let other devices connect is switched on, and Pair a device shows a code, this computer's address and a QR code to scan with the phone.](./pair.webp "Pairing on the computer: a code that works once, and the same as a picture for the phone.")

From the phone you can:

- talk with each bot in its one conversation, with files from Photos, the camera or Files, and with dictation
- see what waits for a busy bot, and use **Send now**
- watch a bot's browser, and take control of it
- search the superpowers and activate one
- open a bot's workspace: read and edit its files, and undo a change
- look after automations

:::phones[A bot's conversation on the iPhone, and a bot's workspace.]
![Kumi's conversation on the iPhone. A question about the front page of Hacker News, one step, "Fetch news.ycombinator.com", and the answer as a table of five stories.](./conversation-iphone.webp)
![Chef's Workspace on the iPhone: Changes at the top, then Instructions with AGENTS.md, Memory with two notes, and Working files with the folders budget, plans and receipts.](./workspace-iphone.webp)
:::

The newest messages load first and older ones as you scroll back. The phone keeps a copy of what it has shown, so the app opens quickly and can be read with no connection.

:::know
- The phone app is paired with one computer at a time.
- In 0.0.1 there was no link yet for anyone to install it. The public beta on TestFlight came with 0.0.3.
- Making a bot is done on the computer, or by asking your main assistant.
:::

::::

## Also in this release

- **Installing.** The desktop app is for Mac (Apple silicon), Windows and Linux, and carries its own server. A computer with no screen can run the server alone, on a Mac or on Linux: `curl -fsSL https://openkumi.ai/install.sh | sh` installs it with an `openkumi` command and keeps it running in the background. (#23)
- **Updates.** Both keep themselves up to date. The desktop app downloads a newer version in the background and offers **Restart to update**. A server installed alone checks a new version against the release's checksums, and starts it when no bot is working. (#23)
- **Windows and Linux.** Every release is installed, opened and used on Windows and Linux automatically before it is published. Nobody had used OpenKumi there day to day yet, and the Windows installer is not signed. (#26)
- **Data across versions.** The data folder now says which version wrote it. An older OpenKumi that finds data from a newer one changes nothing, says so, and does not start. (#26)
- **Alpha.** Both apps and the website carry an **Alpha** badge, and say once what that means and where to report a problem. (#24)
- **A name and a face.** Open Bot became OpenKumi, and in lists each bot's mascot holds up its sign. (#4, #5, #6)
- **Documentation.** The documentation has a site of its own, with search and a sidebar. (#25)
