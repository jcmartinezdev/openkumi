// The ringing heard in a car from the tap on a bot until the bot is on the line (Car.swift): the
// call takes a few seconds to set up, and a screen that says "Calling…" in silence looks stuck.
//
// The car's sound is opened here the way the call itself opens it a moment later (to speak and to
// listen, as on a phone call), so the car changes over once, at the tap, and the call finds it
// ready. It is opened through the call's own keeper of the phone's sound (WebRTC's RTCAudioSession),
// which counts who holds it: the ring holds it once and lets go once, and the sound only closes,
// and the radio comes back, when the call does not hold it either. So a tap that comes to no call
// gives the car back, and a call that is on is never cut across.
import AVFoundation
import WebRTC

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
  private let queue = DispatchQueue(label: "ai.openkumi.car.ring", qos: .userInitiated)
  /// Only touched on `queue`, as is whether the car's sound is held here.
  private var player: AVAudioPlayer?
  private var holding = false
  private var ringing = false
  private var letGo: DispatchWorkItem?

  /// It rings from now, or stops.
  func ring(_ on: Bool) {
    if on == ringing { return }
    ringing = on
    letGo?.cancel()
    letGo = nil
    if on {
      queue.async { [self] in
        // Without the car's sound there is nothing to ring on, and playing would open it behind the keeper's back.
        guard hold() else { return }
        if player == nil {
          player = try? AVAudioPlayer(data: ringSound())
          player?.numberOfLoops = -1
        }
        player?.currentTime = 0
        player?.play()
      }
    } else {
      queue.async { [self] in player?.stop() }
      // The sound is let go of a moment later: by then the call that came of it holds it itself, and
      // the car does not change over twice. With no call, this is when the radio comes back.
      let item = DispatchWorkItem { [weak self] in
        guard let self else { return }
        self.letGo = nil
        self.queue.async { self.release() }
      }
      letGo = item
      DispatchQueue.main.asyncAfter(deadline: .now() + 1, execute: item)
    }
  }

  /// Opens the car's sound as the call does, and holds it once. Says whether it is held.
  private func hold() -> Bool {
    if holding { return true }
    let session = RTCAudioSession.sharedInstance()
    session.lockForConfiguration()
    defer { session.unlockForConfiguration() }
    // Set up first, then opened: only the opening is a hold to let go of, and it alone says whether there is one.
    try? session.setConfiguration(RTCAudioSessionConfiguration.webRTC())
    holding = (try? session.setActive(true)) != nil
    return holding
  }

  private func release() {
    guard holding else { return }
    holding = false
    let session = RTCAudioSession.sharedInstance()
    session.lockForConfiguration()
    defer { session.unlockForConfiguration() }
    try? session.setActive(false)
  }
}
