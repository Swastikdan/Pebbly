internal import Foundation
internal import Network
internal import NitroModules
internal import UIKit
internal import UniformTypeIdentifiers

final class HybridFluxLibrary: HybridFluxLibrarySpec {
  private static var pendingPick: (any Promise<String>)?
  private static var activeScopes: [URL] = []

  private static var document: WatchlistDocument?

  func pickWatchlist() throws -> any Promise<String> { try presentDocument(nil) }
  func saveWatchlist(json: String) throws -> any Promise<String> { try presentDocument(json) }

  private func presentDocument(_ json: String?) throws -> any Promise<String> {
    guard Self.document == nil, let presenter = Self.topViewController() else {
      throw RuntimeError("File picker unavailable")
    }
    let promise = Promise_swift__String.pending()
    let delegate = WatchlistDocument()
    let picker: UIDocumentPickerViewController
    if let json {
      let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      let file = folder.appendingPathComponent("Pebbly-watchlist.json")
      try json.write(to: file, atomically: true, encoding: .utf8)
      delegate.folder = folder
      picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
    } else {
      picker = UIDocumentPickerViewController(forOpeningContentTypes: [.json], asCopy: true)
    }
    delegate.finish = { result in
      Self.document = nil
      switch result {
      case .success(let value): promise.resolve(result: value)
      case .failure(let error): promise.reject(error: error)
      }
    }
    Self.document = delegate
    picker.delegate = delegate
    presenter.present(picker, animated: true)
    return promise
  }

  func pickFolder() throws -> any Promise<String> {
    let promise = Promise_swift__String.pending()
    if let pending = Self.pendingPick {
      pending.reject(error: RuntimeError("Another folder picker is already open."))
    }
    Self.pendingPick = promise
    let picker = FluxFolderPicker()
    FluxFolderPicker.current = picker
    guard let presenter = Self.topViewController() else {
      Self.pendingPick = nil
      FluxFolderPicker.current = nil
      promise.resolve(result: "")
      return promise
    }
    picker.pick(from: presenter) { [weak self] value in
      guard self != nil else { return }
      if let url = URL(string: value), url.isFileURL,
         url.startAccessingSecurityScopedResource(),
         !Self.activeScopes.contains(url) {
        Self.activeScopes.append(url)
      }
      Self.pendingPick?.resolve(result: value)
      Self.pendingPick = nil
    }
    return promise
  }

  func scanFolder(uri: String) throws -> any Promise<String> {
    Promise_swift__String.parallel(.global(qos: .userInitiated)) {
      Self.scan(uri: uri)
    }
  }

  func folderFingerprint(uri: String) throws -> any Promise<String> {
    Promise_swift__String.parallel(.global(qos: .userInitiated)) {
      Self.fingerprint(uri: uri)
    }
  }

  func deleteVideo(rootUri: String, fileUri: String) throws -> any Promise<String> {
    Promise_swift__String.parallel(.global(qos: .userInitiated)) {
      guard let root = URL(string: rootUri), root.isFileURL, let file = URL(string: fileUri), file.isFileURL,
            file.resolvingSymlinksInPath().path.hasPrefix(root.resolvingSymlinksInPath().path + "/"),
            Self.isVideo(file.lastPathComponent),
            try file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true else {
        throw RuntimeError("This file cannot be deleted.")
      }
      try FileManager.default.removeItem(at: file)
      return fileUri
    }
  }

  func deleteEmptyFolders(rootUri: String, relativePathsJson: String) throws -> any Promise<String> {
    Promise_swift__String.parallel(.global(qos: .userInitiated)) {
      guard let root = URL(string: rootUri), root.isFileURL else {
        throw RuntimeError("Choose a media folder again.")
      }
      let rootPath = root.resolvingSymlinksInPath().path
      guard let data = relativePathsJson.data(using: .utf8),
            let rawPaths = try? JSONSerialization.jsonObject(with: data) as? [String] else {
        return "[]"
      }
      var seen = Set<String>()
      var paths: [[String]] = []
      for raw in rawPaths where !raw.isEmpty && !raw.contains("\\") {
        let segments = raw.split(separator: "/").map(String.init)
        guard !segments.isEmpty, !segments.contains("."), !segments.contains("..") else { continue }
        let key = segments.joined(separator: "/")
        if seen.insert(key).inserted {
          paths.append(segments)
        }
      }
      paths.sort { $0.count > $1.count }
      var deleted: [String] = []
      let fm = FileManager.default
      for segments in paths {
        let folder = segments.reduce(root) { $0.appendingPathComponent($1, isDirectory: true) }
        guard let values = try? folder.resourceValues(forKeys: [.isDirectoryKey, .isSymbolicLinkKey]),
              values.isDirectory == true,
              values.isSymbolicLink != true else {
          continue
        }
        let resolved = folder.resolvingSymlinksInPath().path
        guard resolved.hasPrefix(rootPath + "/") else { continue }
        guard let entries = try? fm.contentsOfDirectory(
          at: folder,
          includingPropertiesForKeys: [.isDirectoryKey],
          options: []
        ) else {
          continue
        }
        let empty = entries.allSatisfy { entry in
          let entryValues = try? entry.resourceValues(forKeys: [.isDirectoryKey])
          return entryValues?.isDirectory != true && entry.lastPathComponent.hasPrefix(".")
        }
        guard empty else { continue }
        if (try? fm.removeItem(at: folder)) != nil {
          deleted.append(segments.joined(separator: "/"))
        }
      }
      let encoded = (try? JSONSerialization.data(withJSONObject: deleted)) ?? Data("[]".utf8)
      return String(data: encoded, encoding: .utf8) ?? "[]"
    }
  }

  func discoverServers() throws -> any Promise<String> {
    Promise_swift__String.parallel(.global()) { "[]" }
  }

  func serverCertificate(address: String) throws -> any Promise<String> {
    throw RuntimeError("Server certificate confirmation is available on Android.")
  }

  func trustServer(address: String, fingerprint: String) throws -> any Promise<String> {
    throw RuntimeError("Server certificate confirmation is available on Android.")
  }

  func requestServer(address: String, options: String) throws -> any Promise<String> {
    throw RuntimeError("The Android server transport is unavailable.")
  }

  private static let artworkCache = URLCache(
    memoryCapacity: 0, diskCapacity: 192 * 1024 * 1024, diskPath: "flux-artwork"
  )

  private static let network: NWPathMonitor = {
    let monitor = NWPathMonitor()
    monitor.start(queue: DispatchQueue(label: "flux.connectivity"))
    return monitor
  }()

  func queueDownload(key: String, url: String, token: String, name: String, filename: String, certification: String) throws -> any Promise<String> {
    throw RuntimeError("Offline downloads are available on Android.")
  }

  func listDownloads() throws -> any Promise<String> {
    throw RuntimeError("Offline downloads are available on Android.")
  }

  func pauseDownload(key: String) throws -> any Promise<String> {
    throw RuntimeError("Offline downloads are available on Android.")
  }

  func resumeDownload(key: String) throws -> any Promise<String> {
    throw RuntimeError("Offline downloads are available on Android.")
  }

  func removeDownload(key: String) throws -> any Promise<String> {
    throw RuntimeError("Offline downloads are available on Android.")
  }


  func startCast(uri: String, title: String, seconds: Double) throws -> any Promise<String> {
    throw RuntimeError("Google Cast is available on Android.")
  }

  func castStatus() throws -> any Promise<String> {
    throw RuntimeError("Google Cast is available on Android.")
  }

  func castCommand(command: String, seconds: Double) throws -> any Promise<String> {
    throw RuntimeError("Google Cast is available on Android.")
  }

  func isOnline() throws -> Bool {
    Self.network.currentPath.status == .satisfied
  }

  func requestServerArtwork(address: String, token: String) throws -> any Promise<ArrayBuffer> {
    guard let url = URL(string: address), url.scheme == "https", token.isEmpty else {
      throw RuntimeError("Invalid artwork address.")
    }
    var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 12)
    request.setValue("image/*", forHTTPHeaderField: "Accept")
    let promise = Promise_ArrayBuffer.pending()
    if let cached = Self.artworkCache.cachedResponse(for: request) {
      promise.resolve(result: try ArrayBuffer.copy(data: cached.data))
      return promise
    }
    let artworkRequest = request
    URLSession.shared.dataTask(with: artworkRequest) { data, response, error in
      do {
        if let error { throw error }
        guard let response = response as? HTTPURLResponse, (200..<300).contains(response.statusCode),
              let data, !data.isEmpty, data.count <= 12 * 1024 * 1024 else {
          throw RuntimeError("Artwork request failed.")
        }
        if response.mimeType?.hasPrefix("image/") == true {
          Self.artworkCache.storeCachedResponse(CachedURLResponse(response: response, data: data), for: artworkRequest)
        }
        promise.resolve(result: try ArrayBuffer.copy(data: data))
      } catch {
        promise.reject(error: error)
      }
    }.resume()
    return promise
  }

  func installedVersion() throws -> String {
    (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? ""
  }

  func installedBuild() throws -> Double {
    Double(Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "") ?? 0
  }

  func installUpdate(url: String, sha256: String) throws -> any Promise<String> {
    throw RuntimeError("APK updates require Android.")
  }

  func updateProgress() throws -> Double {
    -1
  }

  func haptic(style: String) throws {
    DispatchQueue.main.async {
      switch style {
      case "selection", "toggleOff":
        UISelectionFeedbackGenerator().selectionChanged()
      case "medium", "longPress", "toggleOn":
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
      case "success":
        UINotificationFeedbackGenerator().notificationOccurred(.success)
      case "error":
        UINotificationFeedbackGenerator().notificationOccurred(.error)
      default:
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
      }
    }
  }

  private static func scan(uri: String) -> String {
    guard let root = URL(string: uri), root.isFileURL else { return "{}" }
    if root.startAccessingSecurityScopedResource() && !activeScopes.contains(root) {
      activeScopes.append(root)
    }
    let keys: [URLResourceKey] = [.isDirectoryKey, .fileSizeKey, .contentModificationDateKey]
    guard let enumerator = FileManager.default.enumerator(
      at: root,
      includingPropertiesForKeys: keys,
      options: [.skipsHiddenFiles, .skipsPackageDescendants]
    ) else { return "{}" }
    let rootPath = root.standardizedFileURL.path
    var files: [[String: Any]] = []
    for case let file as URL in enumerator {
      if files.count >= 5000 { break }
      let values = try? file.resourceValues(forKeys: Set(keys))
      if values?.isDirectory == true { continue }
      let name = file.lastPathComponent
      guard isVideo(name) else { continue }
      let relative = file.standardizedFileURL.path
        .replacingOccurrences(of: rootPath, with: "")
        .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
      files.append([
        "uri": file.absoluteString,
        "name": name,
        "relativePath": relative,
        "size": values?.fileSize ?? 0,
        "modifiedAt": values?.contentModificationDate.map { Int($0.timeIntervalSince1970 * 1000) } ?? 0,
      ])
    }
    let payload: [String: Any] = [
      "name": root.lastPathComponent.isEmpty ? "Media folder" : root.lastPathComponent,
      "uri": uri,
      "files": files,
    ]
    guard let data = try? JSONSerialization.data(withJSONObject: payload, options: []),
          let text = String(data: data, encoding: .utf8) else {
      return "{}"
    }
    return text
  }

  private static func fingerprint(uri: String) -> String {
    guard let root = URL(string: uri), root.isFileURL else { return "" }
    if root.startAccessingSecurityScopedResource() && !activeScopes.contains(root) {
      activeScopes.append(root)
    }
    let keys: [URLResourceKey] = [.isDirectoryKey, .fileSizeKey, .contentModificationDateKey]
    guard let enumerator = FileManager.default.enumerator(
      at: root,
      includingPropertiesForKeys: keys,
      options: [.skipsHiddenFiles, .skipsPackageDescendants]
    ) else { return "" }
    let rootPath = root.standardizedFileURL.path
    var count = 0
    var maxModified = 0
    var sumHash: UInt32 = 0
    var xorHash: UInt32 = 0
    for case let file as URL in enumerator {
      if count >= 5000 { break }
      let values = try? file.resourceValues(forKeys: Set(keys))
      if values?.isDirectory == true { continue }
      let name = file.lastPathComponent
      guard isVideo(name) else { continue }
      let relative = file.standardizedFileURL.path
        .replacingOccurrences(of: rootPath, with: "")
        .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
      let size = values?.fileSize ?? 0
      let modified = values?.contentModificationDate.map { Int($0.timeIntervalSince1970 * 1000) } ?? 0
      let hash = fnv1a32("\(relative)\u{0}\(size)\u{0}\(modified)")
      count += 1
      sumHash = sumHash &+ hash
      xorHash ^= hash
      if modified > maxModified { maxModified = modified }
    }
    return "\(count):\(maxModified):\(String(sumHash, radix: 16)):\(String(xorHash, radix: 16))"
  }

  private static func fnv1a32(_ value: String) -> UInt32 {
    var hash: UInt32 = 0x811c9dc5
    for unit in value.utf16 {
      hash ^= UInt32(unit)
      hash = hash &* 16777619
    }
    return hash
  }

  private static func topViewController() -> UIViewController? {
    let scene = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .first { $0.activationState == .foregroundActive }
    var controller = scene?.windows.first(where: { $0.isKeyWindow })?.rootViewController
    while let presented = controller?.presentedViewController {
      controller = presented
    }
    return controller
  }

  private static func isVideo(_ name: String) -> Bool {
    let extensionName = (name as NSString).pathExtension.lowercased()
    return ["mp4", "m4v", "mov", "mkv", "webm", "avi", "ts", "m2ts", "wmv", "flv"].contains(extensionName)
  }
}


private final class WatchlistDocument: NSObject, UIDocumentPickerDelegate {
  var finish: ((Result<String, Error>) -> Void)?
  var folder: URL?
  deinit { if let folder { try? FileManager.default.removeItem(at: folder) } }
  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    finish?(.success(""))
  }
  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    if folder != nil { finish?(.success("saved")); return }
    guard let file = urls.first else { finish?(.success("")); return }
    DispatchQueue.global(qos: .userInitiated).async {
      let result = Result<String, Error> {
        let handle = try FileHandle(forReadingFrom: file)
        defer { try? handle.close() }
        let limit = 16 * 1024 * 1024
        let data = try handle.read(upToCount: limit + 1) ?? Data()
        guard data.count <= limit, let text = String(data: data, encoding: .utf8) else {
          throw RuntimeError("Select a UTF-8 JSON file up to 16 MB.")
        }
        return text
      }
      DispatchQueue.main.async { self.finish?(result) }
    }
  }
}
