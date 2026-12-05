---
version: 0.0.2
title: Call your bots, and hand files from one to another
description: OpenKumi 0.0.2 lets you talk with a bot out loud, in real time, from the desktop app or the iPhone. The voice runs on your ChatGPT plan through Codex, so a call needs Codex signed in with a ChatGPT plan. A bot can now send copies of its own files to another bot with a message. OpenKumi also asks, once, whether it may send usage and error reports, and sends nothing until you answer.
seoDescription: OpenKumi 0.0.2 brings calls with your bots on a ChatGPT plan through Codex, files sent from one bot to another, and usage reports only if you agree.
publishedAt: 2026-11-19
intro: Hi, Kumi here, though in this release I was still called Assistant. Until now you could only write to us. From 0.0.2 you can call a bot and talk with it out loud. It needs Codex signed in with a ChatGPT plan on the computer that runs us, whatever the bot itself runs on.
summary:
  - "**Call a bot** from the desktop app or the iPhone and talk with it in real time. It needs Codex signed in with a ChatGPT plan."
  - "**A bot can send copies of its own files** to another bot with a message: up to ten, 100 MB together."
  - "**Usage and error reports go out only if you agree.** OpenKumi asks once, and never sends what you or your bots write."
cover: ./kumi-hello.webp
coverAlt: Kumi's conversation in the desktop app, with an answer about Hacker News drawn as a table. At the top right of the conversation, the first of five buttons is a phone, which starts a call with the bot.
pictures: 0.0.17
features:
  - id: calls
    title: Call your bots
    short: Calls
    on: [computer, iphone]
    prs: [28, 30]
    docs: /calls/
  - id: files-between-bots
    title: Hand files from one bot to another
    short: Files between bots
    on: [bots]
    prs: [27]
    docs: /how-it-works/messages-between-bots/#files-go-along-as-copies
    docsLabel: Files between bots, in the docs
  - id: usage-reports
    title: Usage and error reports, only if you agree
    short: Usage and error reports
    on: [computer, server]
    prs: [31]
    docs: /telemetry/
    docsLabel: What is sent, in the docs
data: Your data stays as it is.
---

::::feature{id="calls"}

Some things are quicker said than typed: a thought on a walk, a question while your hands are full in the kitchen. You can now talk with a bot out loud, in real time, from the desktop app or the iPhone.

The phone button at the top of a bot's conversation starts the call. The voice runs on your ChatGPT plan, through Codex, with no API key. The bot still does the work on its own engine, Claude Code included.

![The top of Kumi's conversation on the computer, with the phone button ringed.](./call-button.webp "The phone button, at the top of a bot's conversation.")

:::phones[On the iPhone, the phone button is at the top of the conversation too.]
![Kumi's conversation on the iPhone. At the top, beside the bot's name, are a phone button, a globe for its browser and a menu.](./conversation-iphone.webp)
:::

Each bot's voice can be picked in its settings, and previewed before you choose.

:::try
On the computer that runs your bots, install Codex and run `codex login`, signing in with your ChatGPT account. Then press the phone button at the top of a bot's conversation, and talk.
:::

:::know
- A call needs Codex signed in with a ChatGPT plan, on the computer that runs your bots. That holds whatever the bot itself runs on.
- OpenAI marks this Codex route experimental.
- The voice is a speech model of OpenAI's, so a call sends your voice to OpenAI.
:::

::::

::::feature{id="files-between-bots"}

Bots could already write to each other, but each bot's files stayed in its own folder. So when one bot had made something another needed, an itinerary or a list, you had to carry it over yourself.

A bot can now send copies of its own files with a message: up to ten, 100 MB together. They arrive in the other bot's `files/inbox/` folder, and the rest of each workspace stays private.

Thanks to [Jace W.](https://x.com/jacewbuilds/status/2123139482262335793) for asking for it:

> Even a manual "send this file to that bot" would cover the case I meant, with the rest of the workspace kept private.

:::try
Ask a bot that has a file another bot could use. For example, in a travel bot's conversation:

> Send Chef the itinerary, so it can plan the dinners around the trip.
:::

:::know
- What arrives is a copy. Neither bot can open the other's folder.
- Files go along with a message between bots, so it needs **Settings → Bots → Bots can message each other** switched on.
:::

::::

::::feature{id="usage-reports"}

OpenKumi is new, and the people who make it cannot see how it is used or where it breaks. From this release it can tell them, if you agree. It asks once, and sends nothing until you answer.

Only the server sends anything, and never what you or your bots write. **Settings → Privacy** shows what was sent and has the switch. On a computer without the app, `openkumi telemetry off` does the same.

![Settings, Privacy, on the computer. The switch "Send how OpenKumi is used and what goes wrong" is off, with a note that this server was started with sending switched off. Under it, two lists. Sent: which features are used, where OpenKumi's own code went wrong, the version and the kind of computer. Never sent: what you or your bots write, say or read, the names of your bots, files and automations, and addresses, sign-ins or anything from a bot's browser.](./privacy.webp "Settings → Privacy, with what is sent and what never is.")

:::know
- A no means nothing is ever sent.
- What is sent goes to PostHog, a company that stores this kind of data, on its servers in the EU.
- The documentation lists everything that can be sent.
:::

::::

## Also in this release

- **Documentation.** [docs.openkumi.ai](https://docs.openkumi.ai) is reorganised around setup, everyday use and security, with diagrams of how the app, the server and the bots connect. (#29)
