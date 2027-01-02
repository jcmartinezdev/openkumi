// Adds the share sheet to the Xcode project: what OpenKumi shows when something is shared with it
// from another app. A program of its own beside the app, built from extension/, with what the two
// share (shared/) and how the widgets reach the computer (modules/widgets).
//
// The app says whom something can be sent to, and what is sent waits until it has arrived, in a folder
// both may open: an App Group, which is made at Apple by hand, once (docs/mobile-releases.md, "The
// share sheet").
const { withEntitlementsPlist, withInfoPlist, withXcodeProject } = require('expo/config-plugins')
const { addProgram, swift } = require('../shell/program')

const GROUPS = 'com.apple.security.application-groups'
/** More than one message takes, so that iOS still offers OpenKumi then: the sheet says what to do. */
const MANY = 100

module.exports = function withShare(config) {
  const group = `group.${config.ios.bundleIdentifier}`

  config = withEntitlementsPlist(config, (given) => {
    given.modResults[GROUPS] = [...new Set([...(given.modResults[GROUPS] ?? []), group])]
    return given
  })

  config = withInfoPlist(config, (given) => {
    given.modResults.OpenKumiAppGroup = group
    // The app tells iOS which bot was written to, for the row of people at the top of its share sheet.
    given.modResults.NSUserActivityTypes = [...new Set([...(given.modResults.NSUserActivityTypes ?? []), 'INSendMessageIntent'])]
    return given
  })

  return withXcodeProject(config, (given) => {
    addProgram(given, config, {
      name: 'OpenKumiShare',
      suffix: 'share',
      files: [...swift('share/extension'), ...swift('share/shared'), ...swift('widgets/shared'), ...['Computer', 'Words'].map((name) => `../modules/widgets/extension/${name}.swift`)],
      words: '../modules/share/extension/Localizable.xcstrings',
      may: { [GROUPS]: [group] },
      info: {
        OpenKumiAppGroup: group,
        NSExtension: {
          NSExtensionPointIdentifier: 'com.apple.share-services',
          NSExtensionPrincipalClass: 'OpenKumiShareController',
          NSExtensionAttributes: {
            IntentsSupported: ['INSendMessageIntent'],
            NSExtensionActivationRule: {
              NSExtensionActivationSupportsText: true,
              NSExtensionActivationSupportsWebURLWithMaxCount: 1,
              NSExtensionActivationSupportsWebPageWithMaxCount: 1,
              NSExtensionActivationSupportsImageWithMaxCount: MANY,
              NSExtensionActivationSupportsMovieWithMaxCount: MANY,
              NSExtensionActivationSupportsFileWithMaxCount: MANY,
              NSExtensionActivationSupportsAttachmentsWithMaxCount: MANY,
            },
          },
        },
      },
    })
    return given
  })
}
