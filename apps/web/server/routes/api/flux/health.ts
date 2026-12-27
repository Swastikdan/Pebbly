import { eventHandler, setResponseHeader, setResponseStatus } from "h3";

import { getEnv } from "@/server/env";

export default eventHandler(async (event) => {
  setResponseHeader(event, "cache-control", "no-store");
  const env = getEnv();
  try {
    await env.DB.prepare("SELECT 1 FROM users LIMIT 1").first();
    return {
      ok: true,
      revision: env.FLUX_REVISION,
      authConfigured: Boolean(env.CLERK_SECRET_KEY),
    };
  } catch {
    setResponseStatus(event, 503);
    return { ok: false };
  }
});
