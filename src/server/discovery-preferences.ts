import { and, eq, or, sql } from "drizzle-orm";

import type { Db } from "./db/client";
import type { PreferenceUpdate } from "./schema/discovery-preferences";
import type { AdventureLevel } from "./schema/taste-profile";
import { GENRE_LIST } from "@/constants";
import {
  discoveryPreferences as prefs,
  userTasteProfiles as taste,
  watchItems as watch,
} from "./db/schema";
import { fail, ok } from "./schema/common";

type Preferences = Omit<typeof prefs.$inferSelect, "userId">;

export async function readDiscoveryPreferences(
  db: Db,
  userId: string,
  includeChoices = true,
): Promise<Preferences> {
  const [row] = await db
    .select({
      enabled: prefs.enabled,
      library: prefs.library,
      revision: prefs.revision,
      choices: includeChoices
        ? prefs.choices
        : sql`'[]'`.mapWith(prefs.choices),
    })
    .from(prefs)
    .where(eq(prefs.userId, userId));
  return row ?? { enabled: false, library: false, revision: 0, choices: [] };
}

export async function changeDiscoveryPreferences(
  db: Db,
  userId: string,
  { action, revision }: Pick<PreferenceUpdate, "action" | "revision">,
) {
  const current = await readDiscoveryPreferences(db, userId);
  const conflict = fail(
    "CONFLICT",
    "Discover preferences changed. Please try again.",
  );
  if (current.revision !== revision) return conflict;
  const next = { ...current, revision: revision + 1 };
  if (action.type === "reset") {
    next.enabled = false;
    next.library = false;
    next.choices = [];
  } else if (action.type === "enable") {
    next.enabled = action.value;
    if (!action.value) next.library = false;
  } else if (action.type === "clear") {
    next.choices = [];
  } else if (action.type === "remove") {
    next.choices = current.choices.filter(
      (c) => c.tmdbId !== action.tmdbId || c.mediaType !== action.mediaType,
    );
  } else {
    if (!current.enabled)
      return fail("FORBIDDEN", "Enable personalization first.");
    if (action.type === "library") next.library = action.value;
    else {
      const item = action.choice;
      next.choices = [
        { ...item, updatedAt: Date.now() },
        ...current.choices.filter(
          (c) => c.tmdbId !== item.tmdbId || c.mediaType !== item.mediaType,
        ),
      ];
    }
  }
  // Retain a revision after reset. An older tab must never restore consent
  // or overwrite a choice, even after the account opts back in.
  const written =
    revision === 0
      ? await db
          .insert(prefs)
          .values({ userId, ...next })
          .onConflictDoNothing()
          .returning({ revision: prefs.revision })
      : await db
          .update(prefs)
          .set(next)
          .where(and(eq(prefs.userId, userId), eq(prefs.revision, revision)))
          .returning({ revision: prefs.revision });
  return written.length ? ok(next) : conflict;
}

export async function getDiscoverySignals(
  db: Db,
  userId: string,
  options: { privateMode: boolean; checkCompleted: boolean },
) {
  const preferredGenres: number[] = [];
  const dislikedGenres: number[] = [];
  const dislikedThemes: string[] = [];
  const avoidTitles: string[] = [];
  let adventureLevel: AdventureLevel = "balanced";
  const excluded = new Set<string>();
  const empty = {
    preferredGenres,
    dislikedGenres,
    dislikedThemes,
    avoidTitles,
    adventureLevel,
    excluded: [],
    enabled: false,
  };
  // Personalization off and "use only this request" both send privateMode.
  // The separate one-time permission only allows the completed-ID query.
  if (options.privateMode && !options.checkCompleted) return empty;

  const [active] = options.privateMode
    ? []
    : await db
        .select({
          library: prefs.library,
          choices: prefs.choices,
          revision: prefs.revision,
        })
        .from(prefs)
        .where(and(eq(prefs.userId, userId), eq(prefs.enabled, true)));
  if (active) {
    const [profile] = await db
      .select({
        adventureLevel: taste.adventureLevel,
        preferred: taste.preferredGenres,
        disliked: taste.dislikedGenres,
        dislikedThemes: taste.dislikedThemes,
        avoidTitles: taste.avoidTitles,
      })
      .from(taste)
      .where(eq(taste.userId, userId));
    if (profile?.adventureLevel) adventureLevel = profile.adventureLevel;
    if (profile?.dislikedThemes?.length)
      dislikedThemes.push(...profile.dislikedThemes);
    if (profile?.avoidTitles?.length) avoidTitles.push(...profile.avoidTitles);
    for (const genre of GENRE_LIST) {
      if (profile?.preferred.includes(genre.name))
        preferredGenres.push(genre.id);
      if (profile?.disliked.includes(genre.name)) dislikedGenres.push(genre.id);
    }
    for (const choice of active.choices) {
      if (choice.feedback === "hide")
        excluded.add(`${choice.mediaType}:${choice.tmdbId}`);
      else
        (choice.feedback === "like" ? preferredGenres : dislikedGenres).push(
          ...choice.genreIds,
        );
    }
  }
  if (active?.library || options.checkCompleted) {
    // Watch items have no verified genre IDs. Only the explicit negative
    // reaction rules out a title. Completion never implies a positive rating.
    const done = eq(watch.progressStatus, "done");
    const rows = await db
      .select({ mediaType: watch.mediaType, tmdbId: watch.tmdbId })
      .from(watch)
      .where(
        and(
          eq(watch.userId, userId),
          active?.library ? or(done, eq(watch.reaction, "not-for-me")) : done,
        ),
      );
    for (const row of rows) excluded.add(`${row.mediaType}:${row.tmdbId}`);
  }
  if (active) {
    const [stillActive] = await db
      .select({ revision: prefs.revision })
      .from(prefs)
      .where(
        and(eq(prefs.userId, userId), eq(prefs.revision, active.revision)),
      );
    if (!stillActive)
      return {
        preferredGenres: [],
        dislikedGenres: [],
        dislikedThemes: [],
        avoidTitles: [],
        adventureLevel: "balanced" as const,
        excluded: [],
        enabled: false,
      };
  }
  return {
    preferredGenres,
    dislikedGenres,
    dislikedThemes,
    avoidTitles,
    adventureLevel,
    excluded: [...excluded],
    enabled: !!active,
  };
}
