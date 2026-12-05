import type { H3Event } from "h3";
import { eq } from "drizzle-orm";
import {
  eventHandler,
  getHeader,
  getMethod,
  readBody,
  setResponseHeader,
  setResponseStatus,
} from "h3";
import * as v from "valibot";

import { getDb } from "@/server/db/client";
import { fluxDeviceTokens, users, watchItems } from "@/server/db/schema";
import { getEnv } from "@/server/env";
import { hashFluxToken, isFluxToken } from "@/server/helpers/flux-token";
import { createWatchlistSnapshot } from "@/server/helpers/snapshots";
import {
  bumpWatchlistRev,
  getWatchItem,
  planMembershipRemoval,
  upsertWatchItem,
} from "@/server/helpers/watch-item";
import { recordWatchlistActivity } from "@/server/helpers/watchlist-activity";
import { fluxWatchlistUpdateSchema } from "@/server/schema/flux";

async function authenticate(event: H3Event) {
  const header = getHeader(event, "authorization");
  if (!header?.toLowerCase().startsWith("bearer ")) return null;
  const token = header.slice(7).trim();
  if (!isFluxToken(token)) return null;

  const db = getDb(getEnv());
  const rows = await db
    .select({ tokenId: fluxDeviceTokens.id, user: users })
    .from(fluxDeviceTokens)
    .innerJoin(users, eq(fluxDeviceTokens.userId, users.id))
    .where(eq(fluxDeviceTokens.tokenHash, await hashFluxToken(token)))
    .limit(1);
  const match = rows[0];
  if (!match || match.user.isBanned === true) return null;

  await db
    .update(fluxDeviceTokens)
    .set({ lastUsedAt: Date.now() })
    .where(eq(fluxDeviceTokens.id, match.tokenId));
  return match.user;
}

export default eventHandler(async (event) => {
  const user = await authenticate(event);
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
