# TripSplit

TripSplit is a responsive group trip planner built on the Tallie Dashboard visual foundation. It supports shared itineraries, trip expenses, balances and settlement records. The public homepage and sample Rajasthan trip work without Supabase credentials.

## Local setup

Requirements: Node.js 22.12 or newer, npm, and (for database work) Docker plus the Supabase CLI.

```sh
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Open `http://localhost:5173`. Leave the Supabase values blank to browse `/` and `/demo`. To use accounts and saved trips, set a Supabase project URL and publishable key in `.env.local`:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

Never place a service-role or secret key in `VITE_*`, browser code, or this repository. Configure the Supabase Auth site URL and allow `http://localhost:5173/auth/callback`. Email confirmation and password recovery depend on the project's Auth email settings.

## Features and routes

- `/` is the public TripSplit homepage; signed-out visitors are not redirected to login.
- `/demo` is an isolated, read-only Rajasthan sample. Its records and amounts are labeled sample data.
- `/join` validates an invite before sign-in; joining requires authentication and a separate confirmation.
- `/login`, `/signup`, and `/forgot-password` provide email/password account flows.
- Authenticated routes cover trip creation and membership, route planning, expenses, balances, settlement records, analytics, and trip closure.
- The trip route planner includes a lazy-loaded Leaflet map. Members can pin a stop by selecting it and clicking its actual location; unpinned stops are never geocoded or guessed.

Trips use the configured IANA timezone for itinerary and expense times. Monetary values are stored as integer paise. Settlement suggestions are plans; only a recorded transfer changes balances. The expense ledger supports Equal and Exact splits. Admin advance costs retain their selected participants, and saved historical shares are not recalculated from the current member list.

The route map uses Leaflet with OpenStreetMap standard tiles and visible attribution. `VITE_OSM_TILE_URL` can override the `{s}/{z}/{x}/{y}` tile URL. Tiles are requested only for the visible view; no offline downloads or prefetching are used. Dashed route lines connect only adjacent stops that both have saved coordinates, and represent straight-line visual connections rather than road directions. Coordinates are nullable, saved through an active-member, route-version-checked RPC, and may be removed. No geocoding provider or API key is required.

## Database

Versioned migrations and pgTAP suites are in `supabase/migrations/` and `supabase/tests/`. For a disposable local Supabase instance:

```sh
supabase start
supabase db reset
supabase test db
```

`supabase db reset` deletes local database contents and reapplies every migration. Never aim it at a production project. Production migrations and account setup are owner-managed; no production credentials belong in this repository.

## Transport comparisons

The optional `route-estimates` Supabase Edge Function requests current estimates from Google Routes and Amadeus Flight Offers. Estimates are provider data, may be unavailable, and are not confirmed fares or bookings. The browser calls the function; provider keys remain server-side Edge Function secrets. No estimate is saved to the trip database.

For local development, add provider keys only to a local, ignored Edge Function env file, then run:

```sh
supabase functions serve route-estimates --env-file supabase/.env.local
```

For a remote Supabase project, configure `GOOGLE_ROUTES_API_KEY`, `AMADEUS_CLIENT_ID`, and `AMADEUS_CLIENT_SECRET` with the Supabase secrets manager and deploy the function through the owner's release workflow. Optionally set `AMADEUS_API_BASE_URL` to the official test or production API host to match the credential type. Do not add secret values to `.env.local`, `.env.example`, Vite variables, source files, or chat. Google Routes usage requires an enabled billing account; configure quotas and budget alerts in the provider account. Amadeus test/production access and quotas are controlled by Amadeus. If no provider is configured, comparison cards clearly report unavailable estimates and route editing still works.

## TripSplit AI — workspace and Run 2 trip integration

Stage 1A provides the server-side Gemini adapter and JWT-verified `trip-ai` Edge Function. The workspace is available at `/assistant` for signed-in users. It uses travel-only prompts and a bounded conversation history. An itinerary draft can be reviewed and edited into a real trip; the authenticated creator becomes the only initial Admin, and the flow prepares an invitation link for that Admin to share.

Before processing a chat or trip action, the workspace shows `AI_PRIVACY_DISCLOSURE` and requires the user to accept it. The current notice covers Gemini processing, Google Search grounding, trip route context sent to Gemini (trip dates/timezone, stop names and descriptions/notes, and transport modes), private conversation storage, and accuracy limits. Member lists and financial records are excluded. Migration `202612080003_trip_ai_mutations.sql` advances the notice and resets prior acceptance. The Edge Function enforces the versioned disclosure. Conversations and messages remain owner-scoped by RLS; AI actions are rate limited.

Set `GEMINI_API_KEY` and `GEMINI_MODEL` as Supabase Edge Function secrets only. The configured Gemini model must support Google Search grounding. Never use a `VITE_` variable for provider credentials. For local use, add these values to an ignored local Supabase Functions env file, then run:

```sh
supabase functions serve trip-ai --env-file supabase/.env.local
```

Google Search grounding runs only in the Edge Function. Source cards are built only from provider grounding metadata and contain the returned title/URL and server retrieval time. If no citation is returned, the workspace labels the response as unverified guidance. Itinerary and budget outputs are Zod-validated structured drafts. The user can edit and save drafts within AI conversation storage; they are never copied into trips. Budget category totals and per-person ranges use integer paise calculations in application code and remain separate from the expense and settlement ledgers. Prices, schedules, opening hours, and availability are not guaranteed; use cited official sources to verify important details.

The UI exposes destination discovery, comparison, activities and food research, day-wise itinerary drafts, and approximate category budgets. The trip preview asks for missing route details and transport modes, shows dates/activities/estimates and assumptions, and requires explicit confirmation. Itinerary activities are stored as shared stop notes; estimates remain planning guidance and do not enter expenses or balances. Contextual assistance is available in trip overview and route pages. Route proposals are previews; applying one requires confirmation and the active-member/version-checked route RPC. The assistant cannot change expenses, balances, settlements or payments. Maps, weather, bookings and payments are not included.

AI-triggered writes require **both** the server Edge Function variable `TRIP_AI_MUTATIONS_ENABLED=true` and the private database setting `private.trip_ai_mutation_settings.enabled=true`. Both are off by default. The setting is not exposed to browser code, and creation RPCs also check it in PostgreSQL. Keep the gates off until local Edge authentication, disclosure, authorization, idempotency and database-write checks pass. For local Supabase work, the Edge variable can be placed in the ignored `supabase/.env.local`; never put it in a `VITE_*` variable. After verification, an authorized project operator may enable the private database setting through the SQL editor and configure the Edge Function secret through the Supabase secrets manager. Do not enable either gate from the browser.

Trip creation is atomic and retries reuse a per-user idempotency key. Route proposals use existing route mutation RPCs, which check current membership and route version. If trip creation succeeds but invitation preparation fails, the saved trip remains available and the Members page lets its Admin create another invitation.

## Checks

```sh
npm test
npm run typecheck
npm run lint
npm run build
npm run test:e2e
```

Database tests run with `supabase test db` against a disposable local Supabase database. A Supabase CLI and Docker are required for that command. The E2E suite covers public routes, authentication gating, safe return URLs, and the mobile navigation shell.

Stage 1A AI checks include AI contract, travel intent, and mocked Gemini adapter unit tests, plus `supabase/tests/trip_ai_security.test.sql` for owner-only RLS, consent ownership, function grants, and request limits. All AI unit tests passed (10/10), and the clean-database pgTAP set passed 142/142, including the AI security suite (22/22).

Run 1 focused UI/provider checks:

```sh
npx vitest run src/features/ai/ai-contract.test.ts src/features/ai/ai-source.test.ts src/features/ai/gemini-provider.test.ts src/features/ai/budget-domain.test.ts src/pages/TripAiWorkspacePage.test.tsx
```

This check uses mocked Gemini/Search responses and does not make a paid provider request. The Run 2 AI security pgTAP suite in `supabase/tests/trip_ai_security.test.sql` has 46 assertions; run it only after applying all migrations to a disposable local database. Browser preview requires a signed-in user and local Supabase credentials, while public home/demo routes need none.

Run 2 focused checks:

```sh
npx vitest run src/features/ai/TripCreationPreview.test.tsx src/features/ai/TripAiContextPanel.test.tsx
supabase test db supabase/tests/trip_ai_security.test.sql
```

The 46-assertion pgTAP suite covers the default-off database flag, authenticated owner creation, retry idempotency, creator-only initial membership, selected route modes, cross-owner authorization, unauthorized route writes and stale route versions. Edge Function runtime/auth/write verification is required before enabling either mutation gate.

## Release preparation

`vercel.json` rewrites application routes to the Vite entry point for client-side routing. The Playwright suite writes public homepage and read-only demo screenshots to `docs/screenshots/`. Production project configuration, secret setup, visual owner review, and deployment remain owner actions; sample screens must remain visibly labeled.

## Tallie source and attribution

Tallie Dashboard from Watermelon UI is the single UI/template foundation. Its MIT license and source attribution are recorded in `THIRD_PARTY_NOTICES.md`. Other product references informed workflows only; no other dashboard template is used.
