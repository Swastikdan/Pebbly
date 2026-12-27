import { createServerFn } from "@tanstack/react-start";
import { and, eq, sql } from "drizzle-orm";

import { getWatchProviders } from "@/lib/queries";
import { releaseSubscriptions, userNotifications } from "../db/schema";
import {
  getReleaseCalendarOperation,
  getViewingInsightsOperation,
  listNotificationsOperation,
  markNotificationReadOperation,
  recordWatchSessionOperation,
  subscribeToReleaseOperation,
  unsubscribeFromReleaseOperation,
} from "../services/retention";
import { authedFn } from "./rpc";

export const getReleaseCalendar = createServerFn({ method: "POST" }).handler(
  () =>
    authedFn(
      getReleaseCalendarOperation.policy,
      {},
      getReleaseCalendarOperation.run,
    ),
);

export const subscribeToRelease = createServerFn({ method: "POST" })
  .validator(subscribeToReleaseOperation.schema)
  .handler(({ data }) =>
    authedFn(
      subscribeToReleaseOperation.policy,
      data,
      subscribeToReleaseOperation.run,
    ),
  );

export const unsubscribeFromRelease = createServerFn({ method: "POST" })
  .validator(unsubscribeFromReleaseOperation.schema)
  .handler(({ data }) =>
    authedFn(
      unsubscribeFromReleaseOperation.policy,
      data,
      unsubscribeFromReleaseOperation.run,
    ),
  );

export const listNotifications = createServerFn({ method: "POST" })
  .validator(listNotificationsOperation.schema)
  .handler(({ data }) =>
    authedFn(
      listNotificationsOperation.policy,
      data,
      listNotificationsOperation.run,
    ),
  );

export const markNotificationRead = createServerFn({ method: "POST" })
  .validator(markNotificationReadOperation.schema)
  .handler(({ data }) =>
    authedFn(
      markNotificationReadOperation.policy,
      data,
      markNotificationReadOperation.run,
    ),
  );

export const recordWatchSession = createServerFn({ method: "POST" })
  .validator(recordWatchSessionOperation.schema)
  .handler(({ data }) =>
    authedFn(
      recordWatchSessionOperation.policy,
      data,
      recordWatchSessionOperation.run,
    ),
  );

export const getViewingInsights = createServerFn({ method: "POST" })
  .validator(getViewingInsightsOperation.schema)
  .handler(({ data }) =>
    authedFn(
      getViewingInsightsOperation.policy,
      data,
      getViewingInsightsOperation.run,
    ),
  );

export async function refreshReleaseAvailability(): Promise<number> {
  const { getDb } = await import("../db/client");
  const { getEnv } = await import("../env");
  const db = getDb(getEnv());
  const subscriptions = await db.select().from(releaseSubscriptions);
  let notifications = 0;
  for (const subscription of subscriptions) {
    try {
      const providers = await getWatchProviders({
        id: subscription.tmdbId,
        type: subscription.mediaType,
      });
      const country = providers.results[subscription.region] ?? {};
      const names = [
        ...(country.flatrate ?? []),
        ...(country.free ?? []),
        ...(country.ads ?? []),
        ...(country.rent ?? []),
        ...(country.buy ?? []),
      ]
        .map((provider) => provider.provider_name)
        .sort();
      const hash = JSON.stringify(names);
      if (
        subscription.availabilityHash &&
        subscription.availabilityHash !== hash &&
        subscription.notifyAvailability
      ) {
        await db
          .insert(userNotifications)
          .values({
            id: crypto.randomUUID(),
            userId: subscription.userId,
            kind: "availability",
            title: `${subscription.title ?? "A saved title"} is now available`,
            body:
              names.length > 0
                ? `Available on ${names.join(", ")}`
                : "Availability changed in your region.",
            dedupeKey: `availability:${subscription.id}:${hash}`,
            createdAt: Date.now(),
          })
          .onConflictDoNothing();
        notifications++;
      }
      await db
        .update(releaseSubscriptions)
        .set({ availabilityHash: hash, lastCheckedAt: Date.now() })
        .where(eq(releaseSubscriptions.id, subscription.id));
    } catch (error) {
      console.error("Failed to refresh release availability", error);
    }
  }
  return notifications;
}

export async function processDueReleaseNotifications(): Promise<number> {
  const { getDb } = await import("../db/client");
  const { getEnv } = await import("../env");
  const db = getDb(getEnv());
  const now = Date.now();
  const due = await db
    .select()
    .from(releaseSubscriptions)
    .where(
      and(
        eq(releaseSubscriptions.notifyRelease, true),
        sql`${releaseSubscriptions.releaseDate} <= ${new Date(now).toISOString().slice(0, 10)}`,
      ),
    );
  let notifications = 0;
  for (const subscription of due) {
    const result = await db
      .insert(userNotifications)
      .values({
        id: crypto.randomUUID(),
        userId: subscription.userId,
        kind: "release",
        title: `${subscription.title ?? "A saved title"} has a release date`,
        body: `It is now available to watch in ${subscription.region}.`,
        dedupeKey: `release:${subscription.id}`,
        createdAt: now,
      })
      .onConflictDoNothing();
    if (result.changes > 0) notifications++;
  }
  return notifications;
}
