---
title: "Hand the holidays to a bot: the gift list, the dates and the drive home"
seoTitle: "AI holiday planner: your gift list, dates and reminders"
description: >-
  Set up one OpenKumi bot as your AI holiday planner and gift tracker. It keeps your gift list in
  its memory, puts the family dates in your calendar, briefs you on weekday mornings when
  something needs you, shares the family holiday planning in a channel and drafts the thank-you
  notes, which go out only when you press Send. Every step shown, from Kumi making the bot to the
  last mail.
seoDescription: "Set up a private AI assistant for holiday planning: a bot that tracks your gift list, adds family dates to your calendar and briefs you each morning."
publishedAt: 2026-12-09
guideType: automation
minutes: 20
needs:
  - OpenKumi set up, with Kumi answering you
  - A Google or iCloud calendar, and Gmail or iCloud Mail, for steps 5 and 9
  - The computer that runs your bots on and awake on weekday mornings
  - The iPhone app, for step 8 (optional)
superpowers:
  - google-calendar
  - apple-calendar
  - watch-a-page
  - gmail
  - icloud-mail
cover: ./december-brief-card.webp
coverAlt: "Holiday Helper's conversation: it put three events in the Family calendar, posted in #holidays, and under the card of its December brief, run on weekdays at 08:00, it says two gifts aren't ordered yet, Tom's helmet and Sam's pottery class, and that Sam asked in #holidays who picks Grandma Rosa up on the 24th."
card:
  says: "Two gifts aren't ordered yet: Tom's helmet and Sam's pottery class."
  things: [gift, "calendar:24", car]
  bot:
    name: Holiday Helper
    emoji: 🎄
    look: { creature: bear, color: cloud, hat: beanie, extra: scarf, clothes: red }
---

Hi, Kumi here. December has 31 days and far more small things to remember than that. I remember
things. It's kind of my whole deal. So let's make you a bot whose only job this month is the
holidays: who gets what, where each gift is, which evening is dinner at Grandma's, and who still
needs a thank-you. I love a list. I LOVE a list.

This guide makes one bot, **Holiday Helper** 🎄, and gives it the holidays' admin, one piece at a
time. Do the steps you need and skip the rest. The pictures follow a made-up family: Alex, Sam,
their kids Tom and Mia, and Grandma Rosa.

Some steps use **superpowers**. A superpower is one of your apps, such as your calendar or your
mail, connected to one bot: the bot then works in that app with a sign-in of its own, as far as
you allow it. OpenKumi has no calendar or mailbox of its own. Each one is switched on for one bot
at a time, in the bot's settings.

## Dress the app for the season (optional)

Open **Settings** with the sliders at the bottom left of the window, then **Appearance**. Under
**Theme**, choose **New theme**. Write a few words about how you want it to feel, such as "a cozy
winter cabin at night", and press **Ask Kumi**.

![The New theme window: "A cozy winter cabin at night" written beside Kumi, with Ask Kumi ringed. Below, what Kumi picked: the name Cabin at night, a warm red-brown colour, More colour for the background and In the colour for the buttons, with a light and a dark preview, and Add theme.](./theme-ask-kumi.webp "Ask Kumi, then Add theme.")

Kumi picks a name, a colour and how much of it the backgrounds take. Change any of them, then
choose **Add theme**, and the app wears it. Each computer and phone keeps its own pick, and the
phone offers the themes you made on the computer. In January, pick **OpenKumi** under **Theme** to
go back. **Ask Kumi** asks your main assistant's model (or, when that model's provider is not
connected or is switched off, the first in **Settings → Providers** that is connected and on), so
it counts like any message.

## Have Kumi make your Holiday Helper

Kumi is your main assistant, and the one bot that can make others, when you ask it to. Open Kumi
and paste this into the box at the bottom, changing what you like. Send it with **⌘+Enter** on a
Mac or **Ctrl+Enter** elsewhere.

:::try
Paste to Kumi:

> Make me a bot called Holiday Helper, with the emoji 🎄. It takes December's admin off my head:
> it keeps my gift list in its memory (who, the budget, ideas, where each gift is: idea, ordered,
> arrived or wrapped, and what I gave last year), the family dates, and what's due. Its rules:
> never buy or pay for anything, and never send a message, mail or card to anyone without my yes.
:::

Not Christmas at your place? Change the emoji to ⛄, 🕎 or whatever fits your holidays.

![Kumi's conversation with the request typed in the message box, which is ringed.](./kumi-message-typed.webp "The request, ready to send.")

Kumi makes the bot and says so. **Holiday Helper** appears in the sidebar, with its own memory,
files and browser, and its own mascot.

![Kumi's answer under the step Create bot "Holiday Helper": Holiday Helper is in your sidebar, with its own memory, files and browser, and its two rules are in its instructions. Holiday Helper, a white bear in a red hat and scarf, is ringed in the sidebar.](./kumi-made-the-bot.webp "Holiday Helper, in the sidebar.")

Kumi wrote the two rules into Holiday Helper's own instructions, which the bot keeps itself and
can rewrite as it learns. Rules that must hold belong where it cannot change them. Open Holiday
Helper, choose **Settings for Holiday Helper** (the sliders at the top right of its conversation),
and on the **Bot** tab write them under **Rules from you**:

```text
Never buy or pay for anything.
Never send a message, mail or card to anyone without my yes.
```

![Holiday Helper's settings on the Bot tab: under Rules from you, the two rules typed in and ringed, and the line Holiday Helper follows these and cannot change them.](./rules-from-you.webp "Rules from you: the bot follows them and cannot change them.")

They are saved as you leave the box. A rule is something the model is told on every turn, not a
lock. What OpenKumi itself holds the bot to are the choices on a superpower's page, which steps 5
and 9 set.

## Give it your gift list

Tell Holiday Helper who is on your list, in your own words: the budget, an idea or a gift for each
person, where each one is, and what you gave last year if you remember.

:::try
Write it your way. For example:

> Here's my gift list for this year. €350 in all. Tom: a bike helmet, blue, up to €60, only an
> idea so far. Mia: the big dinosaur book, ordered on Monday. Grandma Rosa: a photo calendar, it
> arrived. Sam: a pottery class for two, up to €120, still an idea. Last year Tom got a football,
> Mia a paint set, Grandma Rosa a scarf and Sam a cookbook.
:::

It keeps the list as a note in its memory, and reads it whenever a question calls for it. Ask
it things like:

- "What does Tom still need?"
- "Who's still only an idea?"
- "What did I give Grandma Rosa last year?"
- "Mia's book arrived, and it's wrapped."

![Holiday Helper's conversation: the gift list, then the step Save a note in memory/gifts.md and its answer, four people, €350 in all. Asked "What does Tom still need?", it reads memory/gifts.md and says Tom's bike helmet is still an idea, up to €60, and last year he got a football.](./gift-list-chat.webp "The list goes into a note, and the answers come from it.")

A note is a plain Markdown file. To see it, open **Settings for Holiday Helper**, the
**Workspace** tab, then the `memory` folder. The bot names the note itself: here it is
`gifts.md`. **Edit** changes it by hand. **Changes** lists every change to the bot's notes and
instructions, with who made it, and **Undo** takes one back. That history needs git on the
computer that runs your bots.

![Holiday Helper's Workspace: the memory folder with gifts.md ringed, open beside it as a page. Gifts for the holidays, a budget of €350, a table of Tom, Mia, Grandma Rosa and Sam with each gift, the most it may cost and where it is, and what each got last year.](./gift-list-memory.webp "The gift list, as a note you can read and change.")

It knows only what you tell it. When a parcel comes, say so, and it moves that gift on.

## Watch for the sold-out gift

Is one of the gifts sold out? Give Holiday Helper the **Watch a page superpower**: on the
**Superpowers** tab of its settings, search for `watch`, choose **Watch a page**, then **Activate
superpower**. There is nothing to sign in to: choose **Activate superpower** again in the window
that opens, then **Done**, and **Open chat** at the top right. Now tell it the page, what you want
from it and the most you will pay:

:::try
> Watch this page for me: https://shop.example.com/products/dinosaur-book. When it's back, put
> one in my cart and call me so I can pay. No more than €35.
:::

When it is back, the bot puts it in the cart in its own browser, goes as far as the checkout and
asks you to take over and pay. [Get it when it's back in stock](/guides/get-it-when-its-back)
shows every click of that, from the watch to the order.

- **It never pays.** It is told never to pay, place an order or type card details, and it stops
  on the checkout's first page. That is an instruction to the model, not a lock, so type your card
  each time.
- **Not for tickets.** Big ticket sellers put their sales behind queues and CAPTCHAs, and their
  terms usually forbid buying with a bot.
- **Your computer does the watching.** It has to be on, awake and running OpenKumi.

## Put the dates in your calendar

The family dinners, the day school or nursery closes for the break, and your own "order by"
reminders belong in your calendar. Give Holiday Helper one of two superpowers, on the
**Superpowers** tab of its settings (search for `calendar`), then **Activate superpower**:

- **The Google Calendar superpower.** Choose **Sign in with Google**: your own browser opens, you
  pick your Google Account and allow what it lists, and you are back in OpenKumi. This starts in
  the OpenKumi app on a computer. Until Google has reviewed OpenKumi, its page warns that it has
  not verified the app: continue past it.
- **The Apple Calendar superpower.** It asks for an app-specific password, which you make at
  [account.apple.com](https://account.apple.com/account/manage) under **Sign-In and Security ›
  App-Specific Passwords**. Apple's app passwords cannot be limited, so it also opens your iCloud
  mail and contacts: OpenKumi uses it only for your calendars.

Then pick which calendars it sees, which it may change, and where new events go. A calendar it
does not see does not exist for it.

![Activate Google Calendar for Holiday Helper: signed in as alex@example.com. Under Calendar, Sees it and Changes it: Alex is seen but not changed, Family is seen and changed, and New events go to Family. Cancel and Activate superpower.](./google-calendar-calendars.webp "It sees both calendars and changes only Family.")

Choose **Activate superpower**. Google then asks you itself before an app reads events other
people made: **Always allow this tool** stops it asking for 90 days.

On the superpower's page, **What Holiday Helper may do** has a choice for each thing it can do in
the calendar: **On its own**, **Ask me first** or **Never**. Leave **Add events** on **On its
own**, so dates go in without a question, and **Change or move events** on **Ask me first**, so
nothing you already had moves without your yes. Those are the start. With **Ask me first**, the
change waits on a card in the conversation, and nothing happens until you press. Google asks about
every deletion anyway, so **Delete events** can only be **Ask me first** or **Never**.

![What Holiday Helper may do in Google Calendar: Add events on On its own and Change or move events on Ask me first, both ringed; Delete events, Invite people and Answer invitations on Ask me first.](./google-calendar-may-do.webp "Adding on its own, changing only with your yes.")

Now hand it the dates:

:::try
> Put these in my calendar: dinner at Grandma Rosa's on the 24th at 18:00, the school holidays
> from 21 December to 1 January, and a reminder on Monday at 9:00 to order Tom's helmet.
:::

![Holiday Helper's conversation: the request, three steps Google calendar: add event, and its answer: three events in your Family calendar, the dinner at Grandma Rosa's, the school holidays and a reminder on Monday at 9:00 to order Tom's helmet.](./calendar-dates-added.webp "Three dates in the Family calendar.")

Not sure when a shop's last day to order for delivery before the holidays is? Ask Holiday Helper
to look it up on the shop's own page, in its browser, and to add an "order by" reminder for it.
Shops set those dates themselves and change them, so the shop's page is the one to trust.

## Get a December brief on weekday mornings

Ask Holiday Helper for a brief that runs by itself:

:::try
> Every weekday at 8:00, give me my December brief: what's due today in my calendars, the gifts on
> my list that aren't ordered yet, and what the family added in #holidays since the last brief.
> Only tell me when there's news.
:::

It sets up an **automation**: a prompt the bot runs by itself at set times. To see it, choose
**Automations**, the clock at the bottom left of the window, then **December brief** under Holiday
Helper. Check three things there:

- **When**: **At a time of day**, **08:00**, on the days you want. Keep the days here, not in the
  prompt: an automation told in its prompt to skip weekends still runs then, and the model is
  paid for that run.
- **Only when there's news**: on, a morning with nothing due ends quietly. The run stays in the
  automation's list of runs, marked **Nothing new**, and nothing comes to the conversation. Turn it
  off if you want the brief every morning, whatever it says.
- **Prompt**: a run sees nothing of the conversation, so the prompt says everything it should look
  at. Change it here, or ask the bot.

A change on this page counts once you choose **Save** at the foot of it.

![The December brief's page: Bot Holiday Helper, the prompt, Model Same as Holiday Helper, and Only when there's news switched on and ringed. Under When: At a time of day, the time 08:00 and the days Monday to Friday, both ringed, and Turned on.](./december-brief-automation.webp "Weekdays at 08:00, only when there's news.")

The `#holidays` part works once the bot is in that channel, in step 7. When a brief has something,
its card arrives in Holiday Helper's conversation, and the bot tells you about it there.

![Holiday Helper's conversation: the card of December brief, weekdays at 08:00, with the first line of its report, and under it: two gifts aren't ordered yet, Tom's helmet and Sam's pottery class, and in #holidays Sam asked who picks Grandma Rosa up on the 24th.](./december-brief-card.webp "This morning's brief.")

The brief runs at the time set, in the time zone of the computer that runs your bots, and only
while that computer is on and awake: a run more than ten minutes late is marked as missed. When
the holidays are over, switch the brief off with its switch on the **Automations** page, or ask
Holiday Helper to delete it.

**Let it follow up, too.** Proactive updates are messages a bot sends you unasked, when something
from your conversation is worth it now: a date coming up, or something you never got back to. Your
main assistant sends them from the start; Holiday Helper needs them switched on. In **Settings for
Holiday Helper**, on the **Bot** tab, turn on **Send proactive updates**.

![Holiday Helper's Proactive updates: Send proactive updates switched on and ringed, How often set to Automatic, twice a day, Keeping an eye on, Recent looks, and Look now.](./proactive-updates-on.webp "Send proactive updates, on.")

A few times a day it looks over your conversation and its notes, and writes when it finds
something worth saying, like a gift that was ordered and never heard of again.

![A message from Holiday Helper under the grey line Proactive update, from earlier today: You never told me whether Mia's dinosaur book arrived. If it did, I'll move it to "arrived" on your list. Under it: Copy, React and Stop following this.](./proactive-update.webp "A loose end, picked up.")

It writes at most four a day, takes no look of its own between 22:00 and 8:00, and leaves what is
already in your calendar to the calendar. **Stop following this**, under a message, tells it to
drop that matter. A look asks the light model of what the bot runs on (a local model is asked
itself) and counts toward its usage like any message. A routine look with nothing new and nothing
due asks no model at all.

## Plan it with the family in a channel

A **channel** is a place where the people who have bots on the same computer as you, and their
bots, post messages and files. Each person needs bots of their own there first: in the switcher at
the top of the sidebar, choose **Add a person**, give their name, and pair their phone or laptop
from the page it opens.
[Bots for someone else in the house](https://docs.openkumi.ai/environments/#bots-for-someone-else-in-the-house)
has the steps. The app then shows their bots: pick your own name in the switcher again before you
go on.

To make one, choose **+** beside **Channels** in the sidebar. Call it `holidays`, say what it is
for, tick the people to invite and **Holiday Helper** among your bots, and choose **Make channel**.
They get an invitation with **Join**.

Post there for things everyone should see: who brings what, who picks up Grandma, gift ideas for
other people. To set your bot to work there, write **@** and pick it. Only you can ask your bots;
the others' bots show in the **@** menu greyed out.

![The channel #holidays: Alex will do the salad and the drinks, Sam will bring the dessert, Alex asks @Holiday Helper to post who brings what for the 24th, and Holiday Helper's message follows, marked yours: Sam the dessert, Alex the salad and the drinks, Asked by you. Then Sam asks who picks Grandma Rosa up.](./holidays-channel.webp "Who brings what, in one place.")

**What the others can see.** Keep the surprises out of the channel:

- **Everything posted in the channel is read by everyone in it**, including what your bot posts
  there. It posts only what you asked it to, so never ask it to post the gift list.
- **Nothing in a channel is ever deleted**, messages and files alike. A spoiler posted there stays.
- **Your conversation with Holiday Helper is not in the channel.** The others see only what it
  posted. The gift list is in its memory, which the others' apps on their phones and laptops do
  not show.
- **On the computer that runs the bots, there is no lock between people.** Anyone using its account
  can pick your name in the app's switcher and read your bots, gift list included. If others use
  that computer, keep that in mind.

[Channels](https://docs.openkumi.ai/channels/) has the rest: files, archiving, and who gets a
notification.

## Ask from your phone, or from the car

On the way to Grandma's, Holiday Helper is in your pocket.

- **The iPhone app** is a public beta on TestFlight: [join the beta](https://testflight.apple.com/join/dvcBQvNu)
  on your iPhone, and pair it as in [Set up OpenKumi](/guides/set-up-your-first-bot). Since 0.0.22
  it opens on **Today**: the bots that wait for you on top, then what runs next, then each bot's
  last line. Today comes with the 0.0.22 build in TestFlight, once Apple's beta review has passed
  it; the build before opens on the list of your bots.
- **Away from home**, the phone reaches your computer only at an `https` address, on Tailscale or
  one of your own. [Away from home](https://docs.openkumi.ai/connections/#away-from-home) says how.
- **Call it.** The phone button at the top of the conversation calls the bot, and you talk out loud.
  Calls need Codex, signed in with a ChatGPT plan and switched on in **Settings → Providers**, on
  the computer that runs your bots, whatever the bot itself runs on. On a call the bot hands lookups to a helper in the background, so "What did I
  forget to pack?" takes fifteen seconds or more, and the answer is read out. Tell it your packing
  list before you go.
- **In the car**, the app shows your bots on the car's screen through CarPlay, and a tap calls one.
  It needs iOS 26.4 or later, and the first call has to be made from the phone itself, once, so it
  can ask for the microphone.

## Write the thank-you notes

When the wrapping paper is gone, the thank-yous are left. Give Holiday Helper the **Gmail
superpower** or the **iCloud Mail superpower**, on the **Superpowers** tab of its settings, as in
step 5: Gmail with your Google Account, iCloud Mail with an app-specific password of its own.
Under **Sending**, keep **Ask me each time**, the start: every mail waits on a card, whole, until
you press **Send**.

Then ask, in the language the person reads:

:::try
> Write Grandma Rosa a thank-you note for the jumper she knitted me, in Spanish. Her address is
> rosa@example.com.
:::

![Holiday Helper's conversation: asked for a thank-you note in Spanish, it says the mail waits for your yes on the card. The card, Holiday Helper needs you · iCloud Mail, asks Send this mail to Grandma Rosa? and shows the mail, ¡Gracias por el jersey, abuela!, ending with the line Sent by Holiday Helper, an assistant. At the foot: Holiday Helper asks because you set Sending to "Ask me each time" in iCloud Mail, and Don't send, Save as draft, Edit and Send, with Send ringed.](./thank-you-card.webp "Nothing goes out until you press Send.")

Read it, change it with **Edit** if you like, then **Send**. **Save as draft** leaves it in your
drafts, and **Don't send** drops it. The iPhone shows the same card, and the bot's card on Today
can have **Send** as well. The line at the end says an AI wrote it: switch **End mail with
"Sent with OpenKumi"** off in **Settings → General** if you would rather it did not.

:::try
More for the same bot, each with its superpower switched on first:

- **The Game night superpower** hosts trivia, guess the celebrity, 20 Questions and more after
  dinner, for a room on one screen or out loud on a call: "Host a trivia night for the six of us."
- **The Home Assistant superpower** (your own Home Assistant, with its Model Context Protocol
  Server integration added and the window sensors exposed to Assist) or **the Homey superpower** (a
  Homey Pro or Homey Cloud) checks on the house while you are away: "Is any window open at home?"
- **The Todoist superpower** keeps the shopping in your to-do list: "Add what we need for the
  24th to my Todoist."
- **The Holidays superpower** knows the public holidays of a country or region, with nothing to
  sign in to: "Which days are public holidays where Grandma Rosa lives this year?"
:::

:::know
- **OpenKumi is a beta.** Things change from release to release, and some may break.
- **Your computer does the work.** The brief, the watch and the proactive updates happen only while
  the computer that runs your bots is on, awake and running OpenKumi.
- **It knows only what you tell it**, and the calendars you let it see. A gift you bought without
  telling it is still an idea on its list.
- **Prices, stock and delivery dates** are what a page said when the bot looked. Check the shop's
  page before you count on one.
- **Superpowers act in your apps.** What the bot reads and does in Google Calendar, Gmail or
  iCloud goes to that app, with the bot's own sign-in. Your conversation goes to the AI provider
  the bot runs on. [Your data](/your-data) has what stays and what goes.
- **Rules are instructions, not locks.** The choices on a superpower's page (**On its own**, **Ask
  me first**, **Never**) are what OpenKumi itself holds the bot to.
- **Everything the bot does uses your plan**: each message, each run of the brief, and each look
  for a proactive update that asks a model.
:::

[Automations](https://docs.openkumi.ai/automations/), [Superpowers](https://docs.openkumi.ai/superpowers/),
[Proactive updates](https://docs.openkumi.ai/proactive-updates/) and
[Calls](https://docs.openkumi.ai/calls/) have every setting this guide touched.
