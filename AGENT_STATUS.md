# AuroraSense agent status

## Last run
- Started: 2026-12-08 23:28 (Muscat, UTC+4)
- Finished: 2026-12-08 23:42 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main e8b0c90 at start: npm ci, lint, type check (client and server), build, tests: all green (179 server + 181 client). npm audit (production): 0 vulnerabilities. No secret patterns in tracked files.
- Open pull requests at start: #67 only (no comments or reviews from Fathi). Deployment: still none.
- GitHub Actions still blocked: check run test-and-build on main fails (account billing lock, same as before).
- Next step 3, account page: password change errors were not tied to any field, focus was lost after a failed submit, the 8 character rule was only placeholder text; the delete form did not move focus when opened or closed and its error was not linked to the password field.
- Next step 4, Studio upload and paste: paste errors went to the status line at the bottom of the screen, not linked to the Data box, and focus was lost after a failed paste or upload.
- Next step 5, pricing section: prices read as "slash mo", "3 uploads / month" read with "slash", plans were plain divs, and if plans failed to load the section was empty with no message.
- Next step 6, README and landing copy against the build: README is honest (marks collaboration, API access and 4K as not built). Landing claims checked: 15 question profile (15 questions in Onboarding), five environments, live mode on Pro. No false claims found. The Enterprise card ($299) still lists the same features as Pro (see Needs Fathi).

## Merged to main this run (merge commits)
- #84 Account page: errors tied to the field they are about (current, new or confirm) with aria-invalid, focus moved there after a failure, lasting "Use at least 8 characters." hint; delete form moves focus in and out, wrong password marked invalid, warning and error linked. 7 client tests.
- #85 Studio paste errors shown inside the paste panel as an alert linked to the Data box, focus returned to it, status line no longer repeats it; focus returns to the upload button after a picked file is parsed or rejected. Tests extended.
- #86 Pricing: plans are a labeled list named by their headings, each with a "What <plan> includes" list; prices read "per month"; "3 uploads a month"; loading and could not load messages. 2 new client tests. No payment code changed.
- CI could not run (billing lock). Each PR merged on local results: lint, type check, build, all tests. main 04bc063 after the last merge: 179 server + 190 client tests pass.

## Verified
- No working deployment to check. Local production build of main 04bc063 (throwaway JWT_SECRET, temporary SQLite, both deleted afterwards; server stopped by PID): /, /account, /api/health and /api/billing/tiers all 200, page title correct.

## Open pull requests
- #67 Sign out other sessions when the password changes (draft). Main merged into it again this run (no rewrite; Account.tsx merged cleanly); lint, type check, build and 183 server + 190 client tests pass on the branch. Still waits for Fathi because it changes the database schema (users.tokenVersion column, added at boot with default 0).

## Needs Fathi
- GitHub Actions is still blocked: "your account is locked due to a billing issue". No CI runs until the GitHub billing for the Smarthinkerz account is fixed. The agent keeps running the full checks locally before each merge.
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet).
- Hosting: nothing has deployed since the two failed Railway deployments in July 2026. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container. Rate limits are kept in memory per process, fine for one container.
- Paid users cannot cancel a subscription in the app (no Stripe billing portal), so they also cannot delete their account. Decide whether to add a billing portal link (touches payments) or handle cancellations by hand.
- Enterprise tier ($299) shows no features beyond Pro on the landing page because collaboration and API access are not built. Decide: build them, remove the tier, or add an honest "coming later" note to the card.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. Checkout and webhook handlers have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Forgot password: no reset flow. It needs an email sender (a paid or account service). Pick a provider.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261208-pricing-a11y, including agent/20261208-xlsx-upload from merged #76) could be deleted; the agent will not prune them without your confirmation.

## Next steps (in order)
1. Check whether GitHub Actions runs again (check runs on main). Until it does, run lint, type check, build and all tests locally before every merge.
2. If #67 is merged, rerun the two device check (sign in on two sockets, change password, the other is refused) and confirm live streams end for the signed out session; if Fathi asks for changes, apply them on the same branch (merge main first).
3. Onboarding quiz keyboard pass: arrow key movement between answers, progress announced as text, focus placed on the new question after each answer.
4. Studio dataset list and environment picker: confirm delete confirm group, environment buttons and locked environments (Free plan) are announced clearly; check visible focus outlines across pages.
5. Color contrast check of text-dim and magenta error text against the panel backgrounds (WCAG AA), fix tokens if they fail.
6. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
7. If Fathi picks hosting, verify the Dockerfile build end to end and add a smoke test script for the live URL.
8. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers.
