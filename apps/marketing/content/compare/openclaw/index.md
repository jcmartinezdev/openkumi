---
kind: vs
title: "OpenKumi vs OpenClaw: each bot kept to itself, and no shell on your computer by default"
seoTitle: "OpenKumi vs OpenClaw: an alternative with bots kept apart"
description: >-
  OpenKumi and OpenClaw are both free, open-source assistants that run on your own computer.
  OpenKumi keeps each bot to its own folder, Chrome profile and encrypted vault, and by default
  gives it no command line on your computer, only a boxed one if you switch it on. OpenClaw starts with no sandbox and no
  approval prompts, and is ahead on reach: chat apps such as WhatsApp and Telegram, Android, and
  servers such as a VPS or a Raspberry Pi.
seoDescription: >-
  OpenKumi vs OpenClaw: two free, open-source assistants, and what each does by default with your
  computer, your keys and your bots, from their own docs.
publishedAt: 2026-12-16
checkedAt: 2026-12-16
rival:
  name: OpenClaw
  site: https://openclaw.ai
  logo: { tile: '#ff4d4d', color: '#17171c' }
card: ./card.png
answer: >-
  OpenKumi runs your bots on your own computer, free and open source, and from the start keeps each
  one to its own folder, browser and encrypted vault, and by default gives it no command line on
  your computer, only a boxed, offline one if you switch it on. OpenClaw is free and open source too, but by default it runs
  commands on your computer with no sandbox and no approval prompts, keeps its shared secret store
  unencrypted, and lets any agent read every agent's sessions. Its edge is reach: WhatsApp,
  Telegram, Slack and more than 20 other chat apps, an Android app, a full shell for those who want
  one, and a very large community.
chooseOpenKumi:
  - You want walls between your bots from the first day, not settings to add. Each has its own
    folder, Chrome profile and vault, and reaches another bot only by message.
  - You want a bot that, by default, cannot run commands on your computer, and gets only Shell, a
    boxed, offline one that works on copies of the files it picks, if you switch it on.
  - You want your API keys and passwords in an encrypted vault for each bot. A bot uses a secret by
    its name, and OpenKumi puts the value in, only for the site it is for.
  - You want to decide, app by app and action by action, what a bot does on its own, asks you first
    or never does, and have OpenKumi hold it to that.
  - You would rather not vet skills and plugins from a public registry. Every superpower ships with
    OpenKumi, and only your tap switches one on.
  - You want your bots on your Claude plan through the official Claude Code program, signed in
    through Anthropic's own sign-in.
  - You want to set your bots up by clicking in an app, with no config file to tighten afterwards.
chooseRival:
  - You want to talk to your assistant in WhatsApp, Telegram, Slack, Discord, Signal or iMessage, or
    from an Android phone.
  - You want it on a VPS or a Raspberry Pi-class box around the clock, with a full shell and the
    sandbox of your choice.
  - You want a very large community and ClawHub's skills and plugins, about 90 model providers, or
    phone calls over Twilio, Telnyx or Plivo.
rows:
  - topic: bots
    rival: >-
      Several agents in one Gateway, each with its own workspace and history. The workspace is "not a
      hard sandbox", and by default any agent can list, read, search and message every agent's
      sessions.
  - topic: commands
    rival: >-
      Commands run on your computer with no sandbox and no approval prompts by default. Sandboxes
      (Docker, Podman, SSH and others) and approval modes are settings you turn on.
  - topic: secrets
    rival: >-
      One store for the whole Gateway, "not encrypted at rest", and plain-text keys in its config
      still work. Its `secrets` tool keeps a key you type out of the model's context.
  - topic: browser
    rival: >-
      One managed `openclaw` Chrome profile, with optional named profiles for the whole Gateway; its
      docs describe none per agent. It can also drive your own signed-in Chrome.
  - topic: apps
    rival: >-
      Skills and plugins from ClawHub, its public registry, and MCP servers, which by default run
      without a prompt. Its docs: treat third-party skills as "untrusted code"; plugins "run
      in-process with the Gateway".
  - topic: models
    rival: >-
      About 90 providers in its docs, local models, and sign-in with a ChatGPT, Claude, SuperGrok or X
      Premium plan, or Google AI Ultra (a pilot until 9 January 2027). For Claude, its docs call an
      API key "the safer recommended path".
  - topic: setup
    rival: >-
      Desktop apps that install it with "No terminal needed" (on a Mac, macOS 26.2 or later), or a
      terminal installer. Its docs give sandboxing and the other hardening settings as keys in
      `~/.openclaw/openclaw.json`.
  - topic: people
    rival: >-
      One Gateway per person, or one shared by a team, with shared sessions and roles. "A gateway is
      one trust domain": for people kept apart, it recommends a computer or VPS each.
  - topic: data
    rival: >-
      Config, sessions, memory and sign-ins in `~/.openclaw` on the Gateway computer, and messages
      through chat apps on those apps' servers. A daily update check is on by default, and the
      Foundation's service works out your approximate location from it.
  - topic: price
    rival: >-
      Free and open source under the MIT License, with no paid tier and no hosted service. You pay
      your model provider.
  - topic: runs
    rival: >-
      A Gateway on your Mac, Windows or Linux computer, a VPS, Docker or Kubernetes, with desktop
      apps, and iPhone and Android apps that connect to it.
  - topic: asleep
    rival: >-
      Works wherever its Gateway runs. For round-the-clock use its docs recommend a VPS (1 vCPU and
      1 GB of RAM at the least); a Mac mini or a Raspberry Pi-class box works too.
  - topic: automations
    rival: >-
      Automations on a schedule, webhooks, Gmail and IMAP triggers, and standing orders added to every
      session. A fresh setup leaves its periodic Proactive check off.
  - topic: talk
    rival: >-
      WhatsApp, Telegram, Slack, Discord, Signal, iMessage, Teams and more than 20 other chat apps,
      plus its own apps, a web dashboard and a terminal UI.
  - topic: voice
    rival: >-
      Talk mode on Mac, iPhone and Android, and phone calls over Twilio, Telnyx or Plivo.
faq:
  - question: Is OpenKumi a good alternative to OpenClaw?
    answer: >-
      Yes, if you want your bots walled off from the start. Both are free, open source under the MIT
      License, and run on your own computer. OpenKumi keeps each bot to its own folder, Chrome
      profile and encrypted vault, by default gives it no command line on your computer (only a
      boxed Shell, if you switch it on), and is set up by clicking in its app. OpenClaw is the better fit if you want to
      talk to your assistant in WhatsApp, Telegram or Slack, run it on a VPS, or give it a full
      shell.
  - question: Is OpenKumi free?
    answer: >-
      Yes, free and open source under the MIT License. So is OpenClaw, which has no paid tier
      either. With both, you pay only for the AI: OpenKumi's bots use the Claude, ChatGPT or Grok
      plan you already pay for, an API key you pay for by use, or a model on your own computer,
      which costs nothing to run.
  - question: Is OpenClaw safe to run on my computer?
    answer: >-
      Its own pages are open about the risk. Its creator wrote: "Nothing that can run tools, hold
      credentials and install plugins is safe by default." By default it runs commands on your
      computer with no sandbox and no approval prompts, and its docs say prompt injection is not a
      solved problem. Its security page counts 2,044 reports filed since January 2026 and 723
      fixed and published advisories, 14 of them critical, all fixed. OpenKumi is not safe from
      everything either, and its [Known limits](https://docs.openkumi.ai/security/limits/) say so,
      but by default its bots start with no command line on your computer and walls between them.
  - question: Are OpenClaw's agents kept apart from each other?
    answer: >-
      Not by default. Each has its own workspace and history, but the workspace is "the default cwd,
      not a hard sandbox", and absolute paths reach the rest of the computer unless sandboxing is
      on. Any agent can list, read, search and message every agent's sessions until you change
      `tools.sessions.visibility` and `tools.agentToAgent`. Its security policy calls session
      ownership and visibility "usability features, not security boundaries". In OpenKumi a bot's
      file tools reach only its own folder, and it reaches another bot only by message.
  - question: Can OpenKumi use my Claude plan?
    answer: >-
      Yes. Install Claude Code on the computer that runs your bots, and sign in with your Claude
      account through Anthropic's own sign-in. OpenKumi starts that official program for each turn
      of a bot and never sees your sign-in, and the use counts against your plan as if you used
      Claude Code yourself. OpenClaw can use a Claude plan too, through the Claude Code login or a
      token made with `claude setup-token`. Its docs rest that on what "Anthropic staff told us",
      and recommend an API key for production. See [What bots run
      on](https://docs.openkumi.ai/setup/providers/).
  - question: Where are my API keys kept?
    answer: >-
      In OpenKumi, in a vault for each bot, encrypted on your computer, with the key kept apart from
      your data, such as in the Mac's keychain. A bot uses a secret by its name, OpenKumi puts the
      value in only for the site it is for, and only you can show, change or remove it. The key of
      an OpenAI-compatible API you run bots on is the exception: it sits unencrypted in `auth.json`,
      in a file only your account can read. In
      OpenClaw, plain-text keys in its config still work, and its secret store for the whole Gateway
      is "not encrypted at rest", kept behind file permissions. Its `secrets` tool keeps a key you
      type out of the model's context. See [Secrets](https://docs.openkumi.ai/secrets/).
  - question: Can I use ClawHub skills in OpenKumi?
    answer: >-
      No. Every superpower ships with OpenKumi, and there is no way to add one from the app, so
      there is no registry of outside code to vet, and no community catalogue like ClawHub either.
      You switch each superpower on for one bot at a time, and for each thing an app can change,
      you choose on its own, ask first or never.
  - question: Can I talk to OpenKumi in WhatsApp or Telegram?
    answer: >-
      No. You talk to OpenKumi's bots in its own apps, on the computer and the iPhone; it is not in
      Slack, Teams, WhatsApp, Telegram or X. OpenClaw is in all of those, and in more than 20 other
      chat apps. Its own advice is to give it a WhatsApp number of its own, since linking your
      personal one makes every message to you "agent input". Those apps keep the messages on their
      servers.
  - question: Do my bots keep working when my laptop is closed?
    answer: >-
      Yes, when OpenKumi runs on a computer that stays on, such as a Mac mini set to log in by
      itself or a Linux box (the server can run alone, with no screen). Your laptop and iPhone
      connect to it. If the only computer running OpenKumi sleeps, its automations do not run
      meanwhile; [Automations](https://docs.openkumi.ai/automations/#a-time) has the rules for what
      happens when it wakes. OpenClaw is the same: it works where its Gateway runs, and for
      round-the-clock use its docs recommend a VPS, with a Mac mini or a Raspberry Pi-class box as
      other choices.
  - question: Is there an Android app?
    answer: >-
      Not for OpenKumi yet. It has apps for Mac, Windows and Linux, and an iPhone app in public beta.
      OpenClaw has Android and iPhone apps, which connect to a Gateway running on a computer.
sourceUrls:
  - https://openclaw.ai
  - https://openclaw.ai/install
  - https://openclaw.ai/security
  - https://openclaw.ai/blog/openclaw-security-in-public
  - https://github.com/openclaw/openclaw
  - https://github.com/openclaw/openclaw/blob/main/LICENSE
  - https://github.com/openclaw/openclaw/blob/main/SECURITY.md
  - https://docs.openclaw.ai/start/openclaw
  - https://docs.openclaw.ai/start/multiplayer
  - https://docs.openclaw.ai/platforms/macos
  - https://docs.openclaw.ai/platforms/android
  - https://docs.openclaw.ai/gateway/configuration
  - https://docs.openclaw.ai/gateway/sandboxing
  - https://docs.openclaw.ai/gateway/security/trust-model
  - https://docs.openclaw.ai/gateway/security/prompt-injection
  - https://docs.openclaw.ai/gateway/security/tool-permissions
  - https://docs.openclaw.ai/gateway/security/browser-control
  - https://docs.openclaw.ai/gateway/security/secrets-and-storage
  - https://docs.openclaw.ai/gateway/secrets
  - https://docs.openclaw.ai/gateway/secrets/secret-store-and-egress
  - https://docs.openclaw.ai/gateway/local-models
  - https://docs.openclaw.ai/concepts/multi-agent
  - https://docs.openclaw.ai/concepts/model-failover
  - https://docs.openclaw.ai/concepts/oauth
  - https://docs.openclaw.ai/providers/anthropic
  - https://docs.openclaw.ai/providers/openai/authentication
  - https://docs.openclaw.ai/providers/xai
  - https://docs.openclaw.ai/providers/google-ai-ultra-plan
  - https://docs.openclaw.ai/tools/browser
  - https://docs.openclaw.ai/tools/browser/profiles
  - https://docs.openclaw.ai/tools/secrets
  - https://docs.openclaw.ai/tools/skills
  - https://docs.openclaw.ai/tools/mcp
  - https://docs.openclaw.ai/tools/permission-modes
  - https://docs.openclaw.ai/clawhub
  - https://docs.openclaw.ai/automation
  - https://docs.openclaw.ai/automation/cron-jobs
  - https://docs.openclaw.ai/channels
  - https://docs.openclaw.ai/nodes/talk
  - https://docs.openclaw.ai/plugins/voice-call
  - https://docs.openclaw.ai/help/faq/where-things-live-on-disk
  - https://docs.openclaw.ai/help/faq-first-run/providers-and-hosting
---

## No shell on your computer by default, only a boxed one

In OpenKumi, a bot works through OpenKumi's own tools, and each of them checks what it reaches. On
Claude Code, Codex or Grok, the program is started with its own tools for commands and files
switched off. Antigravity's own tools cannot be switched off from outside, so each is refused when
it asks to run, unless your own Antigravity settings let it run without asking. So by default a bot
cannot run a command on your computer. When a bot needs to
work through a spreadsheet or compare two files, the **Shell** superpower, on a Mac or Linux, gives
it a boxed shell: offline, in a virtual filesystem, on copies of the files it picks. Every
superpower ships with OpenKumi, and only your tap switches one on, for one bot at a time.

OpenClaw starts from the other end. "Sandboxing is off by default", its docs say, and commands run
on your computer "without approval prompts", which they call "intentional UX, not a vulnerability
by itself". Sandboxes (Docker, Podman, SSH and others), approval modes and keeping file tools to
the workspace are all there. Its desktop apps now install it with "No terminal needed", but its
docs give the settings that tighten it as keys in its config file, `~/.openclaw/openclaw.json`.
Skills and plugins come from ClawHub, its public registry: plugins "run in-process with the
Gateway", and its docs say to treat third-party skills as "untrusted code" and read them before
enabling them. Its creator, Peter Steinberger, put the stakes plainly in April 2026: "Nothing that
can run tools, hold credentials and install plugins is safe by default."

That holds for OpenKumi too. Its walls are how it works, not settings to add, but they are not
guarantees. OpenKumi is an alpha, and its [Known limits](https://docs.openkumi.ai/security/limits/)
say what it does not protect against: a bot that reads something written to mislead it can still
be talked into misusing what its tools and sign-ins allow, the engines are not run inside an
operating-system sandbox, and on Antigravity, what your own Antigravity settings let run without
asking is not stopped.

## Each bot walled off from the others

Each OpenKumi bot has its own workspace folder, Chrome profile and vault. Its file tools reach that
folder and nothing else: a path that leads out, by `..` or by a link, is refused, and its rules,
superpowers and sign-ins sit beside the folder, out of its reach. It reaches another bot only by
message, which lands in that bot's own conversation with you. The bot that gets it is told that it
is a teammate's request, not your word, and not to buy, send or delete anything because of it; what
OpenKumi itself holds it to is what you set for each app. Anything set to ask you first still asks,
and anything set to on its own, such as mail to the people you allowed, it can still do.
Files go between bots only as copies, and **Settings → Bots → Bots can message each other**
switches all of it off. Each bot's browser keeps its own sign-ins, and your own Chrome is never
touched.

OpenClaw runs several "isolated" agents in one Gateway, each with its own workspace and history,
and its docs say what that covers. The workspace is "the default cwd, not a hard sandbox": the
folder an agent starts in, from which "absolute paths can reach other host locations unless
sandboxing is enabled". By default, "any tool-enabled agent running unsandboxed can list, read,
search, and message every agent's sessions, including other users' transcripts". Its security
policy says it outright: "Session ownership, visibility, and presence are usability features, not
security boundaries." For the browser, its docs describe one managed `openclaw` Chrome profile,
with optional named profiles for the whole Gateway, and warn that a signed-in profile gives the
model those accounts: "treat browser profiles as sensitive state".

## A vault for each bot, encrypted on your computer

Each OpenKumi bot keeps its API keys and passwords in a vault of its own, encrypted on your
computer with a key kept apart from your data, such as in the Mac's keychain. A bot uses a secret
by its name, and OpenKumi puts the value in as the request leaves, only for the one site the secret
is for, over `https`. When a bot needs a key, it asks on a card in its conversation, and what you
type goes straight to the vault. A bot cannot read a secret back, replace it or remove it: only you
can. The vault does not stop a program that runs as you, which can ask for the key as OpenKumi
does, and a bot's sign-ins to apps, its browser profile and the key of an OpenAI-compatible API you
run bots on are not encrypted
([What OpenKumi encrypts](https://docs.openkumi.ai/security/limits/#what-openkumi-encrypts)).

OpenClaw's docs put its side in a line: "Plaintext still works. SecretRefs are opt-in per
credential." Its shared secret store is "Gateway-wide, team-scoped", and "Store values are not
encrypted at rest": they sit in a SQLite database, behind file permissions. Plain-text keys left in
files an agent can inspect, `openclaw.json` among them, "remain agent-readable", and its advice for
hardening is tight file permissions and full-disk encryption. Its newer `secrets` tool comes close
to OpenKumi's card: you type a key in, and it "never appears in the chat, the session transcript,
the tool result, or the model's context". Entries saved as protected cannot be read back, and a
proxy that swaps in the real value on the way out exists, though it is off by default.

## Your Claude plan, through Claude Code itself

OpenKumi does not sell you AI. Each bot runs on what you already have: Claude through Claude Code,
your ChatGPT plan through Codex, Grok through Grok Build, Gemini through Antigravity on your Google
account, a model in Ollama or LM Studio, or any OpenAI-compatible API, chosen for each bot and each
automation.
For a Claude plan, OpenKumi starts the official, unmodified Claude Code program, which you install
and sign in to through Anthropic's own sign-in. OpenKumi never sees that sign-in, the use counts
against your plan as if you used Claude Code yourself, and **Stats → Usage** shows what each bot
used.

OpenClaw names more providers, about 90 in its docs, and offers two ways onto a Claude plan:
reusing the Claude Code login on the same computer, or pasting in a long-lived token made with
`claude setup-token`. Its docs rest the first on what "Anthropic staff told us", treat it "as
sanctioned for this integration unless Anthropic publishes a new policy", and add: "For Anthropic
in production, API key auth is still the safer recommended path." An API model you picked by hand
can also fall back to the backup models you listed, and "A fallback can send the conversation to
another provider with different costs."

## Where OpenClaw is ahead

OpenClaw meets you where you already talk: WhatsApp, Telegram, Slack, Discord, Signal, iMessage,
Teams and more than 20 other chat apps, as well as its own apps, and it can make and take phone
calls over Twilio, Telnyx or Plivo. It has an Android app as well as an iPhone one, its Mac app runs
on Intel Macs too, and it runs on a VPS, in Docker or Kubernetes, or on a Raspberry Pi-class box,
so it can work around the clock on a small rented server. For people who want one, it gives agents
a full shell, in the sandbox of their choice. It has a very large community, with over 396,000
stars on GitHub and ClawHub's registry of skills and plugins, and a nonprofit foundation that
employs its core team. And it does its security work in public, with every fixed advisory published
on its security page. If you live in chat apps, or want a full shell on a server, OpenClaw is the
better fit.

## Already running OpenClaw?

Both are free, so you can try OpenKumi beside it. There is no import from OpenClaw: make a bot for
each job, put what must hold in its **Rules**, and it runs on Claude Code, Codex or Grok Build,
signed in on that computer with the plan you already have. You can keep OpenClaw for the chat apps,
and give OpenKumi the bots that hold your sign-ins and keys. One thing to know: any program that
runs as you can read OpenKumi's folder and ask for its vault's key, and that includes an OpenClaw
agent running unsandboxed on the same computer account. So run OpenClaw under another account on
that computer, or on another machine.
