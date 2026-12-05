---
version: 0.0.15
title: A bot's PDFs, tables, recordings and videos now open in the app
description: >-
  OpenKumi 0.0.15 shows the files in a bot's workspace as what they are: a PDF as its pages, a CSV file as a table, a recording or a video in a player, on the computer and the iPhone. Messages between bots are now cards that say whose they are and how they stand, and a mail or event you answered stays in the conversation as it went out. Bots you only use through other bots can be hidden at the foot of the sidebar, and a blue arrow there updates this app and your other computers from one window.
seoDescription: OpenKumi 0.0.15 opens PDFs, tables, sound and video in a bot's workspace, makes messages between bots cards, and updates every computer from one window.
publishedAt: 2026-12-03
intro: >-
  Hi, Kumi here. We bots keep a lot in our workspaces: the receipts you send us, tables we made, recordings. Until now a file had to be a picture or text for you to see it there. Now a PDF opens as its pages, a table as a table, and a recording plays. For a PDF you can also see the words I get from it, and a scanned one may give me none at all, which is worth knowing before you ask me what it says.
summary:
  - "**PDFs, tables, sound and video open in a bot's Workspace**, on the computer and the iPhone."
  - "**Messages between bots are cards** that say whose they are and how they stand."
  - "**A mail or event you answered stays in the conversation** as it went."
  - "**Hide the bots you only use through other bots**, under Hidden at the foot of the sidebar."
  - "**A blue arrow updates this app and your other computers** from one window."
cover: ./workspace-pdf.webp
coverAlt: Chef's Workspace in the desktop app with a receipt open, market-14-november.pdf. Pages and Text are over it, its two pages are small down the side, with a page number, a box to find words and zoom, and the first page shows a market's receipt with twelve things bought and the total.
pictures: 0.0.17
features:
  - id: workspace-previewer
    title: See a bot's PDFs, tables, recordings and videos
    short: Files open as what they are
    on: [computer, iphone]
    prs: [110]
    docs: /setup/bots/#its-workspace-instructions-memory-and-files
    docsLabel: A bot's workspace, in the docs
  - id: message-cards
    title: Messages between bots, as cards
    short: Messages between bots as cards
    on: [computer, iphone]
    prs: [109]
    docs: /how-it-works/messages-between-bots/
    docsLabel: Messages between bots, in the docs
  - id: action-cards
    title: What you approved stays in the conversation
    short: Answered cards stay
    on: [computer, iphone]
    prs: [111]
    docs: /superpowers/#what-a-bot-may-do-on-its-own
    docsLabel: What a bot may do on its own, in the docs
  - id: hidden-bots
    title: Hide bots you only use through other bots
    short: Hidden bots
    on: [computer, iphone]
    prs: [107]
    docs: /setup/bots/#hiding-a-bot
    docsLabel: Hiding a bot, in the docs
  - id: updates-window
    title: Update every computer from one window
    short: One window for updates
    on: [computer]
    prs: [108]
    docs: /install/#updates
    docsLabel: Updates in the docs
data: Your data stays as it is. Updating from 0.0.14 needs no step of its own.
---

::::feature{id="workspace-previewer"}

You send a bot a receipt, it keeps a table of the month's spending, it saves a recording. All of that is in its **Workspace**, and until now only pictures and text were shown there. A file no longer has to be one of those.

### A PDF, as its pages

A PDF opens as its pages, with thumbnails, find (⌘F) and zoom. The picture at the top of this page shows one.

**Text**, beside **Pages**, shows the words the bot gets from the PDF, page by page. A scanned PDF with no words says so.

### Tables, sound, video and everything else

- CSV and TSV files show as a table.
- Sound plays, with its waveform.
- Video plays in the window.
- Any other file gets a card with its kind, its size and **Download**.

![Chef's Workspace on the computer with food-november.csv open as a table: a row for each week of November, with columns for groceries, eating out and the total.](./workspace-table.webp "A CSV file, open as a table.")

A new button folds the file list away, so a file can use the whole width.

### On the iPhone

PDFs, tables, sound and video show in place on the iPhone too.

:::phones[The same receipt on the iPhone, with Pages and Text.]
![A PDF from Chef's workspace open on the iPhone, market-14-november. Pages and Text are over it, and the first page shows the market's receipt and its total.](./workspace-pdf-iphone.webp)
:::

:::try
Send a bot a PDF, then open its settings and go to **Workspace**. Open the file, and switch from **Pages** to **Text** to see the words the bot gets from it.
:::

:::know
- On the computer that runs the bots, the **⋯** menu also has **Open on this Mac** and **Show in Finder**, for documents, pictures, sound and video only.
:::

::::

::::feature{id="message-cards"}

When your bots work together, their messages to each other land in your conversations too. It should be plain at a glance which words are a bot's, which are another bot's, and whether a question has been answered.

Every message one bot sends another is now a card, in both bots' conversations. A card has:

- the other bot's head and name
- what it is: "Message from Kumi", "Question for Travel", "Reply from Travel"
- a chip for how it stands, such as **Read**, **Not read yet**, **Working on it**, **Answered** or **Asks for a reply**
- the time

Its footer says when your own words went with it, copies an answer, and opens the other bot's conversation. A long message is cut to a few lines, with **Show the whole message**.

![A card in Kumi's conversation on the computer. Its head has Travel's head and name, "Question from Kumi", a green Answered chip and the time. It holds Kumi's question, the line "What Travel did" and Travel's answer, and its footer has Copy answer and "In Travel's conversation".](./between-bots.webp "Kumi asked Travel for two hotels. The card says the question is answered, and holds the answer.")

:::phones[The same card on the iPhone.]
![Kumi's conversation on the iPhone, with the card headed by Travel's head and name, "Question from Kumi" and an Answered chip, holding the question and Travel's answer.](./bot-answer-card-iphone.webp)
:::

:::know
- Replies sent before this version show as plain messages, and the questions they answered keep saying **Asks for a reply**.
:::

::::

::::feature{id="action-cards"}

When a bot asks first before it sends a mail or changes an event, you answer on a card. Until now, that card turned into a grey line once you had answered.

Now the card stays as you answered it, under the app's own icon: the mail as it went, with any change you made, the event with its day, or the mails it was about. It is marked **Sent**, **Not sent**, **Moved**, **Deleted**, **Kept as draft** or **Failed**. A mail you said no to folds down to its subject.

:::phones[A mail after Send: it stays in the conversation, marked Sent.]
![Travel's conversation on the iPhone after a mail was sent. A card under the iCloud Mail icon, marked Sent, keeps the mail to Hotel Bairro Alto, with "Show the whole mail" and the line "You changed it before it went". Under it, Travel says "Sent, the way you put it."](./mail-sent-iphone.webp)
:::

### The waiting card, too

The card waiting over the box you write in is drawn the same way:

- A moved event shows the old time struck out before the new one.
- Every recipient is listed in full.
- A pager steps through several waiting cards.
- **Change** opens the setting that made the bot ask.

![A card over the message box in Travel's conversation on the computer. Under the iCloud Mail icon and "Travel needs you", it asks "Send this mail to Hotel Bairro Alto?" and shows the whole mail. At its foot, a line says why Travel asks, with Change, beside Don't send, Save as draft, Edit and Send.](./mail-card.webp "A mail waiting for a yes. Change, at the foot, opens the setting that made Travel ask.")

:::know
- Answers given before this version stay as one line.
:::

::::

::::feature{id="hidden-bots"}

Some bots you never write to yourself. A researcher that your other bots call on does its work for them, yet it took a row among the bots you talk to, and put **New** on the Dock every time they talked.

Such a helper bot can now be hidden. Right-click it and choose **Hide from the sidebar**, or use the switch in its settings. It moves under **Hidden**, folded away at the foot of the sidebar, and at the foot of the iPhone's list.

![The sidebar on the computer. Kumi, Inbox, Chef and Travel are listed, with the channel home under them. At the foot, Hidden is open with Researcher in it, above a line of icons for Automations, Usage and Settings.](./hidden-bots.webp "Researcher is hidden: out of the list, and one click away.")

:::phones[On the iPhone, Hidden is at the foot of the list.]
![The iPhone's list of bots, with Kumi, Inbox, Chef and Travel, the channel home and Automations. At the foot, Hidden is unfolded and shows Researcher.](./hidden-bots-iphone.webp)
:::

Folded, Hidden still shows **Needs you** and **Read this** from its bots. Opening a hidden bot from ⌘K, a notification or another bot's answer unfolds it.

:::try
Right-click a bot you only use through your other bots, and choose **Hide from the sidebar**.
:::

:::know
- The main assistant cannot be hidden.
- Hiding is done on the computer. The iPhone only folds and unfolds Hidden.
- ⌘1 to ⌘9 count only the bots that are listed.
:::

::::

::::feature{id="updates-window"}

If your bots run on one computer and you write to them from another, there are two apps to keep up to date. Now one window does both.

The foot of the sidebar is now one line of icons: Automations with its count, Usage, Settings, and a blue up arrow when this app, or a computer it is connected to, has a newer version. The picture of the sidebar above shows that line, without the arrow.

The arrow opens **Updates**, which lists this app and each of those computers with the version it runs and what is newer. **Update** asks every computer ticked to update, then restarts this app last. A computer whose bots are working waits for them, with **Start now**.

:::know
- **Settings → About** works as before.
- An amber dot on Settings now says no model is connected, in place of the **Connect a model** pill.
:::

::::

## Fixes

- **Automations page.** Each bot's head sat a few pixels below its name, and hovering the fold button drew a grey box through hats and signs. Now the head lines up with the name, is a little bigger, and the button only darkens. (#106)
- **Updating another computer.** When that computer had found the new version but not yet put it in place, **Settings → About** showed it as done. Now it says it is not done yet. (#108)

## Also in this release

- **Working on OpenKumi.** The telemetry test waits long enough for the events the server sends every 30 seconds, which failed a run now and then. (#108)
