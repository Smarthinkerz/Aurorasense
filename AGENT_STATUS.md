# AuroraSense agent status

## Last run
- Started: 2026-12-07 23:28 (Muscat, UTC+4)
- Finished: 2026-12-07 23:36 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main 7052f13 at start: npm ci, lint, type check (client and server), build, tests: all green (145 server + 159 client). npm audit: 0 vulnerabilities.
- Open pull requests at start: #67 only (no comments or reviews from Fathi). Deployment: still none.
- GitHub Actions still blocked: latest runs on main fail with no steps started (billing lock).
- No new security problems found.
- Next step 3 from the last run: Studio and Account error messages. Found: (a) CSV problems showed csv-parse's own text, for example "Invalid Closing Quote: got "x" at line 2 instead of delimiter, record delimiter, trimable character (if activated) or comment"; (b) upload and mapping validation returned zod defaults ("Too big: expected string to have <=120 characters", "Invalid option: expected one of ..."); (c) the 413 message hard coded "10 MB" although MAX_UPLOAD_BYTES is configurable. Client pages (Studio, Account, Onboarding, Auth) all show server text through the api helper fixed in #72, so no client change was needed. Payment messages left untouched.

## Merged to main this run (merge commit)
- #73 Show plain messages when uploaded data cannot be read. parser.ts csvErrorMessage maps csv-parse codes to plain sentences with the line number; datasets.ts and rest.ts (mappings route only) give plain validation messages; upload limit text follows MAX_UPLOAD_BYTES. New server test file plain-errors.test.ts (8 tests, no network).
- CI could not run (billing lock). Merged on local results: lint clean, type check clean, build passes, 153 server + 159 client tests pass. Rechecked on main after merge: same results.
- main now e32a37e.

## Verified
- No working deployment to check. Local production build (throwaway JWT_SECRET, temporary SQLite, deleted afterwards): uploading pasted CSV with an unclosed quote returns "Couldn't read that data: A quoted value never closes on line 3. Check for a missing quote mark."; generating with an unknown environment returns "Choose one of the listed environments." Server stopped by PID.

## Open pull requests
- #67 Sign out other sessions when the password changes (draft). Adds a users.tokenVersion column (created at boot; ALTER TABLE adds it in place for existing SQLite files, default 0). Waits for Fathi because it changes the database schema. Branch is behind main; rebase or merge main into it before merging.

## Needs Fathi
- GitHub Actions is still blocked: "your account is locked due to a billing issue". No CI runs on any pull request or on main until the GitHub billing for the Smarthinkerz account is fixed. The agent will keep running the full checks locally before each merge and say so in this file.
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet).
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Paid users cannot cancel a subscription in the app (no Stripe billing portal), so they also cannot delete their account (the delete route asks them to cancel first). Decide whether to add a billing portal link (touches payments) or handle cancellations by hand.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built (the README tier table says so). Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. Checkout and webhook handlers in server/src/routes/rest.ts have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Forgot password: no reset flow. It needs an email sender (a paid or account service). Pick a provider.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261206-plan-usage) could be deleted; the agent will not prune them without your confirmation.

## Next steps (in order)
1. Check whether GitHub Actions runs again (open check runs on main). Until it does, run lint, type check, build and all tests locally before every merge.
2. If #67 is merged, confirm the checks on main and rerun the two device check; if Fathi asks for changes, apply them on the same branch (update it from main first).
3. Consider reading .xlsx uploads directly (a maintained parser without known advisories, row cap and zip bomb limits, tests with fixture files). If added, update the hero copy, the copy test format list and the "Choose CSV, JSON or text" message.
4. Audit the realtime stream (server/src/realtime.ts) for rate limits on emitted events and plain client messages when a stream disconnects.
5. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
6. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
7. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers in server/src/routes/rest.ts and app.ts.
