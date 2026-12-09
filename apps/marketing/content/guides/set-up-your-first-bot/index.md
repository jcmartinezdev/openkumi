---
title: Set up OpenKumi and talk to your first bot from your laptop and iPhone
seoTitle: "Set up OpenKumi: your first bot, laptop and iPhone"
description: >-
  Install OpenKumi on the computer that will run your bots, give them a model to think with, pair
  your laptop and your iPhone with that computer, and send Kumi, your first bot, its first
  message. Every click is shown. The bots work on that one computer, and you talk to them from
  any of the three.
seoDescription: Install OpenKumi on one computer, pair your laptop and iPhone with it, and send your first bot its first message. Every click shown.
publishedAt: 2026-12-05
guideType: start
minutes: 25
needs:
  - A Mac with Apple silicon, a Windows PC or a Linux computer that can stay on
  - A ChatGPT, Claude or Grok plan, or a local model in Ollama or LM Studio
  - Google Chrome on that computer
  - A laptop and an iPhone on the same home network
cover: ./laptop-answer.webp
coverAlt: OpenKumi on a laptop, showing the bots of the Mac mini. Kumi has answered the question about Hacker News with a table of five stories.
card:
  says: "Hi, I'm Kumi! Ask me anything, from your laptop or your iPhone."
  things: [laptop, phone, computer]
---

Rather watch it first? Here is the whole setup in under two minutes, on the computer that runs the
bots and on the iPhone beside it, from a fresh install to Kumi's first answer. It leaves the laptop
out: step 5 has that.

::video[From a fresh install to Kumi's first answer, on the computer and the iPhone. With music, and no voice.]{src="/videos/set-up-your-first-bot"}

## Choose the computer that runs your bots

Your bots live on one computer. They think, browse, keep their memory and do their work there.
Your laptop and your phone show you their conversations and let you write to them, but nothing
runs on them.

Pick a computer that is on most of the time: a Mac mini in a cupboard, a desktop under the desk,
or your laptop itself if it is the only computer you have (then skip step 5). In the pictures it
is a Mac mini.

- It has to be on and awake for your bots to work, and for your laptop and phone to reach them.
  Set it not to go to sleep on its own, in its energy settings.
- Steps 2 to 4 all happen on this computer.

## Install OpenKumi and start your bots there

On the computer that runs your bots, go to [openkumi.ai](https://openkumi.ai) and choose the
download button. It gives the installer for the computer you are on: it says **Download for
Mac** on a Mac, **Download for Windows** on Windows and **Download for Linux** on Linux, where it
is the one for x64 processors. On a Linux computer with an ARM processor, choose **Windows, Linux
and iPhone** under it instead, and then **Linux ARM**.

![The top of openkumi.ai on a Mac, with Download for Mac and the link Windows, Linux and iPhone ringed.](./site-download.webp "The download button, and the link to the others under it.")

Then install it:

- **Mac** (Apple silicon only): open the file you downloaded and drag OpenKumi to Applications.
- **Windows** 10 or later: run the file. It is not signed yet, so Windows asks before running it
  the first time: choose **More info**, then **Run anyway**.
- **Linux**: make the AppImage runnable (`chmod +x OpenKumi-linux-*.AppImage`) and open it.

Open OpenKumi. Choose **Run them on this computer**.

![The OpenKumi welcome screen, with Run them on this computer ringed.](./mini-welcome.webp "Run them on this computer.")

Type your name, in small letters, and choose **Start OpenKumi here**. Your bots, and everything
they keep, go under this name on this computer.

![What should we call you? The name alex is typed in, and Start OpenKumi here is ringed.](./mini-name.webp "Your name, then Start OpenKumi here.")

OpenKumi asks once whether it may send how it is used and what goes wrong. Leave the box ticked
or untick it, and choose **Continue**.
[Usage and error reports](https://docs.openkumi.ai/telemetry/) lists everything that can be sent.

![The Help make OpenKumi better window, with what is sent and what is never sent, the box Send how OpenKumi is used and what goes wrong, and Continue ringed.](./mini-reports.webp "Your choice either way, then Continue.")

**Kumi**, the bot that comes with OpenKumi, is in the sidebar. If it says **Connect a model to
start chatting**, that is fine: step 3 sorts it out.

![The app with Kumi ringed in the sidebar. Kumi's page says Connect a model to start chatting.](./mini-kumi.webp "Kumi, your first bot.")

Leave the app open: your bots work while it runs.

- **On a Mac**, closing the window leaves OpenKumi running. Quitting it stops the bots.
- **On Windows and Linux**, closing the window quits OpenKumi and stops the bots.
- OpenKumi does not open by itself when the computer starts. After a restart, open it again, or
  add it to the apps your computer opens when you log in.

A computer with no screen can run the server alone, installed with a command instead of the app:
[The server alone](https://docs.openkumi.ai/install/#the-server-alone) says how, and how it pairs.

## Give your bots a model to think with

OpenKumi does not sell a model. Your bots run on what this computer is already signed in to:
Codex on your ChatGPT plan, Claude Code on your Claude plan, Grok Build on your Grok plan, or a
local model in Ollama or LM Studio. The pictures use Claude Code.

Open **Settings** with the sliders at the bottom left of the window.

![The app with the sliders button ringed, at the foot of the sidebar.](./mini-settings-button.webp "The sliders open Settings.")

Choose **Providers** in the list on the left. At least one has to be ready: Codex, Claude Code
or Grok says **Signed in**, and a local model running in Ollama or LM Studio shows where it is and
how many models it has, such as **Ollama · 2 models**. A local model has to be one that can call
tools, or a bot cannot browse or use its superpowers, and small ones are often poor at it.

![Settings, Providers. Providers is ringed on the left, and Claude Code, which says Signed in, Max plan, is ringed in the list.](./mini-providers.webp "Claude Code is signed in here.")

If none is, choose the one you have a plan for. It says what is missing and what to do.

![Settings, Providers with Codex picked. It says Not installed, and the hint Install the Codex CLI on this computer, then run codex login in a terminal, is ringed, with the Check again button at the top.](./mini-providers-missing.webp "What to do, and the button to check again.")

Do it in a terminal on this computer:

- **Codex**: install the Codex CLI from OpenAI, run `codex login` and sign in with your ChatGPT
  account.
- **Claude Code**: install Claude Code, run `claude` once and sign in.
- **Grok Build**: install it and run `grok login`.

Then press **Check again** at the top. A local model, or an API with a key of your own, is set up
on the same page: [What bots run on](https://docs.openkumi.ai/setup/providers/) has each one.

Now make sure Kumi runs on it. Close Settings with the **×** at the top right, and choose
**Kumi**. The button under the message box shows the model Kumi runs on, with its provider's
mark. Choose it if Kumi says **Connect a model to start chatting**, or if the mark is not the
provider you want. On a fresh install it often says **Default**, with Codex's mark.

![Kumi's page, saying Connect a model to start chatting, with the model button under the message box ringed. It says Default.](./mini-kumi-no-model.webp "The model button, under the message box.")

On the left of the list that opens, choose the provider that was ready in Settings. Then choose
a model.

![The model list open: Claude Code is ringed on the left, and Claude Opus 5.5 is ringed at the top of its models.](./mini-model-picker.webp "The provider, then a model.")

The box now names the model, and Kumi is ready to talk.

![Kumi's page, with the model button ringed: it says Claude Opus 5.5.](./mini-kumi-ready.webp "Kumi runs on Claude Opus 5.5 now.")

## Let your laptop and phone in

Still on this computer, open **Settings** again with the sliders, and choose **Profile &
devices**. Turn on **Let other devices connect**. If your computer's firewall asks whether
OpenKumi may accept incoming connections, allow it.

![Settings, Profile and devices. Profile and devices is ringed on the left, and the switch Let other devices connect, still off, is ringed.](./mini-devices-off.webp "Turn on Let other devices connect.")

On your home network the connection is plain `http`, not encrypted, so turn this on only on
networks you trust.

Choose **Pair a device**.

![Let other devices connect is on, and the Pair a device button is ringed.](./mini-devices-on.webp "Pair a device.")

It shows a **Code**, this computer's **Address** on your home network and both as a QR code.
Leave it open: you need it in the next step.

![The code and the address are ringed, above a QR code. The text under it says when the code stops working.](./mini-pair-code.webp "The code and the address. Keep this open.")

A code lets one device in, once, and stops working after ten minutes. Use this one for the
laptop. The phone gets a new one in step 6.

## Connect your laptop

On the laptop, download and install OpenKumi as in step 2, and open it. This time choose
**Connect to another computer**.

![The OpenKumi welcome screen on the laptop, with Connect to another computer ringed.](./laptop-welcome.webp "Connect to another computer.")

Fill in what the other computer shows, and choose **Pair and add**:

- **Address of the other computer**: the address from step 4, port and all, such as
  `192.168.1.20:4317`.
- **Pairing code**: the code from step 4.
- **Name**: what to call that computer here, such as "Mac mini". You can leave it empty.

![Connect to another computer, with the address, the pairing code and the name Mac mini filled in, and Pair and add ringed.](./laptop-connect.webp "Address, code and a name, then Pair and add.")

If the laptop asks whether OpenKumi may find devices on your local network, allow it, or it cannot
reach the other computer.

Kumi appears in the sidebar. The name at the top says whose bots they are and where they run:
**Alex**, on the **Mac mini**.

![The laptop's app showing Alex on Mac mini at the top, ringed, and Kumi in the sidebar, ringed.](./laptop-paired.webp "The laptop now shows the Mac mini's bots.")

Already have OpenKumi on the laptop, with bots of its own? Open the name at the top of the
sidebar and choose **Connect to another computer** there instead. The window then shows one
computer's bots at a time, and that menu moves between them.

## Connect your iPhone

The iPhone app is a public beta on TestFlight, Apple's app for trying apps before they are in the
App Store. On the iPhone, open [the beta's link](https://testflight.apple.com/join/dvcBQvNu). If
you do not have TestFlight, the page says how to get it first. Then it installs OpenKumi.

Open OpenKumi on the phone and choose **Pair with your computer**. On the computer that runs your
bots, choose **Pair a device** again for a new code (step 4). If a code from step 4 is still
showing there, unused, it works too, or **New code** makes another. Then, on the phone, choose
**Scan the code**.

:::phones[Pair with your computer, then Scan the code.]
![The iPhone app's welcome screen, with Pair with your computer ringed.](./phone-welcome.webp)
![Pair with your computer on the iPhone, with Scan the code ringed.](./phone-pair.webp)
:::

The first time, the phone asks for the camera. Choose **Allow the camera**, then **Allow**. Point
the phone at the QR code on the computer's screen. It carries the address and the code, so there
is nothing to type.

:::phones[Allow the camera, then Allow.]
![The Scan the code screen: the camera is used only to read the pairing code on your computer's screen. Allow the camera is ringed.](./phone-camera.webp)
![The iPhone asks: Allow OpenKumi to access your camera? Allow is ringed.](./phone-camera-allow.webp)
:::

When the iPhone asks whether OpenKumi may find and connect to devices on your local network,
allow it: that is how it reaches your computer.

Cannot scan? Type the **Address** and the **Pairing code** under **or type what it shows**, and
choose **Pair**. Your bots are listed then, with Kumi at the top.

:::phones[Typed in instead of scanned, and the bots once it is paired.]
![Pair with your computer with the address 192.168.1.20:4317 and a pairing code typed in, and Pair ringed.](./phone-typed.webp)
![The iPhone app's list of bots, with Kumi ringed, and Automations under it.](./phone-list.webp)
:::

Back on the computer that runs your bots, the laptop and the phone are both listed under
**Devices**. **Remove** shuts one out at once, if you ever need to.

![Profile and devices on the Mac mini, listing two paired devices: Alex's MacBook Air and Alex's iPhone, each with Remove.](./mini-devices-all.webp "The laptop and the phone, both paired.")

:::know
- At home, the laptop and the phone go straight to the computer. Away from home they need an
  `https` address for it, on [Tailscale](https://tailscale.com) or one of your own: a plain
  `http` address is refused there.
  [Away from home](https://docs.openkumi.ai/connections/#away-from-home) says how to set one up,
  and where to add it on each device.
- You pair each device once. While a device is connected, it keeps up with the computer's
  addresses on your home network by itself. If the computer's address changed while the device
  could not reach it, add the new address in the device's settings (on a computer,
  **Settings → Environments**, **Add address…**; on the iPhone, the computer's page in Settings),
  or pair it again.
- The iPhone app is paired with one computer at a time.
:::

## Send your first message

On the laptop, choose **Kumi**. Write in the box at the bottom, which says **Message Kumi**, and
press **Enter** (**Shift+Enter** starts a new line). If Enter only starts new lines, **⌘+Enter** on
a Mac, or **Ctrl+Enter** elsewhere, sends either way. Enter alone sends when **Enter sends the
message** is on in **Settings → Chat**, on a computer used with a mouse or a trackpad. On the iPhone it is the same box, and the
arrow sends.

:::try
Ask Kumi something it has to look up:

> What is on the front page of Hacker News? Show me the five most discussed as a table.
:::

![Kumi on the laptop, with the question typed in the message box, which is ringed.](./laptop-message.webp "Type, then Enter.")

While Kumi works you see each step it takes, such as **Fetch news.ycombinator.com**, and then its
answer. You can keep writing in the meantime: your messages wait their turn.

![Kumi's answer on the laptop: one step, Fetch news.ycombinator.com, and a table of five stories with their points and comments.](./laptop-answer.webp "Kumi's answer.")

A bot has one conversation with you, not a list of chats. What you write on the laptop shows on
the phone and on the computer too, and so does the answer. Pick it up wherever you are.

:::phones[The same conversation on the iPhone.]
![Kumi's conversation on the iPhone: the question about Hacker News, the step Fetch news.ycombinator.com, and the table of stories, above the box that says Message Kumi.](./phone-conversation.webp)
:::

Kumi is your main assistant. Ask it for a bot for each kind of work, such as "Make me a bot
called Travel that plans my trips", and it makes one, with its own memory and its own browser.
[Your first bot](https://docs.openkumi.ai/getting-started/) goes on from here: superpowers that
let a bot work in your apps, and automations that have it work without being asked.
