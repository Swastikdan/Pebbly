import type {
  DiscoveryFilters,
  DiscoveryItem,
  DiscoveryResponse,
  DiscoverySeed,
} from "@/domain/discovery";
import { discoveryKey, emptyDiscoveryFilters } from "@/domain/discovery";

export type Session = {
  filters: DiscoveryFilters;
  result?: DiscoveryResponse;
  prompt?: string;
  topPick?: DiscoveryItem;
  batches: string[][];
  hidden: string[];
  boost: number[];
  avoid: number[];
  completed: boolean;
};
export function initialSession(seeds: DiscoverySeed[] = []): Session {
  const format =
    seeds.length > 1 && seeds[0].mediaType !== seeds[1].mediaType
      ? "either"
      : (seeds[0]?.mediaType ?? "movie");
  return {
    filters: { ...emptyDiscoveryFilters, format, seeds },
    batches: [],
    hidden: [],
    boost: [],
    avoid: [],
    completed: false,
  };
}
export function nextBatch(session: Session): Session {
  const shown = session.result?.items.map(discoveryKey) ?? [];
  return { ...session, batches: [...session.batches, shown].slice(-5) };
}
export function reactToPick(
  session: Session,
  item: DiscoveryItem,
  action: "more" | "less" | "hide",
): Session {
  const key = discoveryKey(item);
  if (action === "more") {
    const { tmdbId, mediaType, title, year } = item;
    return {
      ...session,
      filters: {
        ...session.filters,
        seeds: [{ tmdbId, mediaType, title, year }],
      },
      boost: [...session.boost, ...item.genreIds].slice(-60),
    };
  }
  return {
    ...session,
    topPick:
      session.topPick && discoveryKey(session.topPick) === key
        ? undefined
        : session.topPick,
    hidden: [...session.hidden, key].slice(-60),
    avoid:
      action === "less"
        ? [...session.avoid, ...item.genreIds].slice(-60)
        : session.avoid,
    result: session.result && {
      ...session.result,
      items: session.result.items.filter((row) => discoveryKey(row) !== key),
    },
  };
}
export function acceptResult(
  session: Session,
  result: DiscoveryResponse,
): Session {
  const topPick = result.items[0];
  const prior = session.result?.items ?? [];
  if (
    !session.batches.length &&
    prior.length &&
    !result.clarify &&
    !result.pickOne
  ) {
    // Keep surviving titles in their previous slots when a filter changes.
    const remaining = new Map(
      result.items.map((item) => [discoveryKey(item), item]),
    );
    const slots = Array.from({ length: result.items.length }, (_, index) => {
      const key = prior[index] && discoveryKey(prior[index]);
      const match = remaining.get(key);
      if (match) remaining.delete(key);
      return match;
    });
    const rest = remaining.values();
    const items = slots
      .map((item) => item ?? rest.next().value)
      .filter((item) => item !== undefined);
    result = { ...result, items };
  }
  return { ...session, filters: result.filters, result, topPick };
}
