---
kind: vs
title: "OpenKumi vs Hermes Agent: open-source bots kept to their own files, browser and keys"
seoTitle: "OpenKumi vs Hermes Agent: bots kept apart by default"
description: >-
  Both are free, open source under the MIT License, and run on your own computer. OpenKumi keeps
  each bot to its own files, browser and vault, and by default a bot cannot run commands on your
  computer. Hermes Agent, Nous Research's open-source agent (not its Hermes models), gives its
  agents your user account's file access and runs commands directly on your computer by default,
  and it leads on chat apps, phone apps and servers.
seoDescription: >-
  OpenKumi vs Hermes Agent, both free and open source: how each keeps bots apart, runs commands,
  stores your keys and uses your Claude or ChatGPT plan.
publishedAt: 2026-12-16
checkedAt: 2026-12-16
rival:
  name: Hermes Agent
  site: https://hermesagent.com
  logo: { tile: '#0000f2', color: '#ffffff' }
card: ./card.png
answer: >-
  OpenKumi runs your bots on your own computer, free and open source, on the Claude, ChatGPT or
  Grok plan you already pay for: each bot's file tools reach only its own folder, it has its own
  browser and vault, and by default it cannot run commands on your computer. Hermes Agent, Nous
  Research's open-source agent, is free and runs on your computer too, but by default its agents
  have the same file access as your user account, run commands directly on your computer and share
  the main agent's logins. Its edge is reach: more than 20 chat apps, iPhone and Android apps, and
  a server of your own or Nous's Hermes Cloud.
chooseOpenKumi:
  - You want each bot kept to its own files, browser sign-ins and vault, so the bot that reads your
    mail cannot reach what your shopping bot signed in to.
  - You do not want an AI running commands on your computer. OpenKumi's bots cannot by default, and
    the Shell superpower, on a Mac or Linux, is boxed and offline.
  - You want to decide, app by app and action by action, what a bot does on its own, asks you first
    or never does, held to by OpenKumi and not by a model's judgement.
  - You want each bot's keys and passwords in an encrypted vault, with the key kept apart from your
    data, in your system's keychain where there is one.
  - You already pay for Claude, ChatGPT or Grok. Your bots run on that plan, through the program you
    signed in to yourself, such as Claude Code or Codex, or on a free model on your own computer.
  - You would rather set up bots, their apps and their secrets by clicking in an app than in config
    files.
  - Your household shares a computer. Everyone gets bots of their own, and channels to work in
    together.
chooseRival:
  - You want to talk to your agent from Telegram, WhatsApp, Signal, Slack, Discord, email or
    iMessage, or from an Android phone.
  - You want it on a server, a $5 VPS or Nous's Hermes Cloud, working while every computer at home
    is off.
  - You want an agent with a full command line, for code and everything else, that writes its own
    skills and draws on a large catalogue of plugins.
rows:
  - topic: bots
    rival: >-
      Many agents, each with its own settings, memory and skills, but "Agents are not sandboxes": by
      default each has your account's file access, other agents' folders included, and a new one
      shares the main agent's logins and gets copies of its API keys.
  - topic: commands
    rival: >-
      Directly on your computer by default, with your account's rights. In the default "smart"
      approval mode, another AI model judges a dangerous command. Docker, SSH and cloud sandboxes
      are options.
  - topic: secrets
    rival: >-
      API keys, bot tokens and passwords in a text file, `~/.hermes/.env`. Website logins and cards
      in an encrypted vault per agent, whose key is by default a file next to it.
  - topic: browser
    rival: >-
      A fresh browser for each session by default, signed in to nothing and forgotten after.
      Keeping sign-ins takes a setting, and then all of an agent's sessions share one profile; or it
      can use a copy of your everyday browser's profile, logins included.
  - topic: apps
    rival: >-
      Any MCP server, fully trusted by default, so its tools run without asking; marked "untrusted",
      it asks before every call. About 2,900 entries in its plugin catalogue, and plugins run with
      the agent's full privileges.
  - topic: models
    rival: >-
      More than 40 providers, with Nous Portal recommended, local models, a ChatGPT plan through
      Codex, SuperGrok and Google AI Ultra. A Claude plan works in its core only on Max with bought
      extra usage; an experimental plugin runs Pro or Max through the Claude Code program.
  - topic: account
    rival: >-
      None for the app on your own computer. Its phone app's guide signs in with a Nous account to
      reach your own Hermes, and Hermes Cloud needs a Nous Portal account.
  - topic: data
    rival: >-
      Memory, skills and sessions in `~/.hermes` on your computer, and no telemetry unless you opt in
      to Desktop's metrics. Nous Portal, its recommended model route, stores your prompts and replies
      and may train on them unless you turn on Privacy Mode.
  - topic: setup
    rival: >-
      A one-line installer in a terminal, or Hermes Desktop with a guided setup, for Macs with Apple
      silicon (macOS 13 or later) and Windows 11; on Linux, the terminal installer, then
      `hermes desktop`. Settings live in `config.yaml`, keys in `.env`.
  - topic: automations
    rival: >-
      Scheduled jobs in plain words, jobs a webhook sets off, and scripts on a schedule, with results
      sent to any chat app. They run only while its gateway runs, and a missed one runs late only
      within a catch-up window of 2 minutes to 2 hours.
  - topic: asleep
    rival: >-
      It stops when the computer it runs on stops: "Tasks that need an active agent won't run while
      it's stopped." Nous points to a server, or to Hermes Cloud.
  - topic: people
    rival: >-
      Several people can share one agent through chat apps, let in by a list or a pairing code you
      approve, and "all callers are equally trusted". Keeping them apart takes separate computer
      accounts or containers.
  - topic: talk
    rival: >-
      Its terminal, Hermes Desktop, a web app, iPhone and Android apps, and more than 20 chat apps,
      among them Telegram, Discord, Slack, WhatsApp, Signal, Microsoft Teams, SMS, email and
      iMessage.
  - topic: runs
    rival: >-
      Your Mac, Windows or Linux computer, a server, Docker, or Nous's Hermes Cloud, with apps for
      iPhone (iOS 26 or later) and Android (9 or later) that connect to it.
  - topic: price
    rival: >-
      Free and open source under the MIT License. Nous Portal plans add models, hosted tools and one
      Hermes Cloud agent: Plus $20, Super $100 or Ultra $200 a month, billed monthly, or pay as you
      go.
faq:
  - question: Is OpenKumi a good alternative to Hermes Agent?
    answer: >-
      Yes, if your bots will hold your sign-ins. Both are free, open source and run on your own
      computer. OpenKumi keeps each bot to its own files, browser and vault, lets no bot run
      commands on your computer by default, and lets you set each thing a bot can do in an app to
      on its own, ask first or never. Hermes Agent is the better fit when you want it in your chat
      apps or on an Android phone, running on a server or in Nous's cloud, or with a full command
      line for code.
  - question: Is OpenKumi free?
    answer: >-
      Yes, free and open source under the MIT License, as Hermes Agent is. Your bots use the Claude,
      ChatGPT or Grok plan you already pay for, an API key you pay for by use, or a model on your
      own computer, which costs nothing to run. Nous sells Nous Portal plans for Hermes Agent, with
      models, hosted tools and one Hermes Cloud agent, at $20, $100 or $200 a month, or pay as you
      go; you do not need one.
  - question: Are Hermes Agent's agents kept apart from each other?
    answer: >-
      Not by default. Each agent has its own settings, memory and skills, but Hermes Agent's docs
      say "Agents are not sandboxes": on the default setup an agent has the same file access as
      your user account, other agents' folders included, and its security policy says "Profiles
      are not tenants." A new agent also shares the main agent's logins and gets copies of its API
      keys unless you choose otherwise. In OpenKumi a bot's file tools reach only its own folder,
      it has its own browser profile and vault, and bots reach each other only by message.
  - question: Can Hermes Agent run commands on my computer?
    answer: >-
      Yes, and by default it runs them directly on your computer, with your account's rights. In
      its default "smart" mode, another AI model judges a dangerous command and approves it,
      refuses it or asks you. Nous's security policy says that gate "catches cooperative-mode
      mistakes, not adversarial output". You can send commands to Docker, over SSH or to a cloud
      sandbox instead. OpenKumi's bots cannot run commands on your computer by default; the
      [Shell](https://docs.openkumi.ai/superpowers/#shell) superpower, on a Mac or Linux, gives one
      a boxed shell, offline, on copies of the files it picks.
  - question: Where are my API keys and passwords kept?
    answer: >-
      Hermes Agent keeps API keys, bot tokens and passwords in `~/.hermes/.env`, a text file its
      docs advise making readable only by you. Its vault for website logins and cards is
      encrypted, with its key by default in a file next to it. Each OpenKumi bot has a vault of its
      own, encrypted, with the key kept apart from your data (on a Mac, in the login keychain), and
      a bot uses a secret by its name while OpenKumi puts the value in. A program that runs as you
      can still ask for that key, and the key of an API you run bots on is kept in a file only your
      account can read. [Secrets](https://docs.openkumi.ai/secrets/) has the details.
  - question: Can I run it on my Claude plan?
    answer: >-
      With OpenKumi, yes: it starts the official Claude Code program, which you install and sign in
      to yourself, through Anthropic's own sign-in, and use counts against your plan as if you used
      Claude Code yourself. OpenKumi never sees your credentials. In Hermes Agent's core, a Claude
      plan works only on Max with purchased extra-usage credits; its docs say of Pro: "Pro looks
      like it should work; it doesn't." An experimental plugin runs Hermes on Pro or Max through
      the Claude Code program, which Nous calls "a review build".
  - question: Where does my data go?
    answer: >-
      With OpenKumi, conversations, memory and files stay on your computer, and there is no
      OpenKumi account or cloud. What a bot works on goes to the AI provider you chose and to the
      apps it uses, and a call sends your voice, the last few messages and the bot's answers to
      OpenAI. Hermes Agent keeps its memory and sessions on your computer too, and collects no
      telemetry unless you opt in; but Nous Portal, its recommended model route, stores your prompts
      and replies and may train on them unless you turn on Privacy Mode.
      [Where your data goes](https://openkumi.ai/your-data) shows each path OpenKumi's data takes.
  - question: Do my bots keep working when my laptop is closed?
    answer: >-
      Yes, when OpenKumi runs on a computer that stays on, such as a Mac mini set to log in by
      itself or a Linux box (the server can run alone, with no screen). Your laptop and iPhone
      connect to it. If the only computer running OpenKumi sleeps, its automations do not run
      meanwhile: [Automations](https://docs.openkumi.ai/automations/#a-time) has the rules for what
      catches up. Hermes Agent is the same on a laptop: "Tasks that need an active agent won't run
      while it's stopped." Nous's answer is a server, or Hermes Cloud, which every paid Nous Portal
      plan includes.
  - question: Can I talk to my bots from WhatsApp, Telegram or an Android phone?
    answer: >-
      Not with OpenKumi. You talk to your bots in its app on the computer, and on the iPhone in a
      public beta; there is no Android app, and OpenKumi is not in Slack, Teams, WhatsApp, Telegram
      or X. Hermes Agent works in more than 20 chat apps and has iPhone and Android apps in the
      stores. To reach a Hermes on your own computer from its phone app, its guide has you set up an
      `https` tunnel and sign in with a Nous account; OpenKumi's iPhone app needs an `https`
      address too, away from home.
  - question: Is it hard to set up?
    answer: >-
      OpenKumi is an app you download; you make bots, give them apps and secrets, and set their
      automations by clicking in it. The engine a bot runs on, such as Codex or Claude Code, is
      installed and signed in once, in a terminal. Hermes Agent has Hermes Desktop with a guided
      setup for Macs with Apple silicon and Windows 11, and a terminal installer for the rest,
      Linux included; much of its configuration is in `config.yaml` and `.env`.
sourceUrls:
  - https://hermesagent.com/
  - https://hermesagent.com/compare
  - https://hermesagent.com/cloud
  - https://hermesagent.com/mobile
  - https://hermesagent.com/desktop
  - https://hermesagent.com/docs/getting-started/installation
  - https://hermesagent.com/docs/getting-started/platform-support
  - https://hermesagent.com/docs/user-guide/desktop
  - https://hermesagent.com/docs/user-guide/mobile
  - https://hermesagent.com/docs/user-guide/configuration
  - https://hermesagent.com/docs/user-guide/profiles
  - https://hermesagent.com/docs/user-guide/bot-mode
  - https://hermesagent.com/docs/user-guide/security
  - https://hermesagent.com/docs/user-guide/secrets
  - https://hermesagent.com/docs/user-guide/messaging
  - https://hermesagent.com/docs/user-guide/features/browser
  - https://hermesagent.com/docs/user-guide/features/computer-use
  - https://hermesagent.com/docs/user-guide/features/credential-vault
  - https://hermesagent.com/docs/user-guide/features/cron
  - https://hermesagent.com/docs/user-guide/features/skills
  - https://hermesagent.com/docs/user-guide/features/memory
  - https://hermesagent.com/docs/user-guide/features/voice-mode
  - https://hermesagent.com/docs/integrations/providers
  - https://hermesagent.com/docs/integrations/nous-portal
  - https://hermesagent.com/docs/reference/faq
  - https://hermesagent.com/docs/reference/mcp-config-reference
  - https://portal.nousresearch.com/
  - https://portal.nousresearch.com/privacy
  - https://github.com/NousResearch/hermes-agent
  - https://github.com/NousResearch/hermes-agent/blob/main/LICENSE
  - https://github.com/NousResearch/hermes-agent/blob/main/SECURITY.md
  - https://github.com/NousResearch/hermes-agent/releases/tag/v1.0.0
  - https://github.com/NousResearch/hermes-agent/blob/main/plugin-catalog/claude-subscription-directsdk.yaml
  - https://github.com/NousResearch/hermes-official-plugins/tree/main/claude-subscription-directsdk
  - https://github.com/NousResearch/hermes-agent/security/advisories
---

## Each bot kept to itself

In OpenKumi a bot has its own workspace folder, its own Chrome profile and its own vault, encrypted
on your computer. Its file tools reach its own folder and nothing else, and its rules, superpowers
and sign-ins sit beside that folder, out of its reach. Bots reach each other only by message, files
go between them only as copies, and **Settings → Bots → Bots can message each other** switches that
off. A new bot starts with no sign-ins and an empty vault. These walls are OpenKumi's own tools, not
an operating-system sandbox: [Known limits](https://docs.openkumi.ai/security/limits/) says what
that does not cover.

Hermes Agent also runs several agents, each with its own settings, memory and skills, but its docs
say: "Agents are not sandboxes." On the default setup, "the agent still has the same filesystem
access as your user account", and Nous's security policy adds: "Profiles are not tenants." By
default, a new agent also shares the main agent's logins and gets copies of its API keys.

## No commands on your computer by default

When an OpenKumi bot runs on Claude Code, Codex or Grok, the program's own tools for commands and
files are switched off; Antigravity's are refused when they ask to run. The bot works through
OpenKumi's tools, which check where they reach. For crunching files, the
[Shell](https://docs.openkumi.ai/superpowers/#shell) superpower, on a Mac or Linux, gives a bot a
boxed shell: offline, on copies of the files it picks, with no way to install packages or use your
computer's programs. For every app you give a bot, you choose what it may do there: on its own, ask
you first, or never (a few things, such as deleting mail, always ask). OpenKumi holds the bot to
that itself, so a mail or a web page that tells the bot otherwise changes nothing.

Hermes Agent is built to run commands: "The default runs commands directly on the host." Its
default approval mode is "smart": "an auxiliary LLM" judges a dangerous command, approves or
refuses it, and asks you when unsure. Nous's security policy says that gate "catches
cooperative-mode mistakes, not adversarial output". You can send commands to Docker, over SSH or to
a cloud sandbox instead. Apps connected over MCP are fully trusted by default, and plugins "run with
full agent privileges".

Nous publishes its security advisories on GitHub: the repository lists four between 19 November and
16 December 2026, three rated high. OpenKumi is an alpha too, and its
[Known limits](https://docs.openkumi.ai/security/limits/) lists the gaps it knows of.

## A vault for each bot, its key kept apart

Each OpenKumi bot keeps its API keys, passwords and logins in a vault of its own, encrypted, with the
key kept apart from your data: in the Mac's login keychain, by Windows for your account, or in a
Linux keyring (on a Linux server with none, in a file outside the data folder). A copy of your data
folder is not enough to read a secret. A bot uses a secret by its name, and OpenKumi puts the value
in, only for the site it is for. A program that runs as you can still ask for the key, and the key
of an API you run bots on sits, like OpenKumi's access code, in a file only your account can read:
[Secrets](https://docs.openkumi.ai/secrets/) has the limits.

Hermes Agent's docs say: "Secrets (API keys, bot tokens, passwords) go in `.env`", a text file in
`~/.hermes` that they advise making readable only by you. Its vault for website logins and cards is
encrypted, per agent, and the model never sees the passwords, but "by default the encryption key
sits in `~/.hermes/vault/vault.key`", next to the vault. Hermes takes its own keys out of the
commands an agent runs, and its security policy says what that is worth: "This reduces casual
exfiltration. It is not containment."

## Your plan, through the program you signed in to

OpenKumi does not sell you AI, and it does not sign in for you. Each bot runs on a program you
installed and signed in to yourself (Claude Code on your Claude plan, Codex on your ChatGPT plan,
Grok Build, or Antigravity), on a model in Ollama or LM Studio, or on any OpenAI-compatible API. For
Claude, OpenKumi starts the official Claude Code program, signed in through Anthropic's own sign-in:
use counts against your plan as if you used Claude Code yourself, and OpenKumi never sees your
credentials. You choose for each bot and each automation, and **Stats → Usage** shows what each one
used.

Hermes Agent works with more than 40 providers and runs on a ChatGPT plan through Codex's sign-in.
A Claude plan is narrower: the built-in route "only works on a Claude Max plan with purchased extra
usage credits", and the docs warn: "Pro looks like it should work; it doesn't." An experimental
plugin runs it on Pro or Max through the Claude Code program, which Nous calls "a review build".
Nous calls its own Nous Portal "the recommended way to run Hermes Agent", and Nous Portal stores
your prompts and replies, and may use them for training, unless you turn on Privacy Mode. OpenKumi
has no account and no cloud: [Where your data goes](https://openkumi.ai/your-data) shows each path.

## Where Hermes Agent is ahead

Hermes Agent goes where you already are: more than 20 chat apps, Telegram, WhatsApp, Signal, Slack,
Microsoft Teams, email and iMessage among them, with one memory across them, and iPhone and Android
apps in the stores. It runs on a $5 server, in Docker or serverless sandboxes, or in Nous's Hermes
Cloud, which comes with every paid Nous Portal plan and keeps working while your laptop is closed.
It writes skills from what it did and searches its past conversations, has a full command line,
hands coding to Claude Code, Codex or OpenCode, drives desktop apps, and talks in Discord voice
channels, and Hermes Desktop sets up with a guided screen on Macs with Apple silicon and on Windows.
If that is what you need, Hermes Agent is the better fit.

## Already using Hermes Agent?

Then you can have both, on the plans you already pay for. Keep Hermes Agent for your chat apps, your
server and your code, and give OpenKumi the bots that hold your sign-ins: the one that reads your
mail, the one that shops, each kept to its own files, browser and vault. One thing to know: any
program that runs as you can read OpenKumi's folder and ask for its vault's key, and that includes
an agent with a shell on the same computer account. So run Hermes Agent under another account on
that computer, or on another machine.
