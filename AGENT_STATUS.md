# AuroraSense agent status

## Last run
- Started: 2026-12-01 23:28 (Muscat, UTC+4)
- Finished: 2026-12-01 23:46 (Muscat, UTC+4)
- State: FINISHED

## Audited
- npm ci, lint, type check, build (client and server), tests with coverage, npm audit on main 3699e17: all green (67 server + 60 client tests, audit 0).
- Paste feature: data copied from Excel or Google Sheets is tab separated. The paste panel classified it as plain text (word count) and the server split CSV on commas only, so semicolon CSV collapsed into one column.
- Once other delimiters parse, numbers like "31,5" (decimal comma, common in semicolon exports) would have been stored as 315: the parser stripped every comma as a thousands separator.
- The cognitive quiz is skippable, but `hasProfile` was never set on login or read anywhere, so people who skipped it had no hint their worlds use default tuning.
- Studio Play and Live buttons: they change their visible label with state, which is an accepted accessible pattern; adding aria-pressed would double announce. Reviewed, no change.
- Coverage gaps in realtime.ts (bad tokens, malformed payloads, failure path) and tiers.ts.
- Deployment: still none. GitHub shows only the two failed Railway deployments from July 2026.

## Merged to main this run (merge commits, CI green on each and on main 35f952d)
- #33 Feature fix: delimiter detection (comma, tab, semicolon, pipe; quotes ignored; steady column count wins) on the server, and the client paste detector recognizes the same. +9 tests.
- #34 Feature: login returns `hasProfile`; the Studio header shows "Take the quiz" until the quiz is taken, then "Retune profile". +3 tests.
- #35 Tests: realtime validation (malformed token, six bad join payloads, bad leave payloads, stream start failure) and tier rules. Server branch coverage 74% to 76%; floors 90/73/90/91.
- #36 Data correctness: per column decimal comma detection ("31,5" = 31.5, "1.204,5" = 1204.5); "12,000" still reads as twelve thousand. +5 tests.
- main now: lint and type check clean, 87 server + 63 client tests, coverage floors pass, build passes, audit 0.

## Verified
- No working deployment to check. Final main built and run locally in production mode (throwaway JWT_SECRET, temp SQLite), driven with headless Chromium: register, skip quiz, Studio shows "Take the quiz"; paste tab separated data with decimal commas, format detected as CSV, "parsed: 3 rows", stored values 31.5, -2.25, 1204.5; sign out and in, link still offered; take the 15 question quiz, back in Studio with "Retune profile"; no page errors; /api/health ok. Server stopped by PID.

## Open pull requests
- None.

## Needs Fathi
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built. Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the "Payments are not configured yet. Set STRIPE_SECRET_KEY ..." message (developer wording shown to customers) left untouched per the payments rule. The checkout and webhook handlers in server/src/routes/rest.ts have no tests; writing them touches payments, so it waits for your go. Decide provider, wording, and whether the agent may add payment tests.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-*, agent/20261201-*, 36 PRs' worth) could be deleted; confirm if you want them pruned.

## Next steps (in order)
1. Upload path: check that a semicolon .csv file uploaded through the file picker (not paste) gets the same delimiter and decimal comma handling end to end, and add a route level test.
2. Paste panel placeholder and help text mention only commas; consider a short hint that spreadsheet copies work too (customer copy: American English, no dash characters).
3. Server branch coverage: parser.ts JSON wrapper branches, synesthesia.ts remaining branches, rest.ts non payment routes.
4. parseJson still JSON.parses the full upload (bounded by 10 MB); revisit only if memory becomes a problem.
5. Chunk caching: split three.js and drei into a vendor chunk (low priority).
