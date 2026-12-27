import { createServerFn } from "@tanstack/react-start";
import { and, asc, desc, eq, sql } from "drizzle-orm";

import type { Db } from "../db/client";
import type { ApiResult } from "../schema/common";
import type { MediaType } from "@/domain/media";
import { captureServerEvent } from "@/lib/posthog-server";
import { runBatch } from "../db/client";
import { listItems, lists } from "../db/schema";
import { findOwnedRow } from "../helpers/owned-row";
import { bumpListsRev } from "../helpers/watch-item";
import { fail, ok } from "../schema/common";
import {
  createCustomListAndAddItemArgsSchema,
  createCustomListArgsSchema,
  deleteCustomListArgsSchema,
  reorderListItemsArgsSchema,
  toggleListItemArgsSchema,
} from "../schema/lists";
import {
  bulkUpdateListItemsOperation,
  cloneCustomListOperation,
  createCustomListInner,
  updateCustomListOperation,
} from "../services/lists";
import { authedFn, WRITE_RATE_LIMIT } from "./rpc";

/**
 * A custom list row plus the aggregated preview strip / item count used by
 * the "My Lists" UI (computed in SQL, see the query below).
 */
export type CustomListWithPreviews = typeof lists.$inferSelect & {
  previews: string[];
  itemCount: number;
};

/** Cap on how many preview images the strip shows. */
const LIST_PREVIEW_STRIP_SIZE = 4;

export const getCustomLists = createServerFn({ method: "POST" }).handler(() =>
  authedFn(
    { mode: "current", guest: () => ok([]) },
    undefined,
    async ({ db, user }): Promise<ApiResult<CustomListWithPreviews[]>> => {
      const userLists = await db
        .select()
        .from(lists)
        .where(eq(lists.userId, user.id))
        .orderBy(asc(lists.sortOrder));

      // Aggregate previews/counters in SQL instead of loading every item row:
      // a power user's lists can hold thousands of rows that only ever feed a
      // 4-image strip and a count.
      const stats = await db
        .select({
          listId: listItems.listId,
          itemCount: sql<number>`count(*)`,
          previewStrip: sql<
            string | null
          >`group_concat(coalesce(${listItems.backdrop}, ${listItems.image}), '|')`,
        })
        .from(listItems)
        .where(eq(listItems.userId, user.id))
        .groupBy(listItems.listId);

      const statsByList = new Map(stats.map((s) => [s.listId, s]));

      const listsWithPreviews = userLists.map((list) => {
        const listStats = statsByList.get(list.id);
        const previews = (listStats?.previewStrip ?? "")
          .split("|")
          .filter((img): img is string => !!img)
          .slice(0, LIST_PREVIEW_STRIP_SIZE);

        return {
          ...list,
          previews,
          itemCount: listStats?.itemCount ?? 0,
        };
      });

      return ok(listsWithPreviews);
    },
  ),
);

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

export const createCustomList = createServerFn({ method: "POST" })
  .validator(createCustomListArgsSchema)
  .handler(({ data }) =>
    authedFn(
      { mode: "require", rateLimit: WRITE_RATE_LIMIT },
      data,
      async ({ claims, db, user }) => {
        const result = await createCustomListInner(db, user.id, data);
        if (!result.ok) return result;
        await captureServerEvent(claims.sub, "custom_list_created", {
          visibility: data.visibility ?? "private",
          sort_type: data.sortType ?? "unordered",
          has_initial_item: false,
        });
        return ok(result.data);
      },
    ),
  );

export const createCustomListAndAddItem = createServerFn({ method: "POST" })
  .validator(createCustomListAndAddItemArgsSchema)
  .handler(({ data }) =>
    authedFn(
      { mode: "require", rateLimit: WRITE_RATE_LIMIT },
      data,
      async ({ claims, db, user }) => {
        const created = await createCustomListInner(
          db,
          user.id,
          {
            name: data.name,
            color: data.color,
            description: data.description,
            visibility: data.visibility,
            listType: data.listType,
            sortType: data.sortType,
          },
          // The item toggle below bumps listsRev once for the whole
          // operation, keeping the rev delta explainable to UserSync.
          { skipRevBump: true },
        );
        if (!created.ok) return created;
        const id = created.data;

        const itemResult = await toggleListItemInner(db, user.id, {
          listId: id,
          tmdbId: data.tmdbId,
          mediaType: data.mediaType,
          title: data.title,
          image: data.image,
          backdrop: data.backdrop,
          rating: data.rating,
          release_date: data.release_date,
          overview: data.overview,
        });

        if (!itemResult.ok) {
          await db.delete(lists).where(eq(lists.id, id));
          return itemResult;
        }

        await captureServerEvent(claims.sub, "custom_list_created", {
          visibility: data.visibility ?? "private",
          sort_type: data.sortType ?? "unordered",
          has_initial_item: true,
        });
        await captureServerEvent(claims.sub, "custom_list_item_changed", {
          action: "added",
          media_type: data.mediaType,
          tmdb_id: data.tmdbId,
        });
        return ok(id);
      },
    ),
  );

export const updateCustomList = createServerFn({ method: "POST" })
  .validator(updateCustomListOperation.schema)
  .handler(({ data }) =>
    authedFn(
      updateCustomListOperation.policy,
      data,
      updateCustomListOperation.run,
    ),
  );
export const deleteCustomList = createServerFn({ method: "POST" })
  .validator(deleteCustomListArgsSchema)
  .handler(({ data }) =>
    authedFn(
      { mode: "require", rateLimit: WRITE_RATE_LIMIT },
      data,
      async ({ db, user }) => {
        const list = await findOwnedRow(db, lists, user.id, data.listId);
        if (!list) return fail("NOT_FOUND", "List not found");

        await db.delete(lists).where(eq(lists.id, data.listId));
        await bumpListsRev(db, user.id);
        return ok({ ok: true });
      },
    ),
  );
export const toggleListItem = createServerFn({ method: "POST" })
  .validator(toggleListItemArgsSchema)
  .handler(({ data }) =>
    authedFn(
      { mode: "require", rateLimit: WRITE_RATE_LIMIT },
      data,
      async ({ claims, db, user }) => {
        const result = await toggleListItemInner(db, user.id, data);
        if (!result.ok) return result;
        await captureServerEvent(claims.sub, "custom_list_item_changed", {
          action: result.data ? "added" : "removed",
          media_type: data.mediaType,
          tmdb_id: data.tmdbId,
        });
        return ok(result.data);
      },
    ),
  );

export const reorderListItems = createServerFn({ method: "POST" })
  .validator(reorderListItemsArgsSchema)
  .handler(({ data }) =>
    authedFn(
      { mode: "require", rateLimit: WRITE_RATE_LIMIT },
      data,
      async ({ db, user }) => {
        const list = await findOwnedRow(db, lists, user.id, data.listId);
        if (!list) return fail("NOT_FOUND", "List not found");

        await applyItemOrder(db, data.listId, user.id, data.orderedItems);
        await bumpListsRev(db, user.id);
        return ok({ ok: true });
      },
    ),
  );

export const bulkUpdateListItems = createServerFn({ method: "POST" })
  .validator(bulkUpdateListItemsOperation.schema)
  .handler(({ data }) =>
    authedFn(
      bulkUpdateListItemsOperation.policy,
      data,
      bulkUpdateListItemsOperation.run,
    ),
  );

export const cloneCustomList = createServerFn({ method: "POST" })
  .validator(cloneCustomListOperation.schema)
  .handler(({ data }) =>
    authedFn(
      cloneCustomListOperation.policy,
      data,
      cloneCustomListOperation.run,
    ),
  );

async function toggleListItemInner(
  db: Db,
  userId: string,
  args: {
    listId: string;
    tmdbId: number;
    mediaType: MediaType;
    title?: string;
    image?: string;
    backdrop?: string;
    rating?: number;
    release_date?: string;
    overview?: string;
  },
): Promise<ApiResult<boolean>> {
  const list = await findOwnedRow(db, lists, userId, args.listId);
  if (!list) return fail("NOT_FOUND", "List not found");

  const existing = await db
    .select()
    .from(listItems)
    .where(
      and(
        eq(listItems.listId, args.listId),
        eq(listItems.tmdbId, args.tmdbId),
        eq(listItems.mediaType, args.mediaType),
      ),
    )
    .limit(1);

  if (existing.length > 0) {
    await db.delete(listItems).where(eq(listItems.id, existing[0].id));
    await bumpListsRev(db, userId);
    return ok(false);
  }

  const highestPosition = await db
    .select({ position: listItems.position })
    .from(listItems)
    .where(eq(listItems.listId, args.listId))
    .orderBy(desc(listItems.position))
    .limit(1);
  const nextPosition =
    highestPosition.length > 0 ? highestPosition[0].position + 1 : 1;

  await db.insert(listItems).values({
    id: crypto.randomUUID(),
    userId,
    listId: args.listId,
    tmdbId: args.tmdbId,
    mediaType: args.mediaType,
    position: nextPosition,
    addedAt: Date.now(),
    title: args.title,
    image: args.image,
    backdrop: args.backdrop,
    rating: args.rating,
    releaseDate: args.release_date,
    overview: args.overview,
  });
  await bumpListsRev(db, userId);
  return ok(true);
}

/**
 * D1 caps statements per batch round trip; runBatch chunks any statement
 * list so arbitrarily large writes stay within limits.
 */
async function applyItemOrder(
  db: Db,
  listId: string,
  userId: string,
  orderedItems: Array<{ tmdbId: number; mediaType: MediaType }>,
): Promise<void> {
  if (orderedItems.length === 0) return;
  // One UPDATE per item inside db.batch keeps per-statement bound params at
  // ~5 (D1 caps at 100); the chunk only limits statements per round trip.
  const statements = orderedItems.map((entry, index) =>
    db
      .update(listItems)
      .set({ position: index + 1 })
      .where(
        and(
          eq(listItems.listId, listId),
          eq(listItems.userId, userId),
          eq(listItems.tmdbId, entry.tmdbId),
          eq(listItems.mediaType, entry.mediaType),
        ),
      ),
  );
  await runBatch(db, statements);
}
