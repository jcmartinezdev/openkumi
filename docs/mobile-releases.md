# Releasing the iPhone app

Apple reviews every build that goes through the App Store, which can take a day or more. Most
changes to the app do not need to wait for that: the app is native code with JavaScript on top,
and nearly everything we change is the JavaScript. So there are two ways a change reaches a phone.

- **Over the air.** The JavaScript is published with [EAS Update](https://docs.expo.dev/eas-update/introduction/),
  and the app that is already installed fetches it and runs it from its next start. This takes
  minutes and involves no review. Apple allows it as long as the app stays the app it was.
- **A build.** A change to the native side (a new native package, a new version of Expo, a new
  permission, the icon) needs a new app, built and sent to TestFlight, where people get it once
  Apple's beta review has passed it.

Which of the two a change needs is not left to anyone's judgment. The app has a **fingerprint**: a
hash of everything native about it (its native packages and their versions, the settings in
`app.json`, the dictation module in `packages/dictation`, the call sound module in
`apps/mobile/modules/call-audio`, the car's screen in `apps/mobile/modules/car`, the widgets in `apps/mobile/modules/widgets`, the
share sheet in `apps/mobile/modules/share`). A build remembers the fingerprint it was
made with, and an update over the air is only offered to builds with the same one. It cannot land
on an app it does not fit.

## What happens at a release

The app is released with everything else, not on its own: it has to work with the servers people
can actually install, and a release is when those change. The last job a release tag starts
("Release the iPhone app" in `.github/workflows/release.yml`, see
[Working on OpenKumi](development.md#releasing)) is the app, from the code that was tagged:

| The fingerprint | What happens |
| --- | --- |
| has a finished build | the JavaScript is published to the `production` channel, and the phones with that build fetch it |
| has a finished build, 75 days old or more | the same, and a new build is made too (below, "The public beta") |
| has a build still being made | nothing; send the update by hand once the build is done (below) |
| has no build, or one that failed | a build is started, sent to TestFlight, and handed to the public beta |

So a release that only changes the app's JavaScript is on the phones minutes after the desktop
app and the server are out. One that changes the native app goes through TestFlight: the team
has it as soon as Apple has processed it, and the public beta once Apple's beta review has passed
it, usually within a day. In the meantime their app keeps working with the new server, unless the
release changed how the two talk (`packages/shared/src/protocol.ts`): then the app says it needs
the update.

By hand, from `apps/mobile` on a computer signed in to Expo (`npx eas-cli login`), with the
released code checked out:

```sh
npx eas-cli update --channel production --environment production --platform ios   # send the JavaScript over the air
npx eas-cli build --platform ios --profile production --auto-submit                # make a build and send it to TestFlight
node scripts/testflight.mjs send 0.0.3 --wait 60                                   # hand it to the public beta, once it is there
```

## The public beta

The app is not in the App Store. Apple keeps betas out of it (guideline 2.2), and the app says it
is a beta. People get it through TestFlight instead, from the public link of the group
**Public beta**: <https://testflight.apple.com/join/dvcBQvNu>. Up to 10,000 people can join, and
they send feedback with a screenshot from the TestFlight app.

A build reaches that group only after two steps, which `apps/mobile/scripts/testflight.mjs` takes
(Expo's own submit can only reach the team's group):

1. `send <version>` waits until Apple has processed the version's build, writes what to test (a
   link to the release's notes), adds it to the group, and sends it to Apple's beta review. The
   testers are told once the review has passed it. The first build of each version is reviewed,
   usually within a day; a later build of a version Apple has seen may be passed without one. A
   release does this by itself for each build it makes. `--hold` does all but send it to the
   review, to try the build on your own phone first.
2. `texts` sends what testers and the reviewer read: `apps/mobile/testflight/description.txt` and
   `review-notes.txt`, with the website and the privacy policy. Apple wants the feedback address
   and the reviewer's contact beside them, and those come from the environment
   (`TESTFLIGHT_FEEDBACK_EMAIL`, `TESTFLIGHT_CONTACT_FIRST_NAME`, `_LAST_NAME`, `_EMAIL`, `_PHONE`),
   since a phone number does not belong here. Run it when those words change. The feedback
   address is support@gotolcs.com, and the reviewer's contact is the one goto LCS's other apps
   give Apple.

Both sign in with the App Store Connect key in `EXPO_ASC_API_KEY_PATH`, `EXPO_ASC_KEY_ID` and
`EXPO_ASC_ISSUER_ID`, as the release does.

TestFlight stops opening a build 90 days after it was uploaded, and an update over the air does
not change that. So when the newest build is 75 days old, the next release makes a new one, with
the same native app, and hands it to the group too. Without a release in those last two weeks
the testers' app stops opening until there is one.

## Before a change is merged

`.github/workflows/iphone-native-change.yml` runs on every pull request and compares the fingerprint
with and without the change. Its summary says which packages or settings moved it, and a pull
request that changes it gets the label **📱 Native change**.

The label says what the change costs: the release it is part of cannot reach the phones over the
air, and goes through TestFlight and Apple's review. Several such changes are best put into the
same release.

## In the app

- The app asks for an update when it starts, and again when it comes back after fifteen minutes
  or more in the background. What it finds is downloaded quietly and used from the next start.
- Back after half an hour or more with an update waiting, the app starts it at once.
- **Settings → About** says when the last update was published, and has **Check for updates** and,
  once one is downloaded, **Restart to update**.
- A build made on a computer (`npm run mobile`, or one sent to a phone from Xcode) listens to no
  channel, so it keeps the JavaScript it was built with. To try updates with such a build, name a
  channel when it is made: `OPENKUMI_UPDATE_CHANNEL=verify npx expo prebuild`, then publish to it
  with `OPENKUMI_UPDATE_CHANNEL=verify npx eas-cli update --channel verify --environment production`
  (the channel is part of such a build's fingerprint, so it has to be named for both).

The code is in `apps/mobile/src/appUpdates.ts`; the settings are `runtimeVersion` and `updates` in
`apps/mobile/app.json`, and the build profile in `apps/mobile/eas.json`.

## In a car

The app shows in a car, through CarPlay: the bots as a list, and a tap on one calls it, with the
car's microphone and loudspeakers. It is in every build since 0.0.9 (Apple allowed it on 2026-11-27).

- **Apple's permission.** An app is only let into CarPlay with an entitlement Apple gives on
  request, and a build for a phone cannot be signed while the app asks for one its profile does not
  carry. The account holder asked at <https://developer.apple.com/contact/carplay/>, for the
  category **voice-based conversational app** (in CarPlay since iOS 26.4; the entitlement is
  `com.apple.developer.carplay-voice-based-conversation`). The rules for that category are in
  Apple's [CarPlay Developer Guide](https://developer.apple.com/download/files/CarPlay-Developer-Guide.pdf):
  the app is talked with, holds the car's sound only during a call, shows the screen for a voice
  while one is on, and does not answer with text or pictures.
- **Where it is switched on.** The identifier `ai.openkumi.mobile` has the capability (Certificates,
  Identifiers & Profiles › Identifiers › `ai.openkumi.mobile`). Apple's yes shows as "Assigned" in
  its Capability Requests tab, but that alone does not switch it on: the box **CarPlay Voice Based
  Conversation** in its Additional Capabilities tab does. Only the account holder or an Admin can
  tick it, and the App Store Connect API cannot. Ticking it made Apple mark the profiles made
  before as invalid, so the one on EAS was made anew on 2026-11-30
  (`npx eas-cli credentials:configure-build -p ios -e production`, answering no to reusing the old
  one) and carries the entitlement. A profile made anew carries it too, as long as the identifier
  keeps the capability. In the app, `apps/mobile/modules/car/plugin.js`
  (in `plugins` in `app.json`) adds the entitlement, and the car's screen to the app's `Info.plist`,
  which then also says the app has more than one screen at a time. An iPad has no CarPlay and
  would take that to mean the app can be opened in several windows, so it gets the screens as they
  were before the car's (`UIApplicationSceneManifest~ipad`). `npx expo run:ios` (`npm run mobile`) builds an
  `ios` folder as it finds it, so one made before CarPlay was switched on (2026-11-27) is made anew
  once with `npx expo prebuild --platform ios --clean` in `apps/mobile`.
- **How it works.** CarPlay draws the screens itself: a list, the screen for a voice, an alert. What
  goes on them is worked out in `packages/client/src/car.ts` (tried by its test, without a car),
  handed over by `apps/mobile/src/car.ts`, and put on the car's screen by `apps/mobile/modules/car`
  (Swift). A car is often the only screen the app is on, the phone locked in a pocket. So the app is
  started without its window then (`CarSceneDelegate.swift`, and `index.js`, which loads the car's
  part before the screens), and the paired server is kept where a locked phone can read it
  (`apps/mobile/src/session.ts`). Starting the app and reaching the computer take a few seconds,
  so the car first shows the list it showed last time, kept by the Swift side
  (`CarPictures.swift`); a bot tapped there is called once the app has started, and the call goes
  through once the computer answers. A tap is answered by the Swift side alone, at once: the call's
  screen comes up saying "Calling…", and it rings (`CarRing.swift`, a sound made in code) until the
  bot is on the line. The app hears of the tap at the same time (`pick` in `apps/mobile/src/car.ts`)
  and answers it by its number once it has made the call or found that it cannot; from then on the
  car shows what it is handed again. The ring opens the car's sound the way the call does a moment
  later, through the call's own keeper of it (WebRTC's `RTCAudioSession`, which counts who holds
  the sound), so it gives the car back when no call comes of the tap and never cuts across a call.
  Ending a call from the car is done by the Swift side alone as well (`end` in `Car.swift`), at
  whatever stage the call is: the ringing stops and the list is back at once, and the app is told
  and hangs up. Each such ending is counted, and the app says with every screen it hands over how
  many it has heard of, so a screen worked out before one cannot bring the call back. The call's
  screen has one way out, the red button: CarPlay adds a close button of its own to a screen that
  brings no Back button, so this one brings one, which CarPlay does not show on a screen put over
  another (`CarCallScreen.swift`). The car's own Back button still takes the screen down, which
  ends the call the same way. Nothing rings for ever: the server gives up on a call Codex has not
  answered after twenty-five seconds, the app on one the server has not answered after thirty-five
  (`COMES_ABOUT_WITHIN` in `packages/client/src/calls.ts`), and the car says why either time; the
  Swift side ends one it has shown as being called for a minute (`longest`).
- **Timers with the phone locked.** React Native runs the app's timers (every `setTimeout`) in
  step with the phone's screen as it is drawn, for as long as the app counts as in front. On a
  car's screen it does count as in front while the phone is locked and its own screen is off, so
  no timer ever came due there: the car was not told of a call's changes (it heard of them by a
  timer), which is how a call rang on after End was pressed, and nothing that waits a moment
  worked (asking the computer again, the sign of life every ten seconds during a call).
  `CarTimers.swift` puts React Native's keeper of timers (`RCTTiming`, reached by name) on its other
  way, by the clock, whenever the phone's own screen does not show the app, from the first time a
  car is connected. It tells the keeper only on the thread its timers are made on, since telling it
  from another while a timer is being made can leave it stopped, and each timer made looks whether
  the keeper is still right. `apps/mobile/src/car.ts` no longer waits on a timer to tell the car
  anything.
  When a later React Native names things differently, `Timers.keep` does nothing, and this has to be
  looked at again.
  When a call the person was on ends, whoever ended it, a short sound says so: three soft
  notes going down (`HangUpSound.swift` in `apps/mobile/modules/call-audio`, played by `end` there, which holds
  the phone's sound through the same keeper until it has played, then lets go). The bots' pictures are drawn by the app with Skia
  (`mascotPicture` in `packages/client/src/mascot.ts`) and the emoji is put on their sign in Swift,
  since Skia's SVG draws none.
- **Trying it.** Xcode 27 shows no CarPlay for a simulated iPhone. A real one can be tried on a
  cable with CarPlay Simulator in Xcode's Device Hub (Device → CarPlay Simulator), or in a car.
  What the car would show can also be read from the test of `packages/client/src/car.ts`.

Still to do on a real car's screen: look at the list and the call's screen (its two buttons, Mute
and End, need iOS 26.4), hear a call through the car, check that music or radio comes back when
the call ends, that the call goes on while a map is looked at, and that the app opens in the car
with the phone locked. And of the ringing: that the call's screen comes at the tap, that the ring
is heard through the car and stops when the bot is on the line, and that the radio comes back when
a tap comes to no call (End while it rings, or the microphone not allowed yet). And of the end of a
call: that the sound is heard through the car whether you or the bot hung up, and that the radio
comes back after it, once. And of ending a call, with the phone locked in a pocket: that End stops
the ringing and brings the list back at once while it still rings, that the call's screen has no
close button in its corner, and that a call lasts longer than a minute (the computer ends one it
has had no sign of life from for forty seconds).

## Widgets

The widgets (`apps/mobile/modules/widgets`) are a program of their own beside the app, in Swift, which
iOS starts for a moment when a widget is due. They ask the server themselves (`GET /api/widgets`), so
their numbers move with the app closed.

- **Signing.** The program has an identifier of its own, `ai.openkumi.mobile.widgets`, which needs a
  provisioning profile of its own on EAS. Expo finds it in `extra.eas.build.experimental.ios.appExtensions`
  in `app.json`. A build without questions, as the release job's is, can register the identifier but
  not give it its first certificate: it fails with "Credentials are not set up". So that was done once,
  by hand, on 2027-01-01, before the first release with widgets (0.1.3):
  `npx eas-cli credentials:configure-build -p ios -e production` in `apps/mobile`, taking the
  distribution certificate there is for the new target. From then on the release job renews the
  profile alone. Another program beside the app, with an identifier of its own, needs the same.
- **What they are handed.** `apps/mobile/src/widgets.ts` hands them the server's addresses, the
  phone's key and a picture of each bot, through a part of the keychain only the app and its widgets
  can open (`keychain-access-groups`, which needs nothing switched on at Apple; an App Group would).
  They check who answers at an address before they send the key, as the app does
  (`extension/Computer.swift` is `packages/client/src/addresses.ts` in Swift, and Android has one in
  Kotlin: change all three).
- **What a tap does.** A widget's tap is a link, `openkumi://widget/…`, which `src/widgets.ts` acts on
  once the app knows its server. One that has the microphone listen (a call, saying something to a
  bot) carries a pass made on the phone: without it the link only opens the conversation, so a web
  page cannot start a call. The control for Control Center is an intent built into both programs.
- **How it is built.** `plugin.js` adds the program to the Xcode project at each prebuild. An `ios`
  folder made before it is made anew once: `npx expo prebuild --platform ios --clean`.

## Widgets on Android

Android's widgets (`apps/mobile/modules/widgets-android`, in Kotlin) are the iPhone's, without the
ones that need the microphone: an artifact, your artifacts, asking a bot, and running an automation.
The Android app has no calls and no dictation yet.

- **A folder of their own.** They answer to the same name as the iPhone's (`OpenKumiWidgets`), so
  `src/widgets.ts` is one for both. They are not in `modules/widgets` because all of that folder is
  in the iPhone's fingerprint, whatever the file: there, a change to Android's widgets would send
  the next release of the iPhone app through TestFlight.
- **How they are drawn.** By the app's own program, which Android starts for it, as `RemoteViews`:
  `Drawing.kt` has the parts, and a file for each widget puts them together, once for each size its
  launcher may show it in.
- **When they ask.** `Work.kt` asks the server as a job, so Android can put it off while the phone
  lies asleep: every 30 minutes, every 15 while the computer is out of reach, and soon after a run
  was started, to say how it went. Where there are only widgets to ask a bot, every six hours, as
  bots change far less. With the app open they are drawn anew as things change.
- **What they are handed.** The same as on the iPhone. The key is kept in the app's own files,
  enciphered by one in Android's keystore, and is left out of backups. `Computer.kt` is
  `packages/client/src/addresses.ts` in Kotlin: who answers at an address is checked before the key
  is sent, and a change to one is a change to both, and to the iPhone's.
- **Setting one up.** `SetupActivity.kt` is the screen behind a widget's Edit button. A widget that
  runs an automation shows it when it is added: it runs what its owner picked, and nothing else.
- **What a tap does.** The same link as on the iPhone. Android keeps the link an app was opened with,
  and gives it again when the app starts over: `WidgetsPackage.kt` sees to it that a tap is done once,
  also when Android had stopped the app in the meantime.
- **Before the app goes on Google Play.** Play leaves out the texts in languages the phone is not in,
  and the widgets are in the language OpenKumi is set to, which can be another: turn that off for
  languages in the app's Gradle build (`bundle { language { enableSplit = false } }`).

## The share sheet

What the share sheet of other apps opens (`apps/mobile/modules/share`) is a program of its own too, in
Swift, drawn over the other app. It sends what was shared to the server itself, with the app closed.

- **Signing: set up by hand, once, on 2027-01-02.** The app and the sheet share a folder, which
  is an **App Group** at Apple: `group.ai.openkumi.mobile`. A build without questions cannot make one.
  Should it have to be done again, at <https://developer.apple.com/account/resources/identifiers/list>, as the account holder or an Admin:
  1. Register the App Group `group.ai.openkumi.mobile` (Identifiers › + › App Groups).
  2. Register the identifier `ai.openkumi.mobile.share` (Identifiers › + › App IDs › App), if a build has not yet.
  3. In both `ai.openkumi.mobile` and `ai.openkumi.mobile.share`, tick the capability **App Groups**, press
     **Configure** and choose the group. That makes the profiles made before invalid.
  4. In `apps/mobile`, `npx eas-cli credentials:configure-build -p ios -e production`: a new profile for each
     of the two, on the distribution certificate there is (answer no to reusing the old one). Look at the
     app's new one for the CarPlay entitlement (above) and the group before the release.

  Expo's tool switches off at Apple what `app.json` does not name for a program beside the app. So the group is
  also in `appExtensions` there, under the sheet's `entitlements`.
- **What they are handed.** The phone's key and the server's addresses, and the bots' pictures, through the
  keychain the widgets use. Whom the sheet offers is a file in the shared folder, which `apps/mobile/src/share.ts`
  writes (worked out in `packages/client/src/share.ts`, tried by its test). It is good only for the computer it
  was written for.
- **How it is sent.** A share is one request, `POST /api/parcel` (`apps/server/src/parcels.ts`), which the sheet
  hands to iOS as a background upload, so that it goes on once the sheet is closed. iOS may send it again later,
  when something else may answer at that address, so it does not carry the phone's key: it is sealed with one only
  this phone and its computer know. `extension/Parcel.swift` seals it and `parcels.ts` opens it: change both.
  For the same reason the phone lets go of it only once the answer has the computer's own receipt.
- **What did not arrive** stays in the shared folder (`shared/Kept.swift`), and the app takes it into what waits to
  be sent (`handIn` in `packages/client/src/outbox.ts`) when it opens, or at once when iOS gives up on it while the
  app runs. Each message has an id of its own, and the server takes it once, whoever brings it.
  A server from before the share sheet does not know the request: then everything shared goes this way.
- **While iOS sends, the app waits.** Only one program at a time may look after a background upload, and iOS keeps
  the closed sheet running for a while. The app cannot see the upload then, and is not told so either. So a message
  the sheet is sending has a mark (`sealed`) for as long as it does, and the app leaves it alone for two
  minutes, or until it stands still for ten seconds when the app can see it (`app/Deliveries.swift`).
- **The bots in the row at the top** of every share sheet are people to iOS: each message written to a bot is told
  to it (`modules/widgets/shared/Talked.swift`), with the bot's picture. iOS decides which it shows, and the
  simulator shows none.
- **How it is built.** `plugin.js` adds the program to the Xcode project at each prebuild, with the same code as the
  widgets' (`modules/shell/program.js`).

Still to do on a real iPhone: the row at the top of the share sheet, and a large video
sent on the move, from Wi-Fi to the mobile network.

## Versions

The app has the version of the release it came with: `npm run bump` sets it in
`apps/mobile/app.json` with the rest, and a release is refused when they differ.
The version is not part of the fingerprint, so a new one alone does not ask for a build; the
build number beside it is counted up by EAS for every build.

The dictation package (`packages/dictation`) is left out of `npm run bump` on purpose. It is
native code, its version is part of the fingerprint, and raising it with every release would
send every release through TestFlight.

## What it runs on

Everything is set up; this is where it is, for when something has to be renewed or looked at.

- **Expo:** the project [`@goto-lcs-ug/openkumi`](https://expo.dev/accounts/goto-lcs-ug/projects/openkumi)
  holds the updates, the builds, and the signing credentials for building (an Apple Distribution
  certificate and an App Store provisioning profile, which Expo made with the Apple key).
  `npx eas-cli credentials -p ios` shows and renews them.
- **Apple:** the identifier `ai.openkumi.mobile` and the app "OpenKumi" in App Store Connect. Its
  number is in `apps/mobile/eas.json` (`ascAppId`); builds sent to TestFlight land there. Its
  TestFlight groups are **Team (Expo)**, which gets every build, for the team, and **Public beta**,
  with the public link.
- **GitHub secrets:** `EXPO_TOKEN` (an access token of the Expo user `jarvisaimini`, limited to
  the organisation `goto-lcs-ug` with the Release Manager role; without it a release leaves the
  iPhone app out), and the App Store Connect key the Mac app is notarized with
  (`APPLE_API_KEY_P8`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`), which also sends builds to
  TestFlight.

A build arrives in TestFlight, where the team can install it at once; the public beta waits for
Apple's beta review.

To try that the app still builds on Expo's computers without releasing anything:
`npx eas-cli build --platform ios --profile simulator` makes one for the simulator only.
