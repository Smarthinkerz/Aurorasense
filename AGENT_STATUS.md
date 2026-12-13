# AuroraSense agent status

## Last run
- Started: 2026-12-13 17:27 (Muscat, UTC+4)
- Finished: 2026-12-13 17:55 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main 39ffcca at start: npm ci, lint, type check (client and server), build, bundle budget all green; npm audit 0 vulnerabilities; 202 server + 248 client tests pass.
- Planned step 3: server realtime test file run 10 times in a row and the full server suite 3 times: no flakes.
- CI: GitHub Actions still blocked ("The job was not started because your account is locked due to a billing issue"). Deployments: none since the two failed Railway ones in July 2026.
- Planned step 4 (keyboard pass, Chromium against a local production build): found two real problems. (a) When saving the quiz failed, the disabled answers dropped keyboard focus to the page. (b) Retune profile opened a blank quiz (none of the saved answers shown, although the server returns them) and still offered "Skip for now". Free plan Upgrade to Pro with payments off: focus stays on the button and the message is in one live region; no change needed (its wording is payments copy, left for Fathi).
- Planned step 5 (copy check): landing claims match what is built (five environments, 15 question profile, live mode on Pro). Client copy is already guarded by a test. Server text shown in the Studio was not: the Ocean Depths description had a dash and the built in narrative said "Colour" and wrote ranges with a dash.
- No new security, broken build or advertised feature problems found.

## Merged to main this run (merge commits)
- #109 Return focus to the chosen answer when saving the quiz fails. 1 new test (fails on the old code); checked in Chromium.
- #110 Show saved answers when retuning the profile: reads the existing GET /api/profile, marks saved answers as chosen, footer says "Back to studio" for people with a profile, starts blank if loading fails. No server change. 5 new tests; checked in Chromium.
- #111 Server copy customers read: "Descend through layers where depth is time or category", "Color is keyed to", "ranges from X to Y". New server-copy test guards environment text and the narrative for every environment (fails on the old copy).
- CI could not run (billing lock). Each PR merged on local results. main 80e11c1 after the last merge: lint, type check, build, budget, 204 server + 254 client tests, npm audit 0, npm run smoke all pass.

## Verified
- No working deployment to check. npm run smoke against a local production build of main 80e11c1: all pages, upload, generate and play journeys pass with no console errors or outbound requests, axe clean.

## Open pull requests
- #67 Sign out other sessions when the password changes. Main (80e11c1) merged into it this run (no rewrite, no conflicts); lint, type check, build, 208 server + 254 client tests and npm run smoke pass on the branch. Still waits for Fathi because it changes the database schema (users.tokenVersion column, added at boot with default 0).

## Needs Fathi
- GitHub Actions is still blocked: "your account is locked due to a billing issue". No CI runs until the GitHub billing for the Smarthinkerz account is fixed. The agent keeps running the full checks and the smoke script locally before each merge.
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet).
- Hosting: nothing has deployed since the two failed Railway deployments in July 2026. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container. Rate limits are kept in memory per process, fine for one container.
- Paid users cannot cancel a subscription in the app (no Stripe billing portal), so they also cannot delete their account. Decide whether to add a billing portal link (touches payments) or handle cancellations by hand.
- Enterprise tier ($299) shows no features beyond Pro on the landing page because collaboration and API access are not built. Decide: build them, remove the tier, or add an honest "coming later" note to the card.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. Checkout and webhook handlers have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Forgot password: no reset flow. It needs an email sender (a paid or account service). Pick a provider.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261213-server-copy) could be deleted; the agent will not prune them without your confirmation.

## Next steps (in order)
1. Check whether GitHub Actions runs again (check runs on main). Until it does, run lint, type check, build, npm run budget, all tests and npm run smoke locally before every merge.
2. If #67 is merged, rerun the two device check (sign in on two sockets, change password, the other is refused) and confirm live streams end for the signed out session; otherwise merge main into it again.
3. Add the retune journey to npm run smoke: finish the quiz, open Retune profile, confirm saved answers are pressed, change one, save, and confirm the Studio loads; plus the forced save failure returning focus to the chosen answer.
4. Keyboard and screen reader pass on the Account page (export data, change password, delete account confirm): focus after each action and each message announced once.
5. Review server error messages customers read (routes and parser) for plain wording, American English and no dash characters; extend server-copy test to cover them.
6. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
7. If Fathi picks hosting, verify the Dockerfile build end to end and run the smoke script against the live URL.
8. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers.
