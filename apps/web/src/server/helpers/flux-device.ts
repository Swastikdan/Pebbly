import type { H3Event } from "h3";
import { eq } from "drizzle-orm";
import { getHeader } from "h3";

import { getDb } from "@/server/db/client";
import { fluxDeviceTokens, users } from "@/server/db/schema";
import { getEnv } from "@/server/env";
import {
  hashFluxToken,
  isFluxToken,
  TRACKING_PREFIX,
} from "@/server/helpers/flux-token";

export async function authenticateFluxDevice(event: H3Event, tracking = false) {
  const header = getHeader(event, "authorization");
  if (!header?.toLowerCase().startsWith("bearer ")) return null;
  const token = header.slice(7).trim();
  if (tracking && !token.startsWith(TRACKING_PREFIX)) return null;
  if (!isFluxToken(token)) return null;

  const db = getDb(getEnv());
  const rows = await db
    .select({ tokenId: fluxDeviceTokens.id, user: users })
    .from(fluxDeviceTokens)
    .innerJoin(users, eq(fluxDeviceTokens.userId, users.id))
    .where(eq(fluxDeviceTokens.tokenHash, await hashFluxToken(token)))
    .limit(1);
  const match = rows[0];
  if (!match || match.user.isBanned === true) return null;

  await db
    .update(fluxDeviceTokens)
    .set({ lastUsedAt: Date.now() })
    .where(eq(fluxDeviceTokens.id, match.tokenId));
  return match.user;
}
