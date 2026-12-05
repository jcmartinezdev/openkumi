---
version: 0.0.12
title: Emoji reactions, and each bot's automations on a tab of their own
description: >-
  OpenKumi 0.0.12 lets you and your bots react to messages with an emoji. Put 👍, ❤️ or 🎉 on a bot's reply, on the computer or the iPhone, and the bot hears of it with the next thing you say, without being set to work. Now and then a bot puts one on what you said, too. On the computer, each bot's settings now have an Automations tab of their own, and on the iPhone the bots' heads on the Automations page are bigger.
seoDescription: OpenKumi 0.0.12 adds emoji reactions to messages, an Automations tab in each bot's settings on the computer, and a fix for empty superpower settings.
publishedAt: 2026-12-02
intro: >-
  Hi, Kumi here. Sometimes all a reply of mine needs is a thumbs up, and sometimes a thumbs down says more than a paragraph. Now you can put an emoji on what I said. It does not set me to work: I hear of it the next time we talk. Now and then I will put one on something you said, too.
summary:
  - "**React to a bot's reply** with 👍 👎 ❤️ 😂 🎉 or 🙏. It sets nothing going and costs nothing."
  - "**Bots react too**, now and then, with an emoji on something you said."
  - "**Each bot's settings have an Automations tab** on the computer, and the bots' heads are bigger on the iPhone's Automations page."
  - "**One fix**, for a superpower's settings page that could stay empty."
cover: ./bot-automations.webp
coverAlt: The Automations tab of Kumi's settings in the desktop app, between Superpowers and Secrets, with a 2 on the tab. It lists two automations, "What's new in OpenKumi" and "Sort new issues", each with when it runs and a switch, under a New automation button.
pictures: 0.0.17
features:
  - id: reactions
    title: React to a message with an emoji
    short: Reactions
    on: [computer, iphone]
    prs: [90]
    docs: /using/conversation/#reactions
  - id: bot-automations-tab
    title: A bot's automations, on a tab of their own
    short: A bot's Automations tab
    on: [computer]
    prs: [88]
    docs: /automations/#making-one
    docsLabel: Automations in the docs
  - id: bigger-heads
    title: Bigger heads on the iPhone's Automations page
    short: Bigger heads on the iPhone
    on: [iphone]
    prs: [89]
data: Your data stays as it is. Updating from 0.0.11 needs no step of its own.
---

::::feature{id="reactions"}

Not every reply needs an answer. Sometimes you want to say "good, thanks" or "not like this" and get on with your day, without starting the bot on another round of work.

Under a bot's reply, **React** offers six emoji: 👍 👎 ❤️ 😂 🎉 🙏. On the computer, it is the smiley beside **Copy** when the pointer is over the reply. The one you pick stays under the reply. Press it to take it off, or pick another.

:::phones[React, under a reply on the iPhone, opens the row of six.]
![Kumi's conversation on the iPhone. Under a reply, beside Copy, React has been pressed, and a row offers thumbs up, thumbs down, a heart, a laughing face, a party popper and folded hands.](./reactions-iphone.webp)
:::

### What the bot makes of it

A reaction sets nothing going and costs nothing. The bot is told of it with the next thing said to it, and takes a 👎 as a sign to do it differently.

### Bots react too

A bot can also put an emoji on your message now and then: 🎉 for good news, or ❤️ when you thank it. When that is all there is to say, it writes nothing else and is not marked **New**.

:::try
Press **React** under a reply you liked and pick 👍. Nothing happens, and that is the point. The bot hears of it with your next message.
:::

:::know
- Reactions show on every device.
- Pages, reports, messages between bots and calls take no reactions yet.
:::

::::

::::feature{id="bot-automations-tab"}

When you are setting up one bot, what it does by itself belongs in front of you too, beside its superpowers and its secrets.

On the computer, a bot's settings now have an **Automations** tab between **Superpowers** and **Secrets**, with its count on the tab. It lists the bot's automations as the Automations page does: when each runs next, how its last run went, **Run now** and its switch. It also says how many runs a week they come to. The picture at the top of this page shows Kumi's tab.

**New automation** there starts one for that bot.

:::know
- The **Bot** tab no longer has its automations section.
:::

::::

::::feature{id="bigger-heads"}

On the iPhone's **Automations** page, each bot's head beside its name is now as big as under **Settings → Bots**, and in line with its name. The name is larger and easier to read, too.

:::phones[The Automations page on the iPhone, a section per bot.]
![The Automations page on the iPhone. Kumi, Inbox, Chef and Travel each head a section with their mascot's head beside the name, and their automations are listed under them with a switch each.](./automations-iphone.webp)
:::

::::

## Fixes

- **A superpower's settings page.** After activating Apple Calendar, and sometimes iCloud Mail, Gmail or Google Calendar, its page in the bot's settings showed no settings, with no calendars, folders or choices of what the bot may do, and kept asking the account again and again. Now the settings show. (#87)
