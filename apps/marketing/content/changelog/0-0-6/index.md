---
version: 0.0.6
title: Your bots in your own order, and a model for each automation
description: OpenKumi 0.0.6 lets you put your bots in your own order, run each automation on a model of its own, and start new bots on what your main assistant runs on. Away from home, the apps now reach your computer over https only, Tailscale included.
seoDescription: OpenKumi 0.0.6 lets you order your bots, gives each automation a model of its own, and reaches your computer over https only away from home.
publishedAt: 2026-11-24
intro: >-
  Hi, Kumi here. This release puts things where you want them: you can list us bots in your own order, give an automation a lighter or a stronger model than its bot has, and a bot you make now starts on what I run on. One change needs you, if you reach your computer over Tailscale: away from home, the apps now connect over https only.
summary:
  - "**Your bots in your own order**, the same on the computer and the iPhone."
  - "**An automation can run on a model of its own**: a light one for a check that runs every hour, a strong one for hard work."
  - "**New bots start on what your main assistant runs on**, not on the first engine in the list."
  - "**Away from home, the apps connect over https only**, Tailscale included. That is what lets the iPhone reach your computer over Tailscale."
  - "**Add address…** is now in each computer's menu on the desktop."
cover: ./kumi-hello.webp
coverAlt: The desktop app with Kumi's conversation open. In the sidebar, the bots Kumi, Researcher, Inbox, Chef and Travel are listed under the word Bots, which has two arrows beside it to change their order.
pictures: 0.0.17
features:
  - id: order-of-bots
    title: Put your bots in order
    short: Order of the bots
    on: [computer, iphone]
    prs: [49]
    docs: /setup/bots/#the-order-of-your-bots
  - id: automation-model
    title: A model for each automation
    short: A model per automation
    on: [computer, iphone]
    prs: [50]
    docs: /automations/#the-model-it-runs-on
    docsLabel: The model it runs on, in the docs
  - id: new-bots-engine
    title: New bots run on what Kumi runs on
    short: What new bots run on
    on: [computer, iphone]
    prs: [47]
    docs: /setup/providers/#choosing-what-a-bot-runs-on
    docsLabel: Choosing what a bot runs on, in the docs
  - id: https-away
    title: Away from home over https, Tailscale included
    short: https away from home
    on: [computer, iphone, server]
    prs: [48]
    docs: /connections/#away-from-home
    docsLabel: Away from home, in the docs
  - id: add-address
    title: Add an address on the desktop
    short: Add address… on the desktop
    on: [computer]
    prs: [51]
    docs: /connections/#several-addresses
    docsLabel: Several addresses, in the docs
data: Your data stays as it is. Updating from 0.0.5 needs no step of its own.
---

::::feature{id="order-of-bots"}

Once you have a handful of bots, the one you talk to most is rarely the first one you made. You can now choose how the sidebar and the iPhone app list them:

- **Date created**: as they were made, the oldest first.
- **Last message**: the one you last talked with first.
- **My own order**: drag a bot into place. On the iPhone, hold it, then drag. From the keyboard, **Alt** with the up or down arrow moves it.

The choice is in the arrows over the list, which on the iPhone are in the top bar, and in **Settings → General → Order of the bots**. It is kept with your bots on the server, so the computer and the phone list them the same way. The app now opens on the first bot as listed.

:::phones[The arrows in the iPhone's top bar open the three ways to list your bots.]
![The iPhone app's list of bots with the menu Order of the bots open over it. Date created is ticked, and under it are Last message and My own order, each with a line that says what it does.](./order-of-bots-iphone.webp)
:::

:::try
Click the arrows beside **Bots** in the sidebar, choose **My own order**, and drag the bot you use most to the top. Then look at the list on your phone.
:::

::::

::::feature{id="automation-model"}

An automation that looks at your inbox every hour does not need the same model as one that does hard work once a week. An automation still follows its bot's model, unless you now give it one of its own. That can be a model from any provider that is ready, with how hard it thinks.

Pick it under **Model** on the automation's page, or ask the bot.

![The New automation page on the computer: the bot Kumi, the name Weekend weather, the prompt, and Model set to Same as Kumi. At the foot is the switch Only when there's news, which came in a later release.](./automation-new.webp "Model, on an automation's page. Here it follows its bot.")

:::try
Open an automation and choose a model under **Model**, or just ask the bot:

> Check my inbox every hour, on Haiku.
:::

:::know
- The subagents a run starts use the same model as the run.
- The bot still tells you what came of the run on its own model.
:::

::::

::::feature{id="new-bots-engine"}

A new bot used to start on the first engine in the list, which was Codex even when your main assistant runs on Claude Code. Now it gets the main assistant's engine, model and reasoning effort, whether you make the bot or ask the main assistant for one.

**Settings → General → New bots run on** now starts as **Same as Kumi**. An engine you name there still comes first.

![Settings, General on the computer. Run on is set to Same as Kumi, with the switches Web search and Show the browser window for new bots under it, and below them the sections Notifications and Confirmations.](./settings-general.webp "What a new bot runs on, under Settings → General.")

::::

::::feature{id="https-away"}

Your bots run on your computer, and your phone goes wherever you go. How the two reach each other away from home is now one rule for every device.

Plain http is used only on this computer and your home network. Anywhere else, Tailscale included, a device connects through an https address that you add. On Tailscale that is a name such as `https://mac-mini.tail1234.ts.net`, once HTTPS is on in your tailnet and `tailscale serve` points at port 4317.

This is what lets the iPhone reach your computer over Tailscale: iOS blocked plain http to `.ts.net` names. The server no longer hands out Tailscale addresses, and it closes connections that come straight from Tailscale or the internet.

![Settings, Environments on the computer. Under Other computers, the Mac mini is connected via the home network at 192.168.1.20:4317. Its list of addresses is open, with that one address, a box to type another, and a note that plain http works only on the home network.](./environments-remote.webp "A computer's addresses, with room for an https one for away from home.")

:::know
- A plain http Tailscale address stops working with this version. Add an https address on each device.
- At home, the iPhone app can now also use plain http to names ending in `.lan`, `.home`, `.internal` or `.home.arpa`.
:::

::::

::::feature{id="add-address"}

Each computer under **Settings → Environments → Other computers** has **Add address…** in its **⋯** menu. It opens that computer's addresses, as in the picture above, with the cursor in the field for a new one, such as an https name.

::::

:::before[If you use Tailscale or the iPhone app]
- **If you reach your computer over Tailscale**, a plain http Tailscale address stops working with this version. Add an https address on each device. [Away from home](https://docs.openkumi.ai/connections/#away-from-home), in the docs, says how.
- **On the iPhone**, this version changes the app itself, so it comes as a new TestFlight build instead of an update over the air. The public beta gets it once Apple's beta review has passed it, usually within a day. Until then, the app you have keeps working with the new server.
:::
