# What could stop a new user in their first 10 minutes

Checked against release **0.0.18** (tag `v0.0.18`), its docs, the website source and the v0.0.18
release run. Written 2026-12-07 for Juan to review.

**How bad:**

- **Stops you**: the person cannot go on without help, or gives up.
- **Slows you**: it works after a step they may not know about.
- **Surprises you**: it works at first, then something they expected does not happen.

**Source:** *code* (read in the source at `v0.0.18`), *docs*, *CI* (the v0.0.18 release run's
log), *changelog*, or *guess* (not checked).

## At a glance

| # | Blocker | How bad | Source |
| --- | --- | --- | --- |
| 1 | Kumi starts on Codex even when only Claude Code, Grok or a local model is set up | Stops you | code |
| 2 | A model has to be installed and signed in from a terminal first | Stops you | docs, code |
| 3 | Google Chrome is required, and you only find out when a bot first browses | Stops you | code |
| 4 | Gmail, Google Calendar, Search Console and YouTube: test accounts only | Stops you | changelog (docs disagree) |
| 5 | A Mac with no screen: the service needs someone logged in at the screen | Stops you | code |
| 6 | Windows installer is not signed (SmartScreen) | Slows you | docs, workflow |
| 7 | Intel Macs get an installer that cannot run | Stops you | code, release assets |
| 8 | Nobody uses Windows or Linux day to day yet | Unknown | docs, site source |
| 9 | Local models have to call tools | Slows you | docs |
| 10 | The bots stop when the app is closed, asleep or after a restart | Surprises you | code |
| 11 | Away from home needs an `https` address you set up yourself | Surprises you | docs |
| 12 | Pairing: the switch, the firewall, the same network | Slows you | docs |
| 13 | Linux server stops at log-out without lingering | Surprises you | code |
| 14 | `openkumi` is not found after the one-line install (Mac) | Slows you | code |
| 15 | Calls need Codex with a ChatGPT plan, whatever the bot runs on | Surprises you | docs, code |
| 16 | The iPhone app: TestFlight, pair at home, no notifications | Surprises you | docs |
| 17 | Small things: dictation, port 4317, welcome text, plan limits | Slows or surprises | code, docs |

Not a blocker: **the Mac app is signed and notarized.** The v0.0.18 release run checked it with
`spctl --assess` ("accepted, source=Notarized Developer ID"), and a release is refused without the
signing secrets (`.github/workflows/release.yml`). Gatekeeper should not warn.

---

## 1. Kumi starts on Codex even when only Claude Code, Grok or a local model is set up

- **What happens:** on a fresh install, Kumi is created before OpenKumi has looked at which
  providers are ready, so it falls back to Codex. Someone who has only Claude Code signed in sees
  **Settings → Providers** say "Signed in", then Kumi says **Connect a model to start chatting**.
  They have to find the model button under the message box and pick the provider. The guide's own
  pictures show this ("Default", with Codex's mark).
- **How bad:** Stops you. It happens at the very first message, right after they did everything
  the instructions said.
- **Fix:** *Product*: make Kumi after the first provider check, or pick Kumi's provider when it is
  first used. `apps/server/src/index.ts` creates Kumi before `void refreshProviders()`;
  `newBotEngine()` in `apps/server/src/bots.ts` then falls back to `FALLBACK = 'codex'`. *README*:
  step 3 now says what to do (done).
- **Source:** code (`v0.0.18` and still on `main`).

## 2. A model has to be installed and signed in from a terminal first

- **What happens:** the app does nothing useful until Claude Code, Codex or Grok Build is
  installed and signed in on that computer (`claude`, `codex login`, `grok login`), or Ollama or LM
  Studio is running. Settings → Providers says what is missing, but the fix is a terminal command.
  People who saw a post about "AI bots" may not have any of these, or a terminal habit.
- **How bad:** Stops you, for people who are not developers.
- **Fix:** *README*: step 2 lists the commands (done). *Product*: a first-run "Connect a model"
  step with each provider's install link, a button that copies the command, and **Check again**;
  point people without a plan to Ollama with one named model. *Docs*: a short page per provider with
  screenshots of the sign-in.
- **Source:** docs (`getting-started.mdx`, `setup/providers.mdx`), code (provider checks).

## 3. Google Chrome is required, and you only find out when a bot first browses

- **What happens:** the app opens and chats without Chrome. The first time a bot browses (and many
  of the suggested first prompts do), the tool fails with: *"Could not start a browser. Install
  Google Chrome, or run "npx playwright-core install chromium"."* The second half is for
  developers. Only `openkumi status`, on the command line, checks for Chrome up front.
- **How bad:** Stops you, for the browsing half of what OpenKumi does.
- **Fix:** *Product*: check for Chrome at first run and on Settings → Providers, with a download
  link; drop the `npx` hint from the message people see. *README*: Chrome is in "You need" (done).
- **Source:** code (`apps/server/src/browser.ts` `launch()`, `apps/server/src/cli.ts`
  `chromeFound()`).

## 4. Gmail, Google Calendar, Search Console and YouTube: test accounts only

- **What happens:** all four sign in through OpenKumi's one Google client, which is still in
  Google's testing stage. Google lets only the accounts listed as test users sign in; anyone else
  is stopped by Google. "A bot for your inbox" is the first example people think of, and Gmail is
  the most common inbox.
- **How bad:** Stops you, for anyone who came for Gmail or Google Calendar.
- **Fix:** *Product*: mark the four as "test accounts only for now" in the catalog, before
  **Activate**, and point to iCloud Mail, Fastmail or Email (IMAP) instead. *Docs*: fix the
  contradiction below. *Longer term*: Google's verification (Gmail's scopes are restricted, so it
  likely needs the yearly security assessment). *README*: said under "Good to know" (done).
- **Source:** changelog 0.0.11 and 0.0.18 ("for now, Google lets only a few test accounts sign
  in"). **The docs disagree:** `apps/docs/src/content/docs/superpowers.mdx` says Google shows a
  warning that it has not verified the app and to "continue past it", which suggests anyone can
  sign in. The task brief said this was YouTube only; the changelog says it is all four. I could
  not see the Google Cloud project's status, so which is true today is unverified.

## 5. A Mac with no screen: the service needs someone logged in at the screen

- **What happens:** the one-line install sets up a launchd *agent*, which runs only while the
  owner is logged in.
  - Installed over **ssh alone**, macOS refuses the service ("It can only be set up while you are
    logged in at this Mac's screen (or with screen sharing), not over ssh alone."). The installer
    carries on and tells you to run `openkumi start` yourself.
  - After a **restart**, nothing runs until someone logs in at the Mac, and until then the
    keychain does not give bots their secrets.
  - The installer's own advice is to switch on automatic login. *Guess:* macOS does not offer
    automatic login while FileVault is on, which is the default on new Macs.
  The website and the README lead with "a Mac mini in a cupboard", which is exactly this case.
- **How bad:** Stops you, for the headless Mac story.
- **Fix:** *README*: said under "On a computer with no screen" (done). *Docs*: `install.mdx`
  should say it at "The server alone". *Product*: say it before installing, and check after a
  restart from the paired app ("The Mac mini is not logged in").
- **Source:** code (`apps/server/src/service.ts` `installService()`, `domain() = gui/<uid>`;
  `apps/marketing/public/install.sh`), docs (troubleshooting, "The Mac's keychain did not give the
  vault's key").

## 6. Windows installer is not signed (SmartScreen)

- **What happens:** Windows shows "Windows protected your PC". The person has to choose **More
  info**, then **Run anyway**. Some will think it is malware; managed work PCs may block it
  outright (*guess*).
- **How bad:** Slows you, and loses some people.
- **Fix:** *README*: says what to press (done). *Product*: sign the Windows build (an EV
  certificate or Azure Trusted Signing).
- **Source:** docs (`install.mdx`), workflow (only the Mac build is signed in `release.yml`).

## 7. Intel Macs get an installer that cannot run

- **What happens:** only an Apple-silicon build exists. The website's main button gives the Mac
  installer to every Mac visitor, because a browser cannot tell an Intel Mac from an Apple-silicon
  one. On an Intel Mac, macOS will not open it (*guess* at the exact message).
- **How bad:** Stops you, for a minority.
- **Fix:** *Website*: say "Apple silicon (M1 and later)" right under the download button.
  *Product*: an Intel build only if people ask for it. *README*: says Intel is not supported (done).
- **Source:** release assets (only `OpenKumi-mac-arm64.*`), site code
  (`apps/marketing/src/pages/index.astro`, the download script).

## 8. Nobody uses Windows or Linux day to day yet

- **What happens:** every release is installed, opened and used automatically on Windows and
  Linux, but no person has used it there daily. The first Windows and Linux users are the testers.
  Known edges in code: on Windows, an npm launcher script OpenKumi cannot read needs the program's
  path set by hand; the vault's key on Windows and Linux "has so far only been tried in tests"
  (changelog 0.0.7).
- **How bad:** Unknown. That is the problem.
- **Fix:** *README*: said plainly (done). *Product*: get two or three people to use each one for a
  week before saying more.
- **Source:** docs, site source (`usedByPeople: false` in `apps/marketing/src/lib/site.ts`), code
  (`apps/server/src/providers/cli.ts` `launcher()`).
- **Linux AppImage:** both AppImages opened "when simply run" in the v0.0.18 run (Ubuntu 26.04 x64,
  Ubuntu 24.04 ARM). On other distributions, missing FUSE (`libfuse2`) or Chromium's sandbox rules
  could stop it from opening (*guess*: not tested outside the CI runners).

## 9. Local models have to call tools

- **What happens:** a local model that cannot call tools, or a small one that is poor at it,
  ignores its tools or loops: it cannot browse or use superpowers. Long jobs stop at 80 steps
  ("Stopped after 80 steps without finishing").
- **How bad:** Slows you. It looks like OpenKumi is broken, when the model is the problem.
- **Fix:** *Docs and README*: name two or three models that work well (needs testing first).
  *Product*: mark models without tool support in the model picker.
- **Source:** docs (`troubleshooting.mdx`, the guide).

## 10. The bots stop when the app is closed, asleep or after a restart

- **What happens:** on Windows and Linux, closing the window quits OpenKumi and stops the bots.
  On every system, OpenKumi does not start at login, and a computer that sleeps runs nothing. An
  automation set for 8:00 quietly does not run.
- **How bad:** Surprises you, on day two rather than in minute ten.
- **Fix:** *Product*: an "Open at login" setting, keep running in the tray on Windows and Linux,
  and say in the app when an automation was missed. *README*: said under "Good to know" (done).
- **Source:** code (`apps/desktop/src/main.ts`: `window-all-closed` quits except on a Mac; no
  login-item setting), the guide.

## 11. Away from home needs an `https` address you set up yourself

- **What happens:** at home the phone and laptop connect directly. Away from home, a plain `http`
  address, Tailscale included, is refused ("Needs https"). You have to set up `tailscale serve`, a
  reverse proxy or a tunnel yourself. The old README said it simply worked "over Tailscale".
- **How bad:** Surprises you, the first time you leave the house with the iPhone app.
- **Fix:** *README*: fixed (done). *Product*: a guided `tailscale serve` setup, or a check that
  says which step is missing.
- **Source:** docs (`environments.mdx`, `connections.mdx`, `troubleshooting.mdx`).

## 12. Pairing: the switch, the firewall, the same network

- **What happens:** **Let other devices connect** has to be on (on the computer that runs the
  bots), the system firewall may ask to allow OpenKumi, and both devices have to be on the same
  network. A pairing code works once, for ten minutes. A second person's address has its own
  port (4327), and an address typed without the port means 4317, which is the first person's.
- **How bad:** Slows you.
- **Fix:** *Docs*: fine as they are. *Product*: the pair screen could say "Allow it if your
  firewall asks".
- **Source:** docs (`environments.mdx`, `troubleshooting.mdx`, the guide).

## 13. Linux server stops at log-out without lingering

- **What happens:** the server alone runs as a systemd user unit. Unless lingering is on for that
  user, it stops when they log out. The installer tries `loginctl enable-linger` and, when it
  cannot, prints the `sudo` command.
- **How bad:** Surprises you.
- **Fix:** *README*: said (done). *Docs*: add to `install.mdx`.
- **Source:** code (`apps/server/src/service.ts`).

## 14. `openkumi` is not found after the one-line install (Mac)

- **What happens:** the command goes in `~/.local/bin`, which a Mac's terminal does not look in
  by default. The installer handles it well: it prints the `export PATH=…` line to add, and its
  "Next" lines use the full path. But the README, the docs and the website show a bare
  `openkumi status`, `openkumi lan on`, `openkumi pair`, and those fail with "command not found".
- **How bad:** Slows you.
- **Fix:** *README*: said (done). *Docs*: one line at "The server alone" in `install.mdx`.
  *Product*: optionally offer to add the line to `~/.zprofile`.
- **Source:** code (`apps/marketing/public/install.sh`).

## 15. Calls need Codex with a ChatGPT plan, whatever the bot runs on

- **What happens:** the call button needs Codex installed, signed in with a ChatGPT plan (not an
  API key) and switched on, even when every bot runs on Claude Code. The phone button says what
  is missing.
- **How bad:** Surprises you. Calls and CarPlay are in the marketing.
- **Fix:** *README*: said (done). *Website*: say it beside the call feature.
- **Source:** docs (`calls.mdx`, `install.mdx`), code (`apps/server/src/providers/index.ts`).

## 16. The iPhone app: TestFlight, pair at home, no notifications

- **What happens:** the iPhone app is a TestFlight beta, so people need the TestFlight app first.
  It pairs by scanning a code shown on the computer, on the same network (see 11 for away from
  home). It has no notifications yet, so "Needs you" only shows when the app is open. CarPlay
  needs iOS 26.4 or later.
- **How bad:** Surprises you.
- **Fix:** *README and docs*: fine as they are; worth one line on the website near the iPhone link.
- **Source:** docs (`environments.mdx`, `troubleshooting.mdx`, `calls.mdx`).

## 17. Small things

- **Dictation needs macOS 26 or later.** On older macOS the microphone button does not dictate.
  Slows you. Source: docs.
- **Port 4317 already in use** stops the app's server from starting; the message says to stop the
  other program or set `OPENKUMI_PORT`. Rare. Source: docs.
- **The welcome screen points to the wrong place.** It says your name "can be changed later, in
  Settings under Environments", but **Rename** is on **Profile & devices**. Fix the text in
  `apps/web/src/Welcome.tsx` (line 382 at `v0.0.18`). Source: code.
- **Plan limits still apply.** Bots and automations use the same Claude, ChatGPT or Grok plan as
  the person's own use of those apps. A busy crew can use up a plan's limits. Surprises you.
  Source: website FAQ; the Usage page shows it.
- **Linux with musl (Alpine)** cannot run the server alone; the installer stops with a clear
  message. Rare. Source: code (`install.sh`).
- **Windows on ARM** only has the x64 installer. *Guess:* it runs under Windows' emulation; not
  tested.

---

## What I could not verify

- Whether Google sign-in today is test-users-only (the changelog) or open with a warning (the
  docs). That depends on the Google Cloud project's publishing status, which is not in the repo.
- The exact message an Intel Mac shows for the Apple-silicon app.
- That macOS blocks automatic login while FileVault is on (from general macOS knowledge).
- AppImages on distributions other than the Ubuntu CI runners.
- How a managed Windows PC treats the unsigned installer.
