# TripSplit phase checklist

## Shared searchable autocomplete improvements

- [x] Added one accessible Tallie-styled combobox for currency, location and IANA timezone search; selections submit ISO currency codes, canonical timezone IDs and plain text location values.
- [x] Added offline currency, city/country and timezone suggestions, exact custom location entry, arrow/Enter/Escape controls, outside-click handling and touch selection without geocoding APIs.
- [x] Targeted component tests passed (8), including currency code/name search, Delhi partial search, custom location, timezone choice, keyboard/pointer/touch selection and saved-value rehydration after remount.

## Phase 1 — Frontend foundation, Tallie UI, public home and authentication

- [x] React, TypeScript, Vite, Tailwind and shadcn-style components with pinned dependencies.
- [x] Tallie-only UI foundation, public `/`, isolated read-only `/demo`, action-gated Supabase Auth and safe internal return paths.
- [x] Local setup instructions and `.env.example`; public routes work without Supabase values.
- [x] Phase 1 tests, typecheck, lint and production build passed in the prior phase report.
- [ ] Owner review of visual behavior on desktop and mobile.

## Phase 2 — Database/security foundation and trip/group management

- [x] Updated app and documentation branding to TripSplit and applied the approved warm light palette to the shared Tallie shell.
- [x] Desktop sidebar collapses to 72 px, expands over content on hover/focus, supports pinning, and reduces motion; mobile retains the accessible navigation drawer.
- [x] Added a versioned Supabase migration for profiles, trips, membership, origin/destination stops and hashed invitations.
- [x] Added profile sync plus backfill for existing Phase 1 Auth users, RLS, least-privilege table grants, Admin/Member checks and transactional trip/invite/join/leave RPCs.
- [x] Added trip create/edit/list/overview/member/invite UI, public invite validation and explicit authenticated join confirmation.
- [x] Added 29 pgTAP security/integration assertions in `supabase/tests/phase2_security.test.sql`; a prior targeted run executed all 29 inside a transaction with a temporary ACL preamble, so it did not verify a clean migration replay.
- [x] Focused frontend tests: 26 passed across 5 files, including public invite validation and safe auth return flow.
- [x] Targeted browser checks: 7 passed, 1 expected desktop-only skip across desktop/mobile projects; covers public routes, no-credential invite error, safe return URL and mobile drawer/overflow.
- [x] TypeScript check, ESLint and production build passed. The build reports a 515 kB app chunk size warning.
- [x] Clean replay and `supabase test db` verification completed in a separate local project with a unique project ID and ports. All four migrations applied in order and Phase 2–5 passed 120/120 pgTAP assertions without external ACL changes. The earlier local `tripsplit-local` database was not reset or modified by this replay.
- [ ] Owner browser review of desktop/mobile presentation and two-account Supabase flows.

Phase 2 implementation and clean migration/security verification are complete. Owner visual review of desktop/mobile and two-account flows remains an acceptance check. Trip reads depend on membership RLS, and all mutations use scoped database RPCs.

## Phase 3 — Multi-stop route planner

- [x] Added versioned migration `202612070002_route_planner.sql` with intermediate-stop details, route segments, route ordering constraints, per-trip route versions, transactional route RPCs, RLS/grants, active-member authorization and Admin-only endpoint renaming.
- [x] Added the Tallie route itinerary at `/trips/:tripId/route`, linked from trip overview, with timezone-aware stop details, inline editing, add/insert/delete, mode selection, drag-and-drop and keyboard reorder controls.
- [x] Added targeted route verification: 26/26 pgTAP assertions passed on the local Supabase database after applying the Phase 3 migration; covers route mutations, mode preservation/reassignment, timezone persistence, authorization and stale-version rejection. Supabase CLI is unavailable; the migration and test were run with `psql` against the local container.
- [x] Added route-domain unit coverage: 5/5 tests passed. TypeScript check and ESLint passed. Production build passed with the existing Vite warning that the main JavaScript chunk is over 500 kB.
- [ ] Owner review of route timeline and responsive behavior in a browser.

Phase 3 implementation is complete. Browser review remains an owner acceptance check.

## Phase 4 — Expense management and splitting engine

- [x] Added `202612070003_expenses.sql` with trip-scoped expenses/shares, composite same-trip foreign keys, integer-paise constraints, indexes, member-read RLS, read-only client grants and atomic create/update/delete RPCs.
- [x] Added deterministic UUID-ordered equal paise allocation, exact share sum validation, trip-timezone eligibility (`joined_at <= expense_at < left_at`), fixed Admin expenses and audited, Admin-only participation overrides.
- [x] Added a Tallie expense ledger, category/date filters, responsive add/edit dialog, payer/participant selection, equal/exact share previews, fixed-cost marker, details and authorized edit/delete flows.
- [x] Targeted expense domain tests passed (8): equal and exact splits, remainder paise, invalid totals, membership boundaries, overrides, fixed expenses and payer participation.
- [x] Targeted local pgTAP suite passed: 36/36 assertions, including RLS, authorization, atomic rollback, history stability, custom-location/currency persistence and stale-edit rejection. Supabase CLI is unavailable; the migration and tests were run with `psql` against the local Supabase container.
- [x] TypeScript check, ESLint and production build passed. Build reports the main JavaScript chunk above Vite's 500 kB advisory threshold.
- [ ] Owner review of autocomplete and expense flows on desktop and mobile.

Phase 4 implementation is complete. Phase 5 has not started; owner browser review remains an acceptance check.

## Phase 5 — Balances, settlement, analytics and trip closure

- [x] Added migration `202612070004_balances_settlement_closure.sql`: trip-scoped settlement records, integer-paise amounts, same-trip member foreign keys, RLS read access, idempotency keys, and transactional payment/closure RPCs. Membership and invite table mutations are serialized with trip closure and rejected for closed trips.
- [x] Added persisted-data balance aggregation and deterministic zero-sum partition settlement. Exact minimum transfer plans are used through 14 non-zero members; above 14, stable ID-ordered debtor/creditor matching finishes in at most `n-1` transfers but does not guarantee a minimum.
- [x] Added payment recording with duplicate-request protection, same-trip validation, self/zero/over-settlement rejection, sender/Admin authorization, and partial-payment support. Chosen closed-trip policy: trip content and membership become read-only, while any current or historical member may record a payment from their own member balance; an active Admin may record for another member.
- [x] Added Tallie pages at `/trips/:tripId/balances` and `/trips/:tripId/analytics`; analytics use saved expenses/shares, group by trip-local calendar day, exclude settlement transfers from spend, and include Recharts category/day/member comparisons and final balances.
- [x] Added 8 focused settlement/analytics domain tests. `npx.cmd vitest run src/features/settlement/settlement-domain.test.ts`: 8/8 passed.
- [x] Applied the Phase 5 migration to the disposable local Supabase Docker database and ran `supabase/tests/phase5_finance.test.sql` with `psql`: 29/29 pgTAP assertions passed. Checks include duplicate and partial payments, invalid/cross-trip requests, historical member authorization, closure restrictions, closed-trip history reads and post-closure settlement. Test transaction rolled back; no production database or credentials were used.
- [x] `npm.cmd run typecheck`, `npm.cmd run lint`, and `npm.cmd run build` passed. The production build retains a chunk-size warning: the main chunk is 579.69 kB and the lazy-loaded finance page chunk is 490.45 kB.
- [ ] Owner visual review of balance and analytics layouts at desktop/mobile sizes, including confirmation of the documented post-closure payment policy.

Phase 5 implementation is complete. Phase 6 work and final owner review items are recorded below; no deployment was performed.

## Phase 6 — Integration, hardening, demo and release preparation

- [x] Stop forms present stay duration as days/hours/minutes and synchronize arrival, departure, and canonical duration minutes in the trip timezone. Overnight and DST cases have domain regression coverage.
- [x] Added inline expense and route validation with separate network, permission, and server-save messages; valid form input remains in place after failed saves.
- [x] Added optional provider-backed journey estimates through the JWT-protected `route-estimates` Edge Function. Google Routes and Amadeus are server-side only; prices/times are provider responses, missing estimates are explicit, estimates are not persisted, and no migration was needed.
- [x] Removed Fixed Amount as a new split method. Equal and Exact remain; the existing Admin advance-cost participant handling and stored historical data remain unchanged.
- [x] Added payer-balance regressions for equal shares, custom shares across expenses, partial transfers, and no self-transfer suggestions.
- [x] Removed pending-mode labels from the read-only Rajasthan demo and generated desktop homepage, desktop demo, and mobile demo screenshots under `docs/screenshots/`.
- [x] Added Vercel SPA route rewrite and updated setup/provider configuration documentation. Direct Supabase CLI dependency is pinned to 3.5.0.
- [x] Lazy-loaded route/page modules and extracted charts as a separate on-demand chunk. Production chunks: app entry 390.25 kB (previously 588.98 kB, ~34% lower), balance/finance page 12.57 kB (previously 490.46 kB), analytics chart chunk 478.79 kB. No chunk-size warning remains; chart code loads only on analytics.
- [x] Unit tests: 63 passed across 10 files. TypeScript check and ESLint passed. Production build passed.
- [x] Playwright: 7 passed and 1 expected desktop-only skip across desktop/mobile projects. Covers public homepage/demo, action-gated Create Trip, safe return paths, and mobile navigation; also generated the screenshots above.
- [x] `supabase test db` against the disposable local stack: Phase 2 29/29, Phase 3 26/26, Phase 4 36/36, Phase 5 29/29 (120/120 total). Every test file rolls back its fixture transaction.
- [x] Local Edge Function runtime compile check passed on Supabase Edge Runtime 1.80.0 / Deno 2.1.4. An unauthenticated local request returned HTTP 401. Provider secrets were absent, so no provider calls or live estimates were tested.
- [x] Clean migration replay was verified in a second local Supabase project with a unique ID and alternate ports: all four migrations applied from a clean database, then all four pgTAP files passed (120/120). That isolated project's containers, volumes, and temporary workdir were removed afterward. The existing local database was not reset or changed by this replay.
- [ ] Owner visual review of the included screenshots and signed-in desktop/mobile workflows remains required. Provider credentials, quotas/billing, and estimate behavior require owner-configured Edge Function secrets and provider accounts.

Phase 6 implementation is ready for owner review. No Phase 7 work or deployment was started.

## TripSplit AI - Stage 1A: Secure AI Foundation

- [x] Added shared Zod request/response contracts and a travel-intent gate. Non-travel prompts are rejected or clarified before provider use; responses cannot include fabricated source entries.
- [x] Added a server-only Gemini `generateContent` adapter with JSON-schema output validation, timeout handling, safe error mapping, and no tools or live-research capability.
- [x] Added additive migration `202612080001_trip_ai_secure_foundation.sql` for owner-scoped conversation/message storage, RLS, explicit grants, disclosure acceptance, and atomic per-user rate limits. Rollback drops only these AI tables/functions and removes saved AI history.
- [x] Added JWT-verified `trip-ai` Edge Function. It verifies the bearer token against Supabase Auth, uses the caller JWT for RLS-backed storage/RPCs, requires explicit disclosure acceptance, limits recent history, and sends no trip/member/expense data to Gemini.
- [x] Added browser service functions for disclosure, acceptance, chat, and owner-scoped conversation history. No UI, trip mutations, or database tools were added.
- [x] Added unit and pgTAP coverage for request validation, intent routing, mocked provider handling, owner isolation, consent, grants, and rate limits.
- [x] Focused AI unit suite passed 10/10. `npm run typecheck`, `npm run lint`, and `npm run build` passed.
- [x] `src/pages/JoinPage.test.tsx` passed independently (3/3), followed by the complete unit suite (73/73). Its earlier timeout occurred during a heavily loaded local Docker run; no JoinPage assertion or implementation was changed.
- [x] A PostgreSQL-only disposable Supabase project on unique ports was reset from a clean database. All five migrations applied in order. The full pgTAP set passed 142/142, including the AI security suite at 22/22.
- [x] Local Edge Function started and compiled on Supabase Edge Runtime 1.80.0 / Deno 2.1.4. JWT, request validation, owner isolation, disclosure gate, safe missing-provider response, and per-user rate limits passed. Twelve simultaneous chat requests yielded 10 allowed and 2 rate-limited. No Gemini request was sent.
- [x] Privacy disclosure acceptance is enforced server-side before chat. The AI UI is not part of Stage 1A, so review of its future display remains a UI-stage task.

Stage 1A implementation and its recorded verification are complete. Temporary local Auth users and AI objects were removed after integration tests; the disposable project, containers, and volumes were also removed. The JoinPage timeout was an environment timing flake under concurrent Docker load and did not reproduce in the independent or full suite reruns. The Run 1 workspace work and checks are tracked below.

## TripSplit AI — Run 1: Full-Screen Travel Workspace

- [x] Added protected `/assistant` and `/assistant/:conversationId` routes plus a Tallie sidebar entry. The responsive workspace includes a conversation list, new conversation flow, travel welcome screen, starter prompts, chat composer, loading/error/empty states, and retry.
- [x] Reused the Stage 1A `trip-ai` function and owner-scoped AI conversation storage. No browser-side Gemini credentials, trip data, expense data, or balance data are sent to the provider.
- [x] Added server-side Google Search grounding through the existing Gemini adapter. Only HTTPS URLs/titles returned in Gemini grounding metadata become source cards; retrieval times are recorded by the server. Unsupported inline URLs and numeric citations are removed from assistant messages.
- [x] Extended Zod contracts for citations, itinerary drafts, and approximate INR budgets. Itinerary stops/activities can be edited, added, removed, regenerated as a separate draft, and saved in the owner's AI message storage. Budget ranges are labeled estimates; category totals and per-person ranges are recalculated using integer paise logic. AI cannot create a TripSplit trip.
- [x] Added `202612080002_trip_ai_workspace.sql`: new disclosure version, prior acceptance reset to require consent to the updated Google Search notice, source/draft message fields, and an owner-checked draft save RPC. Existing conversations and messages remain; trips, routes, expenses, balances, and settlement tables are unchanged. Rollback is documented in the migration; if used after new drafts have been saved, clear their `artifact` and `sources` fields before restoring the empty-sources constraint.
- [x] Focused AI verification passed after the workspace migration/test update: 23 tests in 9 files (AI contracts/source validation, Gemini adapter, budget domain and workspace tests).
- [x] `npm.cmd run typecheck` passed.
- [x] `npm.cmd run lint` passed.
- [x] `npm.cmd run build` passed; assistant page is a lazy-loaded 34.38 kB chunk. The existing analytics chart chunk remains 478.79 kB.
- [x] On a disposable local Supabase project with a unique project ID and ports, all six migrations replayed from a clean database, including `202612080002_trip_ai_workspace.sql`. The updated `trip_ai_security.test.sql` passed all 27/27 pgTAP assertions, covering owner-scoped draft saving, conversation/message ownership, updated disclosure acceptance, RLS and grants. The draft RPC only updates the owner's AI message artifact; migration and Edge source review found no trip, route, expense, balance or settlement writes.
- [ ] Local Edge Function verification remains blocked: after clean reset, the Auth/PostgREST/function HTTP health probes timed out and `supabase functions serve trip-ai` did not reach a ready state. JWT handling, disclosure rejection, draft persistence through the Edge Function, provider error/timeout behavior and runtime compilation are therefore not claimed as verified in this run. Database-side disclosure and owner checks are covered by pgTAP.
- [ ] Disposable-project teardown could not be confirmed: `supabase stop` and a Docker container query stalled, so the isolated project files remain under `.tmp/run1-supabase-verify`. The existing `tripsplit-local` project was not targeted.
- [ ] No local Gemini API key/model was configured, so no live destination-research request was made. Search grounding metadata and source URLs were covered by the focused mocked tests, not by a live provider call.
- [ ] Owner browser review of signed-in desktop and mobile workspace remains required. No live Gemini or Google Search request was made.

Run 1 implementation is complete. Final verification: clean local migration replay and AI pgTAP passed (27/27); focused AI tests passed (23/23); typecheck, lint and build passed. Local Edge runtime verification and owner browser review remain outstanding. No production credentials were accessed and nothing was deployed. Run 2 has not started.

## TripSplit AI — Run 2: AI Trip Creation and Contextual Assistant

- [x] Added an editable itinerary-to-trip preview that asks for missing trip dates, endpoints, timezone, group estimate/preferences and a transport mode for every leg. Activities, timing, estimates, notes and assumptions are reviewed before explicit confirmation; no fictional members are created.
- [x] Added owner-scoped Edge actions for atomic trip creation, Admin invitation-link preparation and route-proposal application. Trip creation uses the existing `create_trip` RPC inside a versioned transactional wrapper and the existing route segment mutation helper; retries reuse a per-user idempotency key.
- [x] Added an additive migration `202612080003_trip_ai_mutations.sql`: disclosure version 3 and re-consent, disabled-by-default private mutation switch, idempotency storage, and owner-checked trip-with-route creation. Route and activity notes are saved as shared stop notes; estimates do not enter finance tables.
- [x] Added a responsive collapsible trip-context assistant to trip overview and route pages. The Edge Function reads only authorized route details, excludes member/financial data, and creates versioned structured route proposals; explicit confirmation calls the existing membership/version-checked route RPCs.
- [x] Added focused UI/security tests. The latest AI-focused unit run passed 29/29 across 13 files, covering contracts, sources, provider and budget logic, workspace, editable creation preview and contextual route panel.
- [x] Latest `npm.cmd run typecheck`, `npm.cmd run lint`, and `npm.cmd run build` all passed. The assistant workspace remains lazy-loaded; the context panel is an 8.13 kB chunk.
- [x] Clean isolated replay applied all seven migrations to `tripsplit-ai-run2-verify` (ports 56421/56422). The corrected targeted `trip_ai_security.test.sql` passed **46/46 assertions**. The test initializes pgTAP in its rollback transaction; trip creation tests also set the database switch on only inside the test transaction, which rolls back.
- [x] Focused Run 2 safety audit: migration inserts `private.trip_ai_mutation_settings.enabled=false`; Edge writes require both exact server flag `TRIP_AI_MUTATIONS_ENABLED=true` and the authenticated database RPC to return true. The Edge authenticates bearer tokens with Supabase Auth and forwards the caller JWT to PostgREST/RPCs; the creation RPC checks accepted disclosure, conversation/message ownership, and calls existing `create_trip` transactionally. Route apply requires `confirmed:true`, owned route-proposal message, active membership, matching route version, and existing route RPCs with expected version. AI source contains no expense, balance, settlement, or payment writes. Per-user request-key uniqueness and one-transaction creation return the existing trip on retry and roll back the key on failure.
- [x] One local Edge Function serve attempt reached Supabase Edge Runtime 1.80.0 / Deno 2.1.4. Requests without a JWT and with malformed JWTs each returned HTTP 401 at the local gateway. No Gemini credentials/request were used. Disclosure and cross-owner enforcement were confirmed by Edge source review and pgTAP (including cross-owner creation rejection); a valid-JWT Edge disclosure HTTP request was not separately exercised.
- [x] Both AI mutation gates remain disabled. No production access or deployment occurred.
- [ ] Owner browser review of trip creation, invitation sharing and contextual-panel desktop/mobile behavior remains required. No production credentials were accessed and nothing was deployed.

Run 2 code-level safety review and targeted database checks are complete. The Edge missing/invalid-JWT smoke checks passed; valid-JWT disclosure behavior was source-reviewed and database-tested, but not separately exercised over HTTP. Both mutation gates remain disabled. No Maps or later AI work was started.

## TripSplit — Run 3: Lightweight Interactive Maps

- [x] Added nullable latitude/longitude and paired/range constraints plus `set_trip_stop_coordinates` in additive migration `202612080004_route_stop_coordinates.sql`. The RPC uses the existing active-member, closed-trip and expected-route-version lock; existing stops remain unpinned. Rollback can drop this RPC, constraints and columns; saved map pins are discarded if the migration is rolled back.
- [x] Added a lazily loaded Leaflet map with ordered endpoint/intermediate markers, selection-linked itinerary highlighting, viewport fitting, and straight-line segments only for adjacent stops with both pins. Members can explicitly select a stop and click its actual location to pin/move it; saved pins can be removed. OSM attribution is visible, tile URL is configurable, and tile errors show a fallback message.
- [x] Dependencies pinned: `leaflet` 1.9.4, `react-leaflet` 5.0.0, and `@types/leaflet` 1.9.20. Added optional `VITE_OSM_TILE_URL`; no geocoding provider or secret is used.
- [x] Focused route-map test passed: `npx.cmd vitest run src/features/trips/route-map-domain.test.ts` (2/2), covering route order, missing/invalid coordinates and route connection changes. TypeScript, ESLint and production build passed. Leaflet is a separate lazy chunk (156.71 kB JS, 15.09 kB CSS).
- [x] The additive migration was applied directly with `psql` to the already-running isolated local database after the Supabase CLI connection timed out. The focused coordinate pgTAP test passed 3/3: active member can save coordinates, values persist, and invalid latitude is rejected. The test transaction rolled back. No broad historical suite was run.
- [ ] Responsive browser rendering was not verified in this pass; owner browser review remains useful. Tile display requires network access to the configured tile server. Map interactions and missing-coordinate behavior are covered by the focused domain test, not an end-to-end browser test.
