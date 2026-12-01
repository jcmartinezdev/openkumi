Lets a bot see how things are at home and control your devices, through your own
[Home Assistant](https://www.home-assistant.io/). Ask it things like:

- "Is anything still on downstairs?"
- "Turn off the kitchen lights and set the living room to 30%."
- "Every night at 11, tell me if a door or window is open. Only when there is one."
- "Add oat milk to the shopping list."

It also works while you talk to the bot on a call, or from the car.

## What you need

1. **Home Assistant, with the "Model Context Protocol Server" integration.** In Home Assistant,
   open Settings → Devices & services → Add integration, and add *Model Context Protocol Server*.
2. **Devices shared with Assist.** The bot sees and controls only what you expose under
   Settings → Voice assistants → Expose. Anything you leave out does not exist for the bot, so
   leave out what it should never touch.
3. **Best: a Home Assistant user for the bot.** Under Settings → People → Users, add a user that
   is not an administrator, and sign the bot in as that user. You can then see what the bot did
   under its own name, and take its access away without touching yours.

## The address

Activating asks where your Home Assistant is, then opens its own sign-in page inside the bot's
browser. Give the address you open Home Assistant at from the computer that runs your bots:

- At home, in numbers: `http://192.168.1.20:8123`. You find it in Home Assistant under
  Settings → System → Network. Give Home Assistant a fixed address in your router, or the bot
  loses it when the address changes.
- With `https`, a name works too: `https://home.example.com`, or your Home Assistant Cloud
  address.

A name with plain `http`, such as `http://homeassistant.local:8123`, is not accepted, because a
name can lead somewhere else. Use the numbers instead; OpenKumi tells you which they are.

Each bot has its own address and sign-in. To use another address, choose **Change address** and
sign the bot in again.

## Limits

- The bot can read states and control devices. It cannot change Home Assistant itself: no
  automations, dashboards, add-ons or settings.
- It hears about changes only when it looks. An automation can look every few minutes; nothing is
  pushed to the bot the moment something happens.
- It is told to ask you before it unlocks or opens a door, garage or gate, and not to do so in
  an automation. That is an instruction to the bot, not a lock. For anything that must never
  happen by mistake, do not expose it to Assist.
- The "Read-only" option of the integration in Home Assistant does not hold the bot back. To keep
  it from controlling something, do not expose it.
