# AuroraSense agent status

## Last run
- Started: 2026-12-02 11:28 (Muscat, UTC+4)
- Finished: 2026-12-02 11:42 (Muscat, UTC+4)
- State: FINISHED

## Audited
- npm ci, lint, client and server builds (tsc), tests, npm audit on main 2af79e3: all green (95 server + 64 client tests), 0 vulnerabilities. There is no separate typecheck script; the builds run tsc.
- Upload decoding (last run's next step 2): uploads were always decoded as UTF-8. Two real bugs:
  - A Windows-1252 CSV from Excel on Windows stored "Zürich" with a replacement character.
  - Excel's "Unicode Text" export (UTF-16 with a byte order mark) was rejected as "That file looks binary" because of its NUL bytes.
- Server coverage (next step 1): GET /api/mappings/environments had no tests; parser text columns and two mapping fallbacks were uncovered.
- Deployment: still none.

## Merged to main this run (merge commits, CI green on each and on main c1b91c9)
- #40 Encoding: new services/encoding.ts decodeUpload. UTF-16 LE/BE when a BOM is present, binary check otherwise, strict UTF-8 (BOM stripped), fallback to Windows-1252. 8 tests; the two route level cases fail on old main.
- #41 Tests: environments endpoint (401, free plan shows only datascape and geometric, Pro and Enterprise show all), text column kind, categorical X past the 24 stored categories, empty numeric cells. Server branch coverage floor raised 73 to 76 (main 79%+).
- main now: lint clean, 109 server + 64 client tests, coverage floors pass, build passes, audit 0.

## Verified
- No working deployment to check. Main c1b91c9 built and run locally in production mode (throwaway JWT_SECRET, temp SQLite): /api/health ok; a Windows-1252 semicolon CSV upload stored Zürich and Málaga correctly with 8.5 and 19; a UTF-16 tab file with sourceType csv parsed; environments endpoint correct for a free user; /, /pricing, /login load in headless Chromium with no page errors. Server stopped by PID; temp database deleted.

## Open pull requests
- None.

## Needs Fathi
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built. Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the "Payments are not configured yet. Set STRIPE_SECRET_KEY ..." message (developer wording shown to customers) left untouched per the payments rule. The checkout and webhook handlers in server/src/routes/rest.ts have no tests; writing them touches payments, so it waits for your go. Decide provider, wording, and whether the agent may add payment tests.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-*, agent/2026120*-*, 41 PRs' worth) could be deleted; confirm if you want them pruned.

## Next steps (in order)
1. Tabular .txt files: a tab separated .txt (including Excel "Unicode Text") defaults to the plain text parser unless the person picks CSV. Consider auto detecting consistent tab columns in .txt uploads and routing them to the CSV parser, with tests, and check the Studio file picker flow in the browser.
2. Client side: confirm the Studio shows a clear message for the BINARY and FILE_TYPE errors (browser check), and add a client test if missing.
3. Large uploads: parseJson still JSON.parses the full upload (bounded by 10 MB); revisit only if memory becomes a problem.
4. Chunk caching: split three.js and drei into a vendor chunk (low priority).
