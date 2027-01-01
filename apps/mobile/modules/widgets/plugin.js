// Adds the widgets to the Xcode project: a program of its own beside the app, built from extension/,
// with what the two share (shared/) and what the call button in Control Center does (control/, which
// iOS wants in both).
//
// What the app hands its widgets goes through a part of the keychain both may open. Being let into
// one needs nothing set up at Apple, where an App Group would.
const { withEntitlementsPlist, withInfoPlist, withXcodeProject } = require('expo/config-plugins')
const { addAgain, addProgram, sharedKeychain, swift } = require('../shell/program')

const NAME = 'OpenKumiWidgets'

module.exports = function withWidgets(config) {
  config = withEntitlementsPlist(config, (given) => {
    // Its own part comes first: that is where whatever names none goes, as the app's saved server has.
    given.modResults['keychain-access-groups'] = [`$(AppIdentifierPrefix)${config.ios.bundleIdentifier}`, sharedKeychain(config)]
    return given
  })

  config = withInfoPlist(config, (given) => {
    given.modResults.OpenKumiSharedKeychain = sharedKeychain(config)
    return given
  })

  return withXcodeProject(config, (given) => {
    const project = given.modResults
    const app = project.getFirstTarget()
    const there = project.pbxTargetByName(NAME) || project.pbxTargetByName(`"${NAME}"`)
    addProgram(given, config, {
      name: NAME,
      suffix: 'widgets',
      files: [...swift('widgets/extension'), ...swift('widgets/shared'), ...swift('widgets/control')],
      words: '../modules/widgets/extension/Localizable.xcstrings',
      info: { NSExtension: { NSExtensionPointIdentifier: 'com.apple.widgetkit-extension' } },
    })
    // The call button's file once more, in the app.
    if (!there) for (const file of swift('widgets/control')) addAgain(project, file, app.uuid)
    return given
  })
}
