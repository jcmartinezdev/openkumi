// Adds the widgets to the Xcode project: a program of its own beside the app, built from extension/,
// with what the two share (shared/) and what the call button in Control Center does (control/, which
// iOS wants in both). The files stay where they are; only the two that say what the program is and
// may do are written, into ios/OpenKumiWidgets.
//
// What the app hands its widgets goes through a part of the keychain both may open. Being let into
// one needs nothing set up at Apple, where an App Group would.
const fs = require('node:fs')
const path = require('node:path')
const { withEntitlementsPlist, withInfoPlist, withXcodeProject } = require('expo/config-plugins')
const plist = require('@expo/plist').default

const NAME = 'OpenKumiWidgets'
const HERE = '../modules/widgets'
// Xcode puts the team's prefix in, here and in both programs' Info.plist, which the code reads it from.
const shared = (id) => `$(AppIdentifierPrefix)${id}.shared`

const swift = (folder) => fs.readdirSync(path.join(__dirname, folder)).filter((file) => file.endsWith('.swift')).sort().map((file) => `${HERE}/${folder}/${file}`)

module.exports = function withWidgets(config) {
  const id = config.ios.bundleIdentifier

  config = withEntitlementsPlist(config, (given) => {
    // Its own part comes first: that is where whatever names none goes, as the app's saved server has.
    given.modResults['keychain-access-groups'] = [`$(AppIdentifierPrefix)${id}`, shared(id)]
    return given
  })

  config = withInfoPlist(config, (given) => {
    given.modResults.OpenKumiSharedKeychain = shared(id)
    return given
  })

  return withXcodeProject(config, (given) => {
    const project = given.modResults
    const folder = path.join(given.modRequest.platformProjectRoot, NAME)
    fs.mkdirSync(folder, { recursive: true })
    fs.writeFileSync(path.join(folder, 'Info.plist'), plist.build({
      CFBundleDevelopmentRegion: 'en',
      CFBundleDisplayName: config.name,
      CFBundleExecutable: '$(EXECUTABLE_NAME)',
      CFBundleIdentifier: '$(PRODUCT_BUNDLE_IDENTIFIER)',
      CFBundleInfoDictionaryVersion: '6.0',
      CFBundleName: '$(PRODUCT_NAME)',
      CFBundlePackageType: '$(PRODUCT_BUNDLE_PACKAGE_TYPE)',
      // The app's own: Apple takes no build where they differ. Expo's build service counts both up together.
      CFBundleShortVersionString: config.version,
      CFBundleVersion: config.ios.buildNumber ?? '1',
      // It reaches the computer at the same addresses as the app, so plain http is let through to the same ones.
      NSAppTransportSecurity: config.ios.infoPlist.NSAppTransportSecurity,
      NSExtension: { NSExtensionPointIdentifier: 'com.apple.widgetkit-extension' },
      OpenKumiSharedKeychain: shared(id),
    }))
    fs.writeFileSync(path.join(folder, `${NAME}.entitlements`), plist.build({ 'keychain-access-groups': [shared(id)] }))

    // In the project from the time before: the library writes the name in quotes.
    if (project.pbxTargetByName(NAME) || project.pbxTargetByName(`"${NAME}"`)) return given

    // The library only ties a program to the app in a project that has these lists already.
    const objects = project.hash.project.objects
    objects.PBXTargetDependency ??= {}
    objects.PBXContainerItemProxy ??= {}

    const app = project.getFirstTarget()
    const target = project.addTarget(NAME, 'app_extension', NAME, `${id}.widgets`)
    const files = [...swift('extension'), ...swift('shared'), ...swift('control')]
    const words = `${HERE}/extension/Localizable.xcstrings`
    const group = project.addPbxGroup([], NAME, '""')
    project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup)
    project.addBuildPhase([], 'PBXSourcesBuildPhase', 'Sources', target.uuid)
    project.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', target.uuid)
    project.addBuildPhase([], 'PBXResourcesBuildPhase', 'Resources', target.uuid)
    for (const file of files) project.addSourceFile(file, { target: target.uuid }, group.uuid)
    project.addResourceFile(words, { target: target.uuid }, group.uuid)
    for (const file of swift('control')) {
      // The same file once more, in the app.
      const [fileRef] = Object.entries(objects.PBXFileReference).find(([, one]) => String(one.path).replaceAll('"', '') === file)
      const again = { uuid: project.generateUuid(), fileRef, basename: path.basename(file), group: 'Sources', target: app.uuid }
      project.addToPbxBuildFileSection(again)
      project.addToPbxSourcesBuildPhase(again)
    }

    const ours = new Set(project.pbxXCConfigurationList()[target.pbxNativeTarget.buildConfigurationList].buildConfigurations.map((one) => one.value))
    for (const [key, one] of Object.entries(project.pbxXCBuildConfigurationSection())) {
      if (!ours.has(key)) continue
      Object.assign(one.buildSettings, {
        CODE_SIGN_ENTITLEMENTS: `${NAME}/${NAME}.entitlements`,
        CODE_SIGN_STYLE: 'Automatic',
        ...(config.ios.appleTeamId ? { DEVELOPMENT_TEAM: config.ios.appleTeamId } : {}),
        GENERATE_INFOPLIST_FILE: 'NO',
        INFOPLIST_FILE: `${NAME}/Info.plist`,
        // Widgets that can be set up and have buttons are iOS 17's. The app itself still runs on what came before.
        IPHONEOS_DEPLOYMENT_TARGET: '17.0',
        PRODUCT_NAME: `"$(TARGET_NAME)"`,
        SWIFT_VERSION: '5.0',
        TARGETED_DEVICE_FAMILY: '"1,2"',
        APPLICATION_EXTENSION_API_ONLY: 'YES',
        ASSETCATALOG_COMPILER_GENERATE_SWIFT_ASSET_SYMBOL_EXTENSIONS: 'NO',
        ...(one.name === 'Debug' ? { SWIFT_OPTIMIZATION_LEVEL: '"-Onone"' } : { SWIFT_COMPILATION_MODE: 'wholemodule' }),
      })
    }
    return given
  })
}
