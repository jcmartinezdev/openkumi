// The sound that says a call is over (CallAudioModule.swift `end`): two short notes going down, the
// way a phone tells you the other side has hung up. Made here rather than kept as a file, as the
// car's ring is (modules/car/apple/CarRing.swift).
import Foundation

/// Two short notes going down, played once. A WAV file.
func hangUpSound() -> Data {
  let rate = 24_000.0
  // In seconds: each note, and the quiet after it.
  let note = 0.16, gap = 0.06
  // A note comes in and goes out over a moment, or it clicks.
  let edge = 0.015
  let pitches = [660.0, 440.0]
  var samples = [Int16](repeating: 0, count: Int(Double(pitches.count) * (note + gap) * rate))
  for (n, pitch) in pitches.enumerated() {
    let first = Int(Double(n) * (note + gap) * rate)
    for i in 0..<Int(note * rate) {
      let t = Double(i) / rate
      // And it fades a little as it sounds, as a struck note does.
      let level = (0.5 - 0.5 * cos(.pi * min(1, t / edge, (note - t) / edge))) * (1 - 0.4 * t / note)
      // As loud as the car's ring: there to be heard, not to startle.
      samples[first + i] = Int16(sin(2 * .pi * pitch * t) * level * 0.3 * 32767)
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
