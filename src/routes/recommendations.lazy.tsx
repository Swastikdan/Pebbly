import { useUser } from "@clerk/react";
import { useEffect, useState } from "react";
import {
  createLazyFileRoute,
  Link,
  useCanGoBack,
  useLocation,
} from "@tanstack/react-router";
import * as v from "valibot";

import type { DiscoveryFilters, DiscoverySeed } from "@/domain/discovery";
import {
  CountSelect,
  FilterButton,
  FilterChips,
  FormatSelect,
} from "@/components/discovery/filters";
import { PastPicks } from "@/components/discovery/past-picks";
import { PosterStack } from "@/components/discovery/poster-stack";
import {
  DiscoverPreferences,
  PreferenceRow,
  useDiscoverPreferences,
} from "@/components/discovery/preferences";
import { PebblyPicksLink, Results } from "@/components/discovery/results";
import { useDiscovery } from "@/components/discovery/use-discovery";
import { GoBack } from "@/components/go-back";
import { TasteProfileDialog } from "@/components/recommendations/taste-profile-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogPopup } from "@/components/ui/dialog";
import { Dices, Sparkles, UserCog } from "@/components/ui/hugeicons";
import { ModalBody, ModalHeader } from "@/components/ui/modal-parts";
import { Spinner } from "@/components/ui/spinner";
import { IS_DEV_BUILD } from "@/constants";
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
  const canGoBack = useCanGoBack();
  const navigate = Route.useNavigate();
  const locationSeeds = useLocation({
    select: (location) => location.state?.discoverSeeds,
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
      className="ph-no-capture ph-mask mx-auto flex min-h-dvh w-full max-w-7xl flex-col p-5 pb-16"
      data-private="true"
    >
      <div className="flex items-center justify-between gap-2">
        <GoBack title="Back" link={canGoBack ? undefined : "/"} />
        <div className="flex items-center gap-2">
          <PastPicks
            userId={userId}
            activeId={activeId}
            clearLink={() => void navigate({ replace: true, search: {} })}
          />
          <Button
            variant="secondary"
            className="max-sm:size-9 max-sm:p-0"
            aria-label={`Personalize Discover, ${personalized ? "on" : "off"}`}
            onClick={() => setSettings(true)}
          >
            <UserCog aria-hidden="true" />
            <span className="hidden sm:inline">Personalize</span>
            {personalized && (
              <span className="bg-success-foreground size-1.5 rounded-full" />
            )}
          </Button>
        </div>
      </div>
      <Dialog open={settings} onOpenChange={setSettings}>
        <DialogPopup
          bottomStickOnMobile
          className="ph-no-capture ph-mask max-w-md gap-0 overflow-hidden p-0"
        >
          <ModalHeader icon={UserCog} title="Personalize Discover" />
          <ModalBody
            className={`pt-1 ${IS_DEV_BUILD ? "max-sm:pb-16" : "max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]"}`}
          >
            {prefs.enabled && (
              <div className="border-b">
                <PreferenceRow
                  title="Private visit"
                  description="Ignore my preferences and watchlist for this visit."
                  enabled={privateVisit}
                  onChange={setPrivateVisit}
                />
              </div>
            )}
            <DiscoverPreferences />
            <div className="mt-3">
              <TasteProfileDialog
                trigger={
                  <Button variant="secondary" size="sm" className="gap-1.5">
                    <Sparkles aria-hidden="true" className="size-3.5" />
                    Open AI Taste Profile
                  </Button>
                }
              />
            </div>
          </ModalBody>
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
          privateVisit={privateVisit}
          remember={prefs.remember}
        />
      )}
    </section>
  );
}

function examples(
  format: DiscoveryFilters["format"],
): [string, Partial<DiscoveryFilters>][] {
  return [
    ["A feel-good comedy", { genres: ["Comedy"], moods: ["feel-good"] }],
    format === "tv"
      ? ["Korean mysteries", { language: "ko", genres: ["Mystery"] }]
      : ["Malayalam thrillers", { language: "ml", genres: ["Thriller"] }],
    format !== "movie"
      ? [
          "Mind-bending sci-fi",
          { genres: ["Science Fiction"], moods: ["mind-bending"] },
        ]
      : [
          "Sci-fi under two hours",
          { genres: ["Science Fiction"], maxMinutes: 119 },
        ],
  ];
}

function Workspace({
  seeds,
  personalized,
  privateVisit,
  remember,
}: {
  seeds: DiscoverySeed[];
  personalized: boolean;
  privateVisit: boolean;
  remember: ReturnType<typeof useDiscoverPreferences>["remember"];
}) {
  const flow = useDiscovery(seeds, !personalized, !privateVisit);
  const { filters, result, completed } = flow.session;
  const items =
    flow.single && flow.session.topPick
      ? [flow.session.topPick]
      : (result?.items ?? []);
  const intro = !result;
  return (
    <>
      <div
        className={
          intro
            ? "mx-auto my-auto w-full max-w-xl py-10 sm:pb-28"
            : "mx-auto w-full max-w-xl pt-4"
        }
      >
        {intro && <PosterStack />}
        <h1
          className={
            intro
              ? "font-heading mb-5 text-center text-xl leading-tight font-semibold tracking-tight text-balance sm:text-2xl"
              : "mb-2 text-xl font-semibold tracking-tight"
          }
        >
          {intro ? "What do you feel like watching?" : "Discover"}
        </h1>
        {result && flow.session.prompt && (
          <p className="mb-3 text-sm break-words">{flow.session.prompt}</p>
        )}
        <form
          className="bg-card border-border focus-within:border-foreground/50 rounded-xl border p-2 transition-colors"
          onSubmit={(e) => {
            e.preventDefault();
            flow.submit();
          }}
        >
          <textarea
            aria-label={
              result ? "Refine your picks" : "Describe a movie or show"
            }
            className="block w-full resize-none bg-transparent px-2 py-1.5 text-base outline-none sm:text-sm"
            autoComplete="off"
            spellCheck={false}
            placeholder={
              result
                ? "Make it lighter, only after 2010…"
                : "Something like Knives Out, but a little lighter…"
            }
            maxLength={500}
            rows={intro ? 2 : 1}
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
            <FormatSelect filters={filters} change={flow.edit} />
            <CountSelect
              count={flow.count}
              change={flow.changeCount}
              disabled={flow.busy}
            />
            <FilterButton
              filters={filters}
              apply={(next) => flow.refine(next, flow.text.trim())}
            />
            <TasteProfileDialog
              trigger={
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label="AI Taste Profile"
                  title="AI Taste Profile"
                  className="gap-1.5 px-2 text-xs"
                >
                  <Sparkles
                    aria-hidden="true"
                    className="text-primary size-3.5"
                  />
                  <span className="hidden sm:inline">Taste Profile</span>
                </Button>
              }
            />
            {flow.busy ? (
              <Button
                variant="secondary"
                size="sm"
                className="ml-auto"
                onClick={flow.cancel}
              >
                Cancel
              </Button>
            ) : (
              <Button size="sm" className="ml-auto text-xs" type="submit">
                {result ? "Update" : "Find picks"}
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
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {examples(filters.format).map(([label, patch]) => (
              <Button
                key={label}
                size="sm"
                className="text-xs"
                variant="outline"
                disabled={flow.busy}
                onClick={() => flow.suggest(label, patch)}
              >
                {label}
              </Button>
            ))}
            <Button
              variant="ghost"
              size="sm"
              className="text-xs"
              disabled={flow.busy}
              onClick={() => flow.suggest("Surprise me", {})}
            >
              <Dices />
              Surprise me
            </Button>
          </div>
        )}
        <p className="text-muted-foreground mx-auto mt-4 max-w-md text-center text-xs leading-relaxed">
          Prompts aren’t saved. TMDB provides titles and Cloudflare Workers AI
          may interpret your text. Generated picks are added to Pebbly Picks
          unless Private visit is on.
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
          <p
            role="status"
            className="text-muted-foreground flex items-center justify-center gap-2 py-3 text-center text-sm"
          >
            <Spinner className="size-4" />{" "}
            {flow.text.trim()
              ? "Finding titles on TMDB and checking matches…"
              : "Checking titles against your filters…"}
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
        <div aria-busy={flow.busy} className="mt-5 w-full">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-xl font-semibold" aria-live="polite">
              {flow.single
                ? "Our pick"
                : items.length === 1
                  ? "1 pick"
                  : `${items.length} picks`}
            </h2>
            <PebblyPicksLink
              listId={result?.savedListId}
              privateVisit={privateVisit}
            />
          </div>
          <Results
            items={items}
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
          <div className="mt-7 flex justify-center">
            <Button
              disabled={flow.busy}
              variant="secondary"
              onClick={flow.another}
            >
              Show more picks
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
