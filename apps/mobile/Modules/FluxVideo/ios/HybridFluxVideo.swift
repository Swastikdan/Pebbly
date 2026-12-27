internal import AVFoundation
internal import Foundation
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridFluxVideo: HybridFluxVideoSpec {
  typealias AllowedChildrenType = Never

  let view = FluxVideoSurfaceView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private let player = AVPlayer()
  private var timeObserver: Any?
  private var endObserver: NSObjectProtocol?
  private var failureObserver: NSObjectProtocol?
  private var statusObserver: NSKeyValueObservation?
  private var playbackObserver: NSKeyValueObservation?
  private var previousIdleSetting: Bool?

  private func keepAwake(_ active: Bool) {
    if active && previousIdleSetting == nil {
      previousIdleSetting = UIApplication.shared.isIdleTimerDisabled
      UIApplication.shared.isIdleTimerDisabled = true
    } else if !active, let previousIdleSetting {
      UIApplication.shared.isIdleTimerDisabled = previousIdleSetting
      self.previousIdleSetting = nil
    }
  }

  private var lastRate = 1.0
  private var progressListeners: [UUID: any Callback<(Double, Double), Void>] = [:]
  private var endedListeners: [UUID: any Callback<(), Void>] = [:]

  override init() throws {
    try super.init()
    view.playerLayer.player = player
    playbackObserver = player.observe(\.timeControlStatus) { [weak self] _, _ in
      DispatchQueue.main.async {
        guard let self, self.playbackObserver != nil else { return }
        self.keepAwake(self.player.timeControlStatus != .paused)
      }
    }
    timeObserver = player.addPeriodicTimeObserver(
      forInterval: CMTime(seconds: 0.25, preferredTimescale: 600),
      queue: .main
    ) { [weak self] time in
      self?.reportProgress(time)
    }
  }

  func load(
    source: String, headersJson: String, startAt: Double, rate: Double, muted: Bool, paused: Bool,
    onState: any Callback<(String), Void>
  ) throws {
    clearItemObservers()
    guard let url = url(for: source) else {
      try? onState.callSync("error")
      return
    }
    let headers = (try? JSONSerialization.jsonObject(
      with: Data(headersJson.utf8)
    )) as? [String: String] ?? [:]
    let asset = headers.isEmpty
      ? AVURLAsset(url: url)
      : AVURLAsset(url: url, options: ["AVURLAssetHTTPHeaderFieldsKey": headers])
    let item = AVPlayerItem(asset: asset)
    player.replaceCurrentItem(with: item)
    statusObserver = item.observe(\.status, options: [.initial, .new]) { [weak self] item, _ in
      let status = item.status
      DispatchQueue.main.async { [weak self, weak item] in
        guard let self, let item, self.player.currentItem === item else { return }
        switch status {
        case .readyToPlay: try? onState.callSync("ready")
        case .failed: try? onState.callSync("error")
        default: break
        }
      }
    }
    failureObserver = NotificationCenter.default.addObserver(
      forName: .AVPlayerItemFailedToPlayToEndTime,
      object: item,
      queue: .main
    ) { [weak self, weak item] _ in
      guard let self, let item, self.player.currentItem === item else { return }
      try? onState.callSync("error")
    }
    player.isMuted = muted
    lastRate = max(0.25, rate)
    if startAt > 0 {
      player.seek(
        to: CMTime(seconds: startAt, preferredTimescale: 600),
        toleranceBefore: .zero,
        toleranceAfter: .zero
      )
    }
    endObserver = NotificationCenter.default.addObserver(
      forName: .AVPlayerItemDidPlayToEndTime,
      object: item,
      queue: .main
    ) { [weak self] _ in
      guard let self else { return }
      for listener in self.endedListeners.values {
        try? listener.callSync()
      }
    }
    if paused {
      player.pause()
    } else {
      player.play()
      player.rate = Float(lastRate)
    }
  }

  func play() throws {
    player.play()
    player.rate = Float(lastRate)
  }

  func pause() throws {
    player.pause()
  }

  func previewSeek(seconds: Double) throws {
    guard seconds.isFinite else { return }
    player.seek(to: CMTime(seconds: max(0, seconds), preferredTimescale: 600))
  }

  func seekTo(seconds: Double) throws {
    guard seconds.isFinite else { return }
    player.seek(
      to: CMTime(seconds: max(0, seconds), preferredTimescale: 600),
      toleranceBefore: .zero,
      toleranceAfter: .zero
    )
  }

  func setRate(rate: Double) throws {
    lastRate = max(0.25, min(4, rate))
    if player.rate > 0 {
      player.rate = Float(lastRate)
    }
  }

  func setMuted(muted: Bool) throws {
    player.isMuted = muted
  }

  func setFullscreen(landscape: Bool) throws {
    let mask: UIInterfaceOrientationMask = landscape ? .landscapeRight : .portrait
    if #available(iOS 16.0, *) {
      let scene = view.window?.windowScene ?? UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
      scene?.requestGeometryUpdate(.iOS(interfaceOrientations: mask))
    } else {
      let orientation: UIInterfaceOrientation = landscape ? .landscapeRight : .portrait
      UIDevice.current.setValue(orientation.rawValue, forKey: "orientation")
    }
  }

  func configureBackgroundPlayback(enabled: Bool, onEvent: any Callback<(String), Void>) throws {}

  func getTracks() throws -> String {
    guard let item = player.currentItem, item.status == .readyToPlay else { return "{}" }
    var tracks: [String: [[String: Any]]] = [:]
    let groups: [(String, AVMediaCharacteristic)] = [("audio", .audible), ("text", .legible)]
    for (kind, characteristic) in groups {
      guard let group = item.asset.mediaSelectionGroup(forMediaCharacteristic: characteristic) else { continue }
      let selected = item.currentMediaSelection.selectedMediaOption(in: group)
      tracks[kind] = group.options.map { option in
        let tag = option.extendedLanguageTag ?? option.locale?.identifier ?? ""
        let name = Locale(identifier: "en").localizedString(forLanguageCode: String(tag.prefix { $0 != "-" && $0 != "_" }))
        return ["label": option.displayName, "language": tag, "languageName": tag == "und" ? "" : name ?? "", "selected": option == selected]
      }
    }
    let data = try JSONSerialization.data(withJSONObject: tracks)
    return String(decoding: data, as: UTF8.self)
  }

  func selectTrack(kind: String, index: Double) throws {
    guard let item = player.currentItem, item.status == .readyToPlay,
          let group = item.asset.mediaSelectionGroup(forMediaCharacteristic: kind == "audio" ? .audible : .legible)
    else { return }
    if index < 0 && kind == "text" {
      item.select(nil, in: group)
    } else if group.options.indices.contains(Int(index)) {
      item.select(group.options[Int(index)], in: group)
    }
  }

  // AVPlayerLayer uses system caption placement. The control is Android-only.
  func setZoomEnabled(enabled: Bool) throws {}
  func setSecondarySubtitleStyle(topPercent: Double, preset: String, sizePercent: Double) throws {}
  func setSubtitlePreview(enabled: Bool) throws {}
  func setSubtitlePosition(percent: Double) throws {}
  func setSubtitleStyle(preset: String, sizePercent: Double) throws {}

  func setResizeMode(mode: String) throws {
    switch mode {
    case "cover":
      view.playerLayer.videoGravity = .resizeAspectFill
    case "fill":
      view.playerLayer.videoGravity = .resize
    default:
      view.playerLayer.videoGravity = .resizeAspect
    }
  }

  func addOnProgressListener(
    listener: any Callback<(Double, Double), Void>
  ) throws -> ListenerSubscription {
    let id = UUID()
    progressListeners[id] = listener
    let remove: any Callback<(), Void> = .native { [weak self] in
      self?.progressListeners.removeValue(forKey: id)
    }
    return ListenerSubscription(remove: remove)
  }

  func addOnEndedListener(listener: any Callback<(), Void>) throws -> ListenerSubscription {
    let id = UUID()
    endedListeners[id] = listener
    let remove: any Callback<(), Void> = .native { [weak self] in
      self?.endedListeners.removeValue(forKey: id)
    }
    return ListenerSubscription(remove: remove)
  }

  func releasePlayback() {
    playbackObserver = nil
    keepAwake(false)
    if let timeObserver {
      player.removeTimeObserver(timeObserver)
      self.timeObserver = nil
    }
    clearItemObservers()
    player.pause()
    player.replaceCurrentItem(with: nil)
    progressListeners.removeAll()
    endedListeners.removeAll()
  }

  private func clearItemObservers() {
    statusObserver?.invalidate()
    statusObserver = nil
    if let endObserver {
      NotificationCenter.default.removeObserver(endObserver)
      self.endObserver = nil
    }
    if let failureObserver {
      NotificationCenter.default.removeObserver(failureObserver)
      self.failureObserver = nil
    }
  }

  private func reportProgress(_ time: CMTime) {
    guard !progressListeners.isEmpty else { return }
    let position = time.seconds.isFinite ? max(0, time.seconds) : 0
    let itemDuration = player.currentItem?.duration.seconds ?? 0
    let duration = itemDuration.isFinite ? max(0, itemDuration) : 0
    for listener in progressListeners.values {
      try? listener.callSync(position, duration)
    }
  }

  private func url(for source: String) -> URL? {
    if source.hasPrefix("/") {
      return URL(fileURLWithPath: source)
    }
    if source.hasPrefix("asset://") {
      let name = String(source.dropFirst("asset://".count))
      return Bundle.main.url(forResource: name, withExtension: nil)
    }
    return URL(string: source)
  }
}
