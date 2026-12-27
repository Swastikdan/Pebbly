import { and, desc, eq } from "drizzle-orm";
import * as v from "valibot";

import type { ApiResult } from "../schema/common";
import { aiRecommendations } from "../db/schema";
import { WRITE_RATE_LIMIT } from "../fns/rpc";
import { bumpAiRev } from "../helpers/watch-item";
import { parseStoredRecommendations } from "../recommendation-generation";
import { fail, ok } from "../schema/common";
import { deleteRecommendationArgsSchema } from "../schema/recommendations";
import { operation } from "../services/operation";

export const getRecommendationHistoryOperation = /* @__PURE__ */ operation(
  v.object({}),
  {
    mode: "require",
    guest: () => ok([]),
    feature: "ai-recommendations",
    featureDenied: "guest",
  },
  async ({
    db,
    user,
  }): Promise<ApiResult<(typeof aiRecommendations.$inferSelect)[]>> => {
    const rows = await db
      .select()
      .from(aiRecommendations)
      .where(eq(aiRecommendations.userId, user.id))
      .orderBy(desc(aiRecommendations.createdAt))
      .limit(20);

    return ok(
      rows.map((row) => ({
        ...row,
        recommendations: parseStoredRecommendations(row.recommendations) ?? [],
      })),
    );
  },
);

export const deleteRecommendationOperation = /* @__PURE__ */ operation(
  deleteRecommendationArgsSchema,
  { mode: "require", rateLimit: WRITE_RATE_LIMIT },
  async ({ data, db, user }): Promise<ApiResult<{ ok: true }>> => {
    const entry = await db
      .select()
      .from(aiRecommendations)
      .where(
        and(
          eq(aiRecommendations.id, data.id),
          eq(aiRecommendations.userId, user.id),
        ),
      )
      .limit(1);
    if (entry.length === 0) return fail("NOT_FOUND", "Not found");

    await db
      .delete(aiRecommendations)
      .where(
        and(
          eq(aiRecommendations.id, data.id),
          eq(aiRecommendations.userId, user.id),
        ),
      );
    await bumpAiRev(db, user.id);
    return ok({ ok: true });
  },
);
