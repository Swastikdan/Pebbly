import { useUser } from "@clerk/react";
import { useEffect, useState } from "react";
import { createLazyFileRoute, Link, useLocation } from "@tanstack/react-router";
import * as v from "valibot";

import type { DiscoveryFilters, DiscoverySeed } from "@/domain/discovery";
import { FilterButton, FilterChips } from "@/components/discovery/filters";
import { PastPicks } from "@/components/discovery/past-picks";
import { PosterStack } from "@/components/discovery/poster-stack";
import {
  DiscoverPreferences,
  useDiscoverPreferences,
} from "@/components/discovery/preferences";
import { Results, SavePicks } from "@/components/discovery/results";
import { useDiscovery } from "@/components/discovery/use-discovery";
import { GoBack } from "@/components/go-back";
import { TasteProfileDialog } from "@/components/recommendations/taste-profile-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { ArrowUp, Dices, SlidersHorizontal } from "@/components/ui/hugeicons";
import { discoveryKey, discoverySeedSchema } from "@/domain/discovery";
import { mediaDetailRoute } from "@/lib/route-helpers";

export const Route = createLazyFileRoute("/recommendations")({
  component: DiscoverPage,
});

function DiscoverPage() {
  const { userId } = Route.useLoaderData();
  const { user } = useUser();
  if (!userId || user?.id !== userId) return null;
  return <DiscoverAccount key={userId} userId={userId} />;
}

function DiscoverAccount({ userId }: { userId: string }) {
  const { activeId } = Route.useSearch();
  const navigate = Route.useNavigate();
  const locationSeeds = useLocation({
    select: (location) => location.state.discoverSeeds,
  });
  const [seeds, setSeeds] = useState(() => {
    const parsed = v.safeParse(
      v.pipe(v.array(discoverySeedSchema), v.maxLength(2)),
      locationSeeds,
    );
    return parsed.success ? parsed.output : [];
  });
  useEffect(() => {
    if (locationSeeds)
      void navigate({
        replace: true,
        search: true,
        state: (prev) => ({ ...prev, discoverSeeds: undefined }),
      });
  }, [locationSeeds, navigate]);
  const prefs = useDiscoverPreferences();
  useEffect(() => {
    if (!prefs.loading && seeds.length) setSeeds([]);
  }, [prefs.loading, seeds]);
  const [settings, setSettings] = useState(false);
  const [privateVisit, setPrivateVisit] = useState(false);
  const personalized = prefs.enabled && !privateVisit;
  return (
    <section
      className="ph-no-capture ph-mask mx-auto w-full max-w-5xl px-4 pt-5 pb-24 sm:px-8"
      data-private="true"
    >
      <div className="flex flex-wrap items-center justify-between gap-1">
        <GoBack title="Back" />
        <div className="flex flex-wrap items-center">
          <PastPicks
            userId={userId}
            activeId={activeId}
            clearLink={() => void navigate({ replace: true, search: {} })}
          />
          <Button variant="ghost" onClick={() => setSettings(true)}>
            <SlidersHorizontal />
            Personalize · {personalized ? "On" : "Off"}
          </Button>
        </div>
      </div>
      <Dialog open={settings} onOpenChange={setSettings}>
        <DialogPopup
          bottomStickOnMobile
          className="ph-no-capture overflow-y-auto p-6"
        >
          <DialogTitle>Discover settings</DialogTitle>
          {prefs.enabled && (
            <label className="mt-4 flex items-center gap-2 border-b pb-4 text-sm">
              <input
                type="checkbox"
                checked={privateVisit}
                onChange={(e) => setPrivateVisit(e.target.checked)}
              />
              Use only this request for this visit
            </label>
          )}
          <DiscoverPreferences />
          {personalized && (
            <div className="mt-4">
              <TasteProfileDialog
                trigger={
                  <Button variant="outline">
                    Manage account genre preferences
                  </Button>
                }
              />
            </div>
          )}
        </DialogPopup>
      </Dialog>
      {prefs.loading ? (
        <p role="status" className="py-16 text-center">
          Loading Discover…
        </p>
      ) : (
        <Workspace
          key={`${String(personalized)}:${String(prefs.library)}`}
          seeds={seeds}
          personalized={personalized}
          remember={prefs.remember}
        />
      )}
    </section>
  );
}

const examples: [string, Partial<DiscoveryFilters>][] = [
  ["A feel-good comedy", { genres: ["Comedy"], moods: ["feel-good"] }],
  ["Malayalam thrillers", { language: "ml", genres: ["Thriller"] }],
  ["Sci-fi under two hours", { genres: ["Science Fiction"], maxMinutes: 119 }],
];

function Workspace({
  seeds,
  personalized,
  remember,
}: {
  seeds: DiscoverySeed[];
  personalized: boolean;
  remember: ReturnType<typeof useDiscoverPreferences>["remember"];
}) {
  const flow = useDiscovery(seeds, !personalized);
  const { filters, result, completed } = flow.session;
  const items = result?.items ?? [];
  const intro = !result && !flow.busy;
  return (
    <>
      <div
        className={
          intro
            ? "mx-auto max-w-3xl pt-[clamp(1.5rem,6vh,5rem)]"
            : "mx-auto max-w-3xl pt-8"
        }
      >
        {intro && <PosterStack />}
        <h1
          className={
            intro
              ? "mb-7 text-center text-[clamp(2rem,5vw,3.6rem)] leading-[1.06] font-semibold tracking-tight text-balance"
              : "mb-4 text-2xl font-semibold tracking-tight"
          }
        >
          {intro ? "What do you feel like watching?" : "Discover"}
        </h1>
        <form
          className="bg-card border-border focus-within:border-foreground/50 rounded-2xl border p-2 shadow-sm transition-colors"
          onSubmit={(e) => {
            e.preventDefault();
            flow.submit();
          }}
        >
          <textarea
            aria-label={
              result ? "Refine your picks" : "Describe a movie or show"
            }
            className="block w-full resize-none bg-transparent px-3 py-2 text-base outline-none sm:text-lg"
            autoComplete="off"
            spellCheck={false}
            placeholder={
              result
                ? "Make it lighter, only after 2010…"
                : "Something like Knives Out, but a little lighter…"
            }
            maxLength={500}
            rows={2}
            value={flow.text}
            disabled={flow.busy}
            onChange={(e) => flow.setText(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <div className="flex flex-wrap items-center gap-1">
            <select
              className="bg-secondary h-10 cursor-pointer rounded-lg px-2 text-sm font-medium"
              aria-label="Format"
              value={filters.format}
              onChange={(e) =>
                flow.edit({
                  ...filters,
                  format: e.target.value as DiscoveryFilters["format"],
                })
              }
            >
              <option value="movie">Movies</option>
              <option value="tv">Shows</option>
              <option value="either">Either</option>
            </select>
            <FilterButton filters={filters} apply={flow.refine} />
            {flow.busy ? (
              <Button
                variant="secondary"
                className="ml-auto"
                onClick={flow.cancel}
              >
                Cancel
              </Button>
            ) : (
              <Button className="ml-auto h-10 rounded-xl" type="submit">
                <span className="hidden min-[380px]:inline">
                  {result ? "Update" : "Find picks"}
                </span>
                <ArrowUp />
                <span className="sr-only min-[380px]:hidden">Find picks</span>
              </Button>
            )}
          </div>
        </form>
        {flow.text.trim() && flow.text.length <= 120 && !flow.busy && (
          <div className="mt-1 flex justify-end">
            <Button variant="link" size="sm" onClick={flow.lookup}>
              Look up as a title
            </Button>
          </div>
        )}
        <FilterChips filters={filters} change={flow.edit} />
        {completed && (
          <Button
            variant="secondary"
            className="mt-2"
            onClick={() => flow.refine(filters)}
          >
            Skip completed titles ×
          </Button>
        )}
        {intro && (
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {examples.map(([label, patch]) => (
              <Button
                key={label}
                className="rounded-full"
                variant="outline"
                onClick={() => flow.refine({ ...filters, ...patch })}
              >
                {label}
              </Button>
            ))}
            <Button variant="ghost" onClick={() => flow.refine(filters)}>
              <Dices />
              Surprise me
            </Button>
          </div>
        )}
        <p className="text-muted-foreground mx-auto mt-4 max-w-xl text-center text-xs leading-relaxed">
          Pebbly uses TMDB for titles and may use Cloudflare Workers AI to
          interpret text. Leave out personal details. Requests aren’t saved to
          Past picks.
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-1">
          {flow.undo && (
            <Button variant="ghost" onClick={flow.undo}>
              Undo
            </Button>
          )}
          {(result || filters.seeds.length > 0 || flow.error) && (
            <Button variant="ghost" onClick={flow.reset}>
              Start over
            </Button>
          )}
        </div>
        {flow.error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-center gap-2"
          >
            {flow.error}
            <Button variant="outline" onClick={flow.retry}>
              Retry
            </Button>
          </div>
        )}
        {flow.busy && (
          <p role="status" className="py-5 text-center">
            Finding matches…
          </p>
        )}
        {result?.clarify && (
          <div className="my-5 space-y-3 text-center">
            <p role="status">{result.clarify}</p>
            <div className="flex flex-wrap justify-center gap-2">
              {result.choices?.map((seed) => (
                <div
                  key={discoveryKey(seed)}
                  className="flex flex-wrap items-center gap-2"
                >
                  <Button
                    variant="outline"
                    onClick={() =>
                      flow.refine({
                        ...filters,
                        format: result.lookup ? seed.mediaType : filters.format,
                        seeds: [seed],
                      })
                    }
                  >
                    Like {seed.title} {seed.year} (
                    {seed.mediaType === "movie" ? "Movie" : "TV"})
                  </Button>
                  <Button
                    variant="link"
                    render={
                      <Link
                        {...mediaDetailRoute({
                          mediaType: seed.mediaType,
                          id: seed.tmdbId,
                        })}
                      />
                    }
                  >
                    Open title
                  </Button>
                </div>
              ))}
              {result.checkCompleted && (
                <>
                  <Button onClick={() => flow.refine(filters, "", true)}>
                    Check completed titles once
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => flow.refine(filters)}
                  >
                    Skip check
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
      {result && !result.clarify && !items.length && !flow.busy && (
        <div className="mt-6 text-center">
          <p role="status">
            No more matches. Try removing a filter or starting over.
          </p>
          {filters.maxMinutes && (
            <Button
              className="mt-3"
              variant="outline"
              onClick={() => flow.refine({ ...filters, maxMinutes: undefined })}
            >
              Remove runtime limit
            </Button>
          )}
        </div>
      )}
      {items.length > 0 && (
        <div aria-busy={flow.busy} className="mt-6">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-xl font-semibold" aria-live="polite">
              {flow.single
                ? "Our pick"
                : items.length === 1
                  ? "1 pick"
                  : `${items.length} picks`}
            </h2>
            {items.length > 1 && (
              <Button
                variant="secondary"
                onClick={() => flow.setSingle(!flow.single)}
              >
                {flow.single ? "Show all" : "Pick one for me"}
              </Button>
            )}
            {!flow.single && (
              <SavePicks key={items.map(discoveryKey).join()} items={items} />
            )}
          </div>
          <div
            className={
              flow.single ? "mx-auto max-w-sm [&>div]:grid-cols-1" : ""
            }
          >
            <Results
              items={flow.single ? [flow.session.topPick ?? items[0]] : items}
              feedback={flow.feedback}
              remember={
                personalized
                  ? (item, action) => {
                      remember(item, action);
                      if (action === "hide") flow.feedback(item, "hide");
                    }
                  : undefined
              }
            />
          </div>
          <div className="mt-7 flex justify-center">
            <Button
              disabled={flow.busy}
              variant="secondary"
              onClick={flow.another}
            >
              Another six
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
