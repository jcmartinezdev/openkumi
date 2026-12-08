# Where a call's sound comes out on the iPhone, and the sound at its end (CallAudioModule.swift, HangUpSound.swift).
Pod::Spec.new do |s|
  s.name = 'OpenKumiCallAudio'
  s.version = '0.1.0'
  s.summary = 'Puts the sound of a call with a bot on the loudspeaker or at the ear, and says when it is over.'
  s.author = 'Juan Cruz Martinez'
  s.homepage = 'https://openkumi.ai'
  s.license = 'MIT'
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.source = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  # The call's keeper of the phone's sound, which the sound at the end of a call holds it through.
  # The version is react-native-webrtc's.
  s.dependency 'JitsiWebRTC'
  s.source_files = '*.swift'
  s.frameworks = 'AVFoundation', 'UIKit'
end
