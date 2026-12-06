# AuroraSense agent status

## Last run
- Started: 2026-12-06 11:28 (Muscat, UTC+4)
- Finished: 2026-12-06 11:52 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main 0439dc3: npm ci, lint, type check (client and server), build, tests: all green (130 server + 136 client). npm audit: 0 vulnerabilities.
- Open pull requests at start: none. Deployment: still none (latest GitHub deployment is from July 2026).
- Reviewed auth routes, middleware, realtime socket auth and the data layer. No exposed secrets. Found two account gaps: no way to delete an account, and a password change did not sign out other devices.

## Merged to main this run (merge commit, CI green on branch and on main)
- #66 Delete account. DELETE /api/auth/account (signed in, password required, rate limited with the auth routes). Removes the user, datasets, mappings, cognitive profile and analytics events in one transaction. Accounts with an active paid subscription get a 409 and are kept, so nothing keeps billing without an account (no payment code changed). Account page has a Delete account section with password confirmation and a Keep my account option; after deletion the app reloads to the home page with the session cleared. 5 server + 3 client tests (fetch mocked).
- main now 3423374 (CI green): lint clean, 135 server + 139 client tests, build passes.

## Verified
- No working deployment to check. Local production build (throwaway JWT_SECRET, temp SQLite) at 390x844: wrong password shows "Password is incorrect.", correct password deletes the account, lands on the home page with the token cleared, login afterwards returns 401, no page errors. Server stopped by PID; temp database deleted.
- Same local check for #67: device A changes password and stays signed in after reload; device B is sent to sign in with its token cleared.

## Open pull requests
- #67 Sign out other sessions when the password changes (draft, CI green). Adds a users.tokenVersion column (created at boot; ALTER TABLE adds it in place for existing SQLite files, default 0, no data change). Tokens carry the version; HTTP auth and the realtime socket reject stale ones. Tokens issued before the change keep working until the next password change. 4 new server tests; 139 server + 139 client pass, coverage 94.6% statements. The agent's merge was stopped by a safety check because it changes the database schema, so it waits for Fathi.

## Needs Fathi
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet).
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Paid users cannot cancel a subscription in the app (no Stripe billing portal), so they also cannot delete their account (the delete route asks them to cancel first). Decide whether to add a billing portal link (touches payments) or handle cancellations by hand.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built (the README tier table says so). Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. Checkout and webhook handlers in server/src/routes/rest.ts have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Forgot password: no reset flow. It needs an email sender (a paid or account service). Pick a provider.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261206-delete-account) could be deleted; the agent will not prune them without your confirmation.

## Next steps (in order)
1. If #67 is merged, confirm main CI and rerun the two device check; if Fathi asks for changes, apply them on the same branch.
2. Account data export: let a signed in user download their datasets and profile as JSON (pairs with deletion; code only).
3. Record video export with the Ocean glow and the new selection color (not yet checked; low risk).
4. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
5. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
6. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers in server/src/routes/rest.ts and app.ts.
