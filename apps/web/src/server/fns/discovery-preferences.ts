import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";

import {
  changeDiscoveryPreferences,
  readDiscoveryPreferences,
} from "../discovery-preferences";
import { fail, ok } from "../schema/common";
import {
  preferenceRead,
  preferenceUpdate,
} from "../schema/discovery-preferences";
import { authedFn, WRITE_RATE_LIMIT } from "./rpc";

export const getPreferences = createServerFn({ method: "POST" })
  .validator(preferenceRead)
  .handler(({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    return authedFn({ mode: "require" }, data, async ({ db, user, claims }) => {
      if (claims.sub !== data.account)
        return fail("FORBIDDEN", "Account changed.");
      try {
        return ok(
          await readDiscoveryPreferences(db, user.id, data.includeChoices),
        );
      } catch {
        return fail("BAD_REQUEST", "Could not load Discover preferences.");
      }
    });
  });

export const updatePreferences = createServerFn({ method: "POST" })
  .validator(preferenceUpdate)
  .handler(({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    return authedFn(
      { mode: "require", rateLimit: WRITE_RATE_LIMIT },
      data,
      async ({ db, user, claims }) => {
        if (claims.sub !== data.account)
          return fail("FORBIDDEN", "Account changed.");
        // Keep database errors (which may contain title parameters) out of telemetry.
        try {
          const result = await changeDiscoveryPreferences(db, user.id, data);
          return result.ok ? ok({ ...result.data, choices: [] }) : result;
        } catch {
          return fail("BAD_REQUEST", "Could not save Discover preferences.");
        }
      },
    );
  });
