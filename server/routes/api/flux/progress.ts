import { and, desc, eq, lte } from "drizzle-orm";
import {
  eventHandler,
  getMethod,
  readBody,
  setResponseHeader,
  setResponseStatus,
} from "h3";
import * as v from "valibot";

import type { Db } from "@/server/db/client";
import { getDb } from "@/server/db/client";
import { fluxPlaybackProgress } from "@/server/db/schema";
import { getEnv } from "@/server/env";
import { savePlaybackProgress } from "@/server/helpers/playback-progress";
import { authenticateFluxDevice } from "@/server/helpers/flux-device";
import { fluxPlaybackProgressUpdateSchema } from "@/server/schema/flux";

async function listProgress(db: Db, userId: string) {
  const rows = await db
    .select({
      tmdbId: fluxPlaybackProgress.tmdbId,
      mediaType: fluxPlaybackProgress.mediaType,
      season: fluxPlaybackProgress.season,
      episode: fluxPlaybackProgress.episode,
      position: fluxPlaybackProgress.position,
      duration: fluxPlaybackProgress.duration,
      played: fluxPlaybackProgress.played,
      title: fluxPlaybackProgress.title,
      image: fluxPlaybackProgress.image,
      releaseDate: fluxPlaybackProgress.releaseDate,
      updatedAt: fluxPlaybackProgress.updatedAt,
    })
    .from(fluxPlaybackProgress)
    .where(eq(fluxPlaybackProgress.userId, userId))
    .orderBy(desc(fluxPlaybackProgress.updatedAt))
    .limit(200);
  return { items: rows };
}

export default eventHandler(async (event) => {
  const user = await authenticateFluxDevice(event);
  if (!user) {
    setResponseStatus(event, 401);
    return { error: "Invalid Flux device token." };
  }

  const db = getDb(getEnv());
  const method = getMethod(event);
  setResponseHeader(event, "cache-control", "no-store");

  if (method === "GET") {
    return listProgress(db, user.id);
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

  const parsed = v.safeParse(fluxPlaybackProgressUpdateSchema, body);
  if (!parsed.success) {
    setResponseStatus(event, 400);
    return { error: "Invalid playback progress update." };
  }

  const now = Date.now();
  for (const item of parsed.output.items) {
    const updatedAt = Math.min(item.updatedAt ?? now, now + 60_000);
    if (item.clear) {
      await db
        .delete(fluxPlaybackProgress)
        .where(
          and(
            eq(fluxPlaybackProgress.userId, user.id),
            eq(fluxPlaybackProgress.tmdbId, item.tmdbId),
            eq(fluxPlaybackProgress.mediaType, item.mediaType),
            lte(fluxPlaybackProgress.updatedAt, updatedAt),
          ),
        );
      continue;
    }

    await savePlaybackProgress(db, user.id, item, updatedAt);
  }

  return listProgress(db, user.id);
});
