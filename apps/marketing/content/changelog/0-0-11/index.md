---
version: 0.0.11
title: Your bots can work in your calendar, your mail and your home
description: >-
  OpenKumi 0.0.11 lets your bots work in your calendar, your mail and your home. A bot can now use Apple Calendar and iCloud Mail, and for each thing it can do there, such as sending a mail or deleting an event, you choose whether it does it on its own, asks you first on a card, or never does it. With Home Assistant or Homey, a bot can tell you what is on, open or locked at home and switch things for you. The Automations page now lists automations under the bot that does each, and Gmail and Google Calendar are in this release too, but for now Google lets only a few test accounts sign in.
seoDescription: OpenKumi 0.0.11 brings Apple Calendar and iCloud Mail, a choice of what a bot may do on its own, Home Assistant and Homey, and Automations listed by bot.
publishedAt: 2026-12-01
intro: >-
  Hi, Kumi here. This is the release where you can let one of us into your calendar and your mail. You decide, thing by thing, what a bot does on its own and what it has to ask you about first, and when it asks, you see exactly what it wants to do before anything happens. Two new superpowers reach your home as well. Gmail and Google Calendar are here too, but I should be straight with you: for now, Google lets only a few test accounts sign in.
summary:
  - "**Apple Calendar and iCloud Mail** for a bot, signed in with an app-specific password that the bot itself is never given."
  - "**On its own, Ask me first or Never**, chosen for each thing a bot can do in an app. When it asks, a card shows what it wants to do."
  - "**Home Assistant and Homey** let a bot tell you what is on, open or locked at home, and switch things for you."
  - "**The Automations page** lists every automation under the bot that does it."
  - "**Gmail and Google Calendar** are in, but for now Google lets in only the accounts listed for testing."
cover: ./mail-card.webp
coverAlt: Travel's conversation in the desktop app. Asked to write to a hotel about a late check-in, Travel says the mail waits for a yes. Under it, a card from iCloud Mail asks "Send this mail to Hotel Bairro Alto?" and shows the whole mail, with Don't send, Save as draft, Edit and Send.
pictures: 0.0.17
features:
  - id: apple-calendar-mail
    title: Let a bot work in Apple Calendar and iCloud Mail
    short: Apple Calendar and iCloud Mail
    on: [bots]
    prs: [83]
    docs: /superpowers/#apple-calendar-and-icloud-mail
  - id: action-settings
    title: Choose what a bot may do in an app, and answer it on a card
    short: What a bot may do on its own
    on: [computer, iphone]
    prs: [83, 85]
    docs: /superpowers/#what-a-bot-may-do-on-its-own
    docsLabel: What a bot may do on its own, in the docs
  - id: smart-home
    title: Check and control your home with Home Assistant or Homey
    short: Home Assistant and Homey
    on: [bots]
    prs: [81, 82]
    docs: /superpowers/#home-assistant
    docsLabel: Home Assistant in the docs
  - id: automations-by-bot
    title: Automations, listed under the bot that does each
    short: Automations by bot
    on: [computer, iphone]
    prs: [80]
    docs: /automations/#making-one
    docsLabel: Automations in the docs
  - id: gmail-google-calendar
    title: Gmail and Google Calendar, for test accounts only for now
    short: Gmail and Google Calendar
    on: [bots]
    prs: [85]
    docs: /superpowers/#gmail-and-google-calendar
data: Your data stays as it is. Updating from 0.0.10 needs no step of its own.
---

::::feature{id="apple-calendar-mail"}

A bot that cannot see your calendar does not know your week, and one that cannot read your mail needs you to paste things in. **Apple Calendar** and **iCloud Mail** are two new superpowers that let a bot work in both, as far as you allow.

::superpower{id="apple-calendar"}

::superpower{id="icloud-mail"}

### Signing in

You activate either one on a bot with an app-specific password that you make for it at Apple. The popup says how, and what to call it. OpenKumi signs in with the password before keeping it, keeps it encrypted in the bot's private folder, and never gives it to the bot.

### In your calendar

- The bot sees only the calendars you pick, and changes only the ones you allow.
- It can be kept to when you are busy, with no titles, places or people.
- It adds, changes and deletes events, and invites people, as you choose.

### In your mail

The bot reads the folders you pick, and never marks a mail as read. What happens to a mail it writes is your choice:

- **Drafts only**.
- **Ask me each time**, which is the default. The mail is on a card, where you can change it before it goes.
- **Send on its own**, to you and the people you list, up to a daily limit.

The picture at the top of this page is such a card: Travel wrote to a hotel, and the mail waits for a yes.

:::try
In the desktop app, open **Settings → Superpowers**, pick **Apple Calendar** and choose **Activate superpower** for a bot. Once it is active, ask that bot:

> What is on my calendar tomorrow?
:::

:::know
- Both are set up in the desktop app. The iPhone answers their cards.
- Contacts and repeating events are not in yet.
:::

::::

::::feature{id="action-settings"}

Letting a bot into an app raises one question at once: what will it do there without asking? From this release, you decide that yourself.

A superpower that can change things in an app now lists what it can do there. On its page in the bot's settings, you choose for each thing:

- **On its own**
- **Ask me first**
- **Never**

OpenKumi holds the bot to your choice, not the bot's instructions. A mail or a web page that tells a bot to do something you set to **Never** cannot make it happen.

### When a bot asks first

With **Ask me first**, the bot's call puts a card over the box you write in. The card shows what the bot wants to do: a mail as it would go, an event before and after. The bot is marked **Needs you**, and your phone gets a notification. Nothing happens until you press, and then OpenKumi does exactly what the card showed.

A run of an automation asks the same way, and goes on without waiting for you.

:::phones[The same mail waiting on the iPhone. Edit on the phone's card came later, in 0.0.17.]
![Travel's conversation on the iPhone, with a card from iCloud Mail: "Travel needs you", "Send this mail to Hotel Bairro Alto?", the mail itself, a line saying Travel asks because Sending is set to "Ask me each time", and Don't send, Save as draft and Send.](./mail-card-iphone.webp)
:::

:::know
- Apple Calendar, iCloud Mail, Gmail, Google Calendar and Todoist have these settings.
- If a bot of yours uses Todoist, one default changes with this release. See **Before you update** below.
:::

::::

::::feature{id="smart-home"}

"Did I leave the garage open?" is a question for someone who can look. A bot with **Home Assistant** or **Homey** can tell you what is on, open or locked, switch and dim lights, set the heating, and more.

::superpower{id="home-assistant"}

::superpower{id="homey"}

### Home Assistant

This one works through your own Home Assistant and its Model Context Protocol Server integration. Activating asks for your Home Assistant's address, and you sign in inside the bot's browser, best as a user who is not an administrator. The bot sees only the devices you expose to Assist.

### Homey

Homey goes through Homey's own service, so it works away from home too. It needs a Homey Pro or Homey Cloud. There is more about it under [Homey in the docs](https://docs.openkumi.ai/superpowers/#homey).

:::try
Activate one of the two for a bot, then ask it:

> Is anything still on or open at home?
:::

:::know
- For Home Assistant, plain `http` is accepted only for an address in numbers at home. A name needs `https`.
- Homey's sign-in has not yet been finished with a real Homey account, and it may not work with a free one.
- Both tell the bot to ask before it unlocks a door, opens a garage door or a gate, or switches an alarm off, and never to do those in an automation. That is an instruction to the bot, not a lock.
:::

::::

::::feature{id="automations-by-bot"}

Once several bots each have a few automations, one long list stops telling you who does what. The **Automations** page now has a section for each bot, in the sidebar's order, with how many automations it has and how many runs a week they come to.

Each automation is one line: when it runs, when it runs next and how its last run went, with **Run now** and its switch beside it. Sections fold away, and the computer remembers which. An automation's runs are on its own page.

![The Automations page on the computer. Under Kumi, Inbox, Chef and Travel, each with its head and a count, their automations are listed one per line, with when each runs, when it runs next, how the last run went and a switch.](./automations.webp "Five automations, under the four bots that do them.")

An automation whose last run failed or was missed, or whose watch could not look, is also listed under **Needs a look** until a run goes well.

:::phones[The iPhone shows the same sections.]
![The Automations page on the iPhone, with the same automations under Kumi, Inbox, Chef and Travel, each with when it runs, when it runs next and a switch.](./automations-iphone.webp)
:::

::::

::::feature{id="gmail-google-calendar"}

**Gmail** and **Google Calendar** work as iCloud Mail and Apple Calendar do, with the same settings. A bot can search, read and write mail, and see and change events.

::superpower{id="gmail"}

::superpower{id="google-calendar"}

You activate one, sign in with Google in your own browser, and that is all. There is nothing to set up at Google: OpenKumi brings its own Google client.

Google also asks you itself before a bot reads what other people sent or made, and before the first mail to someone. Where one of your settings already had the bot ask, your yes on that card is passed on to Google, so you are asked once.

:::know
- **For now, OpenKumi's sign-in at Google is in Google's testing stage, which lets in only the accounts listed for testing. Google stops anyone else.**
- The sign-in starts in the desktop app. The iPhone answers the cards.
:::

::::

:::before[If a bot uses Todoist]
It now asks you on a card before it deletes tasks or projects. Adding, completing and changing stay on its own. To let it delete on its own again, set **Delete tasks and projects** to **On its own** on Todoist's page in the bot's settings.
:::

## Also in this release

- **Documentation.** Pictures of the app on 25 pages, and 21 new diagrams of how things work. (#84)
