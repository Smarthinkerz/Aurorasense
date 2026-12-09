# AuroraSense agent status

## Last run
- Started: 2026-12-09 17:27 (Muscat, UTC+4)
- Finished: 2026-12-09 17:55 (Muscat, UTC+4)
- State: FINISHED

## Audited
- main 23a0411 at start: npm ci, lint, type check (client and server), build, tests: all green (186 server + 217 client). npm audit (production): 0 vulnerabilities.
- Open pull requests at start: #67 only, no comments or reviews. GitHub Actions still blocked ("account is locked due to a billing issue"). Deployments: still none.
- Planned step 3 (browser smoke script): built it and ran it on main. First run found that every page loaded the Unbounded and Sora fonts from fonts.googleapis.com and fonts.gstatic.com, sending each visitor's IP address to Google (privacy, GDPR risk) and depending on an outside host. Helmet's default CSP allowed it, so nothing looked broken.
- Planned step 4 (Pro environments without sight, reduced motion): point announcements and the point card live in Studio and are the same for all five environments, so Neural Web, Ocean Depths and Cosmic Field already get them. Reduced motion was a real gap: the WebGL scenes ignored prefers-reduced-motion (landing hero waved forever; studio points pulsed and spun; Sparkles, Stars and the ocean drifted). The CSS rule only covered CSS animations.
- Planned step 5 (paste data and quiz errors): already correct. The paste textarea has aria-invalid and aria-describedby pointing at the hint and error (role=alert); the quiz error is role=alert. No change needed.

## Merged to main this run (merge commits)
- #93 Fonts served from the app (@fontsource/unbounded and @fontsource/sora 5.3.1, OFL-1.1, same weights) instead of Google Fonts. New self-hosted-fonts.test.ts (4 client tests).
- #94 `npm run smoke`: Playwright browser check of the production build on a free local port, throwaway JWT secret, temporary SQLite, Stripe and OpenAI keys blanked, no server/.env read. Visits every page, registers, skips the quiz, pastes a CSV, generates, plays, steps a point, reloads a deep link. Fails on console errors, CSP messages, fonts not loaded, or any request leaving localhost (aborted, never sent). Server stopped by PID, temp folder removed. Playwright is not a project dependency. Helpers tested (4 server tests). README section added.
- #95 3D scenes hold still with reduced motion: useReducedMotion hook (follows the setting live) passed into each Canvas by context; scene time frozen at zero; Sparkles and Stars speed 0; landing hero renders once (frameloop demand). Orbit, selection, live mode and playback unchanged. 11 new client tests (all five environments hold still; three still move without the setting; breaking it fails 6). Smoke script now compares canvas screenshots with reduced motion on and off; with the fix reverted it reports both the studio world and the hero as still moving.
- CI could not run (billing lock). Each PR merged on local results. main b24aa00 after the last merge: lint, type check, build, 190 server + 232 client tests and npm run smoke all pass.

## Verified
- No working deployment to check. `npm run smoke` against a local production build of main b24aa00: /, /auth, /onboarding, /account, /studio, /api/health, /api/billing/tiers all 200; CSP has worker-src blob:; fonts load from the app; zero outbound requests; register, paste, generate, play, next point: no console errors; reduced motion holds the studio world and hero still.

## Open pull requests
- #67 Sign out other sessions when the password changes (draft). Main (b24aa00) merged into it again this run (no rewrite, no conflicts); lint, type check, build, 194 server + 232 client tests and npm run smoke pass on the branch. Still waits for Fathi because it changes the database schema (users.tokenVersion column, added at boot with default 0).

## Needs Fathi
- GitHub Actions is still blocked: "your account is locked due to a billing issue". No CI runs until the GitHub billing for the Smarthinkerz account is fixed. The agent keeps running the full checks and the smoke script locally before each merge.
- Review and merge #67 (schema change: one new column with a default, added automatically at boot; nothing is deployed, so no production database is affected yet).
- Hosting: nothing has deployed since the two failed Railway deployments in July 2026. Decide where AuroraSense should run (Railway, the Alibaba server csb-fra, which may be paused, or elsewhere). Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite). OPENAI_API_KEY is optional (narration). The Dockerfile in aurorasense/ builds the single container. Rate limits are kept in memory per process, fine for one container.
- Paid users cannot cancel a subscription in the app (no Stripe billing portal), so they also cannot delete their account. Decide whether to add a billing portal link (touches payments) or handle cancellations by hand.
- Enterprise tier ($299) shows no features beyond Pro on the landing page because collaboration and API access are not built. Decide: build them, remove the tier, or add an honest "coming later" note to the card.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the Studio message "Checkout is not configured on this deployment yet ... add Stripe keys" (developer wording with a dash, shown to customers) left untouched per the payments rule. Checkout and webhook handlers have no tests. Decide provider, wording, and whether the agent may add payment tests.
- Forgot password: no reset flow. It needs an email sender (a paid or account service). Pick a provider.
- Repo root has a stray package-lock.json outside the aurorasense/ app folder; harmless, confirm it can be deleted.
- Stale remote branches from merged PRs (agent/2026113*-* through agent/20261209-reduced-motion-3d) could be deleted; the agent will not prune them without your confirmation.

## Next steps (in order)
1. Check whether GitHub Actions runs again (check runs on main). Until it does, run lint, type check, build, all tests and `npm run smoke` locally before every merge.
2. If #67 is merged, rerun the two device check (sign in on two sockets, change password, the other is refused) and confirm live streams end for the signed out session; if Fathi asks for changes, apply them on the same branch (merge main first). Otherwise merge main into it again.
3. Landing hero for everyone else (WCAG 2.2.2 Pause, Stop, Hide): the ribbon animates indefinitely next to text with no way to pause it unless the system setting is on. Add a visible pause control (and keep the reduced motion default), with tests and a smoke check.
4. Studio ambient motion control: consider a "Calm scene" toggle in the Studio for people who want a still world without changing their system setting (reuse ReducedMotionContext).
5. Extend `npm run smoke` with an axe-core pass on every page (axe-core injected from node_modules, no CDN), so accessibility regressions fail locally.
6. If Fathi picks an email provider, build forgot password with the sender mocked in tests.
7. If Fathi picks hosting, verify the Dockerfile build end to end and run the smoke script against the live URL.
8. If Fathi allows payment tests, add mocked tests for the checkout and webhook handlers.
