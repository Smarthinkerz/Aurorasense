# AuroraSense agent status

## Last run
- Started: 2026-12-05 23:28 (Muscat, UTC+4)
- Finished: 2026-12-05 23:44 (Muscat, UTC+4)
- State: FINISHED

## Audited
- npm ci, lint, client and server builds (tsc + vite), tests on main 39ceafc: all green (120 server + 122 client). npm audit: 0 vulnerabilities.
- Open pull requests before this run: none. Deployment: still none (latest GitHub deployment is from July 2026).
- Last run's next steps 1 and 2 checked in a local production build with a Pro test account (40 row and 600 row CSVs).

## Found
- Selected point was marked only by a 1.6x size bump; with the Ocean glow it was hard to tell apart.
- Point sampling used a whole number stride: 600 rows drew only 300 of the 500 allowed points (501 rows drew 251), and the Studio never said rows were skipped.

## Merged to main this run (merge commit, CI green on branch and on main)
- #63 Selected point brightened 55 percent toward white in all five environments, written in place into the instance color attribute (a new array never reached the GPU; the first test run caught this). New selected-highlight.test.tsx (8 tests).
- #64 sampleEvenly uses the full 500 point budget, evenly spaced, first and last rows kept. Studio dataset card says "The world shows 500 of 600 rows, evenly spaced from first to last." 7 new tests.
- main now 2241eb4 (CI green): lint clean, 126 server + 131 client tests, build passes.

## Checked, no change needed
- Cosmic Field with 600 rows at 1440x900 and 390x844: points stay readable in front of the star halo.

## Verified
- No working deployment to check. Local production build (throwaway JWT_SECRET, temp SQLite, Pro test account): Ocean Depths selection and Cosmic Field at 1440x900 and 390x844, no page errors, "Point 5 of 500" on 600 rows. Servers stopped by PID; temp database, node_modules and build output deleted.

## Open pull requests
- None.

## Needs Fathi
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built (the README tier table says so plainly). Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. The checkout and webhook handlers in server/src/routes/rest.ts have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261204-*, plus agent/20261205-*; 60 PRs worth through #64) could be deleted; the agent will not prune them without your confirmation.

## Next steps (in order)
1. Record video export with the Ocean glow and the new selection color (not checked this run; same canvas, low risk).
2. Saved mappings generated before #64 keep the old 300 point sample until regenerated; consider a "Regenerate for more points" hint only if users report it.
3. Large uploads: parseJson still JSON.parses the full upload (bounded by 10 MB); revisit only if memory becomes a problem.
4. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
5. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers in server/src/routes/rest.ts and app.ts.
