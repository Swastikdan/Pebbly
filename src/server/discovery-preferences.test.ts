import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Db } from "./db/client";
import type { PreferenceUpdate } from "./schema/discovery-preferences";
import {
  changeDiscoveryPreferences,
  getDiscoverySignals,
  readDiscoveryPreferences,
} from "./discovery-preferences";
import { unwrap } from "./schema/common";

describe("Discover consent", () => {
  let sqlite: DatabaseSync;
  let db: Db;
  let beforeRead: ((sql: string) => Promise<void>) | undefined;
  const change = (
    revision: number,
    action: PreferenceUpdate["action"],
    userId = "a",
  ) => changeDiscoveryPreferences(db, userId, { revision, action });
  const signals = (checkCompleted = false, userId = "a") =>
    getDiscoverySignals(db, userId, { privateMode: false, checkCompleted });
  const enable = { type: "enable", value: true } as const;
  const library = { type: "library", value: true } as const;
  const remember = {
    type: "remember",
    choice: {
      mediaType: "movie",
      tmdbId: 1,
      title: "One",
      genreIds: [35],
      feedback: "like",
    },
  } satisfies PreferenceUpdate["action"];
  const empty = {
    preferredGenres: [],
    dislikedGenres: [],
    dislikedThemes: [],
    avoidTitles: [],
    adventureLevel: "balanced",
    excluded: [],
    enabled: false,
  };
  beforeEach(() => {
    sqlite = new DatabaseSync(":memory:");
    sqlite.exec(`
      PRAGMA foreign_keys=ON;
      CREATE TABLE users(id TEXT PRIMARY KEY);
      INSERT INTO users VALUES ('a'),('b');
      CREATE TABLE user_taste_profiles(user_id TEXT, adventure_level TEXT, preferred_genres TEXT, disliked_genres TEXT, disliked_themes TEXT, avoid_titles TEXT);
      INSERT INTO user_taste_profiles VALUES ('a','adventurous','["Mystery"]','["Horror"]','["Jump Scares"]','["Star Wars"]'),('b','balanced','["Action"]','[]','[]','[]');
      CREATE TABLE watch_items(user_id TEXT,media_type TEXT,tmdb_id INTEGER,progress_status TEXT,reaction TEXT);
      INSERT INTO watch_items VALUES ('a','movie',2,'done',NULL),('a','tv',2,'watching','not-for-me'),('a','movie',3,'watch-later',NULL),('b','tv',4,'done','loved');
    `);
    sqlite.exec(readFileSync("drizzle/0018_discovery_preferences.sql", "utf8"));
    beforeRead = undefined;
    db = drizzle(async (sql, params) => {
      await beforeRead?.(sql);
      return {
        rows: sqlite
          .prepare(sql)
          .all(...params)
          .map((row) => Object.values(row)),
      };
    }) as unknown as Db;
  });
  afterEach(() => sqlite.close());
  it("starts off, allows a one-time completed check, and skips account reads in private mode", async () => {
    expect(await signals()).toEqual(empty);
    expect(await signals(true)).toEqual({ ...empty, excluded: ["movie:2"] });
    expect(await readDiscoveryPreferences(db, "a")).toMatchObject({
      revision: 0,
      choices: [],
    });
    expect(await change(0, remember)).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
    expect(await change(0, library)).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
    expect(
      await getDiscoverySignals({} as Db, "a", {
        privateMode: true,
        checkCompleted: false,
      }),
    ).toEqual(empty);
  });
  it("isolates accounts and applies the latest choice separately for movies and TV", async () => {
    await unwrap(change(0, enable));
    await unwrap(change(1, remember));
    expect(await signals()).toEqual({
      enabled: true,
      adventureLevel: "adventurous",
      preferredGenres: [9648, 35],
      dislikedGenres: [27],
      dislikedThemes: ["Jump Scares"],
      avoidTitles: ["Star Wars"],
      excluded: [],
    });
    await unwrap(
      change(2, {
        type: "remember",
        choice: { ...remember.choice, feedback: "dislike" },
      }),
    );
    const saved = await unwrap(
      change(3, {
        type: "remember",
        choice: { ...remember.choice, mediaType: "tv", feedback: "hide" },
      }),
    );
    expect(saved.choices).toHaveLength(2);
    expect((await readDiscoveryPreferences(db, "a", false)).choices).toEqual(
      [],
    );
    expect((await readDiscoveryPreferences(db, "a")).choices).toEqual(
      saved.choices,
    );
    expect(saved.choices[0].updatedAt).toBeGreaterThan(0);
    expect(await signals()).toEqual({
      enabled: true,
      adventureLevel: "adventurous",
      preferredGenres: [9648],
      dislikedGenres: [27, 35],
      dislikedThemes: ["Jump Scares"],
      avoidTitles: ["Star Wars"],
      excluded: ["tv:1"],
    });
    expect(await signals(false, "b")).toEqual(empty);
    expect((await readDiscoveryPreferences(db, "b")).choices).toEqual([]);
    await unwrap(change(4, { type: "remove", mediaType: "movie", tmdbId: 1 }));
    expect((await readDiscoveryPreferences(db, "a")).choices).toMatchObject([
      { mediaType: "tv" },
    ]);
    await unwrap(change(5, { type: "clear" }));
    expect(await readDiscoveryPreferences(db, "a")).toMatchObject({
      choices: [],
      enabled: true,
    });
  });
  it("revokes library access immediately and rejects stale writes after reset and re-enable", async () => {
    await unwrap(change(0, enable));
    await unwrap(change(1, library));
    await unwrap(change(2, remember));
    expect(
      await getDiscoverySignals(db, "a", {
        privateMode: true,
        checkCompleted: true,
      }),
    ).toEqual({ ...empty, excluded: ["movie:2"] });
    expect((await signals()).excluded.sort()).toEqual(["movie:2", "tv:2"]);
    const off = await unwrap(change(3, { type: "enable", value: false }));
    expect(off.library).toBe(false);
    expect(off.choices).toHaveLength(1);
    expect(await signals()).toEqual(empty);
    await unwrap(change(4, { type: "reset" }));
    await unwrap(change(5, enable));
    expect(await change(3, remember)).toMatchObject({
      ok: false,
      code: "CONFLICT",
    });
    expect(await readDiscoveryPreferences(db, "a")).toEqual({
      enabled: true,
      library: false,
      choices: [],
      revision: 6,
    });
    expect(await signals(true)).toEqual({
      enabled: true,
      adventureLevel: "adventurous",
      preferredGenres: [9648],
      dislikedGenres: [27],
      dislikedThemes: ["Jump Scares"],
      avoidTitles: ["Star Wars"],
      excluded: ["movie:2"],
    });
  });
  it("discards personalized signals if consent changes during the read", async () => {
    await unwrap(change(0, enable));
    await unwrap(change(1, remember));
    beforeRead = async (sql) => {
      if (!sql.includes("user_taste_profiles")) return;
      beforeRead = undefined;
      await unwrap(change(2, { type: "reset" }));
    };
    expect(await signals()).toEqual(empty);
    expect((await readDiscoveryPreferences(db, "a")).revision).toBe(3);
  });
  it("serializes concurrent updates and cascades deletion only for the deleted user", async () => {
    const first = await Promise.all([change(0, enable), change(0, enable)]);
    expect(first.filter((result) => result.ok)).toHaveLength(1);
    const writes = await Promise.all([change(1, remember), change(1, library)]);
    expect(writes.filter((result) => result.ok)).toHaveLength(1);
    await unwrap(change(0, enable, "b"));
    sqlite.exec("DELETE FROM users WHERE id='a'");
    expect((await readDiscoveryPreferences(db, "a")).revision).toBe(0);
    expect((await readDiscoveryPreferences(db, "b")).enabled).toBe(true);
  });
});
