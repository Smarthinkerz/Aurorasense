# AuroraSense agent status

## Current run
- Started: 2026-11-30 05:28 (Muscat, UTC+4)
- State: IN PROGRESS

## Previous run
- Started: 2026-11-30 00:23 (Muscat, UTC+4)
- Finished: 2026-11-30 00:31 (Muscat, UTC+4)
- State: FINISHED
- This was the first agent run on the repo (no prior status existed).

## Audited
- Install (npm ci), server and client build (tsc + vite), server type check, tests (vitest), npm audit.
- No lint setup exists in the repo (no ESLint config).
- Read README, Dockerfile, all server routes/services, client pages and landing copy.
- Deployment: no Vercel project for AuroraSense in the team. The app ships as one Docker container (server serves client/dist). No live URL was found, so nothing was verified live.

## Findings
- Build and tests: passing at start (12 tests).
- Security: realtime sockets trusted the tier inside the JWT (downgraded users kept Pro streams; deleted accounts could connect). Analytics events accepted unbounded payloads. npm audit: 1 critical, several high in production dependencies.
- Advertised but not working: pricing listed 4K export, multi user collaboration, API access + SSO (none built); "connect a stream" while realtime is a simulator; hero claimed a hard coded sample was a real dataset.
- Hygiene: no .gitignore, tsbuildinfo committed, README told users to copy server/.env.example which did not exist, root README was UTF-16.
- Copy: British spelling and em dashes in customer copy.

## Merged to main (merge commits, all tests and build green)
- #1 Patch vulnerable production dependencies (non-breaking audit fix; clears critical proxy-addr and high body-parser, engine.io, socket.io-parser).
- #2 Check realtime socket access against the database (+5 tests, analytics payload cap 4 KB).
- #3 Make landing and onboarding copy accurate (+ client copy guard test; root npm test runs both suites).
- #4 Add gitignore, env example and stop tracking build output (also removes client/dist accidentally committed in #3).
- main now: 17 server + 3 client tests pass, build passes.

## Open pull requests
- None.

## Needs Fathi
- Enterprise tier ($299) now shows no features beyond Pro on the pricing card because collaboration and API access are not built. Decide: build them, or change the tier.
- Payments: the app uses Stripe (not Tap). Checkout, webhook and the "Checkout is not configured ... add Stripe keys" notice (contains a dash and developer wording in customer copy) were left untouched per the payments rule. Decide on provider and wording.
- Deployment target: no hosting found. If it runs on the Alibaba server csb-fra, that server may be paused, so nothing could be verified live. Production needs JWT_SECRET, CLIENT_ORIGIN and a persistent volume for server/data (SQLite).

## Next steps (in order)
1. Major dependency upgrades, one PR each with tests: zod 3 to 4 (high, memory exhaustion), csv-parse 5 to 7 (prototype replacement), react-router-dom 6 to 7 (open redirect), qs via express.
2. Add ESLint (typescript-eslint) for server and client and a lint script; fix findings.
3. Add a GitHub Actions workflow that runs npm ci, test and build on pull requests.
4. Realtime: stop the stream timer when the last client sends stream:leave (today it only stops on disconnect). Add a test.
5. Upload limit: the monthly counter counts current datasets, so deleting a dataset restores a free upload. Track uploads separately (needs a schema change; SQLite is created by the app, check whether it counts as a production migration).
6. Client tests for Studio flows (upload, generate, export gating) with mocked API.
7. Code split the 1.3 MB client bundle (three, tone) for faster first load.
