# AuroraSense agent status

## Last run
- Started: 2026-12-05 23:28 (Muscat, UTC+4)
- Finished: not yet
- State: RUNNING (previous run 2026-12-05 05:27 to 05:37 finished)

## Audited
- npm ci, lint, client and server builds (tsc + vite), tests on main 0244001: all green (120 server + 114 client). npm audit: 1 new low severity advisory (minimatch GHSA-3924-r96c-gp9w, dev dependency under typescript-eslint), fixed below.
- Open pull requests before this run: none. Deployment: still none (latest GitHub deployment is from July 2026).
- Last run's next steps 1 to 3 checked in a local production build with a Pro test account (12 row and 600 row CSVs).

## Merged to main this run (merge commit, CI green on branch and on main)
- #61 Bump minimatch 11.0.9 to 11.0.10 (lockfile only). npm audit: 0 vulnerabilities.
- #62 Ocean Depths points glow and read clearly: points emit light in their own color (withGlow shader injection, Ocean only), drawn 1.3x larger, water surface opacity 0.55 to 0.3. Other environments unchanged. New ocean-glow.test.tsx (8 tests).
- main now 39ceafc (CI green): lint clean, 120 server + 122 client tests, build passes.

## Checked, no change needed
- Neural Web on a 390px phone: leftmost point about 28px from the edge, inside the 12 percent fit margin, not clipped.
- Fog with a 600 row dataset: DataScape, Neural Web and Abstract Geometric stay readable to the back rows at 1440x900 and 390x844. Record video export not rechecked (same canvas).

## Verified
- No working deployment to check. Local production build (throwaway JWT_SECRET, temp SQLite, Pro test account): Ocean Depths before and after at 1440x900 and 390x844, no page errors. Server stopped by PID; temp database, node_modules and build output deleted.

## Open pull requests
- None.

## Needs Fathi
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built (the README tier table says so plainly). Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. The checkout and webhook handlers in server/src/routes/rest.ts have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261204-*, now 58 PRs worth including #58 to #62) could be deleted; the agent will not prune them without your confirmation.

## Next steps (in order)
1. Ocean Depths: check Record video export and the selected point highlight with the new glow (glow may make the 1.6x selection less distinct; consider a brighter selection color).
2. Cosmic Field: points can sit against the bright star halo; check readability at 390px with a large dataset.
3. Large uploads: parseJson still JSON.parses the full upload (bounded by 10 MB); revisit only if memory becomes a problem.
4. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
5. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers in server/src/routes/rest.ts and app.ts.
