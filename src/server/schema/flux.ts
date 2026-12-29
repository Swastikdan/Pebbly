import * as v from "valibot";

import {
  mediaTypeSchema,
  progressStatusSchema,
  reactionSchema,
} from "./common";
import { createCustomListArgsSchema } from "./lists";

export const fluxDeviceCodeStartSchema = v.object({
  deviceName: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(80))),
});

export const fluxDeviceTokenPollSchema = v.object({
  deviceCode: v.pipe(v.string(), v.trim(), v.minLength(16), v.maxLength(128)),
});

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
  reaction: v.optional(v.nullable(reactionSchema)),
  ...metadataFields,
});
export type FluxWatchlistItem = v.InferOutput<typeof fluxWatchlistItemSchema>;

export const fluxWatchlistUpdateSchema = v.object({
  items: v.pipe(v.array(fluxWatchlistItemSchema), v.maxLength(100)),
});

const collectionId = v.pipe(v.string(), v.minLength(1), v.maxLength(100));
const collectionName = v.pipe(
  v.string(),
  v.trim(),
  createCustomListArgsSchema.entries.name,
);
const identityFields = {
  tmdbId: fluxWatchlistItemSchema.entries.tmdbId,
  mediaType: mediaTypeSchema,
};

export const fluxCollectionChangeSchema = v.variant("op", [
  v.object({ op: v.literal("create"), id: collectionId, name: collectionName }),
  v.object({ op: v.literal("rename"), id: collectionId, name: collectionName }),
  v.object({ op: v.literal("delete"), id: collectionId }),
  v.object({
    op: v.literal("add"),
    id: collectionId,
    item: v.object({ ...identityFields, ...metadataFields }),
  }),
  v.object({
    op: v.literal("remove"),
    id: collectionId,
    item: v.object(identityFields),
  }),
  v.object({
    op: v.literal("reorder"),
    id: collectionId,
    items: v.pipe(v.array(v.object(identityFields)), v.maxLength(1000)),
  }),
]);

export const fluxPlaybackProgressItemSchema = v.object({
  ...identityFields,
  season: v.optional(v.nullable(v.pipe(v.number(), v.integer(), v.minValue(0)))),
  episode: v.optional(
    v.nullable(v.pipe(v.number(), v.integer(), v.minValue(0))),
  ),
  position: v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(604_800)),
  duration: v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(604_800)),
  played: v.optional(v.boolean()),
  clear: v.optional(v.boolean()),
  title: metadataFields.title,
  image: metadataFields.image,
  releaseDate: metadataFields.releaseDate,
  updatedAt: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
});
export type FluxPlaybackProgressItem = v.InferOutput<
  typeof fluxPlaybackProgressItemSchema
>;

export const fluxPlaybackProgressUpdateSchema = v.object({
  items: v.pipe(v.array(fluxPlaybackProgressItemSchema), v.maxLength(100)),
});
