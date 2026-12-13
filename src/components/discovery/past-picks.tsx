import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { formatTimestamp } from "@/components/recommendations/recommendation-utils";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogPopup, DialogTrigger } from "@/components/ui/dialog";
import { History, Trash2 } from "@/components/ui/hugeicons";
import { ModalBody, ModalHeader } from "@/components/ui/modal-parts";
import { IS_DEV_BUILD } from "@/constants";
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
      <DialogTrigger render={<Button variant="secondary" />}>
        <History />
        Past picks
      </DialogTrigger>
      <DialogPopup
        bottomStickOnMobile
        className="ph-no-capture ph-mask max-w-md gap-0 overflow-hidden p-0"
      >
        <ModalHeader title="Past picks" icon={History} />
        <ModalBody
          className={`flex flex-col gap-3 text-sm ${IS_DEV_BUILD ? "max-sm:pb-16" : "max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]"}`}
        >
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
            <div className="rounded-lg border border-dashed px-5 py-9 text-center">
              <History
                className="text-muted-foreground mx-auto mb-2 size-6"
                aria-hidden="true"
              />
              <p className="font-medium">No past picks yet</p>
              <p className="text-muted-foreground mt-1 text-xs">
                Save titles to Pebbly Picks to see the set here.
              </p>
            </div>
          ) : (
            history.data.map((row) => (
              <div
                key={row.id}
                className="hover:bg-muted/50 flex items-center gap-2 rounded-lg border p-2.5"
              >
                <button
                  type="button"
                  className="min-w-0 flex-1 cursor-pointer text-left hover:underline"
                  onClick={() => setSelected(row.id)}
                >
                  <span className="block truncate font-medium">
                    {row.recommendations.map((r) => r.title).join(", ") ||
                      "Untitled set"}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {row.recommendations.length}{" "}
                    {row.recommendations.length === 1 ? "title" : "titles"} ·{" "}
                    {formatTimestamp(row.createdAt)}
                  </span>
                </button>
                <ConfirmDialog
                  trigger={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Delete saved set"
                    >
                      <Trash2 />
                    </Button>
                  }
                  title="Delete this set?"
                  description={`This removes the set saved ${formatTimestamp(row.createdAt)}. Your collections and watchlist stay unchanged.`}
                  action="Delete"
                  onConfirm={async () => {
                    await unwrap(
                      deleteRecommendation({ data: { id: row.id } }),
                    );
                    await history.refetch();
                  }}
                />
              </div>
            ))
          )}
        </ModalBody>
      </DialogPopup>
    </Dialog>
  );
}
