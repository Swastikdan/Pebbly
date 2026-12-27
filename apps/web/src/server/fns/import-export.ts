import { createServerFn } from "@tanstack/react-start";

import { captureServerEvent } from "@/lib/posthog-server";
import { ok } from "../schema/common";
import { importOperation } from "../services/import-watchlist";
import { authedFn } from "./rpc";

export const importWatchlist = createServerFn({ method: "POST" })
  .validator(importOperation.schema)
  .handler(({ data }) =>
    authedFn(importOperation.policy, data, async ({ claims, db, user }) => {
      const result = await importOperation.run({ db, user, data });
      if (!result.ok) return result;
      if (data.final !== false)
        await captureServerEvent(claims.sub, "watchlist_imported", {
          imported_title_count: result.data.imported,
          watched_episode_count: result.data.episodes,
        });
      return ok({ imported: result.data.imported });
    }),
  );
