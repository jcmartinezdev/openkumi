# Live artifacts

Ask a bot to create a dashboard, interactive report or tracker in chat. You can also start in
**Artifacts**. The bot saves a page and posts a card that opens it. **Change** sends a prompt to
the same bot with the page ID attached. Ask for a different design, schedule or source, or ask
the bot to delete it. Once a page has stored records, delete it from **Records** in the app.
One-time pages made with `show_page` stay in the conversation.

This replaces Dashboards. Existing dashboards, alerts and history are not imported. The old
scheduler no longer runs. Existing report files and the automations that write them are unchanged.

## Try it locally

1. Ask “Make a dashboard of your automation runs and token usage for the last 24 hours. Refresh
   every 15 minutes.” Open the card and check the same page is listed in **Artifacts**.
2. Select **Change** and ask “Give the two numbers separate trend charts and refresh hourly.”
   Open the first card again. It should show the updated design with the same ID.
3. Choose **Refresh now**. Only the snapshot changes. The next scheduled check stays in place. Ask the bot to switch to manual refresh.
   For a page made from a report, **Refresh now** first offers to run the automation that writes it.
   Write a new dated file into its folder and the open page updates within about 20 seconds.
4. Ask “Build a personal finance tracker where I can add expenses and see spending by category.”
   Use **Records → New entry** and save a purchase. Open the artifact on another paired device,
   edit the amount and check **History**. Ask for a new layout and confirm the data survives.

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
- `records[name]` contains the current entries of that collection as `{ id, values }`.
- `storage.add(name, values?)` and `storage.edit(name, id)` request the app's editor from a
  click. To import one item from a connected source, pass its selected values to `add`.
  The user checks the fields in OpenKumi and saves or cancels.

## Saved records

`save_artifact` accepts up to ten named `collections`, each with a label and 1–16 fields.
Fields have a name, label and type (`text`, `number`, `boolean`, `date` or `choice`), and
can be optional. Choice fields provide an `options` list. Dates use YYYY-MM-DD. A redesign
can change labels, append choices and add collections or optional fields. Existing field
names, types and required settings stay fixed.
See the [example tracker](../apps/desktop/test/fixtures/expense-tracker.mjs).

The server creates `artifacts/<uuid>/data.sqlite` under the person's data directory on the
first save. The design and sources stay in the main database. The server chooses all paths
and SQL. It validates each change against the design revision, record version and schema.
Write requests go through the authenticated app API. The `artifact.records` event carries
the artifact ID so an open viewer can fetch the latest state. Bot tools receive no record
values. `propose_artifact_entry` posts a one-use draft card in chat. Both the message and
draft stay in regular chat history. Use the app form directly for private values.

The vault key encrypts values in entries, the 50 most recent changes and local backups.
The first change to an existing database each UTC day takes a snapshot before writing.
Up to three snapshots are kept. **History** opens a previous entry for review and individual
restore. Quotas apply across collections, with 2,000 entries or 2,000,000 bytes of encrypted
record bodies per artifact and 8 KB of JSON values per entry. Exports are plaintext.
Deleting the artifact or its bot removes the live database and its local backups.

## Live sources

A source can count `runs` or `tokens`, select fields from public HTTPS `json`, read a `report`
under this bot’s `files/`, or call a read-only superpower `tool` with fixed arguments. Use
`field` for a dot path and `columns` for a list of records. A report ending in the literal
`YYYY-MM-DD.json` follows the newest dated file in its folder. A refresh reads each distinct
input once and commits the snapshot together. Failed reads keep the last good data and mark it
stale. An automatic check runs every `every` minutes (5–10080, default 60). Zero means manual.

Signing in to a different account stops reads from that source. Ask the bot to reconnect it
to start a new series. Token renewals keep the existing connection.

Refresh never starts an automation or calls a model by itself. To collect data that needs a bot,
set up a separate automation that writes a JSON report. The artifact rereads that report.

Every 15 seconds the server also checks the report files a page last read. When a newer file
appears, or the file is written again, and it has been still for five seconds, the page is read
at once. Its own schedule is unchanged. A file that fails to read is not tried again until it is
written again. This applies to every page with a report, including manual ones.

`GET /api/artifacts/:id` lists `writers`, the bot's automations whose prompt names the report's folder
(`files/reports/live/` or `reports/live/` for `files/reports/live/YYYY-MM-DD.json`), or the file
itself when it is not a dated series. When a page has reports, **Refresh now** asks first. It offers
to run one of those automations (`POST /api/automations/:id/run`), or to just reread. Pulling down
on iPhone only rereads.
