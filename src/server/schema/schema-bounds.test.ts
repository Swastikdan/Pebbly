import * as v from "valibot";
import { describe, expect, it } from "vitest";

import { setUserRolesArgsSchema } from "./admin";
import {
  fluxPlaybackProgressItemSchema,
  fluxWatchlistItemSchema,
} from "./flux";
import { toggleListItemArgsSchema } from "./lists";
import { generateRecommendationsArgsSchema } from "./recommendations";

describe("input bounds", () => {
  it("validates Flux playback progress bounds", () => {
    const valid = {
      tmdbId: 550,
      mediaType: "movie",
      position: 120.5,
      duration: 8340,
    };
    expect(v.safeParse(fluxPlaybackProgressItemSchema, valid).success).toBe(
      true,
    );
    expect(
      v.safeParse(fluxPlaybackProgressItemSchema, {
        ...valid,
        mediaType: "tv",
        season: 1,
        episode: 2,
        played: false,
      }).success,
    ).toBe(true);
    for (const bad of [
      { ...valid, position: -1 },
      { ...valid, duration: -5 },
      { ...valid, position: Number.POSITIVE_INFINITY },
      { ...valid, duration: 700_000 },
      { ...valid, season: -1 },
    ]) {
      expect(v.safeParse(fluxPlaybackProgressItemSchema, bad).success).toBe(
        false,
      );
    }
  });

  it("distinguishes leaving a Flux reaction unchanged from setting or clearing it", () => {
    const item = { tmdbId: 42, mediaType: "movie", inWatchlist: true };
    expect(v.parse(fluxWatchlistItemSchema, item)).not.toHaveProperty(
      "reaction",
    );
    for (const reaction of ["liked", "loved", "mixed", "not-for-me", null]) {
      expect(
        v.parse(fluxWatchlistItemSchema, { ...item, reaction }).reaction,
      ).toBe(reaction);
    }
    expect(
      v.safeParse(fluxWatchlistItemSchema, { ...item, reaction: "invalid" })
        .success,
    ).toBe(false);
  });

  it("rejects an over-long genrePreference (it is interpolated into the LLM prompt)", () => {
    const ok = v.safeParse(generateRecommendationsArgsSchema, {
      genrePreference: "Action, Drama",
    });
    const tooLong = v.safeParse(generateRecommendationsArgsSchema, {
      genrePreference: "x".repeat(301),
    });
    expect(ok.success).toBe(true);
    expect(tooLong.success).toBe(false);
  });

  it("rejects non-integer or non-positive TMDB ids", () => {
    const base = { listId: "l1", mediaType: "movie" } as const;
    expect(
      v.safeParse(toggleListItemArgsSchema, { ...base, tmdbId: 550 }).success,
    ).toBe(true);
    for (const tmdbId of [0, -1, 1.5]) {
      expect(
        v.safeParse(toggleListItemArgsSchema, { ...base, tmdbId }).success,
      ).toBe(false);
    }
    expect(
      v.safeParse(generateRecommendationsArgsSchema, { excludeTmdbIds: [1.5] })
        .success,
    ).toBe(false);
  });

  it("only accepts the assignable roles and bounds the list", () => {
    const tokenIdentifier = "clerk|user_1";
    expect(
      v.safeParse(setUserRolesArgsSchema, {
        tokenIdentifier,
        roles: ["ai-integrations", "external-redirect", "play-preview"],
      }).success,
    ).toBe(true);
    expect(
      v.safeParse(setUserRolesArgsSchema, {
        tokenIdentifier,
        roles: ["video-player"],
      }).success,
    ).toBe(false);
    expect(
      v.safeParse(setUserRolesArgsSchema, {
        tokenIdentifier,
        roles: Array(4).fill("ai-integrations"),
      }).success,
    ).toBe(false);
  });
});
