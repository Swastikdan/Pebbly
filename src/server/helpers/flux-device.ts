import type { H3Event } from "h3";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import { getHeader } from "h3";

import { getDb } from "@/server/db/client";
import { fluxDeviceTokens, users } from "@/server/db/schema";
import { getEnv } from "@/server/env";
import { hashFluxToken, isFluxToken } from "@/server/helpers/flux-token";

export async function authenticateFluxDevice(event: H3Event) {
  const header = getHeader(event, "authorization");
  if (!header?.toLowerCase().startsWith("bearer ")) return null;
  const token = header.slice(7).trim();
  if (!isFluxToken(token)) return null;

  const db = getDb(getEnv());
  const rows = await db
    .select({
      tokenId: fluxDeviceTokens.id,
      lastUsedAt: fluxDeviceTokens.lastUsedAt,
      user: users,
    })
    .from(fluxDeviceTokens)
    .innerJoin(users, eq(fluxDeviceTokens.userId, users.id))
    .where(eq(fluxDeviceTokens.tokenHash, await hashFluxToken(token)))
    .limit(1);
  const match = rows[0];
  if (!match || match.user.isBanned === true) return null;

  // Parallel watchlist and collection reads should not each write to D1.
  // Check revocation and bans on every request, only coalesce the activity timestamp.
  const now = Date.now();
  const cutoff = now - 60_000;
  if (match.lastUsedAt === null || match.lastUsedAt < cutoff) {
    await db
      .update(fluxDeviceTokens)
      .set({ lastUsedAt: now })
      .where(
        and(
          eq(fluxDeviceTokens.id, match.tokenId),
          or(
            isNull(fluxDeviceTokens.lastUsedAt),
            lt(fluxDeviceTokens.lastUsedAt, cutoff),
          ),
        ),
      );
  }
  return match.user;
}
