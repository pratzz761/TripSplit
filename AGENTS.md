# TripSplit — Codex Repository Instructions

Read `BlueTrips_Blueprint_v1.4.md` before implementing a feature. The blueprint is the source of truth for product scope, architecture, UI, acceptance criteria and release constraints. The original GDG IIT Patna × Hack2Skill TripSplit problem statement is the source of truth for hackathon requirements.

## Product constraints

- Build **TripSplit**, a responsive browser-based web application matching the hackathon source brief. Do not build native mobile apps.
- The root `/` route must always show the public TripSplit dashboard/home for signed-out visitors; never redirect the initial visit to login. Provide a public, clearly labeled, read-only `/demo` preview with isolated demo data.
- Authentication is action-gated: require sign-in/sign-up when a guest selects Create a trip, submits a valid invite code to join, or accesses private trip data. Preserve the pending internal destination through authentication and resume the action after login.
- Invite-code entry is public; validate the code safely, then require authentication and explicit confirmation before creating membership. Invalid/expired/revoked codes must show an error without forcing login.
- After logout, return to `/`. Reject external/malformed post-auth return paths to prevent open redirects.
- Implement only the six MVP modules: Auth/profiles, trip/group management, multi-stop route planning, expenses, balances/settlement, analytics/trip closure.
- Do not add bonus features (AI, maps, weather, chat, booking, payment gateway, currency conversion) before all MVP acceptance criteria pass.
- Preserve the Rajasthan demo scenario and the problem statement's late-joiner, early-leaver, exact-split, rounding, circular-debt and multi-user editing cases.

## UI constraints — Tallie only

- Tallie Dashboard from Watermelon UI is the sole visual/template foundation for every route and module.
- Do not import or mix Agndex, Capitalio, Mosaic, Horizon, or other dashboard templates.
- Use the same Tallie-derived app shell, spacing, typography, surfaces, table/list patterns, filter bars, drawers/dialogs, badges and chart style across the product.
- Apply the approved TripSplit warm light tokens from the blueprint: background `#F5F3EC`, surface `#FFFFFF`, primary `#6F8065`, primary hover `#5C6D54`, secondary `#C47A5A`, highlight `#C5A15A`, main text `#292D27`, muted `#74796E`, soft sage `#E5EBDD`, and borders `#E5E2D8`. Do not use blue, purple, neon, gradients or glassmorphism. Keep surfaces restrained; accents communicate meaning or action.
- On desktop, collapse the shared Tallie sidebar to about 72 px and expand it on hover or keyboard focus to about 248 px as an overlay. Include pin/unpin and reduced-motion support. On mobile use an accessible drawer.
- Product references (Splitwise, Wanderlog, Lambus, YatraFlow, OpenTrip) may inform workflows and domain logic, not the visual design or source-code reuse.
- Keep the UI responsive, keyboard accessible and usable with reduced-motion preferences.
- Never leave a fake button, fake balance, unlabelled fixture data or a success toast before the server confirms the write.
- Public demo fixtures must be visibly labeled, read-only and isolated from actual member data.

## Architecture constraints

- Use React + TypeScript + Vite, Tailwind CSS, shadcn-style components, Supabase, TanStack Query, React Hook Form + Zod, Recharts, Lucide, Vitest and Playwright as specified in the blueprint.
- Keep domain logic in typed service/domain modules, not inside React components.
- All currency is integer paise (`bigint` in the database). Never use floating-point arithmetic for financial calculations.
- Expense eligibility uses membership timestamps in the trip timezone. Persist per-expense shares and explicit Admin overrides; never recompute historical shares from the current member list.
- Settlement suggestions are not actual payments. Only a separately recorded transfer changes balances.
- Use atomic database transactions/RPCs for multi-table financial and route mutations.
- RLS, constraints and database-side validation enforce permissions. Frontend visibility is not authorization.
- Never expose Supabase service-role/secret keys in browser code, Vite environment variables, Git history or public documentation.
- Realtime updates must not double-apply financial writes. The database is the source of truth; use targeted query invalidation/refetch.

## Six development phases

The project has exactly six owner-triggered development phases. The initial repository audit is preflight and is not counted as a phase. Complete only the phase named in the current owner prompt; never start the next phase automatically.

1. **Phase 1 — Frontend foundation, Tallie UI, public home and authentication:** React/Vite/TypeScript/Tailwind setup, Tallie-only shell, TripSplit public `/`, read-only `/demo`, Supabase client/Auth/profiles and action-gated login.
2. **Phase 2 — Database/security foundation and trip/group management:** profiles, trips, trip members, invites and initial origin/destination stop schema; constraints, indexes, RLS/RPC, trip CRUD, roles, invite validation, join/leave timestamps and overview.
3. **Phase 3 — Multi-stop route planner:** ordered stops, route segments/modes, timing/notes, atomic insertion/reordering/deletion and concurrency handling.
4. **Phase 4 — Expense management and splitting engine:** expenses/shares, equal/exact splits, fixed costs, join/leave eligibility, Admin overrides, integer-paise rounding and atomic writes.
5. **Phase 5 — Balances, settlement, analytics and trip closure:** running balances, deterministic debt simplification, record actual transfers separately, charts, reconciliation and closure.
6. **Phase 6 — End-to-end integration, hardening, demo and release preparation:** full Rajasthan scenario, security and responsive QA, required tests, README, screenshots, `.env.example`, Vercel prep; owner performs production deployment.

Use the acceptance gates in Section 10 of the blueprint. If usage is constrained, prioritize security/data integrity and required flows before visual polish; explicitly report any deferred acceptance criterion.

## Codex working protocol

- For the initial preflight only, inspect and propose the plan without editing. For each owner-triggered phase prompt, give a concise execution plan (maximum 10 bullets) and then implement that phase in the same task unless a material ambiguity, security issue or architecture-changing decision requires clarification.
- Work on one of the six numbered phases from the blueprint at a time. Do not start the next phase unless explicitly asked.
- If a requirement is ambiguous, state the assumption and ask before making a material architectural change. Do not invent requirements.
- Prefer small, reviewable diffs. Do not rewrite unrelated files or silently replace existing work.
- Before editing database schema, explain migration impact and rollback considerations.
- After each phase run relevant tests, typecheck, lint and production build. Report exact commands and actual results; never claim a check passed without running it.
- Review changed code for access-control, data-integrity and regression risks. Use `/review` where available.
- Keep the phase checklist/`PLAN.md` current and summarize remaining work at the end of each phase.
- Do not reveal or generate hidden chain-of-thought. Provide concise plans, decisions, trade-offs, risks and verification steps instead.

## Definition of done for each phase

A phase is complete only when:
1. Its acceptance criteria are implemented.
2. Relevant tests pass.
3. Typecheck, lint and production build pass (or failures are explicitly recorded with a reason).
4. No required control is a placeholder or fake action.
5. The owner has reviewed the visual/browser behavior for UI changes.
6. The changed files and any migration/release risks are summarized.

## Deployment boundary

- The project owner performs production account creation, production Supabase configuration, GitHub publishing and Vercel deployment.
- Codex may prepare migrations, environment-variable names, `.env.example`, Vercel configuration and a manual deployment checklist.
- Never ask the owner to paste production secrets into Codex chat. Never deploy to production without an explicit owner action.

## Current implementation status

- Shared currency, location and IANA timezone autocomplete controls are implemented with local suggestions and custom location entry; no geocoding API or extra package is required.
- Phase 4 expense implementation is in place: integer-paise expense/share storage, atomic RPCs, membership-time eligibility, fixed expenses, Admin overrides and the Tallie expense ledger. See `PLAN.md` for the migration and exact verification results.
- Phase 4 is implemented; owner desktop/mobile review remains an acceptance check. Phase 5 has not started and still requires a separate owner prompt.
