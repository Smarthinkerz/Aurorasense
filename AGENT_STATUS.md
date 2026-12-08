# AuroraSense agent status

## Last run
- Started: 2026-12-08 05:27 (Muscat, UTC+4)
- Finished: 2026-12-08 05:47 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main e32a37e at start: npm ci, lint, type check (client and server), build, tests: all green (153 server + 159 client). npm audit: 0 vulnerabilities.
- Open pull requests at start: #67 only (no comments or reviews from Fathi). Deployment: still none.
- GitHub Actions still blocked: latest run on main failed with "The job was not started because your account is locked due to a billing issue."
- Next step 4 from the last run, realtime stream audit (server/src/realtime.ts and the Studio socket code). Found:
  - Security: a stream kept sending ticks after its dataset was deleted, after the account was deleted, and after the plan dropped to Free. Checks ran only at join time.
  - Security: stream:join had no rate limit (each request does database lookups).
  - Broken: after a network drop socket.io reconnects, but the client never rejoined the dataset room, so live data stopped with no message. A failed connection left the Live button on with no message.
- Next step 3 (read .xlsx uploads): done this run, see #76.

## Merged to main this run (merge commits)
- #74 Stop live streams when the dataset, account or plan no longer allows them. Every tick rechecks each listener; a listener that fails gets a plain stream:error and leaves; the simulator stops when the room is empty. stream:join limited to 10 per 10 seconds per socket. 4 new server tests.
- #75 Resume live data after a reconnect and explain connection problems. Studio joins on every connect; plain messages for a failed first connection, a refused session, a server ended stream, a lost connection, and reconnection. 5 new client tests with a mocked socket.
- #76 Read Excel workbooks (.xlsx) directly. New server/src/services/xlsx.ts reads the first sheet (shared and inline strings, numbers, booleans, dates incl. custom formats and the 1904 system) into the existing column analysis. Zip bomb limits checked before inflating: 50 MB per part, 100 MB total, 5000 entries. Encrypted workbooks and .xls get a plain message. New dependency fflate pinned to 0.8.3 (0.8.4 is one day old, skipped). Picker, button label ("Upload CSV · Excel · JSON · text"), empty state, landing hero and README updated; copy test now ties the "Excel workbooks" claim to the picker accepting .xlsx. 9 new server tests incl. a fixture written by openpyxl.
- CI could not run (billing lock). Each PR merged on local results: lint clean, type check clean, build passes, all tests pass (server coverage run also passes). Rechecked on main after the last merge with a clean install: 166 server + 164 client tests pass.
- main now 92d63e5.

## Verified
- No working deployment to check. Local production build (throwaway JWT_SECRET, temporary SQLite, both deleted afterwards; server stopped by PID):
  - Pro stream ticks, then deleting the dataset sends "This dataset was deleted, so its live data stopped." and ticks stop. A burst of join requests beyond 10 per 10 seconds gets "Too many live data requests. Wait a few seconds and try again."
  - A 5000 row workbook written by openpyxl uploads in under 0.1 s, is trimmed to the 2000 row cap with truncated true, and gets column kinds datetime, categorical, numeric, text.

## Open pull requests
- #67 Sign out other sessions when the password changes (draft). Updated this run by merging main into it (no rewrite); lint, type check and 170 server + 164 client tests pass on the branch. Still waits for Fathi because it changes the database schema (users.tokenVersion column, added at boot with default 0).

## Needs Fathi
- GitHub Actions is still blocked: "your account is locked due to a billing issue". No CI runs until the GitHub billing for the Smarthinkerz account is fixed. The agent keeps running the full checks locally before each merge.
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet).
- Hosting: nothing has deployed since the two failed Railway deployments in July 2026. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container.
- Paid users cannot cancel a subscription in the app (no Stripe billing portal), so they also cannot delete their account. Decide whether to add a billing portal link (touches payments) or handle cancellations by hand.
- Enterprise tier ($299) shows no features beyond Pro because collaboration and API access are not built. Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. Checkout and webhook handlers have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Forgot password: no reset flow. It needs an email sender (a paid or account service). Pick a provider.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261208-xlsx-upload) could be deleted; the agent will not prune them without your confirmation.

## Next steps (in order)
1. Check whether GitHub Actions runs again (check runs on main). Until it does, run lint, type check, build and all tests locally before every merge.
2. If #67 is merged, rerun the two device check (sign in on two sockets, change password, the other is refused) and confirm live streams end for the signed out session; if Fathi asks for changes, apply them on the same branch (merge main first).
3. Studio: when an .xlsx has several sheets, say in the parsed notice that only the first sheet was read (server can return the sheet name and count; no schema change).
4. Audit the remaining routes for rate limits: register, login and mapping generation (look for brute force and cost exposure on narration), with tests.
5. Accessibility pass on the Studio live controls: announce Live on and off and the reconnect messages politely without stealing focus.
6. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
7. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
8. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers.
