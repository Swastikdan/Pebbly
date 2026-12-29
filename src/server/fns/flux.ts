import { createServerFn } from "@tanstack/react-start";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import * as v from "valibot";

import type { ApiResult } from "../schema/common";
import { savePlaybackProgress } from "../helpers/playback-progress";
import { fluxPlaybackProgressItemSchema } from "../schema/flux";
import { fluxDeviceTokens, fluxLinkCodes, fluxPlaybackProgress } from "../db/schema";
import {
  generateFluxToken,
  hashFluxToken,
  normalizeUserCode,
} from "../helpers/flux-token";
import { fail, ok } from "../schema/common";
import { authedFn, WRITE_RATE_LIMIT } from "./rpc";

const linkCodeArgsSchema = v.object({
  userCode: v.pipe(v.string(), v.trim(), v.minLength(4), v.maxLength(24)),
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

export type FluxLinkCodeInfo = {
  status: "pending" | "approved" | "expired" | "invalid";
  deviceName: string | null;
  userCode: string | null;
};

export const getFluxLinkCodeInfo = createServerFn({ method: "POST" })
  .validator(linkCodeArgsSchema)
  .handler(({ data }) =>
    authedFn(
      { mode: "require" },
      data,
      async ({ db }): Promise<ApiResult<FluxLinkCodeInfo>> => {
        const normalized = normalizeUserCode(data.userCode);
        if (!normalized) {
          return ok({ status: "invalid", deviceName: null, userCode: null });
        }
        const [row] = await db
          .select({
            userCode: fluxLinkCodes.userCode,
            deviceName: fluxLinkCodes.deviceName,
            expiresAt: fluxLinkCodes.expiresAt,
            approvedAt: fluxLinkCodes.approvedAt,
          })
          .from(fluxLinkCodes)
          .where(eq(fluxLinkCodes.userCode, normalized))
          .limit(1);
        if (!row) {
          return ok({ status: "invalid", deviceName: null, userCode: null });
        }
        if (row.expiresAt < Date.now()) {
          return ok({
            status: "expired",
            deviceName: row.deviceName,
            userCode: row.userCode,
          });
        }
        if (row.approvedAt != null) {
          return ok({
            status: "approved",
            deviceName: row.deviceName,
            userCode: row.userCode,
          });
        }
        return ok({
          status: "pending",
          deviceName: row.deviceName,
          userCode: row.userCode,
        });
      },
    ),
  );

export const approveFluxDeviceCode = createServerFn({ method: "POST" })
  .validator(linkCodeArgsSchema)
  .handler(({ data }) =>
    authedFn(
      { mode: "require", rateLimit: WRITE_RATE_LIMIT },
      data,
      async ({
        db,
        user,
      }): Promise<
        ApiResult<{ summary: FluxDeviceTokenSummary; userCode: string }>
      > => {
        const normalized = normalizeUserCode(data.userCode);
        if (!normalized) {
          return fail(
            "BAD_REQUEST",
            "Enter the 8-character code shown on Flux.",
          );
        }

        const now = Date.now();
        const [existing] = await db
          .select()
          .from(fluxLinkCodes)
          .where(eq(fluxLinkCodes.userCode, normalized))
          .limit(1);
        if (!existing) {
          return fail(
            "NOT_FOUND",
            "That code was not found. Request a new code in Flux.",
          );
        }
        if (existing.expiresAt < now) {
          return fail(
            "CONFLICT",
            "That linking code expired. Request a new code in Flux.",
          );
        }
        if (existing.approvedAt != null || existing.consumedAt != null) {
          return fail("CONFLICT", "That linking code was already approved.");
        }

        const token = generateFluxToken();
        const summary: FluxDeviceTokenSummary = {
          id: crypto.randomUUID(),
          name: existing.deviceName?.trim() || "Flux",
          createdAt: now,
          lastUsedAt: null,
        };
        const updated = await db
          .update(fluxLinkCodes)
          .set({
            userId: user.id,
            issuedToken: token,
            approvedAt: now,
          })
          .where(
            and(
              eq(fluxLinkCodes.id, existing.id),
              isNull(fluxLinkCodes.approvedAt),
              isNull(fluxLinkCodes.consumedAt),
              gt(fluxLinkCodes.expiresAt, now),
            ),
          )
          .returning({ id: fluxLinkCodes.id });

        if (!updated.length) {
          return fail("CONFLICT", "That linking code is no longer valid.");
        }

        await db.insert(fluxDeviceTokens).values({
          id: summary.id,
          userId: user.id,
          tokenHash: await hashFluxToken(token),
          name: summary.name,
          createdAt: summary.createdAt,
        });

        return ok({ summary, userCode: normalized });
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

export const previewCheckpoint = createServerFn({ method: "POST" })
  .validator(v.pick(fluxPlaybackProgressItemSchema, ["tmdbId", "mediaType"]))
  .handler(({ data }) =>
    authedFn(
      { mode: "require", feature: "play-preview" },
      data,
      async ({ db, user }): Promise<ApiResult<{
        position: number;
        season: number | null;
        episode: number | null;
      } | null>> => {
        const [row] = await db
          .select({
            position: fluxPlaybackProgress.position,
            season: fluxPlaybackProgress.season,
            episode: fluxPlaybackProgress.episode,
          })
          .from(fluxPlaybackProgress)
          .where(and(
            eq(fluxPlaybackProgress.userId, user.id),
            eq(fluxPlaybackProgress.tmdbId, data.tmdbId),
            eq(fluxPlaybackProgress.mediaType, data.mediaType),
            eq(fluxPlaybackProgress.played, false),
          ))
          .limit(1);
        return ok(row ?? null);
      },
    ),
  );

export const recordPreview = createServerFn({ method: "POST" })
  .validator(fluxPlaybackProgressItemSchema)
  .handler(({ data }) =>
    authedFn(
      { mode: "require", feature: "play-preview", rateLimit: WRITE_RATE_LIMIT },
      data,
      async ({ db, user }): Promise<ApiResult<boolean>> => {
        const now = Date.now();
        await savePlaybackProgress(db, user.id, data, Math.min(data.updatedAt ?? now, now + 60_000));
        return ok(true);
      },
    ),
  );
