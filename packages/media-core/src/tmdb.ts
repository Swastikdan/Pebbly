/// TMDB title matching shared by the TypeScript clients. Mirrors
/// `packages/media-core/src/tmdb.rs`, which the server and macOS app use.

export interface MatchEvidence {
  id: number;
  year: number | null;
  exact: boolean;
  runtimeAgrees?: boolean | null;
}

/** Matching deliberately keeps articles and Unicode letters. */
export function matchTitle(title: string): string {
  return title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export function exactTitle(title: string, entry: Record<string, unknown>): boolean {
  const query = matchTitle(title);
  if (!query) return false;
  return ["title", "name", "original_title", "original_name"].some((field) => {
    const value = entry[field];
    return typeof value === "string" && matchTitle(value) === query;
  });
}

export function entryYear(entry: Record<string, unknown>): number | null {
  for (const field of ["release_date", "first_air_date"]) {
    const value = entry[field];
    if (typeof value !== "string") continue;
    const year = Number(value.slice(0, 4));
    if (Number.isInteger(year) && year > 0) return year;
  }
  return null;
}

/** Only accept a unique best title/year match. Where title and year tie,
 * runtime can resolve the tie if all contenders have known runtimes. */
export function chooseMatch(
  year: number | null,
  candidates: Iterable<MatchEvidence>,
): number | null {
  const exact: MatchEvidence[] = [];
  for (const candidate of candidates) {
    if (candidate.exact && candidate.id > 0) exact.push(candidate);
  }
  // If any candidate has a known year, undated results are not eligible to
  // win over a known disagreement. A search page with no dates at all still
  // works for a unique exact title.
  const hasKnownYear = year != null && exact.some((candidate) => candidate.year != null);
  const ranked: { distance: number; candidate: MatchEvidence }[] = [];
  for (const candidate of exact) {
    let distance = 0;
    if (year != null) {
      if (candidate.year != null) distance = Math.abs(year - candidate.year);
      else if (hasKnownYear) continue;
      else distance = 2;
    }
    if (distance > 2) continue;
    ranked.push({ distance, candidate });
  }
  if (!ranked.length) return null;
  const bestDistance = Math.min(...ranked.map((entry) => entry.distance));
  const best = ranked
    .filter((entry) => entry.distance === bestDistance)
    .map((entry) => entry.candidate);
  const first = best[0]!;
  if (best.every((candidate) => candidate.id === first.id)) return first.id;
  let runtimeMatch: number | null = null;
  for (const candidate of best) {
    if (candidate.runtimeAgrees == null) return null;
    if (!candidate.runtimeAgrees) continue;
    if (runtimeMatch != null && runtimeMatch !== candidate.id) return null;
    runtimeMatch = candidate.id;
  }
  return runtimeMatch;
}
