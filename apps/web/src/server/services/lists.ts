import { and, asc, desc, eq, inArray } from "drizzle-orm";

import type { Db } from "../db/client";
import type { ApiResult } from "../schema/common";
import type { ListType, ListVisibility } from "../schema/lists";
import { chunkedQuery, runBatch } from "../db/client";
import { listItems, lists } from "../db/schema";
import { WRITE_RATE_LIMIT } from "../fns/rpc";
import { findOwnedRow } from "../helpers/owned-row";
import { createWatchlistSnapshot } from "../helpers/snapshots";
import {
  bumpListsRev,
  bumpWatchlistRev,
  getWatchItem,
  upsertWatchItem,
} from "../helpers/watch-item";
import { recordWatchlistActivity } from "../helpers/watchlist-activity";
import { fail, ok } from "../schema/common";
import { bulkListItemsArgsSchema } from "../schema/library";
import {
  cloneCustomListArgsSchema,
  updateCustomListArgsSchema,
} from "../schema/lists";
import { operation } from "../services/operation";

export const updateCustomListOperation = /* @__PURE__ */ operation(
  updateCustomListArgsSchema,
  { mode: "require", rateLimit: WRITE_RATE_LIMIT },
  async ({ data, db, user }) => {
    const existing = await findOwnedRow(db, lists, user.id, data.listId);
    if (!existing) return fail("NOT_FOUND", "List not found");
    if (
      existing.listType === "pebbly-picks" ||
      data.listType === "pebbly-picks"
    )
      return fail("FORBIDDEN", "Pebbly Picks is read-only.");

    if (data.name !== undefined && data.name !== existing.name) {
      const dup = await db
        .select({ id: lists.id })
        .from(lists)
        .where(and(eq(lists.userId, user.id), eq(lists.name, data.name)))
        .limit(1);
      if (dup.length > 0)
        return fail("CONFLICT", "A list with this name already exists");
    }

    await db
      .update(lists)
      .set({
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.color !== undefined ? { color: data.color } : {}),
        ...(data.description !== undefined
          ? { description: data.description }
          : {}),
        ...(data.visibility !== undefined
          ? { visibility: data.visibility }
          : {}),
        ...(data.listType !== undefined ? { listType: data.listType } : {}),
        ...(data.sortType !== undefined ? { sortType: data.sortType } : {}),
        updatedAt: Date.now(),
      })
      .where(eq(lists.id, existing.id));

    await bumpListsRev(db, user.id);
    return ok({ ok: true });
  },
);

export const bulkUpdateListItemsOperation = /* @__PURE__ */ operation(
  bulkListItemsArgsSchema,
  { mode: "require", rateLimit: WRITE_RATE_LIMIT },
  async ({ data, db, user }): Promise<ApiResult<{ affected: number }>> => {
    const list = await findOwnedRow(db, lists, user.id, data.listId);
    if (!list) return fail("NOT_FOUND", "List not found");
    if (list.listType === "pebbly-picks")
      return fail("FORBIDDEN", "Pebbly Picks is read-only.");
    if (data.items.length === 0) return ok({ affected: 0 });

    if (data.action === "move" && !data.targetListId) {
      return fail("BAD_REQUEST", "A target list is required");
    }
    if (data.action === "status" && !data.progressStatus) {
      return fail("BAD_REQUEST", "A progress status is required");
    }

    const requestedKeys = new Set(
      data.items.map((item) => `${item.mediaType}:${item.tmdbId}`),
    );
    const sourceItems = (
      await db
        .select()
        .from(listItems)
        .where(eq(listItems.listId, data.listId))
        // Preserve the source list's displayed order so a move into
        // another list assigns target positions in that same order.
        .orderBy(asc(listItems.position), asc(listItems.addedAt))
    ).filter((item) => requestedKeys.has(`${item.mediaType}:${item.tmdbId}`));

    if (data.action === "status") {
      for (const item of sourceItems) {
        const before = await getWatchItem(db, user.id, {
          tmdbId: item.tmdbId,
          mediaType: item.mediaType,
        });
        const after = await upsertWatchItem(
          db,
          user.id,
          item.tmdbId,
          item.mediaType,
          {
            inWatchlist: true,
            progressStatus: data.progressStatus,
            ...(data.progressStatus === "done"
              ? { progress: 100 }
              : data.progressStatus === "watch-later"
                ? { progress: 0 }
                : {}),
            title: item.title,
            image: item.image,
            rating: item.rating,
            release_date: item.releaseDate,
            overview: item.overview,
          },
          { skipRevBump: true },
        );
        await recordWatchlistActivity(
          db,
          user.id,
          { tmdbId: item.tmdbId, mediaType: item.mediaType },
          before,
          after ?? null,
        );
      }
      await createWatchlistSnapshot(db, user.id);
      await bumpListsRev(db, user.id);
      await bumpWatchlistRev(db, user.id);
      return ok({ affected: sourceItems.length });
    }

    if (data.action === "move" && data.targetListId) {
      const targetListId = data.targetListId;
      if (targetListId === data.listId) return ok({ affected: 0 });
      const target = await findOwnedRow(db, lists, user.id, targetListId);
      if (!target || target.listType === "pebbly-picks")
        return fail("NOT_FOUND", "Target list not found");
      const targetItems = await chunkedQuery(
        [...new Set(sourceItems.map((item) => item.tmdbId))],
        (chunk) =>
          db
            .select({
              tmdbId: listItems.tmdbId,
              mediaType: listItems.mediaType,
            })
            .from(listItems)
            .where(
              and(
                eq(listItems.listId, targetListId),
                inArray(listItems.tmdbId, chunk),
              ),
            ),
        80,
      );
      const targetKeys = new Set(
        targetItems.map((item) => `${item.mediaType}:${item.tmdbId}`),
      );
      const highest = await db
        .select({ position: listItems.position })
        .from(listItems)
        .where(eq(listItems.listId, targetListId))
        .orderBy(desc(listItems.position))
        .limit(1);
      let nextPosition = highest.length > 0 ? highest[0].position + 1 : 1;
      const statements: unknown[] = [];
      for (const item of sourceItems) {
        statements.push(
          db
            .delete(listItems)
            .where(
              and(
                eq(listItems.listId, data.listId),
                eq(listItems.tmdbId, item.tmdbId),
                eq(listItems.mediaType, item.mediaType),
              ),
            ),
        );
        if (!targetKeys.has(`${item.mediaType}:${item.tmdbId}`)) {
          targetKeys.add(`${item.mediaType}:${item.tmdbId}`);
          statements.push(
            db.insert(listItems).values({
              id: crypto.randomUUID(),
              userId: user.id,
              listId: targetListId,
              tmdbId: item.tmdbId,
              mediaType: item.mediaType,
              position: nextPosition++,
              addedAt: Date.now(),
              title: item.title,
              image: item.image,
              backdrop: item.backdrop,
              rating: item.rating,
              releaseDate: item.releaseDate,
              overview: item.overview,
            }),
          );
        }
      }
      await runBatch(db, statements);
      await bumpListsRev(db, user.id);
      return ok({ affected: sourceItems.length });
    }

    const statements = sourceItems.map((item) =>
      db
        .delete(listItems)
        .where(
          and(
            eq(listItems.listId, data.listId),
            eq(listItems.tmdbId, item.tmdbId),
            eq(listItems.mediaType, item.mediaType),
          ),
        ),
    );
    await runBatch(db, statements);
    await bumpListsRev(db, user.id);
    return ok({ affected: sourceItems.length });
  },
);

export const cloneCustomListOperation = /* @__PURE__ */ operation(
  cloneCustomListArgsSchema,
  { mode: "require", rateLimit: WRITE_RATE_LIMIT },
  async ({ data, db, user }) => {
    const sourceRows = await db
      .select()
      .from(lists)
      .where(eq(lists.id, data.sourceListId))
      .limit(1);
    if (sourceRows.length === 0) {
      return fail("NOT_FOUND", "Collection not found");
    }
    const source = sourceRows[0];

    if (source.userId !== user.id && source.visibility !== "public") {
      return fail("NOT_FOUND", "Collection not found");
    }

    const sourceItems = await db
      .select()
      .from(listItems)
      .where(eq(listItems.listId, source.id))
      .orderBy(asc(listItems.position), asc(listItems.addedAt));

    let name = `${source.name} (copy)`;
    for (let n = 2; ; n++) {
      const dup = await db
        .select({ id: lists.id })
        .from(lists)
        .where(and(eq(lists.userId, user.id), eq(lists.name, name)))
        .limit(1);
      if (dup.length === 0) break;
      name = `${source.name} (copy ${n})`;
    }

    const listResult = await createCustomListInner(
      db,
      user.id,
      {
        name,
        color: source.color ?? undefined,
        description: source.description ?? undefined,
        visibility: "private",
        listType: "custom",
        sortType: source.sortType ?? "unordered",
      },
      { skipRevBump: true },
    );
    if (!listResult.ok) return listResult;
    const id = listResult.data;

    if (sourceItems.length > 0) {
      // Each row is its own statement inside db.batch, so per-statement
      // bound params stay at 12 (D1 caps at 100); the chunk only limits
      // statements per round trip.
      const statements = sourceItems.map((item, index) =>
        db.insert(listItems).values({
          id: crypto.randomUUID(),
          userId: user.id,
          listId: id,
          tmdbId: item.tmdbId,
          mediaType: item.mediaType,
          position: item.position || index + 1,
          addedAt: Date.now(),
          title: item.title,
          image: item.image,
          backdrop: item.backdrop,
          rating: item.rating,
          releaseDate: item.releaseDate,
          overview: item.overview,
        }),
      );
      await runBatch(db, statements);
    }

    await bumpListsRev(db, user.id);
    return ok(id);
  },
);

export async function createCustomListInner(
  db: Db,
  userId: string,
  args: {
    name: string;
    color?: string;
    description?: string;
    visibility?: ListVisibility;
    listType?: ListType;
    sortType?: "unordered" | "ordered";
  },
  options: { skipRevBump?: boolean } = {},
): Promise<ApiResult<string>> {
  const now = Date.now();
  const id = crypto.randomUUID();

  const maxSort = await nextSortOrder(db, userId);

  const inserted = await db
    .insert(lists)
    .values({
      id,
      userId,
      name: args.name,
      color: args.color,
      description: args.description,
      visibility: args.visibility,
      listType: args.listType,
      sortType: args.sortType ?? "unordered",
      sortOrder: maxSort,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .returning({ id: lists.id });

  if (inserted.length === 0) {
    return fail("CONFLICT", "A list with this name already exists");
  }
  if (!options.skipRevBump) await bumpListsRev(db, userId);
  return ok(id);
}

async function nextSortOrder(db: Db, userId: string): Promise<number> {
  const highestList = await db
    .select({ sortOrder: lists.sortOrder })
    .from(lists)
    .where(eq(lists.userId, userId))
    .orderBy(desc(lists.sortOrder))
    .limit(1);
  return highestList.length > 0 ? highestList[0].sortOrder + 1 : 1;
}
