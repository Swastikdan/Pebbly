import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";

import type { DiscoveryItem } from "@/domain/discovery";
import { useDiscoverPreferences } from "@/components/discovery/preferences";
import { MediaCard } from "@/components/media-card";
import { MediaSkeletonList } from "@/components/media-skeleton-list";
import { ScrollContainer } from "@/components/scroll-container";
import { Button } from "@/components/ui/button";
import { discoveryKey, emptyDiscoveryFilters } from "@/domain/discovery";
import { discover } from "@/server/fns/discovery";
import { unwrap } from "@/server/schema/common";

export function DiscoverRail() {
  const { enabled, library, revision, loading } = useDiscoverPreferences();
  const [attempt, setAttempt] = useState(0);
  if (loading) return <MediaSkeletonList cardType="horizontal" count={6} />;
  return (
    <section data-private="true" className="ph-no-capture ph-mask w-full">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-h2">Discover</h2>
        <Button variant="link" render={<Link to="/recommendations" />}>
          Help me choose
        </Button>
      </div>
      {/* A fresh mount drops previous results immediately, even during a pending request. */}
      <DiscoverPicks
        key={`${enabled}:${library}:${revision}:${attempt}`}
        privateMode={!enabled}
        retry={() => setAttempt((value) => value + 1)}
      />
    </section>
  );
}

function DiscoverPicks({
  privateMode,
  retry,
}: {
  privateMode: boolean;
  retry: () => void;
}) {
  // Private results stay out of query persistence and background refetches.
  const [items, setItems] = useState<DiscoveryItem[] | "error" | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void unwrap(
      discover({
        data: { filters: emptyDiscoveryFilters, privateMode },
        signal: controller.signal,
      }),
    ).then(
      (result) => {
        if (!controller.signal.aborted) setItems(result.items);
      },
      () => {
        if (!controller.signal.aborted) setItems("error");
      },
    );
    return () => controller.abort();
  }, [privateMode]);

  if (items === null)
    return <MediaSkeletonList cardType="horizontal" count={6} />;
  if (items === "error")
    return (
      <div
        role="status"
        className="text-muted-foreground flex flex-wrap items-center gap-3 text-sm"
      >
        Couldn’t load picks.
        <Button variant="outline" onClick={retry}>
          Try again
        </Button>
      </div>
    );
  if (!items.length)
    return (
      <p className="text-muted-foreground text-sm">
        No picks available right now.
      </p>
    );

  return (
    <ScrollContainer isButtonsVisible>
      <div className="flex gap-4 py-4">
        {items.map((item) => (
          <div
            key={discoveryKey(item)}
            className="w-40 shrink-0 md:w-44 lg:w-48"
          >
            <MediaCard
              id={item.tmdbId}
              title={item.title}
              rating={item.rating}
              image={item.posterPath ?? ""}
              poster_path={item.posterPath}
              media_type={item.mediaType}
              release_date={item.year ? String(item.year) : null}
              card_type="horizontal"
              is_on_homepage
              hideWatchlistButton
            />
            <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
              {item.reason}
            </p>
          </div>
        ))}
      </div>
    </ScrollContainer>
  );
}
