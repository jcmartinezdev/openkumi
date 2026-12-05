---
version: 0.0.5
title: Pick whose bots you see
description: OpenKumi 0.0.5 puts a switcher at the top of the desktop app's sidebar and of Settings. It picks whose bots the app shows, from each person on this computer and the other computers the app is connected to. Settings are now grouped under the person picked, with their name, pairing and devices together on one Profile & devices page.
seoDescription: OpenKumi 0.0.5 adds a switcher to the desktop app that picks whose bots it shows, and groups Settings under the person picked.
publishedAt: 2026-11-24
intro: Hi, Kumi here. Since 0.0.3 several people can have bots on one computer. Now a switcher at the top of the sidebar says whose bots you are looking at. Pick another name, and the app shows that person's bots. Switching is open to anyone at the computer, with no PIN per person.
summary:
  - "**A switcher at the top of the sidebar and of Settings** picks whose bots the desktop app shows."
  - "**Add a person** there gives someone else bots on this computer, and switches to them."
  - "**Settings are grouped under the person picked**, with their name, pairing and devices on one **Profile & devices** page."
cover: ./providers.webp
coverAlt: The Settings window of the desktop app. At the top left is the switcher, showing Alex on this computer. Under it are Alex's pages, from Profile & devices to Privacy, and then the pages of this app, starting with Appearance and Chat. The Providers page is open.
pictures: 0.0.17
features:
  - id: switcher
    title: Pick whose bots you see
    short: The person switcher
    on: [computer]
    prs: [43, 45]
    docs: /environments/#bots-for-someone-else-in-the-house
    docsLabel: Bots for someone else in the house, in the docs
data: Your data stays as it is. Updating from 0.0.4 needs no step of its own.
---

::::feature{id="switcher"}

Once two people have bots on one computer, the app has to know whose bots to show. The same goes for a second computer of yours that runs bots, which used to have a dropdown of its own.

Both are now in one place. A switcher at the top of the desktop app's chat sidebar, and at the top of Settings, picks whose bots the app shows: each person on this computer, and the other computers it is connected to. The app remembers who was picked.

![The switcher at the top of the sidebar, open. Under "On this computer" are Alex, ticked, and Sam. Below them are Add a person and Connect to another computer.](./switcher.webp "The switcher, open: who has bots on this computer, and Add a person.")

### Adding someone

**Add a person**, in the switcher, gives someone else bots on this computer and switches to them.

### Settings, by person

Settings are grouped under the person picked. Their name, pairing and devices are together on one **Profile & devices** page. The picture at the top of this page shows it: the switcher, then that person's pages, then the pages that belong to the app itself.

:::try
Click the name at the top of the sidebar and choose **Add a person**. Give their name, and the app switches to them.
:::

:::know
- Switching is open. There is no PIN per person, so anyone at the computer can pick anyone.
- Another computer is shown by whose bots it holds and the computer's own name, such as "Ana / mac-mini".
- People are picked on the computer that runs the bots. A phone paired with one person's server shows only that person's bots.
:::

::::
