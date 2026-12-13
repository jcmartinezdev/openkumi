# Dashboards

Open **Dashboards**, the third tab on the computer's sidebar and the phone's tab bar. With none yet, the page is the start of one; otherwise **New dashboard** (**+** on the phone) opens it. The bot is the chip at the top; starting from a bot’s settings or the dashboard button in its chat chooses it for you. The list shows each dashboard as a card with its first number and its last readings (`DashboardSummary.headline`), pinned ones first. Each uses only the chosen bot’s accounts.

The logic both apps share is in `packages/client/src/dashboards.tsx`: the list (`useBoards`), what a bot can read (`useReadiness`), the starters, the builder (`useBuilder`) and an open dashboard (`useBoard`). Each app draws it its own way: `apps/web/src/Dashboards.tsx` and `apps/mobile/app/dashboards/`.

You can also ask in chat, “Turn my weekly report into a saved dashboard.” If you leave the destination open, the bot asks whether to save in **Dashboards** or show a one-time view in chat. Choose **Review dashboard** on the draft card: the builder opens with the bot’s widgets, each read once. Check them and choose **Save**. The card then opens the saved dashboard. A one-time view stays in the conversation.

## Custom views

Ask the bot to “Save my weekly report as a dashboard. Keep its colors and charts, and let me filter by channel.” In **Review dashboard**, try the controls and check **Filter data** for which report columns the view receives. After saving, switch between **Custom view** and **Widgets & history**. Filters affect the view locally. Alerts still use the unfiltered widget readings. Refreshing the data or reopening a view starts its controls at their defaults.

For a dashboard saved before custom views, ask the same bot to redesign it with the same title and source fields. Choose **Review design on existing dashboard**, then **Save**, to keep the dashboard, alerts and history. This option appears for one unambiguous active or paused dashboard with matching sources. Otherwise saving makes a new dashboard. The old widgets alone cannot reconstruct a layout or dimensions that were never saved.

### Building a view with propose_dashboard

Supply `html` as a responsive fragment (up to 150,000 characters) with inline styles and scripts. Both apps draw the same design in an isolated frame with the chat page theme variables. Use inline SVG or canvas for charts. Remote libraries and external links are unavailable. Use `textContent` for strings from a report.

- `window.dashboard.widgets` follows the proposal order even when the owner reorders the tiles. Each entry has `title`, numeric `value`, formatted `display`, `at` in milliseconds, `stale`, and `history` of `{at,value}` points with null for failed reads. A new draft can have empty history.
- To filter real rows, supply e.g. `table: {widget: 1, field: "traffic.days", columns: ["date", "channel", "visits"]}`. The widget number starts at one. Only the named columns of that report array appear in `window.dashboard.rows`. Use at most 1,000 rows, 16 scalar columns and 150,000 JSON characters. The view receives neither account settings nor the whole report. If the rows change shape, the dashboard shows the error and falls back to its widgets while metric checks continue.
- The HTML is saved with the dashboard. It is never executed by the server, scheduler or alert evaluator. The table updates whenever a widget reads that file. Give related widgets the same interval to keep their readings in sync. The rows stay out of chat cards, model commentary and point history.

## Try it locally

1. Choose the **Bot activity** starter. **Automation runs** counts runs started by this bot in the last 24 hours. **Tokens** counts input and output tokens for the current hour and the previous 23 hours. Each widget is read once as soon as it has what it needs: the builder sends a one-widget preview (`POST /api/dashboards/preview`) for it.
2. Choose a frequency. Daily checks use 09:00 on the computer running OpenKumi. Add more widgets to check other sources on their own schedules.
3. Pick a number, line or bar chart, and leave **No alert**. **Save** previews the whole dashboard (reading each distinct source once) and saves that preview's ticket at once. The first history point for a new widget comes from that preview.
4. Open **Sources** to see last attempts, successful reads and next checks. **Activity & usage** shows the dashboard’s checks and model runs. Opening a saved dashboard or changing chart range reads its local history.

The host needs to be running. Missed intervals leave gaps. On wake the host checks overdue sources once. History covers up to 30 days or 3,000 points per widget. Activity shows the latest 100 entries. Pausing and archiving stop checks. Restore brings a dashboard back paused.

## Connect a source

In **Sources**, choose the account or use **Manage keys** to add a key under this bot’s Secrets. Use the narrowest access that lets you read the project. Keys stay in the bot’s vault. Never put a key into a dashboard title, prompt or feed URL.

| Source | Setup | Reading |
| --- | --- | --- |
| Linear connection | Connect Linear in Superpowers and enter the team name or ID. The connection must offer a read-only structured issue list. | Up to 20 recent issues, including closed ones |
| [Linear API](https://linear.app/developers/graphql) | Save a personal API key for `api.linear.app` and enter the team UUID. | Up to 20 open issues from backlog, unstarted and started states |
| [Sentry](https://docs.sentry.io/api/explore/query-explore-events-in-table-format/) | Save a token for `sentry.io` and enter the organization slug and numeric project ID. | Error events over the last hour |
| PostHog connection | Activate the PostHog superpower for the bot and sign in, then enter the exact event name. The count runs `execute-sql` through the superpower's read-only `exec-read` tool, in the project PostHog has open for the bot. | Occurrences of that event over 24 hours |
| [PostHog API](https://posthog.com/docs/api/query) | Dashboards saved before the connection was used: a personal API key for `us.posthog.com` or `eu.posthog.com`, the numeric project ID and the exact event name. The apps no longer offer it for a new widget. | Occurrences of that event over 24 hours |
| Public JSON | Enter a public HTTPS URL with no credentials, query or fragment, then pick a number from the ones in the feed (`POST /api/dashboards/fields` lists them, read once) or enter a dot-separated field such as `prices.0.amount`. | The numeric field at the time of the check |
| Bot report | Pick a JSON file in this bot’s `files/` folder, up to 2 MB. Use `files/reports/weekly/YYYY-MM-DD.json` to follow the latest dated file. | A numeric field such as `totals.visitors` or a named KPI such as `kpi:Visitors` |

A report check reads the file already on disk. The automation that writes it keeps its own schedule. The widget shows the filename and modification time so you can tell how old the data is. If the newest file is unreadable, the previous reading is marked stale.

If access expires, the last good value stays visible with a stale warning. A failed read cannot trigger or resolve an alert. Check the connection, then edit and save again. A new sign-in, replacement key or changed query starts a fresh series.

## When a model runs

- **No alert** (mode `monitor`) updates the charts silently. **Just tell me** (`alert`) also sends a fixed notification when a number crosses the threshold. Neither requires a model. The first value establishes the baseline. Another alert requires a recovery and a new crossing.
- **Tell me, and ask why** (`investigate`) sends the current successful readings, including issue titles and states, to the bot’s configured model when an incident opens. You can also request this from a fixed alert. The model has no dashboard tools. It sees only the evidence provided for that request.
- **Bot commentary** is a separate option. It sends readings to the model after every refresh with new data, including manual checks, even when values stay the same.
- **Draft it** uses a model to propose settings. Review those settings and choose accounts yourself. The bot’s overall usage includes setup requests made before the dashboard exists.

A Linear API widget allows an investigation to suggest a draft. Read and edit it before choosing **Create issue in Linear**. This needs permission to create issues. OpenKumi checks the team for an exact title match before creating one. If the result is uncertain, check Linear directly. OpenKumi never automatically retries an uncertain write or closes an issue on recovery.
