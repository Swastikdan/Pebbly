import { lt } from "drizzle-orm";
import {
  eventHandler,
  getMethod,
  getRequestURL,
  readBody,
  setResponseHeader,
  setResponseStatus,
} from "h3";
import * as v from "valibot";

import { getDb } from "@/server/db/client";
import { fluxLinkCodes } from "@/server/db/schema";
import { getEnv } from "@/server/env";
import {
  FLUX_LINK_TTL_MS,
  generateDeviceCode,
  generateUserCode,
  hashFluxToken,
} from "@/server/helpers/flux-token";
import { fluxDeviceCodeStartSchema } from "@/server/schema/flux";

export default eventHandler(async (event) => {
  if (getMethod(event) !== "POST") {
    setResponseStatus(event, 405);
    return { error: "Method not allowed." };
  }
  setResponseHeader(event, "cache-control", "no-store");

  const parsed = v.safeParse(
    fluxDeviceCodeStartSchema,
    (await readBody(event).catch(() => ({}))) ?? {},
  );
  if (!parsed.success) {
    setResponseStatus(event, 400);
    return { error: "Invalid link request." };
  }

  const db = getDb(getEnv());
  const now = Date.now();
  // Clean up expired challenges beyond a grace window so stale rows do not accumulate.
  await db
    .delete(fluxLinkCodes)
    .where(lt(fluxLinkCodes.expiresAt, now - 3600_000));

  const deviceCode = generateDeviceCode();
  const deviceCodeHash = await hashFluxToken(deviceCode);
  const deviceName = parsed.output.deviceName?.trim() || "Flux";
  const expiresAt = now + FLUX_LINK_TTL_MS;

  let userCode = generateUserCode();
  let inserted = false;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await db.insert(fluxLinkCodes).values({
        id: crypto.randomUUID(),
        deviceCodeHash,
        userCode,
        deviceName,
        createdAt: now,
        expiresAt,
      });
      inserted = true;
      break;
    } catch {
      userCode = generateUserCode();
    }
  }
  if (!inserted) {
    setResponseStatus(event, 500);
    return { error: "Could not start device linking. Try again." };
  }

  const origin = getRequestURL(event).origin;
  return {
    deviceCode,
    userCode,
    verificationUrl: `${origin}/connect-flux?code=${encodeURIComponent(userCode)}`,
    expiresIn: Math.floor(FLUX_LINK_TTL_MS / 1000),
    interval: 2,
  };
});
