import {
  eventHandler,
  getMethod,
  readBody,
  setResponseHeader,
  setResponseStatus,
} from "h3";
import * as v from "valibot";

import { getDb } from "@/server/db/client";
import { getEnv } from "@/server/env";
import { authenticateFluxDevice } from "@/server/helpers/flux-device";
import { deviceActions } from "@/server/services/device-actions";

const envelope = v.object({ action: v.string(), data: v.unknown() });
const statuses = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  BAD_REQUEST: 400,
  CONFLICT: 409,
  RATE_LIMITED: 429,
};

export default eventHandler(async (event) => {
  setResponseHeader(event, "cache-control", "private, no-store");
  function error(status: number, message: string) {
    setResponseStatus(event, status);
    return { error: message };
  }
  if (getMethod(event) !== "POST") return error(405, "Method not allowed.");
  const user = await authenticateFluxDevice(event, true);
  if (!user) return error(401, "Invalid Flux device token.");
  const parsed = v.safeParse(envelope, await readBody(event).catch(() => null));
  if (!parsed.success || !Object.hasOwn(deviceActions, parsed.output.action))
    return error(400, "Unknown action.");
  const { action, data } = parsed.output;
  try {
    const result = await deviceActions[action as keyof typeof deviceActions](
      getDb(getEnv()),
      user,
      data,
    );
    if (!result.ok) return error(statuses[result.code], result.message);
    return result;
  } catch {
    return error(500, "Could not complete the request.");
  }
});
