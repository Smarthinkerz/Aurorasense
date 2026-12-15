# AuroraSense

**See sounds. Feel numbers.** AuroraSense (built from the SynapSync product spec) turns a dataset (a CSV or tab separated file, an Excel workbook (.xlsx, first sheet), JSON, plain text, or cells pasted from a spreadsheet) into an immersive, personalized 3D synesthetic experience with generative spatial audio. Pro adds a live mode that animates the scene from a simulated feed built from the dataset's own ranges. Older .xls files and password protected workbooks are not read; save them as .xlsx or CSV.

- **Backend** — Node 22 / Express / TypeScript, JWT auth, tier-gated Stripe billing, Socket.io realtime, deterministic AI mapping engine, optional OpenAI narrative enrichment.
- **Frontend** — React 18 / TypeScript / Vite, React Three Fiber (5 environments), Tone.js sonification, Zustand, Tailwind v4.
- **Tests** — server integration tests covering auth, parsing, IDOR isolation, tier limits, mapping determinism, billing, analytics, and realtime socket access, plus client tests for every page, the data store, sonification, video recording, contrast, reduced motion and customer copy. README tests check the plan prices, upload limits, environments, live mode, video capture, image export, the 500 point cap, the quiz length and the Node version stated here against the code. Run `npm test` from this folder, or `npm run test:coverage` for a coverage summary (CI runs this and fails below the floors set in each `vitest.config.ts`).

---

## Quick start

Requires **Node >= 22.5** (uses the built-in `node:sqlite` driver — zero native dependencies).

```bash
npm install                 # installs both workspaces
cp server/.env.example server/.env   # then set JWT_SECRET

# terminal 1 — API on :4000
npm run dev -w server

# terminal 2 — client on :5173 (proxies /api and websockets to :4000)
npm run dev -w client
```

Open http://localhost:5173, register, take the 15-question cognitive quiz, upload a CSV (or paste data), and generate a world.

The Account page (`/account`) shows the plan and uploads used this month, changes the password, downloads all of your data as JSON, and deletes the account. Paid plans have to be cancelled before the account can be deleted; there is no in-app billing portal yet.

### Production build

```bash
npm run build -w client     # outputs client/dist
NODE_ENV=production JWT_SECRET=... npm run start -w server
```

In production the server serves `client/dist` itself with an SPA fallback, so a single process (or the Dockerfile below) is the whole deployment.

### Browser smoke test

```bash
npm run build && npm run smoke
```

Starts the production build on a free local port with a throwaway secret and a temporary SQLite file, then drives Chromium through every page and the core journey (register, skip the quiz, paste data, generate a world, play it), then checks that the studio world and the landing hero hold still when the system asks for reduced motion and that the hero's Pause animation button and the Studio's Calm scene button stop them. Every page also gets an accessibility pass with axe-core (WCAG 2.2 levels A and AA, loaded from node_modules, never a CDN), and so do the dynamic states: the onboarding quiz part way through, the paste panel with an error, the dataset delete confirmation, the upload limit notice, and the Account page with a password error and the delete confirmation open. Export image must download an AuroraSense PNG, and its message and the Pro only message for Record video on the free plan must each be in exactly one screen reader live region. A second, keyboard only journey (Tab, Enter, Space and arrow keys, no mouse) registers a fresh account, answers a quiz question, skips the rest, pastes data, generates a world, plays and pauses it and steps through points, and fails if a control cannot be reached or focus drops to the page after an action. An upload journey, as another fresh account, sends a real CSV through the file picker and a real Excel workbook dropped on the data sources panel, then a file over the size limit; each result must be announced in exactly one live region and the large file must not be added. A live data journey promotes a fresh account to Pro in the throwaway database (no payment provider involved), turns Go live on and off and checks each change is announced once and the readout updates, then deletes the dataset in a second tab while live data is on and expects the first tab to say why the stream stopped and turn the switch off. A further journey runs at a phone size with touch (iPhone 13 emulation in Chromium): every page and the studio with a world must not scroll sideways, and Generate world, Play the data and the point buttons must be on screen and not covered by the 3D canvas. It fails on any console error, any accessibility issue axe-core reports, any Content Security Policy block, a font that did not load, or any request that would leave the machine (those are blocked, never sent). Stripe and OpenAI keys are blanked for the run. It needs Playwright with Chromium (`npx playwright install chromium`), which is not a project dependency.

### Bundle size budget

```bash
npm run build && npm run budget
```

Measures every JavaScript and CSS file in `client/dist/assets` after gzip and fails when the first page (entry script, its preloaded chunks and the stylesheet), any single chunk, or all JavaScript together goes over the budgets in `scripts/budget-lib.mjs`. The budgets sit about 15 percent above the sizes measured when they were set, so a large regression such as a heavy new dependency or the 3D engine landing in the first page fails. Raise a budget on purpose, in review.

### Docker

```bash
docker build -t aurorasense .
docker run -p 4000:4000 -e JWT_SECRET=change-me -v aurorasense-data:/app/server/data aurorasense
```

---

## Environment variables (`server/.env`)

| Variable | Required | Purpose |
|---|---|---|
| `JWT_SECRET` | **Yes (prod)** | Signs auth tokens. Server refuses to boot in production without it. |
| `DATABASE_URL` | No | SQLite path, default `file:./data/aurorasense.db`. |
| `PORT` | No | Default `4000`. |
| `CLIENT_ORIGIN` | No | CORS + Stripe redirect origin, default `http://localhost:5173`. |
| `STRIPE_SECRET_KEY` | No | Enables live checkout. Without it, `/api/billing/checkout` returns a clean `503 PAYMENTS_DISABLED` and the UI explains payments aren't configured — nothing fakes success. |
| `STRIPE_WEBHOOK_SECRET` | No | Verifies `checkout.session.completed` / `customer.subscription.deleted` webhooks (mounted with a raw body parser at `/api/billing/webhook`). |
| `STRIPE_PRICE_ID_PRO` / `STRIPE_PRICE_ID_ENTERPRISE` | No | Price IDs for the $49 and $299 monthly plans. |
| `OPENAI_API_KEY` | No | Enables GPT-4o-mini narrative enrichment of generated worlds. Without it, the deterministic narrative generator is used — the product is fully functional either way. |

## Tiers

| | Free | Pro $49/mo | Enterprise $299/mo |
|---|---|---|---|
| Uploads | 3 / month | Unlimited | Unlimited |
| Environments | DataScape, Abstract Geometric | All 5 | All 5 |
| Live mode (simulated feed) | — | ✓ | ✓ |
| Video capture (WebM, or MP4 in Safari) | — | ✓ | ✓ |
| Collaboration & API access | — | — | Not built yet |

PNG image export is available on every tier. 4K offline rendering, collaboration and API access are not implemented (see the honest notes below), so Enterprise currently unlocks the same features as Pro.

Tier limits are enforced **server-side** (HTTP 402 with machine-readable `code`), and again at the socket layer for streams.

## The synesthetic engine

`server/src/services/synesthesia.ts` is the core. For each (dataset, user, environment) it:

1. Analyzes columns (numeric / categorical / datetime / text with stats). Number columns may carry one currency (`$1,200`, `OMR 12.500`), a percent sign, accounting parentheses for losses, and `N/A` style marks for missing values; a column that mixes currencies stays text. Dates are read by form (`2026-12-31`, `31/12/2026`, `12/31/2026`, `31 Dec 2026`); a day above 12 anywhere in the column settles day first or month first, and month first is assumed when nothing settles it. Points with a date column are placed and played in time order. Blank columns and record numbers (a column named like `id` or `Order No` with a different whole number in every row) do not shape the world unless there is nothing else.
2. Loads the user's cognitive profile from the quiz (learning style, color sensitivity, motion tolerance, tonal scale, spatial density, contrast).
3. Seeds a deterministic PRNG from `sha256(datasetId|userId|environment)` — the same data always produces the same world for the same person, but every person's world is different.
4. Emits up to 500 `SensoryPoint`s (position, size, HSL color, musical note in the user's preferred scale, velocity) plus palette, motion parameters, and an audio spec (scale, tempo, reverb) consumed by Tone.js on the client.

## Project layout

```
server/src/
  db.ts               node:sqlite layer + typed repositories
  services/           tiers · parser (delimiter, encoding) · synesthesia engine
  routes/             auth (register, login, password, export, delete account) · datasets · rest (mappings, profile, billing, analytics)
  app.ts              Express app, Stripe webhook, SPA fallback
  realtime.ts         Socket.io live mode simulator
  index.ts            process entry point
  __tests__/          integration tests (vitest + supertest + socket.io-client)
client/src/
  pages/              Landing · Auth · Onboarding quiz · Studio · Account
  three/              SceneRoot + 5 environments (R3F)
  audio/              Tone.js sonification hook
```

## Deviations from the original spec (honest notes)

- **SQLite instead of PostgreSQL + Prisma.** The build environment blocks Prisma's engine downloads and native compilation, so persistence uses Node's built-in `node:sqlite` behind a small typed repository layer (`server/src/db.ts`). All access goes through that one interface, so swapping to Postgres means reimplementing ~15 repository functions with `pg` — no route or service changes. For a single-node SaaS launch, SQLite in WAL mode is genuinely production-viable; migrate when you need horizontal scaling.
- **WebXR, TensorFlow.js, and multi-user collaboration are not implemented.** The spec lists them; shipping half-working versions would be worse than omitting them. Collaboration is modeled in the tier system (Enterprise flag) so the billing story is ready. The realtime layer streams a statistically-plausible simulator (random walk seeded by each column's mean/stddev); wiring a real feed means replacing the interval timer in `server/src/realtime.ts`.
- **Export**: PNG snapshot on all tiers; Canvas video recording (WebM, or MP4 where the browser only records MP4, such as Safari) is Pro-gated in the UI and on the free tier the button is marked Pro only; browsers that cannot record get a clear message. 4K offline rendering would need a headless GPU pipeline and is not included.
- **AI**: personalization is a deterministic, explainable engine (quiz → traits → mapping). OpenAI is an optional enrichment layer, not a dependency — no key, no degradation of core function.
