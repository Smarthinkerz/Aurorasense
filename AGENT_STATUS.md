# AuroraSense agent status

## Last run
- Started: 2026-12-15 05:27 (Muscat, UTC+4)
- Finished: 2026-12-15 05:51 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main 4a54a98 at start (unchanged since the previous run): npm ci, lint, type check (client and server), build, bundle budget all green; npm audit 0 vulnerabilities; 220 server + 259 client tests and npm run smoke pass.
- Planned step 3 (server coverage): lowest was routes/rest.ts (78% lines, 50% branches), but every uncovered line there is the Stripe checkout and webhook code, which stays with Fathi. Next gaps were the account deletion rollback in db.ts and the stored JSON fallback in the data export.
- Writing the rollback test found a real bug: Express 4 does not catch errors thrown in async route handlers. A database error during register, login, change password, delete account or scene generation left the request open with no response and raised an unhandled promise rejection (Node stops the process on those by default). Fixed in #123.
- Planned step 4 (row cap vs MAX_POINTS and limit text): the 2,000 stored row cap (MAX_STORED_ROWS) had parser unit tests but nothing through the upload API. Pinned in #124. The upload size message is built from the same config value as the limit (uploadLimitLabel) and already tested.
- Minor, not changed: a plain text upload keeps only the 200 most frequent words and does not report that as trimmed, so the Studio says "parsed: 200 rows." without saying words were left out. Candidate for a later honest message fix.

## Merged to main this run (merge commit, CI green)
- #123 Return an error instead of hanging when an async route fails. New handleAsync wrapper (server/src/middleware/async.ts) on the register, login, change password, delete account and generate scene handlers. New account-integrity.test.ts: deletion rolls back (account and its events stay, retry then succeeds), production shows "Something went wrong. Try again." not the database error, generate returns 500 when saving fails, the export keeps stored text that is not JSON, plus a unit test. The route tests time out on the old code. Failures are forced with temporary SQLite triggers; no outbound requests.
- #124 Pin the 2,000 stored row cap through the upload API (test only): pasted CSV, uploaded CSV file and pasted JSON over the cap keep exactly the first 2,000 rows and return truncated; a dataset exactly at the cap is not flagged; the cap stays at or above the 500 drawn points. Proven to fail when the parser keeps one extra row.
- main cebd8d5 after both merges: CI green; locally lint, type check, build, budget, 230 server + 259 client tests and npm run smoke pass.

## Verified
- No working deployment to check (last deployment records are the failed Railway production ones from July 2026). npm run smoke against a local production build passes on main.

## Open pull requests
- #67 Sign out other sessions when the password changes. Another session merged main (after #123) into it at 05:46 Muscat (462b153); this run then merged main again after #124 (ea04586), no conflicts. Locally lint, server type check, build, 234 server + 259 client tests and npm run smoke pass. Still waits for Fathi because it changes the database schema.

## Needs Fathi
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet). Updated with main on 2026-12-15 05:50 Muscat (ea04586).
- Billing handlers have the same async error bug fixed elsewhere in #123: if Stripe or the database throws in POST /api/billing/checkout or the webhook, the request hangs and the rejection is unhandled. The fix is one wrapper line each, but it touches payments, so it was left. Approve and the agent will apply handleAsync to both.
- Hosting: nothing has deployed since the failed Railway deployments in July 2026. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container. Rate limits are kept in memory per process, fine for one container.
- Paid users cannot cancel a subscription in the app (no Stripe billing portal), so they also cannot delete their account. Decide whether to add a billing portal link (touches payments) or handle cancellations by hand.
- Enterprise tier ($299) shows no features beyond Pro on the landing page because collaboration and API access are not built. Decide: build them, remove the tier, or add an honest "coming later" note to the card.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the server messages "Payments are not configured yet. Set STRIPE_SECRET_KEY ..." and "Stripe price ID for ... is not configured." (developer wording shown to customers) left untouched per the payments rule. The Studio also shows "Checkout is not configured on this deployment yet" with a dash character and developer wording; same decision. Checkout and webhook handlers have no tests (they are now the only real coverage gap in routes/rest.ts). Decide provider, wording, and whether the agent may add payment tests.
- Forgot password: no reset flow. It needs an email sender (a paid or account service). Pick a provider.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261215-*) could be deleted; the agent will not prune them without your confirmation.
- Another automated session also pushed to #67 during this run (462b153 at 05:46 Muscat). If two schedules cover AuroraSense, consider keeping one so runs do not overlap.

## Next steps (in order)
1. Keep merging only on green CI plus local lint, type check, build, npm run budget, all tests and npm run smoke.
2. If #67 is merged, rerun the two device check (sign in on two sockets, change password, the other is refused) and confirm live streams end for the signed out session; otherwise merge main into it again when main moves (check first whether another session already did).
3. Plain text uploads: report when words beyond the top 200 were left out and say so in plain words in the Studio notice (customer copy, no dash characters), with server and client tests.
4. Check realtime.ts and datasets.ts error branches (98% and 91% branch coverage) for other async or socket handlers whose errors could go unhandled, and add tests.
5. If Fathi approves, wrap the billing checkout and webhook handlers with handleAsync and add mocked tests.
6. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
7. If Fathi picks hosting, verify the Dockerfile build end to end and run the smoke script against the live URL.
