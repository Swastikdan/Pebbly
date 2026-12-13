import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { safeParse } from "valibot";

import type { DiscoverySeed } from "@/domain/discovery";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { discoveryKey, discoverySeedSchema } from "@/domain/discovery";
import { usePermissions } from "@/hooks/use-permissions";

export function FindSimilar({
  getTitles,
}: {
  getTitles: () => DiscoverySeed[];
}) {
  const { isSignedIn, loading, hasFeature } = usePermissions();
  if (!isSignedIn || loading || !hasFeature("ai-recommendations")) return null;

  return (
    <Dialog>
      <DialogTrigger
        render={<Button variant="outline" className="ph-no-capture text-xs" />}
      >
        Find similar
      </DialogTrigger>
      <DialogPopup
        data-private="true"
        bottomStickOnMobile
        className="ph-no-capture ph-mask"
      >
        <TitlePicker getTitles={getTitles} />
      </DialogPopup>
    </Dialog>
  );
}

function TitlePicker({ getTitles }: { getTitles: () => DiscoverySeed[] }) {
  const navigate = useNavigate();
  const [keys, setKeys] = useState<string[]>([]);
  const unique = new Map<string, DiscoverySeed>();
  for (const item of getTitles()) {
    const result = safeParse(discoverySeedSchema, item);
    if (result.success) unique.set(discoveryKey(result.output), result.output);
  }
  const titles = Array.from(unique.values());
  const selected = titles.filter((title) => keys.includes(discoveryKey(title)));

  return (
    <>
      <DialogHeader>
        <DialogTitle>Find similar titles</DialogTitle>
        <DialogDescription>
          Choose one or two titles from this page. Only the titles you select
          will be sent to Discover as references for this request.
        </DialogDescription>
      </DialogHeader>
      <div className="max-h-[50dvh] overflow-y-auto px-4 pb-3">
        {!titles.length && (
          <p className="text-muted-foreground px-2 text-sm">
            No titles on this page can be used as references.
          </p>
        )}
        {titles.map((seed) => {
          const key = discoveryKey(seed);
          const checked = keys.includes(key);
          return (
            <label
              key={key}
              className="hover:bg-accent flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm has-disabled:cursor-default has-disabled:opacity-50"
            >
              <input
                type="checkbox"
                className="accent-primary size-4 shrink-0"
                checked={checked}
                disabled={!checked && selected.length >= 2}
                onChange={() =>
                  setKeys(
                    checked ? keys.filter((id) => id !== key) : [...keys, key],
                  )
                }
              />
              <span className="min-w-0 flex-1 break-words">
                {seed.title}
                {seed.year && ` (${seed.year})`}
              </span>
              <span className="text-muted-foreground text-xs">
                {seed.mediaType === "movie" ? "Movie" : "Series"}
              </span>
            </label>
          );
        })}
      </div>
      <DialogFooter className="items-center justify-between sm:justify-between">
        <span aria-live="polite" className="text-muted-foreground text-sm">
          {selected.length} of 2 selected
        </span>
        <Button
          disabled={!selected.length}
          onClick={() =>
            void navigate({
              to: "/recommendations",
              state: { discoverSeeds: selected },
            })
          }
        >
          Find similar
        </Button>
      </DialogFooter>
    </>
  );
}
