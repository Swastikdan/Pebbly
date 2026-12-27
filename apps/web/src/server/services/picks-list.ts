import { and, eq } from "drizzle-orm";

import type { Db } from "../db/client";
import type { MediaType } from "@/domain/media";
import { listItems, lists } from "../db/schema";
import {
  PEBBLY_PICKS_LIST_NAME,
  PEBBLY_PICKS_LIST_TYPE,
} from "../schema/lists";

export type PicksListItem = {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  image?: string | null;
  backdrop?: string | null;
  rating?: number | null;
  release_date?: string | null;
  overview?: string | null;
};

// A legacy custom list with the reserved name must never receive system picks.
export async function preparePicksInsert(
  db: Db,
  userId: string,
  items: PicksListItem[],
) {
  const now = Date.now();
  await db
    .insert(lists)
    .values({
      id: crypto.randomUUID(),
      userId,
      name: PEBBLY_PICKS_LIST_NAME,
      listType: PEBBLY_PICKS_LIST_TYPE,
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  const pebblyList = await db
    .select()
    .from(lists)
    .where(
      and(
        eq(lists.userId, userId),
        eq(lists.name, PEBBLY_PICKS_LIST_NAME),
        eq(lists.listType, PEBBLY_PICKS_LIST_TYPE),
      ),
    )
    .limit(1);
  const listId = pebblyList[0]?.id;
  if (!listId || items.length === 0) return null;
  // Wrap the statement so this async function does not execute the thenable.
  return {
    listId,
    statement: db
      .insert(listItems)
      .values(
        items.map((item) => ({
          id: crypto.randomUUID(),
          userId,
          listId,
          tmdbId: item.tmdbId,
          mediaType: item.mediaType,
          addedAt: now,
          title: item.title,
          image: item.image ?? null,
          backdrop: item.backdrop ?? null,
          rating: item.rating ?? null,
          releaseDate: item.release_date ?? null,
          overview: item.overview ?? null,
        })),
      )
      .onConflictDoNothing(),
  };
}

export async function appendToPicksList(
  db: Db,
  userId: string,
  item: PicksListItem,
) {
  const insert = await preparePicksInsert(db, userId, [item]);
  if (insert) await insert.statement;
}
