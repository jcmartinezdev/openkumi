Lets a bot look into your projects on Supabase, through Supabase's own service. Ask it things
like:

- "What tables does the shop project have, and how are orders linked to customers?"
- "How many people signed up this week?"
- "Did the API log any errors in the last hour? Does the security advisor flag anything?"

Activating it signs the bot in: you approve it on Supabase's own page, and choose one organisation
there. Pick the one that holds the projects you want it to see; for another, sign it in again.
Supabase gives the bot the same rights as you in that organisation, including changing data, so
the bot treats your projects as read-only unless you ask for a change. Branches need a paid
Supabase plan.

The bot reads freely: tables, queries that only read, logs and advisors. Rows can hold personal
data, so it shows only what you asked for. It asks before it runs SQL that changes data or tables,
applies a migration, deploys an edge function, or creates, pauses or restores a project or branch,
which can cost money.
