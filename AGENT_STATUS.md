# AuroraSense agent status

## Last run
- Started: 2026-12-03 17:28 (Muscat, UTC+4)
- Finished: 2026-12-03 17:41 (Muscat, UTC+4)
- State: FINISHED

## Audited
- npm ci, lint, client and server builds, tests, npm audit on main c9101ed: all green (120 server + 75 client tests), 0 vulnerabilities.
- Record video (last run's next step 3): free users got an honest notice on press, but the button gave no sign it was gated, and Go live opened a socket only to be refused. For Pro, the recorder hard coded video/webm, so on browsers without WebM recording (Safari) the click threw and nothing happened.
- Phone width (next step 2): local production build with Playwright at 390px. The header pushed the page to 445px (sideways scroll), the fixed sidebar left the 3D world 102px wide, and the dataset summary was cut off.
- Keyboard focus (next step 1): tabbed through Studio with a generated world. Order is header, sidebar, world, footer; every stop shows a visible focus ring; the paste panel moves focus into the textarea and Escape returns it to "Or paste data". No fix needed.
- Deployment: still none (latest GitHub deployment is from July 2026).

## Merged to main this run (merge commits, CI green on each branch and on main)
- #49 Honest, cross browser video capture: Record video and Go live show "Pro only" on the free tier; Go live explains the gate without a socket; recording picks WebM or MP4 (Safari) by support, explains when a browser cannot record, stops capture tracks, saves with the right extension, stops on unmount. README tier table updated. recorder unit test + 3 Studio tests (4 fail on old main).
- #50 Studio on phones: below 768px the header wraps, the sidebar stacks above a full width world at least 70 percent of the screen tall, and a new world scrolls into view. Desktop unchanged. 1 Studio test (fails on old main).
- main now 773b848 (CI green): lint clean, 120 server + 80 client tests, build passes.

## Verified
- No working deployment to check. Local production build of merged main (throwaway JWT_SECRET, temp SQLite): Studio has no horizontal overflow at 390, 768 and 1280px; canvas 390x591 on a phone (was 102x562); landing and sign in pages fit at 390px; no page errors. Server stopped by PID; temp database, node_modules and build output deleted.

## Open pull requests
- None.

## Needs Fathi
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built (the README tier table says so plainly). Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. The checkout and webhook handlers in server/src/routes/rest.ts have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261203-*, 46 PRs' worth) could be deleted; confirm if you want them pruned.

## Next steps (in order)
1. Phone width for the Onboarding quiz (/onboarding) and the paste panel inside Studio at 390px; fix if anything overflows.
2. Touch: on phones the world has no tap to play hint and the arrow key hint does not apply; check that tapping a point plays it and add a short touch hint if needed.
3. Large uploads: parseJson still JSON.parses the full upload (bounded by 10 MB); revisit only if memory becomes a problem.
4. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
