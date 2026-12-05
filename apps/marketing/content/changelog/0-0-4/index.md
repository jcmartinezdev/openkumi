---
version: 0.0.4
title: See what your bots use, and what it would have cost
description: OpenKumi 0.0.4 adds a Usage page, in the desktop app and on the iPhone. It shows how many tokens your bots' models used, what the same tokens would have cost as API calls at list prices, and how much of your Claude and ChatGPT plan limits is used. On a computer with more than one person, every bot is now told that it shares the computer, and a bot's browser refuses the OpenKumi servers on it.
seoDescription: OpenKumi 0.0.4 adds a Usage page with tokens, cost as API calls and plan limits, and keeps bots on a shared computer away from its OpenKumi servers.
publishedAt: 2026-11-23
intro: Hi, Kumi here. We bots run on the plan you already pay for, and until now you could not see how much of it we use. The new Usage page counts our tokens and says what they would have cost as API calls. That figure is a way to compare, not a bill. I was also told how to behave on a computer I share with other people's bots.
summary:
  - "**A Usage page** shows the tokens your bots' models used, by provider, model and bot, on the computer and the iPhone."
  - "**Cost as API calls** is what the same tokens would have cost at list prices, not what you pay on a plan."
  - "**Plan limits** show how much of your Claude and ChatGPT plans is used, and when each starts over."
  - "**On a shared computer**, every bot is told it works for its own person alone, and its browser refuses the OpenKumi servers there."
cover: ./usage.webp
coverAlt: The Usage page in the desktop app, for the last 30 days. Three boxes show the tokens used, the cost as API calls at list prices and how much was read from cache. Below are the plan limits for Claude Code, a chart of each day, and the totals by provider.
pictures: 0.0.17
features:
  - id: usage
    title: "Usage: what your bots used, and what it would have cost"
    short: Usage
    on: [computer, iphone]
    prs: [41]
    docs: /using/usage/
  - id: shared-computer
    title: Bots on a shared computer
    short: Bots on a shared computer
    on: [bots]
    prs: [40]
    docs: /security/bots/#no-commands-no-key
    docsLabel: What a bot can reach, in the docs
data: Your data stays as it is. Updating from 0.0.3 needs no step of its own.
---

::::feature{id="usage"}

Your bots run on a plan with limits, and a busy bot or an automation that runs often can eat into them without you noticing. Until now, OpenKumi could not tell you which bot used what.

The new **Usage** page can. It is in the desktop app's sidebar, and on the iPhone under **Settings → Usage**. Pick the last **24 hours**, or the last **7**, **30** or **90 days**, and it shows:

- **Tokens.** How many your bots' models used, by provider, model and bot.
- **Cost as API calls.** What the same tokens would have cost as API calls at list prices. It is not what you pay on a plan.
- **Plan limits.** How much of your Claude and ChatGPT plan limits is used, and when each starts over.

:::phones[The same numbers on the iPhone, under Settings → Usage.]
![The Usage page on the iPhone, set to 30 days: tokens used, "Cost as API calls" at list prices, and the plan limits for Claude Code, with bars for the 5-hour session, the week and the week for Opus only, each with when it starts over.](./usage-iphone.webp)
:::

:::try
Open **Usage** in the sidebar, pick **7 days**, and look under the bots for the one that used the most.
:::

:::know
- The cost is a way to compare, and to see what a plan is worth to you. A plan costs what it costs, however much of it you use.
- The count starts with this version. What your bots used before is not known.
- To price models other than Claude, OpenKumi fetches LiteLLM's public price list from GitHub, at most once a day, when Usage is opened. Setting `OPENKUMI_PRICES_URL` to nothing switches that off.
:::

::::

::::feature{id="shared-computer"}

Since 0.0.3, several people can have bots on one computer. This release tells the bots so, and keeps each person's bots further away from everyone else's.

- **Every bot is told.** Once a computer has more than one person, every bot on it is told that it shares the computer, and that it works for its own person alone.
- **Servers are out of reach.** A bot's browser and `web_fetch` now refuse OpenKumi's own server, and everyone else's on that computer, at `localhost`, names ending in `.localhost`, `127.0.0.1` and `::1`. A bot's browser starts again when someone is added, so the new person's server is kept out too.
- **Codex's memories are switched off.** Codex keeps them once for the computer's account, and would carry them from one bot to another.

:::know
- This is about the names a computer goes by for itself. At another of its addresses, such as its address on your network, only the key keeps a bot out.
:::

::::
