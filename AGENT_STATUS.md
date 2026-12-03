# AuroraSense agent status

## Last run
- Started: 2026-12-03 11:27 (Muscat, UTC+4)
- Finished: 2026-12-03 11:42 (Muscat, UTC+4)
- State: FINISHED

## Audited
- npm ci, lint, client and server builds, tests, npm audit on main 5780e88: all green (116 server + 71 client tests), 0 vulnerabilities.
- Empty uploads (last run's next step 1): probed the API. Empty CSV said "The file contains no data rows."; empty or invalid JSON leaked the raw parser error ("Unexpected end of JSON input"); a dropped folder or empty file in Studio was sent to the server. Confirmed gaps.
- Accessibility (next step 2): headless axe (wcag2a, wcag2aa, best-practice) on a local production build. Findings: / had no main landmark and content outside landmarks; /auth had no main landmark and no h1; /studio had no h1. No contrast or label violations.
- Deployment: still none (latest GitHub deployment is from July 2026).

## Merged to main this run (merge commits, CI green on each branch and on main)
- #47 Empty uploads and invalid JSON: empty or whitespace only files return 422 EMPTY "That file is empty. Choose a file that has data in it."; blank paste returns "Paste some data first."; invalid JSON returns "That is not valid JSON. Check for missing quotes, commas or brackets."; Studio explains dropped folders and empty files without uploading. 4 server tests + 1 client test (fail on old main except the BOM JSON regression guard).
- #48 Landmarks and headings: landing content in <main> with a labeled pricing region; sign in page is a <main> with a screen reader h1 that follows the mode; Studio has a screen reader h1 in its header. 3 client tests (fail on old main). Note: the branch's merge of main (a38db3a) is a default git merge message without the Co-Authored-By line; not rewritten because history is never force pushed.
- main now c9101ed (CI green): lint clean, 120 server + 75 client tests, build passes, audit 0.

## Verified
- No working deployment to check. Local production build of the merged main (throwaway JWT_SECRET, temp SQLite) : empty CSV upload returns the new EMPTY message; axe reports 0 violations on /, /auth, /studio, and /studio with a generated world and the paste panel open; no page errors. Server stopped by PID; temp database, node_modules and build output deleted.

## Open pull requests
- None.

## Needs Fathi
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built (the README tier table now says so plainly). Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the "Payments are not configured yet. Set STRIPE_SECRET_KEY ..." message (developer wording shown to customers) left untouched per the payments rule. The checkout and webhook handlers in server/src/routes/rest.ts have no tests; writing them touches payments, so it waits for your go. Decide provider, wording, and whether the agent may add payment tests.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261203-*, 44 PRs' worth) could be deleted; confirm if you want them pruned.

## Next steps (in order)
1. Keyboard focus order check in Studio with Playwright (Tab through header, sidebar, footer controls; confirm visible focus rings and that the paste panel close returns focus).
2. Mobile width: Studio at 390px wide; the sidebar and footer controls likely overflow. Check and fix layout if broken.
3. "Record video" is shown to Free users in Studio while the tier table lists video capture under paid tiers; confirm what Free users get when they press it and make the button honest (disabled with "Pro only", like environments) if it is gated.
4. Large uploads: parseJson still JSON.parses the full upload (bounded by 10 MB); revisit only if memory becomes a problem.
5. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
