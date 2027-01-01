// The app's colours (apps/mobile/src/theme.ts), light or dark as the phone is.
import SwiftUI

struct Look {
  private let dark: Bool
  init(_ scheme: ColorScheme) { dark = scheme == .dark }

  private func pick(_ light: UInt32, _ dark: UInt32) -> Color {
    let hex = self.dark ? dark : light
    return Color(.sRGB, red: Double(hex >> 16 & 0xff) / 255, green: Double(hex >> 8 & 0xff) / 255, blue: Double(hex & 0xff) / 255)
  }

  var sheet: Color { pick(0xffffff, 0x161618) }
  var raised: Color { pick(0xffffff, 0x1f1f22) }
  var border: Color { dark ? .white.opacity(0.09) : .black.opacity(0.1) }
  var text: Color { pick(0x18181b, 0xededef) }
  var muted: Color { pick(0x63636c, 0x9a9aa3) }
  var faint: Color { pick(0x8a8a94, 0x74747e) }
  var primary: Color { pick(0x18181b, 0xf4f4f5) }
  var onPrimary: Color { pick(0xffffff, 0x111113) }
  var bubble: Color { pick(0xefeff1, 0x232326) }
  var accent: Color { pick(0x2563eb, 0x6aa9ff) }
  /** Under a white tick, on a picture. */
  var accentFill: Color { pick(0x2563eb, 0x2563eb) }
  var ok: Color { pick(0x16a34a, 0x4ade80) }
  var bad: Color { pick(0xdc2626, 0xf87171) }
  var waits: Color { pick(0xa3500b, 0xfbbf24) }
  var waitsTint: Color { pick(0xd97706, 0xfbbf24).opacity(dark ? 0.16 : 0.14) }
}
