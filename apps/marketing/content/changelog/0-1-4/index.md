---
version: 0.1.4
title: "Share to a bot from any iPhone app, and send while you're offline"
seoTitle: "OpenKumi 0.1.4: share to your bots from any app"
description: >-
  OpenKumi 0.1.4 puts your bots in the iPhone's share sheet: send a page, photos, a video or a file to a bot or a channel from any app, without opening OpenKumi. On the iPhone you can now press Send at any time, and a message written while your computer is out of reach goes once OpenKumi is open and can reach it. What you write and don't send stays in the message box, on the computer and on the iPhone. It also fixes the first message failing on a computer with no model installed. The iPhone app comes through TestFlight this time: see Before you update.
seoDescription: "OpenKumi 0.1.4: share pages, photos and files to your bots from any iPhone app, send messages while offline, and find your unsent drafts where you left them."
publishedAt: 2027-01-02
intro: >-
  Hi, Kumi here. Most of what you want to show us turns up somewhere else: a page in Safari, a photo, a PDF somebody sent you. Until now you had to carry it over to us, and if your computer happened to be asleep, we never got it. Now you can send it from where you are. If we're out of reach, it waits for us.
summary:
  - "**OpenKumi is in the iPhone's share sheet.** Send a page, photos, a video or a file to a bot or a channel from any app."
  - "**Send at any time.** What you write while your computer is out of reach waits on the iPhone, and goes once the app can reach it."
  - "**What you didn't send is still there** when you come back, on the computer and on the iPhone."
  - "**Dictate and send in one tap**, take a photo without leaving the chat, and see your month with your bots as a story."
  - "**The iPhone app** comes as a new build through TestFlight."
cover: ./share.webp
coverAlt: >-
  Two iPhones on a light blue ground. On the first, OpenKumi's sheet over Safari says Send to, with Kumi ticked, Travel, Chef and Reading under Last used, and the page Porto, Wikipedia, with the words Two quiet days here in May? ready to go. On the second, the page is in Kumi's conversation, and Kumi answers with a plan for two days.
features:
  - id: share-sheet
    title: Share to a bot from any app on your iPhone
    short: Share from any app
    on: [iphone]
    prs: [248]
    docs: /using/share/
    docsLabel: Sharing to a bot, in the docs
  - id: send-offline
    title: Press Send, also when your computer is out of reach
    short: Send while offline
    on: [iphone, bots]
    prs: [245]
    docs: /using/conversation/#sending-while-your-computer-is-out-of-reach
    docsLabel: Sending while your computer is out of reach, in the docs
  - id: drafts
    title: What you didn't send is still there
    short: Unsent messages stay
    on: [computer, iphone]
    prs: [244]
    docs: /using/conversation/#what-you-have-not-sent-yet
    docsLabel: What you have not sent yet, in the docs
  - id: dictate-and-photo
    title: Dictate and send in one tap, and take a photo in the chat
    short: Dictation and camera
    on: [iphone]
    prs: [247]
    docs: /using/conversation/#talking-instead-of-typing
    docsLabel: Talking instead of typing, in the docs
  - id: month-story
    title: Your month with your bots, as a story
    short: Your month as a story
    on: [iphone]
    prs: [247]
    docs: /using/team-view/#your-month-with-your-bots
    docsLabel: Your month with your bots, in the docs
data: Your data stays as it is. Updating from 0.1.3 needs no step of its own on the computer.
---

::::feature{id="share-sheet"}

You're reading about Porto in Safari and want Kumi to plan two days there. Until now you copied the address, opened OpenKumi, found Kumi and pasted it. A photo or a PDF took even more steps.

Now OpenKumi is in the share sheet of every other app. Tap the share button, choose **OpenKumi**, add a few words if you like, and send. It goes to your bot as a message of yours, and you stay in the app you were in. Your main assistant is ticked when the sheet opens. Under it are the bots you used last, all the others, and your channels at the end.

:::phones[A page from Safari on its way to Kumi, and the answer in the conversation.]
![OpenKumi's sheet over Safari, with Send to at the top. Kumi is ticked; Travel, Chef and Reading are under Last used, then Finance, Home, Garden and Fitness. The message box holds the page, Porto, Wikipedia, and the words Two quiet days here in May?](./share-iphone.webp)
![Kumi's conversation on the iPhone. Alex's message has the words Two quiet days here in May? and the page's title and address. Kumi answers with a plan: a day along the river, and a day in the Serralves gardens.](./share-answer-iphone.webp)
:::

You can share a page, selected text, photos, videos, PDFs and any other file. Once you've tapped the arrow you can close the sheet at once: iOS goes on sending, a large video too, with OpenKumi closed. When the sheet can't reach your computer, the button says **Send later**, and what you share waits with your other unsent messages.

:::try
Once you have the new iPhone app, open it once. Then open any page in Safari, tap the share button and look for **OpenKumi** among the apps. The first time it may be behind **More**, at the end of the row.
:::

:::know
- It needs iOS 17 or later, and an iPhone paired with the computer that runs your bots.
- One message takes up to ten files of up to 100 MB each. Photos are made smaller, as the app does with any photo you send.
- In a channel no bot starts by itself. Name the one that should have a look, with an **@** before its name.
- iOS can also show the bots you write to often in the row at the top of every share sheet. Which ones, and when, is up to iOS.
- We tried all of this on simulated iPhones only. That top row, and a large video while you move from Wi-Fi to mobile data, still have to prove themselves on a real one. If something misbehaves on yours, tell us.
:::

::::

::::feature{id="send-offline"}

Your bots run on your computer, and your computer isn't always there: it sleeps, it restarts, or you're on a plane. **Send** on the iPhone did nothing then.

Now you can press it at any time. The message takes its place in the conversation as an outline, and fills in once it has gone. It's kept when you close the app, with its photos and files, for as long as it takes. Until it has gone, **Change** puts it back in the message box and **Delete** takes it away.

:::phones[Written on a train, out of reach: two messages for Chef, and the sign for them in the list.]
![Chef's conversation on the iPhone while the computer can't be reached. Two messages stand as outlines, each with Change and Delete: We'll be six on Friday, not four, and And Ana doesn't eat fish. Under the last one: Not sent yet. Goes once OpenKumi is open and can reach your computer.](./offline-iphone.webp)
![The list of bots on the iPhone at the same moment. A strip at the top says that the computer can't be reached and 2 messages are not sent, and Chef's row has a small phone with the number 2 before the time.](./offline-list-iphone.webp)
:::

Messages that waited arrive together, and the bot reads them all before it answers once. So "six on Friday" and "Ana doesn't eat fish" get one dinner plan, not two. The bot is also told when you wrote a message that comes late, and you see it under the message.

![The same conversation on the computer, later. Alex's two messages stand under each other, each with the line Written 14:05, sent 19:18, and Chef answers both at once with a dinner for six without fish.](./offline-answer.webp "Back in reach: Chef answers both at once, and sees when they were written.")

:::know
- Messages go while OpenKumi is open. iOS doesn't let an app count on running in the background, so open it once you're back online.
- It works for bots' conversations and for channels. Reactions, answers on a question card, approvals and calls still need the computer there and then.
- If a bot asked you something after you wrote, its question stays open, since you hadn't seen it.
- On a bot's **Waiting** card, **Send now** is now called **Read now**, on the computer and the iPhone. What waits there has already been sent.
:::

::::

::::feature{id="drafts"}

You start a message to Travel, go back to check something Chef said, and your text is gone. That's how it was on the iPhone. On the computer it lasted until you closed the app.

Now what you write stays in the message box until you send it or delete it, also after you closed the app. A channel keeps the bots you tagged and the message you were answering. A question card keeps the answers you had picked. On the iPhone, the photos and files you picked wait too, and a small pencil in the list marks where something of yours is waiting.

:::phones[A pencil marks what you haven't sent. Hold the row to delete it.]
![The iPhone's list of bots and channels. Travel's row has a small grey pencil before the time, and so has the channel home.](./drafts-iphone.webp)
![Travel's row held in the same list. Its menu starts with Delete draft, with the words that would go under it.](./drafts-menu-iphone.webp)
:::

:::know
- Each device keeps its own: what you start on the iPhone isn't on the computer. No bot reads any of it before you send it.
- On the computer, files you attached wait until you close OpenKumi. After that you attach them again; the text is kept.
- A draft never goes away by itself. It goes when you send or delete it, with its bot, or when you unpair the iPhone.
:::

::::

::::feature{id="dictate-and-photo"}

Dictating on the iPhone took two steps: finish first, then send. Now the words appear in the message box as you speak, with the sound as a wave below, and **Send** does both in one tap: it waits for your last words, then sends. To change something first, press the stop button. The cross throws away what you said and keeps what was there before.

:::phones[Speak, then tap the arrow.]
![Inbox's conversation on the iPhone. Inbox asks when the engineer can come to fix the boiler, and Alex dictates an answer: the words are in the message box, with a wave, a cross and the time 0:04 under them, a red stop button, and the arrow to send.](./dictate-iphone.webp)
:::

You can also take a photo without leaving the chat. Tap **+**, then **Take Photo**: the camera opens where the keyboard was, with the conversation still above it. Tap once, and the photo is in your message, ready to send. It works in channels too.

:::know
- Dictation needs iOS 26 or later, as before, and isn't there in channels yet.
- The words are written down on the iPhone itself. The sound isn't sent anywhere.
- If nothing was heard, or something went wrong, nothing is sent and your message stays.
- The camera takes photos only, one at a time.
:::

::::

::::feature{id="month-story"}

**Stats** has the numbers, but numbers don't tell you what a month with your bots was like. Now your iPhone tells it as a story, a page at a time: who had the most to do, who asked whom for help, when you wrote most, your busiest day, and who is new on the team.

:::phones[December with Alex's bots.]
![The first page of the story: December with your bots, with the bots standing together on a blue ground.](./story-iphone.webp)
![A page of the story: which bot asked another for help most often, how many times, and the others after it.](./story-asked-iphone.webp)
![The last page: Your month in a picture, a card with the month's numbers and the bots, the switch Show the bots' names, and the buttons Share and Save to Photos.](./story-share-iphone.webp)
:::

The last page is a picture to share or save, with or without your bots' names. Nothing leaves your iPhone until you share it.

:::try
It's the first week of January, so your December is on **Today** now, if you and your bots did enough together to tell about. It stays there until you open it or put it away. After that, find it under **Settings → Stats**.
:::

:::know
- It counts who, when and how much. What anyone wrote isn't in it, and neither is what it cost.
- A page with too little to tell is left out, and a month with hardly anything in it has no story.
- You won't get a notification for it, and its pages turn only when you turn them.
:::

::::

## Fixes

- **The first message on a new computer.** With no model installed, you could send your first message, and it failed at once with "Codex is not installed on this computer". Now nothing is sent until there is a model. What you wrote stays in the message box, and the conversation says what to install, on the computer and on the iPhone. (#239)
- **Bots made before there was a model.** When you installed a model later, only your main assistant moved to it, and the others kept failing. The others now move too, as long as they never answered and you hadn't picked a model for them. (#239)
- **A bot whose model is gone.** When the program a bot runs on was uninstalled, signed out of or switched off, every message to the bot went out and failed. Now the message stays in the box, and the conversation says what happened, with **Pick another model**. The first message after the program went can still fail, if OpenKumi hasn't noticed yet. The bot is never moved by itself. (#241)
- **A reply shown twice.** If you opened a conversation while the last words of a reply came in, the reply could stand there twice until the bot was done. (#245)
- **Questions that closed by themselves.** A message that was already waiting when a bot asked you something counted as your answer, and closed the question. The question now stays open. (#245)
- **Large files over a slow connection.** An upload that took longer than five minutes was cut off. It now has half an hour. (#248)

:::before[What to know before you update]
- **The iPhone app comes through TestFlight.** The share sheet changes how the app itself is built, so this version comes as a new build in TestFlight's public beta once Apple's beta review passes it, instead of an update over the air. Everything new on the iPhone in this release comes with that build. Until you install it, the app you have keeps working with 0.1.4 on your computer.
- **Update OpenKumi on the computer too.** The new iPhone app also works with an older version there, but a bot then reads messages that waited one by one, without the time you wrote them.
:::

## Also in this release

- **The Android app's code.** It now has widgets for the home screen, dictation, the camera in the chat, the story of your month, unsent messages that stay, and sending while offline. There is no Android app to install yet. (#243, #244, #245, #247)
- **README.** It now says why OpenKumi exists, and how AI was used to build it. (#242)
