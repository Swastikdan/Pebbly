import { eq } from "drizzle-orm";
import {
  eventHandler,
  getMethod,
  readBody,
  setResponseHeader,
  setResponseStatus,
} from "h3";
import * as v from "valibot";

import { getDb } from "@/server/db/client";
import { watchItems } from "@/server/db/schema";
import { getEnv } from "@/server/env";
import { authenticateFluxDevice } from "@/server/helpers/flux-device";
import { createWatchlistSnapshot } from "@/server/helpers/snapshots";
import {
  bumpWatchlistRev,
  getWatchItem,
  planMembershipRemoval,
  upsertWatchItem,
} from "@/server/helpers/watch-item";
import { recordWatchlistActivity } from "@/server/helpers/watchlist-activity";
import { fluxWatchlistUpdateSchema } from "@/server/schema/flux";

export default eventHandler(async (event) => {
  const user = await authenticateFluxDevice(event);
  if (!user) {
    setResponseStatus(event, 401);
    return { error: "Invalid Flux device token." };
  }

  const db = getDb(getEnv());
  const method = getMethod(event);

  if (method === "GET") {
    const rows = await db
      .select()
      .from(watchItems)
      .where(eq(watchItems.userId, user.id));
    setResponseHeader(event, "cache-control", "no-store");
    return { items: rows };
  }

  if (method !== "PATCH") {
    setResponseStatus(event, 405);
    return { error: "Method not allowed." };
  }

  let body: unknown;
  try {
    body = await readBody(event);
  } catch {
    setResponseStatus(event, 400);
    return { error: "Invalid JSON body." };
  }
  const parsed = v.safeParse(fluxWatchlistUpdateSchema, body);
  if (!parsed.success) {
    setResponseStatus(event, 400);
    return { error: "Invalid watchlist update." };
  }

  let changed = false;
  for (const item of parsed.output.items) {
    const before = await getWatchItem(db, user.id, {
      tmdbId: item.tmdbId,
      mediaType: item.mediaType,
    });

    if (!item.inWatchlist) {
      if (!before) continue;
      const plan = planMembershipRemoval(before, Date.now());
      if (plan.delete) {
        await db.delete(watchItems).where(eq(watchItems.id, before.id));
      } else {
        await db
          .update(watchItems)
          .set({
            inWatchlist: false,
            progressStatus: plan.nextRow.progressStatus,
            updatedAt: plan.nextRow.updatedAt,
          })
          .where(eq(watchItems.id, before.id));
      }
      await recordWatchlistActivity(
        db,
        user.id,
        item,
        before,
        plan.delete ? null : plan.nextRow,
      );
      changed = true;
      continue;
    }

    const after = await upsertWatchItem(
      db,
      user.id,
      item.tmdbId,
      item.mediaType,
      {
        inWatchlist: true,
        progressStatus:
          item.progressStatus ?? before?.progressStatus ?? "watch-later",
        ...(item.progress !== undefined
          ? { progress: item.progress }
          : item.progressStatus === "done"
            ? { progress: 100 }
            : item.progressStatus === "watch-later"
              ? { progress: 0 }
              : {}),
        ...(item.reaction !== undefined ? { reaction: item.reaction } : {}),
        title: item.title,
        image: item.image,
        rating: item.rating,
        release_date: item.releaseDate,
        overview: item.overview,
      },
      { skipRevBump: true },
    );
    await recordWatchlistActivity(db, user.id, item, before, after);
    changed = true;
  }

  if (changed) {
    await bumpWatchlistRev(db, user.id);
    await createWatchlistSnapshot(db, user.id);
  }

  const rows = await db
    .select()
    .from(watchItems)
    .where(eq(watchItems.userId, user.id));
  setResponseHeader(event, "cache-control", "no-store");
  return { items: rows };
});
