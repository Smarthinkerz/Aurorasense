# AuroraSense agent status

## Last run
- Started: 2026-12-07 05:27 (Muscat, UTC+4)
- Finished: 2026-12-07 05:34 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main 2fefd44 at start: npm ci, lint, type check (client and server), build, tests: all green (141 server + 146 client). npm audit: 0 vulnerabilities.
- Open pull requests at start: #67 only (no comments or reviews from Fathi). Deployment: still none (latest GitHub deployment is from July 2026).
- GitHub Actions is still blocked ("your account is locked due to a billing issue"); the check on main and on #70 did not start.
- No new security problems found. Picked next step 4 from the last run: Studio upload limit message.

## Merged to main this run (merge commit)
- #70 Show the upload limit in the Studio before a file is picked. When a free user has 0 uploads left, the Studio says "You have used all your uploads this month. The count starts over on <first of next month>. Your existing datasets still work." with an "Upgrade to Pro for unlimited uploads" button (reuses the existing checkout call; no payment code changed). Upload and paste are disabled, and a dropped file is refused locally without sending it. nextResetLabel moved to client/src/lib/format.ts. 4 new client tests (fetch mocked).
- CI could not run (billing lock). Merged on local results for the exact commit: lint clean, type check clean, build passes, 141 server + 150 client tests pass.
- main now 5b8b1ed.

## Verified
- No working deployment to check. Local production build (throwaway JWT_SECRET, temp SQLite) at 390x844: registered, used 3 uploads, Studio showed the limit notice with the upgrade button, upload button disabled, no horizontal scroll, no page errors. Server stopped by PID; temp database deleted.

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
3. Record video export with the Ocean glow and the new selection color (not yet checked; low risk).
4. Audit the Landing page and README copy against what the app does today (plan usage, data export, delete account, upload limit notice) and fix any gaps in code only copy.
5. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
6. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
7. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers in server/src/routes/rest.ts and app.ts.
