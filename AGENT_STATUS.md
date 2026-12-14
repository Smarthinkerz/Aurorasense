# AuroraSense agent status

## Last run
- Started: 2026-12-14 11:27 (Muscat, UTC+4)
- Finished: 2026-12-14 11:58 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main a924395 at start: npm ci, lint, type check (client and server), build, bundle budget all green; npm audit 0 vulnerabilities; 212 server + 256 client tests pass. CI green on main and on #67 (d247e51).
- Planned step 3 (client copy pass): scanned every client string literal and JSX text. Only the payments notice ("Checkout is not configured on this deployment yet" with a dash) fails, and it stays allowlisted. Nothing else to fix; added a guard test (#118).
- Planned step 4 (live data in smoke): added (#119).
- No new security, broken build or advertised feature problems found.

## Merged to main this run (merge commits, CI green on each)
- #118 Client copy test now checks every customer sentence for dash characters, spaced hyphens, British spelling and developer terms (payments wording skipped). Proven to fail on an injected bad sentence.
- #119 Smoke: a throwaway account is promoted to Pro in the throwaway smoke database (no Stripe, no outbound requests), pastes data, presses Go live: "Live data on." announced once, simulated ticks for the sales column arrive and change, switch pressed, axe clean; Live on turns it off: "Live data off." announced once, readout cleared. Proven to fail when the server stops sending ticks.
- main 91b3027 after the last merge: CI green; locally lint, build, 212 server + 258 client tests and npm run smoke pass.

## Verified
- No working deployment to check (last deployment record is the failed Railway production one from July 2026). npm run smoke against a local production build passes on main and on #67.

## Open pull requests
- #67 Sign out other sessions when the password changes. Main (with #118, #119) merged into it this run as 4a941fa, no conflicts. Locally lint, build, 216 server + 258 client tests and npm run smoke pass; CI green. Still waits for Fathi because it changes the database schema.

## Needs Fathi
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet). Updated with main again this run (4a941fa); CI and all local checks pass.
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
2. If #67 is merged, rerun the two device check (sign in on two sockets, change password, the other is refused) and confirm live streams end for the signed out session; otherwise merge main into it again when main moves (check first whether another session already did).
3. Smoke: a Pro account deleting the dataset while live data is on gets "This dataset was deleted, so its live data stopped." once and the switch turns off (server revalidation path, end to end).
4. Audit the README and server/README style docs against the app for any claim that no longer matches (formats, limits, plans), and pin each true claim with a test.
5. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
6. If Fathi picks hosting, verify the Dockerfile build end to end and run the smoke script against the live URL.
7. If Fathi allows payment tests and wording changes, add mocked tests for the checkout and webhook handlers and fix the payments messages.
