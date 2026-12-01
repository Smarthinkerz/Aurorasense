# AuroraSense agent status

## Last run
- Started: 2026-12-01 05:28 (Muscat, UTC+4)
- Finished: 2026-12-01 05:38 (Muscat, UTC+4)
- State: FINISHED

## Audited
- npm ci, lint, type check and build (client and server), tests, npm audit. Start of run: all green (48 server + 31 client tests), audit 0 vulnerabilities.
- Upload route (`POST /api/datasets`): any unknown extension (.xlsx, .png, .exe, none) was silently parsed as CSV; binary files were accepted; names taken from file names were not length capped (typed names are capped at 120), kept control characters and could be empty (".csv" gave a blank name).
- Studio: dataset delete happened on one click with no confirmation, and a failed delete was an unhandled promise rejection with no message.
- No coverage measurement existed. Baseline taken this run: server 91% lines, 69% branches; client 39% lines, 48% branches. Almost all uncovered client lines are the Three.js environments, scene and audio engine (mocked in tests) and App.tsx.
- Deployment: GitHub shows two Railway deployments from July 2026 (environments "Aurorsense / production" and "thorough-joy / production"), both state failure, none since. No live URL to check.

## Merged to main this run (merge commits, CI green on each and on main)
- #21 Upload hardening: unsupported extensions return 415, binary files 422, clean capped names with "Untitled dataset" fallback, blank typed names rejected. +9 server tests (7 fail on old code), incl. the 413 size limit.
- #22 Delete confirmation in Studio: inline "This cannot be undone." step, focus on Cancel, Escape cancels and restores focus, focus moves to Upload after delete, errors announced. 3 tests replace the one-click test (all 3 fail on old code).
- #23 Coverage: @vitest/coverage-v8 (dev only), `npm run test:coverage`, CI runs it with floors a few points under baseline (server 85/63/88/86, client 35/44/38/36 for statements/branches/functions/lines).
- main now: lint clean, 57 server + 33 client tests pass, build passes, CI green, audit 0.

## Verified
- No working deployment. Final main (88b83d0) built and run locally in production mode (throwaway JWT_SECRET, temp SQLite) and driven with headless Chromium: a renamed .xlsx is refused with the new message, a CSV uploads and is announced, delete opens the confirm step with focus on Cancel, Escape returns focus to the delete button, confirming deletes and announces it, focus lands on Upload, no page errors, /api/health ok. Server stopped by PID.

## Open pull requests
- None.

## Needs Fathi
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built. Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the "Checkout is not configured ... add Stripe keys" notice (dash and developer wording in customer copy) left untouched per the payments rule. Decide provider and wording.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-*, agent/20261201-*) could be deleted; confirm if you want them pruned.

## Next steps (in order)
1. Raise client coverage: tests for useSonification (mock AudioContext/Tone) and App routing guards, then lift the client floors.
2. Studio keyboard pass: environment buttons, Play/Go live/Export controls, and the 3D canvas (points are mouse only; add a keyboard way to step through points and hear notes).
3. Pasted content path: apply the same binary (NUL byte) check to the `content` field and test it.
4. The 402 quota message hardcodes "3 free uploads"; build it from the tier spec so it cannot drift from tiers.ts.
5. Server branch coverage is 69%; target the uncovered branches in synesthesia.ts and realtime.ts.
6. parseJson still JSON.parses the full upload (bounded by the 10 MB limit); revisit only if memory becomes a problem.
7. Chunk caching: split three.js and drei into a vendor chunk (low priority).
