# Pebbly Discover

Draft for product and engineering review · 13 December 2026 · No runtime changes

## The decision

Replace the three starting modes on /recommendations with one question, **“What do you feel like watching?”** Anyone with existing recommendation access can get a useful answer with an empty library. Start with movies, support shows and mixed requests, and let people change their minds without starting over.

The main design choice is to **keep the conversation in the controls and the answer in the posters**. People should be able to compare six films, change one condition and see which picks survive. They shouldn't need to scroll through a chat transcript to find a title.

Personalization is optional. Make the first answer good enough that nobody needs to trade their viewing history for a useful result. Learn first from what someone explicitly asks for during this visit. Offer longer-term learning separately.

## One evening with Discover

> Show me something like Knives Out, but lighter and under two hours.

Pebbly identifies the 2019 film as the reference, excludes the reference itself and shows the following editable controls.

```text
Back                    Discover                         Past picks

What do you feel like watching?
[ Something like Knives Out, but lighter and under two hours.   ] [Find movies]
[Movies ▾] [Like Knives Out (2019) ×] [Lighter ×] [Under 120 min ×]
[Filters]                                       [Personalize · Off]

6 picks                                           [Pick one for me]
┌─────────────────────┐  ┌─────────────────────┐  ┌─────────────────────┐
│       poster        │  │       poster        │  │       poster        │
│ Clue                │  │ See How They Run    │  │ Game Night          │
│ 1985 · 94 min       │  │ 2022 · 98 min       │  │ 2018 · 100 min      │
│ A mansion whodunit  │  │ A backstage mystery │  │ A staged mystery    │
│ played for laughs.  │  │ with dry humor.     │  │ spirals into farce. │
│ Save   More like it │  │ Save   More like it │  │ Save   More like it │
└─────────────────────┘  └─────────────────────┘  └─────────────────────┘
                       … three more …
[ Make it more recent, or change anything…                   ] [Update]
[Another six]                                            [Start over]
```

Illustrative results only. At runtime, verify each title, year and runtime against TMDB. After submission collapse the original input into an editable summary and keep one active composer.

- **“Only after 2010.”** Add a “2011 onward” chip. Keep the reference, tone and duration. Retain matching picks in place where possible and replace Clue. Announce the change to screen readers.
- **“Actually, make it a Korean thriller.”** Change genre and original language. Keep the runtime. Show a one-tap choice to keep or drop the earlier reference and tone if they conflict. Every active condition stays visible.
- **“Just pick one.”** Highlight the strongest current match with its reason and a View details action. No new generation. Back restores the grid.
- **“Something else.”** Keep the conditions and exclude the last five batches in this visit. Start over clears conditions, exclusions and temporary feedback. It leaves deliberate saves alone.

## How people get there

| Surface                                 | Proposed experience                                                                                                                                                                                                                                       |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home                                    | Place **Help me choose** beside title search. Open Discover with focus in an empty composer. Keep ordinary title search fast and predictable.                                                                                                             |
| Desktop navigation and mobile More menu | Rename AI Recommendations to Discover. Keep the URL and existing access check. Update page title, description and menu copy.                                                                                                                              |
| Title details                           | **Find something like this** opens Discover with a removable title chip. Pass only media type and catalog ID in transient navigation state. No inference from merely opening details.                                                                     |
| Watchlist or collection                 | In a later release, **Find similar** offers to use that specific collection once. Explain the scope before reading it. Never make a list a prerequisite.                                                                                                  |
| Past picks                              | Open existing saved generations on demand. Preserve owned activeId links, viewing and deletion. Default to a fresh request. In the second slice, offer **Save these picks** explicitly for new batches.                                                   |
| Homepage rails                          | Initially leave existing personalized rails and Because You Watched unchanged. Label the new switch **Personalize Discover**. Before expanding it across Pebbly, migrate each rail to the same controls, including cached results and background refresh. |

### Empty, busy and difficult states

- Start with three tappable examples and **Surprise me**. Examples submit a visible preset. Surprise me returns a varied movie selection with no typing. Filters support keyboard-only discovery without an AI call.
- “Show me a movie” returns six varied choices immediately. “Show me sci-fi” works without specifying a decade or favorite. “A show like Dark” switches to TV. “Like The Office” offers a US/UK title picker. Ask at most one focused question at a time, only when the answer matters.
- A precise title lookup offers **Open title** alongside **Find similar**. Never silently send ordinary searches to AI.
- For “no gore,” explain that catalog metadata cannot guarantee this. Offer to continue with a best-effort preference or edit the request. Never imply a content safety guarantee. Defer streaming availability, dubbing, age suitability and TV episode runtime until reliable data exists.
- With two verified matches, show two. With none, offer a specific reversible change such as **Allow up to 110 minutes**. Never silently relax a limit. Distinguish a catalog outage from zero matches.
- Use real pending states, cancel and retry. Preserve the previous grid on failure and ignore stale responses. If interpretation fails, show usable filters with any confirmed conditions intact. Show rate-limit retry time when available.
- Desktop uses three columns and inline controls. Mobile uses two columns, a bottom sheet for filters and a composer above the keyboard. Give reasons room to wrap. Keep Save visible and put secondary actions in an accessible menu. Support 320 px width, 44 px touch targets, visible focus, reduced motion and live result counts. Restore scroll and focus after closing details.

## What the system should understand

| Input                                            | Rule                                                                                                                                                 |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Movie, show, either                              | Default to movie unless a show is requested or implied by a resolved reference. Explicit format wins.                                                |
| Hindi, Malayalam, Korean                         | Match original language, display that interpretation and allow correction. Country, audio track and subtitle availability are distinct.              |
| Under 2 hours, at most 2 hours, 90s, after 2010  | Use strict or inclusive bounds as spoken. Under 2 hours means at most 119 whole minutes. Use first air date for TV.                                  |
| Comedy and mystery, comedy or mystery, no horror | Preserve all/any/exclude semantics using format-specific genre IDs. Apply explicit exclusions before ranking.                                        |
| Feel-good, tense, slow burn, less bleak          | Treat as preferences. Match against curated keyword mappings and catalog descriptions. Explain uncertainty and allow removal.                        |
| Like Arrival but less sad                        | Resolve the title and year, fetch related titles, exclude the seed and rank for the requested difference.                                            |
| Something I haven't watched                      | With personalization off, offer **Check completed titles once**. Declining leaves the library untouched and the condition unapplied, visibly marked. |

Follow-ups produce a validated change to the current conditions. Omitted fields survive, explicit replacements win, removals stay removed. Revalidate combinations after each change. If a user removes a chip, never reconstruct it from an older utterance. Give each change Undo. A new request starts from defaults. No long-lived chat history.

## Privacy and learning

**Proposed copy below the composer** — “Pebbly uses Cloudflare Workers AI to understand your words and TMDB to find titles. Leave out personal details. Your request won’t be saved to Pebbly history.” Link to processing details and a filters-only path. Verify actual provider settings and terms before publishing this copy.

| Choice                                 | Data used                                                                                                                                                                             | Lifetime and control                                                                                                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Default, Personalize Discover off      | Current request, selected references, active filters, shown IDs and temporary feedback. No library, profile, feedback history or previous generations used for ranking or exclusions. | In page memory only. Clear on Start over, route exit, refresh, sign-out, account switch or 30 minutes idle. Keep details in an in-page overlay for continuity.                   |
| More like this / Less like this / Hide | Adjust the current ranking or hide that exact title. Offer Undo.                                                                                                                      | This visit only, even if personalization is enabled. Never write to the watchlist.                                                                                               |
| Save / Save these picks                | Explicit write to the watchlist or a saved set of catalog IDs and display facts.                                                                                                      | Until removed. Omit prompts, inferred conditions, reference titles and personal reasons from saved sets.                                                                         |
| Personalize Discover on                | Use explicitly chosen taste settings and remembered feedback. Offer separate unchecked **Use my completed titles and reactions**.                                                     | Account settings until revoked. Turn off stops reads immediately, clears personalized results and disables dependent settings. Explain that existing data remains until cleared. |
| Remember for next time                 | Explicitly remember a positive, negative or hidden title with media type and update time. Only available after opt-in.                                                                | Keep the latest choice per title until undone or cleared. Show the list with individual removal and Clear all.                                                                   |
| Check completed titles once            | Read completed IDs only for that request and its pagination.                                                                                                                          | No new stored record. Clear on changed request or reset. No effect on future preferences.                                                                                        |

**How learning works.** Start with explicit signals. A remembered like boosts similar verified titles, a dislike lowers them and Hide blocks only that title. Completed means seen, never liked. A watchlist save means intent, never a rating. Ignore pauses, incomplete playback, scrolling, hover time, clicks and abandoned searches. Do not collect a new behavioral event stream. Do not infer sensitive traits or household identities.

Compute preferences on demand inside Pebbly from allowed records. For example, two recent likes for mysteries can break a tie between equally suitable comedies. They cannot introduce horror into a “no horror” request. Show **Why this pick?** with the matching condition and, when applicable, a plain explanation such as “You asked us to remember two mystery films.” Let the person inspect or remove those signals. A **Use only this request** override skips all account signals for the visit.

**Data handling requirements**

1. Use authenticated POST with no-store responses. Keep prompts out of URLs, search history, persisted query state, job payloads, analytics, error reports, replay, traces and logs. Do not record keystrokes. Mask the entire Discover area and prevent automatic capture of its content and actions. Test with a unique marker in preview, including error paths.
2. Workers AI sees only the current sentence and minimal normalized context needed to interpret references. Never send account identifiers, viewing history, taste settings or previous transcripts. TMDB receives structured filters, IDs and title lookup fragments only. Keep account-based scoring inside Pebbly. Review provider retention, training terms, gateway logging and infrastructure logs before enabling free text. If these cannot meet the disclosed policy, ship filters only.
3. Separate recommendation consent from analytics. Remove title-level recommendation telemetry from the existing feedback path before reuse. Use aggregate counters for request outcomes, latency buckets and result counts without user/session IDs, titles, free text or fine-grained filters. Never reconstruct profiles from analytics.
4. Add Discover controls to Privacy center and the page. Include settings, saved sets and remembered choices in JSON export, account deletion and account isolation tests. Reset Discover clears its choices and consent without deleting watchlist items, older feedback or saved sets. Offer separate deletion for those records. Clear caches across tabs and reject stale writes after revocation. Never inherit consent through an account merge.
5. Default existing accounts to off. Never migrate legacy likes into new explicit consent. Distinguish Discover-only settings from existing account-wide taste settings and homepage behavior in the UI.

## Engineering review and cleanup

The existing [engine review](recommendation-engine-improvements.md) documents the previous design. These are the changes that matter for this proposal.

| Current code                                                                                                                                                                           | Recommended change                                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| src/routes/recommendations.tsx and recommendations.lazy.tsx preload history and tracked IDs, read the watchlist, select the newest entry and simulate progress on a timer.             | Load access and Discover settings only. Fetch past picks on demand. Replace mode flags, no-op filteredHistory memo and timer with one request state reducer.                                                    |
| src/components/ui/search-bar.tsx writes to local search history and the query URL.                                                                                                     | Reuse visual primitives only. Give Discover a dedicated submit path with no search side effects.                                                                                                                |
| src/server/recommendation-pipeline.ts gathers account inputs and recent exclusions even in genre mode. Successful history generation persists automatically.                           | Add a distinct discovery path with no implicit account reads or writes. Reuse catalog logic and quota handling without calling the history pipeline. Keep legacy history readable.                              |
| src/server/recommendation-candidates.ts supports seeds, genre and year. src/lib/queries.ts discovery helpers expose genre, keyword and page.                                           | Extend typed TMDB filters and parsers for original language, date, runtime and exclusions. Verify required facts before display. Use (mediaType, tmdbId) everywhere, including exclusions.                      |
| src/server/fns/recommendations.ts couples like with watchlist and Pebbly Picks writes and sends title ID and feedback to PostHog. The feedback hook also loads account or guest state. | Give Save, temporary feedback and remembered feedback independent actions. Avoid mounting the legacy hook in default Discover. Preserve legacy data and test old callers before changing behavior.              |
| src/server/ai.ts and src/server/prompts.ts generate recommendations.                                                                                                                   | Add a separate structured interpretation interface. Reuse Workers AI transport where appropriate. Never accept model-generated titles as final results.                                                         |
| src/server/db/schema.ts and src/server/fns/privacy.ts already cover history, feedback and taste profiles.                                                                              | No new tables for default discovery. Later add account-scoped consent and source-separated Discover choices. Reuse saved history only if it can represent minimal sets without fabricated stats or prompt data. |

### Request flow

1. **Interpret** — authorize with the existing ai-recommendations gate, validate a trimmed request up to 500 characters and enforce quotas before paid work. Presets and chip edits bypass AI. Free text gets one structured interpretation call. Validate output with Valibot against allowed operations, values and bounds. Treat text as untrusted data. No arbitrary tools, URLs or database access.
2. **Compile** — combine the change with validated current state. Resolve up to two reference titles. Return a clarification when needed. Server derives access and consent from the signed-in account. A client flag can narrow consent, never expand it.
3. **Retrieve** — build a bounded pool from TMDB Discover, related titles, keywords and popular/trending fallback where compatible. Start with 40 candidates. Apply hard constraints to every source. Fetch missing detail facts for up to 12 promising candidates with bounded concurrency. Unknown required facts cannot pass. Deduplicate by typed ID.
4. **Rank** — apply exclusions first. Start with 60% request affinity, 25% vote-confidence-adjusted quality and 15% optional preference affinity. Renormalize unavailable terms. Use keyword, overview and seed matches for affinity. Break near ties to vary franchises, decades and genres where allowed. Generate short reasons from verified facts and matched signals. Do not display made-up precision.
5. **Return** — respond with results and normalized controls, a clarification, no matches with suggested edits, or a recoverable error. Use a request sequence to discard outdated responses. Only explicit saves persist. Cache public catalog facts separately from private responses.

Keep interpretation, catalog retrieval and ranking independently testable. Share one normalized request between text, chips and presets. Retire the old generation controls and unused option builders only after checking homepage callers and historical links. Avoid a repository-wide refactor alongside the rollout.

## Delivery and acceptance

**First slice** — gated Discover page, home entry, presets, natural language, title references, refinements, six verified picks, temporary feedback, watchlist Save and legacy Past picks. Show “Using only this request” in place of the personalization switch until the second slice. Keep one-time account checks out of this release and explain that watched titles may appear. No new behavioral storage. Keep an instant rollback to the existing page.

**Second slice** — explicit saved sets, remembered choices, optional completion and reaction access, one-time library checks, explanations, export and reset. Release personalization only with its controls. Then add collection entry points and evaluate homepage migration separately.

**Release checks**

- Run a fixed catalog test set with vague requests, Hindi and Malayalam films, genre combinations, remakes, TV, conflicting filters, unknown runtimes and empty libraries. Zero hard-filter violations, duplicate typed IDs or invented titles. At 120 minutes a film fails “under two hours” and passes “at most two hours.”
- Replay the same request against two different libraries with consent off and identical catalog fixtures. Expect identical results and zero recommendation-related account reads beyond authorization and settings. Confirm a one-time check never becomes a lasting preference.
- Test chip removal, Undo, New request, stale responses, quota exhaustion, parser failure, catalog outage, historic links, keyboard navigation and mobile layout. Verify Save alone changes the watchlist and feedback alone never does.
- Inspect browser storage, network payloads, server logs and telemetry with a marker prompt. Test export, deletion, account switching, revocation during a request and cross-tab reset.
- Before rollout, have reviewers judge a shared set of at least 30 requests. Proposed target is at least one appealing match in the first three for 80% of answerable requests. Compare against the current flow on equivalent tasks. Measure time to first useful pick and voluntary refinement in usability sessions. Treat these as targets, not measured results.

**Recommended review decision** — approve the first slice independently. Evaluate whether people can find a film with an empty library before adding persistent personalization. The most useful feedback is whether the first three picks fit the request and whether a single follow-up fixes a miss.
