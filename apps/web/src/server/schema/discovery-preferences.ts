import * as v from "valibot";

import { mediaTypeSchema } from "./common";

const id = v.pipe(v.number(), v.safeInteger(), v.minValue(1));
const key = { mediaType: mediaTypeSchema, tmdbId: id };
const choice = v.object({
  ...key,
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(500)),
  genreIds: v.pipe(v.array(id), v.maxLength(50)),
  feedback: v.picklist(["like", "dislike", "hide"]),
});
export type DiscoveryChoice = v.InferOutput<typeof choice> & {
  updatedAt: number;
};
export const preferenceOwner = v.object({
  account: v.pipe(v.string(), v.maxLength(256)),
});
export const preferenceRead = v.object({
  ...preferenceOwner.entries,
  includeChoices: v.boolean(),
});
export const preferenceUpdate = v.object({
  ...preferenceOwner.entries,
  revision: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
  action: v.variant("type", [
    v.object({ type: v.literal("enable"), value: v.boolean() }),
    v.object({ type: v.literal("library"), value: v.boolean() }),
    v.object({ type: v.literal("remember"), choice }),
    v.object({ type: v.literal("remove"), ...key }),
    v.object({ type: v.literal("clear") }),
    v.object({ type: v.literal("reset") }),
  ]),
});
export type PreferenceUpdate = v.InferOutput<typeof preferenceUpdate>;
