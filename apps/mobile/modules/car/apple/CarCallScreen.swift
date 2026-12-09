// The call's screen in a car (Car.swift puts it up): the bot, and in a few words how the call stands.
// What is said is not shown: it is heard. Only CarPlay and UIKit, so it can be tried on its own.
//
// CarPlay draws this screen itself, from what it is handed. Three things in how it does are not
// written down anywhere, and were seen by putting CarPlay's own drawing of it on a simulator's screen:
// the bot's picture gets a height from the car's screen, not from the picture (see drawPicture's
// `tight`), a button's picture fills the whole button, cut to a capsule (see buttonPicture), and a
// screen handed no Back button of its own gets a close button from CarPlay in its corner.
import CarPlay
import UIKit

/// The call screen's words in each language the app is in besides English, by the English; "{name}"
/// is the bot's. docs/translating.md lists the languages; one missing here is said in English.
let carWords: [String: [String: String]] = [
  "End": ["es": "Colgar", "de": "Auflegen", "fr": "Raccrocher", "pt": "Encerrar"],
  "Mute": ["es": "Silenciar", "de": "Stumm", "fr": "Silence", "pt": "Silenciar"],
  "Unmute": ["es": "Activar micrófono", "de": "Mikrofon an", "fr": "Activer le micro", "pt": "Ativar microfone"],
  "Calling {name}…": ["es": "Llamando a {name}…", "de": "{name} wird angerufen…", "fr": "Appel à {name}…", "pt": "Ligando para {name}…"],
  "Calling…": ["es": "Llamando…", "de": "Anruf…", "fr": "Appel…", "pt": "Ligando…"],
  "{name} is listening": ["es": "{name} te escucha", "de": "{name} hört zu", "fr": "{name} vous écoute", "pt": "{name} está ouvindo"],
  "Listening": ["es": "Escuchando", "de": "Hört zu", "fr": "À l’écoute", "pt": "Ouvindo"],
  "{name} is working on it…": ["es": "{name} está en ello…", "de": "{name} ist dran…", "fr": "{name} s’en occupe…", "pt": "{name} está cuidando disso…"],
  "Working on it…": ["es": "En ello…", "de": "Bin dran…", "fr": "En cours…", "pt": "Cuidando disso…"],
  "{name} cannot hear you": ["es": "{name} no te oye", "de": "{name} hört dich nicht", "fr": "{name} ne vous entend pas", "pt": "{name} não está ouvindo você"],
  "Muted": ["es": "Silenciado", "de": "Stumm", "fr": "Micro coupé", "pt": "Silenciado"],
]

/// A call's screen in the state `now` ("calling", "listening", "working" or "muted"), able to go to
/// any of the others. `act` hears a button's action: "hangUp", "mute" or "unmute".
@MainActor
func callScreen(name: String, state now: String, image: UIImage?, act: @escaping (String) -> Void) -> CPVoiceControlTemplate {
  func state(_ id: String, _ titles: [String], buttons: [CPButton]) -> CPVoiceControlState {
    let state = CPVoiceControlState(identifier: id, titleVariants: titles, image: image, repeats: false)
    if #available(iOS 26.4, *) { state.actionButtons = buttons }
    return state
  }
  /// A button with its own picture, or else the symbol, which CarPlay draws in its own colour on its glass.
  func button(_ picture: UIImage?, _ symbol: String, _ title: String, _ action: String) -> CPButton {
    let button = CPButton(image: picture ?? UIImage(systemName: symbol) ?? UIImage()) { _ in act(action) }
    button.title = title
    return button
  }
  // In the language the app is in (src/language.ts keeps it in the app's defaults), else English.
  let language = UserDefaults.standard.string(forKey: "OpenKumiLanguageInUse") ?? "en"
  func said(_ english: String) -> String {
    let text = carWords[english]?[language] ?? english
    return text.replacingOccurrences(of: "{name}", with: name)
  }
  // As on an iPhone's call: hanging up is red, and the microphone button is glass until it is muted, then white.
  // The handset a little larger than CarPlay draws a symbol, as CarPlay draws its own: it is a wide one.
  let red = buttonPicture("phone.down.fill", color: .white, on: CallColors.end, height: 0.44)
  let white = buttonPicture("mic.slash.fill", color: CallColors.onWhite, on: .white)
  let end = { button(red, "phone.down.fill", said("End"), "hangUp") }
  let mute = { button(nil, "mic.slash.fill", said("Mute"), "mute") }
  let unmute = { button(white, "mic.fill", said("Unmute"), "unmute") }
  let states = [
    state("calling", [said("Calling {name}…"), said("Calling…")], buttons: [end()]),
    state("listening", [said("{name} is listening"), said("Listening")], buttons: [mute(), end()]),
    state("working", [said("{name} is working on it…"), said("Working on it…")], buttons: [mute(), end()]),
    state("muted", [said("{name} cannot hear you"), said("Muted")], buttons: [unmute(), end()]),
  ]
  // The screen starts on the first of its states, so the one the call is in goes first.
  let screen = CPVoiceControlTemplate(voiceControlStates: states.filter { $0.identifier == now } + states.filter { $0.identifier != now })
  // A call has one way out, the red button. CarPlay puts a close button of its own in the screen's
  // corner unless the screen brings a Back button, and shows no Back button on a screen that is put
  // over another, as this one is: so with one, there is neither. (Should a car show it after all, it hangs up.)
  if #available(iOS 26.4, *) {
    screen.backButton = CPBarButton(title: said("End")) { _ in act("hangUp") }
  }
  return screen
}

/// The colours of an iPhone's call buttons.
enum CallColors {
  /// The red of hanging up (iOS's own red, as it is on a dark screen).
  static let end = UIColor(red: 1, green: 0.27, blue: 0.23, alpha: 1)
  /// A symbol on a white button.
  static let onWhite = UIColor(white: 0.12, alpha: 1)
}
