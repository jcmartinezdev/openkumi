// The sheet: the bots, then the channels, and under them the message box with what was shared. Kumi,
// the main assistant, is ticked from the start, so that two taps are enough. Drawn like the app's
// own message box (apps/mobile/app/chat/[id].tsx) and its list of bots.
import SwiftUI

struct Sheet: View {
  @Bindable var share: Share
  let openApp: () -> Void
  /** Whether a swipe down leaves the sheet where it is. */
  let hold: (Bool) -> Void
  @Environment(\.colorScheme) private var scheme
  @FocusState private var writing: Bool

  private var look: Look { Look(scheme) }
  private var words: Words { share.words }

  var body: some View {
    VStack(spacing: 0) {
      top
      switch share.stage {
      case .writing, .sending:
        Targets(share: share).opacity(share.stage == .sending ? 0.35 : 1).disabled(share.stage == .sending)
        // The list keeps some room, however large the text is.
        Dock(share: share, writing: $writing).dynamicTypeSize(...DynamicTypeSize.accessibility2)
      default: middle
      }
    }
    .foregroundStyle(look.text)
    .background(look.sheet.ignoresSafeArea())
    .environment(\.locale, words.locale)
    // What was typed is not lost to a swipe meant for the list or the keyboard, nor what is not iOS's to
    // send yet. The cross still closes it, and waits for that.
    .onChange(of: share.holding || (share.stage == .writing && !share.text.trimmed.isEmpty)) { _, holds in hold(holds) }
    .onChange(of: share.stage) { _, now in
      if now != .writing { writing = false }
      switch now {
      // Long enough to read, and then you are back where you were.
      case .sent: leave(after: 1.4)
      case .kept(nil): leave(after: 4)
      default: break
      }
    }
  }

  private func leave(after seconds: Double) {
    Task {
      // Said aloud, it takes longer.
      try? await Task.sleep(for: .seconds(UIAccessibility.isVoiceOverRunning ? seconds + 5 : seconds))
      share.close()
    }
  }

  private var title: String {
    switch share.stage {
    case .writing: words("Send to")
    case .sending: words("Sending to %@", share.name)
    default: ""
    }
  }

  private var top: some View {
    ZStack {
      Text(title).font(.headline).lineLimit(1).padding(.horizontal, 56).accessibilityAddTraits(.isHeader)
      HStack {
        Button { share.close() } label: {
          Image(systemName: "xmark").font(.system(size: 16, weight: .medium)).frame(width: 44, height: 44).background(look.raised, in: .circle).overlay(Circle().stroke(look.border))
        }
        .buttonStyle(.plain).accessibilityLabel(words("Close"))
        Spacer()
      }
    }
    .padding(.horizontal, 16).padding(.top, 16).padding(.bottom, 8)
  }

  // ---- the sheet with one thing to say

  @ViewBuilder private var middle: some View {
    let channel = share.channel != nil
    switch share.stage {
    case .unpaired:
      Said(look: look, title: words("Pair this phone first"), text: words("Your bots run on your computer, and this phone does not know it yet. Pair it in OpenKumi, then share this again."), buttons: buttons) { mark("desktopcomputer") }
    case .unknown:
      Said(look: look, title: words("Open OpenKumi once"), text: words("It tells this sheet which bots you have. Then share this again."), buttons: buttons) { mark("arrow.up.forward.app") }
    case .refused:
      Said(look: look, title: words("%@ no longer lets this phone in", share.whom?.computer ?? ""), text: words("Pair it again in OpenKumi, then share this again."), buttons: buttons) { mark("lock") }
    case .sent:
      Said(look: look, title: channel ? words("Posted in %@", share.name) : words("Sent to %@", share.name), ticked: true, text: channel ? "" : words("The answer will be in the chat.")) { who }
    case .kept(let reason):
      Said(
        look: look,
        title: reason == nil ? words("Not sent yet") : words("Couldn't be sent"),
        text: reason ?? words("It goes to %@ once OpenKumi is open and can reach your computer.", share.name),
        buttons: reason == nil ? nil : AnyView(Button(words("Close")) { share.close() }.buttonStyle(Wide(look: look)))
      ) { mark("clock", waits: true) }
    case .failed:
      Said(look: look, title: words("Couldn't be sent"), text: words("There may not be enough room on this iPhone."), buttons: AnyView(Button(words("Close")) { share.close() }.buttonStyle(Wide(look: look)))) { mark("externaldrive.badge.exclamationmark") }
    case .writing, .sending: EmptyView()
    }
  }

  private var buttons: AnyView {
    AnyView(VStack(spacing: 4) {
      Button(words("Open OpenKumi"), action: openApp).buttonStyle(Wide(look: look))
      Button(words("Not now")) { share.close() }.font(.body.weight(.medium)).foregroundStyle(look.muted).frame(minHeight: 50).buttonStyle(.plain)
    })
  }

  private func mark(_ symbol: String, waits: Bool = false) -> some View {
    Image(systemName: symbol).font(.system(size: 38, weight: .regular)).foregroundStyle(waits ? look.waits : look.muted)
      .frame(width: 92, height: 92).background(waits ? look.waitsTint : look.bubble, in: .circle).accessibilityHidden(true)
  }

  @ViewBuilder private var who: some View {
    if let bot = share.bot, let picture = Handed.readBot(bot.id)?.whole.flatMap(UIImage.init(data:)) {
      Image(uiImage: picture).resizable().scaledToFit().frame(width: 150, height: 150).accessibilityHidden(true)
    } else {
      mark(share.channel == nil ? "checkmark" : "number")
    }
  }
}

/** A picture, a title and a few words in the middle of the sheet. */
private struct Said<Picture: View>: View {
  let look: Look
  let title: String
  var ticked = false
  let text: String
  var buttons: AnyView?
  @ViewBuilder let picture: Picture

  var body: some View {
    ScrollView {
      VStack(spacing: 8) {
        picture.padding(.bottom, 14)
        HStack(spacing: 8) {
          Text(title).font(.title2.bold()).multilineTextAlignment(.center).accessibilityAddTraits(.isHeader)
          if ticked { Image(systemName: "checkmark").font(.title3.bold()).foregroundStyle(look.ok).accessibilityHidden(true) }
        }
        if !text.isEmpty { Text(text).font(.callout).foregroundStyle(look.muted).multilineTextAlignment(.center) }
        if let buttons { buttons.padding(.top, 20) }
      }
      .frame(maxWidth: 420).padding(.horizontal, 26).padding(.bottom, 60)
      .containerRelativeFrame(.vertical, alignment: .center) { height, _ in height }
    }
    .scrollBounceBehavior(.basedOnSize)
    .frame(maxWidth: .infinity)
    .onAppear { UIAccessibility.post(notification: .screenChanged, argument: [title, text].filter { !$0.isEmpty }.joined(separator: ". ")) }
  }
}

private struct Wide: ButtonStyle {
  let look: Look
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.font(.headline).foregroundStyle(look.onPrimary).frame(maxWidth: .infinity, minHeight: 50).background(look.primary, in: .capsule).opacity(configuration.isPressed ? 0.7 : 1)
  }
}

/** Whom it can go to. */
private struct Targets: View {
  @Bindable var share: Share
  @Environment(\.colorScheme) private var scheme

  /** Of so many bots and no more, the list is its own overview. */
  private static let few = 5

  var body: some View {
    let look = Look(scheme)
    let words = share.words
    let bots = share.whom?.bots ?? []
    let others = Array(bots.dropFirst())
    let recent = others.count > Self.few ? (share.whom?.recent ?? []).compactMap { id in others.first { $0.id == id } } : []
    let rest = others.filter { bot in !recent.contains(bot) }
    ScrollViewReader { scroll in
      ScrollView {
        LazyVStack(alignment: .leading, spacing: 0) {
          if let main = bots.first { row(main, look) }
          if !recent.isEmpty {
            heading(words("Last used"), look)
            ForEach(recent, id: \.id) { row($0, look) }
            heading(words("All bots"), look)
          }
          ForEach(rest, id: \.id) { row($0, look) }
          if let channels = share.whom?.channels, !channels.isEmpty {
            heading(words("Channels"), look)
            ForEach(channels, id: \.id) { row($0, look) }
          }
        }
        .padding(.horizontal, 10).padding(.bottom, 8)
      }
      .scrollDismissesKeyboard(.interactively)
      // A bot tapped in iOS's own row may be far down.
      .onAppear { scroll.scrollTo(share.target) }
    }
  }

  private func heading(_ text: String, _ look: Look) -> some View {
    Text(text).font(.footnote.weight(.semibold)).foregroundStyle(look.muted).padding(.leading, 8).padding(.top, 11).padding(.bottom, 4).accessibilityAddTraits(.isHeader)
  }

  private func row(_ bot: Whom.Bot, _ look: Look) -> some View {
    choice(.bot(bot.id), look) {
      Head(id: bot.id, size: 38)
      Text(bot.name).font(.body.weight(.semibold)).lineLimit(1)
    }
  }

  private func row(_ channel: Whom.Channel, _ look: Look) -> some View {
    let on = share.target == .channel(channel.id)
    return choice(.channel(channel.id), look, height: 44) {
      Image(systemName: "number").font(.system(size: 16, weight: .medium)).foregroundStyle(look.faint).frame(width: 30).accessibilityHidden(true)
      Text(channel.name).font(on ? .body.weight(.semibold) : .body).foregroundStyle(on ? look.text : look.muted).lineLimit(1)
    }
    .accessibilityLabel("#\(channel.name)")
  }

  private func choice(_ target: Share.Target, _ look: Look, height: CGFloat = 54, @ViewBuilder label: () -> some View) -> some View {
    let on = share.target == target
    return Button { share.target = target } label: {
      HStack(spacing: 13) {
        label()
        Spacer(minLength: 0)
        if on { Image(systemName: "checkmark").font(.system(size: 17, weight: .semibold)).foregroundStyle(look.accent) }
      }
      .padding(.leading, 8).padding(.trailing, 14).frame(minHeight: height)
      .background(on ? look.bubble : .clear, in: .rect(cornerRadius: 14)).contentShape(.rect)
    }
    .buttonStyle(.plain).id(target)
    .accessibilityAddTraits(on ? .isSelected : [])
  }
}

/** A bot's head, as the app drew it. */
struct Head: View {
  let id: String
  let size: CGFloat
  @State private var picture: UIImage?
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    Group {
      if let picture { Image(uiImage: picture).resizable().scaledToFit() } else { Circle().fill(Look(scheme).bubble) }
    }
    .frame(width: size, height: size)
    .accessibilityHidden(true)
    .task(id: id) { picture = Handed.readBot(id)?.head.flatMap(UIImage.init(data:)) }
  }
}

/** The message box, with what is worth knowing before it goes above it. */
private struct Dock: View {
  @Bindable var share: Share
  var writing: FocusState<Bool>.Binding
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let look = Look(scheme)
    let words = share.words
    let sending = share.stage == .sending
    VStack(alignment: .leading, spacing: 8) {
      if !sending { Note(share: share) }
      VStack(alignment: .leading, spacing: 0) {
        if !share.things.isEmpty { Tray(share: share) }
        TextField("", text: $share.text, prompt: Text(words("Add a few words, if you like")).foregroundStyle(look.faint), axis: .vertical)
          .accessibilityLabel(words("Add a few words, if you like"))
          .lineLimit(1...5).focused(writing).disabled(sending)
          .padding(.horizontal, 18).padding(.top, 13).padding(.bottom, 4)
        HStack(spacing: 10) {
          Text(sending ? words("You can close this. It carries on.") : words("To %@", share.name))
            .font(.footnote).foregroundStyle(look.muted).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading).padding(.leading, 10)
          button(look, words, sending)
        }
        .padding(.leading, 8).padding(.trailing, 8).padding(.bottom, 8).padding(.top, 2)
      }
      .background(look.raised, in: .rect(cornerRadius: 26)).overlay(RoundedRectangle(cornerRadius: 26).stroke(look.border))
      .contentShape(.rect(cornerRadius: 26))
    }
    .padding(.horizontal, 10).padding(.vertical, 8)
    .overlay(alignment: .top) { look.border.frame(height: 1) }
  }

  @ViewBuilder private func button(_ look: Look, _ words: Words, _ sending: Bool) -> some View {
    let label: String? = share.reached == false ? words("Send later") : share.tooMany ? words("Send %lld", share.picked.count) : nil
    Button { share.send() } label: {
      Group {
        if sending { ProgressView().tint(look.onPrimary).frame(width: 36, height: 36) } else if let label {
          Text(label).font(.subheadline.weight(.semibold)).padding(.horizontal, 14).padding(.vertical, 6).frame(minHeight: 36).fixedSize()
        } else {
          Image(systemName: "arrow.up").font(.system(size: 17, weight: .bold)).frame(width: 36, height: 36)
        }
      }
      .foregroundStyle(look.onPrimary).background(look.primary, in: .capsule)
      // As large as a finger, around the button as it is drawn.
      .padding(4).contentShape(.rect)
    }
    .buttonStyle(.plain).padding(-4)
    .disabled(sending || !share.ready).opacity(sending || !share.ready ? 0.35 : 1)
    .accessibilityLabel(label ?? words("Send"))
  }
}

/** What to know before it goes: that it is too much, that the computer does not answer, or that nobody starts by themselves. */
private struct Note: View {
  let share: Share
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let look = Look(scheme)
    let words = share.words
    if let large = share.tooLarge.first {
      let film = if case .video = large.look { true } else { false }
      let help = [words("A file can be up to 100 MB."), film ? words("Trim it in Photos, then share it again.") : nil, share.things.count > 1 ? words("Take it out to send the rest.") : nil].compactMap { $0 }.joined(separator: " ")
      plain(Text(film ? words("This video is too large to send.") : words("This file is too large to send.")).fontWeight(.semibold).foregroundStyle(look.bad) + Text(" \(help)"), look)
    } else if share.tooMany {
      plain(Text([words("You picked %lld. One message takes ten.", share.files.count), words("Tap one to swap it.")].joined(separator: " ")), look)
    }
    if share.reached == false {
      (Text(words("%@ cannot be reached.", share.whom?.computer ?? "")).fontWeight(.semibold) + Text(" ") + Text(words("Send it anyway: it waits on this phone, and goes once OpenKumi is open and can reach your computer.")))
        .font(.footnote).fixedSize(horizontal: false, vertical: true).padding(.horizontal, 12).padding(.vertical, 9).frame(maxWidth: .infinity, alignment: .leading).background(look.waitsTint, in: .rect(cornerRadius: 14))
    }
    if let channel = share.channel {
      let starting = share.named.filter(\.wakes).map(\.label)
      if let one = starting.first {
        plain(Text(starting.count == 1 ? words("%@ will have a look.", one) : words("They will have a look: %@", starting.joined(separator: ", "))), look)
      } else if let one = channel.named.first(where: \.wakes) {
        plain(Text(words("No bot starts by itself in a channel. Mention one, as in @%@, to have it look.", one.label)), look)
      } else {
        plain(Text(words("No bot starts by itself in a channel.")), look)
      }
    }
  }

  private func plain(_ text: Text, _ look: Look) -> some View {
    text.font(.footnote).foregroundStyle(look.muted).padding(.horizontal, 10).fixedSize(horizontal: false, vertical: true)
  }
}
