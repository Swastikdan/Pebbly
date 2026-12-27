import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { and, eq } from "drizzle-orm";
import * as v from "valibot";

import { aiRecommendations } from "../db/schema";
import { parseStoredRecommendations } from "../recommendation-generation";
import { ok } from "../schema/common";
import {
  discoverOperation,
  gate,
  saveDiscoveryOperation,
} from "../services/discovery";
import { authedFn } from "./rpc";

export const discover = createServerFn({ method: "POST" })
  .validator(discoverOperation.schema)
  .handler(({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    return authedFn(discoverOperation.policy, data, discoverOperation.run);
  });

export const saveDiscovery = createServerFn({ method: "POST" })
  .validator(saveDiscoveryOperation.schema)
  .handler(({ data }) =>
    authedFn(saveDiscoveryOperation.policy, data, saveDiscoveryOperation.run),
  );

export const getSavedDiscovery = createServerFn({ method: "POST" })
  .validator(v.pipe(v.string(), v.maxLength(128)))
  .handler(({ data }) =>
    authedFn(gate, data, async ({ db, user }) => {
      setResponseHeader("Cache-Control", "private, no-store");
      const [row] = await db
        .select()
        .from(aiRecommendations)
        .where(
          and(
            eq(aiRecommendations.id, data),
            eq(aiRecommendations.userId, user.id),
          ),
        )
        .limit(1);
      return ok(
        row ? (parseStoredRecommendations(row.recommendations) ?? []) : null,
      );
    }),
  );
