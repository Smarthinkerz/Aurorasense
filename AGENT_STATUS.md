# AuroraSense agent status

## Last run
- Started: 2026-12-04 11:27 (Muscat, UTC+4)
- State: IN PROGRESS (previous run 05:28 to 06:05 finished; details below are from it until this run finishes)

## Audited
- npm ci, lint, client and server builds, tests, npm audit on main d1d8179: all green (120 server + 84 client tests), 0 vulnerabilities.
- Landing at phone width (last run's next step 1), local production build in Playwright: no sideways scroll at 390px, but the header was cramped (logo touching the Pricing link, Sign in and Start free each wrapped onto two lines) and the footer line had no side margin. Hero ribbon and the tier cards were fine.
- Studio on a tablet (next step 2): the sidebar and world split works at 768x1024 and 1024x768. Found a real problem in the world itself: on sparse profiles the server spreads points up to 44 units sideways and 35 deep, but the camera sat at a fixed distance, so points fell off screen on every device (desktop 1440x900 lost one of five points, tablets two or three).
- Deployment: still none (latest GitHub deployment is from July 2026).

## Merged to main this run (merge commit, CI green on branch and on main)
- #52 Keep the landing header on one line on phones: 16px gutter, smaller logo, tighter button padding, no wrapping, in page Pricing link hidden below the sm breakpoint, footer gutter. Fits from 360px up. 1 new test.
- #53 Keep every point of a spread out world in frame: the camera pulls back just far enough to show every point as the current environment draws it (Ocean and Geometric layouts moved to three/layout.ts and shared), never closer than the #51 screen shape rule, capped at 6x; fog and the orbit limit move back with it. Compact worlds unchanged. 9 new tests.
- main now a3131a3 (CI green): lint clean, 120 server + 94 client tests, build passes.

## Verified
- No working deployment to check. Local production build of merged main (throwaway JWT_SECRET, temp SQLite): landing has no horizontal scroll at 390, 768 and 1024; Studio with a pasted 5 row dataset shows all five points at 1440x900, 1024x768 and 768x1024; no page errors. Server stopped by PID; temp database, node_modules and build output deleted.

## Open pull requests
- None.

## Needs Fathi
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built (the README tier table says so plainly). Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. The checkout and webhook handlers in server/src/routes/rest.ts have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261204-*, 49 PRs worth) could be deleted; confirm if you want them pruned.

## Next steps (in order)
1. DataScape terrain vs points: the terrain is 46 units wide but sparse profiles place points across up to 88, so points float beyond the terrain edge. Match the terrain extent to the point spread (client), or bring the server spread in line with the terrain (changes new mappings only).
2. Landing header at 320px is still 16px too wide (rare screen size); consider a compact header below 360px.
3. Studio dataset list label "5r" (row count) reads as an abbreviation; make it "5 rows" if it fits the sidebar.
4. Large uploads: parseJson still JSON.parses the full upload (bounded by 10 MB); revisit only if memory becomes a problem.
5. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
