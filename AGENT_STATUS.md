# AuroraSense agent status

## Current run
- Started: 2026-12-06 11:28 (Muscat, UTC+4)
- State: RUNNING

## Previous run
- Started: 2026-12-06 05:28, finished 05:36 (Muscat). State: FINISHED

## Audited
- main 2241eb4: npm ci, lint, type check and build (client and server), tests: all green (126 server + 131 client). npm audit: 0 vulnerabilities.
- Open pull requests before this run: none. Deployment: still none (latest GitHub deployment is from July 2026).
- Reviewed auth routes, middleware and app setup: helmet, CORS, rate limits on login and register, bcrypt cost 12, server side tier checks all in place. No exposed secrets found.

## Found
- Missing account feature: a signed in user had no way to change their password.

## Merged to main this run (merge commit, CI green on branch and on main)
- #65 Change password. POST /api/auth/password (signed in, current password required, new one 8 to 200 characters and different, rate limited with the auth routes, returns a fresh token). New Account page at /account, linked from the Studio header. 4 server + 5 client tests (fetch mocked).
- main now 0439dc3 (CI green): lint clean, 130 server + 136 client tests, build passes.

## Verified
- No working deployment to check. Local production build (throwaway JWT_SECRET, temp SQLite) at 390x844: register, Studio Account link, change password, page reload stays signed in, old password rejected (401), new accepted (200), no page errors. Server stopped by PID; temp database, node_modules and build output deleted.

## Open pull requests
- None.

## Needs Fathi
- Hosting: a Railway project was linked in July 2026 and both of its deployments failed; nothing has deployed since. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built (the README tier table says so plainly). Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. The checkout and webhook handlers in server/src/routes/rest.ts have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261206-*; PRs through #65) could be deleted; the agent will not prune them without your confirmation.

## Next steps (in order)
1. Forgot password: there is no reset flow. It needs an email sender (a paid or account service), so ask Fathi which provider before building; add it to Needs Fathi if still unanswered.
2. Account deletion: users cannot delete their account and data. Safe for free users; for paid users it must cancel the Stripe subscription, which touches payments, so either block deletion while a subscription is active or wait for Fathi.
3. Optional: revoke older tokens after a password change (needs a passwordChangedAt column; SQLite schema is created at boot, so it is a code change while nothing is deployed).
4. Record video export with the Ocean glow and the new selection color (not yet checked; low risk).
5. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
6. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers in server/src/routes/rest.ts and app.ts.
