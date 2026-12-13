# AuroraSense agent status

## Last run
- Started: 2026-12-13 17:27 (Muscat, UTC+4)
- Finished: not yet
- State: RUNNING (previous run 11:27 to 12:01 finished)

## Audited
- main d3eaa03 at start: npm ci, lint, type check (client and server), build all green; npm audit 0 vulnerabilities. Tests: 1 server test failed once (realtime "reports a generic error when starting the stream fails"), then passed on reruns: a flaky test, fixed in #105.
- Open pull requests at start: #67 only, no new comments or reviews. GitHub Actions still blocked (latest check run: "The job was not started because your account is locked due to a billing issue"). Deployments: none since the two failed Railway ones in July 2026.
- No new security, broken build or advertised feature problems found.
- Planned step 3 (performance budget): first page 79.7 KB gzip; largest chunk is the 3D engine (213.8 KB gzip), loaded only by the Studio.
- Planned step 4 (Studio controls, keyboard and screen reader) found two real problems: Export image gave no confirmation, and the same message twice in a row (pressing a Pro only control again) was not read again.
- Planned step 5 (real file uploads in the smoke): CSV via the picker, XLSX via drag and drop and a too large file all announce once; no app problems.

## Merged to main this run (merge commits)
- #105 Fix flaky stream start failure test: the one shot mock could be used up by stream revalidation timers from earlier tests; the mock now fails only for the test's own dataset. Test only.
- #106 Bundle size budget: npm run budget gzips every client asset and fails when the first page (95 KB), any chunk (vendor-three 250 KB, vendor-tone 72 KB, vendor-react 70 KB, Studio 24 KB, entry 9 KB, others 10 KB) or all JavaScript (440 KB) goes over budget. 7 unit tests. Added to the CI workflow after the build.
- #107 Studio announcements: Export image now says "Image exported."; each Studio message is inserted afresh so a repeated message is read again. 2 new tests, both fail on the old code. Smoke checks the PNG download and both messages are in exactly one live region.
- #108 Upload journey in the smoke: fresh account, CSV through the file picker, Excel workbook dropped on the data sources panel, then a file over the 10 MB limit; each result announced once, the large file not added, axe clean. Workbook and large CSV built by tested helpers (no fixtures).
- CI could not run (billing lock). Each PR merged on local results. main 39ffcca after the last merge: lint, type check, build, budget, 202 server + 248 client tests, npm audit 0, npm run smoke all pass.

## Verified
- No working deployment to check. npm run smoke against a local production build of main 39ffcca: all pages 200, zero outbound requests, mouse, keyboard only, upload and phone journeys complete with no unexpected console errors, axe clean on every page and dynamic state, live region checks hold. Bundle budget passes.

## Open pull requests
- #67 Sign out other sessions when the password changes. Main (39ffcca) merged into it this run (no rewrite, realtime test merged automatically); lint, build, 206 server + 248 client tests and npm run smoke pass on the branch. Still waits for Fathi because it changes the database schema (users.tokenVersion column, added at boot with default 0).

## Needs Fathi
- GitHub Actions is still blocked: "your account is locked due to a billing issue". No CI runs until the GitHub billing for the Smarthinkerz account is fixed. The agent keeps running the full checks and the smoke script locally before each merge.
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet).
- Hosting: nothing has deployed since the two failed Railway deployments in July 2026. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container. Rate limits are kept in memory per process, fine for one container.
- Paid users cannot cancel a subscription in the app (no Stripe billing portal), so they also cannot delete their account. Decide whether to add a billing portal link (touches payments) or handle cancellations by hand.
- Enterprise tier ($299) shows no features beyond Pro on the landing page because collaboration and API access are not built. Decide: build them, remove the tier, or add an honest "coming later" note to the card.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. Checkout and webhook handlers have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Forgot password: no reset flow. It needs an email sender (a paid or account service). Pick a provider.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261213-upload-smoke) could be deleted; the agent will not prune them without your confirmation.

## Next steps (in order)
1. Check whether GitHub Actions runs again (check runs on main). Until it does, run lint, type check, build, npm run budget, all tests and npm run smoke locally before every merge.
2. If #67 is merged, rerun the two device check (sign in on two sockets, change password, the other is refused) and confirm live streams end for the signed out session; otherwise merge main into it again.
3. Run the server realtime test file 10 times in a row to confirm no other timing dependent tests remain; fix any that flake.
4. Keyboard pass on the Onboarding retune flow and the Studio upgrade buttons on the free plan (focus after checkout is refused because payments are off), checking each message is announced once.
5. Landing and Studio copy check against what is built today (no claims for features that do not exist, American English, no dash characters in customer copy, outside the payments wording Fathi must decide).
6. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
7. If Fathi picks hosting, verify the Dockerfile build end to end and run the smoke script against the live URL.
8. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers.
