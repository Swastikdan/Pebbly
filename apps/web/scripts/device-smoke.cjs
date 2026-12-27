const { readdirSync, readFileSync } = require("node:fs");
const { createHash, randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
const root = process.cwd();
// Use the simulator supplied by the locked Wrangler installation.
const { createRequire } = require("node:module");
const fromWrangler = createRequire(require.resolve("wrangler"));
const { Miniflare, convertV4MiniflareOptions } = fromWrangler("miniflare");
async function smoke() {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modulesRoot: root + "/.output/server",
      modules: readdirSync(root + "/.output/server", { recursive: true })
        .filter((n) => n.endsWith(".mjs"))
        .sort((a, b) => (a === "index.mjs" ? -1 : b === "index.mjs" ? 1 : 0))
        .map((n) => ({
          type: "ESModule",
          path: root + "/.output/server/" + n,
        })),
      compatibilityDate: "2026-08-08",
      compatibilityFlags: ["nodejs_compat"],
      d1Databases: ["DB"],
      bindings: { APP_ENV: "preview" },
    }),
  );
  try {
    const healthUrl = "https://local.test/api/flux/health";
    const db = await mf.getD1Database("DB");
    for (const f of readdirSync("drizzle")
      .filter((f) => f.endsWith(".sql"))
      .sort()) {
      const sql = readFileSync("drizzle/" + f, "utf8");
      const queries = sql
        .split("--> statement-breakpoint")
        .map((q) => q.replace(/^\s*--.*$/gm, "").trim())
        .filter(Boolean);
      try {
        for (const q of queries) await db.prepare(q).run();
      } catch (e) {
        console.error(f);
        throw e;
      }
    }
    const health = await mf.dispatchFetch(healthUrl);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).ok, true);
    const tokens = {};
    for (const name of ["a", "b", "legacy"]) {
      const token =
        (name === "legacy" ? "flux_" : "flux_tracking_") + randomUUID();
      tokens[name] = token;
      await db
        .prepare("insert into users(id,token_identifier) values(?,?)")
        .bind(name, "clerk|" + name)
        .run();
      await db
        .prepare(
          "insert into flux_device_tokens(id,user_id,token_hash,created_at) values(?,?,?,?)",
        )
        .bind(
          name,
          name,
          createHash("sha256").update(token).digest("hex"),
          Date.now(),
        )
        .run();
    }
    async function request(
      name,
      action,
      data = {},
      status = 200,
      path = "actions",
      method = "POST",
    ) {
      const r = await mf.dispatchFetch("http://localhost/api/flux/" + path, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + tokens[name],
        },
        body:
          method === "GET"
            ? undefined
            : JSON.stringify(path === "actions" ? { action, data } : data),
      });
      const body = await r.text();
      console.log(name, action, r.status);
      assert.equal(r.status, status);
      if (status !== 200) return;
      const parsed = JSON.parse(body);
      return path === "actions" ? parsed.data : parsed;
    }
    await request("unknown", "getPreferences", {}, 401);
    await request("legacy", "getPreferences", {}, 401);
    await request("a", "__proto__", {}, 400);
    await request("a", "getViewingInsights", { year: 200 }, 400);
    await request(
      "a",
      "discover",
      {
        filters: {
          format: "movie",
          genres: [],
          excludeGenres: [],
          moods: [],
          allGenres: false,
          seeds: [],
        },
        privateMode: true,
      },
      403,
    );
    await request("a", "getPreferences");
    assert.equal(
      await request("a", "playbackLink", { tmdbId: 1, mediaType: "movie" }),
      null,
    );
    const item = {
      mediaType: "tv",
      tmdbId: 17,
      title: "Demo",
      inWatchlist: true,
      progressStatus: "watching",
      reaction: "recommended",
      releaseDate: "2032-02-01",
    };
    await request(
      "a",
      "watchlist",
      { items: [item] },
      200,
      "watchlist",
      "PATCH",
    );
    await request("a", "markSeasonEpisodesWatched", {
      tmdbId: 17,
      season: 1,
      episodes: [1, 2],
      isWatched: true,
      userId: "b",
    });
    assert.equal((await request("a", "getAllEpisodeProgress")).length, 2);
    assert.deepEqual(await request("b", "getAllEpisodeProgress"), []);
    await request("a", "markSeasonEpisodesWatched", {
      tmdbId: 17,
      season: 1,
      episodes: [1],
      isWatched: false,
    });
    assert.equal(
      (await request("a", "getAllEpisodeProgress")).filter((m) => m.isWatched)
        .length,
      1,
    );
    const session = {
      clientEventId: randomUUID(),
      startedAt: Date.now() - 120000,
      endedAt: Date.now(),
      progressPercent: 100,
      watchedSeconds: 120,
      ...item,
    };
    for (let i = 0; i < 2; i++)
      await request("a", "recordWatchSession", session);
    assert.equal(
      (await request("a", "getViewingInsights")).watchTimeMinutes,
      2,
    );
    assert.equal(
      (await request("b", "getViewingInsights")).watchTimeMinutes,
      0,
    );
    await request("a", "subscribeToRelease", item);
    assert.equal(
      (await request("a", "getReleaseCalendar"))[0].subscribed,
      true,
    );
    assert.deepEqual(await request("b", "getReleaseCalendar"), []);
    await request("a", "updatePreferences", {
      revision: 0,
      action: { type: "enable", value: true },
    });
    await request(
      "a",
      "updatePreferences",
      { revision: 0, action: { type: "enable", value: false } },
      409,
    );
    await request("a", "updateTasteProfile", { adventureLevel: "adventurous" });
    assert.equal(
      (await request("a", "getTasteProfile")).adventureLevel,
      "adventurous",
    );
    await request(
      "a",
      "collections",
      { op: "create", id: "test", name: "Weekend" },
      200,
      "collections",
      "PATCH",
    );
    await request("a", "updateCustomList", {
      listId: "test",
      description: "Friday",
    });
    await request(
      "b",
      "updateCustomList",
      { listId: "test", description: "Saturday" },
      404,
    );
    await request("b", "cloneCustomList", { sourceListId: "test" }, 404);
    const snapshot = (await request("a", "getWatchlistSnapshots"))[0];
    assert.ok(snapshot);
    await request(
      "b",
      "restoreWatchlistSnapshot",
      { snapshotId: snapshot.id },
      404,
    );
    await request("a", "restoreWatchlistSnapshot", { snapshotId: snapshot.id });
    await request("a", "importWatchlist", {
      items: [{ title: "Another show", mediaType: "tv", tmdbId: 23 }],
      watchedEpisodes: [{ tmdbId: 23, season: 2, episode: 5 }],
    });
    assert.ok(
      (await request("a", "getAllEpisodeProgress")).some(
        (m) => m.tmdbId === 23 && m.episode === 5,
      ),
    );
    assert.deepEqual(await request("b", "getAllEpisodeProgress"), []);
    await db
      .prepare("update users set roles=? where id='a'")
      .bind(JSON.stringify(["ai-integrations"]))
      .run();
    await request("a", "saveDiscovery", [
      {
        title: "Sample",
        tmdbId: 42,
        mediaType: "movie",
        posterPath: null,
        rating: 7,
      },
    ]);
    const history = await request("a", "getRecommendationHistory");
    assert.equal(history[0].recommendations[0].tmdbId, 42);
    await request("a", "deleteRecommendation", { id: history[0].id });
    await request("a", "listNotifications");
    await request("a", "getWatchlistActivity");
    await request("a", "bulkUpdateListItems", {
      listId: "test",
      items: [],
      action: "remove",
    });
    await request("a", "unsubscribeFromRelease", item);
    await request("a", "resetTasteProfile");
    await db.prepare("update users set is_banned=1 where id='b'").run();
    await request("b", "getPreferences", {}, 401);
    await db.prepare("delete from flux_device_tokens where user_id='a'").run();
    await request("a", "getPreferences", {}, 401);
    console.log("Worker smoke test passed");
  } finally {
    await mf.dispose();
  }
}
smoke().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
