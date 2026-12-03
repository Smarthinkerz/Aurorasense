# AuroraSense agent status

## Last run
- Started: 2026-12-03 05:28 (Muscat, UTC+4)
- Finished: 2026-12-03 05:44 (Muscat, UTC+4)
- State: FINISHED

## Audited
- npm ci, lint, client and server builds, tests, coverage, npm audit on main fe074d5: all green (116 server + 66 client tests), 0 vulnerabilities.
- Studio drag and drop (last run's next step 1): the data sources panel ignored dropped files. Confirmed gap.
- Paste detection of tab separated text (next step 2): detectFormat already maps it to CSV and a test covers it. No change needed.
- README and copy: the README tier table claimed 4K export (Pro) and collaboration and API access (Enterprise), which the same README says are not built. Landing page copy was already accurate.
- Vendor chunks (next step 4): three.js was bundled with the scene code, so any scene change forced a full three.js re-download.
- Deployment: still none (latest GitHub deployments are from July 2026).

## Merged to main this run (merge commits, CI green on each branch and on main)
- #44 Drag and drop upload: the data sources panel accepts a dropped file, shows "Release to upload" while dragging, reuses the picker's upload path; several files get "Drop one file at a time."; non file drags are ignored. 3 client tests, all fail on old main.
- #45 README tier table matches what is built (video capture, collaboration and API access "Not built yet"). Docs only.
- #46 Vendor chunks: vendor-react (highest priority), vendor-three, vendor-tone. Entry still never imports three.js or Tone.js. New vendorChunks.test.ts (fails on old main). A first non recursive attempt broke the scene at runtime and was caught in the browser before pushing.
- main now 5780e88 (CI green): lint clean, 116 server + 68 client tests, coverage floors pass, build passes, audit 0.

## Verified
- No working deployment to check. Local production builds (throwaway JWT_SECRET, temp SQLite) in headless Chromium: dropping weather.csv on /studio announced "weather" parsed: 2 rows; after the chunk split the landing hero canvas renders, Studio "Generate world" renders the canvas, no page errors. Servers stopped by PID; temp databases deleted.

## Open pull requests
- None.

## Needs Fathi
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built (the README tier table now says so plainly). Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the "Payments are not configured yet. Set STRIPE_SECRET_KEY ..." message (developer wording shown to customers) left untouched per the payments rule. The checkout and webhook handlers in server/src/routes/rest.ts have no tests; writing them touches payments, so it waits for your go. Decide provider, wording, and whether the agent may add payment tests.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261203-*, 44 PRs' worth) could be deleted; confirm if you want them pruned.

## Next steps (in order)
1. Studio: a dropped folder or a zero byte file; check what the server says for an empty upload and that the message is friendly (add a test either way).
2. Accessibility pass on the Studio sidebar with axe (headless) now that the drop zone exists; fix anything serious.
3. Large uploads: parseJson still JSON.parses the full upload (bounded by 10 MB); revisit only if memory becomes a problem.
4. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
