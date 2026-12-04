# AuroraSense agent status

## Last run
- Started: 2026-12-04 23:28 (Muscat, UTC+4)
- Finished: 2026-12-05 00:20 (Muscat, UTC+4)
- State: FINISHED

## Audited
- npm ci, lint, client and server builds (tsc + vite), tests, npm audit on main 52c37c1: all green (120 server + 107 client tests), 0 vulnerabilities.
- Security pass over server routes: auth required on datasets, mappings, profile, analytics and checkout; dataset reads and deletes are scoped to the owner; login and register rate limited. Nothing new found.
- Open pull requests before this run: none. Deployment: still none (latest GitHub deployment is from July 2026).
- Last run's next steps 1 to 3 (320px header, Abstract Geometric on portrait, Pro environments on portrait) checked in a local production build with a Pro test account.
- Found while doing step 3: no environment's fog or background ever reached the scene (declared inside a group), so Ocean Depths showed a black band above its water surface.

## Merged to main this run (merge commit, CI green on branch and on main)
- #58 Fit the landing header on 320px phones: below 360px tighter gutter, gaps, wordmark and button padding; page width now equals viewport at 320px (was 336px). 360px and up unchanged.
- #59 Center the Abstract Geometric grid on the origin: new geoCell helper in client/src/three/layout.ts used by both the columns and the points; the grid was offset half a gap and by empty rows, which made the portrait fit pull back further. 2 new tests.
- #60 Attach environment fog and backgrounds to the scene: fog and background now sit beside each environment's group so they attach to the scene. Ocean fog range 20 to 100 (was 8 to 60, never visible before) so deep rows stay readable. New dev dependency @react-three/test-renderer and atmosphere.test.tsx (fails on old code, passes now); vitest loads drei's ES build so tests share one copy of three.
- main now 0244001 (CI green): lint clean, 120 server + 114 client tests, build passes.

## Verified
- No working deployment to check. Local production build (throwaway JWT_SECRET, temp SQLite, Pro test account, 12 row CSV): all five environments at 1440x900, 768x1024 and 390x844 with no page errors; landing header measured at 320, 340, 359, 360, 390, 768 and 1280px. Server stopped by PID; temp database, node_modules and build output deleted.

## Open pull requests
- None.

## Needs Fathi
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built (the README tier table says so plainly). Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. The checkout and webhook handlers in server/src/routes/rest.ts have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261204-*, now 56 PRs worth including #58 to #60) could be deleted; the agent will not prune them without your confirmation.

## Next steps (in order)
1. Ocean Depths points are small and dim against the blue (predates #60; visible before the fog fix too). Check point size and emissive brightness in that environment, keeping other environments unchanged.
2. Neural Web on a 390px phone: the leftmost point sits right at the edge; check the fit margin for Neural Web's raw coordinates.
3. Now that fog is live, review fog ranges for DataScape, Neural Web and Abstract Geometric with large spread datasets (the camera fog shift in SceneRoot now takes effect) and with Record video exports.
4. Large uploads: parseJson still JSON.parses the full upload (bounded by 10 MB); revisit only if memory becomes a problem.
5. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
