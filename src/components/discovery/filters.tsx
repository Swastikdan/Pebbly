import { useState } from "react";

import type { DiscoveryFilters } from "@/domain/discovery";
import { Button } from "@/components/ui/button";
import { Dialog, DialogPopup, DialogTrigger } from "@/components/ui/dialog";
import { SlidersHorizontal, X } from "@/components/ui/hugeicons";
import { Input } from "@/components/ui/input";
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@/components/ui/modal-parts";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { GENRE_LIST, IS_DEV_BUILD } from "@/constants";
import { DISCOVERY_COUNTS, discoveryGenreId } from "@/domain/discovery";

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
const formats = [
  { value: "movie", label: "Movies" },
  { value: "tv", label: "TV shows" },
  { value: "either", label: "Both" },
] as const;

export function FormatSelect({
  filters,
  change,
}: {
  filters: DiscoveryFilters;
  change: (next: DiscoveryFilters) => void;
}) {
  return (
    <Select
      items={formats}
      value={filters.format}
      onValueChange={(format) => {
        if (format)
          change({
            ...filters,
            format,
            maxMinutes: format === "movie" ? filters.maxMinutes : undefined,
          });
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label="Format"
        className="border-border/60 bg-secondary/50 h-8 w-auto min-w-0 rounded-md text-xs dark:border-white/10"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectPopup className="ph-no-capture">
        {formats.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

const counts = DISCOVERY_COUNTS.map((value) => ({
  value: String(value),
  label: `${value} picks`,
}));

export function CountSelect({
  count,
  change,
  disabled,
}: {
  count: number;
  change: (next: number) => void;
  disabled?: boolean;
}) {
  return (
    <Select
      items={counts}
      value={String(count)}
      disabled={disabled}
      onValueChange={(value) => {
        const next = Number(value);
        if (next) change(next);
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label="Number of picks"
        className="border-border/60 bg-secondary/50 h-8 w-auto min-w-0 rounded-md text-xs dark:border-white/10"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectPopup className="ph-no-capture">
        {counts.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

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
          size="sm"
          className="max-w-full text-xs"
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
  const options = [
    { value: "any", label: "Any language" },
    ...Array.from(
      new Set([...languages, ...(draft.language ? [draft.language] : [])]),
    )
      .map((value) => ({ value, label: languageNames.of(value) ?? value }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  ];
  const invalidYears = !!(draft.from && draft.to && draft.from > draft.to);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(filters);
        setOpen(next);
      }}
    >
      <DialogTrigger
        render={
          <Button size="sm" variant="ghost" className="gap-1.5 px-2 text-xs" />
        }
      >
        <SlidersHorizontal aria-hidden="true" />
        Filters
      </DialogTrigger>
      <DialogPopup
        bottomStickOnMobile
        className="ph-no-capture max-h-[min(90dvh,42rem)] gap-0 overflow-hidden p-0"
      >
        <ModalHeader icon={SlidersHorizontal} title="Filters" />
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (invalidYears) return;
            setOpen(false);
            apply(draft);
          }}
        >
          <ModalBody className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div
                className={
                  draft.format === "movie"
                    ? "grid min-w-0 gap-1.5"
                    : "col-span-2 grid min-w-0 gap-1.5"
                }
              >
                <span className="font-medium">Language</span>
                <Select
                  items={options}
                  value={draft.language ?? "any"}
                  onValueChange={(value) =>
                    patch({
                      language: value && value !== "any" ? value : undefined,
                    })
                  }
                >
                  <SelectTrigger
                    aria-label="Original language"
                    className="min-w-0 rounded-md"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup
                    className="ph-no-capture max-h-64"
                    alignItemWithTrigger={false}
                  >
                    {options.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
              {draft.format === "movie" && (
                <label
                  htmlFor="discover-runtime"
                  className="grid min-w-0 gap-1.5 font-medium"
                >
                  Max minutes
                  <Input
                    id="discover-runtime"
                    type="number"
                    min={1}
                    max={600}
                    placeholder="Any length"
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
              {(["from", "to"] as const).map((key) => (
                <label
                  key={key}
                  htmlFor={`discover-${key}`}
                  className="grid min-w-0 gap-1.5 font-medium"
                >
                  {key === "from" ? "From year" : "To year"}
                  <Input
                    id={`discover-${key}`}
                    type="number"
                    min={1800}
                    max={2100}
                    placeholder="Any year"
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
            {invalidYears && (
              <p role="alert" className="text-destructive-foreground text-xs">
                The end year must be at least the start year.
              </p>
            )}
            <Tabs defaultValue="genres" className="gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-medium">Genres</h3>
                <TabsList size="sm" aria-label="Genre filters">
                  <TabsTab value="genres" className="text-xs">
                    Include
                    {draft.genres.length ? ` (${draft.genres.length})` : ""}
                  </TabsTab>
                  <TabsTab value="excludeGenres" className="text-xs">
                    Exclude
                    {draft.excludeGenres.length
                      ? ` (${draft.excludeGenres.length})`
                      : ""}
                  </TabsTab>
                </TabsList>
              </div>
              {(["genres", "excludeGenres"] as const).map((key) => {
                const other = key === "genres" ? "excludeGenres" : "genres";
                return (
                  <TabsPanel
                    key={key}
                    value={key}
                    className="flex flex-wrap gap-1.5"
                  >
                    {GENRE_LIST.filter(
                      (g) =>
                        draft.format === "either" ||
                        discoveryGenreId(g.id, draft.format) !== undefined ||
                        draft[key].includes(g.name),
                    ).map(({ name }) => {
                      const selected = draft[key].includes(name);
                      return (
                        <Button
                          key={name}
                          size="sm"
                          className="text-xs"
                          aria-pressed={selected}
                          variant={selected ? "default" : "outline"}
                          disabled={!selected && draft[key].length >= 10}
                          onClick={() =>
                            patch({
                              [key]: selected
                                ? draft[key].filter((t) => t !== name)
                                : [...draft[key], name],
                              [other]: draft[other].filter((t) => t !== name),
                            })
                          }
                        >
                          {name}
                        </Button>
                      );
                    })}
                  </TabsPanel>
                );
              })}
            </Tabs>
            {draft.genres.length > 1 && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="accent-primary size-4"
                  checked={draft.allGenres}
                  onChange={(e) => patch({ allGenres: e.target.checked })}
                />
                Match every included genre
              </label>
            )}
          </ModalBody>
          <ModalFooter
            className={
              IS_DEV_BUILD
                ? "max-sm:pr-20"
                : "max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            }
          >
            <Button
              variant="ghost"
              className="mr-auto"
              onClick={() =>
                setDraft({
                  ...draft,
                  from: undefined,
                  to: undefined,
                  maxMinutes: undefined,
                  language: undefined,
                  genres: [],
                  excludeGenres: [],
                  allGenres: false,
                })
              }
            >
              Reset
            </Button>
            <Button
              className="hidden sm:inline-flex"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button disabled={invalidYears} type="submit">
              Apply filters
            </Button>
          </ModalFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
