# AuroraSense agent status

## Last run
- Started: 2026-12-04 17:28 (Muscat, UTC+4)
- Finished: 2026-12-04 17:58 (Muscat, UTC+4)
- State: FINISHED

## Audited
- npm ci, lint, client and server builds (tsc + vite), tests, npm audit on main 2aa0be1: all green (120 server + 101 client tests), 0 vulnerabilities.
- Open pull requests before this run: none. Deployment: still none (latest GitHub deployment is from July 2026).
- Last run's next step 1 (tablet portrait framing): reproduced at 768x1024 in a local production build. Root cause is the low camera angle (about 25 degrees): a flat, wide world becomes a thin strip on a tall pane. Letting the point fit decide the distance alone did not help, because the server never packs points tighter than about 18 units each side (spread is 18 to 44 depending on profile).
- Last run's next step 3: trimmed upload message printed a raw row count.

## Merged to main this run (merge commit, CI green on branch and on main)
- #56 Group thousands in the trimmed upload message: "the first 12,500 rows were kept" now uses rowLabel. 1 new test.
- #57 Show more of the world on portrait screens: new studioCameraBase(aspect) in client/src/three/framing.ts tilts the camera up on portrait screens (default angle at square, 48 degrees at half as wide as tall and narrower, smooth in between, same distance); with points, the fit floor is the default distance instead of the full terrain pullback. SceneRoot uses it for position, fit and orbit max distance. Landscape unchanged. 6 new tests.
- main now 52c37c1 (CI green): lint clean, 120 server + 107 client tests, build passes.

## Verified
- No working deployment to check. Local production build (throwaway JWT_SECRET, temp SQLite, 5 row dataset): at 768x1024 the DataScape ground fills about 380px of height instead of about 230px with every point on screen; Abstract Geometric at 768x1024 and a 390x844 phone also fine; 1440x900 desktop unchanged; no page errors. Server stopped by PID; temp database, node_modules and build output deleted.

## Open pull requests
- None.

## Needs Fathi
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built (the README tier table says so plainly). Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. The checkout and webhook handlers in server/src/routes/rest.ts have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261204-*, now 53 PRs worth including #56 and #57) could be deleted; the agent will not prune them without your confirmation.

## Next steps (in order)
1. Landing header at 320px is still 16px too wide (rare screen size); consider a compact header below 360px.
2. Abstract Geometric on portrait: objects are on screen but small; check whether its layout spread could be framed tighter.
3. Review the other Studio environments (Neural Web, Ocean Depths, Cosmic Field; Pro only) on portrait with a Pro test account in a local build, since the new camera tilt applies to them too.
4. Large uploads: parseJson still JSON.parses the full upload (bounded by 10 MB); revisit only if memory becomes a problem.
5. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
