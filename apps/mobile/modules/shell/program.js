// Adds a program of its own beside the app to the Xcode project at a prebuild: its widgets
// (modules/widgets), its share sheet (modules/share). Its Swift files stay where they are, and one
// can be in several programs; only the two files that say what the program is and may do are
// written, into ios/<name>.
//
// What the app hands such a program goes through a part of the keychain that the app and they may
// open (modules/widgets/shared/Handed.swift). Being let into one needs nothing set up at Apple.
const fs = require('node:fs')
const path = require('node:path')
const plist = require('@expo/plist').default

const MODULES = path.join(__dirname, '..')

/** The name of the shared part of the keychain. Xcode puts the team's prefix in, here and in each program's Info.plist, which the code reads it from. */
const sharedKeychain = (config) => `$(AppIdentifierPrefix)${config.ios.bundleIdentifier}.shared`

/** The Swift files in a folder of modules/, as the Xcode project names them. */
const swift = (folder) => fs.readdirSync(path.join(MODULES, folder)).filter((file) => file.endsWith('.swift')).sort().map((file) => `../modules/${folder}/${file}`)

/** Puts a file that is in the project already into one more program. */
function addAgain(project, file, target) {
  const [fileRef] = Object.entries(project.hash.project.objects.PBXFileReference).find(([, one]) => String(one.path).replaceAll('"', '') === file) ?? []
  if (!fileRef) return false
  const again = { uuid: project.generateUuid(), fileRef, basename: path.basename(file), group: 'Sources', target }
  project.addToPbxBuildFileSection(again)
  project.addToPbxSourcesBuildPhase(again)
  return true
}

/**
 * For `withXcodeProject`. `suffix` ends its identifier after the app's, `files` are its Swift files
 * and `words` its translations, `info` and `may` what its Info.plist and its entitlements have
 * besides what every such program does.
 */
function addProgram(given, config, { name, suffix, files, words, info, may = {} }) {
  const project = given.modResults
  const folder = path.join(given.modRequest.platformProjectRoot, name)
  fs.mkdirSync(folder, { recursive: true })
  fs.writeFileSync(path.join(folder, 'Info.plist'), plist.build({
    CFBundleDevelopmentRegion: 'en',
    CFBundleDisplayName: config.name,
    CFBundleExecutable: '$(EXECUTABLE_NAME)',
    CFBundleIdentifier: '$(PRODUCT_BUNDLE_IDENTIFIER)',
    CFBundleInfoDictionaryVersion: '6.0',
    CFBundleName: '$(PRODUCT_NAME)',
    CFBundlePackageType: '$(PRODUCT_BUNDLE_PACKAGE_TYPE)',
    // The app's own: Apple takes no build where they differ. Expo's build service counts them up together.
    CFBundleShortVersionString: config.version,
    CFBundleVersion: config.ios.buildNumber ?? '1',
    // It reaches the computer at the same addresses as the app, so plain http is let through to the same ones.
    NSAppTransportSecurity: config.ios.infoPlist.NSAppTransportSecurity,
    OpenKumiSharedKeychain: sharedKeychain(config),
    ...info,
  }))
  fs.writeFileSync(path.join(folder, `${name}.entitlements`), plist.build({ 'keychain-access-groups': [sharedKeychain(config)], ...may }))

  // In the project from the time before: the library writes the name in quotes.
  if (project.pbxTargetByName(name) || project.pbxTargetByName(`"${name}"`)) return

  // The library only ties a program to the app in a project that has these lists already.
  const objects = project.hash.project.objects
  objects.PBXTargetDependency ??= {}
  objects.PBXContainerItemProxy ??= {}

  const target = project.addTarget(name, 'app_extension', name, `${config.ios.bundleIdentifier}.${suffix}`)
  const group = project.addPbxGroup([], name, '""')
  project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup)
  project.addBuildPhase([], 'PBXSourcesBuildPhase', 'Sources', target.uuid)
  project.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', target.uuid)
  project.addBuildPhase([], 'PBXResourcesBuildPhase', 'Resources', target.uuid)
  for (const file of files) if (!addAgain(project, file, target.uuid)) project.addSourceFile(file, { target: target.uuid }, group.uuid)
  project.addResourceFile(words, { target: target.uuid }, group.uuid)

  const ours = new Set(project.pbxXCConfigurationList()[target.pbxNativeTarget.buildConfigurationList].buildConfigurations.map((one) => one.value))
  for (const [key, one] of Object.entries(project.pbxXCBuildConfigurationSection())) {
    if (!ours.has(key)) continue
    Object.assign(one.buildSettings, {
      CODE_SIGN_ENTITLEMENTS: `${name}/${name}.entitlements`,
      CODE_SIGN_STYLE: 'Automatic',
      ...(config.ios.appleTeamId ? { DEVELOPMENT_TEAM: config.ios.appleTeamId } : {}),
      GENERATE_INFOPLIST_FILE: 'NO',
      INFOPLIST_FILE: `${name}/Info.plist`,
      // Widgets that can be set up and have buttons are iOS 17's, and what the sheet is drawn with too. The app itself still runs on what came before.
      IPHONEOS_DEPLOYMENT_TARGET: '17.0',
      PRODUCT_NAME: `"$(TARGET_NAME)"`,
      SWIFT_VERSION: '5.0',
      TARGETED_DEVICE_FAMILY: '"1,2"',
      APPLICATION_EXTENSION_API_ONLY: 'YES',
      ASSETCATALOG_COMPILER_GENERATE_SWIFT_ASSET_SYMBOL_EXTENSIONS: 'NO',
      ...(one.name === 'Debug' ? { SWIFT_OPTIMIZATION_LEVEL: '"-Onone"' } : { SWIFT_COMPILATION_MODE: 'wholemodule' }),
    })
  }
}

module.exports = { addAgain, addProgram, sharedKeychain, swift }
