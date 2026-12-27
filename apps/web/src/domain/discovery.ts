import * as v from "valibot";

import { MEDIA_TYPES } from "./media";

const integer = (min: number, max: number) =>
  v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));
const year = integer(1800, 2100);
const terms = v.pipe(
  v.array(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(60))),
  v.maxLength(10),
);

export const discoverySeedSchema = v.object({
  mediaType: v.picklist(MEDIA_TYPES),
  tmdbId: integer(1, 2147483647),
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(500)),
  year: v.optional(year),
});
export const discoveryFiltersSchema = v.object({
  format: v.picklist(["movie", "tv", "either"]),
  genres: terms,
  excludeGenres: terms,
  allGenres: v.boolean(),
  moods: terms,
  seeds: v.pipe(v.array(discoverySeedSchema), v.maxLength(2)),
  from: v.optional(year),
  to: v.optional(year),
  maxMinutes: v.optional(integer(1, 600)),
  language: v.optional(v.pipe(v.string(), v.regex(/^[a-z]{2}$/))),
});
export type DiscoveryFilters = v.InferOutput<typeof discoveryFiltersSchema>;
export type DiscoverySeed = v.InferOutput<typeof discoverySeedSchema>;
export type DiscoveryItem = DiscoverySeed & {
  genreIds: number[];
  posterPath: string | null;
  rating: number;
  overview: string;
  reason: string;
  runtime?: number;
};
export const emptyDiscoveryFilters: DiscoveryFilters = {
  format: "movie",
  genres: [],
  excludeGenres: [],
  allGenres: false,
  moods: [],
  seeds: [],
};
export const DISCOVERY_COUNTS = [6, 10, 15, 20] as const;
export const DEFAULT_DISCOVERY_COUNT = 6;
export const MAX_DISCOVERY_COUNT = 24;

export const discoveryKey = (item: DiscoverySeed) =>
  `${item.mediaType}:${item.tmdbId}`;
export type DiscoveryResponse = {
  filters: DiscoveryFilters;
  items: DiscoveryItem[];
  choices?: DiscoverySeed[];
  lookup?: boolean;
  clarify?: string;
  checkCompleted?: boolean;
  pickOne?: boolean;
  savedListId?: string;
};

const tvGenres = new Map([
  [28, 10759],
  [12, 10759],
  [878, 10765],
  [14, 10765],
  [10752, 10768],
]);
const shared = new Set([16, 35, 80, 99, 18, 10751, 9648, 37]);
export function discoveryGenreId(id: number, type: DiscoverySeed["mediaType"]) {
  if (!id || shared.has(id)) return id;
  const tvOnly = id >= 10759 && id <= 10768;
  return type === "tv"
    ? tvOnly
      ? id
      : tvGenres.get(id)
    : tvOnly
      ? undefined
      : id;
}
