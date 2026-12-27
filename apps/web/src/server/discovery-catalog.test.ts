import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DiscoveryFilters } from "@/domain/discovery";
import { emptyDiscoveryFilters } from "@/domain/discovery";
import {
  discoverCatalog,
  getDiscoverySeed,
  resolveReference,
} from "./discovery-catalog";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/tmdb", () => ({ getTmdbFetch: () => request }));
const off = {
  enabled: false,
  preferredGenres: [],
  dislikedGenres: [],
  excluded: [],
};
const run = (changes: Partial<DiscoveryFilters> = {}) =>
  discoverCatalog({ ...emptyDiscoveryFilters, ...changes }, off, [], [], []);
function film(id: number, extra: Record<string, unknown> = {}) {
  return {
    id,
    title: `Film ${id}`,
    release_date: "2012-10-01",
    original_language: "hi",
    genre_ids: [35, 9648],
    vote_average: 7,
    vote_count: 500,
    runtime: 100,
    ...extra,
  };
}
function fixture(
  rows: ReturnType<typeof film>[],
  overrides: Record<number, Record<string, unknown>> = {},
) {
  request.mockImplementation(async (path: string) => {
    const id = path.match(/^\/(movie|tv)\/(\d+)\?/);
    if (!id) return { results: rows };
    return {
      ...rows.find((row) => row.id === Number(id[2])),
      ...overrides[Number(id[2])],
    };
  });
}
beforeEach(() => {
  request.mockReset();
});

describe("Discover catalog", () => {
  it("verifies duration, dates, original language and genres on details even after a matching listing", async () => {
    fixture(
      Array.from({ length: 8 }, (_, i) => film(i + 1)),
      {
        1: { runtime: 119 },
        2: { runtime: 120 },
        3: { runtime: null },
        4: { original_language: "ml" },
        5: { genres: [{ id: 35 }] },
        6: { genre_ids: [35, 9648, 27] },
        7: { release_date: "2010-08-01" },
        8: { release_date: null },
      },
    );
    const filters = {
      genres: ["Comedy", "Mystery"],
      allGenres: true,
      excludeGenres: ["Horror"],
      language: "hi",
      from: 2011,
      to: 2012,
      maxMinutes: 119,
    };
    expect((await run(filters)).map((i) => i.tmdbId)).toEqual([1]);
    expect(
      (await run({ ...filters, maxMinutes: 120 })).map((i) => i.tmdbId),
    ).toEqual([1, 2]);
    const params = new URL(request.mock.calls[0][0], "https://example.com")
      .searchParams;
    expect(Object.fromEntries(params)).toMatchObject({
      with_genres: "35,9648",
      without_genres: "27",
      with_original_language: "hi",
      "primary_release_date.gte": "2011-01-01",
      "with_runtime.lte": "119",
    });
  });
  it("allows any requested genre and rejects unknown exclusion facts", async () => {
    fixture([
      film(1, { original_language: "ml", genre_ids: [35] }),
      film(2, { original_language: "ml", genre_ids: [] }),
      film(3),
    ]);
    expect(
      (
        await run({
          genres: ["Comedy", "Drama"],
          language: "ml",
          excludeGenres: ["Horror"],
        })
      ).map((i) => i.tmdbId),
    ).toEqual([1]);
    expect(
      await run({ excludeGenres: ["Horror"], genres: ["Horror"] }),
    ).toEqual([]);
  });
  it("uses TV genre IDs and first air dates, preserving typed exclusions", async () => {
    fixture([
      film(1, {
        name: "Orbit",
        overview: "A crew in space",
        first_air_date: "2022-01-01",
        genre_ids: [10765],
      }),
    ]);
    const picks = await discoverCatalog(
      {
        ...emptyDiscoveryFilters,
        format: "either",
        genres: ["Science Fiction"],
        from: 2022,
      },
      off,
      ["movie:1"],
      [],
      [],
    );
    expect(picks).toMatchObject([
      { mediaType: "tv", year: 2022, title: "Orbit" },
    ]);
    expect(
      request.mock.calls.some(
        ([path]) =>
          path.includes("first_air_date.gte=2022-01-01") &&
          path.includes("with_genres=10765"),
      ),
    ).toBe(true);
    expect(await run({ format: "tv", maxMinutes: 90 })).toEqual([]);
  });
  it("filters references, ranks related and mood keyword matches, and deduplicates sources", async () => {
    const rows = [
      film(1),
      film(2, { genre_ids: [18] }),
      film(3, { genre_ids: [18] }),
      film(4),
    ];
    fixture(rows, {
      3: { keywords: { keywords: [{ id: 10, name: "heartwarming" }] } },
    });
    const get = request.getMockImplementation();
    request.mockImplementation((path) =>
      path.includes("/recommendations")
        ? { results: rows.slice(0, 3) }
        : get?.(path),
    );
    const picks = await run({
      seeds: [{ title: "Seed", mediaType: "movie", tmdbId: 1 }],
      moods: ["lighter"],
    });
    expect(picks.map((p) => p.tmdbId)).toEqual([3, 2]);
    expect(
      request.mock.calls.some(([path]) => path.startsWith("/discover/")),
    ).toBe(false);
    expect(picks[0].reason).toContain("Related to Seed");
    expect(picks[0].reason).toContain("lighter");
  });
  it("does not substitute a fantasy-only show for science fiction", async () => {
    fixture([
      film(1, {
        name: "Wizards",
        first_air_date: "2021-01-01",
        genre_ids: [10765],
        overview: "A tale of magic and dragons.",
      }),
    ]);
    expect(await run({ format: "tv", genres: ["Science Fiction"] })).toEqual(
      [],
    );
    expect(await run({ format: "tv", genres: ["Fantasy"] })).toHaveLength(1);
  });
  it("keeps one-time exclusions separate from optional preference scoring and session feedback", async () => {
    fixture([film(1), film(2, { genre_ids: [18] }), film(3)]);
    const signals = { ...off, preferredGenres: [18], excluded: ["movie:3"] };
    const picks = await discoverCatalog(
      emptyDiscoveryFilters,
      signals,
      [],
      [],
      [],
    );
    expect(picks.map((i) => i.tmdbId)).toEqual([1, 2]);
    expect(
      (
        await discoverCatalog(
          emptyDiscoveryFilters,
          { ...signals, enabled: true },
          [],
          [],
          [],
        )
      )[0].tmdbId,
    ).toBe(2);
    expect(
      (await discoverCatalog(emptyDiscoveryFilters, off, [], [18], [35]))[0]
        .tmdbId,
    ).toBe(2);
  });
  it("limits detail requests to twelve, returns six and discounts low vote counts", async () => {
    fixture(
      Array.from({ length: 20 }, (_, i) =>
        film(i + 1, i === 0 ? { vote_average: 10, vote_count: 1 } : {}),
      ),
    );
    const items = await run();
    expect(items).toHaveLength(6);
    expect(items.some((item) => item.tmdbId === 1)).toBe(false);
    expect(
      request.mock.calls.filter(([path]) => path.startsWith("/movie/")),
    ).toHaveLength(12);
  });
  it("uses reference keywords across formats without excluding a different title with the same ID", async () => {
    request.mockImplementation(async (path: string) => {
      if (path.startsWith("/tv/1?"))
        return {
          id: 1,
          name: "Series",
          keywords: { results: [{ id: 9, name: "journey" }] },
        };
      if (path.startsWith("/movie/1?")) return film(1);
      return { results: path.includes("with_keywords=9") ? [film(1)] : [] };
    });
    expect(
      await run({ seeds: [{ mediaType: "tv", tmdbId: 1, title: "Series" }] }),
    ).toMatchObject([
      { mediaType: "movie", tmdbId: 1, reason: "Related to Series" },
    ]);
  });
  it("offers exact remake choices and narrows by explicit year", async () => {
    fixture([
      film(1, {
        media_type: "tv",
        name: "The Office",
        first_air_date: "2001-07-01",
      }),
      film(2, {
        media_type: "tv",
        name: "The Office",
        first_air_date: "2005-03-01",
      }),
      film(3, { media_type: "person", name: "The Office" }),
      film(4, { media_type: "movie", title: "The Office Party" }),
    ]);
    expect(
      (await resolveReference("The Office")).map((item) => item.year),
    ).toEqual([2001, 2005]);
    expect(await resolveReference("The Office (2005)")).toMatchObject([
      { tmdbId: 2 },
    ]);
    expect(await getDiscoverySeed("tv", 1)).toMatchObject({
      title: "The Office",
      year: 2001,
    });
  });
  it("distinguishes missing titles and empty lists from a sanitized outage", async () => {
    request.mockRejectedValueOnce({ status: 404 });
    expect(await getDiscoverySeed("movie", 1)).toBeNull();
    fixture([]);
    expect(await run()).toEqual([]);
    request.mockRejectedValueOnce(new Error("private marker"));
    await expect(resolveReference("private marker")).rejects.toThrow(
      /^TMDB catalog unavailable$/,
    );
  });
  it("supports custom result counts and honors taste profile exclusions and themes", async () => {
    const rows = Array.from({ length: 18 }, (_, i) =>
      film(i + 1, {
        title: i === 0 ? "Star Wars: A New Hope" : `Film ${i + 1}`,
        overview:
          i === 1
            ? "Relies on jump scares in a haunted house."
            : "Great story.",
      }),
    );
    fixture(rows);
    const items = await discoverCatalog(
      emptyDiscoveryFilters,
      {
        enabled: true,
        preferredGenres: [],
        dislikedGenres: [],
        dislikedThemes: ["Jump Scares"],
        avoidTitles: ["Star Wars"],
        adventureLevel: "balanced",
        excluded: [],
      },
      [],
      [],
      [],
      10,
    );
    expect(items).toHaveLength(10);
    expect(items.some((item) => item.tmdbId === 1)).toBe(false);
    expect(items[0].tmdbId).not.toBe(2);
  });
});
