import { describe, expect, it, vi } from "vitest";

import type { Db } from "../db/client";
import { preparePicksInsert } from "./picks-list";

function mockDb(pebblyListId: string | null) {
  const onConflictDoNothing = vi.fn().mockReturnValue({ __statement: true });
  const listInsertValues = vi.fn().mockReturnValue({ onConflictDoNothing });
  const itemInsertValues = vi.fn().mockReturnValue({ onConflictDoNothing });
  let insertCount = 0;

  const limit = vi
    .fn()
    .mockResolvedValue(pebblyListId ? [{ id: pebblyListId }] : []);
  const where = vi.fn().mockReturnValue({ limit });
  const from = vi.fn().mockReturnValue({ where });

  const db = {
    insert: vi.fn(() => {
      insertCount += 1;
      return {
        values: insertCount === 1 ? listInsertValues : itemInsertValues,
      };
    }),
    select: vi.fn(() => ({ from })),
  } as unknown as Db;

  return { db, listInsertValues, itemInsertValues, onConflictDoNothing };
}

describe("preparePicksInsert", () => {
  it("creates Pebbly Picks and returns a conflict-safe item insert statement", async () => {
    const { db, listInsertValues, itemInsertValues, onConflictDoNothing } =
      mockDb("list-picks");

    const prepared = await preparePicksInsert(db, "user-1", [
      {
        tmdbId: 550,
        mediaType: "movie",
        title: "Fight Club",
        image: "/poster.jpg",
        rating: 8.4,
        release_date: "1999",
      },
    ]);

    expect(listInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-1",
        name: "Pebbly Picks",
        listType: "pebbly-picks",
      }),
    );
    expect(itemInsertValues).toHaveBeenCalledWith([
      expect.objectContaining({
        userId: "user-1",
        listId: "list-picks",
        tmdbId: 550,
        mediaType: "movie",
        title: "Fight Club",
        image: "/poster.jpg",
        rating: 8.4,
        releaseDate: "1999",
      }),
    ]);
    expect(onConflictDoNothing).toHaveBeenCalledTimes(2);
    expect(prepared?.listId).toBe("list-picks");
  });

  it("returns null when a legacy list owns the name without pebbly-picks type", async () => {
    const { db, itemInsertValues } = mockDb(null);

    const prepared = await preparePicksInsert(db, "user-1", [
      { tmdbId: 550, mediaType: "movie", title: "Fight Club" },
    ]);

    expect(prepared).toBeNull();
    expect(itemInsertValues).not.toHaveBeenCalled();
  });

  it("returns null without inserting items when items is empty", async () => {
    const { db, itemInsertValues } = mockDb("list-picks");

    const prepared = await preparePicksInsert(db, "user-1", []);

    expect(prepared).toBeNull();
    expect(itemInsertValues).not.toHaveBeenCalled();
  });
});
