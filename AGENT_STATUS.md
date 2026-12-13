# AuroraSense agent status

## Last run
- Started: 2026-12-13 05:27 (Muscat, UTC+4)
- Finished: 2026-12-13 05:57 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main 9f6127f at start: npm ci, lint, type check (client and server), build, tests: all green (193 server + 244 client). npm audit (all and production): 0 vulnerabilities. npm run smoke: pass.
- Open pull requests at start: #67 only, no new comments or reviews. GitHub Actions still blocked (the last check run on main failed without starting, billing lock). Deployments: none since the two failed Railway ones in July 2026.
- No new security, broken build or advertised feature problems found; nothing outside the planned accessibility work changed since the last run.
- Planned step 3 (axe at phone size, Pricing and paste panel on a phone): no issues found.
- Planned step 4 (keyboard journey part two) found two real problems on Account: Download my data dropped keyboard focus to the page body while the file was prepared, and Escape did nothing in the delete account form.
- Planned step 5 (screen reader announcements): no duplicates found; the check was proven by planting a duplicate status region.

## Merged to main this run (merge commits)
- #102 Phone journey runs axe-core at iPhone 13 size on /, /auth, /onboarding, /account, /studio, the open paste panel and the studio with a world; checks each Pricing plan button and Add pasted data are on screen and uncovered.
- #103 Keyboard journey part two: dataset delete confirmation opens on Cancel and Escape returns focus to Delete; Account password errors move focus to the field to fix; Download my data, Delete my account, Escape and Keep my account all keep focus. Fixes: focus returns to Download my data after the file is ready; Escape closes the account delete form. 2 Account tests, both fail on the old code.
- #104 Smoke asserts a failed sign in, a password mismatch, a paste error, the parsed message and the selected point description are each in exactly one live region, and no live region is nested in another.
- CI could not run (billing lock). Each PR merged on local results. main d3eaa03 after the last merge: lint, type check, build, 193 server + 246 client tests, npm audit 0, npm run smoke all pass. The new keyboard journey passed two runs in a row before merging.

## Verified
- No working deployment to check. npm run smoke against a local production build of main d3eaa03: all pages 200, CSP has worker-src blob:, fonts from the app, zero outbound requests, mouse, keyboard only and phone journeys complete with no console errors, axe clean on every page and dynamic state at desktop and phone size, live region checks hold.

## Open pull requests
- #67 Sign out other sessions when the password changes (draft). Main (d3eaa03) merged into it this run (no rewrite; Account.tsx merged automatically); lint, build, 197 server + 246 client tests and npm run smoke pass on the branch. Still waits for Fathi because it changes the database schema (users.tokenVersion column, added at boot with default 0).

## Needs Fathi
- GitHub Actions is still blocked: "your account is locked due to a billing issue". No CI runs until the GitHub billing for the Smarthinkerz account is fixed. The agent keeps running the full checks and the smoke script locally before each merge.
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet).
- Hosting: nothing has deployed since the two failed Railway deployments in July 2026. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container. Rate limits are kept in memory per process, fine for one container.
- Paid users cannot cancel a subscription in the app (no Stripe billing portal), so they also cannot delete their account. Decide whether to add a billing portal link (touches payments) or handle cancellations by hand.
- Enterprise tier ($299) shows no features beyond Pro on the landing page because collaboration and API access are not built. Decide: build them, remove the tier, or add an honest "coming later" note to the card.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. Checkout and webhook handlers have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Forgot password: no reset flow. It needs an email sender (a paid or account service). Pick a provider.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261213-live-regions) could be deleted; the agent will not prune them without your confirmation.

## Next steps (in order)
1. Check whether GitHub Actions runs again (check runs on main). Until it does, run lint, type check, build, all tests and npm run smoke locally before every merge.
2. If #67 is merged, rerun the two device check (sign in on two sockets, change password, the other is refused) and confirm live streams end for the signed out session; otherwise merge main into it again.
3. Performance budget: record the production bundle sizes and the time to first world in the smoke, and fail on a large regression.
4. Keyboard and screen reader pass on the remaining Studio controls: environment picker, Live mode start and stop, Record video (Pro only message for free users), image export; check each announces its result once.
5. Upload journey in the smoke with a real file (CSV and XLSX through the file input and drag and drop), including a too large file error announced once.
6. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
7. If Fathi picks hosting, verify the Dockerfile build end to end and run the smoke script against the live URL.
8. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers.
