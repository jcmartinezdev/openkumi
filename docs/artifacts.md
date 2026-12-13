# Live artifacts

Ask a bot to create a dashboard, interactive report or tracker in chat. You can also start in
**Artifacts**. The bot saves a page and posts a card that opens it. **Change** sends a prompt to
the same bot with the page ID attached. Ask for a different design, schedule or source, or ask
the bot to delete it. One-time pages made with `show_page` stay in the conversation.

This replaces Dashboards. Existing dashboards, alerts and history are not imported. The old
scheduler no longer runs. Existing report files and the automations that write them are unchanged.

## Try it locally

1. Ask “Make a dashboard of your automation runs and token usage for the last 24 hours. Refresh
   every 15 minutes.” Open the card and check the same page is listed in **Artifacts**.
2. Select **Change** and ask “Give the two numbers separate trend charts and refresh hourly.”
   Open the first card again. It should show the updated design with the same ID.
3. Choose **Refresh now**. Only the snapshot changes. The next scheduled check stays in place. Ask the bot to switch to manual refresh.

## How it works

The chat tools `list_artifacts` and `read_artifact` identify the bot’s pages. A direct owner prompt
allows `save_artifact`, `refresh_artifact` and `delete_artifact`. An edit names the ID and design
revision and can omit unchanged fields. Design questions and service activation keep the original
selection. New or replaced sources must read successfully before
saving. An edit to the design alone preserves the last snapshot even if a source is down.

The server stores summaries apart from content in SQLite. Apps receive summaries via
`/api/state` and change events. The viewer fetches `GET /api/artifacts/:id` and can request
`POST /api/artifacts/:id/refresh`. There is no HTTP design editor.

The bot supplies a responsive HTML fragment with inline styles and scripts. Both viewers wrap
it in the isolated page renderer with the app’s light and dark theme variables. Use inline SVG
or canvas and assign text from sources with `textContent`. The viewer supplies `window.artifact`.

- `data` maps each source name to a scalar or an array of selected records.
- `history[name]` contains up to 288 numeric samples with `at` and `value`.
- `reports[name]` gives a report’s filename and modification time as `file` and `modified`.
- `refreshed` is the snapshot time. All timestamps are milliseconds.

A source can count `runs` or `tokens`, select fields from public HTTPS `json`, read a `report`
under this bot’s `files/`, or call a read-only superpower `tool` with fixed arguments. Use
`field` for a dot path and `columns` for a list of records. A report ending in the literal
`YYYY-MM-DD.json` follows the newest dated file in its folder. A refresh reads each distinct
input once and commits the snapshot together. Failed reads keep the last good data and mark it
stale. An automatic check runs every `every` minutes (5–10080, default 60). Zero means manual.

Signing in to a different account stops reads from that source. Ask the bot to reconnect it
to start a new series. Token renewals keep the existing connection.

Refresh never starts an automation or calls a model. To collect data that needs a bot, set up
a separate automation that writes a JSON report. The artifact only rereads that report.
