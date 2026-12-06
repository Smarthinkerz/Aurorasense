# AuroraSense agent status

## Last run
- Started: 2026-12-06 23:27 (Muscat, UTC+4)
- Finished: 2026-12-06 23:32 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main 2ced8a4 at start: npm ci, lint, type check (client and server), build, tests: all green (141 server + 141 client). npm audit: 0 vulnerabilities.
- Open pull requests at start: #67 only (no comments or reviews from Fathi yet). Deployment: still none (latest GitHub deployment is from July 2026).
- No new security problems found. Picked next step 3 from the last run: plan usage on the Account page.
- New: GitHub Actions did not start the CI job for #69. The check annotation says "The job was not started because your account is locked due to a billing issue." CI cannot run until this is fixed.

## Merged to main this run (merge commit)
- #69 Show plan usage on the Account page. New Plan section: free users see "You have used N of 3 uploads this month, N left. The count starts over on <first of next month>." with a link to upgrade in the studio; paid plans show unlimited uploads; a short note if loading fails. Uses the existing GET /api/datasets response; no server or schema change. 5 new client tests (fetch mocked).
- CI could not run (billing lock above). Merged on local results for the exact commit: lint clean, type check clean, build passes, 141 server + 146 client tests pass.
- main now 2fefd44.

## Verified
- No working deployment to check. Local production build (throwaway JWT_SECRET, temp SQLite) at 390x844: registered, uploaded one CSV, Account page showed "You have used 1 of 3 uploads this month, 2 left. The count starts over on January 1." with the upgrade link, no horizontal scroll, no page errors. Server stopped by PID; temp database deleted.

## Open pull requests
- #67 Sign out other sessions when the password changes (draft, CI was green when opened). Adds a users.tokenVersion column (created at boot; ALTER TABLE adds it in place for existing SQLite files, default 0). Waits for Fathi because it changes the database schema.

## Needs Fathi
- NEW: GitHub Actions is blocked: "your account is locked due to a billing issue". No CI runs on any pull request or on main until the GitHub billing for the Smarthinkerz account is fixed. The agent will keep running the full checks locally before each merge and say so in this file.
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
2. If #67 is merged, confirm the checks on main and rerun the two device check; if Fathi asks for changes, apply them on the same branch.
3. Record video export with the Ocean glow and the new selection color (not yet checked; low risk).
4. Studio: when a free user has 0 uploads left, show the limit message next to the upload control before they pick a file (code only; today the refusal only appears after the upload is sent).
5. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
6. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
7. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers in server/src/routes/rest.ts and app.ts.
