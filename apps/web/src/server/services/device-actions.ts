import * as v from "valibot";

import { buildVidyUrl, resolvePlaybackMode } from "@/lib/playback";
import {
  changeDiscoveryPreferences,
  readDiscoveryPreferences,
} from "../discovery-preferences";
import { WRITE_RATE_LIMIT } from "../fns/rpc";
import { hasUserFeature } from "../rbac";
import { ok } from "../schema/common";
import { preferenceUpdate } from "../schema/discovery-preferences";
import { mediaIdentityArgsSchema } from "../schema/watchlist";
import { bindDeviceAction } from "./device-policy";
import {
  discoverOperation as discover,
  saveDiscoveryOperation as saveDiscovery,
} from "./discovery";
import { importOperation } from "./import-watchlist";
import {
  getWatchlistActivityOperation as getWatchlistActivity,
  getWatchlistSnapshotsOperation as getWatchlistSnapshots,
  restoreWatchlistSnapshotOperation as restoreWatchlistSnapshot,
  undoWatchlistActivityOperation as undoWatchlistActivity,
} from "./library";
import {
  bulkUpdateListItemsOperation as bulkUpdateListItems,
  cloneCustomListOperation as cloneCustomList,
  updateCustomListOperation as updateCustomList,
} from "./lists";
import { operation } from "./operation";
import {
  deleteRecommendationOperation as deleteRecommendation,
  getRecommendationHistoryOperation as getRecommendationHistory,
} from "./recommendations";
import {
  getReleaseCalendarOperation as getReleaseCalendar,
  getViewingInsightsOperation as getViewingInsights,
  listNotificationsOperation as listNotifications,
  markNotificationReadOperation as markNotificationRead,
  recordWatchSessionOperation as recordWatchSession,
  subscribeToReleaseOperation as subscribeToRelease,
  unsubscribeFromReleaseOperation as unsubscribeFromRelease,
} from "./retention";
import {
  getTasteProfileOperation as getTasteProfile,
  resetTasteProfileOperation as resetTasteProfile,
  updateTasteProfileOperation as updateTasteProfile,
} from "./taste-profile";
import {
  getAllEpisodeProgressOperation as getAllEpisodeProgress,
  markSeasonEpisodesWatchedOperation as markSeasonEpisodesWatched,
} from "./watchlist";

const getPreferences = operation(
  v.object({}),
  { mode: "require" },
  async ({ db, user }) => ok(await readDiscoveryPreferences(db, user.id)),
);
const updatePreferences = operation(
  v.omit(preferenceUpdate, ["account"]),
  { mode: "require", rateLimit: WRITE_RATE_LIMIT },
  async ({ db, user, data }) => changeDiscoveryPreferences(db, user.id, data),
);

const playbackLink = operation(
  v.object({
    ...mediaIdentityArgsSchema.entries,
    season: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0)), 1),
    episode: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1)), 1),
  }),
  { mode: "require" },
  async ({ db, user, data }) => {
    const [preview, external] = await Promise.all([
      hasUserFeature(db, user, "play-preview"),
      hasUserFeature(db, user, "external-redirect"),
    ]);
    const base = import.meta.env.VITE_PUBLIC_EXTERNAL_PLAYER_URL?.replace(
      /\/+$/,
      "",
    );
    const mode = resolvePlaybackMode(preview, external, base);
    if (mode === "iframe")
      return ok(
        buildVidyUrl(data.tmdbId, data.mediaType, data.season, data.episode),
      );
    if (mode !== "redirect" || !base?.startsWith("https://")) return ok(null);
    const suffix =
      data.mediaType === "movie"
        ? `movie/${data.tmdbId}`
        : `tv/${data.tmdbId}/${data.season}/${data.episode}`;
    return ok(`${base}/watch/${suffix}`);
  },
);

// Explicit allowlist. Account export/deletion, device management and admin require Clerk.
export const deviceActions = {
  playbackLink: bindDeviceAction(playbackLink),
  importWatchlist: bindDeviceAction(importOperation),
  getReleaseCalendar: bindDeviceAction(getReleaseCalendar),
  subscribeToRelease: bindDeviceAction(subscribeToRelease),
  unsubscribeFromRelease: bindDeviceAction(unsubscribeFromRelease),
  listNotifications: bindDeviceAction(listNotifications),
  markNotificationRead: bindDeviceAction(markNotificationRead),
  recordWatchSession: bindDeviceAction(recordWatchSession),
  getViewingInsights: bindDeviceAction(getViewingInsights),
  getWatchlistActivity: bindDeviceAction(getWatchlistActivity),
  undoWatchlistActivity: bindDeviceAction(undoWatchlistActivity),
  getWatchlistSnapshots: bindDeviceAction(getWatchlistSnapshots),
  restoreWatchlistSnapshot: bindDeviceAction(restoreWatchlistSnapshot),
  markSeasonEpisodesWatched: bindDeviceAction(markSeasonEpisodesWatched),
  getAllEpisodeProgress: bindDeviceAction(getAllEpisodeProgress),
  updateCustomList: bindDeviceAction(updateCustomList),
  cloneCustomList: bindDeviceAction(cloneCustomList),
  bulkUpdateListItems: bindDeviceAction(bulkUpdateListItems),
  getTasteProfile: bindDeviceAction(getTasteProfile),
  updateTasteProfile: bindDeviceAction(updateTasteProfile),
  resetTasteProfile: bindDeviceAction(resetTasteProfile),
  discover: bindDeviceAction(discover),
  saveDiscovery: bindDeviceAction(saveDiscovery),
  getRecommendationHistory: bindDeviceAction(getRecommendationHistory),
  deleteRecommendation: bindDeviceAction(deleteRecommendation),
  getPreferences: bindDeviceAction(getPreferences),
  updatePreferences: bindDeviceAction(updatePreferences),
};
