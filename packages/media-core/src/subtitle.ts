/// Normalized OpenSubtitles results. The Stremio addon is the same upstream
/// for the server proxy, macOS panel and mobile sheet, so URL validation,
/// name fallbacks, deduplication, language filtering and limits live here.

export interface SubtitleSearchResult {
  id: string;
  url: string;
  language: string;
  name: string;
}

export const DEFAULT_SUBTITLE_LIMIT = 60;

const stremioUrl = /^https:\/\/subs\d*\.strem\.io\//i;

export function subtitleUrlOk(url: string): boolean {
  return stremioUrl.test(url);
}

function baseLanguage(language: string): string {
  return language.trim().toLowerCase().split(/[-_]/)[0] ?? "";
}

export function parseSubtitleResults(
  payload: unknown,
  options: { language?: string | null; limit?: number } = {},
): SubtitleSearchResult[] {
  const list = (payload as { subtitles?: unknown })?.subtitles;
  if (!Array.isArray(list)) throw new Error("Unexpected response from OpenSubtitles.");
  const wanted = options.language ? baseLanguage(options.language) : "";
  const limit =
    options.limit === 0 ? Number.POSITIVE_INFINITY : (options.limit ?? DEFAULT_SUBTITLE_LIMIT);
  const seen = new Set<string>();
  const results: SubtitleSearchResult[] = [];
  for (const entry of list) {
    if (
      typeof entry?.id !== "string" ||
      typeof entry.url !== "string" ||
      typeof entry.lang !== "string"
    )
      continue;
    if (!subtitleUrlOk(entry.url)) continue;
    if (wanted && !entry.lang.toLowerCase().startsWith(wanted)) continue;
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    const name =
      ["subtitleFileName", "SubFileName", "name", "title"]
        .map((key) => entry[key])
        .find((value): value is string => typeof value === "string" && value.trim().length > 0)
        ?.trim() ?? `Subtitle ${entry.id}`;
    results.push({ id: entry.id, url: entry.url, language: entry.lang, name });
    if (results.length >= limit) break;
  }
  return results;
}
