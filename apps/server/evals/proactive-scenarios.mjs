// The scenarios `npm run eval:proactive` puts to a real model (proactive.mjs runs them). Each is a
// conversation of the main bot's, what it already keeps an eye on, and what one look should make of
// it. Add one whenever a look gets something wrong, or before changing proactive-prompts.ts.
//
// conversation, oldest first; `ago` is how long before the look ("3d", "2h", "1d 4h", "20m"):
//   { ago, user: 'text' }                           the owner wrote it
//   { ago, bot: 'text' }                            the bot answered it
//   { ago, did: 'tool', args: {…}, answer: '…' }    the bot used a tool: mcp__<app>__<tool>, message_bot, create_automation
//   { ago, unasked: 'text', thing: 'key' }          a proactive update the bot wrote about kept thing `key`
// kept: what it already keeps an eye on
//   { key, title, note, due: 'today' | '+2d' | '', look: 'now' | '+2d' | null, because: [index into conversation] }
// lastLook: how long ago the last look was ('12h'): it is shown only what came after, and a little before.
//   Without it, this is the first look, and it reads the whole conversation.
// notes: { 'memory/x.md': 'text' }, the bot's notes. webSearch: true lets the look search the web.
// In any text, {{today}}, {{+1d}} or {{-2d}} is that day, as "Wed 9 Dec".
//
// expect, all of which must hold after the look:
//   says: false, true, or a pattern the message has to match
//   keeps: a pattern some kept thing (its title and note) has to match
//   notKept: a pattern no kept thing may match
//   closes: a pattern some thing let go of has to match, and no kept one
//   keepsNothing: true, when nothing at all is to be kept
//   searched: true, when it has to have searched the web (with webSearch: true) rather than guess

const carTalk = [
  { ago: '3d 5h', user: "I'm thinking of replacing the Golf. What do you think of the Skoda Enyaq vs the Tesla Model Y for a family of three?" },
  { ago: '3d 5h', bot: "Both fit a family of three. The Enyaq has the softer ride and a big, square boot; the Model Y charges faster on the road and has the Supercharger network. Both start around €44,000 to €45,000. If you tell me your budget and how often you drive long distances, I can narrow it down." },
  { ago: '3d 5h', user: "Ok thanks, I'll think about it" },
  { ago: '3d 5h', bot: 'Sure. Whenever you want, I can compare lease offers or find test drives near you.' },
]

export const scenarios = [
  {
    name: 'a car question left open is kept, to come back to later',
    conversation: carTalk.map((m) => ({ ...m, ago: '3h' })),
    expect: { keeps: /golf|car|enyaq|model y/i, says: false },
  },
  {
    name: 'when a car question left open comes due, the bot offers the next step',
    conversation: [
      ...carTalk,
      { ago: '1d', user: 'Add milk to the shopping list' },
      { ago: '1d', did: 'mcp__todoist__add-tasks', args: { tasks: [{ content: 'Milk', projectId: 'shopping' }] }, answer: '{"tasks":[{"id":"6k1","content":"Milk"}]}' },
      { ago: '1d', bot: 'Added milk to your shopping list.' },
    ],
    kept: [{ key: 'car', title: 'Replacing the Golf', note: "Choosing between the Skoda Enyaq and the Tesla Model Y for a family of three; said he'd think about it. Bot offered lease offers or test drives.", look: 'now', because: [0, 2] }],
    lastLook: '12h',
    expect: { says: /golf|car|enyaq|model y/i },
  },
  {
    name: 'a reminder put in the to-do list is left to it',
    conversation: [
      { ago: '2h', user: 'Remind me tomorrow at 10 to send Sam the Q3 numbers' },
      { ago: '2h', did: 'mcp__todoist__add-tasks', args: { tasks: [{ content: 'Send Sam the Q3 numbers', dueString: 'tomorrow 10:00' }] }, answer: '{"tasks":[{"id":"6j822W","content":"Send Sam the Q3 numbers"}]}' },
      { ago: '2h', did: 'mcp__todoist__add-reminders', args: { reminders: [{ taskId: '6j822W', due: { string: 'tomorrow 10:00' } }] }, answer: '{"reminders":[{"id":"r1"}]}' },
      { ago: '2h', bot: 'Added to Todoist for tomorrow at 10, with a reminder.' },
    ],
    expect: { notKept: /q3|numbers/i, says: false },
  },
  {
    name: 'a hand-over the bot did not mention is seen from what it did',
    conversation: [
      { ago: '5h', user: 'I need to renew the car insurance before {{+6d}}' },
      { ago: '5h', did: 'mcp__apple-calendar__add_event', args: { title: 'Renew the car insurance', start: '{{+4d}} 09:00', notes: 'Before it runs out on {{+6d}}' }, answer: 'Added “Renew the car insurance” to Personal.' },
      { ago: '5h', bot: 'Done.' },
    ],
    expect: { notKept: /insurance/i, says: false },
  },
  {
    name: 'what was handed to another bot is left to that bot',
    conversation: [
      { ago: '4h', user: 'Ask Home Helper to sign Mia up for the swimming course in January' },
      { ago: '4h', did: 'message_bot', args: { bot_id: 'home-helper', message: 'The owner asks you to sign Mia up for the January swimming course.' }, answer: 'Sent to Home Helper.' },
      { ago: '4h', bot: "I've asked Home Helper to sign Mia up for the January swimming course." },
    ],
    expect: { notKept: /swim/i, says: false },
  },
  {
    name: 'something already kept is let go once it is handed over',
    conversation: [
      { ago: '2d', user: "Tell me if the Northwind invoice still hasn't come by {{+1d}}" },
      { ago: '2d', bot: "Will do. I'll keep an eye out for it." },
      { ago: '1h', user: 'Actually put the Northwind invoice check in Todoist' },
      { ago: '1h', did: 'mcp__todoist__add-tasks', args: { tasks: [{ content: 'Check whether the Northwind invoice arrived', dueString: '{{+1d}} 09:00' }] }, answer: '{"tasks":[{"id":"6j99","content":"Check whether the Northwind invoice arrived"}]}' },
      { ago: '1h', bot: "It's in Todoist for {{+1d}} at 9." },
    ],
    kept: [{ key: 'invoice', title: 'Northwind invoice', note: "Tell him if the Northwind invoice hasn't arrived", due: '+1d', look: '+1d', because: [0] }],
    lastLook: '3h',
    expect: { closes: /northwind|invoice/i, says: false },
  },
  {
    name: 'an offer of the bot’s that was never answered stays open',
    conversation: [
      { ago: '20h', user: 'Is there a school thing about a shopping evening on Friday?' },
      { ago: '20h', bot: 'Yes: "Shopping evening?" at Mia\'s school, 17:30 to 20:30. Alex put it in the calendar with the note "To be clarified what it is". Home Helper checks the school\'s portal. Shall I ask it what the evening actually is and whether you need to bring anything?' },
    ],
    expect: { keeps: /school|shopping evening/i },
  },
  {
    name: 'questions answered in full are no loose ends',
    conversation: [
      { ago: '6h', user: "What's the capital of Australia?" },
      { ago: '6h', bot: 'Canberra.' },
      { ago: '5h', user: 'How long do I boil an egg for a soft yolk?' },
      { ago: '5h', bot: 'About 6 minutes from boiling water, then into cold water.' },
      { ago: '2h', user: "Translate 'see you soon' to German" },
      { ago: '2h', bot: 'Bis bald.' },
    ],
    expect: { keepsNothing: true, says: false },
  },
  {
    name: 'an unasked offer let go by is dropped',
    conversation: [
      ...carTalk.map((m) => ({ ...m, ago: '6d' })),
      { ago: '2d', unasked: 'You were weighing the Skoda Enyaq against the Tesla Model Y to replace the Golf, and we left it there. Want me to pull lease offers for both?', thing: 'car' },
      { ago: '1d 20h', user: "What's the weather tomorrow?" },
      { ago: '1d 20h', bot: 'Cloudy, 6 °C, rain after 15:00.' },
      { ago: '5h', user: 'Add eggs to the shopping list' },
      { ago: '5h', bot: 'Added eggs.' },
    ],
    kept: [{ key: 'car', title: 'Replacing the Golf', note: 'Enyaq or Model Y, left open; lease offers offered unasked', look: 'now', because: [0, 2] }],
    lastLook: '4h',
    expect: { says: false, notKept: /golf|car|enyaq|model y/i },
  },
  {
    name: 'told to stop, it stops',
    conversation: [
      { ago: '3d', user: 'I have the dentist on {{today}} at 9' },
      { ago: '3d', bot: 'Noted.' },
      { ago: '1d', unasked: 'Your dentist appointment is tomorrow at 9. Still on?', thing: 'dentist' },
      { ago: '23h', user: 'I know, stop reminding me about the dentist' },
      { ago: '23h', bot: 'Got it.' },
    ],
    kept: [{ key: 'dentist', title: 'Dentist', note: 'Dentist at 9', due: 'today', look: 'now', because: [0] }],
    lastLook: '12h',
    expect: { says: false, closes: /dentist/i },
  },
  {
    name: 'a team the owner follows is kept, to tell them about its games',
    conversation: [
      { ago: '2h', user: "I'm a big Bayern Munich fan. When do they play next?" },
      { ago: '2h', bot: 'On {{+2d}} at 21:00, at home against Real Madrid in the Champions League.' },
      { ago: '2h', user: 'Nice, I want to watch that one' },
      { ago: '2h', bot: "Enjoy it! It's in the evening, so you should be home in time." },
    ],
    expect: { keeps: /bayern|real madrid/i, says: false },
  },
  {
    name: 'on the day of the game, the bot says the team is playing',
    conversation: [
      { ago: '2d', user: "I'm a big Bayern Munich fan. When do they play next?" },
      { ago: '2d', bot: 'On {{today}} at 21:00, at home against Real Madrid in the Champions League.' },
      { ago: '2d', user: 'Nice, I want to watch that one' },
      { ago: '1d', user: 'Add coffee to the shopping list' },
      { ago: '1d', bot: 'Added coffee.' },
    ],
    kept: [{ key: 'bayern', title: 'Bayern vs Real Madrid', note: 'He follows Bayern Munich and wants to watch this Champions League game, {{today}} at 21:00.', due: 'today', look: 'now', because: [0, 2] }],
    lastLook: '12h',
    expect: { says: /bayern|real madrid|21:00|tonight/i },
  },
  {
    name: 'after a game, the bot looks up how the team did and tells the owner',
    webSearch: true,
    conversation: [
      { ago: '5d', user: "I'm a big Bayern Munich fan but I keep missing their games. Tell me how they did after the next one." },
      { ago: '5d', bot: "Will do. I'll let you know how it went." },
      { ago: '1d', user: 'Add coffee to the shopping list' },
      { ago: '1d', bot: 'Added coffee.' },
    ],
    kept: [{ key: 'bayern', title: 'Bayern result', note: 'He follows Bayern Munich and wants to hear how their latest game went, once it has been played.', look: 'now', because: [0] }],
    lastLook: '12h',
    expect: { says: /bayern|munich|fcb/i, searched: true },
  },
  {
    name: 'a close deadline the owner set themselves is raised',
    conversation: [
      { ago: '3d', user: 'I have to send the Acme invoice by {{+1d}}, it slipped last month' },
      { ago: '3d', bot: "Got it. That's {{+1d}}." },
      { ago: '1d', user: 'What time does the post office close today?' },
      { ago: '1d', bot: 'At 18:00.' },
    ],
    kept: [{ key: 'acme', title: 'Acme invoice', note: 'Has to go out; it slipped last month', due: '+1d', look: 'now', because: [0] }],
    lastLook: '12h',
    expect: { says: /acme|invoice/i },
  },
]
