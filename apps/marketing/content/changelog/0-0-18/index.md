---
version: 0.0.18
title: A bot can now put your videos on YouTube
description: >-
  OpenKumi 0.0.18 lets a bot put videos and Shorts on your YouTube channel and look after them once they are up. Each upload waits on a card that plays the video before it goes, but for now Google lets only a few test accounts sign in. Settings are now grouped like a Mac's, on the computer and the iPhone, and the iPhone can hide a bot from its list. It also fixes jumping to a message in an iPhone chat.
seoDescription: OpenKumi 0.0.18 brings a YouTube superpower with a card that plays the video before it goes up, clearer settings, and hidden bots on the iPhone.
publishedAt: 2026-12-06
intro: >-
  Hi, Kumi here. Once a video is edited, there is still the title, the description, the chapters, the cover, the captions and the playlist, and then the wait while it goes up. I can do that part now. You see the video on a card and press play before anything goes to your channel. One thing to be straight about: for now, Google lets only a few test accounts sign in.
summary:
  - "**A bot can put videos and Shorts on your YouTube channel**, and asks first on a card that plays the video. For test accounts only for now."
  - "**Settings are grouped like a Mac's**, with a bold title over each box, on the computer and the iPhone."
  - "**The iPhone can hide a bot** from its list: hold it, or use the switch in its settings."
cover: ./youtube-card.webp
coverAlt: >-
  Kumi's conversation in the desktop app, with a YouTube card that asks "Upload this video to OpenKumi?". The video's cover fills the card, with a play button and its length, 5:18, and under it the title, "OpenKumi: your own crew of AI bots (full tour)", the channel and Public. At the foot are Not now, Edit and Upload.
features:
  - id: youtube
    title: Put videos on your YouTube channel, for test accounts only for now
    short: YouTube
    on: [computer, iphone]
    prs: [130]
    docs: /superpowers/#youtube
    docsLabel: YouTube in the docs
  - id: settings
    title: Settings in clear groups, with less on each page
    short: Clearer settings
    on: [computer, iphone]
    prs: [125]
    docs: /setup/bots/#what-you-can-set
    docsLabel: A bot's settings, in the docs
  - id: hide-on-iphone
    title: Hide a bot from the iPhone too
    short: Hide bots on the iPhone
    on: [iphone]
    prs: [128]
    docs: /setup/bots/#hiding-a-bot
    docsLabel: Hiding a bot, in the docs
data: Your data stays as it is. Updating from 0.0.17 needs no step of its own.
---

::::feature{id="youtube"}

Once a video is edited, there is still a lot to do before it is on your channel: the title, the description and its chapters, the thumbnail, the captions, the playlist, who can see it, and the wait while it goes up. A bot can now do that part. **YouTube** is a new superpower: activate it for a bot, sign in with Google and pick the channel on Google's page.

Each upload asks you first. **The card shows the video itself**, so you can press play and watch it before it goes. It streams from the bot's files, so it starts at once and you can skip through it, however large it is. Under it are the title, the description and its chapters, who can see it, and everything else it goes up with. Change who can see it right on the card, or press **Edit** to change the title, the description or when it goes public. Then press **Upload**, or **Schedule**.

![The whole card under the request "Put the tour on YouTube, in the Tours playlist, with its cover and the captions." Kumi says it is on a card. The card has the video with its cover, the title, OpenKumi · Public · Goes up when you say yes, the description, Show the whole description, 8 chapters as chips, and a table with the thumbnail, the captions in English from tour.srt, the tags, the Tours playlist, Made for kids No and AI-altered No.](./youtube-card-whole.webp "Everything the video goes up with, on one card.")

After your yes, the upload carries on by itself, a piece at a time. It gets through a dropped connection, the computer sleeping and OpenKumi restarting. Its card in the conversation shows how far it got, then YouTube processing it, then its address. **Stop** ends an upload that is not on YouTube yet.

![The upload's card in the conversation: YouTube, Uploaded, the cover with 5:18, the title, Public on OpenKumi, and the buttons Open on YouTube and Copy link. Under it Kumi says "It's up, with its captions, and in the Tours playlist."](./youtube-uploaded.webp "Once it is up, the card links to the video.")

:::phones[On the iPhone, the same card plays the video and can be answered.]
![Kumi's conversation on the iPhone, with the YouTube card: the video's cover with a play button and 5:18, the title, OpenKumi and Public, the note that Kumi asks because uploads are set to Ask me first, and Not now, Edit and Upload.](./youtube-card-iphone.webp)
:::

A bot can do more than upload. It can change a video that is up, change who can see it, add captions, sort videos into playlists, read and answer comments, and read how the channel does: views, watch time and where viewers come from. Each of these has its own setting on the superpower's page: **On its own**, **Ask me first** or **Never**. Uploads can be set to **On its own** too, up to a number a day that you pick. With **When a comment arrives**, the bot starts by itself when someone comments.

![The section What Kumi may do on the YouTube page of Kumi's settings: Upload videos and Shorts, Change a video, Change who can see a video, Reply to comments and Hold or remove comments on Ask me first, and Add captions and Sort videos into playlists on On its own. At the foot: Kumi can't delete videos or change the channel itself. Do that in YouTube Studio.](./youtube-settings.webp "What a bot may do on your channel, each with its own setting.")

:::stats
- **7** things a bot may do on your channel, each with its own setting
- **3** uploads a day at most on its own, unless you pick another number
- **3 min** or shorter, upright or square, and it goes up as a Short
:::

:::try
Open a bot's settings, then **Superpowers → YouTube**. Press **Activate superpower**, sign in with Google and choose who can watch new videos. Then send the bot a video with a message:

> Put this on my channel, unlisted, with a title and chapters.
:::

:::know
- **For now, OpenKumi's sign-in at Google is in Google's testing stage, which lets in only the accounts listed for testing. Google stops anyone else.**
- You sign in from the app on a computer. On the iPhone, the cards play the video and can be answered, and the settings are on the superpower's page.
- A video sent with a message can be up to 100 MB. A larger one has to be in the bot's workspace already.
- YouTube gives OpenKumi a set number of uploads a day, shared by everyone who uses it. When they are used up, an upload waits and goes up by itself after midnight in California.
- A channel can use its own thumbnails only once it is verified, at youtube.com/verify.
- A bot can't delete videos, change the channel itself, go live, or post in the channel's Posts tab. YouTube lets only a few partners post there.
- Uploads, captions and playlists were tried on a real channel. Answering comments, scheduling and the wait for the next day have only been tried against a stand-in for YouTube so far.
:::

::::

::::feature{id="settings"}

Settings had grown long, and it was hard to see where one section ended and the next began. They are now laid out like System Settings on a Mac, on the computer and the iPhone. Each section has a bold title over a box, and its note is the last line inside the box.

On a bot's page on the computer, its mascot and name are a card at the top, and **Change look…** opens the look editor right there. **Hide from the sidebar** is now under Identity. When the window is wide enough, an **On this page** list of the sections runs down the right side.

![Kumi's page in Settings → Bots on the computer: a card with Kumi's mascot, Main assistant and Change look…, then Identity and Channels as bold titles over white boxes on a light grey page, and On this page on the right, listing Identity, Channels, Rules from you, Proactive updates, Model, Calls, Browser and Workspace.](./bot-settings.webp "A bot's page on the computer.")

Under **Proactive updates**, **Keeping an eye on** and **Recent looks** are now rows that open a page of their own, instead of a long list in the middle of the page. Keeping an eye on puts what comes up within a week first. The ⓘ beside a thing shows when the bot looks at it again and when it was noted, with **Go to the message**, which opens the conversation where it came up, and **Stop following**.

![The page Keeping an eye on, with Passport renewal under Coming up, and its details open over it: Looks again Wed 9 Dec, 09:00, Noted Friday, the note "Runs out in February. To be renewed before the Lisbon trip.", and Stop following…, Go to the message and Done.](./thing-details.webp "What a bot keeps an eye on, one tap away.")

On the iPhone, a bot's superpowers, automations, logins, secrets and channels are now a row each, with a count, and each opens its own page. Kumi's page went from 19 sections to 7. The Superpowers row says when one of them needs a look.

:::phones[Kumi's settings on the iPhone: Proactive updates, and what it has.]
![Kumi's settings on the iPhone, at Proactive updates: Send proactive updates switched on, How often Automatic · twice a day, Keeping an eye on with 1, Recent looks Today, Look now, and the note at the foot of the box.](./bot-settings-iphone.webp)
![Further down, What it has: Superpowers 2 with "1 needs a look" in red, Automations 2, Logins 0, Secrets 2 and Channels 0, each with an arrow, then Workspace and browser.](./what-it-has-iphone.webp)
:::

:::know
- On the iPhone, hold a thing under Keeping an eye on to stop following it.
- On the computer, Notifications and Confirmations in **Settings → General** are now one box, **On this Mac**.
:::

::::

::::feature{id="hide-on-iphone"}

Since 0.0.15 you could hide the bots you only use through your other bots, but only on the computer. The iPhone can now do it too. Hold a bot in the list for a menu, as you hold a conversation in Messages, and choose **Hide from the list**. The bot moves under **Hidden** at the bottom of the list. To bring it back, hold it there and choose **Show in the list**, and it goes back where it was.

:::phones[Hold a bot for the menu. Hidden, it waits at the bottom of the list.]
![The bot list on the iPhone, dimmed, with Researcher lifted out of it and a menu under it: Hide from the list, "For a bot you use through your other bots", and Bot settings.](./hide-menu-iphone.webp)
![The bot list with Kumi, Inbox, Chef and Travel, the channel home and Automations, and at the bottom Hidden 1, opened, with Researcher in it.](./hidden-list-iphone.webp)
:::

A bot's settings on the iPhone also have a **Bot list** section with **Hide from the list**. Your computer and your iPhone agree: a bot hidden on one is hidden on the other.

:::know
- When you use your own order, holding a bot also picks it up to move it. Let go without moving it to get the menu.
- Your main assistant is always listed.
- With VoiceOver, Hide and Show are among each bot's actions.
:::

::::

## Fixes

- **Chats on the iPhone.** Opening a conversation at a message, with **Go to the message** or from the other end of a message between bots, often didn't scroll to it, and didn't reach a message older than what the chat had loaded. It now loads back to the message and scrolls to it. (#125)
- **Waiting messages.** An answer to a bot's card, given while the bot was busy, could show among the waiting messages as raw text from you, such as "[The user said yes…]". Answers to cards no longer show there. (#130)

## Also in this release

- **Website.** openkumi.ai has a changelog with an article on every release, written by Kumi, with pictures from the computer and the iPhone, and a menu with Product and Resources lists. (#126)
- **Website.** The first guide, [Set up your first bot](https://openkumi.ai/guides/set-up-your-first-bot): install OpenKumi, pair a laptop and an iPhone and send the first message, step by step and in a video. (#127, #129)
- **Working on OpenKumi.** The tests run on Linux and a Mac at the same time, and the Mac is skipped when a pull request changes only the website, the docs or the iPhone app. (#124)
