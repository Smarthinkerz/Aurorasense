# AuroraSense agent status

## Last run
- Started: 2026-12-14 17:27 (Muscat, UTC+4)
- Finished: 2026-12-14 17:51 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main 91b3027 at start: npm ci, lint, type check (client and server), build, bundle budget all green; npm audit 0 vulnerabilities; 212 server + 258 client tests and npm run smoke pass.
- Planned step 3 (delete while live, end to end): added to smoke (#120).
- Planned step 4 (README against the app): found three drifts. The Free environment is called "Abstract Geometric" in the app but "Geometric" in the README; the Tests bullet said the client only had a copy guard; the smoke section did not describe the live data journey. Fixed and pinned with a test (#121). Other claims checked and true: 15 question quiz, up to 500 points, GPT-4o-mini, 402 tier errors, React 18, Tailwind v4, Node 22.5, $49 and $299 prices, 3 free uploads, live mode Pro only.
- No new security, broken build or advertised feature problems found.

## Merged to main this run (merge commits, CI green on each)
- #120 Smoke: with live data on, the dataset is deleted in a second tab; the first tab must announce "This dataset was deleted, so its live data stopped." once, clear the readout and turn the switch off. Proven to fail with the server's deleted dataset check disabled.
- #121 README: environment name, Tests bullet and smoke description corrected; new server test readme-claims.test.ts checks prices, upload limits, Free environments and total, live mode gating and Node version against the code. Proven to fail when the README's Free uploads are changed.
- main 4b431dd after the last merge: CI green; locally lint, both type checks, build, budget, 217 server + 258 client tests and npm run smoke pass.

## Verified
- No working deployment to check (last deployment record is the failed Railway production one from July 2026). npm run smoke against a local production build passes on main.

## Open pull requests
- #67 Sign out other sessions when the password changes. Main merged into it twice this run (5c4b7e3 after #120, 4fe9d93 after #121), no conflicts. Locally lint, build, 221 server + 258 client tests and npm run smoke pass; CI green on 4fe9d93. Still waits for Fathi because it changes the database schema.

## Needs Fathi
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet). Updated with main again this run (4fe9d93); CI and all local checks pass.
- Hosting: nothing has deployed since the failed Railway deployments in July 2026. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container. Rate limits are kept in memory per process, fine for one container.
- Paid users cannot cancel a subscription in the app (no Stripe billing portal), so they also cannot delete their account. Decide whether to add a billing portal link (touches payments) or handle cancellations by hand.
- Enterprise tier ($299) shows no features beyond Pro on the landing page because collaboration and API access are not built. Decide: build them, remove the tier, or add an honest "coming later" note to the card.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the server messages "Payments are not configured yet. Set STRIPE_SECRET_KEY ..." and "Stripe price ID for ... is not configured." (developer wording shown to customers) left untouched per the payments rule. The Studio also shows "Checkout is not configured on this deployment yet" with a dash character and developer wording; same decision. The new server message test skips payments wording until then. Checkout and webhook handlers have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Forgot password: no reset flow. It needs an email sender (a paid or account service). Pick a provider.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261214-*) could be deleted; the agent will not prune them without your confirmation.
- Resolved: GitHub Actions billing lock is gone; CI runs again.

## Next steps (in order)
1. Keep merging only on green CI plus local lint, type check, build, npm run budget, all tests and npm run smoke.
2. If #67 is merged, rerun the two device check (sign in on two sockets, change password, the other is refused) and confirm live streams end for the signed out session; otherwise merge main into it again when main moves (check first whether another session already did).
3. Pin the remaining README claims in a client test: the 15 question quiz count, PNG export on every plan and video capture Pro only, and the "up to 500 points" limit on the server side.
4. Check the landing page plan cards against TIERS (prices, uploads, environments, live data, video) and pin them with a test, the same way as the README.
5. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
6. If Fathi picks hosting, verify the Dockerfile build end to end and run the smoke script against the live URL.
7. If Fathi allows payment tests and wording changes, add mocked tests for the checkout and webhook handlers and fix the payments messages.
