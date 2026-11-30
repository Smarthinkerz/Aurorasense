# AuroraSense agent status

## Last run
- Started: 2026-11-30 05:28 (Muscat, UTC+4)
- Finished: 2026-11-30 05:46 (Muscat, UTC+4)
- State: FINISHED

## Audited
- npm ci, client and server build (tsc + vite), tests (vitest, server and client), npm audit --omit=dev.
- Start of run: build and 20 tests green; audit showed 1 high (zod) and 5 moderate (csv-parse, qs via express, react-router).
- Still no ESLint config in the repo.
- Deployment: no Vercel project for AuroraSense (checked last run). Ships as one Docker container. No live URL, so nothing verified live.
- Local verification instead: production build served by the server, driven with headless Chromium. Landing renders with the 3D canvas, register leads to onboarding, Studio loads, no page errors.

## Merged to main this run (merge commits, CI and all tests green)
- #5 Upgrade zod to 4 and patch qs (high zod advisory, qs DoS). +6 validation tests.
- #6 Upgrade csv-parse to 7 (prototype replacement advisory). +7 parser tests.
- #7 Move client routing to react-router 7 (open redirect advisories). +2 SSR routing tests. npm audit --omit=dev: 0 vulnerabilities.
- #8 Stop realtime streams when the last listener leaves (timer kept running after stream:leave). +2 lifecycle tests.
- #9 Add GitHub Actions CI: npm ci, test, build, audit (high) on every PR and push to main.
- #10 Keep the free upload quota when datasets are deleted. Uploads logged as reserved system:dataset_upload events in the existing analytics_events table (no schema change). Clients can no longer post system: events. Multipart live=false no longer becomes true. +3 tests, each confirmed failing on old code.
- #11 Lazy load Studio, Onboarding and the 3D hero. Entry JS 1,346 kB to 195 kB (64 kB gzip). +2 guard tests.
- main now: 35 server + 7 client tests pass, build passes, CI green on PRs.

## Open pull requests
- None.

## Needs Fathi
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built. Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the "Checkout is not configured ... add Stripe keys" notice (dash and developer wording in customer copy) left untouched per the payments rule. Decide provider and wording.
- Deployment target: no hosting found. If it runs on the Alibaba server csb-fra, that server may be paused, so nothing could be verified live. Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite).
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.

## Next steps (in order)
1. Add ESLint (typescript-eslint, react hooks) for server and client with a lint script and CI step; fix findings.
2. Client tests for Studio flows (upload, generate, export gating) with the API mocked.
3. Parser robustness: Math.min/Math.max spread over large numeric columns can overflow the stack near the row cap; switch to a loop and add a test with config.maxStoredRows rows.
4. Rate limit auth routes (login and register) to slow brute force; check whether express-rate-limit is already present.
5. Split the SceneRoot chunk further (865 kB): load each environment on demand.
6. Upgrade dev tooling (vite 5 to 6, vitest 2 to 3) in separate PRs.
