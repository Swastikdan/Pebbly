import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/FluxLibrary'

/** Native folder picking and recursive video scanning for the local library. */
@iOS({ language: 'swift', implementation: { className: 'HybridFluxLibrary' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridFluxLibrary' } })
export declare class FluxLibrary extends HybridObject {
  public constructor()
  /** Opens the system folder picker. Resolves with an empty string when cancelled. */
  pickFolder(): Promise<string>
  pickWatchlist(): Promise<string>
  saveWatchlist(json: string): Promise<string>
  /**
   * Recursively scans a picked folder and resolves with a JSON array of
   * `{ uri, name, relativePath, size, modifiedAt }` video files.
   */
  scanFolder(uri: string): Promise<string>
  /**
   * Computes a lightweight recursive fingerprint of video files inside a picked
   * folder without allocating or returning the file list.
   */
  folderFingerprint(uri: string): Promise<string>
  deleteVideo(rootUri: string, fileUri: string): Promise<string>
  deleteEmptyFolders(rootUri: string, relativePathsJson: string): Promise<string>
  discoverServers(): Promise<string>
  serverCertificate(address: string): Promise<string>
  trustServer(address: string, fingerprint: string): Promise<string>
  requestServer(address: string, options: string): Promise<string>
  requestServerArtwork(address: string, token: string): Promise<ArrayBuffer>
  queueDownload(key: string, url: string, token: string, name: string, filename: string, certification: string): Promise<string>
  listDownloads(): Promise<string>
  pauseDownload(key: string): Promise<string>
  resumeDownload(key: string): Promise<string>
  removeDownload(key: string): Promise<string>
  startCast(uri: string, title: string, seconds: number): Promise<string>
  castStatus(): Promise<string>
  castCommand(command: string, seconds: number): Promise<string>
  isOnline(): boolean
  installedVersion(): string
  installedBuild(): number
  installUpdate(url: string, sha256: string): Promise<string>
  /** Returns the current APK download progress percentage (0-100), or -1 when unknown/idle. */
  updateProgress(): number
  /** Triggers subtle semantic haptic feedback on the host platform. */
  haptic(style: string): void
}
