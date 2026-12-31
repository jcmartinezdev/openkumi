// OpenKumi on the iPhone's Home Screen, Lock Screen and in Control Center: an artifact's number, and
// shortcuts to the bots. A program of its own beside the app, which iOS starts for a moment when a
// widget is due. It asks the computer itself (Computer.swift) with what the app handed it
// (../shared/Handed.swift), so the numbers move with the app closed.
import AppIntents
import SwiftUI
import WidgetKit

@main
struct OpenKumiWidgets: WidgetBundle {
  var body: some Widget {
    ArtifactWidget()
    LibraryWidget()
    AskWidget()
    CallWidget()
    RunWidget()
    if #available(iOS 18.0, *) { CallControl() }
  }
}

/** A button for Control Center, the foot of the Lock Screen and the Action button. */
@available(iOS 18.0, *)
struct CallControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "call-control", provider: MainBot()) { name in
      ControlWidgetButton(action: CallKumi()) { Label(Words(Handed.readPaired())("Call %@", name), systemImage: "phone.fill") }
    }
    .displayName("Call your main assistant")
    .description("Opens OpenKumi and calls your main assistant.")
  }

  struct MainBot: ControlValueProvider {
    var previewValue: String { "Kumi" }
    func currentValue() async throws -> String {
      let state = await Latest.shared.shown().state
      return state.flatMap { $0.bot($0.main)?.name } ?? previewValue
    }
  }
}
