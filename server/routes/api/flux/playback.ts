import { eventHandler, getMethod, readBody, setResponseHeader, setResponseStatus } from "h3";
import * as v from "valibot";

import { buildVidyUrl } from "@/lib/playback";
import { authenticateFluxDevice } from "@/server/helpers/flux-device";
import { hasAuthenticatedFeature } from "@/server/rbac";
import { fluxPlaybackProgressItemSchema } from "@/server/schema/flux";

const target = v.pick(fluxPlaybackProgressItemSchema, [
  "tmdbId", "mediaType", "season", "episode", "position", "duration",
]);

export default eventHandler(async (event) => {
  setResponseHeader(event, "cache-control", "private, no-store");
  const user = await authenticateFluxDevice(event);
  if (!user) {
    setResponseStatus(event, 401);
    return { error: "Link a Pebbly account." };
  }
  const allowed = await hasAuthenticatedFeature(user, "play-preview");
  if (getMethod(event) === "GET") return { allowed };
  if (!allowed) {
    setResponseStatus(event, 403);
    return { error: "Play Preview is disabled." };
  }
  if (getMethod(event) !== "POST") {
    setResponseStatus(event, 405);
    return { error: "Method not allowed." };
  }
  const parsed = v.safeParse(target, await readBody(event).catch(() => null));
  if (!parsed.success || (parsed.output.mediaType === "tv" &&
      (parsed.output.season == null || !parsed.output.episode))) {
    setResponseStatus(event, 400);
    return { error: "Invalid playback target." };
  }
  const { tmdbId, mediaType, season, episode, position, duration } = parsed.output;
  const url = new URL(buildVidyUrl(tmdbId, mediaType, season ?? 1, episode ?? 1));
  // Keep player events bound to the episode requested by Flux.
  for (const key of ["episodeSelector", "nextEpisode", "autoplayNextEpisode"]) {
    url.searchParams.delete(key);
  }
  if (position > 0 && position < duration * 0.95) {
    url.searchParams.set("progress", String(Math.floor(position)));
  }
  return { url: url.href };
});
