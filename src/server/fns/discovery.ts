import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { and, eq } from "drizzle-orm";
import * as v from "valibot";

import type { Db } from "../db/client";
import type { ApiResult } from "../schema/common";
import type { DiscoveryResponse } from "@/domain/discovery";
import { discoverySeedSchema, MAX_DISCOVERY_COUNT } from "@/domain/discovery";
import { aiRecommendations } from "../db/schema";
import { discoveryRequestSchema, runDiscovery } from "../discovery";
import { bumpAiRev, bumpListsRev } from "../helpers/watch-item";
import { parseStoredRecommendations } from "../recommendation-generation";
import { fail, ok } from "../schema/common";
import { preparePicksInsert } from "../services/picks-list";
import { authedFn, WRITE_RATE_LIMIT } from "./rpc";

const gate = { mode: "require", feature: "ai-recommendations" } as const;

type PersistItem = {
  title: string;
  year?: number;
  mediaType: "movie" | "tv";
  tmdbId: number;
  posterPath: string | null;
  rating: number;
  overview?: string;
};

async function persistPicksSet(db: Db, userId: string, items: PersistItem[]) {
  const id = crypto.randomUUID();
  const movieCount = items.filter((item) => item.mediaType === "movie").length;
  const picks = await preparePicksInsert(
    db,
    userId,
    items.map(({ year, posterPath, ...item }) => ({
      ...item,
      image: posterPath,
      release_date: year ? String(year) : null,
    })),
  );
  if (!picks) return null;
  await db.batch([
    picks.statement,
    db.insert(aiRecommendations).values({
      id,
      userId,
      createdAt: Date.now(),
      generationType: "discover",
      model: "catalog",
      verified: true,
      inputStats: {
        movieCount,
        tvCount: items.length - movieCount,
        episodesWatched: 0,
        totalItems: items.length,
      },
      recommendations: items.map(({ year, overview: _overview, ...item }) => ({
        ...item,
        releaseDate: year ? String(year) : null,
        reasoning: "",
        relevanceScore: 0,
      })),
    }),
  ]);
  await Promise.all([bumpAiRev(db, userId), bumpListsRev(db, userId)]);
  return { id, listId: picks.listId };
}

const discoverInputSchema = v.object({
  ...discoveryRequestSchema.entries,
  saveToPicks: v.optional(v.boolean()),
});

export const discover = createServerFn({ method: "POST" })
  .validator(discoverInputSchema)
  .handler(({ data }) =>
    authedFn(
      { ...gate, rateLimit: { windowMs: 60_000, max: 20, bucket: "discover" } },
      data,
      async ({ db, user }): Promise<ApiResult<DiscoveryResponse>> => {
        setResponseHeader("Cache-Control", "private, no-store");
        try {
          const { saveToPicks, ...request } = data;
          const response = await runDiscovery(db, user.id, request);
          if (saveToPicks && response.items.length > 0) {
            const saved = await persistPicksSet(db, user.id, response.items);
            if (saved) {
              return ok({ ...response, savedListId: saved.listId });
            }
          }
          return ok(response);
        } catch {
          // Never forward the request, model response or provider error to telemetry.
          return fail(
            "BAD_REQUEST",
            "Couldn't reach the catalog. Please try again.",
          );
        }
      },
    ),
  );

const savedItem = v.object({
  ...discoverySeedSchema.entries,
  posterPath: v.nullable(
    v.pipe(v.string(), v.regex(/^\/[a-zA-Z0-9_.-]{1,160}$/)),
  ),
  rating: v.pipe(v.number(), v.minValue(0), v.maxValue(10)),
});
export const saveDiscovery = createServerFn({ method: "POST" })
  .validator(
    v.pipe(
      v.array(savedItem),
      v.minLength(1),
      v.maxLength(MAX_DISCOVERY_COUNT),
    ),
  )
  .handler(({ data }) =>
    authedFn(
      { ...gate, rateLimit: WRITE_RATE_LIMIT },
      data,
      async ({ db, user }) => {
        const saved = await persistPicksSet(db, user.id, data);
        if (!saved) return fail("BAD_REQUEST", "Pebbly Picks is unavailable.");
        return ok(saved);
      },
    ),
  );

export const getSavedDiscovery = createServerFn({ method: "POST" })
  .validator(v.pipe(v.string(), v.maxLength(128)))
  .handler(({ data }) =>
    authedFn(gate, data, async ({ db, user }) => {
      setResponseHeader("Cache-Control", "private, no-store");
      const [row] = await db
        .select()
        .from(aiRecommendations)
        .where(
          and(
            eq(aiRecommendations.id, data),
            eq(aiRecommendations.userId, user.id),
          ),
        )
        .limit(1);
      return ok(
        row ? (parseStoredRecommendations(row.recommendations) ?? []) : null,
      );
    }),
  );
