import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { emptyDiscoveryFilters as empty } from "@/domain/discovery";
import { interpretDiscovery } from "./discovery-interpret";

const run = vi.fn();
const current = {
  ...empty,
  language: "hi",
  genres: ["Comedy"],
  moods: ["lighter"],
  maxMinutes: 119,
  seeds: [{ mediaType: "movie" as const, title: "Knives Out", tmdbId: 546554 }],
};
beforeEach(() => vi.stubGlobal("__env__", { AI: { run } }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  run.mockReset();
});

describe("local discovery", () => {
  it.each([
    ["Show me a movie", {}],
    ["Show me sci-fi", { genres: ["Science Fiction"] }],
    [
      "Malayalam comedies from the 90s",
      { language: "ml", genres: ["Comedy"], from: 1990, to: 1999 },
    ],
    [
      "Hindi movies from 2010 to 2020",
      { language: "hi", from: 2010, to: 2020 },
    ],
    [
      "a tense slow burn after 2010 but before 2018",
      { moods: ["tense", "slow burn"], from: 2011, to: 2017 },
    ],
    [
      "feel-good comedy and mystery, no horror or crime",
      {
        genres: ["Comedy", "Mystery"],
        allGenres: true,
        moods: ["feel-good"],
        excludeGenres: ["Horror", "Crime"],
      },
    ],
    ["comedy or mystery", { genres: ["Comedy", "Mystery"] }],
    ["either comedy or mystery", { genres: ["Comedy", "Mystery"] }],
    [
      "movies or shows with comedy and mystery",
      { format: "either", genres: ["Comedy", "Mystery"], allGenres: true },
    ],
    ["movies or shows", { format: "either" }],
    ["under 2 hours", { maxMinutes: 119 }],
    ["at most two hours", { maxMinutes: 120 }],
    ["under 90 minutes", { maxMinutes: 89 }],
    ["up to 1 hour 45 minutes", { maxMinutes: 105 }],
  ] as const)("parses %s", async (text, fields) => {
    expect(await interpretDiscovery(text, empty)).toEqual({
      filters: { ...empty, ...fields },
    });
    expect(run).not.toHaveBeenCalled();
  });

  it.each([
    [
      "Show me something like Knives Out, but lighter and under two hours.",
      "Knives Out",
      { moods: ["lighter"], maxMinutes: 119 },
    ],
    ["A show like Dark", "Dark", { format: "tv" }],
    ["Like The Office", "The Office", {}],
    ["Like Arrival but less sad", "Arrival", { moods: ["lighter"] }],
    ["Like Dune (2021)", "Dune (2021)", {}],
  ] as const)("isolates titles in %s", async (text, reference, fields) => {
    expect(await interpretDiscovery(text, empty)).toEqual({
      reference,
      filters: { ...empty, ...fields },
    });
  });

  it("merges edits against only the supplied filters", async () => {
    const first = await interpretDiscovery("Only after 2010.", current);
    expect(first.filters).toEqual({ ...current, from: 2011 });
    const second = await interpretDiscovery(
      "Actually, make it a Korean thriller.",
      first.filters,
    );
    expect(second.filters).toEqual({
      ...first.filters,
      genres: ["Thriller"],
      language: "ko",
    });
    const third = await interpretDiscovery(
      "Drop the reference and remove the mood",
      second.filters,
    );
    expect(third.filters).toEqual({ ...second.filters, seeds: [], moods: [] });
    const fourth = await interpretDiscovery("no thriller", third.filters);
    expect(fourth.filters).toEqual({
      ...third.filters,
      genres: [],
      excludeGenres: ["Thriller"],
    });
    expect(await interpretDiscovery("Something else.", fourth.filters)).toEqual(
      fourth,
    );
    expect(current.genres).toEqual(["Comedy"]);
  });
  it("supports explicit additions and removals", async () => {
    expect((await interpretDiscovery("also mystery", current)).filters).toEqual(
      { ...current, allGenres: true, genres: ["Comedy", "Mystery"] },
    );
    expect(
      (await interpretDiscovery("any language, no runtime limit", current))
        .filters,
    ).toEqual({ ...current, language: undefined, maxMinutes: undefined });
  });
  it("removes just one mood and one exclusion", async () => {
    const source = {
      ...current,
      moods: ["lighter", "cozy"],
      excludeGenres: ["Horror", "Crime"],
    };
    expect(
      (await interpretDiscovery("drop lighter and remove no horror", source))
        .filters,
    ).toEqual({ ...source, moods: ["cozy"], excludeGenres: ["Crime"] });
  });
  it("recognizes actions without looking at account data", async () => {
    expect(await interpretDiscovery("Just pick one.", current)).toEqual({
      filters: current,
      pickOne: true,
    });
    expect(
      await interpretDiscovery("Something I haven’t watched", current),
    ).toEqual({ filters: current, checkCompleted: true });
  });
  it.each([
    "No gore",
    "after 2021 before 2020",
    "horror but no horror",
    "a show under an hour",
    "under 0 minutes",
    "x".repeat(501),
    "???",
  ])("clarifies %s", async (text) => {
    expect(await interpretDiscovery(text, current)).toEqual({
      filters: current,
      clarify: expect.any(String),
    });
  });
});

describe("Workers AI interpretation", () => {
  const intent = {
    genres: [],
    excludeGenres: [],
    moods: ["cozy"],
    language: "",
    format: "",
    allGenres: false,
  };
  it.each([undefined, "false", "1", true])(
    "requires explicit deployment opt-in (%s)",
    async (flag) => {
      vi.stubGlobal("__env__", { AI: { run }, DISCOVER_AI_ENABLED: flag });
      await interpretDiscovery("marker", current);
      expect(run).not.toHaveBeenCalled();
    },
  );
  it("sends only the current sentence and accepts bounded vocabulary", async () => {
    vi.stubGlobal("__env__", { AI: { run }, DISCOVER_AI_ENABLED: "true" });
    run.mockResolvedValue({ response: intent });
    expect(await interpretDiscovery("a warm hug", current)).toEqual({
      filters: { ...current, moods: ["cozy"] },
    });
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0][1].messages[1]).toEqual({
      role: "user",
      content: "a warm hug",
    });
    expect(JSON.stringify(run.mock.calls)).not.toContain("Knives Out");
  });
  it("falls back without logging or accepting untrusted operations", async () => {
    vi.stubGlobal("__env__", { AI: { run }, DISCOVER_AI_ENABLED: "true" });
    const logs = [
      vi.spyOn(console, "error"),
      vi.spyOn(console, "warn"),
      vi.spyOn(console, "log"),
    ];
    run
      .mockRejectedValueOnce(new Error("marker"))
      .mockResolvedValueOnce({
        response: JSON.stringify({ ...intent, reference: "invented" }),
      })
      .mockResolvedValueOnce({ response: { ...intent, moods: ["marker"] } })
      .mockResolvedValueOnce({ response: "invalid" });
    for (let i = 0; i < 4; i++)
      expect(await interpretDiscovery("marker thriller", empty)).toEqual({
        filters: { ...empty, genres: ["Thriller"] },
      });
    expect(run).toHaveBeenCalledTimes(4);
    for (const spy of logs) expect(spy).not.toHaveBeenCalled();
  });
});
