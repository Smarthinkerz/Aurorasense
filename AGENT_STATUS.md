# AuroraSense agent status

## Current run
- Started: 2026-12-14 05:27 (Muscat, UTC+4)
- State: IN PROGRESS

## Previous run
- Started: 2026-12-13 23:27 (Muscat, UTC+4)
- Finished: 2026-12-14 00:05 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main 80e11c1 at start: npm ci, lint, type check (client and server), build, bundle budget all green; npm audit 0 vulnerabilities; 204 server + 254 client tests pass; npm run smoke passes.
- CI: GitHub Actions works again. The billing lock is gone; check runs on main and on every PR this run completed (test-and-build).
- Planned step 5 (server error messages customers read): wording is already plain, American English, no dash characters. Found a real problem instead: the upload route sent any error's raw message to the customer, so a database failure would show internal text (paths, SQLite codes) as "Couldn't read that data: ...". Fixed in #112.
- Planned step 4 (Account page keyboard and screen reader pass, Chromium against a local production build): after a successful password change from the button, focus fell to the page body (confirmed in Chromium). The two success messages were role=status elements inserted with their text, which many screen readers do not announce. Export, delete confirm and error paths were already correct. Fixed in #114.
- CI found a flaky server test: the large workbook test took 5.1 s under coverage on a GitHub runner and hit the 5 s timeout (failed #113, which did not touch it). Fixed in #115.
- No new security, broken build or advertised feature problems found.

## Merged to main this run (merge commits, CI green on each)
- #112 Never show internal error text when an upload cannot be saved. Parser problems throw ParseError and keep their plain 422 message; a save failure is logged and returns 500 "Your data was read but could not be saved. Try again in a moment." 3 new tests (the storage one fails on the old code).
- #115 Give the large workbook test a 30 s timeout (fixture compression is slow on CI; assertion unchanged).
- #114 Account page: focus returns to Change password after a successful change; both success live regions are always in the page and only their text changes. 2 new tests (fail on the old code), 2 updated. Checked in Chromium.
- #113 npm run smoke now runs a retune journey: finish the quiz, open Retune profile, saved answers pressed, Back to studio footer, change one answer and confirm it saved, then a forced save failure announces the error and returns focus to the chosen answer; axe clean. Proven to fail when saved answers are not loaded.
- main 558aa88 after the last merge: CI green; locally lint, type check, build, budget, 207 server + 256 client tests, npm audit 0 and npm run smoke all pass.

## Verified
- No working deployment to check (last deployment record is the failed Railway production one from July 2026). npm run smoke against a local production build of main plus #113: all pages, upload, generate, play, keyboard, phone and retune journeys pass with no console errors or outbound requests, axe clean.

## Open pull requests
- #67 Sign out other sessions when the password changes. Main (with #112, #114, #115) merged into it this run; the Account conflict was resolved keeping its wording "Your password was changed and your other devices were signed out." in the new always present status region. Lint, type check, build, 211 server + 256 client tests and npm run smoke pass; CI green. Note: an identical merge commit (7f50c07) was pushed to this branch by another Claude session at 23:56 while this run was preparing the same one; contents match, so this run kept that one. Still waits for Fathi because it changes the database schema (users.tokenVersion column, added at boot with default 0).

## Needs Fathi
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet).
- Hosting: nothing has deployed since the failed Railway deployments in July 2026. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container. Rate limits are kept in memory per process, fine for one container.
- Paid users cannot cancel a subscription in the app (no Stripe billing portal), so they also cannot delete their account. Decide whether to add a billing portal link (touches payments) or handle cancellations by hand.
- Enterprise tier ($299) shows no features beyond Pro on the landing page because collaboration and API access are not built. Decide: build them, remove the tier, or add an honest "coming later" note to the card.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the server messages "Payments are not configured yet. Set STRIPE_SECRET_KEY ..." and "Stripe price ID for ... is not configured." (developer wording shown to customers) left untouched per the payments rule. Checkout and webhook handlers have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Forgot password: no reset flow. It needs an email sender (a paid or account service). Pick a provider.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261213-*) could be deleted; the agent will not prune them without your confirmation.
- Resolved: GitHub Actions billing lock is gone; CI runs again.

## Next steps (in order)
1. Keep merging only on green CI plus local lint, type check, build, npm run budget, all tests and npm run smoke.
2. If #67 is merged, rerun the two device check (sign in on two sockets, change password, the other is refused) and confirm live streams end for the signed out session; otherwise merge main into it again (check first whether another session already did).
3. Studio pass for the same live region pattern fixed on the Account page: find role=status or role=alert elements that are mounted together with their text (paste panel, dataset delete, generate, narration) and check each is announced once in Chromium.
4. Review realtime (socket) error messages customers can see ("Invalid stream request.", "Could not start the stream.") and the 404 "Endpoint not found." for plain wording; extend server copy tests to every customer facing server string except payments.
5. Add the Account page journey to npm run smoke: change password with the keyboard (focus stays on the button, success said once), download data, open and cancel delete with Escape.
6. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
7. If Fathi picks hosting, verify the Dockerfile build end to end and run the smoke script against the live URL.
8. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers.
