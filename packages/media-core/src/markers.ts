export type SkipMarkerKind = "intro" | "recap" | "outro";
export type LearnedSkipKind = "intro" | "recap";
export type SkipMarkers = Record<SkipMarkerKind, { start: number; end: number } | null>;
export type SkipBehaviorAction = "skip" | "watch";

export interface SkipBehaviorState {
  skipCount: number;
  watchCount: number;
  autoSkip: boolean;
}

export type SkipBehaviorMap = Partial<Record<LearnedSkipKind, SkipBehaviorState>>;

export const AUTO_SKIP_THRESHOLD = 3;
export const MAX_SKIP_SCORE = 4;
export const AUTO_SKIP_COUNTDOWN_SECONDS = 4;

export function isLearnedSkipKind(
  kind: SkipMarkerKind | null | undefined,
): kind is LearnedSkipKind {
  return kind === "intro" || kind === "recap";
}

export function normalizeSkipBehavior(
  state?: Partial<SkipBehaviorState> | null,
): SkipBehaviorState {
  const rawSkip =
    typeof state?.skipCount === "number" && Number.isFinite(state.skipCount)
      ? Math.floor(state.skipCount)
      : 0;
  const rawWatch =
    typeof state?.watchCount === "number" && Number.isFinite(state.watchCount)
      ? Math.floor(state.watchCount)
      : 0;
  const skipCount = Math.max(0, Math.min(MAX_SKIP_SCORE, rawSkip));
  const watchCount = Math.max(0, rawWatch);
  return {
    skipCount,
    watchCount,
    autoSkip: skipCount >= AUTO_SKIP_THRESHOLD,
  };
}

/** Update per-series skip/watch state; 3 skips arm auto-skip, watching backs off. */
export function applySkipBehavior(
  current: Partial<SkipBehaviorState> | null | undefined,
  action: SkipBehaviorAction,
): SkipBehaviorState {
  const base = normalizeSkipBehavior(current);
  if (action === "skip") {
    return normalizeSkipBehavior({
      skipCount: Math.min(MAX_SKIP_SCORE, base.skipCount + 1),
      watchCount: base.watchCount,
    });
  }
  const nextSkip = base.skipCount >= AUTO_SKIP_THRESHOLD ? Math.max(0, base.skipCount - 2) : 0;
  return normalizeSkipBehavior({
    skipCount: nextSkip,
    watchCount: base.watchCount + 1,
  });
}

export function watchSegmentLabel(kind: SkipMarkerKind): string {
  return kind === "outro" ? "Watch credits" : `Watch ${kind}`;
}

/** Validate community markers against their kind and the actual local runtime. */
export function validatedSkipMarkers(data: unknown, duration: number | null = null): SkipMarkers {
  const result: SkipMarkers = { intro: null, recap: null, outro: null };
  if (typeof data !== "object" || data === null) return result;
  const segments: Partial<Record<keyof SkipMarkers, unknown>> = data;
  for (const kind of ["intro", "recap", "outro"] as const) {
    const value = segments[kind];
    if (typeof value !== "object" || value === null) continue;
    const marker: Partial<
      Record<"start" | "start_sec" | "start_ms" | "end" | "end_sec" | "end_ms", unknown>
    > = value;
    const start =
      typeof marker.start === "number"
        ? marker.start
        : typeof marker.start_sec === "number"
          ? marker.start_sec
          : typeof marker.start_ms === "number"
            ? marker.start_ms / 1000
            : NaN;
    let end =
      typeof marker.end === "number"
        ? marker.end
        : typeof marker.end_sec === "number"
          ? marker.end_sec
          : typeof marker.end_ms === "number"
            ? marker.end_ms / 1000
            : NaN;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) continue;
    if (duration && (start >= duration || end > duration + 15)) continue;
    if (duration) end = Math.min(end, duration);
    const length = end - start;
    if (length < 5 || length > (kind === "outro" ? 1800 : 600)) continue;
    if (
      (kind === "intro" && start > 1200) ||
      (kind === "recap" && start > 900) ||
      (kind === "outro" && start < (duration ? Math.min(duration / 2, 600) : 600))
    )
      continue;
    result[kind] = { start, end };
  }
  return result;
}
