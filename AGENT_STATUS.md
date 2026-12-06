# AuroraSense agent status

## Current run
- Started: 2026-12-06 23:27 (Muscat, UTC+4)
- State: IN PROGRESS

## Previous run
- Started: 2026-12-06 17:28 (Muscat, UTC+4)
- Finished: 2026-12-06 17:45 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main 3423374 at start: npm ci, lint, type check (client and server), build, tests: all green (135 server + 139 client). npm audit: 0 vulnerabilities.
- Open pull requests at start: #67 only (still waiting for Fathi). Deployment: still none (latest GitHub deployment is from July 2026).
- No new security problems found. Picked next step 2 from the last run: account data export.

## Merged to main this run (merge commit, CI green on branch and on main)
- #68 Download my data. GET /api/auth/export (signed in, rate limited with the auth routes) returns a JSON attachment with the account details, cognitive profile, every dataset with columns, rows and mappings, and analytics events. The password hash and Stripe customer and subscription identifiers are never included. Account page has a new Your data section with a Download my data button. 6 server + 2 client tests (fetch mocked).
- main now 2ced8a4 (CI green): lint clean, 141 server + 141 client tests, build passes.

## Verified
- No working deployment to check. Local production build (throwaway JWT_SECRET, temp SQLite) at 390x844: uploaded a CSV, clicked Download my data, got aurorasense-export-2026-12-06.json with the dataset and its rows, no password hash, success message shown, no page errors. Server stopped by PID; temp database deleted.

## Open pull requests
- #67 Sign out other sessions when the password changes (draft, CI green). Adds a users.tokenVersion column (created at boot; ALTER TABLE adds it in place for existing SQLite files, default 0). Waits for Fathi because it changes the database schema.

## Needs Fathi
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet).
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Paid users cannot cancel a subscription in the app (no Stripe billing portal), so they also cannot delete their account (the delete route asks them to cancel first). Decide whether to add a billing portal link (touches payments) or handle cancellations by hand.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built (the README tier table says so). Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. Checkout and webhook handlers in server/src/routes/rest.ts have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Forgot password: no reset flow. It needs an email sender (a paid or account service). Pick a provider.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261206-data-export) could be deleted; the agent will not prune them without your confirmation.

## Next steps (in order)
1. If #67 is merged, confirm main CI and rerun the two device check; if Fathi asks for changes, apply them on the same branch.
2. Record video export with the Ocean glow and the new selection color (not yet checked; low risk).
3. Account page: show plan usage (datasets this month against the tier limit) so free users see why an upload is refused before it happens (code only).
4. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
5. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
6. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers in server/src/routes/rest.ts and app.ts.
