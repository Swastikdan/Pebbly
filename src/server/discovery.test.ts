import * as v from "valibot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Db } from "./db/client";
import { emptyDiscoveryFilters as filters } from "@/domain/discovery";
import { discoveryRequestSchema, runDiscovery } from "./discovery";
import { discoverCatalog, resolveReference } from "./discovery-catalog";
import { getDiscoverySignals } from "./discovery-preferences";

vi.mock("./discovery-catalog", () => ({
  discoverCatalog: vi.fn(async () => []),
  resolveReference: vi.fn(),
}));
vi.mock("./discovery-preferences", () => ({
  getDiscoverySignals: vi.fn(async () => ({
    enabled: false,
    preferredGenres: [],
    dislikedGenres: [],
    excluded: [],
  })),
}));
const db = {} as Db;
const run = (text: string) =>
  runDiscovery(db, "viewer", { filters, privateMode: true, text });
beforeEach(() => vi.stubGlobal("__env__", {}));
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("Discovery orchestration", () => {
  it("bounds input and requires an explicit privacy mode", () => {
    expect(v.safeParse(discoveryRequestSchema, { filters }).success).toBe(
      false,
    );
    expect(
      v.safeParse(discoveryRequestSchema, {
        filters,
        privateMode: true,
        text: "a".repeat(501),
      }).success,
    ).toBe(false);
    expect(
      v.safeParse(discoveryRequestSchema, {
        filters,
        privateMode: true,
        excluded: ["1"],
      }).success,
    ).toBe(false);
  });
  it("supports an empty library and leaves text out of retrieval and results", async () => {
    const result = await run("Show me a movie");
    expect(getDiscoverySignals).toHaveBeenCalledWith(db, "viewer", {
      privateMode: true,
      checkCompleted: false,
    });
    expect(discoverCatalog).toHaveBeenCalledOnce();
    expect(
      JSON.stringify([result, vi.mocked(discoverCatalog).mock.calls]),
    ).not.toContain("Show me");
  });
  it("asks before any completed-title read", async () => {
    const result = await run("Hindi movies I haven't seen");
    expect(result.checkCompleted).toBe(true);
    expect(getDiscoverySignals).not.toHaveBeenCalled();
    await runDiscovery(db, "viewer", {
      filters: result.filters,
      privateMode: true,
      checkCompleted: true,
    });
    expect(getDiscoverySignals).toHaveBeenCalledWith(db, "viewer", {
      privateMode: true,
      checkCompleted: true,
    });
  });
  it("requests clarification before ranking ambiguous shows", async () => {
    const shows = [
      { mediaType: "tv" as const, tmdbId: 1, title: "The Office", year: 2001 },
      { mediaType: "tv" as const, tmdbId: 2, title: "The Office", year: 2005 },
    ];
    vi.mocked(resolveReference).mockResolvedValue(shows);
    expect(await run("Like The Office")).toMatchObject({
      choices: shows,
      filters: { format: "tv" },
    });
    expect(discoverCatalog).not.toHaveBeenCalled();
  });
  it("carries runtime, mood and verified reference into catalog search", async () => {
    const seed = {
      mediaType: "movie" as const,
      tmdbId: 1,
      title: "Knives Out",
    };
    vi.mocked(resolveReference).mockResolvedValue([seed]);
    expect(
      (await run("Something like Knives Out but lighter and under two hours"))
        .filters,
    ).toMatchObject({ seeds: [seed], moods: ["lighter"], maxMinutes: 119 });
  });
  it("forwards custom requested count up to 24 picks", async () => {
    await runDiscovery(db, "viewer", {
      filters,
      privateMode: true,
      count: 15,
    });
    expect(vi.mocked(discoverCatalog)).toHaveBeenCalledWith(
      filters,
      expect.anything(),
      [],
      [],
      [],
      15,
    );
    expect(
      v.safeParse(discoveryRequestSchema, {
        filters,
        privateMode: true,
        count: 25,
      }).success,
    ).toBe(false);
  });
});
