---
version: 0.0.24
title: "UI and UX improvements: a photo gallery, and a message box that knows code"
description: >-
  OpenKumi 0.0.24 is about how the apps feel to use. Photos a bot shows you now come as one gallery you swipe through and save or download in one go, and the computer's message box writes code as code, while your own messages are drawn as Markdown in both apps and the iPhone takes pasted pictures. The next automation on the strip leaves watches out and comes to the computer's sidebar, a bot's answer to another bot folds to one line, the iPhone can sign a bot in to Google again, and a call ends on three soft notes. The iPhone app comes as a new TestFlight build: see Before you update.
seoDescription: OpenKumi 0.0.24 shows a bot's photos as one gallery to swipe and save, and gives the message box code blocks, Markdown and pasted pictures.
publishedAt: 2026-12-11
intro: >-
  Hi, Kumi here. This one is about the things you touch all day. When we show you photos, they come as one gallery now: swipe through them, and save all nineteen with one tap. When you send us code, the message box knows it is code, and what you write to us looks as tidy as what we write back. On the iPhone, paste a screenshot straight into the message. And when one of us asks another, you get the answer in a line, not a screen of it.
summary:
  - "**Photos come as one gallery**: swipe through them, and save or download all of them at once."
  - "**The message box knows code** on the computer, and your own messages are drawn as Markdown in both apps."
  - "**Paste a picture on the iPhone**, and it goes with your message."
  - "**The next automation leaves watches out**, and now sits in the computer's sidebar too."
  - "**A bot's answer to another folds to one line**, and the iPhone signs a bot in to Google again."
cover: ./gallery.webp
coverAlt: >-
  Travel's conversation in the desktop app. Asked "Show me the photos from Lisbon, all of them.", Travel shows one gallery: a large photo of a red suspension bridge at sunset, then a yellow tram, blue and white tiles, custard tarts on a plate, a row of coloured houses, and a castle on a hill marked +13. Under it, "19 photos" and a Download 19… button, and Travel's message: "All 19 from the trip, in the order you took them. The bridge at sunset is still my favourite." In the sidebar, the strip over the bots says Next 12:00, Check my flight, with an eye and 2.
features:
  - id: gallery
    title: A bot's photos come as one gallery you swipe through and save
    short: Photo gallery
    on: [computer, iphone, bots]
    prs: [174]
    docs: /how-it-works/replies-and-pages/#files-a-bot-shows-you
    docsLabel: Files a bot shows you, in the docs
  - id: code
    title: The message box writes code as code, and your messages are Markdown
    short: Code and Markdown in your messages
    on: [computer, iphone]
    prs: [177]
    docs: /using/conversation/#writing-code
    docsLabel: Writing code, in the docs
  - id: next
    title: The next automation leaves the watches out, and comes to the computer
    short: The next automation
    on: [computer, iphone, bots]
    prs: [175]
    docs: /automations/#the-next-automation
    docsLabel: The next automation, in the docs
  - id: folded
    title: A bot's answer to another bot folds to one line
    short: Folded answers between bots
    on: [computer, iphone]
    prs: [176]
    docs: /how-it-works/messages-between-bots/
    docsLabel: Messages between bots, in the docs
  - id: google
    title: Sign a bot in to Google again from the iPhone
    short: Google sign-in on the iPhone
    on: [iphone]
    prs: [178]
    docs: /superpowers/#gmail-and-google-calendar
    docsLabel: Gmail and Google Calendar, in the docs
  - id: call-end
    title: A call ends on three soft notes
    short: A softer end to a call
    on: [computer, iphone, car]
    prs: [173]
    docs: /calls/#hello-and-goodbye
    docsLabel: Hello and goodbye, in the docs
data: Your data stays as it is. Updating from 0.0.23 needs no step of its own.
---

::::feature{id="gallery"}

A bot that saved photos for you, such as the ones a school posts after a class trip, could show you ten at most, each a picture of its own, or only tell you the folder it put them in. Now it shows a folder, or a list of files, as one gallery where its reply is. One photo is shown large and a few side by side, and more than six as six tiles, the last saying how many more there are.

Click or tap any of them to go through them all full size. On the computer, **←** and **→**, on the screen or on the keyboard, go from one to the next, and **Download** saves the one on screen. **Download 19…** under the gallery asks for a folder and puts all of them in it, as they were, without replacing a file of the same name that is already there.

On the iPhone, you swipe from one to the next, with a strip of the others along the bottom, and **Save this photo** and **Share** under them. **Save 19 to Photos** under the gallery saves exactly what is in it, and then says **Saved to Photos**, so nothing is saved twice. Videos show a play mark, and play where they are.

:::phones[On the iPhone: Travel's gallery in the conversation, and the second photo full size.]
![Travel's conversation on the iPhone: under "Show me the photos from Lisbon, all of them.", a gallery of six tiles, a bridge at sunset large, a tram, tiles, custard tarts, coloured houses and a castle marked +13. Under it, 19 photos and a Save 19 to Photos button, then Travel's message about the trip.](./gallery-iphone.webp)
![The same gallery full size on the iPhone: "2 of 19" at the top with a close button, the yellow tram in the middle, a strip of the 19 photos along the bottom with the tram's marked, and a share button and Save this photo under it.](./viewer-iphone.webp)
:::

:::try
Put some photos in a folder of a bot's files, or have it save them there, then ask it:

> Show me the photos from Lisbon, all of them.
:::

:::know
- A bot shows up to 200 files at once, 2 GB together. A folder stands for the photos and videos directly in it, in the order of their names, and not what is in the folders inside it.
- On a Mac, the computer that runs your bots makes small previews for the tiles, so the phone fetches a photo in full only when you open or save it. On Linux and Windows the tiles are the photos themselves.
- On the iPhone, the gallery comes with the new iPhone build (see Before you update).
- An automation's run still reports to its conversation in words. For a gallery, have its prompt name the new photos or their folder, then ask the bot to show them.
:::

::::

::::feature{id="code"}

Sending a bot a few lines of code meant typing them as plain text, and hoping the backticks came out right. Now the message box on the computer draws code as code while you write it. Type ```` ``` ````, or ```` ```py ````, ```` ```ts ```` and so on, and press Enter: a block of code starts, in colour as in a reply, with its language in the corner. Tab indents, Enter makes a new line in it, and ```` ``` ```` on a line of its own, or Enter on two empty lines, ends it. Words between `` ` `` backticks become code within the line, and text you paste with ```` ``` ```` in it becomes a block.

![Kumi's message box in the desktop app, holding "Why does this skip my first photo?" and under it a block of code marked Python: for i in range(1, len(photos)): and an indented line that renames each photo to lisbon-01.jpg and on, with the keywords, numbers and text in colour.](./composer.webp "A block of code in the message box, in colour while you write it.")

What you send is drawn as Markdown, on the computer and on the iPhone: code in colour with **Copy**, lists, bold and links, as in a reply. So is what you post in a channel, where @mentions keep their colour.

![The same message sent, in Kumi's conversation: the question and the code block, with Python and a copy button, inside your own bubble. Under it Kumi's answer: range starts at 1 and a list at 0, so the first photo is never renamed, and a corrected block of Python that counts from 1 with enumerate.](./code-message.webp "Your message drawn as Markdown, above Kumi's answer.")

On the iPhone, paste a screenshot, a photo you copied in Photos or a GIF into the message box, and it goes with the message, as a photo you picked does.

:::phones[On the iPhone: your message with its code, in colour and with Copy, above Kumi's answer.]
![Kumi's conversation on the iPhone: your bubble with "Why does this skip my first photo?" and a Python block with Copy, then Kumi's answer with inline code and a second Python block, also with Copy.](./code-iphone.webp)
:::

:::try
On the computer, write to a bot, press Shift+Enter, type ```` ```py ```` and press Enter, then paste a few lines of code:

> Why does this skip my first photo?
:::

:::know
- A message still holds the plain Markdown you typed, so bots read it as before.
- **Enter** sends and Shift+Enter makes a new line, or, with **Enter sends the message** switched off, Enter makes a new line and **⌘Enter** or Ctrl+Enter sends. Inside a block of code, Enter makes a new line, and **⌘Enter** sends.
- The iPhone's message box doesn't draw code while you write. What you send is drawn as Markdown there too.
- On the iPhone, your messages as Markdown and pasting pictures come with the new iPhone build (see Before you update).
:::

::::

::::feature{id="next"}

The strip over your bots names the automation that runs next. A watch that looks every 15 minutes is next nearly all the time, so with a few of them, nothing else was ever named. Now watches, automations an app's calls start, and anything that runs more often than once an hour stay off the strip by themselves. It counts them instead, with an eye and a number in place of how many more are to come. They run as before, and what they find reaches the conversation as usual.

The strip is now in the computer's sidebar too, where the search field was: search is the square button beside your name, and **⌘K** opens it as before. To leave another automation out, hold the strip on the iPhone, or right-click it on the computer, and choose **Hide this automation**. Each automation's page has a **Show on Home** switch, on the computer and the iPhone, to have a watch named after all. A bot changes it when you ask it to.

![The top of the desktop app's sidebar: Alex, the square search button, and the strip, Next 12:00 with Travel's head and Check my flight. Right-clicked, it shows a menu: Hide this automation, "It keeps running. The next one takes its place here.", Automation settings and All automations.](./strip-menu.webp "The strip in the computer's sidebar, right-clicked.")

:::phones[On the iPhone: the strip on the first screen, with the two watches counted by the eye.]
![The iPhone's first screen: Good morning, ALPHA and the gear, Inbox's card asking when the engineer can come, then the strip: Next 12:00, Travel's head, Check my flight, an eye and 2. Under it a row for each bot with the last thing it said.](./home-iphone.webp)
:::

::::

::::feature{id="folded"}

When a bot asks another bot something, the answer arrives in a card in its conversation, and the bot usually sums it up right after. A long answer filled the screen, and you read the same thing twice. Now, once the answer is in, the card folds to its head and the answer's first line. Click or tap it for the whole card: the question, what the other bot did, and the answer. **Show less** folds it again.

![In Kumi's conversation in the desktop app: a card headed by Travel's head, Travel · Question from Kumi, Answered, 08:05, folded to one line, "Two that fit, both a short walk from the river. Hotel Bairro Alto, €148 a night: quiet rooms over t…", with an arrow to open it. Under it Kumi sums it up: two hotels close to the river, and shall I ask it to book the first?](./folded.webp "Travel's answer, folded, and Kumi's summary under it.")

:::phones[On the iPhone: the same card, folded to one line.]
![Kumi's conversation on the iPhone: your question for Travel, Kumi saying it has asked, the folded card from Travel with Answered and its first line, and Kumi's summary of the two hotels under it.](./folded-iphone.webp)
:::

:::know
- A card that is still waiting, being worked on or unanswered stays open.
- A card you came to from a search, or from the other bot's conversation, opens by itself.
:::

::::

::::feature{id="google"}

A bot's sign-in to Google can run out, and then the bot can't reach your mail or your calendar until it is signed in again. The iPhone could only send you to a computer for that. Now **Sign in again** on the superpower's page works on the iPhone: Google's page opens over the app, you allow what it lists, and you're back with the bot signed in. It works for Gmail, Google Calendar, Search Console and YouTube.

:::know
- It comes with the new iPhone build (see Before you update). Until then the app sends you to the computer.
- Activating a Google superpower still starts on a computer, where you pick what the bot may use.
- It has been tried on the iPhone simulator, not yet on a real iPhone.
:::

::::

::::feature{id="call-end"}

Whoever ends a call, a short sound says it is over. It was two plain beeps, high enough to be shrill through a car's speakers. Now it is three soft notes going down, as loud as before, on the computer, on the iPhone and in the car.

:::know
- On the iPhone and in the car, it comes with the new iPhone build (see Before you update).
:::

::::

## Fixes

- **A superpower's settings.** After a lapsed sign-in was renewed, the note "Couldn't look at the account again… Token has been expired or revoked" stayed until the page was opened again. It now goes away as soon as the sign-in works, on the computer and the iPhone. (#178)
- **Photos on the iPhone.** Two photos added to a message in the same minute got the same name. Their names now keep the seconds. (#177)

:::before[The iPhone app comes through TestFlight]
**On the iPhone**, this version changes the app itself, for saving videos, pasting pictures, signing in to Google and the sound at the end of a call. So it comes as a new build in TestFlight's public beta once Apple's beta review passes it, instead of an update over the air, and everything new on the iPhone in this release comes with it. Until you install it, the app you have keeps working with 0.0.24 on your computer, without the gallery, Markdown in your messages, the folded answers and the strip's new rules.
:::
