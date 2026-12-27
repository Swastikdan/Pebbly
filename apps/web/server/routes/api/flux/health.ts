import { eventHandler, setResponseHeader, setResponseStatus } from "h3";

import { hasSessionKeys } from "@/server/flux-session.server";
import { getEnv } from "@/server/env";

export default eventHandler(async (event) => {
  setResponseHeader(event, "cache-control", "no-store");
  const env = getEnv();
  try {
    await env.DB.prepare("SELECT 1 FROM users LIMIT 1").first();
    return {
      ok: true,
      revision: env.FLUX_REVISION,
      authConfigured:
        typeof env.FLUX_CLERK_ISSUER === "string"
          ? await hasSessionKeys(env.FLUX_CLERK_ISSUER).catch(() => false)
          : Boolean(env.CLERK_SECRET_KEY),
      managementConfigured: Boolean(env.CLERK_SECRET_KEY),
    };
  } catch {
    setResponseStatus(event, 503);
    return { ok: false };
  }
});
