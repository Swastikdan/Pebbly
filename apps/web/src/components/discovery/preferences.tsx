import { useUser } from "@clerk/react";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type {
  DiscoveryChoice,
  PreferenceUpdate,
} from "@/server/schema/discovery-preferences";
import {
  Accordion,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { toast } from "@/lib/notifications";
import { queryKeys } from "@/lib/query/keys";
import {
  getPreferences,
  updatePreferences,
} from "@/server/fns/discovery-preferences";
import { unwrap } from "@/server/schema/common";

const keyFor = queryKeys.recommendations.preferences;
// Share one channel per tab so a local write never invalidates its own response.
// Other tabs only receive an invalidation, never account or title information.
let channel: BroadcastChannel | undefined;
function preferencesChannel() {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined")
    return;
  try {
    channel ??= new BroadcastChannel("pebbly-discover-preferences");
    return channel;
  } catch {
    return undefined;
  }
}

function usePreferences() {
  const { user } = useUser();
  const account = user?.id ?? "";
  const client = useQueryClient();
  const query = useQuery({
    queryKey: keyFor(account),
    queryFn: () =>
      unwrap(getPreferences({ data: { account, includeChoices: false } })),
    enabled: !!account,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: false,
  });
  useEffect(() => {
    const bus = preferencesChannel();
    if (!account || !bus) return;
    const reset = () => {
      void client.resetQueries({ queryKey: keyFor(account), exact: true });
    };
    bus.addEventListener("message", reset);
    return () => bus.removeEventListener("message", reset);
  }, [account, client]);

  const mutation = useMutation({
    mutationFn: (data: PreferenceUpdate) => unwrap(updatePreferences({ data })),
    gcTime: 0,
    retry: false,
    onSuccess: async (next, data) => {
      const queryKey = keyFor(data.account);
      const cached = client.getQueryData<typeof next>(queryKey);
      // A reset broadcast may have cleared or advanced this account while
      // the response was in flight. Never restore that older snapshot.
      if (cached?.revision === data.revision) {
        await client.cancelQueries({ queryKey });
        client.setQueryData<typeof next>(queryKey, (current) =>
          current?.revision === data.revision ? next : current,
        );
      }
      preferencesChannel()?.postMessage("changed");
      if (data.action.type === "remember")
        toast({ title: "Remembered for Discover", type: "success" });
    },
    onError: (_, data) => {
      void client.resetQueries({ queryKey: keyFor(data.account) });
      toast({
        title: "Couldn’t save Discover preferences. Please try again.",
        type: "error",
      });
    },
  });
  const save = (action: PreferenceUpdate["action"]) => {
    if (account && query.data)
      mutation.mutate({ account, action, revision: query.data.revision });
  };
  return {
    query,
    save,
    mutateAsync: mutation.mutateAsync,
    pending: mutation.isPending,
    account,
  };
}

export function useDiscoverPreferences() {
  const {
    query: { data, isPending },
    save,
  } = usePreferences();
  return {
    loading: isPending,
    enabled: data?.enabled ?? false,
    library: data?.library ?? false,
    revision: data?.revision ?? 0,
    remember: (
      item: Omit<DiscoveryChoice, "updatedAt" | "feedback">,
      feedback: DiscoveryChoice["feedback"],
    ) => {
      if (!data?.enabled) return;
      const { mediaType, tmdbId, title, genreIds } = item;
      save({
        type: "remember",
        choice: { mediaType, tmdbId, title, genreIds, feedback },
      });
    },
  };
}

export function PreferenceRow({
  title,
  description,
  enabled,
  onChange,
}: {
  title: string;
  description: string;
  enabled: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-5 py-3">
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="text-muted-foreground mt-0.5 text-xs leading-relaxed">
          {description}
        </p>
      </div>
      <ToggleSwitch enabled={enabled} label={title} onChange={onChange} />
    </div>
  );
}

export function DiscoverPreferences({ onChange }: { onChange?: () => void }) {
  const { query, save, mutateAsync, pending, account } = usePreferences();
  const data = query.data;
  const [expanded, setExpanded] = useState(false);
  // The homepage and collapsed controls never fetch remembered titles.
  const choices = useQuery({
    queryKey: [...keyFor(account), "choices", data?.revision],
    queryFn: async () =>
      (
        await unwrap(
          getPreferences({ data: { account, includeChoices: true } }),
        )
      ).choices,
    enabled: !!account && !!data && expanded,
    gcTime: 0,
    retry: false,
  });
  const previous = useRef(data?.revision);
  useEffect(() => {
    if (previous.current !== undefined && previous.current !== data?.revision)
      onChange?.();
    previous.current = data?.revision;
  }, [data?.revision, onChange]);
  if (!account) return null;
  if (!data)
    return query.isError ? (
      <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
        Retry loading Discover settings
      </Button>
    ) : (
      <p className="text-muted-foreground text-sm">
        Loading Discover settings…
      </p>
    );
  const confirmChange = (type: "reset" | "clear") =>
    mutateAsync({ account, revision: data.revision, action: { type } });
  return (
    <fieldset
      disabled={pending}
      className="ph-no-capture ph-mask min-w-0 divide-y text-sm"
      data-private="true"
    >
      <PreferenceRow
        title="Personalized picks"
        description="Use your genres and remembered choices in Discover and on Home. Turning this off keeps your choices."
        enabled={data.enabled}
        onChange={(value) => save({ type: "enable", value })}
      />
      {data.enabled && (
        <PreferenceRow
          title="Use my watchlist"
          description="Skip completed titles and anything marked “Not for me”."
          enabled={data.library}
          onChange={(value) => save({ type: "library", value })}
        />
      )}
      <Accordion onValueChange={(values) => setExpanded(values.length > 0)}>
        <AccordionItem>
          <AccordionTrigger className="py-3">
            Remembered choices
          </AccordionTrigger>
          <AccordionPanel>
            {!expanded ? null : choices.isError ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void choices.refetch()}
              >
                Retry loading choices
              </Button>
            ) : !choices.data ? (
              <p>Loading choices…</p>
            ) : choices.data.length === 0 ? (
              <p className="text-muted-foreground mt-2">
                No remembered choices yet.
              </p>
            ) : (
              <>
                <ul className="mt-2 max-h-64 divide-y overflow-y-auto">
                  {choices.data.map((item) => (
                    <li
                      key={item.mediaType + item.tmdbId}
                      className="flex items-center justify-between gap-3 py-2"
                    >
                      <div className="min-w-0 break-words">
                        {item.title}
                        <div className="text-muted-foreground text-xs">
                          {item.mediaType === "tv" ? "TV" : "Movie"} ·{" "}
                          {
                            {
                              like: "Liked",
                              dislike: "Disliked",
                              hide: "Hidden",
                            }[item.feedback]
                          }{" "}
                          · {new Date(item.updatedAt).toLocaleDateString()}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Remove ${item.title} from remembered choices`}
                        onClick={() =>
                          save({
                            type: "remove",
                            mediaType: item.mediaType,
                            tmdbId: item.tmdbId,
                          })
                        }
                      >
                        Remove
                      </Button>
                    </li>
                  ))}
                </ul>

                <ConfirmDialog
                  trigger={
                    <Button variant="outline" size="sm">
                      Clear all
                    </Button>
                  }
                  title="Clear remembered choices?"
                  description="Discover will forget your likes, dislikes and hidden titles. Your watchlist stays unchanged."
                  action="Clear all"
                  onConfirm={() => confirmChange("clear")}
                />
              </>
            )}
          </AccordionPanel>
        </AccordionItem>
      </Accordion>
      <div className="pt-3">
        <ConfirmDialog
          trigger={
            <Button variant="outline" size="sm" disabled={!data.revision}>
              Reset Discover
            </Button>
          }
          title="Reset Discover?"
          description="This turns off personalization and clears remembered choices. Your watchlist, collections, past picks and account preferences stay unchanged."
          action="Reset Discover"
          onConfirm={() => confirmChange("reset")}
        />
      </div>
    </fieldset>
  );
}
