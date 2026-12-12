# AuroraSense agent status

## Last run
- Started: 2026-12-12 23:26 (Muscat, UTC+4)
- Finished: 2026-12-13 00:02 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main b6db35d at start: npm ci, lint, type check (client and server), build, tests: all green (193 server + 242 client). npm audit (production): 0 vulnerabilities. Routes spot checked: every account, dataset, mapping, profile and analytics route still sits behind requireAuth and the rate limiters.
- Open pull requests at start: #67 only, no comments or reviews. GitHub Actions still blocked ("The job was not started because your account is locked due to a billing issue"). Deployments: none since the two failed Railway ones in July 2026.
- Planned step 3 (axe on dynamic states) found a real issue: the dataset delete confirmation put role=group on the list item itself, so the dataset list held a non list item (axe rule list, serious).
- Planned step 4 (keyboard only journey) found two real focus losses for keyboard users: after adding pasted data (intermittent race), and after Generate world (focus never restored).
- Planned step 5 (phone size journey): no layout problems found at iPhone 13 size today.

## Merged to main this run (merge commits)
- #99 axe-core pass on dynamic states in `npm run smoke`: onboarding quiz on question 2, paste panel with an error, dataset delete confirmation, upload limit notice, Account page with a password error and the delete confirmation open. Fix: the delete confirmation group now sits inside the li. Studio test asserts it (fails on the old markup).
- #100 Keyboard only smoke journey (Tab, Enter, Space, arrows; fresh account): register, answer a quiz question, skip, paste, generate, play, pause, step points; fails on an unreachable control or focus dropping to the page body. Fixes: paste and file upload return focus in an effect once the button is enabled again (or to the new dataset when the last free upload was used); after Generate world, lost focus goes to the new data world, or back to the button on failure. 2 Studio tests, both fail on the old code.
- #101 Phone size touch journey in the smoke (iPhone 13 emulation): no sideways scrolling on any page, and Generate world, Play the data and the point buttons on screen and not covered by the canvas. Verified a planted 2000px element and a full screen overlay are both reported.
- CI could not run (billing lock). Each PR merged on local results. main 9f6127f after the last merge: lint, type check, build, 193 server + 244 client tests, npm audit 0, npm run smoke (pages, axe on pages and dynamic states, keyboard journey, phone journey) all pass. The keyboard journey passed two runs in a row before merging.

## Verified
- No working deployment to check. `npm run smoke` against a local production build of main 9f6127f: all pages 200, CSP has worker-src blob:, fonts from the app, zero outbound requests, mouse, keyboard only and phone journeys complete with no console errors, axe clean on every page and dynamic state, reduced motion, Pause animation and Calm scene checks hold.

## Open pull requests
- #67 Sign out other sessions when the password changes (draft). Main (750df01) merged into it this run (no rewrite, no conflicts); lint, type check, build, 197 server + 244 client tests and npm run smoke pass on the branch. Main has moved on by #101 (smoke script only) since. Still waits for Fathi because it changes the database schema (users.tokenVersion column, added at boot with default 0).

## Needs Fathi
- GitHub Actions is still blocked: "your account is locked due to a billing issue". No CI runs until the GitHub billing for the Smarthinkerz account is fixed. The agent keeps running the full checks and the smoke script locally before each merge.
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet).
- Hosting: nothing has deployed since the two failed Railway deployments in July 2026. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container. Rate limits are kept in memory per process, fine for one container.
- Paid users cannot cancel a subscription in the app (no Stripe billing portal), so they also cannot delete their account. Decide whether to add a billing portal link (touches payments) or handle cancellations by hand.
- Enterprise tier ($299) shows no features beyond Pro on the landing page because collaboration and API access are not built. Decide: build them, remove the tier, or add an honest "coming later" note to the card.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. Checkout and webhook handlers have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Forgot password: no reset flow. It needs an email sender (a paid or account service). Pick a provider.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261213-phone-smoke) could be deleted; the agent will not prune them without your confirmation.

## Next steps (in order)
1. Check whether GitHub Actions runs again (check runs on main). Until it does, run lint, type check, build, all tests and `npm run smoke` locally before every merge.
2. If #67 is merged, rerun the two device check (sign in on two sockets, change password, the other is refused) and confirm live streams end for the signed out session; if Fathi asks for changes, apply them on the same branch (merge main first). Otherwise merge main into it again.
3. Run the axe pass at phone size too (inside the phone journey), and add the Pricing section and the studio with the paste panel open to the phone layout check.
4. Keyboard journey part two: Account page by keyboard (change password with an error, open and cancel the delete confirmation, Download my data) and the dataset delete confirmation (Escape returns focus to the delete button).
5. Screen reader announcements: assert in the smoke that the status region announces "parsed", the point descriptions and errors exactly once (no duplicate live regions).
6. Performance budget: record the production bundle sizes and the time to first world in the smoke, and fail on a large regression.
7. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
8. If Fathi picks hosting, verify the Dockerfile build end to end and run the smoke script against the live URL.
9. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers.
