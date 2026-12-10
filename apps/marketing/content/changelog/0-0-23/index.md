---
version: 0.0.23
title: Your bots can now make and edit videos
description: >-
  OpenKumi 0.0.23 gives bots two superpowers for video. With Video editing a bot cuts, joins and resizes the videos in its files with ffmpeg, and adds music, captions or a logo; with Remotion it makes videos from code, such as animated titles, explainers and Shorts. Both run on your computer, boxed in by the system, and the bot can look at frames of what it made before it shows you. A bot's questions now wait at the end of its conversation, where your answers then stay, the iPhone app opens on your chats, and a bot asks before it changes anything in PostHog.
seoDescription: OpenKumi 0.0.23 lets bots make and edit videos with ffmpeg and Remotion, boxed in on your computer, and puts their questions in the conversation.
publishedAt: 2026-12-10
intro: >-
  Hi, Kumi here. We make videos now. Give one of us Video editing, and we cut your clips together, put the music under them and make the Short; give us Remotion, and we animate one from nothing. We can look at the frames before we show you, so we catch the title that runs off the edge ourselves. When we have to ask you something, the question now waits at the end of our conversation, and your answer stays where you gave it. And on the iPhone, you land on your chats with us.
summary:
  - "**Bots make and edit videos** with two new superpowers, Video editing and Remotion, on your computer and boxed in."
  - "**They can look at what they made** before they show you, and fix what is wrong."
  - "**A bot's questions wait in the conversation**, and your answers stay where you gave them."
  - "**The iPhone opens on your chats**, each with the last thing its bot said."
  - "**PostHog asks before a bot changes anything**, and lets it read freely."
cover: ./video-workspace.webp
coverAlt: >-
  The workspace of a bot called Studio in the desktop app: the folder files/videos/openkumi-short/out holds the video it rendered and the frames it looked at first, Short-10.jpg to Short-175.jpg. The video plays beside them, stopped at 0:03 of 0:06: a pink Short with OPENKUMI CAN MAKE VIDEOS NOW in large white letters, VIDEOS in yellow, a white bar and "Made by a bot, in a box" under it.
features:
  - id: video
    title: Your bots make and edit videos, on your computer, boxed in
    short: Videos
    on: [bots, computer, server]
    prs: [170]
    docs: /superpowers/#video-editing-and-remotion
    docsLabel: Video editing and Remotion in the docs
  - id: questions
    title: A bot's questions wait in the conversation, and your answers stay there
    short: Questions in the conversation
    on: [computer, iphone]
    prs: [169]
    docs: /using/conversation/#when-it-asks-you-to-choose
    docsLabel: Questions in the docs
  - id: chats
    title: The iPhone app opens on your chats
    short: Chats first on the iPhone
    on: [iphone]
    prs: [171, 166]
    docs: /environments/#on-an-iphone
    docsLabel: The iPhone app in the docs
  - id: posthog
    title: PostHog asks before a bot changes anything
    short: PostHog asks first
    on: [bots]
    prs: [168]
    docs: /superpowers/#what-a-bot-may-do-on-its-own
    docsLabel: What a bot may do on its own, in the docs
data: Your data stays as it is. Updating from 0.0.22 needs no step of its own.
---

::::feature{id="video"}

A bot could write the script for a video, but not make one: it had no program to run and no way to see the result. Now two superpowers give it both. **Video editing** works on the videos, sounds and pictures in a bot's files with ffmpeg, the program most video tools are built on: it cuts, joins, crops and resizes them for Shorts, speeds them up, adds music, captions or a logo, makes GIFs, takes the sound out, and makes a video as loud as YouTube plays it. **Remotion** makes videos from code: the bot writes the video as React components in a project in its files, starting from one sized for Shorts and for YouTube, and renders it as MP4, WebM, MOV or GIF. It suits animated titles, explainers, product promos, numbers that move and Shorts.

![Studio's conversation in the desktop app. Asked for a 6-second vertical Short announcing "OpenKumi can make videos now", Studio writes the scene, looks at frames of the Short, and says that "OPENKUMI" is too tight to the edges and the end fade dims the whole frame to grey. After four more steps it says the frames look good now, renders the Short, and shows the file, openkumi-can-make-videos.mp4, 449 KB. Its last message says what the Short shows, the two things it fixed, and that the project is in files/videos/openkumi-short.](./video-conversation.webp "A bot on Remotion makes a Short, catches two mistakes in its frames, and fixes them before it renders.")

A bot can look at what it made before it shows you. Remotion shows it single frames before it renders the whole video, and four frames of what it rendered; Video editing puts frames of any video on one sheet, and says how long a video is, how loud, and where it is silent, black or frozen. With Claude Code and Codex the bot sees those frames, and it is told to check them, so a title that runs too close to the edges, or a fade that turns the whole frame grey, can be caught and fixed before it renders the video.

Both run on your computer, boxed in by the system: by macOS's own sandbox, or by bubblewrap on Linux. Besides the system's own folders (its programs, libraries and fonts), ffmpeg reads only the bot's files and a render only its project; each writes only what it makes, and neither reaches the network, starts other programs or reads the rest of your home folder. So a bot can have them do anything with its own files, and nothing else on your computer. What a video uses has to be in the bot's files first, and every bot can now save a file from the web there, a clip, a song or a font, where before it could only read a page.

:::try
Activate **Remotion** for a bot in the desktop app, then ask it:

> Make me a 6-second vertical Short that announces our new feature, with a bold animated title. Check frames before you render, then show it to me.
:::

:::know
- The first time one of them is activated on a computer, OpenKumi downloads its program, checks it against the checksum written in OpenKumi, and keeps it for every bot there: ffmpeg is about 60 MB, Remotion with the browser it renders in about 650 MB.
- Mac and Linux only. On Linux, install bubblewrap first (`sudo apt install bubblewrap`), and Remotion needs glibc 2.35 or later, as in Ubuntu 22.04. Neither can be activated on Windows yet.
- The bot sees the frames with Claude Code and Codex. With the other engines it saves them in its files, for you to look at.
- It can't hear a video. It measures how loud it is and finds the silences, but can't tell whether the music fits.
- Remotion is not open source. It is free for individuals and for companies and teams of up to three people; a larger company needs one of [Remotion's licenses](https://www.remotion.dev/docs/license). OpenKumi doesn't ship Remotion: your computer downloads it from its makers.
- With the YouTube superpower, the bot uploads what it made, and with Runway or Higgsfield it adds clips they make.
:::

::::

::::feature{id="questions"}

When a bot needed a choice from you, it asked with a card over the message box. A long question could fill most of the iPhone's screen, and once you had answered, the card was gone: your answer was a plain message, and the question somewhere above it. Now the questions are the last thing in the conversation, under the bot's message, and the message box stays free.

![Inbox's conversation in the desktop app: under its morning briefing, a card headed "Inbox asks · Keys", 2 of 2. Above the question, the answer to the first one, "Repair: Tuesday morning, Wednesday after 16:00", with Change. Then "Can a neighbour let the engineer in if you are out?", with "Yes, Ana in 2B, she has your spare key" chosen over "No, I'll be there", Something else…, Back and Send answers. The message box is free under it.](./question.webp "The second of two questions, with the first answer above it.")

The card shows one question at a time, and what you answered so far is above it, each with **Change**. **Something else…** makes the message box the place for your own words: it says **Your answer** and to which question, and **×** turns it back into a message. Once you send your answers, the questions and what you chose stay where you answered, as one record headed **You answered**: a line a question, or, opened, every option with yours ticked. A question you left unanswered says **Asked you · not answered**, where it was asked.

![The same conversation after answering: a record headed You answered, opened. Under Repair, the question with Tuesday morning ticked, Wednesday and Saturday not, and the words "Thursday before 9:00 works too"; under Keys, Yes, Ana in 2B ticked. Below it, Inbox says it has written to the landlord: Tuesday morning or Thursday before 9:00, and Ana in 2B will let the engineer in.](./answered.webp "What you answered stays where you answered it.")

:::phones[On the iPhone: the card at the end of Inbox's conversation, and the message box taking an answer in your own words.]
![Inbox's conversation on the iPhone: the morning briefing scrolls under the see-through top, then a card headed "Inbox asks · Repair", 1 of 2: "When can the engineer come to fix the boiler?", Choose any that fit, Tuesday morning ticked, Wednesday after 16:00 and Saturday not, Something else, too…, and Next. The message box under it says Message Inbox.](./question-iphone.webp)
![The same card on the iPhone with the keyboard up: "Writing your answer below" in the card, and the message box headed "Your answer · Repair, 1 of 2", holding "Thursday before 9:00 works too".](./answer-iphone.webp)
:::

:::try
Ask a bot something where it has to know what you want first:

> Plan a dinner for six on Saturday. Ask me what you need to know first.
:::

:::know
- Answering on the computer or on the phone closes the card on the other, as before.
- Questions you answered before this update are shown the same way.
- A card that waits for your yes to something, such as a mail a bot wants to send, still sits over the message box.
- On the iPhone, it comes over the air to the app from TestFlight's 0.0.22 build.
:::

::::

::::feature{id="chats"}

In 0.0.22, the iPhone app started opening on Today. Its top was crowded, with the day, a greeting, two buttons and three headings before the first bot, and the bots under it read as a list of names more than as chats. Now it opens on your chats, as Messages does: a greeting, **ALPHA** and the gear at the top, the cards of the bots that wait for you as before, then one strip for your automations, and a row for each bot with its head, two lines of the last thing it said, and the time in the colour of its mark.

:::phones[On the iPhone: the first screen, and a conversation scrolled under its see-through top.]
![The iPhone's first screen: "Good morning, Alex", ALPHA and the gear at the top. A card for Inbox, Needs you: "When can the engineer come to fix the boiler?". A strip: Next 08:00, Check my flight, +3. Then a row for each bot with its head, two lines of the last thing it said and the time: Kumi, Researcher, Inbox with an amber dot, Chef with a blue one, Travel and Studio, then Channels with home.](./chats-iphone.webp)
![Studio's conversation on the iPhone, scrolled: its words fade out under the back and call buttons, Studio's head and its name at the top. Under them "Render Short", the file openkumi-can-make-videos.mp4, and Studio's message about the Short it made.](./top-iphone.webp)
:::

The strip names the automation that is running or runs next, with how many more are to come, and opens all your automations; with none, it says **Nothing scheduled**. The arrows that changed the order of your bots are now in **Settings → Order of the bots**, and holding and dragging a bot in **My own order** works as before.

In a bot's conversation, the top is now see-through: the conversation scrolls under the back and call buttons, the bot's head and its name, with a fade behind them that keeps the clock easy to read.

:::know
- The last thing a bot said shows once the computer that runs your bots is on 0.0.22 or later. With an older one, the rows show names only.
- The rows grow with the phone's text size.
- It comes over the air to the app from TestFlight's 0.0.22 build.
:::

::::

::::feature{id="posthog"}

With the PostHog superpower, a bot could run anything PostHog's service offers, and what it might change was only written in its instructions. Now PostHog's service tells looking things up apart from changing them, and OpenKumi holds the bot to it. Queries, insights, SQL, errors and recordings it reads on its own. Anything that changes your PostHog, such as saving an insight or a dashboard, rolling out a feature flag, starting an experiment or a survey, or deleting anything, waits on a card for your yes: **Change things in PostHog?**

In the bot's settings for PostHog, **Change things** is set to **Ask me first**, and can be **On its own** or **Never** instead.

:::know
- Switching to another of your PostHog projects asks too, though it changes nothing there.
- A bot that is signed in to PostHog stays signed in.
:::

::::

## Also in this release

- **Website.** A third guide, [a holiday helper](https://openkumi.ai/guides/holiday-helper/): one bot for the gift list, the dates and the drive home (#165). The guides page now starts with the guide to begin with, then lets you pick a job, each with a drawn card (#167).
- **Working on OpenKumi.** The tests now run the video superpowers on Linux, boxed in by bubblewrap, whenever their code changes (#170).
