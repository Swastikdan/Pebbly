import { sql } from "drizzle-orm";

import type { Db } from "@/server/db/client";
import type { FluxPlaybackProgressItem } from "@/server/schema/flux";
import { fluxPlaybackProgress } from "@/server/db/schema";

export async function savePlaybackProgress(
  db: Db,
  userId: string,
  item: FluxPlaybackProgressItem,
  updatedAt: number,
) {
  const duration = item.duration;
  const played =
    item.played === true || (duration > 0 && item.position / duration >= 0.95);
  const position = played
    ? Math.max(item.position, duration)
    : Math.min(item.position, duration > 0 ? duration : item.position);
  const season = item.mediaType === "tv" ? (item.season ?? null) : null;
  const episode = item.mediaType === "tv" ? (item.episode ?? null) : null;

  await db
    .insert(fluxPlaybackProgress)
    .values({
      id: crypto.randomUUID(),
      userId,
      tmdbId: item.tmdbId,
      mediaType: item.mediaType,
      season,
      episode,
      position,
      duration,
      played,
      title: item.title ?? null,
      image: item.image ?? null,
      releaseDate: item.releaseDate ?? null,
      updatedAt,
    })
    .onConflictDoUpdate({
      target: [
        fluxPlaybackProgress.userId,
        fluxPlaybackProgress.tmdbId,
        fluxPlaybackProgress.mediaType,
      ],
      set: {
        season,
        episode,
        position,
        duration,
        played,
        title: sql`coalesce(excluded.title, ${fluxPlaybackProgress.title})`,
        image: sql`coalesce(excluded.image, ${fluxPlaybackProgress.image})`,
        releaseDate: sql`coalesce(excluded.release_date, ${fluxPlaybackProgress.releaseDate})`,
        updatedAt,
      },
      setWhere: sql`excluded.updated_at >= ${fluxPlaybackProgress.updatedAt}`,
    });
}
