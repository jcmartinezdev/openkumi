---
version: 0.0.10
title: Automations that stay quiet when nothing is new
description: >-
  OpenKumi 0.0.10 makes automations quieter and cheaper. An automation can now stay silent when a run finds nothing, so a check every few hours no longer fills the conversation with "nothing new". An automation that repeats can keep to hours of the day, so it does not run, or cost anything, at night. It also fixes the run before a missed or failed one being labelled "Missed" or "Failed" with it.
seoDescription: OpenKumi 0.0.10 lets an automation stay quiet when a run finds nothing, and keep to hours of the day so that it does not run at night.
publishedAt: 2026-11-30
intro: Hi, Kumi here. I had become a bit of a chatterbox. An automation that checked something every few hours told you "nothing new" every few hours, and it went on checking through the night. Now a run that finds nothing can stay quiet, and an automation can keep to the hours you choose.
summary:
  - "**Only when there's news**: a run that finds nothing stays in the automation's list of runs, and nothing comes to the conversation."
  - "**Only between** two times of day: an automation that repeats does not run at night at all, so it costs nothing then."
  - "**One fix**, for the labels in an automation's list of runs."
cover: ./automation-runs.webp
coverAlt: The page of the automation Check my flight in the desktop app. It was made by you, its next run is today at 10:00, and its three runs from today are each marked Nothing new.
pictures: 0.0.17
features:
  - id: only-when-news
    title: Hear from an automation only when there's news
    short: Only when there's news
    on: [computer, iphone]
    prs: [78]
    docs: /automations/#only-when-theres-news
  - id: automation-hours
    title: Keep an automation to hours of the day
    short: Hours of the day
    on: [computer, iphone]
    prs: [76]
    docs: /automations/#a-time
    docsLabel: When an automation runs, in the docs
data: Your data stays as it is. Updating from 0.0.9 needs no step of its own.
---

::::feature{id="only-when-news"}

Some automations only matter when something happened: has the flight changed, has the parcel arrived. Most of the time the answer is no, and until now a check every few hours filled the conversation with "nothing new".

Turn on **Only when there's news** on an automation's page, on the computer or the iPhone, or ask the bot to. A run that finds nothing then ends quietly. It stays in the automation's list of runs, marked **Nothing new**, and nothing comes to the conversation. The bot does not answer it either, so a quiet run costs only the run.

A run with something to tell is passed on as usual. So is a run that failed, and a watch that was paused.

:::phones[An automation on the iPhone, with three quiet runs and the switch.]
![The automation Check my flight on the iPhone, done by Travel. Its three runs from today are each marked Nothing new, and under Automation the switch Only when there's news is on.](./automation-iphone.webp)
:::

In the list of runs, **Done** now means a run that was passed on to you, and **Nothing new** one that was not.

:::try
Open a check you already have and turn on **Only when there's news**, or just ask the bot:

> From now on, only tell me about the flight check when something has changed.
:::

:::know
- The switch starts off, for what you want every time, such as a morning brief.
- Bots now turn it on for the checks and "tell me when…" automations they set up.
:::

::::

::::feature{id="automation-hours"}

A check every half hour is useful during the day. At three in the morning nobody reads it, and it is paid for all the same.

An automation that runs every so often can now keep to some hours, on every day or on the days you choose. Every 6 hours with **Only between** 07:00 and 21:00 runs at 07:00, 13:00 and 19:00, and not at all at night.

![The When section of an automation on the computer, set to Every so often: every 1 hours, with Only between switched on from 07:00 to 21:00 and a line saying it runs 15 times and then waits until 07:00. Under it are the days of the week and the switch Turned on.](./automation-hours.webp "Every hour, only between 07:00 and 21:00. The form says how many runs that makes.")

:::phones[The same on the iPhone: every 2 hours, only between 08:00 and 22:00.]
![The automation Check my flight on the iPhone. Under When, Every so often is picked, every 2 hours, with Only between switched on, From 08:00 and Until 22:00, and the days of the week under them. Above, the switch Only when there's news is on.](./automation-when-iphone.webp)
:::

Until now, a bot kept an automation quiet at night with a rule in its prompt. The run still started and was paid for. Now it does not run at all.

:::try
Set it on the automation's form, on the computer or the iPhone, or ask a bot in the same words:

> Check my inbox every 30 minutes on weekdays, between 9 and 6.
:::

:::know
- Runs are counted from the first of the two times, and a run that falls on the second still happens.
- If the computer was asleep, a run that fell due happens once when it wakes within the hours.
- The hours cannot go past midnight, and need room for two runs. For one run a day, use a time of day.
:::

::::

## Fixes

- **An automation's list of runs.** When a time of day was missed, or a run could not start, the run before it was relabelled "Missed" or "Failed" too. Now only that run is. (#78)

:::before[On the iPhone, it comes over the air to the build 0.0.9 brought]
On the iPhone, this version comes as an update over the air, which the app fetches and runs from its next start. It reaches the build that 0.0.9 brought (TestFlight build 5, the one with CarPlay). If you are on the public beta and have not had that build yet, it comes once Apple's beta review has passed it, usually within a day, and 0.0.10 follows over the air. Until then, the app you have keeps working with the new server, without the two new switches.
:::
