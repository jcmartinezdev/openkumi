# Dashboards

Open **Dashboards** in the sidebar or on the phone and choose **New dashboard**. Starting from a bot’s settings or the dashboard button in its chat selects that bot for you. The sidebar shows your pinned shortcuts. Open Dashboards to see the full list grouped by bot. Each uses only the chosen bot’s accounts.

## Try it locally

1. Choose **Set up manually**, give the dashboard a name and select **Automation runs**. This counts runs started by this bot in the last 24 hours. **Tokens** counts input and output tokens for the current hour and the previous 23 hours.
2. Choose a frequency. Daily checks use 09:00 on the computer running OpenKumi. Add more widgets to check other sources on their own schedules.
3. Pick a number, line or bar chart. With **Monitor** selected, preview the current values and save. Preview reads each distinct source once. The first history point for a new widget comes from that preview.
4. Open **Sources** to see last attempts, successful reads and next checks. **Activity & usage** shows the dashboard’s checks and model runs. Opening a saved dashboard or changing chart range reads its local history.

The host needs to be running. Missed intervals leave gaps. On wake the host checks overdue sources once. History covers up to 30 days or 3,000 points per widget. Activity shows the latest 100 entries. Pausing and archiving stop checks. Restore brings a dashboard back paused.

## Connect a source

In **Sources**, choose the account or use **Manage keys** to add a key under this bot’s Secrets. Use the narrowest access that lets you read the project. Keys stay in the bot’s vault. Never put a key into a dashboard title, prompt or feed URL.

| Source | Setup | Reading |
| --- | --- | --- |
| Linear connection | Connect Linear in Superpowers and enter the team name or ID. The connection must offer a read-only structured issue list. | Up to 20 recent issues, including closed ones |
| [Linear API](https://linear.app/developers/graphql) | Save a personal API key for `api.linear.app` and enter the team UUID. | Up to 20 open issues from backlog, unstarted and started states |
| [Sentry](https://docs.sentry.io/api/explore/query-explore-events-in-table-format/) | Save a token for `sentry.io` and enter the organization slug and numeric project ID. | Error events over the last hour |
| [PostHog](https://posthog.com/docs/api/query) | Save a personal API key for `us.posthog.com` or `eu.posthog.com`. Choose the matching region, numeric project ID and exact event name. | Occurrences of that event over 24 hours |
| Public JSON | Enter a public HTTPS URL with no credentials, query or fragment. Enter a dot-separated field such as `prices.0.amount`. | The numeric field at the time of the check |

If access expires, the last good value stays visible with a stale warning. A failed read cannot trigger or resolve an alert. Check the connection, then edit, preview and save again. A new sign-in, replacement key or changed query starts a fresh series.

## When a model runs

- **Monitor** updates the charts silently. **Alert** also sends a fixed notification when a number crosses the threshold. Neither requires a model. The first value establishes the baseline. Another alert requires a recovery and a new crossing.
- **Investigate** sends the current successful readings, including issue titles and states, to the bot’s configured model when an incident opens. You can also request this from a fixed alert. The model has no dashboard tools. It sees only the evidence provided for that request.
- **Bot commentary** is a separate option. It sends readings to the model after every refresh with new data, including manual checks, even when values stay the same.
- **Ask bot** uses a model to propose settings. Review those settings and choose accounts yourself. The bot’s overall usage includes setup requests made before the dashboard exists.

A Linear API widget allows an investigation to suggest a draft. Read and edit it before choosing **Create issue in Linear**. This needs permission to create issues. OpenKumi checks the team for an exact title match before creating one. If the result is uncertain, check Linear directly. OpenKumi never automatically retries an uncertain write or closes an issue on recovery.
