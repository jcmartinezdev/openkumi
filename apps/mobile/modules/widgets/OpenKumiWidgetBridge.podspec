# The app's side of its widgets: what it hands them (shared/Handed.swift) and hears from them
# (app/WidgetsModule.swift). The widgets are a program of their own, which plugin.js adds to the
# Xcode project from extension/.
Pod::Spec.new do |s|
  s.name = 'OpenKumiWidgetBridge'
  s.version = '0.1.0'
  s.summary = 'Hands the widgets what they need to reach the computer.'
  s.author = 'Juan Cruz Martinez'
  s.homepage = 'https://openkumi.ai'
  s.license = 'MIT'
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.source = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = 'app/*.swift', 'shared/*.swift'
  s.frameworks = 'UIKit', 'WidgetKit', 'Security', 'Intents'
end
