# AuroraSense agent status

## Current run
- Started: 2026-12-01 17:28 (Muscat, UTC+4)
- State: IN PROGRESS

## Last run
- Started: 2026-12-01 11:28 (Muscat, UTC+4)
- Finished: 2026-12-01 11:44 (Muscat, UTC+4)
- State: FINISHED

## Audited
- npm ci, lint, type check, build (client and server), tests, npm audit on main 88b83d0. Lint, build and tests green (57 server + 33 client), but npm audit showed a new critical advisory: cross-spawn 7.0.6 (GHSA-ghv9-86vm-4v8m), via eslint and drei's cross-env. CI's `npm audit --omit=dev --audit-level=high` step would have failed every PR.
- Upload route: pasted `content` skipped the NUL byte (binary) check that files get; the 402 quota message hardcoded "3 free uploads".
- Client coverage gap: useSonification had no tests. Studio 3D points were mouse only.
- Deployment: still none. GitHub shows only the two failed Railway deployments from July 2026.

## Merged to main this run (merge commits, CI green on each and on main 29a783c)
- #24 Security: cross-spawn 7.0.6 -> 7.1.2 (lockfile only). npm audit 0.
- #25 Pasted content with NUL bytes returns 422 BINARY and stores nothing. +2 server tests.
- #26 Quota message built from the tier spec via uploadLimitMessage(); same wording today. +2 server tests.
- #27 7 tests for useSonification (Tone.js mocked). Client coverage 39% -> 50% lines, 48% -> 52% branches; floors raised to 46/48/45/47.
- #28 Studio keyboard access: scene is a focusable group, arrow keys and Previous/Next point buttons select a point, play its note and announce "Point n of N: label, note X". +2 Studio tests.
- main now: lint and type check clean, 61 server + 42 client tests, coverage floors pass, build passes, audit 0.

## Verified
- No working deployment to check. Final main (29a783c) built and run locally in production mode (throwaway JWT_SECRET, temp SQLite), driven with headless Chromium: pasted NUL content -> 422 BINARY; CSV upload, Generate world, arrow keys and Next point announce the right points; 4th free upload -> 402 with the spec based message; no page errors; /api/health ok. Server stopped by PID.

## Open pull requests
- None.

## Needs Fathi
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built. Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the "Checkout is not configured ... add Stripe keys" notice (dash and developer wording in customer copy) left untouched per the payments rule. Decide provider and wording.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-*, agent/20261201-*, now 28 PRs' worth) could be deleted; confirm if you want them pruned.

## Next steps (in order)
1. App routing guard tests (Protected redirect to /auth, onboarding redirect) and Landing page tests; lift client floors again.
2. Studio keyboard pass, rest: environment picker semantics (radio group?), Play/Live/Export/Record focus and labels with icons (the ▶ ◉ ● glyphs are read aloud).
3. Server branch coverage (69%): uncovered branches in synesthesia.ts and realtime.ts.
4. Pasted content is labeled "Pasted data" with no way to name it in the UI; check whether the client offers paste at all, and either add it or drop the API path from docs.
5. parseJson still JSON.parses the full upload (bounded by 10 MB); revisit only if memory becomes a problem.
6. Chunk caching: split three.js and drei into a vendor chunk (low priority).
