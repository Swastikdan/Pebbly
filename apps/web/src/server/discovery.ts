import * as v from "valibot";

import type { Db } from "./db/client";
import type { DiscoveryResponse } from "@/domain/discovery";
import {
  DEFAULT_DISCOVERY_COUNT,
  discoveryFiltersSchema,
  MAX_DISCOVERY_COUNT,
} from "@/domain/discovery";
import { discoverCatalog, resolveReference } from "./discovery-catalog";
import { interpretDiscovery } from "./discovery-interpret";
import { getDiscoverySignals } from "./discovery-preferences";

const genres = v.optional(
  v.pipe(
    v.array(v.pipe(v.number(), v.integer(), v.minValue(1))),
    v.maxLength(60),
  ),
);
export const discoveryRequestSchema = v.object({
  filters: discoveryFiltersSchema,
  text: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(500))),
  privateMode: v.boolean(),
  lookup: v.optional(v.boolean()),
  checkCompleted: v.optional(v.boolean()),
  excluded: v.optional(
    v.pipe(
      v.array(v.pipe(v.string(), v.regex(/^(movie|tv):[1-9]\d{0,9}$/))),
      v.maxLength(100),
    ),
  ),
  boost: genres,
  avoid: genres,
  count: v.optional(
    v.pipe(
      v.number(),
      v.integer(),
      v.minValue(1),
      v.maxValue(MAX_DISCOVERY_COUNT),
    ),
  ),
});
export type DiscoveryRequest = v.InferOutput<typeof discoveryRequestSchema>;

export async function runDiscovery(
  db: Db,
  userId: string,
  request: DiscoveryRequest,
): Promise<DiscoveryResponse> {
  if (request.lookup) {
    if (
      !request.text ||
      request.text.length > 120 ||
      /https?:|@|[<>]/i.test(request.text)
    )
      return {
        items: [],
        filters: request.filters,
        clarify: "Enter a title of up to 120 characters.",
      };
    const choices = await resolveReference(request.text);
    return {
      items: [],
      filters: request.filters,
      choices,
      lookup: true,
      clarify: choices.length
        ? "Open a title or use it as a reference."
        : "No matching title found. Try a different spelling.",
    };
  }
  const interpretation = request.text
    ? await interpretDiscovery(request.text, request.filters)
    : { filters: request.filters };
  const parsed = v.safeParse(discoveryFiltersSchema, interpretation.filters);
  if (!parsed.success)
    return {
      items: [],
      filters: request.filters,
      clarify: "Try a simpler request or edit your filters.",
    };
  const filters = parsed.output;
  const pending = { filters, items: [] };
  if (interpretation.clarify)
    return { ...pending, clarify: interpretation.clarify };
  if (interpretation.reference) {
    const choices = await resolveReference(interpretation.reference);
    if (!choices.length)
      return {
        ...pending,
        clarify: "I couldn't find that title. Try adding a release year.",
      };
    if (
      choices.every((choice) => choice.mediaType === "tv") &&
      !/\b(?:movies?|films?|either|both)\b/i.test(request.text ?? "")
    )
      filters.format = "tv";
    if (choices.length > 1)
      return { ...pending, choices, clarify: "Which title did you mean?" };
    filters.seeds = choices;
  }
  if (filters.from && filters.to && filters.from > filters.to)
    return { ...pending, clarify: "Choose an end year after the start year." };
  if (filters.format !== "movie" && filters.maxMinutes)
    return {
      ...pending,
      clarify:
        "Runtime limits work for movies. Switch to movies or remove the limit.",
    };
  if (filters.genres.some((genre) => filters.excludeGenres.includes(genre)))
    return {
      ...pending,
      clarify:
        "A genre is both included and excluded. Remove one of those conditions.",
    };
  if (interpretation.checkCompleted && !request.checkCompleted)
    return {
      ...pending,
      checkCompleted: true,
      clarify: "Allow Pebbly to check completed titles for this request?",
    };
  const signals = await getDiscoverySignals(db, userId, {
    privateMode: request.privateMode,
    checkCompleted: !!request.checkCompleted,
  });
  const items = await discoverCatalog(
    filters,
    signals,
    request.excluded ?? [],
    request.boost ?? [],
    request.avoid ?? [],
    request.count ?? DEFAULT_DISCOVERY_COUNT,
  );
  return { filters, items, pickOne: interpretation.pickOne };
}
