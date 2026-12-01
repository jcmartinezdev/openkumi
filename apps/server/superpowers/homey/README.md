Lets a bot check and control your smart home, through [Homey](https://homey.app/)'s own service.
Ask it things like:

- "Is anything still on downstairs?"
- "Dim the living room to 30% and set the Movie night Mood."
- "Start the Leaving home Flow."
- "Every night at 11, tell me if a door or window is open, and only then."
- "Show me the house on one page: temperatures, lights, and what's open."

It works on a call and from the car too: "I'm ten minutes away, turn the heating up."

**What you need.** A Homey account with a Homey Pro or Homey Cloud. One person reported that it
did not work with a free account, so yours may need a paid Homey plan.

**Signing in.** Activating it signs the bot in: you approve it on Homey's own page, with your
Homey account. The bot then reaches the same devices, Flows and Moods as that account.

**More than one home.** The bot reaches every Homey that account can. It asks which home you
mean and remembers your usual one. To keep a bot to one home for certain, sign it in with a
Homey account that was invited to that home only.

**Where it works.** It goes through Homey's service on the internet, not your home network, so
the bot does not have to be at home. Your Homey has to be online.

**What the bot asks first.** It reads freely, and does everyday things when you ask: lights,
heating, blinds, music, Flows, Moods. It asks before it unlocks a door, opens a garage door or a
gate, or switches an alarm off, and it never does any of those in an automation, where nobody is
there to approve. It also asks before it makes or changes a Flow, renames a device or moves one
to another room. That is an instruction to the bot, not a lock, so give this superpower only to
a bot you trust with your home.

**Limits.** Homey decides what the bot can do: today that is checking and controlling devices,
starting, making and changing Flows and Advanced Flows, renaming devices or moving them to
another room, and setting Moods. It cannot tell the bot the moment something happens at home;
the bot looks every so often instead.
