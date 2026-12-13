import { useState } from "react";

import type { DiscoveryFilters } from "@/domain/discovery";
import { Button } from "@/components/ui/button";
import { Dialog, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { SlidersHorizontal, X } from "@/components/ui/hugeicons";
import { GENRE_LIST } from "@/constants";

const languages = [
  "en",
  "hi",
  "ml",
  "ta",
  "te",
  "kn",
  "bn",
  "mr",
  "pa",
  "gu",
  "ur",
  "ko",
  "ja",
  "zh",
  "es",
  "fr",
  "de",
  "it",
  "pt",
  "ar",
  "fa",
  "th",
  "tr",
  "ru",
  "sv",
  "da",
  "nl",
  "id",
];
const languageNames = new Intl.DisplayNames(["en"], { type: "language" });
const field =
  "mt-1 block h-11 w-full rounded-lg border bg-background px-2 text-base";

export function FilterChips({
  filters: f,
  change,
}: {
  filters: DiscoveryFilters;
  change: (filters: DiscoveryFilters) => void;
}) {
  const chips: [string, Partial<DiscoveryFilters>][] = [];
  for (const key of ["genres", "excludeGenres", "moods"] as const) {
    for (const term of f[key])
      chips.push([
        (key === "excludeGenres" ? "No " : "") + term,
        { [key]: f[key].filter((t) => t !== term) },
      ]);
  }
  for (const seed of f.seeds)
    chips.push([
      `Like ${seed.title}${seed.year ? ` (${seed.year})` : ""}`,
      { seeds: f.seeds.filter((s) => s !== seed) },
    ]);
  if (f.language)
    chips.push([
      languageNames.of(f.language) ?? f.language,
      { language: undefined },
    ]);
  if (f.from) chips.push([`From ${f.from}`, { from: undefined }]);
  if (f.to) chips.push([`Through ${f.to}`, { to: undefined }]);
  if (f.maxMinutes)
    chips.push([`Up to ${f.maxMinutes} min`, { maxMinutes: undefined }]);
  return chips.length ? (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {f.genres.length > 1 && (
        <span className="text-muted-foreground text-xs">
          {f.allGenres ? "All genres" : "Any genre"}
        </span>
      )}
      {chips.map(([label, patch]) => (
        <Button
          key={label}
          variant="secondary"
          className="max-w-full rounded-full"
          aria-label={`Remove ${label}`}
          onClick={() => change({ ...f, ...patch })}
        >
          <span className="truncate">{label}</span>
          <X />
        </Button>
      ))}
    </div>
  ) : null;
}

export function FilterButton({
  filters,
  apply,
}: {
  filters: DiscoveryFilters;
  apply: (filters: DiscoveryFilters) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(filters);
  const patch = (update: Partial<DiscoveryFilters>) =>
    setDraft((prev) => ({ ...prev, ...update }));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        variant="ghost"
        onClick={() => {
          setDraft(filters);
          setOpen(true);
        }}
      >
        <SlidersHorizontal />
        Filters
      </Button>
      <DialogPopup
        bottomStickOnMobile
        className="ph-no-capture gap-4 overflow-y-auto p-5"
      >
        <DialogTitle>Find something to watch</DialogTitle>
        <form
          className="grid gap-4 text-sm"
          onSubmit={(event) => {
            event.preventDefault();
            // React events from the dialog portal also reach the composer.
            event.stopPropagation();
            setOpen(false);
            apply(draft);
          }}
        >
          <label>
            Original language
            <select
              className={field}
              value={draft.language ?? ""}
              onChange={(e) => patch({ language: e.target.value || undefined })}
            >
              <option value="">Any language</option>
              {Array.from(
                new Set([
                  ...languages,
                  ...(draft.language ? [draft.language] : []),
                ]),
              ).map((code) => (
                <option key={code} value={code}>
                  {languageNames.of(code)}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            {(["from", "to"] as const).map((key) => (
              <label key={key}>
                {key === "from" ? "Earliest year" : "Latest year"}
                <input
                  className={field}
                  type="number"
                  min={1800}
                  max={2100}
                  placeholder="Any"
                  value={draft[key] ?? ""}
                  onChange={(e) =>
                    patch({
                      [key]: e.target.value
                        ? Number(e.target.value)
                        : undefined,
                    })
                  }
                />
              </label>
            ))}
          </div>
          {draft.format === "movie" && (
            <label>
              Maximum runtime in minutes
              <input
                type="number"
                min={1}
                max={600}
                placeholder="Any length"
                className={field}
                value={draft.maxMinutes ?? ""}
                onChange={(e) =>
                  patch({
                    maxMinutes: e.target.value
                      ? Number(e.target.value)
                      : undefined,
                  })
                }
              />
            </label>
          )}
          <fieldset>
            <legend className="font-medium">Genres</legend>
            <p className="text-muted-foreground mt-1 mb-2">
              Tap once to include, twice to exclude, again to clear.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {GENRE_LIST.filter(
                (g) =>
                  draft.format !== "movie" || g.id < 10759 || g.id === 10770,
              ).map(({ name }) => {
                const included = draft.genres.includes(name),
                  excluded = draft.excludeGenres.includes(name);
                return (
                  <Button
                    key={name}
                    className="rounded-full"
                    variant={
                      included
                        ? "default"
                        : excluded
                          ? "destructive"
                          : "outline"
                    }
                    disabled={
                      (!included && !excluded && draft.genres.length >= 10) ||
                      (included && draft.excludeGenres.length >= 10)
                    }
                    onClick={() =>
                      patch({
                        genres: included
                          ? draft.genres.filter((t) => t !== name)
                          : excluded
                            ? draft.genres
                            : [...draft.genres, name],
                        excludeGenres: excluded
                          ? draft.excludeGenres.filter((t) => t !== name)
                          : included
                            ? [...draft.excludeGenres, name]
                            : draft.excludeGenres,
                      })
                    }
                  >
                    {excluded ? "No " : included ? "✓ " : ""}
                    {name}
                  </Button>
                );
              })}
            </div>
          </fieldset>
          {draft.genres.length > 1 && (
            <label>
              <input
                type="checkbox"
                checked={draft.allGenres}
                onChange={(e) => patch({ allGenres: e.target.checked })}
              />{" "}
              Match every selected genre
            </label>
          )}
          <Button className="sticky bottom-0 h-11" type="submit">
            Find matches
          </Button>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
