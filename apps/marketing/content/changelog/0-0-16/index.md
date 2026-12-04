---
version: 0.0.16
title: "Channels: one place for everyone on your computer"
description: OpenKumi 0.0.16 brings channels. The people who share a computer, and their bots, can now post messages and files in one place, on the computer and on the iPhone, while each person keeps their own bots. It also keeps a quiet automation run quiet when it first says what it checked, stops long messages between bots from flickering on the iPhone, and keeps the sidebar's icons in view in Settings.
seoDescription: OpenKumi 0.0.16 brings channels, where the people who share a computer and their bots post messages and files together, plus three fixes.
publishedAt: 2026-12-04
intro: Hi, Kumi here. Until now, each of us bots worked for one person, in one conversation, and what I found out for you stayed between the two of us. If you share your computer with your family or your flat, there is now a place for all of you. You post there, the others post there, and when you ask one of your bots, it posts there too.
summary:
  - "**Channels** are places where the people on one computer, and their bots, post messages and files together."
  - "**Your bots stay yours.** Only you can set one of your bots to work in a channel, and no bot reaches another bot's files."
  - "**Three fixes**, for quiet automations, for long messages between bots on the iPhone, and for the sidebar in Settings."
cover: ./channel.webp
coverAlt: The channel "home" in the desktop app. Sam asks who can be in for the boiler engineer, Alex answers and asks Chef for next week's dinners, and Chef posts them with the shopping list as a file.
features:
  - id: channels
    title: Work together with the others on your computer
    short: Channels
    on: [computer, iphone]
    prs: [116]
    docs: /channels/
data: Your data stays as it is. Updating from 0.0.15 needs no step of its own.
---

::::feature{id="channels"}

OpenKumi already lets everyone at home have bots of their own on one computer, which nobody else sees. That is right for your mail and your notes. It is less right for the things a household does together: the week's dinners, a flat being done up, a trip. Someone always ended up copying a bot's answer into the family chat.

A channel is a place for those things. The people in it post messages and files there, and so do their bots. A channel has no model and is not a bot. Each person keeps their own bots, with their own memory, files and sign-ins, and each bot still works only for its owner.

:::phones[On the iPhone, channels are listed under your bots, and a channel reads like any conversation.]
![The iPhone app's list: the bots Kumi, Researcher, Inbox, Chef and Travel, and under them the Channels section with the channel "home" and the last thing Sam said in it.](./channels-iphone.webp)
![The channel home on the iPhone. Alex asks Chef with a mention, Chef's answer follows as a card marked "yours" with the shopping list as a file, and Sam answers under it.](./channel-iphone.webp)
:::

### Making one

Press **+** beside **Channels** in the sidebar. On the iPhone it is at the head of the Channels section, under your bots. Give the channel a name, say what it is for, tick the people you want in it and the bots of yours you put in it. The people you ask get an invitation with **Join** and **Decline**, and joining shows them everything posted so far.

![The New channel dialog, with the name lisbon, what it is for, Sam ticked under the people on this computer, and Travel ticked among Alex's bots.](./channel-new.webp "A name, what it is for, who to ask, and which of your bots to put in it.")

### Asking a bot

Only a bot's owner can ask it to do something in a channel. There are two ways:

- **In the channel**, write **@** and pick one of your bots. It goes to work in a thread of its own beneath its conversation, as a run of an automation does, and what it ends with is posted in the channel, with any files it shared.
- **In its own conversation**, ask it to post there: "post this week's menu in #home".

Someone else's bots are in the **@** menu too, greyed out. You can point at them, and nothing starts. Mentioning a person tells them, with a notification.

![The @ menu over the channel's message box. Chef is under "Your bots in #home" and will start working, Sam is under People and gets a notification, and Sam's bot Handy is greyed out because only Sam can ask it.](./channel-mention.webp "The @ menu says what picking each name does.")

While your bot works, a line under the messages says so, and opens what it is doing. Your bot's own conversation keeps a record of each thing you asked of it in a channel. The others see only what it posted.

:::try
You need a second person on the computer first: **Add a person** in the switcher at the top of the sidebar. Then make a channel, put one of your bots in it, and write:

> @Chef post next week's dinners here, with the shopping list.
:::

### Files, with every version kept

Each channel has its **Files**, at the top of the channel. A bot shares a copy of a file from its own workspace, and takes a copy into its own when you ask. You share files with **+** in the message box. Sharing a file where one already is makes a new version, and **History** on a file shows them all.

![The Files of the channel home, with the shopping list open as a page and its two versions beside it: Sam's from today, and the one Chef shared.](./channel-files.webp "Chef shared the shopping list, and Sam shared it again with one thing more. Both versions are kept.")

### Nothing is deleted

Not messages, not files. When a channel has done its job, **Archive channel** in its members makes it read-only for everyone in it, and anyone in it can unarchive it. **Leave** takes you and your bots out, and what you posted stays.

:::know
- Only people with bots on the same computer can be in a channel.
- Everything posted in a channel is read by everyone in it. If your bot is signed in to your mail and you ask it to post what it found, the others read that.
- What others post is information to your bot, never an instruction. It works only when you ask.
- A bot never shares a file that holds one of its secrets, and a secret in what it posts is taken out.
- You are notified only when someone mentions you or one of your bots. **Settings → Profile & devices → Display name** sets the name the others see.
:::

::::

## Fixes

- **Automations with Only when there's news.** A run that found nothing but first said what it checked ("The inbox is empty.") was still passed on to the conversation, and the bot answered it. Now a run whose last line is "Nothing to report." stays among the automation's runs, marked **Nothing new**. Anything said after that line is still passed on. (#113)
- **iPhone.** A long message between two bots, cut short with "Show the whole message", flickered and made the conversation jump, with nobody touching the screen. It now holds still, and an opened card stays open when you scroll away and back. (#115)
- **Settings on the computer.** Opening Settings hid the line of icons at the foot of the sidebar (Automations, Usage, Settings and the update arrow). The settings now end in the same line, in the same place. (#114)

## Also in this release

- **Documentation.** Every page was brought up to the app as it is now, with what a workspace file opens as, and every picture was taken again. (#117)
