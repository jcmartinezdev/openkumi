---
version: 0.0.17
title: Your bots now write to you first
description: OpenKumi 0.0.17 lets a bot write to you without being asked. A few times a day it looks over your conversation, and when a deadline is close, something was left unfinished or something you wanted to know has happened, it tells you. On the iPhone you can now change a mail on its card before it goes, and reports from automations and subagents are cards that say what started them.
seoDescription: OpenKumi 0.0.17 brings proactive updates, where a bot writes to you when something needs you, mail you can edit on the iPhone, and reports as cards.
publishedAt: 2026-12-04
intro: Hi, Kumi here. Until today I only wrote when you asked me something, or when an automation you set up ran. Now, a few times a day, I look over our conversation, and when a deadline is close or something you were waiting for has happened, I tell you. Also new, you can change a mail on your iPhone before it goes, and reports read like notifications.
summary:
  - "**Bots write to you unasked** when something from your conversation needs you. It is on for your main assistant and off for every other bot."
  - "**On the iPhone, a mail a bot wants to send has Edit**, and the bot is told exactly what you sent."
  - "**Reports from automations and subagents are cards** that say what started them, folded to their first line."
cover: ./proactive-update.webp
coverAlt: Kumi's conversation in the desktop app. Under an answer about hotels in Lisbon, a message nobody asked for stands under the grey line "Proactive update, from Wednesday" and asks whether the passport has been renewed.
features:
  - id: proactive-updates
    title: A bot writes to you when something needs you
    short: Proactive updates
    on: [computer, iphone]
    prs: [122]
    docs: /proactive-updates/
  - id: edit-mail
    title: Change a mail before it goes, on the iPhone too
    short: Edit a mail on the iPhone
    on: [iphone]
    prs: [121]
    docs: /superpowers/#apple-calendar-and-icloud-mail
    docsLabel: Apple Calendar and iCloud Mail in the docs
  - id: report-cards
    title: Reports from automations and subagents, as cards
    short: Reports as cards
    on: [computer, iphone]
    prs: [120]
    docs: /automations/#runs
    docsLabel: Runs, in the docs
data: Your data stays as it is. Updating from 0.0.16 needs no step of its own.
---

::::feature{id="proactive-updates"}

You tell your bots things in passing: a parcel that should arrive on Thursday, a form due at the end of the month, a reply you are waiting for. Until now, it was up to you to bring them up again, or to set up an automation for each.

A few times a day, and whenever something it keeps an eye on comes due, OpenKumi now takes a look for the bot. A light model, the small one of whatever the bot runs on (Haiku, with Claude Code), reads what was said since the last look, the bot's notes and the list of things it keeps an eye on. **Most looks end with nothing to say.** When one has something, it shows up in the conversation as the bot's own message under a grey line, **Proactive update · from Wednesday**. The day takes you back to the message it is about, and the line says **looked it up** when the bot searched the web for it.

Answer it like any other message. If the matter is settled, press **Stop following this** under it and it is dropped.

:::phones[The same update on the iPhone, the switch in Kumi's settings, and what it keeps an eye on.]
![Kumi's conversation on the iPhone, ending in the proactive update about the passport, with Copy, React and Stop following this under it.](./proactive-update-iphone.webp)
![Kumi's settings on the iPhone, with the Proactive updates section: the switch, How often, Keeping an eye on, Recent looks and Look now.](./proactive-settings-iphone.webp)
![The page Keeping an eye on, with one thing coming up: Passport renewal, which Kumi looks at again on Monday.](./keeping-an-eye-on-iphone.webp)
:::

:::stats
- **4** updates a day at most, from each bot
- **22–8** no looks at night
- **30 min** of quiet after your last message
- **20 h** before the same matter comes up again
:::

:::try
It is already on for your main assistant. Mention something with a date in it, and see what comes back. To change how often it looks, open **Settings → Bots → your main assistant → Proactive updates**, or just say:

> Check in with me less often.
:::

:::know
- Each look counts toward the bot's usage, like anything else its model does.
- A look has none of the bot's tools, only web search when the bot has it on. It doesn't read your apps or do research by itself yet. It offers to.
- **How often** is Automatic, or anything from every other day to four times a day. On Automatic, the pace moves one step a week at most, following how you took that week's updates.
- Each bot's settings also show what it keeps an eye on and its recent looks, and **Look now** takes one on the spot.
- Nothing goes to your phone's notifications yet.
:::

![The Proactive updates section of Kumi's settings on the computer: the switch, How often set to Automatic, Keeping an eye on, Recent looks, and Look now beside when it last looked.](./proactive-settings.webp "A bot's Proactive updates on the computer, under Settings → Bots.")

::::

::::feature{id="edit-mail"}

When a bot asks before it sends a mail, its card on the iPhone now has **Edit**, as it had on the computer. It opens the mail full screen, where you change the subject and the text. **Done** puts your version on the card, with **Undo**, and **Send** or **Save as draft** use it.

Here Travel was asked to write to a hotel about a late check-in. The mail waits on its card, and before it goes, a line about the luggage and the taxi is added on the phone.

:::phones[Edit on the card, the whole mail to change, and the card with your version and Undo.]
![Travel's conversation on the iPhone, with a card from iCloud Mail asking "Send this mail to Hotel Bairro Alto?". The mail is shown whole, with Edit beside who it goes to.](./mail-card-iphone.webp)
![The Edit mail screen on the iPhone, with the subject and the text of the mail, the keyboard up, and Cancel and Done at the top.](./mail-edit-iphone.webp)
![The card again, now with the changed text, the line "You changed this mail" and Undo, above Don't send, Save as draft and Send.](./mail-changed-iphone.webp)
:::

On either device, the bot is now told the mail as you left it, word for word, so it knows what actually went. The mail stays in the conversation as it went, marked **You changed it before it went**.

:::phones[Sent, with your changes. Travel answers knowing what the mail said.]
![Travel's conversation after sending. The mail is folded under "iCloud Mail, Sent", with the line "You changed it before it went", and Travel says "Sent, the way you put it."](./mail-sent-iphone.webp)
:::

![The same card on the computer, in Travel's conversation, with Don't send, Save as draft, Edit and Send.](./mail-card.webp "On the computer, the card had Edit already.")

:::know
- Who it goes to (To, Cc, Bcc) can't be changed.
- Calendar events and other apps' cards can't be edited yet.
:::

::::

::::feature{id="report-cards"}

Every report from an automation run or a subagent is now a card, like a notification, on the computer and the iPhone. Beside the name is what started it and when it reported, such as "When Linear calls · 16:20". Folded, the card shows the report's first line. Click it for the whole report, or the arrow for the run.

![A Morning briefing card, weekdays at 07:30, folded to its first line, above Inbox's reply.](./report-card.webp "A morning briefing on the computer, folded to its first line.")

:::phones[The same report in Inbox's conversation on the iPhone.]
![Inbox's conversation on the iPhone, with the Morning briefing card: a clock tile, "Weekdays at 07:30", the first line of the report and an arrow to the run.](./report-card-iphone.webp)
:::

The tile on the left says what started it:

- the icon of the app it watches, or of the app that calls it
- a globe for a web page it watches
- a clock set to its time, or a loop for one that repeats
- the date for a one-off
- the subagent mark

A failed run or a paused watch is marked red and starts unfolded, and a paused watch links straight to its automation's settings.

::::

## Fixes

- **Mail cards on the computer.** Opening **Edit** and leaving the mail as it was marked it "You changed it before it went", and could drop a trailing space from a reply's subject. A mail you didn't change now goes exactly as the bot wrote it. (#121)

:::before[Your main assistant will start writing to you]
Proactive updates are on for it from the first start after updating. Every other bot has them off. To switch them off or have it look less often, open **Settings → Bots → your main assistant → Proactive updates**, or the bot's settings on the iPhone, or just ask it.
:::

## Also in this release

- **Website.** openkumi.ai was rebuilt around what the bots can do, with a new page on where your data goes and an updated privacy policy. (#119)
