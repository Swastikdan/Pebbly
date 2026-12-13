import { Link } from "@tanstack/react-router";

import type { DiscoveryItem } from "@/domain/discovery";
import { MediaCard } from "@/components/media-card";
import { Button } from "@/components/ui/button";
import { ChevronDown, Sparkles } from "@/components/ui/hugeicons";
import { MediaGrid } from "@/components/ui/media-grid";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/ui/menu";
import { discoveryKey } from "@/domain/discovery";

export function PebblyPicksLink({
  listId,
  privateVisit,
}: {
  listId?: string;
  privateVisit: boolean;
}) {
  if (privateVisit) {
    return (
      <span className="text-muted-foreground text-xs">
        Private visit · Not saved
      </span>
    );
  }
  if (!listId) return null;
  return (
    <Button
      size="sm"
      variant="secondary"
      className="gap-1.5 text-xs"
      render={<Link to="/c/$id/{-$slug}" params={{ id: listId }} />}
    >
      <Sparkles aria-hidden="true" className="size-3.5" />
      Added to Pebbly Picks
    </Button>
  );
}

type Actions = {
  feedback: (item: DiscoveryItem, action: "more" | "less" | "hide") => void;
  remember?: (item: DiscoveryItem, action: "like" | "dislike" | "hide") => void;
};

export function Results({
  items,
  feedback,
  remember,
}: Actions & { items: DiscoveryItem[] }) {
  return (
    <MediaGrid stagger className="gap-y-5 py-0">
      {items.map((item) => (
        <article
          key={discoveryKey(item)}
          className="flex w-full max-w-48 min-w-0 flex-col [&>div:first-child]:w-full"
        >
          <MediaCard
            card_type="horizontal"
            id={item.tmdbId}
            media_type={item.mediaType}
            title={item.title}
            image={item.posterPath ?? ""}
            rating={item.rating}
            release_date={item.year ? String(item.year) : null}
            overview={item.overview}
          />
          <p className="text-muted-foreground my-1 flex-1 text-xs leading-relaxed">
            {item.reason}
          </p>
          <Menu>
            <MenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="xs"
                  className="-ml-2 self-start"
                  aria-label={`Feedback for ${item.title}`}
                />
              }
            >
              Feedback <ChevronDown />
            </MenuTrigger>
            <MenuPopup align="start" className="ph-no-capture ph-mask w-48">
              <p className="text-muted-foreground px-2 py-1.5 text-xs">
                This visit
              </p>
              <MenuItem onClick={() => feedback(item, "more")}>
                More like this
              </MenuItem>
              <MenuItem onClick={() => feedback(item, "less")}>
                Less like this
              </MenuItem>
              <MenuItem onClick={() => feedback(item, "hide")}>Hide</MenuItem>
              {remember && (
                <>
                  <p className="text-muted-foreground mt-1 border-t px-2 py-1.5 text-xs">
                    Remember for next time
                  </p>
                  <MenuItem onClick={() => remember(item, "like")}>
                    Like
                  </MenuItem>
                  <MenuItem onClick={() => remember(item, "dislike")}>
                    Dislike
                  </MenuItem>
                  <MenuItem onClick={() => remember(item, "hide")}>
                    Always hide
                  </MenuItem>
                </>
              )}
            </MenuPopup>
          </Menu>
        </article>
      ))}
    </MediaGrid>
  );
}
