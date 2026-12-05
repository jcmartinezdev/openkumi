---
version: 0.0.8
title: Bots stay signed in, and host your game night
description: >-
  OpenKumi 0.0.8 keeps your bots signed in to the sites they use. A sign-in now survives the server restarting, and when a site signs a bot out anyway, the bot signs in again by itself with a login from its vault, without the AI ever seeing the password. A new superpower, Game night, turns a bot into a game host for trivia, guess the celebrity and six more games. When a connection drops, the apps notice sooner and say "Syncing…" while they catch up, and you can now change a bot's id.
seoDescription: OpenKumi 0.0.8 keeps bots signed in to the sites they use, adds the Game night superpower, notices a dropped connection sooner, and lets you change a bot's id.
publishedAt: 2026-11-27
intro: >-
  Hi, Kumi here. The most tiresome part of working in a browser was being signed out: most sites forgot me whenever the server restarted, and someone had to sign me in again. Now my sign-ins are kept, and where a site signs me out anyway, I sign in again with a login from my vault, without ever seeing the password. And for when the work is done, I have learned to host a game night.
summary:
  - "**Bots stay signed in** when the server restarts, and sign in again by themselves with a login from their vault."
  - "**Game night** makes a bot the host of eight games: on your own, with a room around one screen, or out loud on a call."
  - "**A dropped connection is noticed sooner**, and the apps say **Syncing…** while they catch up."
  - "**A bot's id can be changed**, and the old id still reaches it."
  - "**In use** marks the address a device is connected through."
cover: ./secrets.webp
coverAlt: Travel's Secrets tab in the desktop app. Under Logins is alex@example.com at ryanair.com, whose password is entered only on www.ryanair.com. Under Secrets is amadeus, a flight search key sent only to api.amadeus.com. Each has Show, Change and Remove.
pictures: 0.0.17
features:
  - id: logins
    title: Bots stay signed in, and sign in again by themselves
    short: Logins
    on: [computer, iphone]
    prs: [71]
    docs: /secrets/#logins
  - id: game-night
    title: Game night
    short: Game night
    on: [bots]
    prs: [72]
    docs: /superpowers/#what-there-is
    docsLabel: Superpowers in the docs
  - id: syncing
    title: A dropped connection is noticed sooner, and you see the catch-up
    short: Syncing…
    on: [computer, iphone]
    prs: [70, 73]
    docs: /connections/#staying-on-the-best-address
    docsLabel: Staying on the best address, in the docs
  - id: change-id
    title: Change a bot's id
    short: Change a bot's id
    on: [computer, iphone]
    prs: [68]
    docs: /setup/bots/#its-id
    docsLabel: A bot's id, in the docs
  - id: in-use
    title: See which address is in use
    short: The In use mark
    on: [computer, iphone]
    prs: [69]
    docs: /connections/#the-settings
    docsLabel: The connection settings, in the docs
data: Your data stays as it is. Updating from 0.0.7 needs no step of its own.
---

::::feature{id="logins"}

A bot that checks your flight every two hours has to be signed in to the airline at three in the morning too, when nobody is there to sign it in. Two things now keep it there.

### Sign-ins are kept

A bot's browser now keeps the sign-ins that sites hold only until the browser closes. So a bot is no longer signed out every time the server restarts.

### A login, for when a site signs it out anyway

A login is a user name and password for one site, kept in the bot's vault. When the site signs the bot out, the bot signs in again with it. OpenKumi fills in the form itself, only on that site, so the AI never sees the password.

A bot gets a login in one of three ways:

- you add it under **Settings → Bots → the bot → Secrets → Logins**
- the bot asks you for it, with a card in the conversation
- you sign in by hand in the bot's browser, and answer **Save this login?**

Logins work in automations and subagents too, where nobody is there to sign in.

:::try
Pick a site one of your bots uses and has been signed out of before. Sign in by hand in the bot's browser, and answer **Save this login?** when it asks.
:::

:::know
- A login cannot answer a two-factor code, a CAPTCHA or a passkey, and "Continue with Google" is not supported yet.
- A signed-in bot can do anything the account can. Read [A saved login is the whole account](https://docs.openkumi.ai/security/limits/#a-saved-login-is-the-whole-account) before you save one.
:::

::::

::::feature{id="game-night"}

Not everything a bot does has to be work. A new superpower makes a bot the host of a game, drawn as a game screen in the conversation.

::superpower{id="game-night"}

There are eight games:

- trivia night
- guess the celebrity
- 20 Questions
- two truths and a lie
- guess the movie
- describe it
- draw it, where you send a photo of your drawing and the bot guesses
- a murder mystery dinner

### Three ways to play

- **On your own**, by answering on cards.
- **With a room around one screen**, where each question has a clock and a button that shows the answer.
- **On a call**, where the bot's voice hosts out loud.

:::try
Switch it on for a bot under **Settings → Superpowers**. It needs no sign-in. Then say:

> Let's play trivia.
:::

:::know
- Guests cannot answer from their own phones yet.
- A game on a call needs what every call needs: Codex, signed in with a ChatGPT plan, on the computer that runs your bots.
:::

::::

::::feature{id="syncing"}

You take your phone out of your pocket, open the app, and nothing new is there, though a bot answered ten minutes ago. A connection can die without closing, on a phone that was put away or a computer that slept, and the apps took it for a living one.

Now they notice. When an app has heard nothing from the server for 45 seconds, or comes back to the front, it checks the connection, and reconnects if no answer comes within 5 seconds.

While they catch up, the apps show **Syncing…** where they showed **Reconnecting…**: on the iPhone as a small pill at the top of the chat and in the strip over the bot list, on the computer in the toast.

:::stats
- **45 s** of silence before an app checks
- **5 s** for the server to answer
- **19 KB** for a catch-up, down from 91 KB
:::

A catch-up is smaller because the superpower catalog is no longer part of it. The screens that show the catalog fetch it when they open.

::::

::::feature{id="change-id"}

A bot's id comes from the name you first give it, and used to stay that way. A bot made as "Assistant" and renamed "Scheduler" was still `assistant` to the other bots.

Now you can change it, with **Change id** under **Settings → Bots → the bot → Identity → Id**, on the computer and the iPhone. You can also ask your main assistant to. The bot's folder, conversation, automations, webhooks and secrets move with it, and the old id still reaches it.

![A bot's Identity section on the computer: the name Chef, its id chef with the button Change id beside it, and What it is for: plans the week's meals and the shopping.](./bot-identity.webp "Change id, beside a bot's id on the computer.")

:::phones[On the iPhone, the id is under Identity in a bot's settings.]
![Kumi's settings on the iPhone: its mascot marked Main assistant, then Identity with Name, Look, What it is for and Id, which is kumi, and Rules from you under it.](./bot-settings-iphone.webp)
:::

:::know
- A bot cannot change its id while it is working or on a call.
- On its next turn, a bot on Claude Code or Grok starts a new conversation with its engine, from the conversation as OpenKumi keeps it.
:::

::::

::::feature{id="in-use"}

A computer can be reached at several addresses: at home, over Tailscale, from the internet. The address a device is connected through now has a green **In use** mark: on the computer under **Settings → Environments**, and on a server's page in the iPhone's **Settings**.

On the iPhone, **Connection → Through** also shows the address itself.

::::

## Fixes

- **A bot's browser.** Most sites signed the bot out whenever the server restarted, because Chrome drops session-only sign-ins when it closes. These sign-ins are now kept. (#71)
- **After a phone was put away or a computer slept.** A connection that had died still counted as connected, so nothing new came in until the system closed it. It is now noticed within a minute, or right away when the app comes back to the front. (#73)
- **The iPhone's chat screen.** It did not say "Reconnecting…", only the bot list did. Now the chat shows it too. (#70)
- **Settings → Environments on the computer.** An address was marked "In use" when it was only answering for another computer. Now only the address the window is connected through is marked. (#69)

## Also in this release

- **Working on OpenKumi.** A superpower can say what a call's voice is told (`call` in `superpower.json`), and `show_page` takes `data` for a page made to be filled in. (#72)
