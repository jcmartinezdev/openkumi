# Package managers

Once each is set up, OpenKumi's desktop app can be installed with:

```sh
brew install --cask jcmartinezdev/openkumi/openkumi   # Mac with Apple silicon
winget install OpenKumi.OpenKumi                     # Windows
yay -S openkumi-bin                                  # Arch Linux, with yay or any AUR helper
```

**None of these works yet.** Each needs a one-time setup that only the repository's owner can do
([What you have to do](#what-you-have-to-do)). After that, every release reaches all three by
itself.

## What is here

| File | What it is |
| --- | --- |
| `homebrew/openkumi.rb` | the cask, for the tap `jcmartinezdev/homebrew-openkumi` (as `Casks/openkumi.rb`) |
| `winget/OpenKumi.OpenKumi*.yaml` | the manifests for winget's list, `microsoft/winget-pkgs` (version, installer, en-US) |
| `aur/PKGBUILD` | the AUR package `openkumi-bin`, made from the AppImage, for x86_64 and aarch64 |
| `aur/openkumi.desktop` | the app's menu entry, which also takes `openkumi://` links back from sign-ins |
| `aur/LICENSE`, `aur/REUSE.toml` | the license of the package's own files (0BSD, as Arch asks); OpenKumi stays MIT |
| `render.sh` | puts a release's version and checksums into the files above |

Each file is written for the release it was last changed for (0.0.18 now). Only the version and
the checksums change from release to release; change anything else here, never in the tap or the
AUR, or the next release overwrites it.

To see what a release would send:

```sh
gh release download v0.0.18 -R jcmartinezdev/openkumi -p SHA256SUMS -D /tmp/ok
sh packaging/render.sh homebrew 0.0.18 /tmp/ok/SHA256SUMS /tmp/ok/out   # also: aur, winget
```

For the release it was written for, `render.sh` gives back the files here unchanged.

## How a release reaches them

`.github/workflows/release.yml` has three jobs for this, after "3. Publish the release" and beside
"4. Release the iPhone app". They need nothing from each other or from the iPhone app; if one
fails, the release and the others stand. Fix it and run that job again from the run's page.
Without its secret a job writes a warning in the run's summary and sends nothing.

| Job | What it does | Secret |
| --- | --- | --- |
| 4. Package managers: Homebrew | writes the cask with the new version and the `.dmg`'s checksum (from the release's `SHA256SUMS`) and pushes it to the tap | `HOMEBREW_TAP_DEPLOY_KEY` |
| 4. Package managers: winget | runs [Komac](https://github.com/russellbanks/Komac) 2.17.2 (pinned, checksum checked) to open a pull request on `microsoft/winget-pkgs` for the new version, from the version already there; does nothing while OpenKumi is not in winget yet | `WINGET_TOKEN` |
| 4. Package managers: AUR | on Arch (`archlinux:base-devel`): writes the PKGBUILD, makes `.SRCINFO`, builds the package from the release, installs it, checks that no library is missing (`ldd`), validates the menu entry, runs `namcap` (its notes go to the summary), then pushes to the AUR | `AUR_SSH_PRIVATE_KEY` |

Commits to the tap and the AUR are made as `github-actions[bot]`.

## What you have to do

Nothing here creates accounts, repositories or keys, or touches secrets: these steps are yours.
Keys you make for this belong only in the repository's secrets; delete the local copies after.

### Homebrew

1. Create the public repository **`jcmartinezdev/homebrew-openkumi`**, with a README so it is not
   empty. That is all a tap for casks needs; `brew tap-new` would add workflows for formulae,
   which this tap has none of.
2. Make a key just for it, and give its public half write access to that repository only
   (repository → Settings → Deploy keys → Add deploy key → "Allow write access"):
   ```sh
   ssh-keygen -t ed25519 -N '' -C 'openkumi releases → homebrew-openkumi' -f homebrew-tap-key
   ```
3. Store the private half as the secret **`HOMEBREW_TAP_DEPLOY_KEY`** in `jcmartinezdev/openkumi`
   (Settings → Secrets and variables → Actions):
   ```sh
   gh secret set HOMEBREW_TAP_DEPLOY_KEY -R jcmartinezdev/openkumi < homebrew-tap-key
   ```
4. The next release adds `Casks/openkumi.rb`. To have it at once, copy `homebrew/openkumi.rb` there
   by hand.

### winget

1. **Choose the identifier before the first submission**: it is `OpenKumi.OpenKumi` here
   (the usual `Publisher.Package`, after the product, as Obsidian is `Obsidian.Obsidian`). It is
   what people type and what their installs are matched by, so settle it first. If you want
   `JuanCruzMartinez.OpenKumi` or `jcmartinezdev.OpenKumi` instead, change `PackageIdentifier` in
   all three files in `winget/` and rename them to match (`<identifier>.yaml`,
   `<identifier>.installer.yaml`, `<identifier>.locale.en-US.yaml`). `render.sh` and the workflow
   read the identifier from the files' contents, not their names.
2. **Fork [`microsoft/winget-pkgs`](https://github.com/microsoft/winget-pkgs)** to your account.
   Komac opens its pull requests from that fork and does not make one itself.
3. Make a **classic** personal access token with only the **`public_repo`** scope (Komac says
   fine-grained tokens cannot open pull requests on winget-pkgs) and store it as the secret
   **`WINGET_TOKEN`**. A classic token can expire: the job fails with an authentication error
   when it does.
4. **Send the first version by hand.** The job only updates a package winget already has; while the
   first pull request waits for review it does nothing and says so. For the release out at the time
   (here 0.0.18):
   ```sh
   brew install komac                     # or a binary from github.com/russellbanks/Komac/releases
   gh release download v0.0.18 -R jcmartinezdev/openkumi -p SHA256SUMS -D /tmp/ok
   sh packaging/render.sh winget 0.0.18 /tmp/ok/SHA256SUMS /tmp/ok/out
   GITHUB_TOKEN=… komac submit /tmp/ok/out/manifests/o/OpenKumi/OpenKumi/0.0.18
   ```
   On Windows, `winget validate --manifest <that folder>` and `winget install --manifest <that
   folder>` try it first; `wingetcreate submit <that folder>` sends it as well as Komac does.
5. On that pull request, **sign Microsoft's Contributor License Agreement** when its bot asks.
   It has to be you; a passing validation does not clear it.
6. A moderator reviews and merges it. From the release after that on, every release opens its own
   pull request; each still waits for winget's checks and a moderator.

### AUR

1. **Make an account** at [aur.archlinux.org](https://aur.archlinux.org/register). The package is
   maintained in your name: comments, out-of-date flags and requests go to you.
2. Make a key just for the AUR, and paste its public half into My Account → SSH Public Key:
   ```sh
   ssh-keygen -t ed25519 -N '' -C 'openkumi releases → AUR' -f aur-key
   ```
3. Store the private half as the secret **`AUR_SSH_PRIVATE_KEY`**:
   ```sh
   gh secret set AUR_SSH_PRIVATE_KEY -R jcmartinezdev/openkumi < aur-key
   ```
4. The next release creates `openkumi-bin` on the AUR with its first push. Nothing to do by hand.
5. The PKGBUILD's `# Maintainer:` line points at your GitHub profile. Put an address there instead
   (written as `name at domain dot tld`) if you want to be reachable by mail.

### Afterwards

- Once a manager has the package, add its line to the Install section of the repository's
  `README.md` and to the website's download section. They are not there yet, since none works.
- The official Homebrew list ([homebrew/cask](https://github.com/Homebrew/homebrew-cask)) becomes
  possible once the repository has 75 stars, 30 forks or 30 watchers (225, 90 or 90 if you submit it
  yourself) and is at least 30 days old. `brew audit --new` on this cask fails on notability alone
  today.

## Each place's rules, and how this meets them

### Homebrew

From [Acceptable Casks](https://docs.brew.sh/Acceptable-Casks),
[Package Acceptance Policy](https://docs.brew.sh/Package-Acceptance-Policy),
[Cask Cookbook](https://docs.brew.sh/Cask-Cookbook) and
[How to Create and Maintain a Tap](https://docs.brew.sh/How-to-Create-and-Maintain-a-Tap):

- homebrew/cask takes only notable software: at least 30 forks, 30 watchers or 75 stars (90, 90 or
  225 when the author submits it), from a repository at least 30 days old, with a working
  `livecheck`. "Software that does not meet the official criteria can generally be maintained in a
  third-party tap", which is what this is.
- Apps "must pass Homebrew's Gatekeeper checks and must not require System Integrity Protection or
  Gatekeeper to be disabled or bypassed." OpenKumi passes (see below).
- The download must be published by the developer: the cask uses the GitHub release, one URL per
  version.
- A tap on GitHub is named `homebrew-…`; casks go in `Casks/`, and cask names must be unique
  across taps (no `openkumi` exists in homebrew/cask).
- `auto_updates true` is for apps that download and install their own updates, as OpenKumi does
  (Settings › About). `brew upgrade` then leaves it alone; `brew upgrade --greedy` does not.
- Homebrew 7 loads casks from other taps only once they are trusted. `brew install --cask
  jcmartinezdev/openkumi/openkumi` trusts that cask by naming it in full; someone who taps first
  and types `brew install --cask openkumi` must run `brew trust --tap jcmartinezdev/openkumi`.
- Homebrew 7 also deprecated `url … verified:` and `depends_on macos: ">= :ventura"` (now
  `depends_on macos: :ventura`); the cask uses neither.

### winget

From [Policies.md](https://github.com/microsoft/winget-pkgs/blob/master/doc/Policies.md),
[Validation.md](https://github.com/microsoft/winget-pkgs/blob/master/doc/Validation.md),
[FirstContribution.md](https://github.com/microsoft/winget-pkgs/blob/master/doc/FirstContribution.md)
and [Windows Package Manager policies](https://learn.microsoft.com/windows/package-manager/package/windows-package-manager-policies):

- Installers must install with no one clicking through them. OpenKumi's does: it is a one-click
  NSIS installer, and the release already runs it with `/S` on Windows to try it.
- "If a package is flagged by any of the security scans in the validation pipeline, it cannot be
  accepted into the repository, regardless of the application's legitimacy or intent." The
  pipeline scans the installer with several antivirus engines and Microsoft Defender, before and
  after installing it, and checks that the URL has no poor SmartScreen reputation.
- **The installer is not signed, and SmartScreen flags unsigned installers** that have no
  reputation yet: downloaded in a browser, Windows shows "Windows protected your PC" (the README
  already says More info → Run anyway). It is the most likely reason for a failed validation or a
  slow review. Signing the installer is what removes it.
- The installer URL must be the publisher's own release location, and one URL per version is
  preferred: both hold for GitHub release links.
- An app that handles personal information should give a privacy policy: `PrivacyUrl` is
  openkumi.ai/privacy. Tags: at most 16 (there are 12).
- One version per pull request, as a multi-file manifest set; single-file manifests are not taken.
- First-time contributors must sign the Contributor License Agreement themselves.

The installer, as found in `OpenKumi-win-x64.exe` 0.0.18: an NSIS installer
(`Nullsoft.NSIS.exehead`, so `InstallerType: nullsoft`), running `asInvoker`, installing for the
current user only (`Scope: user`) into `%LocalAppData%\Programs\openkumi`, with no Authenticode
signature. Its entry in Apps & features is the key `47c2acc9-a0ab-54aa-b388-b7abd75cdbc8` (the
`ProductCode`): electron-builder's UUID v5 of the app id `ai.openkumi.desktop`, the same for every
version, with the publisher `Juan Cruz Martinez` and the name `OpenKumi <version>`. The app
registers `openkumi://` itself when it starts. The manifests use schema 1.28.0, the one Komac
2.17.2 writes and current winget-pkgs manifests use.

### AUR

From the [AUR submission guidelines](https://wiki.archlinux.org/title/AUR_submission_guidelines),
the [Arch package guidelines](https://wiki.archlinux.org/title/Arch_package_guidelines) and the
[Electron package guidelines](https://wiki.archlinux.org/title/Electron_package_guidelines):

- No package for something in the official repositories, and no duplicate of one in the AUR:
  there is no `openkumi` in either.
- A package of prebuilt files, when the sources are available, ends in `-bin`: `openkumi-bin`.
- Packages that do not support x86_64 are not allowed; this one is x86_64 and aarch64.
- A `# Maintainer:` line at the top of the PKGBUILD.
- Every push carries a `.SRCINFO` made from the PKGBUILD (`makepkg --printsrcinfo`), and the AUR
  takes pushes to `master` only. The job does both.
- The package's own files get a license, 0BSD as Arch recommends: `LICENSE` (Arch's text, word for
  word) and `REUSE.toml`.
- A package that carries its own Electron installs the whole of it to `/opt/<name>`:
  `/opt/openkumi`. The command is `openkumi-desktop`, since `openkumi` alone is the server's command
  (`openkumi.ai/install.sh`).
- "Automation is a valuable tool for maintainers, but it can not replace manual intervention":
  a dependency or license change still needs you to change the PKGBUILD.
- Writing to the AUR takes an SSH key on your account; Arch advises a new key pair for it.

The package takes the app out of the AppImage (`--appimage-extract`) and leaves out what only the
AppImage needs: `AppRun`, its menu entry and icon links, and `usr/lib`, the copies of `libXss`,
`libXtst`, `libnotify`, `libappindicator3`, `libindicator3` and `libgconf` it brings for other
distributions. `depends` lists the packages of every library the app is linked against (read from
the binary), plus `libnotify` and `xdg-utils`; all exist in Arch's repositories. Chromium's
sandbox helper, `chrome-sandbox`, is installed setuid root (4755), as the AUR's `google-chrome`
does: Arch's own kernels never need it, but a kernel without unprivileged user namespaces
(linux-hardened, or the setting turned off later) does, and the app would not start there without.

## What was checked, and how

On 2026-12-07, against release 0.0.18:

- **Mac: signed and notarized.** `OpenKumi.app` (in both the `.dmg` and the `.zip`) is signed
  with "Developer ID Application: goto LCS UG (haftungsbeschrankt) (48U5Q483NS)" with the hardened
  runtime, notarized, and has its ticket stapled: `spctl` says "accepted, source=Notarized Developer
  ID" and `stapler validate` passes. The `.dmg` itself is neither signed nor notarized, which
  Gatekeeper and Homebrew do not need. The app needs macOS 13 (`LSMinimumSystemVersion`) and is
  arm64 only.
- **The cask**, in a throwaway local tap: `brew style` finds nothing; `brew audit --cask --strict
  --online` passes (it downloads the `.dmg` and checks its checksum); `brew audit --new` fails only
  on notability; `brew livecheck` finds 0.0.18. Installed with `brew install --cask` into a scratch
  folder (`--appdir`), the app had its quarantine flag and Gatekeeper accepted it; then uninstalled.
- **The winget manifests** validate against Microsoft's 1.28.0 JSON schemas.
- **The PKGBUILD** parses in bash, its arrays and checksums are right for 0.0.18 (the LICENSE
  checksum against the file at the tag), and every dependency exists. It has **not been built**:
  there is no Arch computer here. The AUR job's build, install and `ldd` check is its first real
  test, and runs before anything is pushed.
- **`render.sh`** gives back every file unchanged for 0.0.18, changes only versions and checksums for
  a later one, and stops on a missing checksum or a bad version.
- **The jobs' pushes** to the tap and the AUR were run against local stand-in repositories: the
  first creates the package, the same version again changes nothing, and a newer one goes on top.
- **Not tried**: Komac itself, and anything that needs the secrets. The new jobs run only for a tag,
  so the next release is their first real run.

Found on the way, and not changed here: **the Linux ARM AppImage carries the x64 build of
`@napi-rs/canvas`** (`resources/server/node_modules/@napi-rs/canvas-linux-x64-gnu`), not the
arm64 one, because both Linux apps are put together on an x64 runner. It is an optional
dependency of `pdfjs-dist`, for drawing PDF pages; whatever uses it would fail on Linux ARM, in the
AppImage and in the AUR's aarch64 package alike.
