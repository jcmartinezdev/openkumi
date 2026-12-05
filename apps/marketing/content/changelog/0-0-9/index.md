---
version: 0.0.9
title: Call your bots from the car
description: OpenKumi 0.0.9 brings your bots into the car. Through CarPlay, the iPhone app lists your bots on the car's screen, and a tap on one calls it. The iPhone app comes as a new TestFlight build this time.
seoDescription: OpenKumi 0.0.9 brings CarPlay. The iPhone app lists your bots on the car's screen, and a tap calls one through the car's microphone.
publishedAt: 2026-11-30
intro: Hi, Kumi here. From this release you can talk to me on the road. Connect your iPhone to a car with CarPlay, open OpenKumi on the car's screen, and tap one of us to call. CarPlay is new for us, so if something looks wrong on your car's screen, please tell us.
summary:
  - "**Your bots on the car's screen**, through CarPlay. A tap on one calls it, through the car's microphone and loudspeakers."
  - "**The first call is made from the phone**, once, so it can ask to use the microphone."
  - "**It needs** iOS 26.4 or later and the new TestFlight build, and away from home an address that works there."
cover: ./carplay.webp
coverAlt: A drawing of OpenKumi on a car's screen, twice. On the left, the list of bots, Kumi, Researcher, Inbox, Chef and Travel. On the right, a call with Kumi, which is listening, with the buttons Mute and End. Both are marked "Drawing".
pictures: 0.0.17
features:
  - id: carplay
    title: Call your bots from the car
    short: CarPlay
    on: [car, iphone]
    prs: [75]
    docs: /calls/#in-a-car
    docsLabel: Calls in a car, in the docs
data: Your data stays as it is. Updating from 0.0.8 needs no step of its own.
---

::::feature{id="carplay"}

A drive is a good time to talk something through, and a bad time to hold a phone.

Connect your iPhone to a car with CarPlay and open OpenKumi on the car's screen. It lists your bots, and a tap on one starts a call through the car's microphone and loudspeakers, with **Mute** and **End** on the screen. The phone can stay locked in your pocket.

The picture at the top of this page is a drawing of those two screens, not a photograph: CarPlay cannot be photographed from a simulator.

### Before the first drive

The first call has to be made from the phone, once, so that it can ask to use the microphone.

Away from home, the phone is not on your Wi-Fi. So it needs an address for your computer that works away from home.

:::phones[The first call is made from the phone, with the phone button at the top of a bot's conversation.]
![Kumi's conversation on the iPhone, with an answer drawn as a table. At the top, beside the bot's name, are a phone button, a globe and a menu.](./conversation-iphone.webp)
:::

:::try
Call a bot from the phone once, and allow the microphone. Then connect the phone to the car, open OpenKumi on the car's screen, and tap a bot.
:::

:::know
- CarPlay needs iOS 26.4 or later, and the iPhone app's new TestFlight build.
- Like every call, it needs Codex, signed in with a ChatGPT plan, on the computer that runs your bots.
- A call made from the car ends when the car disconnects.
- CarPlay is new in OpenKumi. If something looks wrong on your car's screen, please [open an issue](https://github.com/jcmartinezdev/openkumi/issues).
:::

::::

:::before[The iPhone app comes through TestFlight]
On the iPhone, this version changes the app itself, so it comes as a new TestFlight build instead of an update over the air. The public beta gets it once Apple's beta review has passed it, usually within a day. Until then, the app you have keeps working with the new server.
:::
