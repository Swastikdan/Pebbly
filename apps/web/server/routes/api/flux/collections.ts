import { and, asc, eq, notExists, sql } from "drizzle-orm";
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
import { listItems, lists } from "@/server/db/schema";
import { getEnv } from "@/server/env";
import { authenticateFluxDevice } from "@/server/helpers/flux-device";
import { bumpListsRev } from "@/server/helpers/watch-item";
import { fluxCollectionChangeSchema } from "@/server/schema/flux";
import { PEBBLY_PICKS_LIST_TYPE } from "@/server/schema/lists";

async function snapshot(db: Db, userId: string) {
  const [collections, items] = await db.batch([
    db
      .select({
        id: lists.id,
        name: lists.name,
        visibility: lists.visibility,
        description: lists.description,
        color: lists.color,
        sortType: lists.sortType,
        listType: lists.listType,
      })
      .from(lists)
      .where(eq(lists.userId, userId))
      .orderBy(asc(lists.sortOrder), asc(lists.id)),
    db
      .select({
        listId: listItems.listId,
        tmdbId: listItems.tmdbId,
        mediaType: listItems.mediaType,
        title: listItems.title,
        image: listItems.image,
        rating: listItems.rating,
        releaseDate: listItems.releaseDate,
        overview: listItems.overview,
      })
      .from(listItems)
      .where(eq(listItems.userId, userId))
      .orderBy(
        asc(listItems.position),
        asc(listItems.addedAt),
        asc(listItems.id),
      ),
  ]);
  const members = new Map<string, Omit<(typeof items)[number], "listId">[]>();
  for (const { listId, ...item } of items) {
    const group = members.get(listId) ?? [];
    group.push(item);
    members.set(listId, group);
  }
  return {
    collections: collections.map(({ id, name, listType, ...details }) => ({
      id,
      name,
      ...details,
      readonly: listType === PEBBLY_PICKS_LIST_TYPE,
      items: members.get(id) ?? [],
    })),
  };
}

export default eventHandler(async (event) => {
  const user = await authenticateFluxDevice(event);
  if (!user) {
    setResponseStatus(event, 401);
    return { error: "Invalid Flux device token." };
  }
  const db = getDb(getEnv());
  setResponseHeader(event, "cache-control", "no-store");
  const method = getMethod(event);
  if (method === "GET") return snapshot(db, user.id);
  if (method !== "PATCH") {
    setResponseStatus(event, 405);
    return { error: "Method not allowed." };
  }
  const parsed = v.safeParse(
    fluxCollectionChangeSchema,
    await readBody(event).catch(() => null),
  );
  if (!parsed.success) {
    setResponseStatus(event, 400);
    return { error: "Invalid collection change." };
  }

  const change = parsed.output;
  const ownList = and(eq(lists.id, change.id), eq(lists.userId, user.id));
  const [list] = await db.select().from(lists).where(ownList).limit(1);
  if (list?.listType === PEBBLY_PICKS_LIST_TYPE) {
    setResponseStatus(event, 403);
    return { error: "This collection is read-only." };
  }
  if (change.op !== "create" && !list) {
    // A deletion made on another device wins over edits queued for that list.
    return snapshot(db, user.id);
  }
  const ownItems = and(
    eq(listItems.listId, change.id),
    eq(listItems.userId, user.id),
  );
  const now = Date.now();
  switch (change.op) {
    case "create":
      if (list) break;
      {
        const result = await db
          .insert(lists)
          .values({
            id: change.id,
            userId: user.id,
            name: change.name,
            visibility: "private",
            listType: "custom",
            sortType: "ordered",
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoNothing()
          .returning({ id: lists.id });
        if (!result.length) {
          // A repeated request with the same id has already been applied.
          if (
            (
              await db
                .select({ id: lists.id })
                .from(lists)
                .where(ownList)
                .limit(1)
            ).length
          )
            break;
          setResponseStatus(event, 409);
          return { error: "A collection with this name already exists." };
        }
      }
      break;
    case "rename": {
      const duplicate = db
        .select({ id: lists.id })
        .from(lists)
        .where(
          and(
            eq(lists.userId, user.id),
            eq(lists.name, change.name),
            sql`${lists.id} != ${change.id}`,
          ),
        );
      const result = await db
        .update(lists)
        .set({ name: change.name, updatedAt: now })
        .where(and(ownList, notExists(duplicate)))
        .returning({ id: lists.id });
      if (!result.length) {
        setResponseStatus(event, 409);
        return { error: "A collection with this name already exists." };
      }
      break;
    }
    case "delete":
      await db.delete(lists).where(ownList);
      break;
    case "add": {
      const { item } = change;
      await db.run(sql`
        insert into ${listItems}
          (id, user_id, list_id, tmdb_id, media_type, position, added_at, title, image, rating, release_date, overview)
        select ${crypto.randomUUID()}, ${lists.userId}, ${lists.id}, ${item.tmdbId}, ${item.mediaType},
          (select coalesce(max(${listItems.position}), -1) + 1 from ${listItems} where ${ownItems}),
          ${now}, ${item.title ?? null}, ${item.image ?? null}, ${item.rating ?? null},
          ${item.releaseDate ?? null}, ${item.overview ?? null}
        from ${lists} where ${ownList}
        on conflict (list_id, tmdb_id, media_type) do nothing
      `);
      break;
    }
    case "remove":
      await db
        .delete(listItems)
        .where(
          and(
            ownItems,
            eq(listItems.tmdbId, change.item.tmdbId),
            eq(listItems.mediaType, change.item.mediaType),
          ),
        );
      break;
    case "reorder": {
      const keys = JSON.stringify(
        change.items.map((item) => `${item.mediaType}:${item.tmdbId}`),
      );
      await db.batch([
        db
          .update(lists)
          .set({ sortType: "ordered", updatedAt: now })
          .where(ownList),
        db
          .update(listItems)
          .set({
            // Keep members added on another device after the explicitly ordered members.
            position: sql`coalesce((select cast(key as integer) from json_each(${keys})
            where value = ${listItems.mediaType} || ':' || ${listItems.tmdbId} limit 1),
            ${change.items.length} + ${listItems.position})`,
          })
          .where(ownItems),
      ]);
      break;
    }
  }
  await bumpListsRev(db, user.id);
  return snapshot(db, user.id);
});
