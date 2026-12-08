# AuroraSense agent status

## Last run
- Started: 2026-12-08 11:27 (Muscat, UTC+4)
- Finished: 2026-12-08 11:50 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main 92d63e5 at start: npm ci, lint, type check (client and server), build, tests: all green (166 server + 164 client). npm audit (production): 0 vulnerabilities.
- Open pull requests at start: #67 only (no comments or reviews from Fathi). Deployment: still none.
- GitHub Actions still blocked: latest runs on main fail with zero steps (account billing lock, same as before).
- Next step 4 from the last run, rate limits on register, login and scene generation. Found:
  - Broken: every rate limited response was plain text, so the app showed "Request failed (429)." instead of a message.
  - Security: sign in was limited only per address (30 per 15 minutes), so password guessing on one account could be spread across many addresses.
  - Cost exposure: scene generation (POST /api/mappings/generate) can call the paid narration service and stores a row each time; only the general 240 per minute per address limit applied.
  - Register, password, account and export routes already had the per address limit.
- Next step 3: workbooks with several sheets gave no hint that only the first sheet was read.
- Next step 5, Studio live controls: the Live toggle did not expose its on or off state to screen readers, turning live on or off was not announced, the pulsing dot ignored reduced motion, and the status line cut off long messages.

## Merged to main this run (merge commits)
- #77 Limit sign in guessing per email and scene generation per account. Rate limited responses are now JSON with a plain message and code RATE_LIMIT. Failed sign ins: 10 per email per 15 minutes (successful sign ins not counted). Scene generation: 20 per account per minute. 6 new server tests, fetch stubbed.
- #78 Say when only the first sheet of a workbook was read. Upload response adds sheets { read, count } for .xlsx (hidden sheets not counted); Studio notice names the sheet read and says how to use another. 2 server + 3 client tests.
- #79 Announce live data on and off and show the toggle state. aria-pressed on Go live, polite "Live data on." and "Live data off.", focus kept on the toggle, motion-safe pulse, status line wraps. 2 client tests.
- CI could not run (billing lock). Each PR merged on local results: lint clean, type check clean, build passes, all tests pass (server coverage run also passes thresholds). Rechecked on main 679d128 after the last merge with a clean install: 174 server + 169 client tests pass.

## Verified
- No working deployment to check. Local production build (throwaway JWT_SECRET, temporary SQLite, both deleted afterwards; server stopped by PID): home page 200; register 201; after 10 wrong passwords the correct one gets 429 with JSON "Too many failed sign in attempts for this email. Wait 15 minutes and try again."; no limiter warnings in the server log.

## Open pull requests
- #67 Sign out other sessions when the password changes (draft). Updated this run by merging main into it (no rewrite); lint, type check and 178 server + 169 client tests pass on the branch. Still waits for Fathi because it changes the database schema (users.tokenVersion column, added at boot with default 0).

## Needs Fathi
- GitHub Actions is still blocked: "your account is locked due to a billing issue". No CI runs until the GitHub billing for the Smarthinkerz account is fixed. The agent keeps running the full checks locally before each merge.
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet).
- Hosting: nothing has deployed since the two failed Railway deployments in July 2026. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container. Note: rate limits are kept in memory per process, which is fine for one container; several instances would need a shared store.
- Paid users cannot cancel a subscription in the app (no Stripe billing portal), so they also cannot delete their account. Decide whether to add a billing portal link (touches payments) or handle cancellations by hand.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built. Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. Checkout and webhook handlers have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Forgot password: no reset flow. It needs an email sender (a paid or account service). Pick a provider.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261208-live-a11y) could be deleted; the agent will not prune them without your confirmation.

## Next steps (in order)
1. Check whether GitHub Actions runs again (check runs on main). Until it does, run lint, type check, build and all tests locally before every merge.
2. If #67 is merged, rerun the two device check (sign in on two sockets, change password, the other is refused) and confirm live streams end for the signed out session; if Fathi asks for changes, apply them on the same branch (merge main first).
3. Studio: show the RATE_LIMIT message near the sign in form and the Generate button (check the Login and Studio pages show the server message, add client tests for a 429).
4. Audit the remaining authenticated routes for ownership checks and input size limits (datasets list, delete, rows, export, analytics, profile), with tests for another user's ids.
5. Accessibility pass on the Login, Register and quiz pages (labels, error association with aria-describedby, focus on the first error).
6. Status line: the "playing: <label>" text is announced on every point while sonification plays; consider announcing only start and stop.
7. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
8. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
9. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers.
