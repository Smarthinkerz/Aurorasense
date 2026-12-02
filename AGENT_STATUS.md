# AuroraSense agent status

## Last run
- Started: 2026-12-02 17:28 (Muscat, UTC+4)
- Finished: 2026-12-02 17:50 (Muscat, UTC+4)
- State: FINISHED

## Audited
- npm ci, lint, client and server builds (tsc), tests, coverage, npm audit on main c1b91c9: all green (109 server + 64 client tests), 0 vulnerabilities.
- Tab separated .txt uploads (last run's next step 1): a spreadsheet "Text (Tab delimited)" or Excel "Unicode Text" export saved as .txt was parsed as prose into a word count. Confirmed bug.
- Studio upload errors (next step 2): the Studio already shows the server message for FILE_TYPE and BINARY, but only the paste flow had a client test; the file picker flow had none.
- Deployment: still none.

## Merged to main this run (merge commits, CI green on each branch)
- #42 Tab delimited .txt: new looksTabSeparated in services/delimiter.ts (two or more lines, the same tab count on every sampled line, quotes respected). A .txt upload with no explicit sourceType that matches is parsed as CSV. Prose .txt, .md and explicit sourceType unchanged. 7 tests; the two table route cases fail on old main.
- #43 Client tests: Studio file upload rejected with 415 FILE_TYPE and 422 BINARY shows the server message, clears the input, re-enables the upload button.
- main now fe074d5: lint clean, 116 server + 66 client tests, coverage floors pass, build passes, audit 0.

## Verified
- No working deployment to check. Main fe074d5 built and run locally in production mode (throwaway JWT_SECRET, temp SQLite): /api/health ok; a tab separated weather.txt stored as csv with 2 rows (city categorical, temp numeric); a prose .txt still stored as text. Headless Chromium on /studio: picking weather.txt announced "weather" parsed: 2 rows; picking a binary file announced the binary message; no page errors. Server stopped by PID; temp database deleted.

## Open pull requests
- None.

## Needs Fathi
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built. Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the "Payments are not configured yet. Set STRIPE_SECRET_KEY ..." message (developer wording shown to customers) left untouched per the payments rule. The checkout and webhook handlers in server/src/routes/rest.ts have no tests; writing them touches payments, so it waits for your go. Decide provider, wording, and whether the agent may add payment tests.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-*, agent/2026120*-*, 41 PRs' worth) could be deleted; confirm if you want them pruned.

## Next steps (in order)
1. Confirm CI on main fe074d5 finished green (it was running when this run ended); if red, fix first.
2. Studio drag and drop: check whether the data sources panel accepts dropped files; if not, add a drop zone that reuses onFile, with a client test and a browser check.
3. Paste flow: detectFormat in client/src/lib/detectFormat.ts could recognize tab separated pasted text the same way (check it already maps to csv; add a test if missing).
4. Large uploads: parseJson still JSON.parses the full upload (bounded by 10 MB); revisit only if memory becomes a problem.
5. Chunk caching: split three.js and drei into a vendor chunk (low priority).
