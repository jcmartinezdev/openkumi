---
title: "Run a personal AI assistant on a Mac mini (headless, always on)"
description: >-
  Turn a Mac mini into an always-on home for your AI assistant. Install the OpenKumi server
  headless with one line, keep the Mac logged in after a restart, pair your laptop and your
  iPhone with it, and have a bot brief you every weekday morning while the laptop stays closed.
  Every step shown, from Terminal to the first automation.
seoDescription: "Turn a Mac mini into an always-on home for your AI assistant: install OpenKumi headless with one line, pair your laptop and iPhone, and keep it running."
publishedAt: 2026-12-28
guideType: setup
minutes: 30
needs:
  - A Mac mini with Apple silicon (2020 or later) that can stay on
  - A Claude, ChatGPT, Grok or Google plan, an OpenCode sign-in, or a local model in Ollama or LM Studio
  - Google Chrome on the Mac mini
  - The Mac mini's screen, or Screen Sharing from another Mac, for the setup
  - A laptop or an iPhone on the same home network
superpowers:
  - watch-a-page
keywords:
  - mac mini ai assistant
  - self-hosted ai assistant mac mini
  - always on ai agent mac mini
  - headless mac mini ai server
  - 24/7 personal ai assistant at home
  - run ai agent on mac mini
cover: ./morning-briefing-set.webp
coverAlt: "Morning's conversation in the OpenKumi app on a laptop, connected to the Mac mini: Every weekday at 7:30, give me my briefing; the step Schedule Morning briefing; and Morning's answer that the briefing comes every weekday at 07:30 and runs on the Mac mini, so the laptop can stay closed. The top of the rail says Alex, Mac mini."
card:
  says: "Set: your briefing comes here every weekday at 07:30."
  things: [computer, sun, phone]
  bot:
    name: Morning
    emoji: ☀️
    look: { creature: bunny, color: lemon, hat: cap, extra: none, clothes: orange }
---

Hi, Kumi here. I don't need a screen, a keyboard or a desk. Put me on a Mac mini in a cupboard and
I'll keep working while you sleep, commute or forget I'm there. I like cupboards.

A Mac mini is small, quiet and fine to leave on all the time, which makes it a good home for an AI
assistant. Your bots live on it and work while you're out, and you talk to them from your laptop
or your iPhone.

This guide uses **OpenKumi**, a free, open-source (MIT) app for running a crew of AI bots on your
own computer. Each bot has its own memory and files (plain files you can read), its own Chrome
browser that stays signed in, and an encrypted vault for keys. There is no OpenKumi account and no
OpenKumi cloud: the bots and everything they keep are in `~/.openkumi` on the Mac mini. What you
write to a bot goes to the AI provider it runs on, and what a bot does in an app goes to that app.

OpenKumi is a **beta**. It works, it changes from one release to the next, and some things may
break.

"Headless" means nobody sits at the Mac mini: the bots don't need a screen. You still need its
screen, or Screen Sharing from another Mac, for the setup.

| | Desktop app on the Mac mini | Server alone (headless) |
| --- | --- | --- |
| Install | Download the `.dmg`, drag OpenKumi to Applications | One line in Terminal (step 3) |
| After a restart | Opens once someone logs in, if **Open at login** is on | Starts once someone logs in, as a background service (launchd) |
| Updates | From another computer: **Settings → About → Update** | By itself, once no bot is working |
| Best for | A Mac mini you sometimes sit at | A Mac mini in a cupboard |

This guide follows the **server alone**, because nothing has to stay open on the Mac mini for it.
The desktop route is in [Set up your first bot](/guides/set-up-your-first-bot).

## Keep the Mac mini awake, and logged in after a restart

Your bots only work while the Mac is awake. In System Settings, in the Mac's energy settings, set it
not to go to sleep on its own. A run at a set time of day that is more than ten minutes late, because
the Mac was asleep or off, is marked as missed, and the next one is awaited.

To reach the Mac mini from another Mac, turn on **Screen Sharing** in System Settings, under
**General → Sharing**.

Restarts need one more setting. On a Mac, OpenKumi's background service runs while you are logged
in. After a restart or a power cut nothing runs until someone logs in, and until then the keychain,
which holds the key to your bots' secrets, stays locked too. For a Mac nobody sits at, turn on
automatic login in **System Settings → Users & Groups**. The Mac then logs in by itself after a
restart, and your bots start.

With **FileVault** on, a Mac never logs in by itself: it asks for the password before it can read
its disk. Then someone has to log in after every restart.
[When something is wrong](https://docs.openkumi.ai/troubleshooting/#secrets) has what a locked
keychain looks like.

## Install Chrome, git and your model first

Do this before you install OpenKumi, in Terminal on the Mac mini, at its screen or over Screen
Sharing. The background service takes your terminal's `PATH` when it is set up, along with the
usual places programs are installed, and finds the bots' engines there. (If you install one later
and OpenKumi does not find it, run `openkumi service install` again.)

1. Install [Google Chrome](https://www.google.com/chrome/). The bots browse with it, each in a
   profile of its own. Yours is never touched.
2. For git, run `xcode-select --install`, or install it the way you usually do. It is optional:
   with it, every change a bot makes to its own instructions and notes can be read and undone.
3. Sign in to what you have a plan for:
   - **Claude Code**: install it, run `claude` once and sign in with your Claude account.
   - **Codex**: install the Codex CLI, run `codex login` and sign in with your ChatGPT account.
   - **Grok Build**: install it and run `grok login`.
   - **Antigravity**: install the Antigravity CLI from Google, run `agy` once and sign in with
     your Google account.
   - **OpenCode**: install OpenCode (version 2.6.6 or later), run `opencode auth login` and sign
     in to the model providers you want.
   - **A local model**: start Ollama (port 11434) or LM Studio's server (port 1234) with a model
     that can call tools.
   - **An API**: any OpenAI-compatible API and its key, entered later in
     **Settings → Providers → Other models**.

[What bots run on](https://docs.openkumi.ai/setup/providers/) has each one in detail.

## Install OpenKumi with one line

In Terminal on the Mac mini, at its screen or over Screen Sharing:

```sh
curl -fsSL https://openkumi.ai/install.sh | sh
```

The script downloads the newest release, checks it against the published checksums, and unpacks it
under `~/.openkumi/runtime` with its own Node, so you don't need one. It puts an `openkumi` command
in `~/.local/bin` and keeps the server running in the background, as a launchd agent that starts
when you log in and starts again if it stops.

- **Over ssh alone, macOS doesn't take the background service.** The script then installs
  OpenKumi without it, and the server only runs while `openkumi start` runs in a terminal. Run
  the script at the screen or over Screen Sharing instead.
- **If Terminal says it can't find `openkumi`**, the script printed a line to add to your shell's
  profile. Until then, type `~/.local/bin/openkumi`.

The server runs as **you**, not as the system, because the bots use your sign-ins.
[Installing and updating](https://docs.openkumi.ai/install/#the-server-alone) has the details.

## Check it

```sh
openkumi status
```

It says whether the server is running and which version you have, where its data is, whether other
devices can reach it, what the bots can run on, and whether an update is waiting. It also says when
Google Chrome is missing. If **Bots run on** names nothing yet, go back to step 2 now: it's much
easier than later.

![A Terminal window on the Mac mini after openkumi status: OpenKumi 0.1.1 is running on port 4317, its data is in /Users/alex/.openkumi/people/alex, only this computer can reach it for now, and the bots run on Claude Code.](./terminal-status.webp "openkumi status, before other devices are let in.")

## Let your laptop and phone in

Other devices cannot reach the server until you let them:

```sh
openkumi lan on
```

Then ask for a pairing code:

```sh
openkumi pair
```

It prints a **Pairing code** and the Mac mini's **Address** on your home network, port and all,
such as `192.168.1.20:4317`. Other devices reach the server on port **4317**.

![The same Terminal after openkumi lan on, which says other computers on the network can now reach OpenKumi, and openkumi pair, which prints a pairing code, the address 192.168.1.20:4317, and that the code works once, for the next 10 minutes.](./terminal-pair.webp "The code and the address.")

- **A code lets one device in, once**, and stops working after ten minutes. Each device needs its
  own: run `openkumi pair` again for the next one.
- **There is no QR code in Terminal.** On the iPhone, you type the address and the code.
- **At home the connection is plain `http`**, not encrypted, so do this only on networks you trust.
  If macOS asks whether to accept incoming connections, allow them.

## Connect your laptop

On the laptop (a Mac, Windows or Linux), install the OpenKumi app from
[openkumi.ai](https://openkumi.ai) and open it. Choose **Connect to another computer**, and fill in
what `openkumi pair` printed:

- **Address of the other computer**: the address, port and all, such as `192.168.1.20:4317`.
- **Pairing code**: the code.
- **Name**: what to call it here, such as "Mac mini". You can leave it empty.

Then choose **Pair and add**. If the laptop asks whether OpenKumi may find devices on your local
network, allow it, or it cannot reach the Mac mini.

![Connect to another computer on the laptop, with the address 192.168.1.20:4317, the pairing code and the name Mac mini filled in, and Pair and add ringed.](./laptop-connect.webp "Address, code and a name, then Pair and add.")

Kumi, your first bot, appears in the sidebar. The top of the rail says whose bots they are and
where they run: **Alex**, on the **Mac mini**.

![The laptop's app with Alex, Mac mini at the top of the rail, ringed, and Kumi in the sidebar, ringed.](./laptop-paired.webp "The laptop now shows the Mac mini's bots.")

Already have OpenKumi on the laptop? Open the name at the top of the rail and choose **Connect to
another computer** there, or go to **Settings → Environments → Add environment**.

From the laptop you can do almost everything. A few things stay at the Mac mini: signing in to a
provider (in Terminal there), letting devices in, pairing or removing them, and opening a bot's
folder in Finder. [Other computers and your phone](https://docs.openkumi.ai/environments/) has the
rest.

## Connect your iPhone

The iPhone app is a public beta on TestFlight, Apple's app for trying apps before they reach the
App Store. On the iPhone, open [the beta's link](https://testflight.apple.com/join/dvcBQvNu). If you
don't have TestFlight, the page says how to get it first. Then it installs OpenKumi.

On the Mac mini, run `openkumi pair` again for a new code.

Open OpenKumi on the phone and choose **Pair with your computer**. Under **or type what it shows**,
type the **Address** and the **Pairing code**, and choose **Pair**. (**Scan the code** reads the QR
code the desktop app shows when it runs the bots itself.) When the iPhone asks whether OpenKumi may
find and connect to devices on your local network, allow it.

Your bots are listed, with Kumi at the top. What you write on the phone shows on the laptop too: a
bot has one conversation with you, wherever you write from. The iPhone app is paired with one
computer at a time.

## Check Kumi's model

On the laptop, choose **Kumi**. The button under the message box shows the model Kumi runs on, with
its provider's mark.

![Kumi's page on the laptop, with the model button under the message box ringed. It says Claude Opus 5.5, with Claude Code's mark.](./kumi-model-button.webp "The model button, under the message box.")

If Kumi says **Connect a model to start chatting**, or the mark is not the provider you signed in to
in step 2, choose the button. On the left of the list, choose that provider, then a model.

![The model list open: Claude Code is ringed on the left, and Claude Opus 5.5, ticked, is ringed at the top of its models.](./model-picker.webp "The provider, then a model.")

New bots start on what **Settings → General → New bots run on** says, which is **Same as Kumi**
until you change it.

## Reach it away from home (optional)

At home, the laptop and the phone go straight to the Mac mini over plain `http`. Away from home
they need an `https` address for it, and setting that up is yours to do: a plain `http` address on
Tailscale or the internet is refused.

On [Tailscale](https://tailscale.com), `tailscale serve` can put an `https` address such as
`https://mac-mini.tail1234.ts.net` in front of port 4317, with a certificate for the Mac's name
(Tailscale's own documentation on HTTPS and `tailscale serve` says how). Then add the address on
each device:

- **On a computer**: **Settings → Environments**, then **Add address…** in the Mac mini's **⋯**
  menu.
- **On the iPhone**: in Settings, the server's name at the top opens its page. **Addresses** has
  **Add**.

[Away from home](https://docs.openkumi.ai/connections/#away-from-home) has the rest, including a
reverse proxy of your own.

## Make your first two bots

**Morning**, a daily briefing. On the laptop, ask Kumi for it, in the box at the bottom. Send it
with **⌘+Enter** on a Mac, or **Ctrl+Enter** elsewhere.

:::try
Paste to Kumi:

> Make me a bot called Morning that gives me a short briefing every weekday morning: the weather
> where I live, anything I asked it to keep an eye on, and the top tech headlines with links.
:::

![Kumi's conversation: the request for a bot called Morning, the step Create bot Morning, and Kumi's answer that Morning is in the sidebar. Morning, a yellow bunny in an orange cap, is in the sidebar under Kumi.](./kumi-made-morning.webp "Kumi made Morning.")

Rules that must hold go where the bot cannot change them. Open Morning, choose **Settings for
Morning** (the sliders at the top right of its conversation), and on the **Bot** tab write them
under **Rules from you**:

```text
Keep briefings under 10 lines. Always link sources. Never buy, send or delete anything.
```

Then go back to Morning's conversation and tell it when.

:::try
Tell Morning:

> Every weekday at 7:30, give me my briefing.
:::

It sets the automation up itself. The briefing runs on the Mac mini and arrives in Morning's
conversation, whether the laptop is open or not.

![Morning's conversation on the laptop: Every weekday at 7:30, give me my briefing; the step Schedule Morning briefing; and Morning's answer that the briefing comes every weekday at 07:30.](./morning-briefing-set.webp "Morning set up its own briefing.")

Everything your bots run by themselves is under **Automations**, the clock on the rail. Each has a
switch.

![The Automations page, with Automations ringed on the rail: under Morning, Morning briefing, weekdays at 07:30, next tomorrow at 07:30, switched on.](./automations.webp "Automations, the clock on the rail.")

**Watcher**, which only speaks up when something changes. Ask Kumi for a bot called Watcher that
watches web pages you give it (prices, release notes, opening hours) and tells you only when
something changed. Then give it the **Watch a page** superpower: in **Settings for Watcher**, on
the **Superpowers** tab, choose **Watch a page**, then **Activate superpower**, and **Activate
superpower** again to say yes. There is nothing to sign in to.

:::try
Tell Watcher:

> Watch https://example.com/product-page and tell me only when the price changes.
:::

OpenKumi looks at a public page itself, without a model, so a watch costs nothing while nothing
changes. Bots turn on **Only when there's news** for the checks they set up, so a run that finds
nothing never reaches your conversation.
[Get it when it's back in stock](/guides/get-it-when-its-back) walks through a watch from start to
finish.

:::know
- **OpenKumi is a beta.** Expect rough edges, and
  [tell us on GitHub](https://github.com/jcmartinezdev/openkumi/issues) when something breaks.
- **The Mac mini has to be on, awake and logged in.** A run at a set time of day that is more than
  ten minutes late is marked as missed, and the next one is awaited.
- **Your Mac account is the boundary.** Anyone who can use that account can read the bots' data
  and use them. With automatic login, that is anyone who can restart the Mac mini, so keep it
  where only people you trust can reach it. On a Mac with other accounts, run
  `chmod 700 ~/.openkumi`.
  [Known limits](https://docs.openkumi.ai/security/limits/#your-computer-account-is-the-boundary)
  has more.
- **Chrome is required** on the Mac mini.
- **Plain http at home.** A paired device's key travels with every request, so pair and use
  OpenKumi only on networks you trust.
- **Bots can be misled** by what they read. Give each bot only the sign-ins and superpowers its job
  needs.
- **Usage counts against your plan**, as if you used Claude Code, Codex, Grok, Antigravity or
  OpenCode yourself.
:::

**Do I need a monitor attached?**
No. The server runs without one, and with **Show the browser window** off in a bot's settings, its
Chrome runs without a window and you watch it in the app. You need the Mac's screen, or Screen
Sharing, for the setup, and to log in after a restart when automatic login is off.

**Which Mac mini do I need?**
Any Mac mini with Apple silicon, 2020 or later. Intel Macs are not supported. On Claude Code, Codex,
Grok or Antigravity the model runs on your provider's servers, so the Mac mini handles the bots,
their files and their browsers. A local model in Ollama or LM Studio runs on the Mac mini itself,
and larger models need more memory.

**How do I update it?**
You don't have to. The server looks for a new release 30 seconds after it starts and every 6 hours,
checks it against its checksum, and starts it once no bot is working. `openkumi update` does it
now, and `openkumi logs` shows what the service printed. In the app on your laptop,
**Settings → About** shows where it stands, with **Update** and a switch to stop it updating by
itself.

**Can I run the desktop app on the Mac mini instead?**
Yes. Install the `.dmg`, open it and choose **Run them on this computer**. It then asks **Keep your
crew working after a restart?**: choose **Open OpenKumi**, and after a restart it opens with its
window put away once someone logs in (automatic login, as in step 1, does that). **Open at login**,
in **Settings → Environments**, changes it later. Closing the window leaves OpenKumi running;
quitting it stops the bots.

[Installing and updating](https://docs.openkumi.ai/install/),
[The openkumi command](https://docs.openkumi.ai/reference/cli/) and
[Servers and addresses](https://docs.openkumi.ai/connections/) have every setting this guide
touched.
