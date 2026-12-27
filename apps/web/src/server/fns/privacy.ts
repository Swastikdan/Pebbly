import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { and, eq } from "drizzle-orm";

import type { ApiResult } from "../schema/common";
import {
  accountDeletionRequests,
  aiGenerationJobs,
  aiRecommendations,
  episodeProgress,
  listItems,
  lists,
  recommendationFeedback,
  releaseSubscriptions,
  userNotifications,
  users,
  userTasteProfiles,
  watchItems,
  watchlistActivity,
  watchlistSnapshots,
  watchSessions,
} from "../db/schema";
import { readDiscoveryPreferences } from "../discovery-preferences";
import { fail, ok } from "../schema/common";
import {
  cancelAccountDeletionArgsSchema,
  exportAccountDataArgsSchema,
  requestAccountDeletionArgsSchema,
} from "../schema/library";
import { authedFn, EXPORT_RATE_LIMIT, WRITE_RATE_LIMIT } from "./rpc";

function csvValue(value: unknown): string {
  const text = value == null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  return [
    columns.join(","),
    ...rows.map((row) =>
      columns.map((column) => csvValue(row[column])).join(","),
    ),
  ].join("\n");
}

// Intentional: banned users get FORBIDDEN from authedFn (allowBanned
// defaults to false) and cannot self-serve a data export; a banned account
// must contact support.
export const exportAccountData = createServerFn({ method: "POST" })
  .validator(exportAccountDataArgsSchema)
  .handler(({ data }) =>
    authedFn(
      { mode: "require", rateLimit: EXPORT_RATE_LIMIT },
      data,
      async ({
        db,
        user,
      }): Promise<
        ApiResult<
          | { format: "json"; generatedAt: number; json: string }
          | { format: "csv"; generatedAt: number; csv: string }
        >
      > => {
        setResponseHeader("Cache-Control", "private, no-store");
        const [
          profile,
          watchlist,
          episodes,
          collections,
          collectionItems,
          snapshots,
          activity,
          recommendations,
          feedback,
          tasteProfile,
          subscriptions,
          notifications,
          sessions,
          jobs,
          discoveryPreferences,
        ] = await Promise.all([
          db.select().from(users).where(eq(users.id, user.id)).limit(1),
          db.select().from(watchItems).where(eq(watchItems.userId, user.id)),
          db
            .select()
            .from(episodeProgress)
            .where(eq(episodeProgress.userId, user.id)),
          db.select().from(lists).where(eq(lists.userId, user.id)),
          db.select().from(listItems).where(eq(listItems.userId, user.id)),
          db
            .select()
            .from(watchlistSnapshots)
            .where(eq(watchlistSnapshots.userId, user.id)),
          db
            .select()
            .from(watchlistActivity)
            .where(eq(watchlistActivity.userId, user.id)),
          db
            .select()
            .from(aiRecommendations)
            .where(eq(aiRecommendations.userId, user.id)),
          db
            .select()
            .from(recommendationFeedback)
            .where(eq(recommendationFeedback.userId, user.id)),
          db
            .select()
            .from(userTasteProfiles)
            .where(eq(userTasteProfiles.userId, user.id)),
          db
            .select()
            .from(releaseSubscriptions)
            .where(eq(releaseSubscriptions.userId, user.id)),
          db
            .select()
            .from(userNotifications)
            .where(eq(userNotifications.userId, user.id)),
          db
            .select()
            .from(watchSessions)
            .where(eq(watchSessions.userId, user.id)),
          db
            .select()
            .from(aiGenerationJobs)
            .where(eq(aiGenerationJobs.userId, user.id)),
          data.format === "json" ? readDiscoveryPreferences(db, user.id) : null,
        ]);
        const payload = {
          profile: profile[0] ?? null,
          watchlist,
          episodes,
          collections,
          collectionItems,
          snapshots,
          activity,
          recommendations,
          feedback,
          tasteProfile: tasteProfile[0] ?? null,
          releaseSubscriptions: subscriptions,
          notifications,
          viewingSessions: sessions,
          generationJobs: jobs,
          discoveryPreferences,
        };
        const generatedAt = Date.now();
        if (data.format === "csv") {
          return ok({
            format: "csv",
            generatedAt,
            csv: toCsv(watchlist as unknown as Record<string, unknown>[]),
          });
        }
        return ok({
          format: "json",
          generatedAt,
          json: JSON.stringify(payload, null, 2),
        });
      },
    ),
  );

// Intentional: banned users get FORBIDDEN from authedFn and cannot schedule
// deletion themselves; a banned account must contact support.
export const requestAccountDeletion = createServerFn({ method: "POST" })
  .validator(requestAccountDeletionArgsSchema)
  .handler(({ data }) =>
    authedFn(
      { mode: "require", rateLimit: WRITE_RATE_LIMIT },
      data,
      async ({
        claims,
        db,
        user,
      }): Promise<ApiResult<{ scheduledFor: number }>> => {
        const now = Date.now();
        const scheduledFor = now + 30 * 24 * 60 * 60 * 1000;
        await db
          .insert(accountDeletionRequests)
          .values({
            userId: user.id,
            status: "pending",
            clerkUserId: claims.sub,
            requestedAt: now,
            scheduledFor,
          })
          .onConflictDoUpdate({
            target: accountDeletionRequests.userId,
            set: {
              status: "pending",
              clerkUserId: claims.sub,
              requestedAt: now,
              scheduledFor,
              canceledAt: null,
              completedAt: null,
            },
          });
        return ok({ scheduledFor });
      },
    ),
  );

// Intentional: banned users get FORBIDDEN from authedFn and cannot cancel
// deletion themselves; a banned account must contact support.
export const cancelAccountDeletion = createServerFn({ method: "POST" })
  .validator(cancelAccountDeletionArgsSchema)
  .handler(({ data }) =>
    authedFn(
      { mode: "require", rateLimit: WRITE_RATE_LIMIT },
      data,
      async ({ db, user }): Promise<ApiResult<{ ok: true }>> => {
        const rows = await db
          .select()
          .from(accountDeletionRequests)
          .where(
            and(
              eq(accountDeletionRequests.userId, user.id),
              eq(accountDeletionRequests.status, "pending"),
            ),
          )
          .limit(1);
        if (rows.length === 0)
          return fail("NOT_FOUND", "No pending deletion request");
        await db
          .update(accountDeletionRequests)
          .set({ status: "canceled", canceledAt: Date.now() })
          .where(eq(accountDeletionRequests.userId, user.id));
        return ok({ ok: true });
      },
    ),
  );
