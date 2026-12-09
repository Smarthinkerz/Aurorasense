# AuroraSense agent status

## Last run
- Started: 2026-12-09 11:28 (Muscat, UTC+4)
- Finished: 2026-12-09 12:10 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main 5293850 at start: npm ci, lint, type check (client and server), build, tests: all green (179 server + 203 client). npm audit (production): 0 vulnerabilities.
- Open pull requests at start: #67 only (no comments or reviews from Fathi). Deployments: still none since July 2026. GitHub Actions still blocked (billing lock; test-and-build fails on main).
- Server hardening (planned step 5): Helmet and CORS were already on, but untested. Loaded a local production build in Chromium and found a real production only bug: the CSP had no worker-src, so the blob: Web Worker Tone.js uses for its audio clock was blocked ("Creating a worker from blob: violates ... script-src 'self'") and audio timing fell back to a drifting timer.
- Landing and auth keyboard pass (planned step 3), using axe-core on every page of the production build: no skip link (first Tab went to the nav), and one serious violation on Account (link inside a sentence told apart by color only). Auth error focus was already correct.
- 3D world without sight (planned step 4): stepping through points announced only "label, note"; the value and category were visible on the card but never spoken.

## Merged to main this run (merge commits)
- #90 Production CSP adds worker-src 'self' blob: (scripts stay 'self'). New security-headers.test.ts: CSP in production, none in development, nosniff, frame options, HSTS, referrer policy, no X-Powered-By, CORS only ever names CLIENT_ORIGIN. 7 new server tests.
- #91 "Skip to main content" link first on every page, focusing main (id="main"); the in-text Account link is underlined. 8 new client tests.
- #92 Point announcements and the point card say the value named by its column and the category ("Point 1 of 5: Muscat, sales 120, note A4"); the name is said once when label and color use the same column; card no longer breaks on a point without a value. 6 new client tests.
- CI could not run (billing lock). Each PR merged on local results: lint, type check, build, all tests. main 23a0411 after the last merge: 186 server + 217 client tests pass.

## Verified
- No working deployment to check. Local production build of main 23a0411 (throwaway JWT_SECRET, temporary SQLite, both deleted afterwards; server stopped by PID): /, /studio, /onboarding, /account, /auth, /api/health and /api/billing/tiers all 200; CSP carries worker-src 'self' blob:; Chromium run of register, upload CSV, Generate world, Play the data: no console errors; axe-core: no violations on any page; Tab then Enter moves focus to main.

## Open pull requests
- #67 Sign out other sessions when the password changes (draft). Main merged into it again this run (no rewrite, no conflicts); lint, type check, build and 190 server + 217 client tests pass on the branch. Still waits for Fathi because it changes the database schema (users.tokenVersion column, added at boot with default 0).

## Needs Fathi
- GitHub Actions is still blocked: "your account is locked due to a billing issue". No CI runs until the GitHub billing for the Smarthinkerz account is fixed. The agent keeps running the full checks locally before each merge.
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet). Updated with main again this run.
- Hosting: nothing has deployed since the two failed Railway deployments in July 2026. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container. Rate limits are kept in memory per process, fine for one container.
- Paid users cannot cancel a subscription in the app (no Stripe billing portal), so they also cannot delete their account. Decide whether to add a billing portal link (touches payments) or handle cancellations by hand.
- Enterprise tier ($299) shows no features beyond Pro on the landing page because collaboration and API access are not built. Decide: build them, remove the tier, or add an honest "coming later" note to the card.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. Checkout and webhook handlers have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Forgot password: no reset flow. It needs an email sender (a paid or account service). Pick a provider.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261209-point-details, including agent/20261208-xlsx-upload from merged #76) could be deleted; the agent will not prune them without your confirmation.

## Next steps (in order)
1. Check whether GitHub Actions runs again (check runs on main). Until it does, run lint, type check, build and all tests locally before every merge.
2. If #67 is merged, rerun the two device check (sign in on two sockets, change password, the other is refused) and confirm live streams end for the signed out session; if Fathi asks for changes, apply them on the same branch (merge main first). Otherwise merge main into it again.
3. Add a repeatable browser smoke script to the repo (Playwright against a local production build: no console errors or CSP blocks on every page, upload, generate, play), runnable locally while CI is blocked, with no outbound requests beyond localhost.
4. Pro environments without sight: check Neural Web, Ocean Depths and Cosmic Field (Pro accounts) for the same point announcements and visible focus, and reduced motion handling of animated scenes.
5. Paste data and onboarding quiz under screen reader with errors: confirm error text is tied to its field (aria-describedby) like the auth and account forms.
6. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
7. If Fathi picks hosting, verify the Dockerfile build end to end and run the smoke script against the live URL.
8. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers.
