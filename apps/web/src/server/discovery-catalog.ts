import * as v from "valibot";

import type { AdventureLevel } from "./schema/taste-profile";
import type {
  DiscoveryFilters,
  DiscoveryItem,
  DiscoverySeed,
} from "@/domain/discovery";
import { GENRE_LIST } from "@/constants";
import { DEFAULT_DISCOVERY_COUNT, discoveryGenreId } from "@/domain/discovery";
import { getTmdbFetch } from "@/lib/tmdb";
import {
  GenreSchema,
  KeywordResultSchema,
  SearchResultsEntitySchema,
} from "@/lib/tmdb-schemas";

type Format = DiscoverySeed["mediaType"];
type Signals = {
  preferredGenres: number[];
  dislikedGenres: number[];
  dislikedThemes?: string[];
  avoidTitles?: string[];
  adventureLevel?: AdventureLevel;
  excluded: string[];
  enabled: boolean;
};

const factsSchema = v.object({
  ...SearchResultsEntitySchema.entries,
  runtime: v.nullish(v.number()),
  genres: v.nullish(v.array(GenreSchema)),
  belongs_to_collection: v.nullish(v.object({ id: v.number() })),
  keywords: v.nullish(
    v.object({
      keywords: v.nullish(v.array(KeywordResultSchema)),
      results: v.nullish(v.array(KeywordResultSchema)),
    }),
  ),
});
const pageSchema = v.object({ results: v.array(factsSchema) });
type Facts = v.InferOutput<typeof factsSchema>;

// Keep title fragments out of the shared query helper's URL diagnostics.
async function catalog<S extends v.GenericSchema>(
  path: string,
  schema: S,
): Promise<v.InferOutput<S> | null> {
  try {
    return v.parse(schema, await getTmdbFetch()(path));
  } catch (error) {
    if (
      typeof error === "object" &&
      error &&
      "status" in error &&
      error.status === 404
    )
      return null;
    throw new Error("TMDB catalog unavailable");
  }
}

function seed(type: Format, facts: Facts): DiscoverySeed | null {
  const title = (type === "movie" ? facts.title : facts.name)?.trim();
  const date = type === "movie" ? facts.release_date : facts.first_air_date;
  if (!title || facts.adult || !Number.isSafeInteger(facts.id) || facts.id <= 0)
    return null;
  const year =
    date && /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? Number(date.slice(0, 4))
      : undefined;
  return {
    mediaType: type,
    tmdbId: facts.id,
    title,
    ...(year ? { year } : {}),
  };
}

function details(type: Format, id: number) {
  return catalog(
    `/${type}/${id}?language=en-US&append_to_response=keywords`,
    factsSchema,
  );
}

export async function getDiscoverySeed(
  mediaType: Format,
  tmdbId: number,
): Promise<DiscoverySeed | null> {
  const facts = await details(mediaType, tmdbId);
  return facts?.id === tmdbId ? seed(mediaType, facts) : null;
}

const normalize = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export async function resolveReference(
  title: string,
): Promise<DiscoverySeed[]> {
  const year = title.trim().match(/\s+\(?((?:19|20)\d{2})\)?$/);
  const query = title.slice(0, year?.index).trim();
  if (!query) return [];
  const page = await catalog(
    `/search/multi?${new URLSearchParams({ query, include_adult: "false", language: "en-US" })}`,
    pageSchema,
  );
  const matches = (page?.results ?? []).flatMap((row) => {
    if (row.media_type !== "movie" && row.media_type !== "tv") return [];
    const result = seed(row.media_type, row);
    if (!result || (year && result.year !== Number(year[1]))) return [];
    const exact = [result.title, row.original_name, row.original_title].some(
      (value) => value && normalize(value) === normalize(query),
    );
    return [{ result, exact }];
  });
  const exact = matches.filter((match) => match.exact);
  return (exact.length ? exact : matches)
    .slice(0, 5)
    .map((match) => match.result);
}

function genreId(name: string, type: Format) {
  const key = normalize(name);
  const id = GENRE_LIST.find(
    (g) => normalize(g.name) === (key === "sci fi" ? "science fiction" : key),
  )?.id;
  return id === undefined ? undefined : discoveryGenreId(id, type);
}

function constraints(type: Format, f: DiscoveryFilters) {
  if (type === "tv" && f.maxMinutes !== undefined) return null;
  const include = f.genres
    .map((g) => genreId(g, type))
    .filter((id) => id !== undefined);
  const exclude = f.excludeGenres
    .map((g) => genreId(g, type))
    .filter((id) => id !== undefined);
  if (
    (f.genres.length && !include.length) ||
    (f.allGenres && include.length !== f.genres.length) ||
    exclude.length !== f.excludeGenres.length
  )
    return null;
  const params = new URLSearchParams({
    language: "en-US",
    include_adult: "false",
  });
  const date = type === "movie" ? "primary_release_date" : "first_air_date";
  if (f.from) params.set(`${date}.gte`, `${f.from}-01-01`);
  if (f.to) params.set(`${date}.lte`, `${f.to}-12-31`);
  if (f.language) params.set("with_original_language", f.language);
  if (f.maxMinutes !== undefined)
    params.set("with_runtime.lte", String(f.maxMinutes));
  if (include.length)
    params.set("with_genres", include.join(f.allGenres ? "," : "|"));
  if (exclude.length) params.set("without_genres", exclude.join(","));
  function accepts(item: DiscoverySeed, row: Facts, verified: boolean) {
    const ids = row.genres?.map((g) => g.id) ?? row.genre_ids ?? [];
    if (
      item.year &&
      ((f.from && item.year < f.from) || (f.to && item.year > f.to))
    )
      return false;
    if (verified && !item.year) return false;
    if (
      f.language &&
      (verified || row.original_language) &&
      f.language !== row.original_language
    )
      return false;
    if (
      verified &&
      f.maxMinutes !== undefined &&
      (!row.runtime || row.runtime < 1 || row.runtime > f.maxMinutes)
    )
      return false;
    if (!ids.length) return !verified || !(include.length || exclude.length);
    if (exclude.some((id) => ids.includes(id))) return false;
    // TV combines sci-fi and fantasy in a single TMDB genre. Require
    // supporting evidence for a narrower request before calling it a match.
    if (verified && type === "tv" && ids.includes(10765)) {
      const words = descriptors(row);
      const matches = (genre: string) => {
        if (genre === "Science Fiction")
          return /sci fi|science fiction|alien|extraterrestrial|robot|android|artificial intelligence|time travel|space|galaxy|planet|dystopi|apocalyp|parallel|dimension|experiment|future|technology|cyber|mutant|superpower/.test(
            words,
          );
        if (genre === "Fantasy")
          return /fantasy|magic|witch|dragon|supernatural|myth|demon|wizard|curse|vampire|ghost|mythical|enchanted|sorcer/.test(
            words,
          );
        const id = genreId(genre, type);
        return id !== undefined && ids.includes(id);
      };
      if (
        f.genres.length &&
        !(f.allGenres ? f.genres.every(matches) : f.genres.some(matches))
      )
        return false;
    }
    return (
      !include.length ||
      (f.allGenres
        ? include.every((id) => ids.includes(id))
        : include.some((id) => ids.includes(id)))
    );
  }
  return { params, accepts };
}

const moods = [
  {
    term: /light|feel good|uplift|less sad|less bleak|cozy|funny/,
    words:
      /friendship|heartwarming|humor|laugh|hilarious|comedy|hopeful|joyful|second chance/,
    genres: [35, 10751],
  },
  {
    term: /tense|suspense|gripping/,
    words: /suspense|tension|danger|survival|race against|trapped|conspiracy/,
    genres: [53, 9648],
  },
  {
    term: /slow burn|reflective/,
    words: /slow burn|gradually|quiet|meditative|contemplative|unfolds/,
    genres: [],
  },
  {
    term: /mind bending|twist/,
    words: /time loop|parallel universe|twist|illusion|reality|time travel/,
    genres: [9648],
  },
  {
    term: /dark/,
    words: /bleak|sinister|brutal|disturbing|revenge|murder/,
    genres: [27, 80],
  },
  {
    term: /sad/,
    words: /loss|grief|tragedy|heartbreak|mourning|tragic/,
    genres: [],
  },
  {
    term: /fast paced/,
    words: /race against|chase|escape|heist|rescue/,
    genres: [28, 10759],
  },
  { term: /romantic/, words: /romance|love|romantic/, genres: [10749] },
];

type Candidate = {
  item: DiscoverySeed;
  row: Facts;
  related: Set<string>;
  accepts: NonNullable<ReturnType<typeof constraints>>["accepts"];
};
function descriptors(row: Facts) {
  const keywords = row.keywords?.keywords ?? row.keywords?.results ?? [];
  return normalize([row.overview, ...keywords.map((k) => k.name)].join(" "));
}
function themeTerms(themes: string[]) {
  return themes
    .flatMap((theme) => theme.split(/[,/&]+/))
    .map(normalize)
    .filter((term) => term.length >= 3);
}
function matchesAvoidedTitle(title: string, avoided: string[]) {
  if (!avoided.length) return false;
  const normalized = normalize(title);
  return avoided.some((entry) => {
    const term = normalize(entry);
    return (
      term.length >= 2 && (normalized === term || normalized.includes(term))
    );
  });
}
function rank(
  candidate: Candidate,
  f: DiscoveryFilters,
  positive: number[],
  negative: number[],
  dislikedThemeTerms: string[],
  adventureLevel: AdventureLevel,
) {
  const { item, row, related } = candidate;
  const ids =
    row.genres?.map((g) => g.id) ??
    row.genre_ids?.filter((id) => id !== null) ??
    [];
  const words = descriptors(row);
  const hits = f.moods.filter((m) => {
    const key = normalize(m);
    if (key === "hidden gem")
      return (
        (row.vote_count ?? 0) >= 25 &&
        (row.vote_count ?? 0) < 1500 &&
        (row.vote_average ?? 0) >= 6.5
      );
    const mapping = moods.find((entry) => entry.term.test(key));
    return (
      key &&
      (words.includes(key) ||
        mapping?.words.test(words) ||
        mapping?.genres.some((id) => ids.includes(id)))
    );
  });
  const votes = row.vote_count ?? 0;
  const baseQuality =
    ((row.vote_average ?? 0) * votes + 6 * 200) / (votes + 200) / 10;
  const adventureBias =
    adventureLevel === "familiar"
      ? Math.min(0.15, Math.log10(votes + 1) * 0.03)
      : adventureLevel === "adventurous"
        ? votes >= 25 && votes < 2000 && (row.vote_average ?? 0) >= 6.5
          ? 0.12
          : 0
        : 0;
  const quality = Math.min(1, baseQuality + adventureBias);
  const affinity =
    (related.size + hits.length) / (f.seeds.length + f.moods.length || 1);
  const themePenalty = dislikedThemeTerms.some((term) => words.includes(term))
    ? 1
    : 0;
  const preference =
    Number(ids.some((id) => positive.includes(id))) -
    Number(ids.some((id) => negative.includes(id))) -
    themePenalty;
  const requestWeight = f.seeds.length || f.moods.length ? 0.6 : 0;
  const tasteWeight =
    positive.length || negative.length || dislikedThemeTerms.length ? 0.15 : 0;
  const score =
    (requestWeight * affinity +
      0.25 * quality +
      (tasteWeight * (1 + preference)) / 2) /
    (requestWeight + 0.25 + tasteWeight);
  const requested = f.genres.find((name) => {
    const id = genreId(name, item.mediaType);
    return id !== undefined && ids.includes(id);
  });
  const genre = requested ?? GENRE_LIST.find((g) => g.id === ids[0])?.name;
  const reasons = [
    related.size ? `Related to ${[...related][0]}` : genre,
    hits.length ? `Possible ${hits[0]} match` : undefined,
    preference > 0 ? "Matches a genre you prefer" : undefined,
    row.original_language && f.language
      ? new Intl.DisplayNames(["en"], { type: "language" }).of(
          row.original_language,
        )
      : undefined,
  ].filter(Boolean);
  const result: DiscoveryItem = {
    ...item,
    genreIds: ids,
    posterPath: row.poster_path,
    rating: row.vote_average ?? 0,
    overview: row.overview ?? "",
    reason: reasons.join(" · ") || `Released in ${item.year}`,
    ...(item.mediaType === "movie" && row.runtime && row.runtime > 0
      ? { runtime: row.runtime }
      : {}),
  };
  return { result, score, collection: row.belongs_to_collection?.id };
}

function varied(pool: ReturnType<typeof rank>[], limit: number) {
  const chosen: typeof pool = [];
  while (pool.length && chosen.length < limit) {
    const adjusted = (entry: (typeof pool)[number]) =>
      entry.score -
      chosen.reduce((penalty, other) => {
        const a = entry.result,
          b = other.result;
        return (
          penalty +
          (entry.collection && entry.collection === other.collection
            ? 0.06
            : 0) +
          (a.genreIds[0] === b.genreIds[0] ? 0.015 : 0) +
          (Math.floor((a.year ?? 0) / 10) === Math.floor((b.year ?? 0) / 10)
            ? 0.01
            : 0)
        );
      }, 0);
    pool.sort((a, b) => adjusted(b) - adjusted(a));
    chosen.push(...pool.splice(0, 1));
  }
  return chosen.map((entry) => entry.result);
}

export async function discoverCatalog(
  filters: DiscoveryFilters,
  signals: Signals,
  excluded: string[],
  boost: number[],
  avoid: number[],
  count = DEFAULT_DISCOVERY_COUNT,
): Promise<DiscoveryItem[]> {
  const blocked = new Set([
    ...excluded,
    // The server may authorize a one-time completion check independently.
    ...signals.excluded,
    ...filters.seeds.map((s) => `${s.mediaType}:${s.tmdbId}`),
  ]);
  const avoidedTitles = signals.enabled ? (signals.avoidTitles ?? []) : [];
  const dislikedThemeTerms = signals.enabled
    ? themeTerms(signals.dislikedThemes ?? [])
    : [];
  const adventureLevel: AdventureLevel = signals.enabled
    ? (signals.adventureLevel ?? "balanced")
    : "balanced";
  const positive = [
    ...boost,
    ...(signals.enabled ? signals.preferredGenres : []),
  ];
  const negative = [
    ...avoid,
    ...(signals.enabled ? signals.dislikedGenres : []),
  ];
  const poolCap = Math.min(60, Math.max(40, count * 3));
  const verifyCap = Math.min(40, Math.max(12, count * 2));
  const discoverPages = count > 12 ? [1, 2, 3] : [1, 2];
  const formats: Format[] =
    filters.format === "either" ? ["movie", "tv"] : [filters.format];
  const sources = formats.flatMap((type) => {
    const rules = constraints(type, filters);
    if (!rules) return [];
    const page = async (path: string, reference?: string) => ({
      type,
      reference,
      accepts: rules.accepts,
      rows: (await catalog(path, pageSchema))?.results ?? [],
    });
    // A reference is part of the request. A broad popular page can otherwise
    // fill every remaining slot after year or runtime filtering.
    if (filters.seeds.length) {
      return filters.seeds.flatMap((reference) => {
        if (reference.mediaType === type)
          return [1, 2, 3].map((number) =>
            page(
              `/${type}/${reference.tmdbId}/recommendations?language=en-US&page=${number}`,
              reference.title,
            ),
          );
        // TMDB recommendations stay in one format. Keyword IDs work across both.
        const crossFormat = async () => {
          const facts = await details(reference.mediaType, reference.tmdbId);
          const keys =
            facts?.keywords?.keywords ?? facts?.keywords?.results ?? [];
          if (!keys.length)
            return {
              type,
              reference: undefined,
              accepts: rules.accepts,
              rows: [],
            };
          const params = new URLSearchParams(rules.params);
          params.set(
            "with_keywords",
            keys
              .slice(0, 8)
              .map((k) => k.id)
              .join("|"),
          );
          return page(`/discover/${type}?${params}`, reference.title);
        };
        return [crossFormat()];
      });
    }
    if (filters.moods.includes("hidden gem")) {
      rules.params.set("sort_by", "vote_average.desc");
      rules.params.set("vote_count.gte", "25");
      rules.params.set("vote_count.lte", "1499");
    }
    const paths = discoverPages.map((number) =>
      page(`/discover/${type}?${rules.params}&page=${number}`),
    );
    // Trending can supplement a broad request without diluting narrow searches.
    if (rules.params.size === 2)
      paths.push(page(`/trending/${type}/week?language=en-US`));
    return paths;
  });
  const pages = await Promise.all(sources);
  const pool = new Map<string, Candidate>();
  // Interleave pages so one reference or format cannot fill the entire pool.
  for (let i = 0; i < 20; i++) {
    for (const { type, reference, accepts, rows } of pages) {
      const row = rows[i];
      if (!row) continue;
      const key = `${type}:${row.id}`;
      if (blocked.has(key)) continue;
      const item = seed(type, row);
      if (
        !item ||
        matchesAvoidedTitle(item.title, avoidedTitles) ||
        !accepts(item, row, false)
      )
        continue;
      if (!pool.has(key) && pool.size < poolCap)
        pool.set(key, { item, row, related: new Set(), accepts });
      if (reference) pool.get(key)?.related.add(reference);
    }
  }
  const score = (candidate: Candidate) =>
    rank(
      candidate,
      filters,
      positive,
      negative,
      dislikedThemeTerms,
      adventureLevel,
    );
  const candidates = [...pool.values()]
    .map((candidate) => ({ candidate, score: score(candidate).score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, verifyCap);
  const verified: ReturnType<typeof rank>[] = [];
  for (let i = 0; i < candidates.length; i += 4) {
    const batch = await Promise.all(
      candidates.slice(i, i + 4).map(async ({ candidate }) => {
        const { mediaType, tmdbId } = candidate.item;
        const row = await details(mediaType, tmdbId);
        if (row?.id !== tmdbId) return null;
        const item = seed(mediaType, row);
        return item &&
          !matchesAvoidedTitle(item.title, avoidedTitles) &&
          candidate.accepts(item, row, true)
          ? score({ ...candidate, item, row })
          : null;
      }),
    );
    for (const entry of batch) if (entry) verified.push(entry);
  }
  return varied(verified, count);
}
