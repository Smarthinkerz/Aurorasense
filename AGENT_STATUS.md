# AuroraSense agent status

## Last run
- Started: 2026-12-14 11:27 (Muscat, UTC+4)
- Finished: (in progress)
- State: RUNNING

## Previous run
- 2026-12-14 05:27 to 06:05 (Muscat), FINISHED

## Audited
- main 558aa88 at start: npm ci, lint, type check (client and server), build, bundle budget all green; npm audit 0 vulnerabilities; 207 server + 256 client tests pass.
- Planned step 3 (Studio live regions): Studio notices already go through one always present status region (keyed inner span), the paste error is role=alert, and the Landing pricing status is present from the first render. Nothing to fix.
- Planned step 4 (server messages customers read): found developer wording in live data errors ("Invalid stream request.", "Could not start the stream."), the JSON upload error ("JSON must be an array of objects..."), the quiz save error ("array of option indexes"), the live setting error ("Set live to true or false."), the generic upload fallback ("could not be parsed") and the API 404 ("Endpoint not found."). Fixed in #116.
- Planned step 5 (Account journey in smoke): download and delete were already covered; a successful keyboard password change was not. Added in #117.
- No new security, broken build or advertised feature problems found.

## Merged to main this run (merge commits, CI green on each)
- #116 Plain wording for live data and request errors. New server-messages test scans every customer sentence in the server source for dash characters, British spelling and developer terms (payments wording skipped); 3 route tests and a parser test pin the new messages.
- #117 Smoke: keyboard password change on the Account page (focus stays on Change password, success in exactly one live region, axe clean; download success also checked). Proven to fail when focus is not restored.
- main a924395 after the last merge: CI green; locally lint, type check, build, 212 server + 256 client tests and npm run smoke pass.

## Verified
- No working deployment to check (last deployment record is the failed Railway production one from July 2026). npm run smoke against a local production build passes on main and on #67.

## Open pull requests
- #67 Sign out other sessions when the password changes. Main (with #113, #116, #117) merged into it this run as d247e51, no conflicts. Locally lint, type check, build, 216 server + 256 client tests and npm run smoke (including the new keyboard password change check with its "other devices were signed out" wording) pass; CI was running at the end of this run. Still waits for Fathi because it changes the database schema.

## Needs Fathi
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet). Updated with main again this run; all local checks pass.
- Hosting: nothing has deployed since the failed Railway deployments in July 2026. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container. Rate limits are kept in memory per process, fine for one container.
- Paid users cannot cancel a subscription in the app (no Stripe billing portal), so they also cannot delete their account. Decide whether to add a billing portal link (touches payments) or handle cancellations by hand.
- Enterprise tier ($299) shows no features beyond Pro on the landing page because collaboration and API access are not built. Decide: build them, remove the tier, or add an honest "coming later" note to the card.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the server messages "Payments are not configured yet. Set STRIPE_SECRET_KEY ..." and "Stripe price ID for ... is not configured." (developer wording shown to customers) left untouched per the payments rule. The Studio also shows "Checkout is not configured on this deployment yet" with a dash character and developer wording; same decision. The new server message test skips payments wording until then. Checkout and webhook handlers have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Forgot password: no reset flow. It needs an email sender (a paid or account service). Pick a provider.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261213-*) could be deleted; the agent will not prune them without your confirmation.
- Resolved: GitHub Actions billing lock is gone; CI runs again.

## Next steps (in order)
1. Keep merging only on green CI plus local lint, type check, build, npm run budget, all tests and npm run smoke.
2. Confirm CI finished green on #67 (d247e51). If #67 is merged, rerun the two device check (sign in on two sockets, change password, the other is refused) and confirm live streams end for the signed out session; otherwise merge main into it again when main moves (check first whether another session already did).
3. Client copy pass: scan client/src for customer strings (notices, buttons, empty states) with the same dash, British spelling and developer term checks as server-messages.test.ts, skipping payments wording; turn it into a client test.
4. Smoke: add the live data journey for a Pro account seeded in the smoke database (Go live, ticks arrive, Live data off), with no outbound requests.
5. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
6. If Fathi picks hosting, verify the Dockerfile build end to end and run the smoke script against the live URL.
7. If Fathi allows payment tests and wording changes, add mocked tests for the checkout and webhook handlers and fix the payments messages.
