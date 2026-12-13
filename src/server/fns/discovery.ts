import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { and, eq } from "drizzle-orm";
import * as v from "valibot";

import type { ApiResult } from "../schema/common";
import type { DiscoveryResponse } from "@/domain/discovery";
import { discoverySeedSchema } from "@/domain/discovery";
import { aiRecommendations } from "../db/schema";
import { discoveryRequestSchema, runDiscovery } from "../discovery";
import { bumpAiRev } from "../helpers/watch-item";
import { parseStoredRecommendations } from "../recommendation-generation";
import { fail, ok } from "../schema/common";
import { authedFn, WRITE_RATE_LIMIT } from "./rpc";

const gate = { mode: "require", feature: "ai-recommendations" } as const;
export const discover = createServerFn({ method: "POST" })
  .validator(discoveryRequestSchema)
  .handler(({ data }) =>
    authedFn(
      { ...gate, rateLimit: { windowMs: 60_000, max: 20, bucket: "discover" } },
      data,
      async ({ db, user }): Promise<ApiResult<DiscoveryResponse>> => {
        setResponseHeader("Cache-Control", "private, no-store");
        try {
          return ok(await runDiscovery(db, user.id, data));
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
  .validator(v.pipe(v.array(savedItem), v.minLength(1), v.maxLength(6)))
  .handler(({ data }) =>
    authedFn(
      { ...gate, rateLimit: WRITE_RATE_LIMIT },
      data,
      async ({ db, user }) => {
        const id = crypto.randomUUID();
        const movieCount = data.filter(
          (item) => item.mediaType === "movie",
        ).length;
        await db.insert(aiRecommendations).values({
          id,
          userId: user.id,
          createdAt: Date.now(),
          generationType: "discover",
          model: "catalog",
          verified: true,
          inputStats: {
            movieCount,
            tvCount: data.length - movieCount,
            episodesWatched: 0,
            totalItems: data.length,
          },
          recommendations: data.map(({ year, ...item }) => ({
            ...item,
            releaseDate: year ? String(year) : null,
            reasoning: "",
            relevanceScore: 0,
          })),
        });
        await bumpAiRev(db, user.id);
        return ok({ id });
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
