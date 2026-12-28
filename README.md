<p align="center">
  <img src="apps/desktop/assets/icon.png" alt="OpenKumi's mascot, a blue jelly bear in headphones" width="112">
</p>

<h1 align="center">OpenKumi</h1>

<p align="center">
  <b>Your own crew of AI bots.</b><br>
  A free, open-source desktop app for AI bots that live on your own computer.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/github/license/jcmartinezdev/openkumi" alt="License: MIT"></a>
  <a href="https://github.com/jcmartinezdev/openkumi/releases/latest"><img src="https://img.shields.io/github/v/release/jcmartinezdev/openkumi?label=latest%20release" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/platforms-macOS%20(Apple%20silicon)%20%7C%20Windows%20%7C%20Linux%20%7C%20iPhone%20beta-blue" alt="Platforms: macOS (Apple silicon), Windows, Linux, iPhone beta">
</p>

<p align="center">
  <a href="https://openkumi.ai">Website</a> ·
  <a href="https://openkumi.ai/#film">Watch the 55-second film</a> ·
  <a href="#get-started-in-3-steps">Get started</a> ·
  <a href="https://docs.openkumi.ai">Docs</a> ·
  <a href="https://openkumi.ai/changelog">Changelog</a>
</p>

> [!WARNING]
> **OpenKumi is in beta.** It still changes from one version to the next, and some things may not
> work yet. When something goes wrong,
> [tell us on GitHub](https://github.com/jcmartinezdev/openkumi/issues).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/marketing/src/assets/screenshots/conversation-dark.png">
  <img src="apps/marketing/src/assets/screenshots/conversation-light.png" alt="The OpenKumi window: a sidebar of bots, each shown by its mascot's head, and the Researcher bot comparing Lisbon, Porto and Seville with three subagents, then picking one.">
</picture>

<!--
  FOR JUAN: this is the app's real screenshot from the website (apps/marketing/src/assets/screenshots).
  A short moving picture would sell it better on GitHub, which cannot play the film in
  apps/marketing/public/film from the repository. Suggested: record 10–15 seconds of one bot at
  work (a message sent, subagents starting, the answer as a table), and either save it as a GIF
  under apps/marketing/src/assets/ or drag the video into a GitHub comment and paste the
  user-attachments link here. Nothing has been recorded yet.
-->

## What it does

OpenKumi is a desktop app where you keep a small crew of AI bots. Each bot is someone you talk to,
not a list of chats: it has one conversation with you, its own memory and files, its own Chrome
browser that stays signed in, and its own vault for keys and passwords.

Make a bot for each job you hand out. For example:

- **A bot for your inbox** that reads your mail every morning, tells you the three things that
  need you, and drafts the answers. It sends nothing until you say yes, unless you let it.
- **A bot for the week's dinners** that plans them every Sunday and puts the shopping list in
  Todoist.
- **A bot for a trip** that splits the research into helpers, one per city, compares flights and
  hotels in its own browser, and picks one for you.
- **A bot for your home** that tells you what is on, open or locked, through Home Assistant or
  Homey, and switches things for you.

What makes it different:

- **Runs on the plan you already have.** If Claude Code, Codex (your ChatGPT plan), Grok Build,
  Antigravity (your Google plan) or OpenCode is installed and signed in, OpenKumi uses it. No API key to buy.
- **Or on free local models.** Start Ollama or LM Studio with a model that can call tools, and
  OpenKumi finds it. Any OpenAI-compatible API works too, with its key.
- **No account, no cloud of ours.** Your bots and everything they keep stay on your computer.
  What you write goes to the model your bot runs on, and what a bot does in an app goes to that
  app. OpenKumi asks once whether it may send its makers how it is used and where it breaks, never
  what you or your bots write: [all of it is listed](https://docs.openkumi.ai/telemetry/).
- **Memory you can read.** A bot is a folder of plain files on your disk: its instructions, its
  notes, its files. It updates them as it learns how you work, and every change is shown and can
  be undone.
- **Superpowers, with your rules.** Switch on, for one bot at a time, what it can do beyond
  chatting and browsing: work in Notion, Linear, Todoist, Apple Calendar, your mail and many more
  apps, or know-how such as the weather or SEO. For each thing a bot could change there, you choose:
  **On its own**, **Ask me first** (it shows you a card and waits), or **Never**.
- **[Live artifacts](docs/artifacts.md).** Design a dashboard, tracker or interactive report with a
  bot in chat. Ask for changes in plain language. Refresh the data manually or on a schedule.
- **Automations.** A bot does something every morning, when a web page changes, when new mail
  arrives, or when another app calls a webhook, and tells you what came of it.
- **Subagents.** A bot splits a big job into helpers that work at the same time, and brings their
  results together.
- **On your laptop, your phone and in your car.** The bots run on one computer; talk to them from
  another computer, from the iPhone app (a beta on TestFlight), or call them out loud, in the car
  too, with CarPlay.
- **Channels for the family.** One computer can run bots for everyone in the house, each person's
  apart from the others'. In [channels](https://docs.openkumi.ai/channels/) they and their bots
  share messages and files; a bot still works only for its owner.

All of it, at more length: [What OpenKumi does](https://docs.openkumi.ai/features/).

## Get started in 3 steps

**You need:** a Mac with Apple silicon, a PC with Windows 10 or later, or a Linux computer, with
[Google Chrome](https://www.google.com/chrome/) installed (the bots browse with it).

**1. Download and open OpenKumi.** The app brings everything it needs and keeps itself up to date.

| Your computer | Download |
| --- | --- |
| Mac with Apple silicon (M1 and later) | [OpenKumi-mac-arm64.dmg](https://github.com/jcmartinezdev/openkumi/releases/latest/download/OpenKumi-mac-arm64.dmg) |
| Windows 10 or later | [OpenKumi-win-x64.exe](https://github.com/jcmartinezdev/openkumi/releases/latest/download/OpenKumi-win-x64.exe) |
| Linux, x64 | [OpenKumi-linux-x86_64.AppImage](https://github.com/jcmartinezdev/openkumi/releases/latest/download/OpenKumi-linux-x86_64.AppImage) |
| Linux, ARM | [OpenKumi-linux-arm64.AppImage](https://github.com/jcmartinezdev/openkumi/releases/latest/download/OpenKumi-linux-arm64.AppImage) |

(Or use the download button on [openkumi.ai](https://openkumi.ai).)

- **Mac:** open the `.dmg` and drag OpenKumi to Applications. Intel Macs are not supported.
- **Windows:** the installer is not signed yet, so Windows asks first: choose **More info**, then
  **Run anyway**.
- **Linux:** `chmod +x OpenKumi-linux-*.AppImage`, then open it.

When it opens, choose **Run them on this computer** and type your name.

**2. Connect a model.** Install and sign in to one of these on the same computer, then check
**Settings → Providers** says it is ready (**Check again** looks again):

- [Claude Code](https://claude.com/claude-code): run `claude` once and sign in
- Codex, with your ChatGPT plan: `codex login`
- Grok Build: `grok login`
- [Antigravity](https://antigravity.google/download), with your Google account: run `agy` once and sign in
- [OpenCode](https://opencode.ai/docs/): `opencode auth login`
- [Ollama](https://ollama.com) or [LM Studio](https://lmstudio.ai), running a model that can call tools

**3. Say hi to Kumi**, the bot that comes with OpenKumi. If it says **Connect a model to start
chatting**, press the model button under the message box and pick the provider from step 2.
Then try: *"Make me a bot called Travel that plans my trips."*

**On a computer with no screen** (a Mac mini in a cupboard, a Linux box): one line installs the
server alone, on a **Mac with Apple silicon or Linux only, not Windows**. You then talk to its
bots from the app on another computer or from the iPhone.

```sh
curl -fsSL https://openkumi.ai/install.sh | sh
```

Every step, with pictures: [Set up your first bot](https://openkumi.ai/guides/set-up-your-first-bot)
(the computer, your laptop and your iPhone).

## Help and links

- **[Documentation](https://docs.openkumi.ai)**: how every part works, every setting, and
  [what to do when something is wrong](https://docs.openkumi.ai/troubleshooting/)
- **[Guide: set up your first bot](https://openkumi.ai/guides/set-up-your-first-bot)**: from the
  download to your first answer, every click shown
- **[Changelog](https://openkumi.ai/changelog)**: what each release brought
- **[Report a problem](https://github.com/jcmartinezdev/openkumi/issues)**: on GitHub. Leave out
  keys, codes and anything private.
- **[iPhone beta](https://testflight.apple.com/join/dvcBQvNu)**: join it on TestFlight from your
  iPhone

## Why I built this

> [!NOTE]
> **PLACEHOLDER: Juan writes this section himself.** Do not fill it in with AI-written text:
> several directories reject it. A few sentences in your own words: what you wanted, what was
> missing elsewhere, who it is for.

<!-- JUAN: replace the box above with your own words. -->

## How AI was used to build OpenKumi

> [!NOTE]
> **PLACEHOLDER: Juan writes this section himself.** Do not fill it in with AI-written text:
> several directories ask for an honest, human-written disclosure here. Say which tools were
> used, for what (code, tests, docs, pictures), and what you review and decide yourself.

<!-- JUAN: replace the box above with your own words. -->

---

## More of what it does

- **A browser for every bot.** Sign a bot in to a site once and it stays signed in. Watch it
  browse, take control when it needs you for a sign-in or a CAPTCHA, and hand back.
- **One conversation per bot.** Whatever you say lands in the same place, and the bot can look up
  anything said in it, however long ago. Send it files and pictures with a message too.
- **Know when a bot has something for you.** A bot that said something you have not read wears a
  mark in the list, on the computer and the phone. One that cannot go on without you says
  **Needs you**, one with something that should not wait says **Read this**, and on the computer
  both reach you with a notification. When a bot needs you to choose, it asks with a card of
  answers to press.
- **A vault for keys and passwords.** When a bot needs an API key or a password it asks, and you
  type it once into a card. It is kept encrypted, the bot uses it by name without ever seeing it,
  and it only goes to the sites it is for.
- **Bots that work together.** A bot can pass work to another, or ask it for something. You read
  every such message.
- **Talk instead of typing.** Dictation is written down on the device itself (macOS 26 or later),
  so no sound leaves it.
- **Call your bot.** Talk with a bot out loud, from the computer, the iPhone or the car, and it
  talks back at once, in a voice you pick for it. The voice comes with your ChatGPT plan, through
  Codex, with no API key; the work is still done by the bot itself, whatever it runs on. See
  [Calls](https://docs.openkumi.ai/calls/).
- **See what it uses.** How many tokens your bots' models used by provider, model and bot, what
  that would have cost as API calls, and how much of your Claude and ChatGPT plans is used up.
- **Yours.** OpenKumi is MIT-licensed, and your bots are plain files you can read, edit and back
  up.

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="apps/marketing/src/assets/screenshots/browser-dark.png">
        <img src="apps/marketing/src/assets/screenshots/browser-light.png" alt="A bot reading a travel guide, with a small live view of its browser in the corner of the window.">
      </picture>
      <p align="center"><sub>A bot browsing, with its live view floating over the chat.</sub></p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="apps/marketing/src/assets/screenshots/superpowers-dark.png">
        <img src="apps/marketing/src/assets/screenshots/superpowers-light.png" alt="A bot's superpowers: some signed in, others ready to activate.">
      </picture>
      <p align="center"><sub>Superpowers, switched on for one bot at a time.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="apps/marketing/src/assets/screenshots/tasks-dark.png">
        <img src="apps/marketing/src/assets/screenshots/tasks-light.png" alt="Automations: a weekday morning briefing, a weekly dinner plan, a watch on a page, and new Linear issues sorted as they come in.">
      </picture>
      <p align="center"><sub>Automations: at set times, when a page changes, or when an app calls.</sub></p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="apps/marketing/src/assets/screenshots/bot-settings-dark.png">
        <img src="apps/marketing/src/assets/screenshots/bot-settings-light.png" alt="A bot's settings: its name, what it is for, and the editor for its mascot's look.">
      </picture>
      <p align="center"><sub>Every bot has a mascot. Choose its look, or let it pick.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="apps/marketing/src/assets/screenshots/together-dark.png">
        <img src="apps/marketing/src/assets/screenshots/together-light.png" alt="Kumi's conversation: asked for a hotel, it passes the job to the Travel bot, and reports the two hotels Travel sent back.">
      </picture>
      <p align="center"><sub>Bots that pass work to each other, in view.</sub></p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="apps/marketing/src/assets/screenshots/usage-dark.png">
        <img src="apps/marketing/src/assets/screenshots/usage-light.png" alt="The usage page: tokens used this month, their cost as API calls, and how much of the Claude plan is used.">
      </picture>
      <p align="center"><sub>What the bots use, and how much of your plans.</sub></p>
    </td>
  </tr>
</table>

## Good to know before you start

- **Windows and Linux are new ground.** Every release is installed, opened and tried on Windows
  and Linux automatically, but nobody has used OpenKumi there day to day yet. If something is
  off, [tell us](https://github.com/jcmartinezdev/openkumi/issues).
- **Your bots work while the app runs.** On a Mac, closing the window leaves OpenKumi running;
  quitting it stops the bots. On Windows and Linux, closing the window quits it. After a restart,
  OpenKumi opens by itself only if you said so: the first time you run your bots on a computer, it
  asks **Keep your crew working after a restart?**, and **Open at login** in
  **Settings → Environments** changes the answer later. It is off until you choose it, and it
  opens once you log in to that computer. For a Mac nobody sits at, switch on automatic login in
  **System Settings → Users & Groups**; a Mac with FileVault on does not offer it. The server
  alone runs while you are logged in (see [On a computer with no screen](#on-a-computer-with-no-screen)).
  A computer that is asleep runs no automations.
- **Gmail, Google Calendar, Google Search Console and YouTube** are in the app, but for now Google
  lets only a few test accounts sign in to OpenKumi. Other mail and calendars (iCloud, Fastmail,
  any IMAP mailbox) are not affected.
- **Local models** have to be able to call tools, or a bot cannot browse or use its superpowers.
  Small ones are often poor at it.
- **git**, optional: with it installed, every change a bot makes to its own instructions and notes
  is kept as a history you can read and undo.

## Install, in more detail

### What the bots need

Whichever way you install it, the computer that runs the bots needs:

- **Google Chrome**, which the bots browse with. Each bot gets a profile of its own; your own
  Chrome profile is never touched.
- **Something to run on.** Any one of these is enough
  ([What bots run on](https://docs.openkumi.ai/setup/providers/) explains each):
  - [Claude Code](https://claude.com/claude-code), signed in (`claude`)
  - Codex, signed in with your ChatGPT plan (`codex login`)
  - Grok Build, signed in (`grok login`)
  - Antigravity, signed in with your Google account (`agy`)
  - OpenCode, signed in (`opencode auth login`)
  - [Ollama](https://ollama.com) or [LM Studio](https://lmstudio.ai), running, with a model that
    can call tools
  - an OpenAI-compatible API (OpenAI, OpenRouter and the like), with its key
- **git**, optional (see above).

Calls need Codex signed in with a ChatGPT plan, whatever the bots run on.

### First steps

1. Open OpenKumi. It asks where your bots should run: choose **Run them on this computer**, and
   type what you are called here.
2. Open **Settings → Providers** and check that at least one shows as connected.
3. Say hello to **Kumi**, the bot that comes with it, or make a bot of your own with **+**. Check
   that the model button under the message box shows the provider you want.

Every step with pictures: [Your first bot](https://docs.openkumi.ai/getting-started/).

### On a computer with no screen

A Mac mini in a cupboard or a Linux machine can run your bots with no app in front of it. The
server alone runs on a **Mac with Apple silicon or on Linux (x64 or ARM, with glibc)**; there is
no Windows version of it. One line installs OpenKumi there, with the Node it runs on, and keeps it
running in the background:

```sh
curl -fsSL https://openkumi.ai/install.sh | sh
```

Then let your other computers in, and pair them:

```sh
openkumi status     # whether it runs, which version, what the bots can run on
openkumi lan on     # let your other computers and your phone reach it
openkumi pair       # a code to enter in the app: Settings → Environments → Add environment
```

`openkumi help` lists the rest (`update`, `logs`, `service`, `uninstall`), and
`openkumi people add <name>` gives someone else in the house bots of their own, apart from yours.
More in [Installing and updating](https://docs.openkumi.ai/install/).

A few things to know:

- **The command is in `~/.local/bin`.** If your terminal says it cannot find `openkumi`, the
  installer printed the line to add to your shell's profile; until then, type
  `~/.local/bin/openkumi`.
- **On a Mac, the background service runs while you are logged in.** Install it while logged in
  at the Mac's screen, or over screen sharing: over ssh alone macOS does not take the service, and
  you have to run `openkumi start` yourself. After a restart, nothing runs until someone logs in,
  and until then the keychain does not give a bot its secrets either. For a Mac nobody sits at,
  switch on automatic login in **System Settings → Users & Groups**; a Mac with FileVault on does
  not offer it.
- **On Linux, the service runs while you are logged in**, unless lingering is on for your user:
  then it starts after a restart before anyone logs in, and keeps running when you log out. The
  installer switches lingering on, and says so when it could not
  (`sudo loginctl enable-linger <you>` does it then).

### From the source

With Node.js 22.18 or later (and Xcode's command line tools on a Mac, for dictation):

```sh
git clone https://github.com/jcmartinezdev/openkumi.git
cd openkumi
npm install
npm start
```

Run this way, it keeps its data in `~/.openkumi-dev` and listens on port 4417, apart from an
OpenKumi installed on the same computer (see
[Beside an installed OpenKumi](docs/development.md#beside-an-installed-openkumi)).

## Updating

You do not have to do anything.

- **The desktop app** downloads a new version in the background, and shows a blue arrow at the
  foot of the sidebar and **Restart to update** under **Settings → About** when it is ready. It
  never restarts by itself, and asks first when bots are working. The app on a computer you reach
  from another can be updated from there: **Update** under **Settings → About** has it restart
  into the new version once its bots are done.
- **OpenKumi on a computer with no screen** fetches a new version and starts it once no bot is
  working. `openkumi update` does it now, and **Settings → About** in a connected app can switch
  the automatic part off.

The app and a server do not have to be the same version. When one is too old for the other, the
app says which of the two to update.

## From another computer or your phone

Bots can run on one computer of yours while you talk to them from another, or from an iPhone.

1. On the computer that runs the bots: **Settings → Profile & devices**, turn on **Let other
   devices connect**, then choose **Pair a device**. It shows the address, a code and a QR code.
   (With no app there: `openkumi lan on`, then `openkumi pair`.)
2. On the other computer: choose **Connect to another computer** (on the first screen, or in the
   switcher at the top of the sidebar; also **Settings → Environments → Add environment**), and
   enter the address and the code. On the phone, scan the QR code.

At home they connect directly, over plain `http`. Away from home they need an **`https` address**
for that computer, which you set up yourself: [Tailscale](https://tailscale.com) can give the computer a certificate for
its name (`tailscale serve`), or put a reverse proxy or tunnel of your own in front of it. A plain
`http` address on Tailscale or the internet is refused. See
[Away from home](https://docs.openkumi.ai/connections/#away-from-home).

The iPhone app is a public beta on TestFlight: [join it](https://testflight.apple.com/join/dvcBQvNu)
from your iPhone. Its source is in `apps/mobile`. More in
[Other computers and your phone](https://docs.openkumi.ai/environments/).

## Documentation

The documentation is a site of its own, [docs.openkumi.ai](https://docs.openkumi.ai), made from the
Markdown files in `apps/docs/src/content/docs`.

| | |
| --- | --- |
| [Installing and updating](https://docs.openkumi.ai/install/) | the app, the server on a computer with no screen, and how both update |
| [Your first bot](https://docs.openkumi.ai/getting-started/) | from the first launch to a bot that works for you every morning |
| [What OpenKumi does](https://docs.openkumi.ai/features/) | every feature, at more length |
| [Setting up](https://docs.openkumi.ai/setup/providers/) | what bots run on, making a bot, other computers and the phone, channels, superpowers, automations, webhooks, calls |
| [How it works](https://docs.openkumi.ai/how-it-works/) | the parts and how they talk, how a bot works, engines, tools, calls, with diagrams |
| [Security](https://docs.openkumi.ai/security/) | what is trusted and what is not, keys and pairing, what a bot can reach, what leaves your computer, known limits |
| [Reference](https://docs.openkumi.ai/settings/) | settings and environment variables, the `openkumi` command, troubleshooting |
| [Working on OpenKumi](docs/development.md) | running it from the source, the tests, and making a release |
| [Releasing the iPhone app](docs/mobile-releases.md) | how a release reaches the phones: over the air, or through TestFlight |

## Not built yet

A tool for running commands (in a sandbox or otherwise), adding superpowers of your own (every
superpower ships with the app), answering the confirmations other services can ask for (MCP
elicitation; Google's are answered with a card), native Anthropic and Gemini API providers,
notifications on the iPhone, and the iPhone app in the App Store.

## Contributing

Issues and pull requests are welcome. To work on it:

```sh
npm run dev         # the app, with the interface reloading as you edit
npm test            # the tests of the server, of what the apps share, and of the desktop app
npm run typecheck
```

Changes reach `main` only through a pull request, once the **Run the tests** check has passed, and
every commit has to be signed.
[Working on OpenKumi](docs/development.md) has the rest, including
[what GitHub enforces](docs/development.md#what-github-enforces).

## License

[MIT](LICENSE)
