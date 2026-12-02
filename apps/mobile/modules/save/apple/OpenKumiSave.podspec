# Saving pictures into Photos and sharing files from the iPhone (SaveModule.swift).
Pod::Spec.new do |s|
  s.name = 'OpenKumiSave'
  s.version = '0.1.0'
  s.summary = 'Adds pictures to Photos and hands files to the share sheet.'
  s.author = 'Juan Cruz Martinez'
  s.homepage = 'https://openkumi.ai'
  s.license = 'MIT'
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.source = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = 'SaveModule.swift'
  s.frameworks = 'Photos', 'UIKit'
end
