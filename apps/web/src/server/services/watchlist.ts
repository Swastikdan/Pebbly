import { and, asc, eq, gt } from "drizzle-orm";
import * as v from "valibot";

import type { Db } from "../db/client";
import type { ApiResult } from "../schema/common";
import { runBatch } from "../db/client";
import { episodeProgress } from "../db/schema";
import { WRITE_RATE_LIMIT } from "../fns/rpc";
import {
  buildEpisodeSyncStatements,
  loadEpisodeRowsByKey,
} from "../helpers/episode-sync";
import { collectAllByKeyset } from "../helpers/paginate";
import { bumpWatchlistRev } from "../helpers/watch-item";
import { ok } from "../schema/common";
import { markSeasonEpisodesWatchedArgsSchema } from "../schema/watchlist";
import { operation } from "../services/operation";

export const markSeasonEpisodesWatchedOperation = /* @__PURE__ */ operation(
  markSeasonEpisodesWatchedArgsSchema,
  { mode: "require", rateLimit: WRITE_RATE_LIMIT },
  async ({ data, db, user }): Promise<ApiResult<{ ok: true }>> => {
    const now = Date.now();
    const existingByKey = await loadEpisodeRowsByKey(db, user.id, data.tmdbId);
    const statements: Parameters<typeof db.batch>[0][number][] = [];
    const uniqueEpisodes = Array.from(new Set(data.episodes));
    for (const epNum of uniqueEpisodes) {
      statements.push(
        ...buildEpisodeSyncStatements(
          db,
          user.id,
          {
            tmdbId: data.tmdbId,
            season: data.season,
            episode: epNum,
            isWatched: data.isWatched,
          },
          now,
          existingByKey,
        ),
      );
    }
    await runBatch(db, statements);
    await bumpWatchlistRev(db, user.id);

    return ok({ ok: true });
  },
);

export async function fetchEpisodeProgress(
  db: Db,
  userId: string,
  options?: { tmdbId?: number; isWatched?: boolean; paginate?: boolean },
) {
  const hasFilter =
    options?.tmdbId !== undefined || options?.isWatched !== undefined;

  if (!hasFilter && options?.paginate !== true) {
    return db
      .select()
      .from(episodeProgress)
      .where(eq(episodeProgress.userId, userId))
      .orderBy(asc(episodeProgress.id));
  }

  return collectAllByKeyset(500, (cursor) =>
    db
      .select()
      .from(episodeProgress)
      .where(
        and(
          eq(episodeProgress.userId, userId),
          options?.tmdbId !== undefined
            ? eq(episodeProgress.tmdbId, options.tmdbId)
            : undefined,
          options?.isWatched !== undefined
            ? eq(episodeProgress.isWatched, options.isWatched)
            : undefined,
          cursor ? gt(episodeProgress.id, cursor) : undefined,
        ),
      )
      .orderBy(asc(episodeProgress.id))
      .limit(500),
  );
}

export const getAllEpisodeProgressOperation = /* @__PURE__ */ operation(
  v.object({}),
  { mode: "current", guest: () => ok([]) },
  async ({
    db,
    user,
  }): Promise<ApiResult<(typeof episodeProgress.$inferSelect)[]>> => {
    const rows = await fetchEpisodeProgress(db, user.id, {
      paginate: true,
    });
    return ok(rows);
  },
);
