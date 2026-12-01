# AuroraSense agent status

## Last run
- Started: 2026-12-01 17:28 (Muscat, UTC+4)
- Finished: 2026-12-01 17:45 (Muscat, UTC+4)
- State: FINISHED

## Audited
- npm ci, lint, type check, build (client and server), tests with coverage, npm audit on main 29a783c: all green (61 server + 42 client tests, audit 0).
- README promises "upload a CSV (or paste data)" and POST /api/datasets accepts a `content` field, but the Studio had no paste option. Advertised feature not working.
- Studio controls read their glyphs aloud (▶ ◉ ●); environment buttons gave no active state to screen readers.
- Coverage gaps: App route guards and Landing had no tests; synesthesia.ts branch coverage 55%; billing routes in rest.ts untested (payments, left alone).
- Deployment: still none. GitHub shows only the two failed Railway deployments from July 2026.

## Merged to main this run (merge commits, CI green on each and on main 3699e17)
- #29 Tests: 7 App route guard tests (no session, rejected token cleared, loading, signed in access, catch all) + 4 Landing tests. Client floors raised.
- #30 Studio accessibility: icon glyphs aria-hidden so buttons read "Play the data", "Go live", "Record video"; environments are a labeled group with aria-pressed on the active world; locked worlds read "Pro only". +1 test.
- #31 Feature: "Or paste data" panel in the Studio (data, format with auto detect, optional name), reusing the existing API. Escape closes and returns focus. +4 detectFormat tests, +2 Studio tests. Client floors 55/65/58/55.
- #32 Tests: 6 generateMapping tests (categorical X, datetime X, numeric color, determinism, sampling, constant columns). Server branch coverage 69% -> 74%; floors 87/70/88/88.
- main now: lint and type check clean, 67 server + 60 client tests, coverage floors pass, build passes, audit 0.

## Verified
- No working deployment to check. Final main built and run locally in production mode (throwaway JWT_SECRET, temp SQLite), driven with headless Chromium: register, open Studio, paste 3 CSV rows (format detected as CSV) named "Q1 revenue" -> "Q1 revenue" parsed: 3 rows; Environments group reports DataScape pressed; Generate world, Next point announces "Point 1 of 3: Jan, note C4"; Landing shows Free, Pro, Enterprise cards; no page errors; /api/health ok. Server stopped by PID.

## Open pull requests
- None.

## Needs Fathi
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built. Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the "Payments are not configured yet. Set STRIPE_SECRET_KEY ..." message (developer wording shown to customers) left untouched per the payments rule. The checkout and webhook handlers in server/src/routes/rest.ts also have no tests (rest.ts 46% branches); writing them touches payments, so it waits for your go. Decide provider, wording, and whether the agent may add payment tests.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-*, agent/20261201-*, 32 PRs' worth) could be deleted; confirm if you want them pruned.

## Next steps (in order)
1. Pasted CSV only splits on commas (server csv-parse default). Consider delimiter detection (tab, semicolon) on the server for pasted and uploaded CSV, with tests.
2. Onboarding redirect: after sign in, users with no profile go to /studio; check whether they should be sent to /onboarding first (AuthPage logic) and test it.
3. Server branch coverage: realtime.ts (lines 29, 40, 59-60, 92-93), parser.ts line 134, tiers.ts 54/77.
4. Studio: Play/Live buttons could expose aria-pressed with a constant label instead of swapping text; review with the live mode socket mocked.
5. parseJson still JSON.parses the full upload (bounded by 10 MB); revisit only if memory becomes a problem.
6. Chunk caching: split three.js and drei into a vendor chunk (low priority).
