// Tells iOS that a bot was written to. iOS puts the people someone writes to in a row at the top of
// its share sheet, and a bot can be one of them: a tap on it opens OpenKumi's sheet with that bot
// ticked. Which ones it shows, and when, is up to iOS. Only the bot's name and head are told.
//
// Here since it needs a bot's head (Handed.swift). The app says it of a message
// (app/WidgetsModule.swift), the share sheet of what was shared (modules/share).
import Foundation
import Intents

enum Talked {
  /** What is said of one bot is kept under, to take it back together. */
  private static func group(_ id: String) -> String { "bot:\(id)" }

  static func to(_ id: String, name: String) {
    let intent = INSendMessageIntent(recipients: nil, outgoingMessageType: .outgoingMessageText, content: nil, speakableGroupName: INSpeakableString(spokenPhrase: name), conversationIdentifier: id, serviceName: nil, sender: nil, attachments: nil)
    if let head = Handed.readBot(id)?.head { intent.setImage(INImage(imageData: head), forParameterNamed: \.speakableGroupName) }
    let said = INInteraction(intent: intent, response: nil)
    said.direction = .outgoing
    said.groupIdentifier = group(id)
    said.donate(completion: nil)
  }

  /** A bot that is gone, or that its owner hid, is not offered any more. */
  static func forget(_ id: String) { INInteraction.delete(with: group(id), completion: nil) }

  /** Nor is any, once the phone has left its computer. */
  static func forgetAll() { INInteraction.deleteAll(completion: nil) }
}
