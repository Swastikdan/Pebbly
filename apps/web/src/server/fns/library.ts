import { createServerFn } from "@tanstack/react-start";

import {
  getWatchlistActivityOperation,
  getWatchlistSnapshotsOperation,
  restoreWatchlistSnapshotOperation,
  undoWatchlistActivityOperation,
} from "../services/library";
import { authedFn } from "./rpc";

export const getWatchlistActivity = createServerFn({ method: "POST" })
  .validator(getWatchlistActivityOperation.schema)
  .handler(({ data }) =>
    authedFn(
      getWatchlistActivityOperation.policy,
      data,
      getWatchlistActivityOperation.run,
    ),
  );

export const undoWatchlistActivity = createServerFn({ method: "POST" })
  .validator(undoWatchlistActivityOperation.schema)
  .handler(({ data }) =>
    authedFn(
      undoWatchlistActivityOperation.policy,
      data,
      undoWatchlistActivityOperation.run,
    ),
  );

export const getWatchlistSnapshots = createServerFn({ method: "POST" })
  .validator(getWatchlistSnapshotsOperation.schema)
  .handler(({ data }) =>
    authedFn(
      getWatchlistSnapshotsOperation.policy,
      data,
      getWatchlistSnapshotsOperation.run,
    ),
  );

export const restoreWatchlistSnapshot = createServerFn({ method: "POST" })
  .validator(restoreWatchlistSnapshotOperation.schema)
  .handler(({ data }) =>
    authedFn(
      restoreWatchlistSnapshotOperation.policy,
      data,
      restoreWatchlistSnapshotOperation.run,
    ),
  );
