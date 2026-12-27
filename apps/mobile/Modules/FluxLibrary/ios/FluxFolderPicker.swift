internal import Foundation
internal import UIKit
internal import UniformTypeIdentifiers

final class FluxFolderPicker: NSObject, UIDocumentPickerDelegate {
  static var current: FluxFolderPicker?

  private var completion: ((String) -> Void)?

  func pick(from presenter: UIViewController, completion: @escaping (String) -> Void) {
    self.completion = completion
    let picker = UIDocumentPickerViewController(forOpeningContentTypes: [UTType.folder], asCopy: false)
    picker.delegate = self
    picker.allowsMultipleSelection = false
    presenter.present(picker, animated: true)
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    finish(urls.first?.absoluteString ?? "")
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    finish("")
  }

  private func finish(_ value: String) {
    let callback = completion
    completion = nil
    FluxFolderPicker.current = nil
    callback?(value)
  }
}
