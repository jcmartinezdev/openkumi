---
version: 0.0.14
title: Any email account, 28 more apps, and answers between bots in one place
description: >-
  OpenKumi 0.0.14 lets a bot work in the mailbox of almost any provider: you give the email address, and OpenKumi finds the mail servers itself. Bots can also work in 28 more apps, from TickTick and Trello to Supabase and Cloudflare. And when a bot asks another bot for something, the question and the answer now stand together in its conversation, on the computer and the iPhone, and what you wrote can go along word for word. It also stops an iCloud Mail watch from starting a bot when a mail is only read or flagged.
seoDescription: OpenKumi 0.0.14 adds an Email superpower for almost any mailbox, 28 more apps for your bots, and answers between bots shown in one place.
publishedAt: 2026-12-03
intro: >-
  Hi, Kumi here. Not everyone's mail lives at Apple or Google, so now you can give one of us the address of almost any mailbox, and we work there the same way. There are 28 more apps we can work in, too. And when I ask another bot for something, you now see my question and its answer together, in its own words. I should say that the new mail has only been tried against test mail servers so far, and the new apps only up to their sign-in pages.
summary:
  - "**Email**: a bot can work in the mailbox of almost any provider. You give the address, and OpenKumi finds the mail servers."
  - "**Mail can start a bot**: an automation that runs when new mail comes into your inbox."
  - "**28 more apps** for your bots, from TickTick and Trello to Supabase and Cloudflare."
  - "**A bot's question to another bot and its answer stand together**, and your own words can go along."
  - "**Two fixes**, for iCloud Mail watches and for messages between bots."
cover: ./between-bots.webp
coverAlt: A card in Kumi's conversation in the desktop app, headed by Travel's head and name and marked Answered. It holds what Kumi asked, two hotels in Lisbon, then a line "What Travel did" and Travel's answer with two hotels. Under the card, Kumi passes them on.
pictures: 0.0.17
features:
  - id: email
    title: Let a bot work in any email account
    short: Email
    on: [bots]
    prs: [101]
    docs: /superpowers/#email
  - id: mail-automation
    title: Start a bot when mail arrives
    short: Mail starts a bot
    on: [bots]
    prs: [101]
    docs: /superpowers/#email
    docsLabel: When mail arrives, in the docs
  - id: more-apps
    title: 28 more apps for your bots
    short: 28 more apps
    on: [bots]
    prs: [104]
    docs: /superpowers/#what-there-is
    docsLabel: Every superpower, in the docs
  - id: answers-in-place
    title: Another bot's answer, in place
    short: Answers between bots, in place
    on: [computer, iphone]
    prs: [102, 103]
    docs: /how-it-works/messages-between-bots/
    docsLabel: Messages between bots, in the docs
data: Your data stays as it is. Updating from 0.0.13 needs no step of its own.
---

::::feature{id="email"}

iCloud Mail and Gmail have superpowers of their own. That left out a lot of mailboxes: the Fastmail account, the Yahoo address you have had for years, the one at work, the one that came with your website.

The new **Email** superpower is for the mailbox of any provider that lets a mail app in: Fastmail, Yahoo, AOL, your company's mail server, the mailbox that came with your website.

::superpower{id="email"}

### You give the address, OpenKumi finds the rest

You give the email address and nothing else. OpenKumi finds its two mail servers, shows them with where it learned them, and only then asks for a password, with your provider's steps for making an app password. If nothing is found, you can type the servers in under **Set up by hand**.

### After that, it works as iCloud Mail does

Everything after that is the same: the same settings for sending, reading and tidying, and the same approval cards, which now name the account.

:::try
In the desktop app, open **Settings → Superpowers**, pick **Email** and choose **Activate superpower** for a bot. Type your address and see which servers it finds, before you give any password.
:::

:::know
- Email is activated in the desktop app. Once it is active, its settings and cards are on the iPhone too.
- A bot has one Email account.
- Outlook.com and Microsoft 365, Proton Mail, Tuta and HEY cannot be used, and OpenKumi says so before anything is sent.
- It has so far only been tried against test mail servers, not a real Fastmail, Yahoo or company mailbox.
:::

::::

::::feature{id="mail-automation"}

A bot that works in your mail is most useful when it does not have to wait to be asked.

On the pages of **Email** and **iCloud Mail**, **Make an automation** sets up an automation that starts the bot when new mail comes into your inbox. OpenKumi looks every five minutes without a model, and wakes the bot only when a mail arrived.

:::know
- If you already have an automation that watches your iCloud Mail, see **Before you update** below.
:::

::::

::::feature{id="more-apps"}

Bots can now work in 28 more apps. Here they are, by what they are for:

- **Calendar and mail:** Fastmail, Superhuman Mail, Calendly
- **Tasks and notes:** TickTick, Sunsama, Trello, Craft, Raindrop.io
- **Meetings:** Plaud
- **Health:** Withings
- **Design, images and video:** Runway, Higgsfield, Cloudinary
- **Sites and marketing:** Buffer, Kit, MailerLite, Semrush, Ahrefs
- **Customers and documents:** Apollo.io, Typeform
- **Looking things up:** You.com, Apify, TranscriptAPI for YouTube transcripts
- **Customer support:** Intercom, Help Scout
- **Deploys and databases:** Supabase, Cloudflare, Netlify

Each one asks for your yes before the bot sends, publishes, deploys, spends credits or deletes anything.

:::try
Open **Settings → Superpowers** and search for an app you use. Its page says what a bot can do there, and what it needs.
:::

:::know
- Some need a paid plan or credits at the service. Its page in **Superpowers** says which.
- Typeform signs in only in the bot's browser. Fastmail, Withings, Raindrop.io, Buffer, Semrush, Ahrefs, Intercom, Help Scout and Cloudflare do too on the iPhone, while the desktop app also offers your own browser for them.
- Each was tried up to the service's sign-in page, not yet with a real account.
:::

::::

::::feature{id="answers-in-place"}

Your bots hand work to each other: you ask Kumi for a hotel, Kumi asks Travel, Travel answers. You should be able to follow that from the conversation you are in.

When a bot asks another bot for something, its conversation now shows the two together under the other bot's head: what was asked, how the question stands until the answer comes, and the answer in the other bot's own words. **What Travel did** unfolds the steps the other bot took. The picture at the top of this page shows it on the computer.

:::phones[On the iPhone: Kumi's question to Travel, and Travel's answer under it.]
![Kumi's conversation on the iPhone. After Kumi says it has asked Travel to look, a block headed by Travel's head and name holds what Kumi asked, a line "What Travel did", and Travel's answer with two hotels in Lisbon.](./bot-answer-card-iphone.webp)
:::

### Your own words can go along

A bot passing on something you asked for can have OpenKumi send **what you wrote** with it, taken word for word from the server's own record, so the other bot need not ask you again. The question then says "with your words", and the other bot's conversation shows them.

:::try
You need two bots. Ask one of them something that is the other's job, such as:

> Can you ask Travel to find a hotel in Lisbon for the last weekend of March?
:::

:::know
- Your words open nothing by themselves: approvals still ask.
:::

::::

## Fixes

- **iCloud Mail watches.** An automation watching for new mail could start when a mail was only read or flagged. Now only a mail that arrives starts it. (#101)
- **Messages between bots.** A bot's text or name could imitate the marks OpenKumi puts around another bot's message or your own words, and HTML in a reply could dress itself up as one of the app's cards. Now both are defused. (#102)

:::before[If an automation watches your iCloud Mail for new mail]
If it names neither how many mails nor a start day, it now looks at the last three days instead of the newest 20 mails, and runs once on its first look after the update.
:::
