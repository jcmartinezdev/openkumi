// The ringing heard in a car from the tap on a bot until the bot is on the line (Car.swift): the
// call takes a few seconds to set up, and a screen that says "Calling…" in silence looks stuck.
//
// The car's sound is opened here the way the call itself opens it a moment later (react-native-webrtc:
// to speak and to listen, as on a phone call), so the car changes over once, at the tap, and the
// call finds it ready. It is only held for a call: when none comes of the tap, it is let go of,
// and the radio comes back.
import AVFoundation

/// "Ring ring", then a pause, to be played over and over: the two notes heard on a telephone while it rings at the other end. A WAV file.
func ringSound() -> Data {
  let rate = 24_000.0
  // In seconds: each ring, between the two, and after them.
  let ring = 0.4, gap = 0.2, pause = 2.0
  // A ring comes in and goes out over a moment each, or it clicks.
  let edge = 0.02
  var samples = [Int16](repeating: 0, count: Int((ring + gap + ring + pause) * rate))
  for start in [0, ring + gap] {
    let first = Int(start * rate)
    for i in 0..<Int(ring * rate) {
      let t = Double(i) / rate
      let level = 0.5 - 0.5 * cos(.pi * min(1, t / edge, (ring - t) / edge))
      let tone = (sin(2 * .pi * 400 * t) + sin(2 * .pi * 450 * t)) / 2
      // Well below a voice at its loudest: it is there to be heard, not to startle.
      samples[first + i] = Int16(tone * level * 0.3 * 32767)
    }
  }
  var wav = Data()
  func text(_ value: String) { wav.append(contentsOf: Array(value.utf8)) }
  func number<T: FixedWidthInteger>(_ value: T) { withUnsafeBytes(of: value.littleEndian) { wav.append(contentsOf: $0) } }
  let bytes = UInt32(samples.count * 2)
  text("RIFF"); number(36 + bytes); text("WAVE")
  // Plain samples, one channel, 16 bits each.
  text("fmt "); number(UInt32(16)); number(UInt16(1)); number(UInt16(1)); number(UInt32(rate)); number(UInt32(rate) * 2); number(UInt16(2)); number(UInt16(16))
  text("data"); number(bytes)
  samples.forEach(number)
  return wav
}

/// Rings in the car while a bot is being called. Asked from the main thread; the sound itself is
/// opened and played away from it, since a car takes a moment to change over and the screen must not wait.
final class Ring {
  enum Now {
    /// A bot is being called: it rings.
    case ringing
    /// The bot is on the line: the call has the car's sound.
    case onCall
    /// No call: the car's sound is let go of.
    case nothing
  }

  private let queue = DispatchQueue(label: "ai.openkumi.car.ring", qos: .userInitiated)
  /// Only touched on `queue`.
  private var player: AVAudioPlayer?
  private var ringing = false
  /// The car's sound was opened here, and not let go of since.
  private var held = false
  private var letGo: DispatchWorkItem?

  func follow(_ now: Now) {
    if now != .nothing {
      letGo?.cancel()
      letGo = nil
    }
    if now == .ringing { return start() }
    stop()
    if now == .nothing { release() }
  }

  private func start() {
    guard !ringing else { return }
    ringing = true
    held = true
    queue.async { [self] in
      let session = AVAudioSession.sharedInstance()
      // As the call opens it (WebRTC's own way of setting it up), so that it changes nothing when it does.
      try? session.setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetoothHFP])
      try? session.setActive(true)
      if player == nil {
        player = try? AVAudioPlayer(data: ringSound())
        player?.numberOfLoops = -1
      }
      player?.currentTime = 0
      player?.play()
    }
  }

  private func stop() {
    guard ringing else { return }
    ringing = false
    queue.async { [self] in player?.stop() }
  }

  /// Lets go of the car's sound, so that what played before (the radio, music) comes back. A call
  /// that was on has let go of it itself by now, and this changes nothing; one that never got as far
  /// as sound has not. A moment later rather than at once: a call that is ending is still closing its
  /// sound, and is not to be cut across.
  private func release() {
    guard held, letGo == nil else { return }
    let item = DispatchWorkItem { [weak self] in
      guard let self else { return }
      self.letGo = nil
      self.held = false
      self.queue.async { try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation) }
    }
    letGo = item
    DispatchQueue.main.asyncAfter(deadline: .now() + 1, execute: item)
  }
}
