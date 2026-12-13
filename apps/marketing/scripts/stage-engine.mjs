#!/usr/bin/env node
// Stands in for the `claude` program while screenshots.mjs photographs the app, for the website
// and for the docs (apps/docs/scripts/screenshots.mjs): the same command line and output as the
// real one, with replies written for their scenes. Its tool calls go to OpenKumi like a real
// model's do, so subagents start and the browser opens for real.
import crypto from 'node:crypto'
import fs from 'node:fs'
import readline from 'node:readline'

const args = process.argv.slice(2)
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const print = (obj) => process.stdout.write(JSON.stringify(obj) + '\n')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

if (args[0] === '--version') {
  console.log('2.1.0 (Claude Code)')
  process.exit(0)
}
if (args[0] === 'auth' && args[1] === 'status') {
  print({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'max' })
  process.exit(0)
}
// Asked something about itself: which models it offers, or how much of the plan is used.
if (args.includes('--input-format') && !args.includes('--system-prompt-file')) {
  const { value: line } = await readline.createInterface({ input: process.stdin })[Symbol.asyncIterator]().next()
  const asked = JSON.parse(line ?? '{}').request?.subtype
  if (asked === 'get_usage') {
    // A Max plan a fair way into its week, as the usage page shows it.
    const inHours = (hours) => new Date(Date.now() + hours * 3_600_000).toISOString()
    const rate_limits = { five_hour: { utilization: 18, resets_at: inHours(3.2) }, seven_day: { utilization: 46, resets_at: inHours(62) }, model_scoped: [{ display_name: 'Opus', utilization: 31, resets_at: inHours(62) }] }
    print({ type: 'control_response', response: { subtype: 'success', request_id: asked, response: { subscription_type: 'max', rate_limits_available: true, rate_limits } } })
    process.exit(0)
  }
  const levels = ['low', 'medium', 'high', 'xhigh', 'max']
  const models = [
    { value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default (recommended)', description: 'Opus 5.5 · Best for everyday tasks', supportedEffortLevels: levels },
    { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5', description: 'For complex work', supportedEffortLevels: levels },
    { value: 'sonnet', resolvedModel: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5', description: 'Fast, for everyday tasks', supportedEffortLevels: levels },
    { value: 'haiku', resolvedModel: 'claude-haiku-5-5', displayName: 'Haiku 5.5', description: 'Fastest' },
  ]
  print({ type: 'control_response', response: { subtype: 'success', request_id: asked ?? 'models', response: { models } } })
  process.exit(0)
}

const session = flag('--resume') ?? crypto.randomUUID()
const system = () => fs.readFileSync(flag('--system-prompt-file'), 'utf8')

/** Calls one of OpenKumi's tools, as the real program does through the address it was given. */
async function tool(name, input) {
  const url = JSON.parse(flag('--mcp-config')).mcpServers.openkumi.url
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }),
  })
  return (await res.json()).result?.content?.[0]?.text ?? ''
}

const CITIES = {
  Lisbon: ['2000', 'Day 19°, night 11°. Some rain. Direct flights from Berlin daily, 3 h 50. A decent hotel: €120–160 a night.'],
  Porto: ['3500', 'Day 17°, night 9°. The rainiest of the three. Direct flights from Berlin, 3 h 40. A decent hotel: €90–130 a night.'],
  Seville: ['5000', 'Day 23°, night 10°. The least rain. Direct flights from Berlin some days, 3 h 45. A decent hotel: €110–150 a night. Holy Week can fall at the end of March.'],
}

const COMPARISON = `Here’s how they compare for the last weekend of March:

| | Lisbon | Porto | Seville |
|---|---|---|---|
| Weather | 19°, some rain | 17°, the wettest | 23°, the driest |
| From Berlin | Direct, 3 h 50 | Direct, 3 h 40 | Direct some days, 3 h 45 |
| Hotel a night | €120–160 | €90–130 | €110–150 |

**My pick: Lisbon.** Daily direct flights, so you can leave Friday after work, and mild enough for long walks without Seville’s Easter crowds. Porto is the bargain, if you don’t mind rain.`

const HACKER_NEWS = `Here are the five most discussed on the front page right now:

| # | Story | Points | Comments |
|---|---|---:|---:|
| 1 | A 1 kB chess engine, explained line by line | 812 | 344 |
| 2 | Why we went back to a monolith | 645 | 301 |
| 3 | The quiet death of the RSS reader (2026) | 402 | 287 |
| 4 | Show HN: A tiny database that fits in a URL | 377 | 198 |
| 5 | How lighthouses got their flashes | 529 | 176 |

The monolith one is the liveliest argument, if you want something to read with coffee.`

// A page a bot shows in the conversation: a chart in the app's own colours, as the guide for pages asks.
const WEEKS = [['Week 1', 62, 22], ['Week 2', 58, 13], ['Week 3', 71, 92], ['Week 4', 66, 22]]
const SPENDING = `<style>
  body { margin: 0; font: 14px/1.4 var(--font-sans); color: var(--foreground); }
  .card { background: var(--card); border: 1px solid var(--border); border-radius: var(--radius); padding: 16px; }
  .head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 14px; }
  .head b { font-size: 15px; } .muted { color: var(--muted-foreground); font-size: 12px; }
  .key { display: flex; gap: 14px; } .key i { display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 5px; }
  .chart { display: flex; gap: 28px; align-items: flex-end; height: 170px; padding: 0 8px; border-bottom: 1px solid var(--axis); }
  .col { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%; }
  .col span { font-weight: 600; font-size: 13px; margin-bottom: 4px; }
  .bar { width: 46px; display: flex; flex-direction: column; } .bar div:first-child { border-radius: 4px 4px 0 0; }
  .weeks { display: flex; gap: 28px; padding: 6px 8px 0; } .weeks span { flex: 1; text-align: center; }
</style>
<div class="card">
  <div class="head"><div><b>Food in November</b> <span class="muted">· €406 in all</span></div>
  <div class="key muted"><span><i style="background: var(--chart-2)"></i>Eating out</span><span><i style="background: var(--chart-1)"></i>Groceries</span></div></div>
  <div class="chart">${WEEKS.map(([, home, out]) => `<div class="col"><span>€${home + out}</span><div class="bar"><div style="height:${out}px;background:var(--chart-2)"></div><div style="height:${home}px;background:var(--chart-1)"></div></div></div>`).join('')}</div>
  <div class="weeks muted">${WEEKS.map(([week]) => `<span>${week}</span>`).join('')}</div>
</div>`

/** What it says to a message, by what is in it; null when it has nothing more to say than its tool calls. */
async function answer(prompt) {
  if (system().startsWith('You dress up the mascot')) return '{"creature":"bear","color":"sky","hat":"headphones","extra":"none","clothes":"orange","emoji":"🤖"}'
  // Today's summary (apps/server/src/briefing.ts), from what the bots said in the scenes' setting up.
  if (system().startsWith("Write your part of the owner's daily briefing")) {
    const { update, messages = [] } = JSON.parse(prompt)
    const { kind, item, text } = update
    // A sentence of the bot's own about what it said last, as a model would write it.
    const SHORT = [
      ['Shall I ask it to book', 'Travel found two hotels by the river in Lisbon. Shall I book Hotel Bairro Alto, at €148 a night?'],
      ['how they compare', 'I picked Lisbon for the last weekend of March: mild, and a direct flight from Berlin.'],
      ['two hotels by the river', 'Kumi has my two hotels by the river, from €148 a night.'],
    ]
    const short = SHORT.find(([words]) => text?.includes(words))?.[1] ?? text
    const lines = text ? [{ kind: kind === 'answer' ? 'needs' : 'news', item, text: short }] : []
    // With recent chats included (Customize briefing), what a bot's own words left for today.
    if (system().includes('Also include open commitments')) {
      const today = new Date().toLocaleDateString('en-CA')
      for (const [said, todo] of [['signature for the gym contract', 'Sign the gym contract'], ['book that first', 'Book the passport appointment']]) {
        const from = messages.find((m) => m.role === 'assistant' && m.text.includes(said))
        if (from) lines.push({ kind: 'task', item: from.item, text: todo, day: today })
      }
    }
    return JSON.stringify({ lines })
  }
  // A look for a proactive update (apps/server/src/proactive.ts): the passport the owner spoke of
  // is worth a word, once. The answer names the message it goes back to by its number, as asked.
  if (system().startsWith('You look over a conversation')) {
    const about = /\[(\d+)\][^\n]*User: [^\n]*passport/.exec(prompt)
    if (!about || /Bot \(unasked\): [^\n]*passport/.test(prompt)) return '{"things":[],"say":null}'
    const because = [Number(about[1])]
    return JSON.stringify({
      things: [{ title: 'Passport renewal', note: 'Runs out in February. To be renewed before the Lisbon trip.', due: '', look_at: '', because, done: false }],
      say: { text: 'Your passport still has to be renewed before Lisbon, and that trip is at the end of March. Did you get an appointment?', because, thing: 'Passport renewal' },
    })
  }
  // Travel writes to the hotel. With iCloud Mail set to ask, the mail waits on a card for the owner's
  // yes, and what they decided comes back as a message of its own.
  if (prompt.includes('check in late')) {
    await tool('mcp__icloud-mail__send_mail', {
      to: ['Hotel Bairro Alto <reservations@bairroalto.example>'],
      subject: 'Late check-in on 27 March',
      body: 'Hello,\n\nwe would like to stay with you from 27 to 29 March. Our flight lands at 22:40, so we would reach the hotel at about 23:30.\n\nIs a check-in at that time possible?\n\nKind regards\nAlex',
    })
    return 'I’ve written to the hotel. The mail waits for your yes.'
  }
  if (prompt.includes('[The user said yes to what you asked to do') && prompt.includes('Hotel Bairro Alto')) {
    return prompt.includes('The user changed the mail') ? 'Sent, the way you put it. I’ll tell you when the hotel answers.' : 'Sent. I’ll tell you when the hotel answers.'
  }
  if (prompt.includes('My passport runs out')) return 'Then it has to be done before the end of March. The appointment is the slow part, so book that first.'
  // The last of the three to finish brings the answer.
  if (prompt.includes('<subagent_notification>')) return prompt.includes('Subagent "Seville"') ? COMPARISON : null
  if (prompt.includes('Lisbon, Porto or Seville')) {
    for (const city of Object.keys(CITIES)) {
      await tool('spawn_subagent', { name: city, task: `Weekend in ${city}, last weekend of March, from Berlin: the weather, the flights and what a decent hotel costs a night. Report in three lines.` })
    }
    return null
  }
  // Kumi asks Travel for hotels, and passes on what comes back.
  if (prompt.includes('Can you ask Travel')) {
    const travel = JSON.parse(await tool('list_bots', {})).find((bot) => bot.name === 'Travel')
    await tool('message_bot', { bot_id: travel.id, message: 'Find two hotels in Lisbon for 27–29 March, under €160 a night and close to the river. Say what each costs and why it fits.', reply_wanted: true })
    return 'I’ve asked Travel to look. I’ll tell you what it finds.'
  }
  // Travel writes back to the bot that asked, as a real model would, with the same tool.
  if (prompt.includes('<bot_message from="Kumi"')) {
    await sleep(1500)
    const kumi = /<bot_message from="Kumi" bot_id="([^"]+)"/.exec(prompt)[1]
    // Plain words: a message between bots is shown as it was written, without Markdown.
    await tool('message_bot', { bot_id: kumi, message: 'Two that fit, both a short walk from the river. Hotel Bairro Alto, €148 a night: quiet rooms over the old town, and the tram stops at the door. Memmo Príncipe Real, €156 a night: a pool with a view of the castle, and breakfast is included.' })
    return 'I sent Kumi two hotels by the river: Hotel Bairro Alto at €148 a night, and Memmo Príncipe Real at €156.'
  }
  if (prompt.includes('<bot_message from="Travel"')) {
    return 'Travel found two, both close to the river: **Hotel Bairro Alto** at €148 a night, by the tram, and **Memmo Príncipe Real** at €156, with a pool and breakfast. Shall I ask it to book the first?'
  }
  // Chef's weekly report, as a live artifact that follows each Monday's file.
  if (prompt.includes('weekly food report into a dashboard')) {
    const target = 'files/reports/weekly/YYYY-MM-DD.json'
    const html = `<style>
      section{padding:24px;border:1px solid var(--border);background:var(--card);border-radius:16px}
      .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:16px;margin:16px 0}
      small{font-size:14px;color:var(--muted-foreground)} strong{display:block;font-size:34px;letter-spacing:-.04em}
      progress{width:100%;height:18px;accent-color:var(--chart-3)} h2{margin:0 0 8px}
    </style>
    <div class="grid"></div>
    <section><h2>Weekly budget</h2><progress max="120"></progress><p></p></section>
    <script>
      const {meals}=window.artifact.data
      for (const {label,value} of meals) {
        const card=document.createElement('section')
        const title=document.createElement('small'), number=document.createElement('strong')
        title.textContent=label
        number.textContent=(label==='Spent on food'?'€':'')+value
        card.append(title,number)
        document.querySelector('.grid').append(card)
      }
      const spent=Number(meals.find(row=>row.label==='Spent on food').value)
      document.querySelector('progress').value=spent
      document.querySelector('p').textContent='€'+Math.abs(120-spent)+(spent>120?' over':' left of')+' your €120 budget'
    </script>`
    await tool('save_artifact', {
      title: 'Food this week', description: 'Weekly spending, meals and progress against your €120 budget.', html, every: 1440,
      sources: [{ name: 'meals', kind: 'report', target, field: 'kpis', columns: ['label', 'value'] }],
    })
    return 'I saved **Food this week** in Live artifacts. It checks for your latest Monday report every day.'
  }
  // Inbox needs a choice before it can answer the landlord, so it asks with a card of answers.
  if (prompt.includes('Answer the landlord')) {
    await tool('ask_user', {
      questions: [
        {
          header: 'Repair',
          question: 'When can the engineer come to fix the boiler?',
          options: [
            { label: 'Tuesday morning', description: '8:00–12:00, when you work from home' },
            { label: 'Wednesday after 16:00', description: 'After your last meeting' },
            { label: 'Saturday, 10:00–13:00', description: 'The landlord said weekends cost extra' },
          ],
          multiple: true,
        },
        {
          header: 'Keys',
          question: 'Can a neighbour let the engineer in if you are out?',
          options: [{ label: 'No, I’ll be there' }, { label: 'Yes, Ana in 2B', description: 'She has your spare key' }],
        },
      ],
    })
    return 'I’ll write to the landlord once you’ve picked.'
  }
  // Kumi has no forecast of its own, so it offers the Weather superpower on a card. Once the owner
  // activated it there, OpenKumi starts a turn of its own, with its tools, and Kumi carries on.
  if (prompt.includes('Will it rain in Lisbon')) {
    await tool('find_superpowers', { query: 'weather' })
    await tool('activate_superpower', { superpower: 'weather', why: 'To look up tomorrow’s forecast for Lisbon' })
    return null
  }
  if (prompt.includes('The user activated Weather for you')) {
    await sleep(800)
    return 'Light rain in Lisbon tomorrow morning, dry from about 2 pm, and 17° at most. Take a jacket.'
  }
  // Kumi needs a key it does not have, and asks for it in a card that keeps it out of the conversation. Still waiting when the picture is taken.
  if (prompt.includes('visited my blog')) {
    await tool('ask_secret', { name: 'plausible', site: 'plausible.io', what: 'Plausible API key', where: 'https://plausible.io/settings/api-keys' })
    return null
  }
  const city = /Weekend in (\w+),/.exec(prompt)?.[1]
  if (city) {
    await sleep(Number(CITIES[city][0]))
    return CITIES[city][1]
  }
  if (prompt.includes('Put together three days in Lisbon')) {
    await tool('browser_navigate', { url: 'https://en.wikivoyage.org/wiki/Lisbon' })
    await sleep(1500)
    await tool('browser_scroll', { direction: 'down', pages: 2 })
    // Still reading when the picture is taken.
    await sleep(30 * 60_000)
    return null
  }
  // The docs' scenes (apps/docs/scripts/screenshots.mjs).
  if (prompt.includes('front page of Hacker News')) {
    await tool('web_fetch', { url: 'https://news.ycombinator.com/' })
    return HACKER_NEWS
  }
  if (prompt.includes('what we spent on food')) {
    await tool('show_page', { title: 'Food in November', html: SPENDING, height: 260 })
    return 'Most went in the third week, on the dinner party out; the other weeks stayed under €90.'
  }
  if (prompt.includes('never suggest anything with mushrooms')) {
    const now = await tool('read_file', { path: 'AGENTS.md' })
    await tool('write_file', { path: 'AGENTS.md', content: `${now.trimEnd()}\n\n## Food\n\n- Never suggest anything with mushrooms: the owner can’t stand them.\n` })
    return 'Got it: no mushrooms, from now on. I wrote it into my instructions.'
  }
  if (prompt.includes('Go through what came in overnight')) return 'Three things need you today: the landlord asks when the engineer can fix the boiler, the gym contract waits for a signature, and Ana asks about Saturday. The rest is newsletters.'
  // Asked in a channel by its owner: it shares a file of its own there, and its last words are posted with it.
  if (prompt.includes('<channel_request') && prompt.includes('next week’s dinners')) {
    await tool('channel_post', { channel: 'home', files: [{ path: 'files/shopping-list.md', as: 'shopping/week-49.md' }] })
    return 'Next week’s dinners: minestrone on Monday, shakshuka on Tuesday, dal with spinach on Wednesday, fish tacos on Thursday and a tray bake on Friday. No mushrooms anywhere. The shopping list is in the channel’s files.'
  }
  if (prompt.includes('<automation_result>') && prompt.includes('Morning briefing')) return 'Your morning briefing is in: **three things need you today**. The landlord wants a time for the boiler engineer, the gym contract waits for your signature, and Ana asks about Saturday. Shall I draft the replies?'
  if (prompt.includes('<automation_result>') && prompt.includes('Plan next week')) return 'Next week’s dinners are planned, without mushrooms, and the shopping list is in `files/shopping-list.md`.'
  if (prompt.includes('<automation_result>')) return null
  if (prompt.includes('Plan dinners for next week')) return 'Planned: minestrone, shakshuka, dal with spinach, fish tacos and a tray bake. The shopping list is in files/shopping-list.md.'
  if (prompt.includes('Keep an eye on Friday')) {
    await tool('notify_user', { kind: 'read', reason: 'Friday’s flight now leaves at 18:40' })
    return 'Heads up: your Friday flight to Lisbon now leaves at **18:40** instead of 17:05. The hotel knows you’ll check in late.'
  }
  if (prompt.includes('Is my flight to Lisbon still on time') || prompt.includes('Check whether my flight')) return 'Nothing to report.'
  if (prompt.includes('trains from Lisbon to Porto')) {
    await tool('web_fetch', { url: 'https://www.cp.pt/passageiros/en/train-times' })
    await sleep(800)
    await tool('web_fetch', { url: 'https://www.cp.pt/passageiros/en/buy-tickets' })
    await sleep(600)
    await tool('list_files', { path: 'files' })
    await tool('write_file', { path: 'files/trips/porto-trains.md', content: '# Lisbon to Porto, Saturday\n\n| Leaves | Arrives | Train | From |\n|---|---|---|---|\n| 07:09 | 09:58 | Alfa Pendular | €24.30 |\n| 08:39 | 11:28 | Alfa Pendular | €24.30 |\n| 09:39 | 12:44 | Intercidades | €19.80 |\n' })
    return 'Three direct trains on Saturday morning: 07:09 and 08:39 on the Alfa Pendular (2 h 50, from €24.30), and 09:39 on the Intercidades (3 h 05, from €19.80). I kept them in `files/trips/porto-trains.md`.'
  }
  // It needs the owner for a sign-in, and asks in its browser's window. Still waiting when the picture is taken.
  if (prompt.includes('Star the OpenKumi repository')) {
    await tool('browser_navigate', { url: 'https://github.com/login' })
    await tool('browser_ask_user', { request: 'Sign in to GitHub, so I can star the repository' })
    return 'Starred it, thanks for signing in.'
  }
  if (prompt.includes('Sort the photos from the Lisbon trip')) {
    // Slow on purpose: what is written meanwhile waits in the queue.
    await sleep(30 * 60_000)
    return null
  }
  const canned = [
    ['Can you move my dentist', 'Done: the dentist is now Thursday at 16:30, and I told the practice by email.'],
    ['Anything in my inbox', 'Three need you today: the landlord’s question about the boiler, a signature for the gym contract, and Ana asking about Saturday. I drafted replies to all three.'],
    ['What can I cook', 'A tray of roast vegetables with feta and lemon couscous: 35 minutes, and it uses up the peppers and courgette.'],
  ].find(([start]) => prompt.includes(start))
  return canned ? canned[1] : 'On it.'
}

async function run({ message, uuid }) {
  const prompt = message.content[0].text
  print({ type: 'system', subtype: 'init', session_id: session })
  if (uuid) print({ type: 'command_lifecycle', command_uuid: uuid, state: 'started', session_id: session })
  const reply = (await answer(prompt)) ?? ''
  if (reply) {
    print({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: reply } } })
    print({ type: 'assistant', uuid: crypto.randomUUID(), message: { id: 'msg_1', content: [{ type: 'text', text: reply }] } })
  }
  if (uuid) print({ type: 'command_lifecycle', command_uuid: uuid, state: 'completed', session_id: session })
  print({ type: 'result', subtype: 'success', is_error: false, result: reply, session_id: session })
}

let last = Promise.resolve()
for await (const line of readline.createInterface({ input: process.stdin })) {
  if (!line.trim()) continue
  const said = JSON.parse(line)
  last = last.then(() => run(said))
}
await last
