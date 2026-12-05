import * as v from "valibot";

import { mediaTypeSchema, progressStatusSchema } from "./common";

const metadataFields = {
  title: v.optional(v.pipe(v.string(), v.maxLength(500))),
  image: v.optional(v.pipe(v.string(), v.maxLength(2048))),
  rating: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(10))),
  releaseDate: v.optional(v.pipe(v.string(), v.maxLength(32))),
  overview: v.optional(v.pipe(v.string(), v.maxLength(5000))),
};

export const fluxWatchlistItemSchema = v.object({
  tmdbId: v.pipe(v.number(), v.integer(), v.minValue(1)),
  mediaType: mediaTypeSchema,
  inWatchlist: v.boolean(),
  progressStatus: v.optional(progressStatusSchema),
  ...metadataFields,
});
export type FluxWatchlistItem = v.InferOutput<typeof fluxWatchlistItemSchema>;

export const fluxWatchlistUpdateSchema = v.object({
  items: v.pipe(v.array(fluxWatchlistItemSchema), v.maxLength(100)),
});
