import { createServerFn } from "@tanstack/react-start";
import { and, desc, eq } from "drizzle-orm";
import * as v from "valibot";

import type { ApiResult } from "../schema/common";
import { fluxDeviceTokens } from "../db/schema";
import { generateFluxToken, hashFluxToken } from "../helpers/flux-token";
import { ok } from "../schema/common";
import { authedFn, WRITE_RATE_LIMIT } from "./rpc";

const createArgsSchema = v.object({
  name: v.optional(v.pipe(v.string(), v.maxLength(80))),
});

const revokeArgsSchema = v.object({
  id: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
});

export type FluxDeviceTokenSummary = {
  id: string;
  name: string | null;
  createdAt: number;
  lastUsedAt: number | null;
};

export const createFluxDeviceToken = createServerFn({ method: "POST" })
  .validator(createArgsSchema)
  .handler(({ data }) =>
    authedFn(
      { mode: "require", rateLimit: WRITE_RATE_LIMIT },
      data,
      async ({
        db,
        user,
      }): Promise<
        ApiResult<{ token: string; summary: FluxDeviceTokenSummary }>
      > => {
        const token = generateFluxToken();
        const summary: FluxDeviceTokenSummary = {
          id: crypto.randomUUID(),
          name: data.name?.trim() || "Flux",
          createdAt: Date.now(),
          lastUsedAt: null,
        };
        await db.insert(fluxDeviceTokens).values({
          id: summary.id,
          userId: user.id,
          tokenHash: await hashFluxToken(token),
          name: summary.name,
          createdAt: summary.createdAt,
        });
        return ok({ token, summary });
      },
    ),
  );

export const listFluxDeviceTokens = createServerFn({ method: "POST" }).handler(
  () =>
    authedFn(
      { mode: "require" },
      undefined,
      async ({ db, user }): Promise<ApiResult<FluxDeviceTokenSummary[]>> => {
        const rows = await db
          .select({
            id: fluxDeviceTokens.id,
            name: fluxDeviceTokens.name,
            createdAt: fluxDeviceTokens.createdAt,
            lastUsedAt: fluxDeviceTokens.lastUsedAt,
          })
          .from(fluxDeviceTokens)
          .where(eq(fluxDeviceTokens.userId, user.id))
          .orderBy(desc(fluxDeviceTokens.createdAt));
        return ok(rows);
      },
    ),
);

export const revokeFluxDeviceToken = createServerFn({ method: "POST" })
  .validator(revokeArgsSchema)
  .handler(({ data }) =>
    authedFn(
      { mode: "require", rateLimit: WRITE_RATE_LIMIT },
      data,
      async ({ db, user }): Promise<ApiResult<{ revoked: true }>> => {
        await db
          .delete(fluxDeviceTokens)
          .where(
            and(
              eq(fluxDeviceTokens.id, data.id),
              eq(fluxDeviceTokens.userId, user.id),
            ),
          );
        return ok({ revoked: true });
      },
    ),
  );
