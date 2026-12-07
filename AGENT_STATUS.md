# AuroraSense agent status

## Last run
- Started: 2026-12-07 17:28 (Muscat, UTC+4)
- Finished: 2026-12-07 17:40 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main dd60aa6 at start: npm ci, lint, type check (client and server), build, tests: all green (141 server + 151 client). npm audit: 0 vulnerabilities.
- Open pull requests at start: #67 only (no comments or reviews from Fathi). Deployment: still none (last GitHub deployment records are from July 2026).
- GitHub Actions still blocked: latest runs on main fail with no steps started (billing lock).
- No new security problems found.
- Next step 4 from the last run: Onboarding and Auth page copy and error messages. Page copy was clean (American English, no dashes; "Retake the quiz any time from the studio" is true, the Studio links to /onboarding; "3 uploads a month, 2 environments" matches the free tier). Found: (a) when the server cannot be reached, every page showed the browser's raw error ("Failed to fetch" / "Load failed"); a proxy 502 HTML page showed "Request failed (502)."; (b) register and login returned zod's default technical text for a missing email or password and for a name over 80 characters; spaces around the email were not trimmed.

## Merged to main this run (merge commit)
- #72 Show plain messages when sign in cannot reach the server. client/src/lib/api.ts maps network failures to "Could not reach AuroraSense. Check your connection and try again." and non JSON 5xx answers to "AuroraSense is not responding right now. Please try again in a moment." (covers every page that uses the api helper). server/src/routes/auth.ts: plain messages for missing email or password and long names; email and name trimmed; a blank name falls back to the email name. Name field capped at 80 characters. New tests: client api.test.ts (6), 2 AuthPage tests, 4 server validation tests.
- CI could not run (billing lock). Merged on local results: lint clean, type check clean, build passes, 145 server + 159 client tests pass. Rechecked on main after merge: same results.
- main now 7052f13.

## Verified
- No working deployment to check. Local production build (throwaway JWT_SECRET, temp SQLite) at 390x844: registered with name "  Check User  ", stored as "Check User", Name maxlength 80, landed on /onboarding. Stopped the server by PID, then signed in: the alert reads "Could not reach AuroraSense. Check your connection and try again." and the button re-enables. No page errors. Temp database deleted.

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
3. Audit the Studio and Account page error messages the same way (every server message in routes/datasets.ts and rest.ts reaches customers; payment messages stay untouched per the payments rule).
4. Consider reading .xlsx uploads directly (a maintained parser without known advisories, row cap and zip bomb limits, tests with fixture files). If added, update the hero copy and the copy test format list.
5. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
6. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
7. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers in server/src/routes/rest.ts and app.ts.
