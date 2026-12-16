---
kind: vs
featured: true
title: "OpenKumi vs Grok Bot: your own bots, free, on the AI you already pay for"
seoTitle: "OpenKumi vs Grok Bot: a free, open-source alternative"
description: >-
  OpenKumi runs your bots on your own computer, free and open source, on the Claude, ChatGPT or
  Grok plan you already have. Grok Bot is a cloud service from SpaceXSI (formerly xAI), from $30 a
  month, that picks the model for you and puts all your bots on one shared computer.
seoDescription: >-
  OpenKumi vs Grok Bot: a free, open-source alternative that runs your bots on your own computer,
  on the AI plan you already pay for. Prices, models, privacy.
publishedAt: 2026-12-16
checkedAt: 2026-12-16
rival:
  name: Grok Bot
  site: https://grok.com/product/bot
  logo: { tile: '#17171c', color: '#ffffff' }
card: ./card.png
answer: >-
  OpenKumi runs your bots on your own computer, free and open source, on the Claude, ChatGPT or
  Grok plan you already pay for or a model on your computer, and you pick the model for each bot.
  Each bot gets its own files, browser and vault, and there is no OpenKumi account or cloud. Grok
  Bot is a paid cloud service, from $30 a month, that picks the model for you and puts all your bots
  on one shared computer in the US. Its edge is for teams: bots in Slack, Teams and video calls,
  working while every computer of yours is off.
chooseOpenKumi:
  - You already pay for Claude, ChatGPT or Grok. Your bots run on that plan, or on a free model on
    your own computer, with no second subscription.
  - You want to pick the model for each bot and each automation, and see what each one used.
  - You want each bot kept to itself, with its own files, browser sign-ins and vault, so the bot that
    reads your mail cannot use what your shopping bot signed in to.
  - You want to decide, app by app and action by action, what a bot does on its own, asks you first
    or never does.
  - You want your conversations, memory and files on your own computer, with no account and no
    cloud in between.
  - Your household shares a computer. Everyone gets bots of their own, and channels to work in
    together.
  - You want to read the code or change it. OpenKumi is on GitHub under the MIT License.
chooseRival:
  - Your bots must keep working while every computer of yours is off, and you would rather pay for a
    cloud computer than keep one of your own on.
  - Your team works in Slack or Microsoft Teams and wants shared bots there, with single sign-on.
  - You want a bot in your Google Meet, Zoom or Teams calls (Super, at $100 a month, and above).
rows:
  - topic: price
    rival: >-
      From $30 a month: Premium ($30), Super ($100) or Ultra ($200) on The X Subscription, on top of
      any other AI plan you pay for. No free plan.
  - topic: models
    rival: >-
      Grok Bot picks the model for each task and does not show which. There is no model picker, and
      a team's list of allowed models does not apply.
  - topic: account
    rival: >-
      A Grok Build (formerly Cursor) account with SpaceXSI.
  - topic: data
    rival: >-
      Conversations and memory on SpaceXSI's servers; files and browser sign-ins on its cloud
      computer, in the US.
  - topic: bots
    rival: >-
      About 50 per account, each with its own memory, all on one shared computer. Grok Bot's docs:
      "Do not use separate Bots as a security boundary."
  - topic: browser
    rival: >-
      One browser for all your bots: a sign-in made for one is there for every one.
  - topic: secrets
    rival: >-
      One Vault for the account, every item open to every bot. In the app's chats a bot can see a
      saved card's number and security code.
  - topic: apps
    rival: >-
      Connectors and any MCP server, connected for the whole account: an app you connect is there
      for all your bots.
  - topic: automations
    rival: >-
      Routines on a schedule or when an app calls. Approvals asked for by work you did not start
      lapse after about 30 minutes.
  - topic: runs
    rival: >-
      SpaceXSI's cloud computer, with apps for Mac, Windows, Linux, iPhone, iPad and Android.
  - topic: asleep
    rival: >-
      Keeps working on the cloud computer.
  - topic: people
    rival: >-
      Team plans, priced per seat, with roles, single sign-on and admin controls.
  - topic: talk
    rival: >-
      The Grok Bot apps, X Chat, **@bot** on X, Slack and Microsoft Teams.
  - topic: voice
    rival: >-
      Voice chat in its apps. Bots join Meet, Zoom and Teams calls on Super, Ultra and team plans.
faq:
  - question: Is OpenKumi a good alternative to Grok Bot?
    answer: >-
      Yes. OpenKumi gives you the same kind of bots: each with a job, its own browser, automations,
      and apps such as Notion, Todoist, and iCloud Mail and Calendar. They run on your own computer, on the AI
      plan you already pay for, and OpenKumi itself is free. Grok Bot is the better fit only when
      your bots must run while all your computers are off, or your team needs them in Slack, Teams
      or video calls.
  - question: Is OpenKumi free?
    answer: >-
      Yes, free and open source under the MIT License. Your bots use the Claude, ChatGPT or Grok plan
      you already pay for, an API key you pay for by use, or a model on your own computer, which
      costs nothing to run. Grok Bot starts at $30 a month (Premium on The X Subscription) and has no
      free plan.
  - question: Can I choose which model Grok Bot uses?
    answer: >-
      No. Grok Bot picks a model for each task, its own or another provider's, and does not tell you
      which. Even a team's list of allowed models does not apply to it. In OpenKumi you pick: each
      bot has a **Runs on** and a **Model** setting, each automation can use a model of its own, and
      **Stats → Usage** shows what each one used.
  - question: Are my bots kept apart in Grok Bot?
    answer: >-
      No. All your bots in Grok Bot share one cloud computer, with its files, browser sign-ins and
      Vault, and an app you connect is connected for all of them. Grok Bot's own documentation says:
      "Do not use separate Bots as a security boundary." In OpenKumi each bot has its own workspace,
      Chrome profile and vault, and cannot reach another bot's files.
  - question: Can OpenKumi use my Grok plan?
    answer: >-
      Yes, when your plan includes Grok Build. Install Grok Build on the computer that runs your
      bots, sign in with `grok login`, and any bot can run on Grok. Its use counts against your plan,
      as if you used Grok Build yourself, and you can still put other bots on Claude, ChatGPT or a
      local model. See [What bots run on](https://docs.openkumi.ai/setup/providers/).
  - question: Where does my data go?
    answer: >-
      With OpenKumi, conversations, memory and files stay on your computer, and there is no OpenKumi
      account or cloud. What a bot works on goes to the AI provider you chose and to the apps it
      uses, and a call sends your voice, the last few messages and the bot's answers to OpenAI. With
      Grok Bot, conversations and memory are kept on SpaceXSI's servers, and files and
      sign-ins on its cloud computer in the US. [Where your data goes](https://openkumi.ai/your-data)
      shows each path OpenKumi's data takes.
  - question: Do my bots keep working when my laptop is closed?
    answer: >-
      Yes, when OpenKumi runs on a computer that stays on, such as a Mac mini set to log in by
      itself or a Linux box (the server can run alone, with no screen). Your laptop and iPhone
      connect to it. If the only computer running OpenKumi sleeps, its automations do not run
      meanwhile. When it wakes, some catch up and others, such as one set for a time of day long
      gone, are marked as missed: [Automations](https://docs.openkumi.ai/automations/#a-time) has
      the rules. Grok Bot's bots work on its cloud computer, so they keep going either way.
  - question: Can bots join my video calls?
    answer: >-
      Grok Bot's can, in Google Meet, Zoom and Microsoft Teams, on Super, Ultra and team plans.
      OpenKumi's cannot yet. You can call an OpenKumi bot yourself, from the computer, the iPhone or
      the car (CarPlay, with the iPhone beta), on a ChatGPT plan.
  - question: Is there an Android app?
    answer: >-
      Not for OpenKumi yet. It has apps for Mac, Windows and Linux, and an iPhone app in public beta.
      Grok Bot has an Android app and runs on the iPad too.
  - question: Can Grok Bot run on my own computer?
    answer: >-
      No. Grok Bot runs only on SpaceXSI's computers; with your permission, a bot can run a command
      on your desktop. OpenKumi is the other way round: it runs only on computers of yours.
sourceUrls:
  - https://grok.com/product/bot
  - https://grok.com/news/grok-bot-1-0
  - https://grok.com/news/x-subscription
  - https://grok.com/pricing
  - https://docs.grok.com/x-subscription/pricing
  - https://grok.com/news/designing-grok-bot
  - https://grok.com/news/cursor-is-now-grok-build
  - https://grok.com/product/download
  - https://grok.com/product/bot/changelog
  - https://docs.grok.com/grok-bot/faq
  - https://docs.grok.com/x-subscription/grok-bot
  - https://docs.grok.com/grok-bot/how-grok-bot-works
  - https://docs.grok.com/grok-bot/computer-and-apps
  - https://docs.grok.com/grok-bot/vault
  - https://docs.grok.com/grok-bot/routine-triggers
  - https://docs.grok.com/grok-bot/initiative
  - https://docs.grok.com/grok-bot/mcp
  - https://docs.grok.com/grok-bot/chat-and-collaboration
  - https://docs.grok.com/grok-bot/meetings
  - https://docs.grok.com/grok-bot/team-bots
  - https://docs.grok.com/grok-bot/mobile
  - https://docs.grok.com/grok-bot/tag-on-x
  - https://docs.grok.com/grok-bot/security
  - https://docs.grok.com/grok-bot/security/bot-computers
  - https://docs.grok.com/grok-bot/security/data-and-privacy
---

## Your plan, your model

OpenKumi does not sell you AI. Each bot runs on what you already have: Claude through Claude Code,
your ChatGPT plan through Codex, Grok through Grok Build, a model in Ollama or LM Studio on your own
computer, or any OpenAI-compatible API. You choose for each bot and for each automation, so a quick daily
check can run on a small, cheap model and a long piece of research on the best one you have.
**Stats → Usage** shows what each bot used, by provider and model, and how much of your Claude and
ChatGPT plans is gone.

Grok Bot makes that choice for you. Its documentation says there is no model picker: for each task
it picks a model, one of SpaceXSI's own or another provider's, and does not show which one answered.
A team that allows only certain models finds that its list does not apply to Grok Bot.

## What it costs

:::stats
- **$0** for OpenKumi, on the plan you already have
- **$300** a year, at the least, for Grok Bot
:::

OpenKumi is free. A bot on Claude Code, Codex or Grok Build counts against the plan you already pay
for, and a bot on a local model costs nothing at all.

Grok Bot comes with The X Subscription: Premium at $30 a month ($300 paid by the year), Super at
$100 and Ultra at $200. There is no free plan, and the $8 Plus plan does not include it. If you
already pay for Claude or ChatGPT, that is at least $300 a year on top. Its bots also draw on the same weekly allowance as
your Grok chats and Grok Build, and work past it is paid for with prepaid credit.

## Each bot kept to itself

In OpenKumi a bot has its own workspace folder, its own Chrome profile and its own vault, encrypted
on your computer. Its file tools cannot reach another bot's folder, and it uses a secret from its
vault by name while OpenKumi puts the value in. For every app you give a bot, you choose what it may
do there: on its own, ask you first, or never (a few things, such as deleting mail, always ask).
OpenKumi holds the bot to that itself, so a mail or a web page that tells the bot
otherwise changes nothing.

Grok Bot gives one computer to each person, not to each bot. All your bots share its files, its
browser sign-ins and your Vault of logins and cards, and you cannot keep an item to one bot. Apps
are connected for the whole account: to keep one app away from a bot, you disconnect it from every
bot. In the app's chats, a bot can see a saved card's number and security code. Grok Bot's own
documentation puts it plainly: "Do not use separate Bots as a security boundary."

## No account, no cloud

OpenKumi has no account to make and no cloud of its own. Conversations, memory and files stay on
the computer that runs your bots. What a bot works on goes to the AI provider you chose, and to the
apps and sites it uses, and a call sends your voice, the last few messages and the bot's answers to
OpenAI. [Where your data goes](https://openkumi.ai/your-data) shows each path.

With Grok Bot, conversations, memory and routines are kept on SpaceXSI's servers, and files and
browser sign-ins on its cloud computer in the US. With Privacy Mode on, they are not used for
training. Choosing how long things are kept, and keeping all processing in the US, are Enterprise
features.

## Working while you are away

OpenKumi's automations run at set times, when a page changes or when an app calls, and a bot writes
to you unasked when something needs you, as often as you set in its settings, or not at all. They run on your computer, so keep
the one that runs OpenKumi on: a Mac mini set to log in by itself, or a Linux box with no screen,
does it, and your laptop and iPhone reach it at home or through Tailscale.

Grok Bot's routines run in its cloud, which is its real strength. Its main bot also checks in by
itself: every hour of the working day in your first week. Notifications can be switched off, but
stopping the check-ins themselves takes a message to support. And approvals asked for by work you
did not start, such as a routine, lapse after about 30 minutes.

## Where Grok Bot is ahead

Grok Bot is built for teams at work, and it shows. Its bots keep working with every computer of
yours off, and they have a command line on their computer for running programs and writing code,
which OpenKumi's bots do not. Team Bots live in Slack and Microsoft Teams, with single sign-on and
admin controls, and join Meet, Zoom and Teams calls on the larger plans. It has Android and iPad
apps, and you can hand a bot a post by tagging **@bot** on X. If that is what you need, Grok Bot is
the better fit.

## Already paying for Grok?

Then you can have both. OpenKumi runs bots on Grok through Grok Build, signed in with your own
account, when your plan includes it, and you keep Claude, ChatGPT or a local model for the bots
Grok suits less.
