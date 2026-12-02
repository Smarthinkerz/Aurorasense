# AuroraSense agent status

## Current run
- Started: 2026-12-02 11:28 (Muscat, UTC+4)
- State: IN PROGRESS

## Last run
- Started: 2026-12-02 05:28 (Muscat, UTC+4)
- Finished: 2026-12-02 05:46 (Muscat, UTC+4)
- State: FINISHED

## Audited
- npm ci, lint, type check (client and server builds), tests, build on main 35f952d: all green (87 server + 63 client tests).
- npm audit: NEW, 4 high. Advisory GHSA-37g9-w4hg-h9qr (ws 8.0.0 to 8.22.2, memory exhaustion DoS through unbounded automatic pong replies). The server's socket.io stack (socket.io-adapter) and engine.io-client resolved ws 8.21.0.
- Upload path (last run's step 1): files go through the same parseCsv as paste. Byte order mark, CRLF, semicolons and decimal commas in uploaded files all parse correctly. Found a bug: an export starting with an Excel style `sep=;` line was read with `sep=` as the header (columns "sep=" and "", numbers left as text).
- Paste panel: the only guidance was a comma placeholder; nothing told people that copying cells from a spreadsheet works.
- Process note: piping lint through `tail` hides its exit code; one literal byte order mark slipped into a regex and CI caught it. Check exit codes directly.
- Deployment: still none. GitHub shows only the two failed Railway deployments from July 2026.

## Merged to main this run (merge commits, CI green on each and on main 2af79e3)
- #37 Security: npm override pins ws to ^8.23.1 everywhere. npm audit 4 high to 0. Realtime tests (socket.io-client to the real server) pass.
- #38 Data fix: `stripSepHint` drops an Excel `sep=` first line and uses the delimiter it names. Route level tests for files uploaded through the file picker (BOM, CRLF, semicolons, decimal commas, sep= line, tab data in a .txt with CSV chosen). +8 tests, 4 of which fail without the fix.
- #39 Paste panel hint under the box, linked with aria-describedby: "Copy cells straight from Excel or Google Sheets, or paste CSV, JSON or plain text. Commas, semicolons, tabs and pipes all work as separators." Client format detection skips a leading sep= line too. +1 test file case, Studio test asserts the hint.
- main now: lint clean, 95 server + 64 client tests, coverage floors pass (server branches 77.4%), build passes, audit 0.

## Verified
- No working deployment to check. Final main 2af79e3 built and run locally in production mode (throwaway JWT_SECRET, temp SQLite), driven with headless Chromium: register, skip quiz, upload a `sep=;` semicolon CSV with decimal commas through the file picker: "parsed: 3 rows", columns city (categorical) and temp (numeric), values 31.5, -2.25, 18.75. Paste panel shows the new hint, aria-describedby set, a pasted sep= block is detected as CSV. No page errors. /api/health ok. Server stopped by PID; temp database deleted.

## Open pull requests
- None.

## Needs Fathi
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built. Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the "Payments are not configured yet. Set STRIPE_SECRET_KEY ..." message (developer wording shown to customers) left untouched per the payments rule. The checkout and webhook handlers in server/src/routes/rest.ts have no tests; writing them touches payments, so it waits for your go. Decide provider, wording, and whether the agent may add payment tests.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-*, agent/2026120*-*, 39 PRs' worth) could be deleted; confirm if you want them pruned.

## Next steps (in order)
1. Server branch coverage: parser.ts JSON wrapper branches, synesthesia.ts remaining branches, rest.ts non payment routes.
2. Encoding: Excel on Windows often saves CSV as Windows-1252, not UTF-8. Check how an uploaded file with accented names (for example "Zürich" in 1252 bytes) is stored; consider detecting invalid UTF-8 and decoding as 1252, with a test.
3. Large uploads: parseJson still JSON.parses the full upload (bounded by 10 MB); revisit only if memory becomes a problem.
4. Chunk caching: split three.js and drei into a vendor chunk (low priority).
