# AuroraSense agent status

## Last run
- Started: 2026-12-04 05:28 (Muscat, UTC+4)
- Finished: not yet
- State: IN PROGRESS (previous run 2026-12-03 23:28 to 23:42 finished)

## Audited
- npm ci, lint, client and server builds, tests, npm audit on main 773b848: all green (120 server + 80 client tests), 0 vulnerabilities.
- Phone width (last run's next step 1): local production build, iPhone 13 emulation in Playwright. Onboarding quiz and the Studio paste panel fit at 390px with no sideways scroll; quiz answers advance on tap. No fix needed.
- Touch (next step 2): tapping a point in a generated world plays it and shows its label. Found a real problem: the camera keeps a fixed vertical field of view, so on a portrait phone the sides of every world were cut off (2 of 5 points visible in a 5 row test).
- Deployment: still none (latest GitHub deployment is from July 2026).

## Merged to main this run (merge commit, CI green on branch and on main)
- #51 Keep the whole world in frame on portrait phones: the camera pulls back on screens narrower than the design aspect so the visible width matches desktop (small edge margin, capped, inside the orbit limit). Desktop unchanged. Empty state hint now says "Tap or click any point". 4 new framing tests.
- main now d1d8179 (CI green): lint clean, 120 server + 84 client tests, build passes.

## Verified
- No working deployment to check. Local production build (throwaway JWT_SECRET, temp SQLite): on the phone emulator all points now in frame and tapping plays the note; desktop 1280x800 framing unchanged; no page errors. Server stopped by PID; temp database, node_modules and build output deleted.

## Open pull requests
- None.

## Needs Fathi
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built (the README tier table says so plainly). Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. The checkout and webhook handlers in server/src/routes/rest.ts have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261203-*, 47 PRs worth) could be deleted; confirm if you want them pruned.

## Next steps (in order)
1. Landing page hero and pricing at 390px on a real world (check the HeroAurora ribbon framing and the tier cards); fix overflow if any.
2. Studio on a tablet in portrait (768x1024): confirm the sidebar and world split works at the md breakpoint.
3. Large uploads: parseJson still JSON.parses the full upload (bounded by 10 MB); revisit only if memory becomes a problem.
4. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
