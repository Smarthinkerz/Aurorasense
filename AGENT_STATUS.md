# AuroraSense agent status

## Last run
- Started: 2026-12-14 23:27 (Muscat, UTC+4)
- Finished: 2026-12-14 23:48 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main 4b431dd at start (unchanged since the previous run): npm ci, lint, type check (client and server), build, bundle budget all green; npm audit 0 vulnerabilities; 217 server + 258 client tests and npm run smoke pass.
- Planned step 3 (pin remaining README claims): the 15 question quiz, "up to 500 points", PNG export on every plan and video capture Pro only had no test. Pinned (#122).
- Planned step 4 (landing plan cards against TIERS): no work needed. The cards render straight from GET /billing/tiers (the server's TIERS), so prices, uploads, live mode and video cannot drift; the one hard coded phrase "All five environments" is already pinned by Landing.test.tsx.
- No new security, broken build or advertised feature problems found.

## Merged to main this run (merge commit, CI green)
- #122 README claims: server readme-claims.test.ts now also checks the video capture row against TIERS export4k, the PNG on every tier sentence, that a 600 row dataset draws exactly MAX_POINTS (500) points and the README states that number, and that the trait extraction reads answer 15 but not 16 while the README says 15 questions. New client readme-claims.test.ts checks the README quiz length against the onboarding questions (QUIZ_QUESTION_COUNT). MAX_POINTS is a named export now; no behavior change. Each new check was proven to fail with the README changed.
- main 4a54a98 after the merge: CI green; locally lint, build, 220 server + 259 client tests and npm run smoke pass.

## Verified
- No working deployment to check (last deployment record is the failed Railway production one from July 2026). npm run smoke against a local production build passes on main.

## Open pull requests
- #67 Sign out other sessions when the password changes. Main merged into it again (cfb71d6, after #122), no conflicts. Locally lint, server type check, build, 224 server + 259 client tests and npm run smoke pass. Still waits for Fathi because it changes the database schema.

## Needs Fathi
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet). Updated with main again on 2026-12-14 23:45 Muscat (cfb71d6, after #122); locally lint, type check, build, 224 server + 259 client tests and npm run smoke pass.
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
2. If #67 is merged, rerun the two device check (sign in on two sockets, change password, the other is refused) and confirm live streams end for the signed out session; otherwise merge main into it again when main moves (check first whether another session already did), and confirm CI is green on cfb71d6.
3. Audit server error and validation paths without tests: run test:coverage and add tests for the least covered server routes (non payment), mocking every outbound service.
4. Check the dataset parse row cap against MAX_POINTS and the upload size limit stated in the app, and pin any customer facing limit text with a test.
5. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
6. If Fathi picks hosting, verify the Dockerfile build end to end and run the smoke script against the live URL.
7. If Fathi allows payment tests and wording changes, add mocked tests for the checkout and webhook handlers and fix the payments messages.
