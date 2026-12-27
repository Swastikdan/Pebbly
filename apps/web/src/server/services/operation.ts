import type * as v from "valibot";

import type { AuthUser } from "../auth.server";
import type { Db } from "../db/client";
import type { AuthedFnConfig } from "../fns/rpc";
import type { ApiResult } from "../schema/common";

// Both transports validate inputs and enforce this policy before executing.
// Device operations never receive Clerk claims or administrative privileges.
export function operation<
  S extends v.GenericSchema,
  const C extends Pick<
    AuthedFnConfig,
    "mode" | "guest" | "feature" | "featureDenied" | "rateLimit"
  >,
  R extends ApiResult<unknown>,
>(
  schema: S,
  policy: C,
  run: (ctx: { db: Db; user: AuthUser; data: v.InferOutput<S> }) => Promise<R>,
) {
  return { schema, policy, run };
}
