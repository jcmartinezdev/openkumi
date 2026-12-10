// The sound that says a call is over (CallAudioModule.swift `end`): three soft notes going down,
// G, E, C, plucked, the way a tune ends. Low and soft, since higher plain beeps were shrill in a
// car. Made here rather than kept as a file, as the car's ring is (modules/car/apple/CarRing.swift).
// The computer makes the same sound the same way (`sayOver` in apps/web/src/Call.tsx).
import Foundation

/// Three soft notes going down, played once. A WAV file.
func hangUpSound() -> Data {
  let rate = 24_000.0
  // In seconds: from one note to the next, and how long each rings on (they overlap).
  let step = 0.12, ring = 0.55
  // A note comes in and goes out over a moment, or it clicks.
  let attack = 0.004, release = 0.05
  let pitches = [392.0, 329.6, 261.6]
  // What a note is made of: a multiple of its pitch, how loud that is, and in how many seconds it
  // dies away. The higher ones die first, as on a plucked string, and give the low notes enough
  // to be heard on a phone's small speaker.
  let parts: [(times: Double, level: Double, life: Double)] = [(1, 1, 0.26), (2, 0.3, 0.13), (3, 0.1, 0.07), (4, 0.04, 0.04)]
  let length = Int(ring * rate)
  let starts = pitches.indices.map { Int(Double($0) * step * rate) }
  var sound = [Double](repeating: 0, count: starts.last! + length)
  for (n, pitch) in pitches.enumerated() {
    for i in 0..<length {
      let t = Double(i) / rate
      let edge = 0.5 - 0.5 * cos(.pi * min(1, t / attack, (ring - t) / release))
      var value = 0.0
      for part in parts { value += part.level * exp(-t / part.life) * sin(2 * .pi * pitch * part.times * t) }
      // As loud as the car's ring: there to be heard, not to startle.
      sound[starts[n] + i] += value * edge * 0.225
    }
  }
  let samples = sound.map { Int16(max(-1, min(1, $0)) * 32767) }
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
