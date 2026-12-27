import * as v from "valibot";

import type { AuthUser } from "../auth.server";
import type { Db } from "../db/client";
import type { AuthedFnConfig } from "../fns/rpc";
import type { ApiResult } from "../schema/common";
import { consumeRateLimitBudget } from "../helpers/rate-limit";
import { hasUserFeature } from "../rbac";
import { fail } from "../schema/common";

export function bindDeviceAction<S extends v.GenericSchema>(action: {
  schema: S;
  policy: AuthedFnConfig;
  run: (ctx: {
    user: AuthUser;
    db: Db;
    data: v.InferOutput<S>;
  }) => Promise<ApiResult<unknown>>;
}) {
  return async (db: Db, user: AuthUser, input: unknown) => {
    const { feature, rateLimit, admin } = action.policy;
    if (user.isBanned || admin) return fail("FORBIDDEN", "Access denied.");
    const parsed = v.safeParse(action.schema, input);
    if (!parsed.success) return fail("BAD_REQUEST", "Invalid request.");
    if (feature && !(await hasUserFeature(db, user, feature)))
      return fail("FORBIDDEN", "This feature is disabled for your account.");
    if (rateLimit) {
      const budget = await consumeRateLimitBudget(
        db,
        `${rateLimit.bucket ?? "fnw"}:${user.id}`,
        rateLimit.windowMs,
        rateLimit.max,
      );
      if (!budget.allowed) return fail("RATE_LIMITED", "Try again shortly.");
    }
    return action.run({ db, user, data: parsed.output });
  };
}
