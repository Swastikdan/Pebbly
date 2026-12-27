/// One language map for every Flux client. `spec/media.json` owns the codes;
/// `@flux/media-text` re-exports these helpers for display.

import spec from "../spec/media.json";

export const languageNames: Record<string, string> = spec.languageNames;

/** `eng`, `en-US`, or `English` → a reader-friendly language name. */
export function mediaLanguageName(language: string | null | undefined): string | null {
  const raw = language?.trim();
  if (!raw) return null;
  const base = raw.toLowerCase().split(/[-_]/)[0] ?? "";
  if (Object.hasOwn(languageNames, base)) return languageNames[base]!;
  if (base === "und" || base === "mul" || base === "zxx") return null;
  // Already human-readable, e.g. "Greek" or "Brazilian Portuguese".
  return /^[a-z]{2,3}$/.test(base) ? null : raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function languageTag(value: string | null | undefined): string | undefined {
  const tag = value?.trim().toLowerCase().replaceAll("_", "-");
  if (!tag || ["und", "mul", "zxx", "unknown"].includes(tag.split("-")[0]!)) return undefined;
  return tag;
}

const byName = new Map<string, string>();
for (const [code, name] of Object.entries(languageNames)) {
  const key = name.toLowerCase();
  if (!byName.has(key)) byName.set(key, code);
}

/** Recognize both language tags and demuxers' human-readable language names. */
export function languageIdentity(value: string | null | undefined): string | undefined {
  const tag = languageTag(value);
  if (!tag) return undefined;
  const base = tag.split("-")[0]!;
  if (Object.hasOwn(languageNames, base)) return byName.get(languageNames[base]!.toLowerCase());
  return byName.get(tag) ?? (/^[a-z]{2,3}$/.test(base) ? base : tag);
}

export function findLanguageTrack<T extends { language?: string | null }>(
  tracks: readonly T[],
  ...preferences: (string | null | undefined)[]
): T | undefined {
  for (const preference of preferences) {
    const tag = languageTag(preference);
    const language = languageIdentity(preference);
    if (!tag || !language) continue;
    const track =
      tracks.find((entry) => languageTag(entry.language) === tag) ??
      tracks.find((entry) => languageIdentity(entry.language) === language);
    if (track) return track;
  }
  return undefined;
}

export const languageOptions: [string, string][] = [...byName.values()]
  .map((code): [string, string] => [code, languageNames[code]!])
  .sort((a, b) => a[1].localeCompare(b[1]));

const sidecarSuffix = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/;

/** Sidecars commonly end in .en-US.srt, .eng.forced.srt, or .hi.sdh.vtt. */
export function sidecarLanguage(filename: string): string | null {
  const stem = filename.replace(/\.[^.]+$/, "");
  const suffix = stem
    .replace(/(?:\.(?:forced|sdh|cc))+$/i, "")
    .split(".")
    .at(-1);
  const normalized = suffix?.replaceAll("_", "-").toLowerCase();
  if (!suffix || suffix === stem || !normalized || !sidecarSuffix.test(normalized)) return null;
  const tag = languageTag(normalized);
  return tag && mediaLanguageName(tag) ? tag : null;
}

/** Backwards-compatible alias used by subtitle sidecar importers. */
export const subtitleFilenameLanguage = sidecarLanguage;
