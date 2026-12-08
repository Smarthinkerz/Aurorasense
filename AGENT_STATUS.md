# AuroraSense agent status

## Last run
- Started: 2026-12-08 17:28 (Muscat, UTC+4)
- Finished: 2026-12-08 17:45 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main 679d128 at start: npm ci, lint, type check (client and server), build, tests: all green (174 server + 169 client). npm audit (production): 0 vulnerabilities.
- Open pull requests at start: #67 only (no comments or reviews from Fathi). Deployment: still none.
- GitHub Actions still blocked: check run test-and-build on main fails (account billing lock, same as before).
- Next step 4, ownership and input limits on authenticated routes. Ownership is enforced in SQL (datasets read and delete, generate, analytics summary, export, live streams) and already tested with another user's ids. Found one problem: every JSON route, including unauthenticated sign in and register, accepted 12 MB bodies although only pasted datasets need that.
- Next step 3: the app already showed the server's rate limit message, but a 429 or 413 without JSON (for example from a proxy) showed "Request failed (429)." No tests covered a 429 in the client.
- Next step 5, sign in, create account and quiz: the error was not linked to the fields, focus was lost after a failed submit, the password rule existed only as placeholder text, switching modes kept a stale error; the quiz had no main landmark and did not show the earlier answer after going back.
- Next step 6: the Studio live region read every point label aloud while the data played.

## Merged to main this run (merge commits)
- #80 Cap JSON bodies at 100 KB except for dataset uploads. Oversized non upload requests get 413 "That request is too large. Shorten it and try again." 5 server tests.
- #81 Plain messages for a 429 or 413 without JSON; a 429 always carries code RATE_LIMIT. Tests for the sign in form and scene generation showing the server rate limit message. 5 client tests.
- #82 Sign in errors tied to the fields (aria-describedby, aria-invalid), focus back to the field to fix, lasting password hint, error cleared on mode switch; quiz main landmark, earlier answer shown as pressed, back arrow hidden from screen readers. 6 client tests.
- #83 Sonification announced once ("Playing the data.") instead of every label; the label is still shown on screen. 1 client test.
- CI could not run (billing lock). Each PR merged on local results: lint, type check, build, all tests. Rechecked main e8b0c90 after the last merge with a clean install: 179 server + 181 client tests pass, server coverage thresholds pass.

## Verified
- No working deployment to check. Local production build of main e8b0c90 (throwaway JWT_SECRET, temporary SQLite, both deleted afterwards; server stopped by PID): home page 200, health 200, a 120 KB sign in body gets 413 with the plain JSON message, a 370 KB pasted CSV upload gets 201.

## Open pull requests
- #67 Sign out other sessions when the password changes (draft). Main merged into it again this run (no rewrite); lint, type check and 183 server + 181 client tests pass on the branch. Still waits for Fathi because it changes the database schema (users.tokenVersion column, added at boot with default 0).

## Needs Fathi
- GitHub Actions is still blocked: "your account is locked due to a billing issue". No CI runs until the GitHub billing for the Smarthinkerz account is fixed. The agent keeps running the full checks locally before each merge.
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet).
- Hosting: nothing has deployed since the two failed Railway deployments in July 2026. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container. Note: rate limits are kept in memory per process, which is fine for one container; several instances would need a shared store.
- Paid users cannot cancel a subscription in the app (no Stripe billing portal), so they also cannot delete their account. Decide whether to add a billing portal link (touches payments) or handle cancellations by hand.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built. Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. Checkout and webhook handlers have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Forgot password: no reset flow. It needs an email sender (a paid or account service). Pick a provider.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261208-quiet-playback) could be deleted; the agent will not prune them without your confirmation.

## Next steps (in order)
1. Check whether GitHub Actions runs again (check runs on main). Until it does, run lint, type check, build and all tests locally before every merge.
2. If #67 is merged, rerun the two device check (sign in on two sockets, change password, the other is refused) and confirm live streams end for the signed out session; if Fathi asks for changes, apply them on the same branch (merge main first).
3. Account page accessibility: same treatment as sign in (password change and delete account errors tied to fields, focus on error, hints as text).
4. Studio upload and paste form: check error association, focus after a failed upload, and the paste area's label and hint.
5. Keyboard and screen reader check of the pricing section on the landing page (plan buttons, what each tier includes) without touching payment code.
6. Review README and landing copy against what is built (Enterprise features, realtime limits) and flag anything advertised but missing.
7. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
8. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
9. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers.
