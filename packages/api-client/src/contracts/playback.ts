/// Playback contracts: play manifests, tracks, trickplay, file facts.
import type { ItemCard } from "./catalog";

export interface AudioTrack {
  codec: string;
  channels: number;
  language: string;
  isDefault: boolean;
}

export interface PlayerAudioTrack extends AudioTrack {
  index: number;
  /** False when selecting this language requires a short one-time remux. */
  prepared?: boolean;
}

export interface OptimizationState {
  status: "none" | "queued" | "running" | "done" | "failed" | "skipped" | string;
  mode: "remux" | "transcode" | null;
  progress: number | null;
  size: number | null;
  error: string | null;
  /** FFmpeg's clock ratio while preparing (e.g. 1.4 = 1.4 s of media/second). */
  speed?: number | null;
  /** Seconds remaining, derived from progress and speed. */
  etaSeconds?: number | null;
  /** 1-based place in the preparation queue while `status` is `queued`. */
  queuePosition?: number | null;
}

export interface FileFacts {
  fileId: number;
  itemId: number | null;
  size: number;
  container: string | null;
  duration: number | null;
  width: number | null;
  height: number | null;
  videoCodec: string | null;
  videoProfile: string | null;
  fps: number | null;
  hdr: string | null;
  audio: AudioTrack[];
  subtitleCount: number;
  analysisStatus: string;
  analysisError: string | null;
  likelyPlayPath: string;
  likelyPlayReason: string;
  optimization?: OptimizationState;
}

export type PlayPath = "direct" | "remux" | "transcode" | "hls" | "unsupported";

/** A selectable playback quality. `id` is `"original"` or a tier height such as `"720"`. */
export interface QualityOption {
  id: string;
  label: string;
  height: number | null;
  /** Target video bitrate in bits per second; null for the original. */
  bitrate: number | null;
}
/** Scrub-preview state for one file. `trackUrl` is a WebVTT metadata track. */

export interface Trickplay {
  ready: boolean;
  status: "none" | "queued" | "running" | "done" | "failed" | string;
  trackUrl: string | null;
  sprites?: string[];
  interval: number;
  width: number;
  height: number;
  /** Frames per sprite sheet, and the sheet's grid, for direct thumbnails. */
  framesPerSheet?: number;
  columns?: number;
  rows?: number;
  frameCount: number | null;
  error: string | null;
}

/** The episode that follows the one currently playing. */

export interface NextEpisode {
  fileId: number;
  itemId: number;
  title: string;
  subtitle: string;
  poster: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
}

export interface Playability {
  directPlayOnly?: boolean;
  path: PlayPath;
  reason: string;
  fileId: number;
  itemId: number | null;
  /** Native (mpv) playback details. Present only for `?native=1` manifests. */
  native?: {
    /** Server-relative URL for the untouched original file. */
    streamUrl: string;
    preferredAudioLanguage: string;
  };
  /** Item to open back from the player: the series for episodes, self for movies. */
  parentItemId?: number | null;
  parentPublicId?: string | null;
  /** TMDB identity of the local title, used for online handoff. */
  tmdbId?: number | null;
  mediaType?: "movie" | "tv" | null;
  audioTracks?: PlayerAudioTrack[];
  selectedAudioIndex?: number;
  versions?: Array<{
    fileId: number;
    height: number | null;
    codec: string | null;
    hdr: string | null;
    size: number;
    label: string;
  }>;
  title?: string;
  subtitle?: string | null;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  duration?: number | null;
  nextFileId?: number | null;
  next?: NextEpisode | null;
  tracks?: SubtitleTrack[];
  chapters?: Chapter[];
  episodes?: ItemCard[];
  trickplay?: Trickplay;
  optimization?: OptimizationState;
  /** Original plus the lower tiers the server can convert to live. Empty when none apply. */
  qualities?: QualityOption[];
  /** The quality this manifest was built for. */
  selectedQuality?: string;
  watch: { position: number; duration: number | null; played: boolean } | null;
}

export type LearnedSkipKind = "intro" | "recap";
export type SkipBehaviorAction = "skip" | "watch";

export const AUTO_SKIP_THRESHOLD = 3;
export const MAX_SKIP_SCORE = 4;
export const AUTO_SKIP_COUNTDOWN_SECONDS = 4;

export interface SkipBehaviorState {
  skipCount: number;
  watchCount: number;
  autoSkip: boolean;
}

export type SkipBehaviorMap = Partial<Record<LearnedSkipKind, SkipBehaviorState>>;

export interface SkipBehaviorResponse extends SkipBehaviorState {
  seriesKey: string;
  kind: LearnedSkipKind;
}

export function applySkipBehavior(
  current: Partial<SkipBehaviorState> | null | undefined,
  action: SkipBehaviorAction,
): SkipBehaviorState {
  const rawSkip =
    typeof current?.skipCount === "number" && Number.isFinite(current.skipCount)
      ? Math.floor(current.skipCount)
      : 0;
  const rawWatch =
    typeof current?.watchCount === "number" && Number.isFinite(current.watchCount)
      ? Math.floor(current.watchCount)
      : 0;
  const skipCount = Math.max(0, Math.min(MAX_SKIP_SCORE, rawSkip));
  const watchCount = Math.max(0, rawWatch);
  const nextSkip =
    action === "skip"
      ? Math.min(MAX_SKIP_SCORE, skipCount + 1)
      : skipCount >= AUTO_SKIP_THRESHOLD
        ? Math.max(0, skipCount - 2)
        : 0;
  return {
    skipCount: nextSkip,
    watchCount: action === "watch" ? watchCount + 1 : watchCount,
    autoSkip: nextSkip >= AUTO_SKIP_THRESHOLD,
  };
}

export interface SkipSegments {
  intro: { start: number; end: number } | null;
  recap: { start: number; end: number } | null;
  outro: { start: number; end: number } | null;
  seriesKey?: string | null;
  behavior?: SkipBehaviorMap;
}

export interface SubtitleTrack {
  track: string;
  kind: "embedded" | "sidecar" | "downloaded";
  language: string | null;
  title: string;
  isDefault?: boolean;
}

/** One OpenSubtitles result returned by the server's subtitle search proxy. */
export interface SubtitleSearchResult {
  id: string;
  url: string;
  language: string;
  name: string;
}

/** A chapter marker read from the media file itself. */
export interface Chapter {
  start: number;
  end: number;
  label: string;
}

export interface BrowserCaps {
  avc: boolean;
  hevc: boolean;
  vp9: boolean;
  av1: boolean;
  aac: boolean;
  opus: boolean;
}
