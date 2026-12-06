import { and, eq, isNotNull, isNull } from "drizzle-orm";
import {
  eventHandler,
  getMethod,
  readBody,
  setResponseHeader,
  setResponseStatus,
} from "h3";
import * as v from "valibot";

import { getDb } from "@/server/db/client";
import { fluxLinkCodes } from "@/server/db/schema";
import { getEnv } from "@/server/env";
import { hashFluxToken } from "@/server/helpers/flux-token";
import { fluxDeviceTokenPollSchema } from "@/server/schema/flux";

export default eventHandler(async (event) => {
  if (getMethod(event) !== "POST") {
    setResponseStatus(event, 405);
    return { error: "Method not allowed." };
  }
  setResponseHeader(event, "cache-control", "no-store");

  const parsed = v.safeParse(
    fluxDeviceTokenPollSchema,
    await readBody(event).catch(() => null),
  );
  if (!parsed.success) {
    setResponseStatus(event, 400);
    return { status: "invalid", error: "Invalid device code." };
  }

  const db = getDb(getEnv());
  const deviceCodeHash = await hashFluxToken(parsed.output.deviceCode);
  const [row] = await db
    .select()
    .from(fluxLinkCodes)
    .where(eq(fluxLinkCodes.deviceCodeHash, deviceCodeHash))
    .limit(1);

  const now = Date.now();
  if (!row || row.expiresAt < now) {
    setResponseStatus(event, 400);
    return {
      status: "expired_token",
      error: "This linking code expired. Request a new code in Flux.",
    };
  }
  if (row.consumedAt != null) {
    setResponseStatus(event, 400);
    return {
      status: "consumed",
      error: "This linking code was already used.",
    };
  }
  if (!row.approvedAt || !row.issuedToken) {
    return { status: "authorization_pending" };
  }

  // Atomically consume the issued token so only the polling caller receives it once.
  const consumed = await db
    .update(fluxLinkCodes)
    .set({ issuedToken: null, consumedAt: now })
    .where(
      and(
        eq(fluxLinkCodes.id, row.id),
        isNull(fluxLinkCodes.consumedAt),
        isNotNull(fluxLinkCodes.issuedToken),
      ),
    )
    .returning({ issuedToken: fluxLinkCodes.issuedToken });

  const token = consumed[0]?.issuedToken;
  if (!token) {
    setResponseStatus(event, 400);
    return {
      status: "consumed",
      error: "This linking code was already used.",
    };
  }

  return { status: "approved", token };
});
