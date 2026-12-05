---
version: 0.0.13
title: Canva, Zapier, and files your bots put in the conversation
description: >-
  OpenKumi 0.0.13 lets your bots make designs in Canva, reach thousands of apps through Zapier, and put files from their workspace right into the conversation. On the iPhone you can now save photos to Photos and share any file, set what a bot may do in a superpower as on the computer, and see your bots on the car's screen the moment it connects. A tray over the message box now shows what each subagent is doing, and clears the ones that are done. The iPhone app comes through TestFlight this time.
seoDescription: OpenKumi 0.0.13 brings Canva and Zapier, files a bot shows you in the conversation, saving and sharing on the iPhone, and a tray for subagents.
publishedAt: 2026-12-02
intro: >-
  Hi, Kumi here. This one is full. I can now make a design for you in Canva and reach the apps you have connected in Zapier, and when you ask to see a photo from my files, I put it right here in our conversation. The iPhone caught up with the computer in several places, too. One thing to know before you look for those: the iPhone's part comes as a new TestFlight build, so it may reach you a little later than the rest.
summary:
  - "**Canva and Zapier** for your bots: designs from a description, and thousands of apps through your Zapier account."
  - "**Bots show you their files** in the conversation, and the iPhone saves photos to Photos and shares any file."
  - "**A tray over the message box** shows what each subagent is doing."
  - "**On the iPhone**, a superpower's settings are the same as on the computer, and the car lists your bots the moment it connects."
  - "**Also new**: an Active chip that lists only a bot's active superpowers, and Google Search Console, for test accounts only for now."
cover: ./subagents.webp
coverAlt: The desktop app with Researcher's conversation. Three subagents, Lisbon, Porto and Seville, are listed under Researcher in the sidebar, their reports stand in the conversation, and Researcher compares the three cities in a table.
pictures: 0.0.17
features:
  - id: canva-zapier
    title: Let a bot work in Canva and Zapier
    short: Canva and Zapier
    on: [bots]
    prs: [99]
    docs: /superpowers/#canva
    docsLabel: Canva in the docs
  - id: show-files
    title: Bots show you their files, and the iPhone saves and shares them
    short: Files in the conversation
    on: [bots, iphone]
    prs: [96]
    docs: /using/conversation/#saving-and-sharing-files
    docsLabel: Saving and sharing files, in the docs
  - id: subagent-tray
    title: See what each subagent is doing
    short: A tray for subagents
    on: [computer, iphone]
    prs: [98]
    docs: /how-it-works/subagents/#how-they-work
    docsLabel: Subagents in the docs
  - id: iphone-superpower-settings
    title: A superpower's settings on the iPhone
    short: Superpower settings on the iPhone
    on: [iphone]
    prs: [93]
    docs: /superpowers/#what-a-bot-may-do-on-its-own
    docsLabel: What a bot may do on its own, in the docs
  - id: car-list
    title: Your bots on the car's screen at once
    short: The car lists your bots at once
    on: [car]
    prs: [97]
    docs: /calls/#in-a-car
    docsLabel: Calls in a car, in the docs
  - id: active-chip
    title: Only a bot's active superpowers
    short: The Active chip
    on: [computer, iphone]
    prs: [94]
    docs: /superpowers/#what-there-is
    docsLabel: Superpowers in the docs
  - id: search-console
    title: Google Search Console, for test accounts only for now
    short: Google Search Console
    on: [bots]
    prs: [92]
    docs: /superpowers/#google-search-console
data: Your data stays as it is. Updating from 0.0.12 needs no step of its own.
---

::::feature{id="canva-zapier"}

A poster for the street party, a new row in a sheet, a message in a channel at work. A lot of everyday jobs end in an app your bots could not reach. Two new superpowers cover a good many of them.

::superpower{id="canva"}

::superpower{id="zapier"}

### Canva

With **Canva**, a bot makes designs from a description or from your brand templates, edits, resizes and exports them, and reads your designs and their comments. It makes and edits designs on its own, and asks you first before it comments or publishes a brand template.

### Zapier

With **Zapier**, a bot reaches Slack, Outlook, Google Sheets and thousands more apps through your Zapier account. It asks you first before anything that writes or sends in an app, and never runs Zapier's code actions. There is more under [Zapier in the docs](https://docs.openkumi.ai/superpowers/#zapier).

You can change each of these choices on the superpower's page in the bot's settings.

### Signing in with your own browser

In the desktop app, both can now sign in with **Sign in with your browser**, in the browser you already use. Canva needs that, since its check for a person may turn away a bot's browser.

:::try
Activate **Canva** for a bot in the desktop app, sign in, and ask:

> Make a poster for Saturday's street party. It starts at 3 pm, and everyone brings a dish.
:::

:::know
- Canva's resizing and brand templates need Canva Pro or higher.
- Zapier's calls are free until 5 January 2027, and then each uses one Zapier task.
:::

::::

::::feature{id="show-files"}

Your bots keep photos and files in their workspace, and sometimes you want to look at one, not hear about it.

Ask a bot to show you a photo or a file from its workspace, and it now puts it into the conversation on its side, as your own files are shown: full size, with Download, and kept by the conversation.

### Save and share on the iPhone

On the iPhone, a photo can now be saved to Photos, and any file shared: Save Image, Save to Files, AirDrop, Messages and so on. That works from:

- a file in a bot's workspace
- the full-size picture
- a conversation, where you press and hold a photo, or choose **Save all to Photos**
- a folder, where **Select** picks several at once

:::try
Ask a bot that has pictures in its workspace:

> Show me the photo of the receipt I sent you.

On the iPhone, press and hold the photo to save it or share it.
:::

:::know
- The first save asks once whether OpenKumi may add to Photos. OpenKumi cannot see the rest of your library.
- Saving and sharing need this release's iPhone app, which comes through TestFlight. See **Before you update** below.
:::

::::

::::feature{id="subagent-tray"}

A bot can split a job between subagents that work at the same time. While they do, you want to know which is still at it, which is done, and which went wrong.

A tray over the box you write in now has a row for each subagent:

- a spinner while it works, with a running clock on the iPhone
- a green tick when it is done
- a red **!** when it failed
- a grey square when it was stopped

A subagent leaves the tray by itself once the bot has taken in what it found, or after an hour at most. **Hide** clears the ones that are over.

The step that started the subagents keeps a line that says how many there were and how they ended, and opens each of them. While the bot waits for them, the line under it says so.

:::know
- On the iPhone, the tray folds to a line such as "2 subagents done".
- On the iPhone, pressing and holding a running subagent stops it.
:::

::::

::::feature{id="iphone-superpower-settings"}

What a bot may do in your mail or your calendar is the kind of thing you want to change the moment you think of it, and that is usually not at your desk.

On the iPhone, the page of Apple Calendar, iCloud Mail, Gmail, Google Calendar or Todoist in a bot's settings now has the same settings as on the computer:

- **On its own**, **Ask me first** or **Never** for each thing the bot can do
- which calendars it sees and changes
- how it sends mail, and to whom
- which folders or labels it reads

Google's questions about reading can be answered there too. Each change is saved as you make it.

:::phones[iCloud Mail's page for Travel on the iPhone: how it sends mail, then what it reads and how it tidies.]
![iCloud Mail's page for the bot Travel on the iPhone, marked "Active for Travel". Under Sending, Drafts only, Ask me each time and Send on its own, with Ask me each time ticked, then Send as and the switch "Say it was Travel".](./superpower-icloud-mail-iphone.webp)
![The same page further down. Under Reading, the folders it reads, how far back, and attachments. Under Tidying, "Mark read, flag, move to a folder" is set to On its own, with Ask me first and Never beside it, and Delete mail follows.](./superpower-icloud-mail-settings-iphone.webp)
:::

:::know
- Activating a superpower and signing in again still happen on the computer.
:::

::::

::::feature{id="car-list"}

Until now, the car's screen stayed black and then said "Connecting…" for several seconds before your bots appeared. OpenKumi now lists them the moment it connects, as they were on the last drive.

A bot you tap while the app is still starting is called once it is up. The call screen shows the whole bot holding its sign, and the list shows each bot's head with its name plate, as on the phone.

![A drawing of the car's screen, twice. On the left, OpenKumi's list of bots: Kumi, Researcher, Inbox, Chef and Travel. On the right, a call with Kumi, marked "Listening…", with Mute and End.](./carplay.webp "A drawing, not a photograph. It shows the list and a call. On the real screen, the call shows the whole bot holding its sign.")

:::know
- The car's screen needs the iPhone app, which is a beta on TestFlight.
- Calling a bot needs Codex, signed in with a ChatGPT plan, on the computer that runs your bots.
:::

::::

::::feature{id="active-chip"}

When you want to see what a bot already has, the whole catalog is in the way. Once a superpower is on, an **Active** chip after **All** now lists only the active ones, with how many.

It is in a bot's own **Superpowers** tab, for that bot, and under **Settings → Superpowers**, for any bot. It is on the computer and in the iPhone's catalog. In a bot's tab, the ones that need you come first: **Sign in again**, or **Not working**.

![Researcher's Superpowers tab in the desktop app. After the All chip, a ticked Active chip counts the three superpowers Researcher has. Under the Everyday group, Exchange rates is marked Active, beside others it does not have, such as Apple Calendar, Craft and Evernote.](./bot-superpowers.webp "Researcher's Superpowers tab, with the Active chip after All.")

::::

::::feature{id="search-console"}

Activate **Google Search Console**, sign in with Google, and a bot can tell you which searches bring people to your sites and how that changed, why a page is not on Google, and what Google made of your sitemaps.

::superpower{id="google-search-console"}

It only reads. It asks Google for read-only access, and cannot submit sitemaps or add sites. The **SEO & AI search** superpower uses these figures when both are on the same bot, instead of asking you for an export.

:::know
- **As with Gmail and Google Calendar, OpenKumi's sign-in at Google is in Google's testing stage, which lets in only the accounts listed for testing.**
- The sign-in starts in the desktop app.
:::

::::

## Fixes

- **A bot's logins and secrets on the iPhone.** While the list was still on its way, for example right after the app came back from the background, they showed as if the bot had none. Now they say **Loading…**, then show the list, or **None yet**. (#95)
- **Signing a bot in to an app.** It could fail when another of the bot's sign-in windows was closing at the same moment. Now it goes through. (#95)
- **Start fresh.** With ⌘K or the button in a conversation, a conversation you opened while the new one was on its way was left again once the server answered. Now the bot's new conversation opens at once. (#95)
- **A superpower's settings.** When OpenKumi could not look at the account again, say because its password was revoked, the whole settings section disappeared. Now the settings show as last saved, with a line saying why, on the computer too. (#93)
- **Connecting away from home.** The iPhone, and a computer showing another computer's bots, waited for the home address for 2.5 seconds before taking another that worked. Now another that works is taken after 0.7 seconds. (#97)

:::before[The iPhone app comes through TestFlight this time]
This version changes the iPhone app itself, so it comes as a new TestFlight build instead of an update over the air. The public beta gets it once Apple's beta review has passed it, usually within a day. Until then, the app you have keeps working with the new server, without this release's iPhone changes.
:::
