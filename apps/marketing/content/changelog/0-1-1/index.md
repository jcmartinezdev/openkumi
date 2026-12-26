---
version: 0.1.1
title: "Run your bots on OpenCode, and let their mail say an AI wrote it"
description: >-
  OpenKumi 0.1.1 adds OpenCode as an engine: install it, sign in to the model providers you want there, and a bot can run on the models OpenCode offers you, with only its OpenKumi tools. Mail your bots write in iCloud Mail, Gmail and Email now ends with one line, "Sent with OpenKumi, my AI assistant", in the language you read OpenKumi in, and one switch in Settings turns it off for every bot. Before you update says what happens to a line you wrote yourself.
seoDescription: "OpenKumi 0.1.1: run your bots on OpenCode with the providers you sign in to there, and bot mail ends with a line saying an AI wrote it."
publishedAt: 2026-12-26
intro: >-
  Hi, Kumi here. If you already use OpenCode, we can now run on it too, on the models you signed in to there. And when one of us writes an email for you, it ends the same way every time, in your language: Sent with OpenKumi, my AI assistant. Whoever reads it knows an AI helped, and you can switch the line off in one place.
summary:
  - "**OpenCode** is a new engine: a bot runs on the model providers you signed in to in OpenCode."
  - "**Only the bot's own tools**: OpenCode's shell, files and plugins stay off, and so do its free models."
  - "**Every mail a bot writes** ends with \"Sent with OpenKumi, my AI assistant\", in your language."
  - "**One switch** turns that line off for every bot and mailbox, on the computer and on the iPhone."
cover: ./opencode.webp
coverAlt: >-
  Settings → Providers in the desktop app: Codex, Grok and Antigravity not installed; Claude Code v2.1.0, Signed in · Max plan, switched on; OpenCode v2.6.6, Signed in · OpenRouter, switched on and picked. Beside the list, OpenCode's page: Signed in · OpenRouter, Runs on the models of your OpenCode login, through the OpenCode CLI installed on this computer. You sign in there, not here., then the program it uses, /opt/homebrew/bin/opencode.
features:
  - id: opencode
    title: Run your bots on OpenCode
    short: OpenCode
    on: [bots, computer, iphone]
    prs: [224, 225]
    docs: /setup/providers/
    docsLabel: What bots run on, in the docs
  - id: mail-line
    title: Every mail a bot writes says an AI wrote it
    short: The line at the end of mail
    on: [bots, computer, iphone]
    prs: [222]
    docs: /superpowers/#apple-calendar-and-icloud-mail
    docsLabel: Mail, in the docs
data: Your data stays as it is. Updating from 0.1.0 needs no step of its own.
---

::::feature{id="opencode"}

OpenKumi doesn't sell a model: your bots run on what you already have. Until now that meant Codex, Claude Code, Grok, Antigravity, a local model or an API. Many people already use OpenCode, which reaches models from many providers with one program and one sign-in each.

Now **OpenCode** is an engine too. Install it and sign in to the providers you want, in a terminal, with `opencode auth login`. OpenCode then shows in **Settings → Providers**, with the providers it is signed in to, switched on for bots. Pick **OpenCode** under a bot's **Runs on**, and the bot runs on it: on **Default**, or on any model OpenCode lists for you.

![Settings → Providers in the desktop app: Codex, Grok and Antigravity not installed; Claude Code, Signed in · Max plan, switched on; OpenCode v2.6.6, Signed in · OpenRouter, switched on and picked. Beside the list, OpenCode's page says Signed in · OpenRouter and Runs on the models of your OpenCode login, through the OpenCode CLI installed on this computer. You sign in there, not here., with the program it found, /opt/homebrew/bin/opencode.](./opencode.webp "OpenCode in Settings → Providers, signed in and ready for bots.")

A bot on OpenCode works with its own OpenKumi tools only, as on every other engine. OpenKumi starts OpenCode with its own shell, file, browser and plugin tools switched off, and without your personal OpenCode instructions, settings, skills and MCP servers. OpenCode's web search is used only when the bot's **Web search** is on.

:::phones[On the iPhone: Settings → Providers.]
![The iPhone's Providers page: Claude Code, Signed in · Max plan, and OpenCode, Signed in · OpenRouter, both switched on; Codex, Grok, Antigravity, local models and an OpenAI-compatible API are not set up, and each says how to set it up on the computer.](./opencode-iphone.webp)
:::

OpenCode came to OpenKumi from [Zac](https://github.com/Zaclovespenguins), the first person outside the project to add to it. Thank you, Zac.

:::try
Install [OpenCode](https://opencode.ai/docs/) 2.6.6 or later, run `opencode auth login` in a terminal, and press **Check again** in **Settings → Providers**. Then open a bot's settings and pick **OpenCode** under **Runs on**.
:::

:::know
- It needs OpenCode 2.6.6 or later on the computer that runs the bots, signed in to at least one model provider. What a bot uses counts against that provider, as if you used OpenCode yourself.
- OpenCode's free models are left out, because some of them train on what they are sent. On **Default**, OpenCode picks the model itself, from the providers you are signed in to.
- A bot on OpenCode reads pictures, but not PDFs, and it doesn't make pictures.
- Its conversations are kept by OpenCode and show in your own OpenCode session list. OpenKumi doesn't remove them.
- OpenCode runs as you on your computer, without a sandbox of the system's own: its tools are kept off by the settings OpenKumi starts it with, as [Known limits](https://docs.openkumi.ai/security/limits/) explains.
- It has been used with real models on Linux. On a Mac it has been tried with OpenCode 2.6.6, but not yet through a whole answer with a real model.
:::

::::

::::feature{id="mail-line"}

When a bot writes an email for you, whoever reads it should know an AI wrote it. Until now each mailbox of each bot had its own line for that, and they didn't agree: "Sent by Kumi, Alex's assistant" in iCloud Mail and Email, "Sent by Kumi, an assistant" in Gmail. The line was always in English, even under a note in Spanish, and it kept a bot's old name after you renamed it.

Now every bot ends the mail it writes, in iCloud Mail, Gmail and Email, with one line: **Sent with OpenKumi, my AI assistant**, as a phone adds "Sent from my iPhone". It is written in the language you read OpenKumi in: *Enviado con OpenKumi, mi asistente de IA* in Spanish, *Gesendet mit OpenKumi, meinem KI-Assistenten* in German.

![Travel's conversation: I've written to the hotel. The mail waits for your yes. Under it, a card from iCloud Mail, Travel needs you, asks Send this mail to Hotel Bairro Alto? and shows the mail, Late check-in on 27 March, which asks whether a check-in at about 23:30 is possible, signs off Kind regards, Alex, and ends with Sent with OpenKumi, my AI assistant. Under it, Don't send, Save as draft, Edit and Send.](./mail-card.webp "The mail waits on its card, and ends with the line.")

One switch turns the line off, or on again, for every bot and every mailbox: **Settings → General → End mail with "Sent with OpenKumi"** on the computer, **Settings → Mail** on the iPhone. A mail superpower's page shows the line, with **Change**, which takes you there. A bot can't leave the line out, but you can, when you press **Edit** on the mail's card.

![Settings → General on the computer, the Mail section: End mail with “Sent with OpenKumi”, switched on, and under it Mail your bots write ends with “Sent with OpenKumi, my AI assistant”, so whoever reads it knows an AI wrote it. For every bot and every mailbox.](./mail-setting.webp "One switch, for every bot and every mailbox.")

:::phones[On the iPhone: Settings → Mail.]
![The iPhone's Settings: the bots with their models, Order of the bots and Bots can message each other, then Mail, with End mail with “Sent with OpenKumi” switched on and the same words under it, then Providers, 2 connected.](./mail-setting-iphone.webp)
:::

:::try
Ask a bot with iCloud Mail, Gmail or Email to write to someone, and look at the end of the mail on its card.
:::

:::know
- The words of the line can't be changed. It is in English, Spanish, German, French or Brazilian Portuguese, as OpenKumi is.
- YouTube's line at the end of a video's description is still set on YouTube's own page: it isn't mail.
:::

::::

:::before[The line at the end of your bots' mail changes]
Mail your bots write now ends with "Sent with OpenKumi, my AI assistant" in place of the line each mailbox had, and a line you wrote yourself for a mailbox is no longer used. If you had switched the line off for any mailbox of any bot, it starts off for all of them: switch it on in **Settings → General** if you want it.
:::
