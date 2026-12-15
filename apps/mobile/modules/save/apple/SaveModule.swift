// Saving and sharing on the iPhone what the app has downloaded from the server into its caches: a
// picture or a video into Photos, any file into a folder of Files the owner picks, and any file
// through the system's share sheet (Save Image, Save to Files, AirDrop, Messages…), several at once.
//
// Photos is asked only for leave to add to it (`.addOnly`), never to see what is in it, so the
// question the owner is asked once says no more than that (NSPhotoLibraryAddUsageDescription).
import ExpoModulesCore
import Photos
import UIKit

public class SaveModule: Module {
  public func definition() -> ModuleDefinition {
    Name("OpenKumiSave")

    // Whether this build adds videos to Photos as videos. One built before did not, so the app only offers it when this is here.
    Function("savesVideos") { true }

    // Adds each picture or video to Photos, as it is (given as file:// addresses or paths). Gives back the ones Photos would not take; fails with
    // ERR_DENIED, adding none, when the owner has not allowed it.
    AsyncFunction("saveToPhotos") { (paths: [String], promise: Promise) in
      PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
        guard status == .authorized || status == .limited else {
          promise.reject("ERR_DENIED", "OpenKumi is not allowed to add to Photos.")
          return
        }
        Task {
          var refused: [String] = []
          for path in paths {
            do {
              try await PHPhotoLibrary.shared().performChanges {
                PHAssetCreationRequest.forAsset().addResource(with: isVideo(path) ? .video : .photo, fileURL: fileURL(path), options: nil)
              }
            } catch {
              refused.append(path)
            }
          }
          promise.resolve(refused)
        }
      }
    }

    // Opens the share sheet with the files, over whatever is on screen. Resolves once it is closed,
    // with whether something was done with them.
    AsyncFunction("share") { (paths: [String], promise: Promise) in
      guard let presenter = self.appContext?.utilities?.currentViewController() else {
        promise.reject("ERR_NO_SCREEN", "There is nothing on screen to share from.")
        return
      }
      let sheet = UIActivityViewController(activityItems: paths.map(fileURL), applicationActivities: nil)
      var answered = false
      sheet.completionWithItemsHandler = { _, completed, _, _ in
        guard !answered else { return }
        answered = true
        promise.resolve(completed)
      }
      // On an iPad the sheet is a popover, which needs somewhere to come from: the foot of the screen.
      if let popover = sheet.popoverPresentationController, let view = presenter.view {
        popover.sourceView = view
        popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.maxY - 60, width: 0, height: 0)
        popover.permittedArrowDirections = []
      }
      presenter.present(sheet, animated: true)
    }.runOnQueue(.main)

    // Asks where in Files the files should go, and puts copies of them there. Resolves once the owner
    // has picked a folder or given up: whether they were saved.
    AsyncFunction("saveToFiles") { (paths: [String], promise: Promise) in
      guard let presenter = self.appContext?.utilities?.currentViewController() else {
        promise.reject("ERR_NO_SCREEN", "There is nothing on screen to save from.")
        return
      }
      let picker = UIDocumentPickerViewController(forExporting: paths.map(fileURL), asCopy: true)
      picker.delegate = PickerAnswer(promise)
      presenter.present(picker, animated: true)
    }.runOnQueue(.main)
  }
}

/// What the owner did with the folder picker: a picker holds its delegate weakly, so this one holds
/// itself until it has answered.
private final class PickerAnswer: NSObject, UIDocumentPickerDelegate {
  private var promise: Promise?
  private var held: PickerAnswer?

  init(_ promise: Promise) {
    self.promise = promise
    super.init()
    held = self
  }

  private func answer(_ saved: Bool) {
    promise?.resolve(saved)
    promise = nil
    held = nil
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { answer(true) }
  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { answer(false) }
}

/// A file on the phone, given as a file:// address (as the app's file system gives them) or as a path.
private func fileURL(_ given: String) -> URL {
  if given.hasPrefix("file://"), let url = URL(string: given) { return url }
  return URL(fileURLWithPath: given)
}

/// Whether a file is a video Photos keeps, by its name: what phones and cameras make.
private func isVideo(_ given: String) -> Bool {
  ["mp4", "m4v", "mov"].contains((given as NSString).pathExtension.lowercased())
}
