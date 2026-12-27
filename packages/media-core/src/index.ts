/// Shared media identification: one filename parser and one rules file for
/// every Flux client. The TypeScript build serves mobile/web; the Rust crate
/// in this directory embeds the same `spec/media.json` and fixtures.
///
/// The parser is deliberately platform-neutral: callers pass a path relative
/// to the library root (or a full path on desktop) and a library kind. It does
/// not touch the filesystem, SQLite, TMDB, or any UI.

import spec from "../spec/media.json";

export type LibraryKind = "movies" | "tv" | "anime" | "auto";

export interface ParsedMediaName {
  title: string;
  year: number | null;
  season: number | null;
  episode: number | null;
  episodeEnd: number | null;
  explicitId: number | null;
  isSpecial: boolean;
  episodeTitle: string | null;
  /** True when the display title came from a folder rather than the file. */
  titleFromFolder: boolean;
}

export interface MediaRules {
  version: number;
  videoExtensions: readonly string[];
  mobileVideoExtensions: readonly string[];
  subtitleExtensions: readonly string[];
  extraFolders: readonly string[];
  categoryFolders: readonly string[];
  releaseBoundaryTokens: readonly string[];
  seasonFolderPattern: string;
  specialsFolderPattern: string;
}

export const MEDIA_RULES_VERSION = spec.version;
export const mediaRules: MediaRules = spec;

const subtitleExtensions = new Set(spec.subtitleExtensions.map((value) => value.toLowerCase()));
const extraFolders = new Set(spec.extraFolders.map((value) => value.toLowerCase()));
const categoryFolders = new Set(spec.categoryFolders.map((value) => value.toLowerCase()));
const seasonFolder = new RegExp(spec.seasonFolderPattern, "i");
const specialsFolder = new RegExp(spec.specialsFolderPattern, "i");

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const releaseBoundary = new RegExp(
  `\\b(?:${[...spec.releaseBoundaryTokens]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join("|")})\\b`,
  "i",
);

const explicitIdPattern = /[[{]tmdb(?:id)?\s*[=: -]\s*(\d+)[\]}]/i;
const parenthesizedYearPattern = /\(((?:19|20)\d{2})\)/;
const yearPattern = /(?:^|[ ._([-])((?:19|20)\d{2})(?:$|[ ._)\]-])/g;
const standardEpisodePattern =
  /(?:^|[ ._-])s(\d{1,2})[ ._-]*e(\d{1,3})(?:\s*[-–E]+\s*E?(\d{1,3}))?/i;
const xEpisodePattern = /(?:^|[ ._-])(\d{1,2})x(\d{1,3})(?:v\d+)?(?:\b|$)/i;
const animeEpisodePattern = /(?:^|[ ._-])(?:e|ep|episode)[ ._-]?(\d{1,3})(?:v\d+)?(?:\b|[ ._(\[])/i;
const dashEpisodePattern = /(?:\s-\s|_)(\d{1,3})(?:v\d+)?(?:\b|[ ._(\[])/;
const bracketEpisodePattern = /[\[(](\d{1,3})[\])]/;
const namedEpisodePattern = /(?:^|[ ._-])(?:episode|ep)[ ._-]*(\d{1,3})(?:v\d+)?\b/i;
const leadingEpisodePattern = /^(\d{1,3})(?:\s*-\s*.*)?$/;
const bareEpisodePattern = /^\d{1,3}$/;
const trailingGroupPattern = /-\s*[A-Z0-9]{2,}$/;
const parenthesizedNoisePattern =
  /\([^)]*(?:2160p|1080p|720p|480p|4k|uhd|x26[45]|hevc|web|bluray)[^)]*\)/i;
const separatorPattern = /[._]+/g;
const whitespacePattern = /\s+/g;

function lastYear(value: number): number {
  return new Date().getUTCFullYear() + value;
}

export function isVideoFile(
  name: string,
  extensions: readonly string[] = spec.videoExtensions,
): boolean {
  const extension = name.match(/\.([^.]+)$/)?.[1]?.toLowerCase();
  return extension != null && extensions.some((value) => value.toLowerCase() === extension);
}

export function isSubtitleFile(name: string): boolean {
  const extension = name.match(/\.([^.]+)$/)?.[1]?.toLowerCase();
  return extension != null && subtitleExtensions.has(extension);
}

export function isExtraFolder(name: string): boolean {
  return extraFolders.has(name.trim().toLowerCase());
}

export function isCategoryFolder(name: string): boolean {
  return categoryFolders.has(name.trim().toLowerCase());
}

export function seasonFolderInfo(name: string): { season: number; prefix: string | null } | null {
  const trimmed = name.trim();
  if (specialsFolder.test(trimmed)) return { season: 0, prefix: null };
  const match = trimmed.match(seasonFolder);
  if (!match) return null;
  return { season: Number(match[2]), prefix: match[1]?.trim() || null };
}

export function seasonNumberFromFolder(name: string): number | null {
  return seasonFolderInfo(name)?.season ?? null;
}

/** Lowercase letters and numbers only. Used for exact search comparison. */
export function matchKey(value: string): string {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/** Lowercase, punctuation to spaces, leading article removed. Used for sorting. */
export function sortTitle(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N} ]+/gu, " ")
    .replace(/^(the|a|an)\s+/i, "")
    .replace(whitespacePattern, " ")
    .trim();
}

export function extractExplicitId(value: string): number | null {
  const match = value.match(explicitIdPattern);
  return match ? Number(match[1]) : null;
}

function extractYear(value: string): number | null {
  const parenthesized = value.match(parenthesizedYearPattern);
  if (parenthesized) return boundedYear(Number(parenthesized[1]));
  const years = [...value.matchAll(yearPattern)];
  if (!years.length) return null;
  const last = years[years.length - 1]!;
  if (years.length === 1 && last.index === 0) return null;
  return boundedYear(Number(last[1]));
}

function boundedYear(year: number): number | null {
  return year >= 1900 && year <= lastYear(1) ? year : null;
}

function stem(name: string): string {
  return name.replace(/\.[^.]+$/, "");
}

function cleanStem(name: string): string {
  return stem(name)
    .replace(/^[[(][^\])]+[\])]\s*/, "")
    .replace(/\s*\[[0-9a-fA-F]{8}\]/, "");
}

function splitPath(path: string): string[] {
  return path.split(/[\\/]+/).filter(Boolean);
}

interface EpisodeMatch {
  season: number;
  episode: number;
  episodeEnd: number | null;
  index: number;
  endIndex: number;
  kind: "standard" | "x" | "anime" | "dash" | "bracket" | "namedSeason" | "leadingSeason" | "bare";
}

function matchEpisode(
  clean: string,
  kind: LibraryKind,
  hasSeasonFolder: boolean,
): EpisodeMatch | null {
  let match = clean.match(standardEpisodePattern);
  if (match) {
    return {
      season: Number(match[1]),
      episode: Number(match[2]),
      episodeEnd: match[3] ? Number(match[3]) : null,
      index: match.index ?? 0,
      endIndex: (match.index ?? 0) + match[0].length,
      kind: "standard",
    };
  }
  match = clean.match(xEpisodePattern);
  if (match) {
    return {
      season: Number(match[1]),
      episode: Number(match[2]),
      episodeEnd: null,
      index: match.index ?? 0,
      endIndex: (match.index ?? 0) + match[0].length,
      kind: "x",
    };
  }
  if (kind === "tv" || kind === "anime" || kind === "auto") {
    match = clean.match(animeEpisodePattern);
    if (match) {
      return {
        season: 1,
        episode: Number(match[1]),
        episodeEnd: null,
        index: match.index ?? 0,
        endIndex: (match.index ?? 0) + match[0].length,
        kind: "anime",
      };
    }
    match = clean.match(dashEpisodePattern);
    if (match) {
      return {
        season: 1,
        episode: Number(match[1]),
        episodeEnd: null,
        index: match.index ?? 0,
        endIndex: (match.index ?? 0) + match[0].length,
        kind: "dash",
      };
    }
    match = clean.match(bracketEpisodePattern);
    if (match) {
      return {
        season: 1,
        episode: Number(match[1]),
        episodeEnd: null,
        index: match.index ?? 0,
        endIndex: (match.index ?? 0) + match[0].length,
        kind: "bracket",
      };
    }
  }
  if (hasSeasonFolder) {
    match = clean.match(namedEpisodePattern);
    if (match) {
      return {
        season: 0,
        episode: Number(match[1]),
        episodeEnd: null,
        index: match.index ?? 0,
        endIndex: (match.index ?? 0) + match[0].length,
        kind: "namedSeason",
      };
    }
    match = clean.match(leadingEpisodePattern);
    if (match) {
      return {
        season: 0,
        episode: Number(match[1]),
        episodeEnd: null,
        index: 0,
        endIndex: match[1]!.length,
        kind: "leadingSeason",
      };
    }
  }
  if ((kind === "tv" || kind === "anime" || kind === "auto") && bareEpisodePattern.test(clean)) {
    return {
      season: 1,
      episode: Number(clean),
      episodeEnd: null,
      index: 0,
      endIndex: clean.length,
      kind: "bare",
    };
  }
  return null;
}

function truncateAtRelease(value: string): string {
  const boundary = value.search(releaseBoundary);
  return boundary >= 0 ? value.slice(0, boundary) : value;
}

function cleanTitle(raw: string, year: number | null, fallback: string): string {
  let title = truncateAtRelease(raw)
    .replace(explicitIdPattern, " ")
    .replace(parenthesizedNoisePattern, " ");
  if (year != null) title = title.replace(new RegExp(`\\(?\\b${year}\\b\\)?`, "g"), " ");
  title = title
    .replace(separatorPattern, " ")
    .replace(trailingGroupPattern, " ")
    .replace(whitespacePattern, " ")
    .replace(/^[\s\-–—[({\]}]+|[\s\-–—[({\]}]+$/g, "");
  if (!title) title = truncateAtRelease(fallback).replace(separatorPattern, " ").trim();
  return title || fallback;
}

function cleanEpisodeTitle(raw: string, year: number | null): string | null {
  let title = truncateAtRelease(raw)
    .replace(parenthesizedNoisePattern, " ")
    .replace(/[._]+/g, " ")
    .replace(whitespacePattern, " ")
    .replace(/^[\s\-–—]+|[\s\-–—]+$/g, "")
    .trim();
  if (year != null) title = title.replace(new RegExp(`\\b${year}\\b`, "g"), "").trim();
  if (!title || /^\d+$/.test(title)) return null;
  return title;
}

export function parseMediaName(
  path: string,
  kind: LibraryKind,
  rootName?: string,
): ParsedMediaName {
  const segments = splitPath(path);
  const fileName = segments.at(-1) ?? "";
  const fileStem = cleanStem(fileName);
  const explicitId = extractExplicitId(path) ?? extractExplicitId(fileStem);

  const folders = segments.slice(0, -1);
  let seasonFolderIndex = -1;
  for (let index = folders.length - 1; index >= 0; index--) {
    if (seasonNumberFromFolder(folders[index]!) != null) {
      seasonFolderIndex = index;
      break;
    }
  }
  const rootSeason = rootName ? seasonNumberFromFolder(rootName) : null;
  const seasonFromFolder =
    seasonFolderIndex >= 0 ? seasonNumberFromFolder(folders[seasonFolderIndex]!) : rootSeason;
  const episode = matchEpisode(fileStem, kind, seasonFolderIndex >= 0 || rootSeason != null);
  const isSpecial = seasonFromFolder === 0 || (episode?.season === 0 && seasonFolderIndex >= 0);

  const showKind =
    kind === "tv" ||
    kind === "anime" ||
    (kind === "auto" && (episode != null || seasonFolderIndex >= 0 || rootSeason != null));
  const seriesFolder = seasonFolderIndex > 0 ? folders[seasonFolderIndex - 1] : undefined;
  const usableSeriesFolder =
    seriesFolder && !isCategoryFolder(seriesFolder) ? seriesFolder : undefined;
  const usableRoot = rootName && !isCategoryFolder(rootName) ? rootName : undefined;
  const prefix =
    episode && episode.kind !== "namedSeason" && episode.kind !== "leadingSeason"
      ? fileStem.slice(0, episode.index)
      : fileStem;

  let raw: string;
  let titleFromFolder: boolean;
  if (showKind) {
    if (episode?.kind === "bare") {
      titleFromFolder = Boolean(usableSeriesFolder || folders.at(-1) || usableRoot);
      raw = usableSeriesFolder || folders.at(-1) || usableRoot || fileStem;
    } else if (usableSeriesFolder) {
      raw = usableSeriesFolder;
      titleFromFolder = true;
    } else if (seasonFolderIndex === 0 && usableRoot) {
      raw = usableRoot;
      titleFromFolder = true;
    } else if (prefix) {
      raw = prefix;
      titleFromFolder = false;
    } else if (folders.at(-1)) {
      raw = folders.at(-1)!;
      titleFromFolder = true;
    } else {
      raw = fileStem;
      titleFromFolder = false;
    }
  } else {
    // A season folder ("S01") never names a title; look past it to the show.
    const folder = [...folders]
      .reverse()
      .find((entry) => !isExtraFolder(entry) && seasonNumberFromFolder(entry) == null);
    const usableFolder =
      folder && !(isCategoryFolder(folder) && fileStem.length > 0) ? folder : undefined;
    // A movie library can still contain an episode-style file; keep its title
    // prefix instead of leaking "S01E01" into the card name.
    const moviePrefix =
      episode && episode.kind !== "namedSeason" && episode.kind !== "leadingSeason"
        ? fileStem.slice(0, episode.index)
        : "";
    if (usableFolder) {
      raw = usableFolder;
      titleFromFolder = true;
    } else if (moviePrefix) {
      raw = moviePrefix;
      titleFromFolder = false;
    } else {
      raw = fileStem;
      titleFromFolder = false;
    }
  }

  let year = extractYear(raw);
  if (year == null && raw !== fileStem) year = extractYear(fileStem);
  const title = cleanTitle(raw, year, fileStem);

  const season = episode
    ? (seasonFromFolder ?? episode.season ?? 1)
    : showKind
      ? (seasonFromFolder ?? 1)
      : null;

  const episodeNumber = episode?.episode ?? (showKind ? 1 : null);
  const rest =
    episode && episode.endIndex < fileStem.length ? fileStem.slice(episode.endIndex) : "";
  const episodeTitle = episode ? cleanEpisodeTitle(rest, year) : null;

  return {
    title,
    year,
    season,
    episode: episodeNumber,
    episodeEnd: episode?.episodeEnd ?? null,
    explicitId,
    isSpecial,
    episodeTitle,
    titleFromFolder,
  };
}

/** Backwards-compatible alias used by the mobile local library. */
export const parseLocalName = parseMediaName;

export * from "./language";
export * from "./subtitle";
export * from "./tmdb";
export * from "./markers";
