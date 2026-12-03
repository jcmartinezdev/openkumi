Lets a bot look into your Cloudflare account, through Cloudflare's own service. Ask it things
like:

- "Which Workers logged errors in the last hour, and why?"
- "List the DNS records for example.com."
- "How much traffic did the blog get this week, and how much was served from the cache?"

It reaches the whole Cloudflare API, every product, through a handful of tools: to find and call
what it needs, the bot writes a short piece of code that Cloudflare runs on its own servers. It can
also search Cloudflare's developer docs.

Activating it signs the bot in on Cloudflare's own page, in your own browser from the OpenKumi app
on your computer, or inside the bot's own browser; on the phone, only the bot's browser. First
choose how much it may do: **Read only** lets it look at everything, and **Full access** also lets
it make changes. Cloudflare starts on **Minimal**, which lets it see little more than your account
names, so most questions would fail. Then choose the accounts it may use. An account whose
administrator turned off access for outside apps is not offered.

The bot looks things up freely. It asks before it deploys or deletes a Worker, changes a DNS
record, a firewall rule or any other setting, deletes anything, or does anything that costs money.
