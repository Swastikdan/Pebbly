import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { formatTimestamp } from "@/components/recommendations/recommendation-utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { History, Trash2 } from "@/components/ui/hugeicons";
import { queryKeys } from "@/lib/query/keys";
import { mediaDetailRoute } from "@/lib/route-helpers";
import { getSavedDiscovery } from "@/server/fns/discovery";
import {
  deleteRecommendation,
  getRecommendationHistory,
} from "@/server/fns/recommendations";
import { unwrap } from "@/server/schema/common";

export function PastPicks({
  userId,
  activeId,
  clearLink,
}: {
  userId: string;
  activeId?: string;
  clearLink: () => void;
}) {
  const [open, setOpen] = useState(!!activeId);
  const [selected, setSelected] = useState(activeId);
  const [error, setError] = useState(false);
  const history = useQuery({
    queryKey: queryKeys.recommendations.history(userId),
    queryFn: () => unwrap(getRecommendationHistory()),
    enabled: open,
    staleTime: 0,
    gcTime: 0,
  });
  const detail = useQuery({
    queryKey: [...queryKeys.recommendations.history(userId), "entry", selected],
    queryFn: () => unwrap(getSavedDiscovery({ data: selected ?? "" })),
    enabled: open && !!selected,
    gcTime: 0,
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) {
          setSelected(undefined);
          if (activeId) clearLink();
        }
      }}
    >
      <Button variant="ghost" onClick={() => setOpen(true)}>
        <History />
        Past picks
      </Button>
      <DialogPopup
        bottomStickOnMobile
        className="ph-no-capture gap-3 overflow-y-auto p-5"
      >
        <DialogTitle>Past picks</DialogTitle>
        {error && <p role="alert">Couldn't delete those picks.</p>}
        {selected ? (
          <>
            <Button
              className="self-start"
              variant="secondary"
              onClick={() => setSelected(undefined)}
            >
              Back to all picks
            </Button>
            {detail.isPending
              ? "Loading…"
              : !detail.data
                ? "This set is unavailable."
                : detail.data.map((item) => {
                    const id = item.verifiedTmdbId ?? item.tmdbId;
                    return (
                      <div
                        key={item.mediaType + id + item.title}
                        className="border-b pb-3"
                      >
                        {id ? (
                          <Link
                            className="font-medium hover:underline"
                            {...mediaDetailRoute({
                              mediaType: item.mediaType,
                              id,
                            })}
                          >
                            {item.verifiedTitle ?? item.title}
                          </Link>
                        ) : (
                          item.title
                        )}
                        <span className="text-muted-foreground ml-2 text-xs">
                          {item.releaseDate?.slice(0, 4)}
                        </span>
                        {item.reasoning && (
                          <p className="text-muted-foreground mt-1 text-sm">
                            {item.reasoning}
                          </p>
                        )}
                      </div>
                    );
                  })}
          </>
        ) : history.isPending ? (
          "Loading…"
        ) : history.isError ? (
          "Couldn't load past picks."
        ) : !history.data.length ? (
          "Saved sets will appear here."
        ) : (
          history.data.map((row) => (
            <div key={row.id} className="flex items-center gap-2 border-b pb-2">
              <button
                type="button"
                className="min-w-0 flex-1 cursor-pointer text-left hover:underline"
                onClick={() => setSelected(row.id)}
              >
                <span className="block truncate">
                  {row.recommendations.map((r) => r.title).join(", ") ||
                    "Untitled set"}
                </span>
                <span className="text-muted-foreground text-xs">
                  {formatTimestamp(row.createdAt)}
                </span>
              </button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Delete saved set"
                onClick={async () => {
                  if (!window.confirm("Delete this saved set?")) return;
                  setError(false);
                  try {
                    await unwrap(
                      deleteRecommendation({ data: { id: row.id } }),
                    );
                    await history.refetch();
                  } catch {
                    setError(true);
                  }
                }}
              >
                <Trash2 />
              </Button>
            </div>
          ))
        )}
      </DialogPopup>
    </Dialog>
  );
}
