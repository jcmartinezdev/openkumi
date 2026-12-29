// What the Android app needs that app.json has no setting for.
//
// Plain http: a computer at home is reached at an address such as http://192.168.1.20:4317, with no
// certificate to be had for it. Android refuses plain http in a release build, and can only allow it
// for names written down beforehand, never for "any address on this network". So it is allowed as a
// whole here, and which addresses the app itself uses plain http for is up to the app, as on every
// other system: only ones at home (`plainAllowed`, packages/client/src/addresses.ts).
//
// The accent colour: what the system draws in it (the cursor, selected words, its own date and time
// pickers) is in OpenKumi's blue, a lighter one in the dark, rather than the teal of old Android.
//
// WebRTC, which calls are made with, names a video decoder it is not shipped with. The tool that
// takes unused code out of a release stops at that unless told to expect it.
const fs = require('node:fs')
const path = require('node:path')
const { withAndroidColors, withAndroidColorsNight, withAndroidManifest, withAndroidStyles, withDangerousMod, AndroidConfig } = require('expo/config-plugins')

const RULES = `
# WebRTC (modules/shell/android-plugin.js)
-dontwarn org.webrtc.Dav1dDecoder$Natives
`

/** The accent of the app's own colours (`accent`, src/theme.ts). */
const ACCENT = { name: 'colorAccent', light: '#2563eb', dark: '#6aa9ff' }

const withAccent = (config) => {
  const { assignColorValue } = AndroidConfig.Colors
  config = withAndroidColors(config, (given) => ((given.modResults = assignColorValue(given.modResults, { name: ACCENT.name, value: ACCENT.light })), given))
  config = withAndroidColorsNight(config, (given) => ((given.modResults = assignColorValue(given.modResults, { name: ACCENT.name, value: ACCENT.dark })), given))
  return withAndroidStyles(config, (given) => {
    given.modResults = AndroidConfig.Styles.assignStylesValue(given.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: 'colorAccent',
      value: '@color/colorAccent',
    })
    return given
  })
}

module.exports = function withAndroid(config) {
  config = withAccent(config)
  config = withAndroidManifest(config, (given) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(given.modResults)
    app.$['android:usesCleartextTraffic'] = 'true'
    return given
  })
  return withDangerousMod(config, ['android', (given) => {
    const file = path.join(given.modRequest.platformProjectRoot, 'app/proguard-rules.pro')
    const rules = fs.readFileSync(file, 'utf8')
    if (!rules.includes(RULES)) fs.writeFileSync(file, rules + RULES)
    return given
  }])
}
