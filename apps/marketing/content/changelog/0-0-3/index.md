---
version: 0.0.3
title: Bots for everyone in the house
description: OpenKumi 0.0.3 lets someone else who uses your computer have bots of their own, which you do not see and which do not see yours. The iPhone app is now a public beta on TestFlight that anyone can join, and the first bot of a new OpenKumi is called Kumi instead of Assistant. The first start after updating moves your data into a folder under your name, once.
seoDescription: OpenKumi 0.0.3 gives everyone on one computer bots of their own, opens the iPhone app as a public beta on TestFlight, and names the first bot Kumi.
publishedAt: 2026-11-23
intro: Hi, Kumi here. Yes, Kumi. Until this release I was called Assistant, and from 0.0.3 the first bot of a new OpenKumi carries my name. The bigger news is for homes where several people use one computer. Each of you can now have bots of your own on it, kept apart in the app, though not from whoever controls the computer's account.
summary:
  - "**Someone else who uses your computer can have bots of their own**, which you do not see and which do not see yours."
  - "**The iPhone app is a public beta on TestFlight**, open to anyone."
  - "**The first bot is called Kumi** instead of Assistant. Bots you already have keep their names."
  - "**The first start moves your data** into a folder under your name, once."
cover: ./pair.webp
coverAlt: The Devices section of a person's settings on the computer. Let other devices connect is on, and Pair a device shows a code, this computer's address and a QR code. The text says that whatever is paired with the code sees Alex's bots, and nobody else's.
pictures: 0.0.17
features:
  - id: people
    title: Bots for everyone in the house
    short: Bots for each person
    on: [computer, server]
    prs: [36, 38]
    docs: /environments/#bots-for-someone-else-in-the-house
    docsLabel: Bots for someone else in the house, in the docs
  - id: iphone-beta
    title: The iPhone app is a public beta on TestFlight
    short: iPhone public beta
    on: [iphone]
    prs: [32, 33]
    docs: /environments/#on-an-iphone
    docsLabel: The iPhone app, in the docs
  - id: kumi
    title: The first bot is called Kumi
    short: The first bot is Kumi
    on: [server]
    prs: [35]
    docs: /getting-started/
    docsLabel: Your first bot, in the docs
data: The first start moves your data into a folder under your name, once. An older OpenKumi started on the moved data does not start, and says the data is newer.
---

::::feature{id="people"}

A computer at home is often shared, but so far an OpenKumi had one owner, and every bot on it was theirs. A partner or a flatmate had no way to have bots of their own there.

Now someone else who uses your computer can have bots of their own, which you do not see and which do not see yours. Each person gets a server, a data folder and a port of their own on that computer, and pairs their own computer or phone with it.

Add someone in the desktop app under **Settings → Environments → People on this computer**, or in a terminal:

```sh
openkumi people add <name>
```

`openkumi start` now starts everyone's servers.

:::try
In 0.0.3, open **Settings → Environments → People on this computer** and add a name. In today's app, the same is **Add a person** in the switcher at the top of the sidebar, which came with 0.0.5. Then that person pairs their own computer or phone with their server.
:::

:::know
- People are kept apart in the app, not from whoever controls the computer's account. Someone who can log in to that account can read every person's folder.
- Everyone's bots use that computer's Claude Code, Codex and Grok sign-ins, so they share the same plans.
:::

::::

::::feature{id="iphone-beta"}

The iPhone app is now a public beta on TestFlight, Apple's app for trying apps before they reach the App Store. Anyone can [join the beta](https://testflight.apple.com/join/dvcBQvNu) from their iPhone.

The [privacy policy](https://openkumi.ai/privacy) is linked from the app's welcome and from its settings.

:::phones[A bot's conversation in the iPhone app.]
![Kumi's conversation on the iPhone. A question about the front page of Hacker News, one step, and the answer as a table of five stories, above the message box.](./conversation-iphone.webp)
:::

:::know
- It is a beta, and it is not in the App Store.
- The app runs no bots itself. It is paired with a computer that runs yours.
:::

::::

::::feature{id="kumi"}

The bot OpenKumi makes when you have none is now called Kumi instead of Assistant. Bots you already have keep their names.

![Settings, Bots, on the computer. Kumi is first, marked Main assistant, with the line "Everyday questions and tasks, and the first stop for anything new". Researcher, Inbox, Chef and Travel follow, each with what it is for and what it runs on.](./bots-list.webp "Kumi, the first bot and the main assistant, in Settings → Bots.")

::::

:::before[When you update from 0.0.2]
The first start moves your data from `~/.openkumi` into `~/.openkumi/people/<your name>/`, once. After that, each conversation's next turn starts its engine's session again from the transcript, once.

An older OpenKumi started on the moved data says the data is newer and does not start, instead of starting empty.
:::

## Also in this release

- **For people working on OpenKumi.** Run from the repository, OpenKumi now keeps its data in `~/.openkumi-dev` and uses port 4417, so it can run beside an installed release. Changes reach `main` only through pull requests with signed commits. (#34, #37)
