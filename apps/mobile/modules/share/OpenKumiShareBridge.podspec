# The app's side of its share sheet (app/), and what the two have in common (shared/). The sheet is a
# program of its own, which plugin.js adds to the Xcode project from extension/.
Pod::Spec.new do |s|
  s.name = 'OpenKumiShareBridge'
  s.version = '0.1.0'
  s.summary = 'Tells the share sheet whom to offer, and sends what it could not.'
  s.author = 'Juan Cruz Martinez'
  s.homepage = 'https://openkumi.ai'
  s.license = 'MIT'
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.source = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = 'app/*.swift', 'shared/*.swift'
  s.frameworks = 'UIKit'
end
