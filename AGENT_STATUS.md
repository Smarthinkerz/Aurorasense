# AuroraSense agent status

## Last run
- Started: 2026-12-15 11:27 (Muscat, UTC+4)
- Finished: 2026-12-15 12:01 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main cebd8d5 at start: npm ci, lint, type check, build, bundle budget, all tests green; npm audit 0 vulnerabilities; no committed secrets found by pattern search (only server/.env.example is tracked).
- This run tested the parser and the mapping engine with awkward but realistic data instead of looking only at coverage. Coverage was already high there, yet this found one way to crash the server and several wrong results.

## Merged to main this run (merge commits, CI green on each)
- #125 SECURITY and data loss. CSV and JSON had no column limit: a 0.7 MB JSON upload from any signed in account ran the server process out of memory (reproduced locally). More than 1,000 columns, or names too long to repeat in every row, now return a plain 422. Columns are no longer lost when the first CSV line is short, a JSON field appears later, or CSV headers repeat or are blank. The Excel reader refuses values past column 1,000 instead of dropping them silently.
- #126 Currency ($1,200, OMR 12.500), percent, accounting parentheses and N/A marks are read as numbers or blanks. Columns that mix currencies, or percent with plain numbers, stay text.
- #127 A text upload that keeps only the 200 most used words now says so, with the number of different words found.
- #128 Dates are read by form (services/dates.ts). "Room-1" is no longer a date, 25/12/2026 is. Points are placed and played in real time order; newest first files used to run backwards.
- #129 An id column no longer sets height and pitch, and blank columns no longer take color or position.
- Stored datasets keep the column kinds they were uploaded with; a world generated again from one can look different after #128 and #129.

## Verified
- main 72c092e after all merges: lint, type check, build, budget, 314 server + 261 client tests and npm run smoke pass locally.
- No working deployment to check live (the last deployment records are the failed Railway production ones from July 2026).

## Open pull requests
- #67 Sign out other sessions when the password changes. Merged main into it (d1c5a20), no conflicts; lint, build, 318 server + 261 client tests and smoke pass. Waits for Fathi because it changes the database schema.

## Needs Fathi
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet). Updated with main on 2026-12-15 12:01 Muscat (d1c5a20).
- Billing handlers have the same async error bug fixed elsewhere in #123: if Stripe or the database throws in POST /api/billing/checkout or the webhook, the request hangs and the rejection is unhandled. The fix is one wrapper line each, but it touches payments, so it was left. Approve and the agent will apply handleAsync to both.
- Hosting: nothing has deployed since the failed Railway deployments in July 2026. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container. Rate limits are kept in memory per process, fine for one container.
- Paid users cannot cancel a subscription in the app (no Stripe billing portal), so they also cannot delete their account. Decide whether to add a billing portal link (touches payments) or handle cancellations by hand.
- Enterprise tier ($299) shows no features beyond Pro on the landing page because collaboration and API access are not built. Decide: build them, remove the tier, or add an honest "coming later" note to the card.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the server messages "Payments are not configured yet. Set STRIPE_SECRET_KEY ..." and "Stripe price ID for ... is not configured." (developer wording shown to customers) left untouched per the payments rule. The Studio also shows "Checkout is not configured on this deployment yet" with a dash character and developer wording; same decision. Checkout and webhook handlers have no tests (they are now the only real coverage gap in routes/rest.ts). Decide provider, wording, and whether the agent may add payment tests.
- Forgot password: no reset flow. It needs an email sender (a paid or account service). Pick a provider.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261215-*) could be deleted; the agent will not prune them without your confirmation.
- An earlier run saw another automated session pushing to #67. No overlap was seen this run. If two schedules cover AuroraSense, consider keeping one.

## Next steps (in order)
1. Keep merging only on green CI plus local lint, type check, build, npm run budget, all tests and npm run smoke.
2. If #67 is merged, rerun the two device check (sign in on two sockets, change password, the other is refused) and confirm live streams end for the signed out session; otherwise merge main into it again when main moves.
3. Height and pitch go to the number column with the largest raw standard deviation, so units decide it (revenue in thousands always beats a rate). Consider comparing spread relative to the mean, and letting the person pick the column in the Studio.
4. More than 24 categories: only the first 24 are kept, and every other value gets the first color (categories.indexOf is -1, clamped to 0). Give them a color of their own and say so.
5. CSV lines longer than the header lose the extra values silently. Consider a notice.
6. JSON given as a list of lists or a plain list of numbers is refused with "No usable rows found in JSON." Read them or explain the expected form.
7. When several dates have no day above 12, dates are read month first. Consider a day first choice for people who need it.
8. Check realtime.ts and datasets.ts error branches for errors that could go unhandled, and add tests.
9. If Fathi approves, wrap the billing checkout and webhook handlers with handleAsync and add mocked tests.
10. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
11. If Fathi picks hosting, verify the Dockerfile build end to end and run the smoke script against the live URL.
