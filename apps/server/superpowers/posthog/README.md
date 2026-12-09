Lets a bot dig into your product's data in PostHog, through PostHog's own service. Ask it things
like:

- "How many people signed up last week, and where did they drop off?"
- "Which errors started after Tuesday's release?"
- "Is the new-onboarding flag on for everyone yet?"

Activating it signs the bot in: you choose where your
project is hosted, US Cloud or EU Cloud, on PostHog's own page: your PostHog address starts with
`us.` or `eu.`. It works on every PostHog plan, and what the bot runs counts toward your usage as
usual.

The bot looks things up and runs queries on its own. It asks before it changes anything in your
PostHog: saving an insight or dashboard, changing a feature flag, starting an experiment or
survey, or deleting anything. Switching to another of your projects asks too, though it changes
nothing there. You can let it make changes on its own, or never, in its settings.
