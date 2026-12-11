# Waiting on the iPhone itself for a sign-in that comes back to it (SignInModule.swift).
Pod::Spec.new do |s|
  s.name = 'OpenKumiSignIn'
  s.version = '0.1.0'
  s.summary = 'Catches a sign-in that a service sends back to this device, at a port of its own.'
  s.author = 'Juan Cruz Martinez'
  s.homepage = 'https://openkumi.ai'
  s.license = 'MIT'
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.source = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = 'SignInModule.swift'
end
