Lets a bot look into your sites on Netlify, through Netlify's own service. Ask it things like:

- "Did the latest deploy of each of my sites succeed?"
- "Which pages of the shop returned server errors in the last day?"
- "What came in through the contact form this week?"

Activating it signs the bot in: you approve it on Netlify's own page. The bot then acts as your
Netlify account. How far back request logs reach depends on your Netlify plan.

For a failed deploy, the bot sees its state and Netlify's error message; for the full build log it
gives you the deploy's link. Netlify's deploy tool does not upload your files: it gives a command to
run in your project's folder, which the bot passes on to you.

The bot reads freely. It asks before it changes environment variables, who can visit a site, forms
or extensions, creates a project, or deletes anything, such as a form submission.
