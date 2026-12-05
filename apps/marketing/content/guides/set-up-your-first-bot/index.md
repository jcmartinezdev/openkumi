---
title: Set up OpenKumi and talk to your first bot from your laptop and iPhone
seoTitle: "Set up OpenKumi: your first bot, laptop and iPhone"
description: >-
  Install OpenKumi on the computer that will run your bots, give them a model to think with, pair
  your laptop and your iPhone with that computer, and send Kumi, your first bot, its first
  message. The bots work on that one computer, and you talk to them from any of the three.
seoDescription: Install OpenKumi on one computer, pair your laptop and iPhone with it, and send your first bot its first message. Step by step, with pictures.
publishedAt: 2026-12-05
guideType: start
minutes: 20
needs:
  - A Mac with Apple silicon, a Windows PC or a Linux computer that can stay on
  - A ChatGPT, Claude or Grok plan, or a local model in Ollama or LM Studio
  - Google Chrome on that computer
  - A laptop and an iPhone on the same home network
cover: ./kumi-hello.webp
coverAlt: Kumi's conversation in the OpenKumi app. A question about the front page of Hacker News, one step (Fetch news.ycombinator.com), and Kumi's answer as a table of five stories, above the box that says Message Kumi.
---

## Choose the computer that runs your bots

Your bots live on one computer. They think, browse, keep their memory and do their work there.
Your laptop and your phone show you their conversations and let you write to them, but nothing
runs on them.

Pick a computer that is on most of the time: a Mac mini in a cupboard, a desktop under the desk,
or your laptop itself if it is the only computer you have (then skip step 5).

- It has to be on and awake for your bots to work, and for your laptop and phone to reach them.
  Set it not to go to sleep on its own, in its energy settings.
- Steps 2 to 4 all happen on this computer.

## Install OpenKumi and start your bots there

On that computer, download OpenKumi from [openkumi.ai](https://openkumi.ai), or straight from the
newest release:

- **Mac** with Apple silicon:
  [OpenKumi-mac-arm64.dmg](https://github.com/jcmartinezdev/openkumi/releases/latest/download/OpenKumi-mac-arm64.dmg).
  Open it and drag OpenKumi to Applications.
- **Windows** 10 or later:
  [OpenKumi-win-x64.exe](https://github.com/jcmartinezdev/openkumi/releases/latest/download/OpenKumi-win-x64.exe).
  It is not signed yet, so Windows asks before running it the first time: choose **More info**,
  then **Run anyway**.
- **Linux**: the AppImage for
  [x64](https://github.com/jcmartinezdev/openkumi/releases/latest/download/OpenKumi-linux-x86_64.AppImage)
  or [ARM](https://github.com/jcmartinezdev/openkumi/releases/latest/download/OpenKumi-linux-arm64.AppImage).
  Make it runnable (`chmod +x OpenKumi-linux-*.AppImage`) and open it.

Open OpenKumi. The first screen asks where your bots should run. Choose **Run them on this
computer**.

![The OpenKumi welcome screen: three bot mascots, Welcome to OpenKumi, and under Get started two choices, Run them on this computer and Connect to another computer.](./welcome.webp "The first screen. Run them on this computer is for the computer that runs your bots; Connect to another computer is for your laptop, in step 5.")

It then asks **What should we call you?** Your bots, and everything they keep, go under this name
on this computer. The name of your account on the computer is filled in. Keep it or type another,
in small letters, and choose **Start OpenKumi here**.

OpenKumi asks once whether it may send how it is used and what goes wrong (**Help make OpenKumi
better**). Tick the box or leave it, and choose **Continue**.
[Usage and error reports](https://docs.openkumi.ai/telemetry/) lists everything that can be sent.

In the sidebar is **Kumi**, the bot that comes with OpenKumi. Leave the app open: your bots work
while it runs.

- **On a Mac**, closing the window leaves OpenKumi running. Quitting it stops the bots.
- **On Windows and Linux**, closing the window quits OpenKumi and stops the bots.
- OpenKumi does not open by itself when the computer starts. After a restart, open it again, or
  add it to the apps your computer opens when you log in.

A computer with no screen can run the server alone, installed with a command instead of the app:
[The server alone](https://docs.openkumi.ai/install/#the-server-alone) says how, and how it pairs.

## Give your bots a model to think with

OpenKumi does not sell a model. Your bots run on what this computer is already signed in to:
Codex on your ChatGPT plan, Claude Code on your Claude plan, Grok Build on your Grok plan, or a
local model in Ollama or LM Studio.

Open **Settings** with the sliders at the foot of the sidebar (they say **Settings: connect a
model** while nothing is connected), and go to **Providers**. At least one has to show as
connected, such as "Signed in with ChatGPT".

![Settings, Providers: Codex, Claude Code, Grok, local models and an OpenAI-compatible API down the left, each with a switch. Claude Code is picked and shows Signed in, Max plan, its models and the bots on it.](./providers.webp "Claude Code is signed in here. Each provider that is not says why, and what to do.")

If none is, pick the one you have a plan for and do what it says, in a terminal on this computer:

- **Codex**: install the Codex CLI from OpenAI, run `codex login` and sign in with your ChatGPT
  account.
- **Claude Code**: install Claude Code, run `claude` once and sign in.
- **Grok Build**: install it and run `grok login`.

Then press **Check again**. A local model, or an API with a key of your own, is set up on the same
page: [What bots run on](https://docs.openkumi.ai/setup/providers/) has each one.

## Let your laptop and phone in

Still on this computer, open **Settings → Profile & devices**. Under **Devices**:

1. Turn on **Let other devices connect**. If your computer's firewall asks whether OpenKumi may
   accept incoming connections, allow it.
2. Choose **Pair a device**. It shows a **Code** such as `5PH3-KPDC-3AZW`, this computer's
   **Address** on your home network, such as `192.168.1.20:4317`, and both as a QR code.

![Settings, Profile and devices, the Devices section: Let other devices connect is on. Pair a device shows a code, this computer's address and a QR code to scan with the phone, and says when the code stops working.](./pair.webp "Keep this open for step 5.")

A code lets one device in, once, and stops working after ten minutes. Use this one for the laptop.
For the phone, choose **Pair a device** again to get a new one. Each device that has paired is
listed here, with when it was last seen, and **Remove** shuts it out at once.

On your home network the connection is plain `http`, not encrypted, so turn this on only on
networks you trust.

## Connect your laptop

On the laptop, download OpenKumi as in step 2 and open it. This time choose **Connect to another
computer**, and fill in:

- **Address of the other computer**: the address from step 4, port and all, such as
  `192.168.1.20:4317`.
- **Pairing code**: the code from step 4.
- **Name**: what to call that computer here, such as "Mac mini". You can leave it empty.

Then choose **Pair and add**.

![Connect to another computer, on a laptop: the address 192.168.1.20:4317, the pairing code 5PH3-KPDC-3AZW and the name Mac mini filled in, above Pair and add.](./connect.webp "The code is checked on both computers and is never sent between them.")

Kumi appears in the sidebar, and the name at the top of it says which computer the bots are on.
If the laptop asks whether OpenKumi may find devices on your local network, allow it, or it cannot
reach the other computer.

Already have OpenKumi on the laptop, with bots of its own? Choose **Connect to another computer**
in the switcher at the top of the sidebar instead. The window then shows one computer's bots at a
time, and the switcher moves between them.

## Connect your iPhone

The iPhone app is a public beta on TestFlight, Apple's app for trying apps before they are in the
App Store.

1. On the iPhone, open [the beta's link](https://testflight.apple.com/join/dvcBQvNu). If you do not
   have TestFlight, the page says how to get it first. Then it installs OpenKumi.
2. Open OpenKumi and choose **Pair with your computer**.
3. On the computer that runs your bots, choose **Pair a device** for a new code, as in step 4.
4. On the phone, choose **Scan the code**, allow the camera, and point it at the QR code on the
   computer's screen. It carries the address and the code, so there is nothing to type. Or type
   the **Address** and the **Pairing code** under it, and choose **Pair**.
5. When the iPhone asks whether OpenKumi may find and connect to devices on your local network,
   allow it: that is how it reaches your computer.

Your bots are listed, with Kumi at the top.

:::phones[The iPhone app's first screen, and Pair with your computer.]
![The OpenKumi iPhone app's welcome screen: three bot mascots, Your own crew of AI bots, and under Get started one choice, Pair with your computer.](./welcome-iphone.webp)
![Pair with your computer on the iPhone: what to do on the computer, a Scan the code button, and under it boxes for the address and the pairing code, and Pair.](./pair-iphone.webp)
:::

:::know
- At home, the laptop and the phone go straight to the computer. Away from home they need an
  `https` address for it, on [Tailscale](https://tailscale.com) or one of your own: a plain
  `http` address is refused there.
  [Away from home](https://docs.openkumi.ai/connections/#away-from-home) says how to set one up,
  and where to add it on each device.
- You pair each device once. If the computer gets another address on your home network, the
  devices learn it by themselves.
- The iPhone app is paired with one computer at a time.
:::

## Send your first message

Open **Kumi**, on any of the three. Write in the box at the bottom, which says **Message Kumi**,
and send it: **Enter** on a computer (**Shift+Enter** starts a new line), or the arrow on the
iPhone.

:::try
Ask Kumi something it has to look up:

> What is on the front page of Hacker News? Show me the five most discussed as a table.
:::

While Kumi works you see each step it takes, such as **Fetch news.ycombinator.com**, and then its
answer. You can keep writing in the meantime: your messages wait their turn.

A bot has one conversation with you, not a list of chats. What you write on the laptop shows on
the phone and on the computer too, and so does the answer. Pick it up wherever you are.

:::phones[The same conversation in the iPhone app.]
![Kumi's conversation on the iPhone: the question about Hacker News, one step, and the answer as a table of five stories, above the box that says Message Kumi.](./conversation-iphone.webp)
:::

Kumi is your main assistant. Ask it for a bot for each kind of work, such as "Make me a bot
called Travel that plans my trips", and it makes one, with its own memory and its own browser.
[Your first bot](https://docs.openkumi.ai/getting-started/) goes on from here: superpowers that
let a bot work in your apps, and automations that have it work without being asked.
