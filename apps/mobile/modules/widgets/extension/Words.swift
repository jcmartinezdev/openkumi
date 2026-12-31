// The widgets' text, in the language the app is in, which can be another than the phone's
// (Settings › Appearance in the app). The translations are in Localizable.xcstrings, by the English.
// What iOS itself shows of the widgets (their names, their settings) is in the phone's.
import Foundation

struct Words {
  let language: String
  /** For numbers and times, which are then written as the app writes them. */
  let locale: Locale
  private let bundle: Bundle

  /** Without a pairing, the phone's own. */
  init(_ paired: Paired? = nil) {
    language = paired?.language ?? Locale.current.language.languageCode?.identifier ?? "en"
    locale = paired.map { Locale(identifier: $0.locale) } ?? .current
    bundle = Bundle.main.path(forResource: language, ofType: "lproj").flatMap(Bundle.init(path:)) ?? .main
  }

  func callAsFunction(_ english: String, _ values: CVarArg...) -> String {
    let text = bundle.localizedString(forKey: english, value: english, table: nil)
    return values.isEmpty ? text : String(format: text, locale: locale, arguments: values)
  }

  /** A time today, or a day and a time. */
  func when(_ date: Date) -> String {
    let style = Date.FormatStyle(locale: locale).hour().minute()
    return date.formatted(Calendar.current.isDateInToday(date) ? style : style.month(.abbreviated).day())
  }

  /** The same where there is little room: a time today, or a day. */
  func short(_ date: Date) -> String { Calendar.current.isDateInToday(date) ? when(date) : date.formatted(Date.FormatStyle(locale: locale).month(.abbreviated).day()) }

  /** How often an artifact is read again: `frequency` in packages/client/src/artifacts.ts. */
  func frequency(_ minutes: Int) -> String {
    switch minutes {
    case ...0: self("Manual refresh")
    case 60: self("Hourly")
    case 1440: self("Daily")
    case 10080: self("Weekly")
    case let m where m % 1440 == 0: self("Every %lld days", m / 1440)
    case let m where m % 60 == 0: self("Every %lld hours", m / 60)
    default: self("Every %lld min", minutes)
    }
  }

  func trouble(_ trouble: Trouble) -> String {
    switch trouble {
    case .unpaired: self("Open OpenKumi once to set up its widgets.")
    case .unreachable: self("Your computer cannot be reached.")
    case .refused: self("Your computer no longer lets this iPhone in.")
    case .older: self("Update OpenKumi on your computer to use widgets.")
    case .said(let why): why
    }
  }
}
