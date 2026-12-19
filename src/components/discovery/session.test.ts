import { describe, expect, it } from "vitest";

import type { DiscoveryItem } from "@/domain/discovery";
import {
  acceptResult,
  initialSession,
  nextBatch,
  reactToPick,
} from "./session";

const movie: DiscoveryItem = {
  mediaType: "movie",
  tmdbId: 1,
  title: "Example",
  posterPath: null,
  genreIds: [35],
  rating: 7,
  overview: "",
  reason: "Comedy",
};
const tv: DiscoveryItem = { ...movie, mediaType: "tv" };
const empty = initialSession();
const current = acceptResult(empty, {
  filters: empty.filters,
  items: [movie, tv],
});

describe("Discovery session", () => {
  it("seeds a collection across formats without changing later defaults", () => {
    expect(initialSession([movie, tv]).filters.format).toBe("either");
    expect(initialSession([tv]).filters.format).toBe("tv");
    expect(initialSession().filters).toMatchObject({
      format: "movie",
      seeds: [],
    });
  });
  it("keeps feedback temporary and never conflates movie and TV ids", () => {
    const hidden = reactToPick(current, movie, "hide");
    expect(hidden.result?.items).toEqual([tv]);
    expect(hidden.avoid).toEqual([]);
    expect(reactToPick(current, movie, "less").avoid).toEqual([35]);
    const more = reactToPick(current, movie, "more");
    expect(more.filters.seeds[0]).not.toHaveProperty("overview");
    expect(more.boost).toEqual([35]);
    expect(current.result?.items).toEqual([movie, tv]);
    expect(initialSession()).toEqual(empty);
  });
  it("limits exclusions to the previous five batches", () => {
    let page = current;
    for (let tmdbId = 1; tmdbId <= 6; tmdbId++) {
      page = nextBatch(
        acceptResult(page, {
          filters: empty.filters,
          items: [{ ...movie, tmdbId }],
        }),
      );
    }
    expect(page.batches.flat()).toEqual([
      "movie:2",
      "movie:3",
      "movie:4",
      "movie:5",
      "movie:6",
    ]);
  });
  it("keeps a surviving result in its slot on refinement", () => {
    const other = { ...movie, tmdbId: 3 };
    const next = acceptResult(current, {
      filters: { ...current.filters, from: 2000 },
      items: [tv, other],
    });
    expect(next.result?.items).toEqual([other, tv]);
  });
});
