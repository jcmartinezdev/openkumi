---
version: 0.0.19
title: A bot can now follow T3 Code until the work is done
description: >-
  OpenKumi 0.0.19 lets a bot hand coding work to T3 Code and follow the thread until it is done, with no model running while it waits; the bot tells you when the work ends or needs you. You choose where a bot's new Typefully posts go, and in the car a call shows and rings the moment you tap a bot. It also starts Kumi on a model you are signed in to, and reads Google Calendar around the events Google keeps from assistants. The iPhone app comes through TestFlight this time, as Before you update explains.
seoDescription: OpenKumi 0.0.19 lets a bot follow a T3 Code thread until it is done, with no model running, and sets where new Typefully posts go.
publishedAt: 2026-12-07
intro: >-
  Hi, Kumi here. When I hand a coding job to T3 Code, I no longer sit in our conversation waiting for it, or guess when to look. I start the thread, OpenKumi keeps an eye on it, and I'm woken when it's done or when it needs you. Nothing runs on my side meanwhile, so a long job costs me nothing. Also new: you decide where my Typefully posts go, and in the car you hear me ring the moment you tap.
summary:
  - "**A bot can hand coding work to T3 Code** and tell you when it is done, or when the agent needs you, with no model running while it waits."
  - "**You choose where a bot's new Typefully posts go**: your drafts, your queue, or out at once."
  - "**In the car, a call shows and rings the moment you tap a bot.**"
  - "**On a Mac, OpenKumi installs with Homebrew.**"
  - "**Kumi starts on a model you have**, also when Codex is not set up."
cover: ./follow-done.webp
coverAlt: >-
  Kumi's conversation in the desktop app. Under "Have T3 Code fix the failing date test in the website project, and tell me when it's done." is a T3 Code card, Done, for the thread "Fix the failing date test", ended 16:25, after 3 min. Kumi says it started the thread and is following it. A line says the thread waits for you, and Kumi says the agent wants to run npm install. A second line says the thread is done, and Kumi says the test now uses UTC and all 214 tests pass, on the branch fix/date-test.
features:
  - id: follow
    title: Hand coding work to T3 Code, and hear back when it is done
    short: Follow T3 Code
    on: [bots, computer, iphone]
    prs: [135, 136]
    docs: /superpowers/#t3-code
    docsLabel: T3 Code in the docs
  - id: typefully
    title: Choose where a bot's new Typefully posts go
    short: Typefully posts
    on: [computer, iphone]
    prs: [137]
    docs: /superpowers/#typefully
    docsLabel: Typefully in the docs
  - id: car-ring
    title: In the car, a call starts the moment you tap
    short: CarPlay rings
    on: [car]
    prs: [133]
    docs: /calls/#in-a-car
    docsLabel: Calls in the car, in the docs
  - id: homebrew
    title: Install the Mac app with Homebrew
    short: Homebrew
    on: [computer]
    prs: [139]
data: Your data stays as it is. Updating from 0.0.18 needs no step of its own.
---

::::feature{id="follow"}

A coding agent can take a while. Until now, a bot that handed work to T3 Code either waited for it in the conversation, with its model running the whole time, or set itself a reminder for a guess at when the work would be done. Now the bot starts the thread and has OpenKumi follow it. No model runs while OpenKumi follows it, for up to a week. The bot is woken, and tells you, when the work is done, when the agent stops for your approval or a question, and if the thread can no longer be followed.

The thread shows as a card in the bot's conversation, and the card changes as the work goes on: **Following**, **Needs you** while the agent waits for you in T3 Code, then **Done**. **Stop following** on the card ends it. Following goes on after OpenKumi restarts.

:::phones[On the iPhone, the same card, here while the agent waits for an answer in T3 Code.]
![Kumi's conversation on the iPhone, with the T3 Code card marked Needs you: Fix the failing date test, Thread in T3 Code, followed since 16:21, It waits for an approval or an answer from you in T3 Code, and Followed from your computer. No model runs while it waits, beside Stop following. Under it Kumi says the agent wants to run npm install before it runs the tests.](./follow-iphone.webp)
:::

Signing a bot in to T3 Code is clearer too. T3 Code's page asks for a pairing code, and OpenKumi now says where to get one, before the sign-in and beside the page: in T3 Code, **Settings → Sharing & access**, then **Create link** under **Authorized clients**. There is no address to give. The MCP URL that T3 Code shows is for other apps, and OpenKumi finds T3 Code by itself.

:::try
Open a bot's settings, then **Superpowers → T3 Code**, and press **Activate superpower**. Make a pairing code in T3 Code as above, paste it on T3 Code's page in the bot's browser, and choose **Supervised**. Then:

> Have T3 Code fix the failing date test in the website project, and tell me when it's done.
:::

:::know
- T3 Code has to be open on the computer that runs your bots.
- OpenKumi looks at the thread about every 45 seconds. The bot is told the agent waits for you at most once every five minutes: if it stops again sooner, the bot hears of it at the first look after those five minutes, if the agent is still waiting then.
- The bot can't answer the agent's questions or approvals. You do that in T3 Code, and the bot tells you when there is one.
- OpenKumi stops following after a week, after a day without reaching T3 Code, or when the sign-in runs out, and the bot is told.
- So far, work can be followed in T3 Code and in no other superpower.
- On the iPhone, the card comes with the new TestFlight build.
:::

::::

::::feature{id="typefully"}

Until now, a bot decided by itself whether a post it wrote in Typefully stayed a draft, took a slot in your queue or went out. Now you choose where a post goes when nobody names a time. On the superpower's page, under **New posts**: **Drafts**, where every post starts, **Your queue**, which takes the next free slot, or **Published right away**. OpenKumi puts such a post there itself. Ask for a draft, or name a time, and the bot does that instead.

![The Typefully page of Kumi's settings. Under New posts: Drafts, marked Default, "Kumi leaves each post in your Typefully drafts. You schedule or publish it yourself."; Your queue, picked, "Kumi shows you each post on a card first. Once you say yes, it takes the next free slot in your Typefully queue."; and Published right away. At the foot: When you name a time, or ask for a draft, Kumi does that instead. Under What Kumi may do: Write and change drafts on On its own, and Schedule posts and Publish right away on Ask me first.](./typefully-settings.webp "Where new posts go, above what the bot may do.")

What the bot may do has a setting each, under **What Kumi may do**. Writing and changing drafts, and commenting on them, it does on its own. Scheduling a post, publishing one at once, deleting a draft and changing your posting times ask you first, unless you set them to **On its own**. When the bot has to ask, a post that would be scheduled or published waits on a card with its words on each platform and when it goes, and **Save as draft** keeps it in your drafts instead.

![Under "Write a post about our new release for X and LinkedIn." Kumi says the post is on a card for X and LinkedIn. The card, Kumi needs you · Typefully, asks "Schedule this post?": When, The next free slot in your queue; X, a thread of two posts; LinkedIn, one post. At the foot: Kumi asks because you set schedule posts to "Ask me first" in Typefully, and Not now, Save as draft and Schedule it.](./typefully-card.webp "A post bound for your queue waits for your yes, or goes to your drafts.")

:::phones[On the iPhone: where new posts go, and the same card.]
![The Typefully page of Kumi's settings on the iPhone: Active for Kumi, then New posts with Drafts, Your queue ticked, and Published right away, then the start of What Kumi may do.](./typefully-settings-iphone.webp)
![Kumi's conversation on the iPhone with the card "Schedule this post?", the posts for X and LinkedIn, and Not now, Save as draft and Schedule it.](./typefully-card-iphone.webp)
:::

:::try
Open a bot's settings, then **Superpowers → Typefully**, and choose **Your queue** under **New posts**. Then:

> Write a post about our new release for X and LinkedIn.
:::

:::know
- Choosing your queue or **Published right away** while scheduling or publishing is set to **Never** switches that to **Ask me first**. Setting it to **Never** sends new posts back to drafts.
- Changing the words of a post that is already scheduled counts as scheduling, since it changes what goes out.
- So far this was tried against a stand-in for Typefully, not a real account.
- On the iPhone, **New posts** and **Save as draft** come with the new TestFlight build.
:::

::::

::::feature{id="car-ring"}

A bot tapped in CarPlay could leave the list on the screen for two or three seconds before its call showed, and it wasn't clear the tap had worked. Now the call's screen comes up at the tap and says the bot is being called, and you hear it ring. Setting a call up still takes a few seconds. When the ringing stops, the bot is on the line and listening.

:::know
- It comes with the new iPhone build in TestFlight. CarPlay needs the iPhone beta and iOS 26.4 or later, and calls need Codex on a ChatGPT plan.
- It hasn't been tried in a real car yet.
:::

::::

::::feature{id="homebrew"}

If you install your Mac apps with Homebrew, OpenKumi is there now:

```sh
brew install --cask jcmartinezdev/openkumi/openkumi
```

Each release updates it there by itself. The app also keeps updating itself from **Settings → About**, so `brew upgrade` leaves it alone unless you add `--greedy`.

:::know
- For a Mac with Apple silicon, as the app is.
- winget and the AUR are ready too, and wait on their accounts being set up.
:::

::::

## Fixes

- **Kumi's first model.** On a computer with only Claude Code, Grok or a local model set up, Kumi started on Codex and said "Connect a model to start chatting" until its model was changed under the message box. Kumi now moves to a model you are signed in to, as long as you haven't picked one and it has never answered. An install where Kumi is stuck like that moves on the first start of 0.0.19. (#140)
- **Google Calendar.** Since 6 December, Google refuses to list any stretch of time that holds an event organised at a company whose rules keep its events from assistants, so a bot read nothing of those days. A bot now reads around them: the events it may see as usual, and the rest as busy, with something Google won't show. (#134)
- **Google Calendar.** The same refusal made OpenKumi take the calendar for read-only, and it switched **Changes it** off. It no longer does. See Before you update. (#134)
- **Updating another computer.** In the window the update arrow opens, updating the computer the window shows could fail with "cannot be reached right now, or is too old", while **Settings → About** updated it fine. That computer is now asked over the window's own connection, as Settings asks it. (#132)

:::before[If you use the iPhone app or Google Calendar]
- **On the iPhone**, this version changes the app itself, for CarPlay, so it comes as a new build in TestFlight's public beta once Apple's beta review passes it, instead of an update over the air. Until you install it, the app you have keeps working with 0.0.19 on your computer, but it doesn't show the card of a thread a bot follows, and it shows OpenKumi's note to the bot about it as plain text.
- **If a bot could change a Google calendar**, and Google's refusal above reached it since 6 December, its **Changes it** switch for that calendar was turned off. After updating, open the bot's settings, then **Superpowers → Google Calendar**, and switch **Changes it** on again.
:::

## Also in this release

- **GitHub.** The README is rewritten for people who arrive from a post: what OpenKumi is, how to start in three steps, and where to get help. (#138)
