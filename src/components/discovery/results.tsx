import { useState } from "react";
import { Link } from "@tanstack/react-router";

import type { DiscoveryItem } from "@/domain/discovery";
import { Button } from "@/components/ui/button";
import { Dialog, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Bookmark, Check, Film } from "@/components/ui/hugeicons";
import { Image } from "@/components/ui/image";
import { IMAGE_PREFIX } from "@/constants";
import { discoveryKey } from "@/domain/discovery";
import { useToggleWatchlistItem } from "@/hooks/use-watchlist";
import { mediaDetailRoute } from "@/lib/route-helpers";
import { saveDiscovery } from "@/server/fns/discovery";
import { unwrap } from "@/server/schema/common";

export function SavePicks({ items }: { items: DiscoveryItem[] }) {
  const [state, setState] = useState<"idle" | "pending" | "saved" | "error">(
    "idle",
  );
  return (
    <Button
      variant="outline"
      loading={state === "pending"}
      disabled={state === "saved"}
      onClick={async () => {
        setState("pending");
        try {
          await unwrap(
            saveDiscovery({
              data: items.map(
                ({ title, year, mediaType, tmdbId, posterPath, rating }) => ({
                  title,
                  year,
                  mediaType,
                  tmdbId,
                  posterPath,
                  rating,
                }),
              ),
            }),
          );
          setState("saved");
        } catch {
          setState("error");
        }
      }}
    >
      {state === "saved"
        ? "Saved to Past picks"
        : state === "error"
          ? "Retry saving"
          : "Save these picks"}
    </Button>
  );
}

type Actions = {
  feedback: (item: DiscoveryItem, action: "more" | "less" | "hide") => void;
  remember?: (item: DiscoveryItem, action: "like" | "dislike" | "hide") => void;
};
function ResultCard({
  item,
  feedback,
  remember,
}: Actions & { item: DiscoveryItem }) {
  const [details, setDetails] = useState(false);
  const [saved, setSaved] = useState<"idle" | "pending" | "saved" | "error">(
    "idle",
  );
  const save = useToggleWatchlistItem();
  const facts = [
    item.year,
    item.mediaType === "tv"
      ? "TV series"
      : item.runtime
        ? `${item.runtime} min`
        : "Movie",
    item.rating > 0 ? `★ ${item.rating.toFixed(1)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <article className="flex min-w-0 flex-col">
      <button
        className="group cursor-pointer text-left"
        type="button"
        onClick={() => setDetails(true)}
        aria-label={`Details and options for ${item.title}`}
      >
        <div className="bg-muted mb-3 aspect-[2/3] overflow-hidden rounded-xl">
          {item.posterPath ? (
            <Image
              src={IMAGE_PREFIX.SD_POSTER + item.posterPath}
              alt=""
              width={360}
              height={540}
              className="size-full object-cover motion-safe:transition-transform motion-safe:group-hover:scale-[1.025]"
            />
          ) : (
            <div className="flex h-full items-center justify-center">
              <Film className="size-10" />
            </div>
          )}
        </div>
        <h3 className="text-base leading-tight font-semibold text-balance sm:text-xl">
          {item.title}
        </h3>
        <p className="text-muted-foreground mt-1 text-xs sm:text-sm">{facts}</p>
      </button>
      <p className="my-2 flex-1 text-sm leading-snug">{item.reason}</p>
      <div className="flex flex-wrap gap-1">
        <Button
          className="flex-1"
          variant="secondary"
          loading={saved === "pending"}
          disabled={saved === "saved"}
          aria-label={`Save ${item.title} to watchlist`}
          onClick={async () => {
            setSaved("pending");
            try {
              await save(
                {
                  title: item.title,
                  id: String(item.tmdbId),
                  media_type: item.mediaType,
                  rating: item.rating,
                  image: item.posterPath ?? "",
                  release_date: item.year ? String(item.year) : "",
                  overview: item.overview,
                },
                false,
              );
              setSaved("saved");
            } catch {
              setSaved("error");
            }
          }}
        >
          {saved === "saved" ? <Check /> : <Bookmark />}
          {saved === "saved" ? "Saved" : saved === "error" ? "Retry" : "Save"}
        </Button>
        <Button
          className="flex-1"
          variant="outline"
          aria-label={`Options for ${item.title}`}
          onClick={() => setDetails(true)}
        >
          More
        </Button>
      </div>
      <Dialog open={details} onOpenChange={setDetails}>
        <DialogPopup
          bottomStickOnMobile
          className="ph-no-capture gap-3 overflow-y-auto p-5"
        >
          <DialogTitle className="pr-10">{item.title}</DialogTitle>
          <p className="text-muted-foreground text-sm">{facts}</p>
          <p className="text-sm leading-relaxed">{item.overview}</p>
          <p className="text-sm">
            <strong>Why this pick? </strong>
            {item.reason}
          </p>
          <Button
            render={
              <Link
                {...mediaDetailRoute({
                  mediaType: item.mediaType,
                  id: item.tmdbId,
                })}
              />
            }
          >
            Open title
          </Button>
          <h4 className="mt-2 font-medium">Just for this visit</h4>
          <div className="flex flex-wrap gap-2">
            {(["more", "less", "hide"] as const).map((action) => (
              <Button
                key={action}
                variant="secondary"
                onClick={() => {
                  setDetails(false);
                  feedback(item, action);
                }}
              >
                {
                  {
                    more: "More like this",
                    less: "Less like this",
                    hide: "Hide",
                  }[action]
                }
              </Button>
            ))}
          </div>
          {remember && (
            <>
              <h4 className="mt-2 font-medium">Remember for next time</h4>
              <div className="flex flex-wrap gap-2">
                {(["like", "dislike", "hide"] as const).map((action) => (
                  <Button
                    key={action}
                    variant="outline"
                    onClick={() => {
                      setDetails(false);
                      remember(item, action);
                    }}
                  >
                    {
                      { like: "Like", dislike: "Dislike", hide: "Always hide" }[
                        action
                      ]
                    }
                  </Button>
                ))}
              </div>
            </>
          )}
        </DialogPopup>
      </Dialog>
    </article>
  );
}
export function Results({
  items,
  ...actions
}: Actions & { items: DiscoveryItem[] }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 sm:gap-x-6">
      {items.map((item) => (
        <ResultCard key={discoveryKey(item)} item={item} {...actions} />
      ))}
    </div>
  );
}
