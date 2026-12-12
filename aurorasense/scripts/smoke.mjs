#!/usr/bin/env node
// Browser smoke test against a local production build.
//
//   npm run build && npm run smoke
//
// Starts the built server on a free port with a throwaway secret and a temporary SQLite file,
// then drives Chromium through every page and the core journey: register, skip the quiz,
// paste a dataset, generate a world and play it. Fails on any console error, any Content
// Security Policy block, any failed page load, any request that would leave this machine
// (those are blocked, never sent), or any WCAG A or AA issue axe-core finds on a page or a dynamic state. Payments and narration are switched off for the run.
//
// Needs Playwright with Chromium (npx playwright install chromium). It is not a project
// dependency, so a normal install stays small.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { AXE_TAGS, axeProblems, isLocalUrl, isProblemMessage, smokeServerEnv, SMOKE_CSV } from './smoke-lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serverEntry = path.join(root, 'server/dist/index.js');
const clientIndex = path.join(root, 'client/dist/index.html');

function fail(message) {
  console.error(`smoke: ${message}`);
  process.exitCode = 1;
}

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    // ESM imports ignore NODE_PATH; a CommonJS require still finds a global install through it.
  }
  try {
    return createRequire(import.meta.url)('playwright');
  } catch {
    console.error('smoke: Playwright is not installed. Run: npm i -g playwright && npx playwright install chromium');
    process.exit(2);
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHealth(base, child) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`server exited early with code ${child.exitCode}`);
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('server did not answer /api/health within 20 seconds');
}

const axeSource = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

/** Runs axe-core from node_modules inside the page (no CDN) and returns readable problems. */
async function checkA11y(page, label) {
  // Evaluated through the DevTools protocol, so the page's own CSP still applies to the app.
  await page.evaluate(axeSource);
  const violations = await page.evaluate(async (tags) => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: tags } });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => ({ target: n.target })) }));
  }, AXE_TAGS);
  return axeProblems(label, violations);
}

async function main() {
  if (!fs.existsSync(serverEntry) || !fs.existsSync(clientIndex)) {
    console.error('smoke: build output missing. Run npm run build first.');
    process.exit(2);
  }
  const { chromium } = await loadPlaywright();

  const port = await freePort();
  const base = `http://localhost:${port}`;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurorasense-smoke-'));
  const env = smokeServerEnv(process.env, { port, dataDir, secret: crypto.randomBytes(32).toString('hex') });
  // Run from the temporary folder so no server/.env file is picked up.
  const server = spawn(process.execPath, [serverEntry], { cwd: dataDir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let serverLog = '';
  server.stdout.on('data', (d) => (serverLog += d));
  server.stderr.on('data', (d) => (serverLog += d));

  const problems = [];
  const blocked = [];
  let browser;
  try {
    await waitForHealth(base, server);
    for (const p of ['/api/health', '/api/billing/tiers']) {
      const res = await fetch(base + p);
      if (res.status !== 200) problems.push(`${p} answered ${res.status}`);
    }
    const csp = (await fetch(base + '/')).headers.get('content-security-policy') || '';
    if (!/worker-src[^;]*blob:/.test(csp)) problems.push('CSP is missing worker-src blob: (Tone.js audio clock)');

    browser = await chromium.launch();
    const context = await browser.newContext();
    await context.route('**/*', (route) => {
      const url = route.request().url();
      if (isLocalUrl(url)) return route.continue();
      blocked.push(url);
      return route.abort();
    });
    const page = await context.newPage();
    page.on('console', (msg) => {
      if (isProblemMessage(msg.type(), msg.text())) problems.push(`console ${msg.type()} on ${page.url()}: ${msg.text()}`);
    });
    page.on('pageerror', (err) => problems.push(`page error on ${page.url()}: ${err.message}`));

    // Public pages.
    for (const p of ['/', '/auth']) {
      const res = await page.goto(base + p, { waitUntil: 'networkidle' });
      if (!res || res.status() !== 200) problems.push(`${p} answered ${res ? res.status() : 'nothing'}`);
      if ((await page.locator('main').count()) === 0) problems.push(`${p} has no main landmark`);
      problems.push(...(await checkA11y(page, p)));
    }
    const fonts = await page.evaluate(async () => {
      await document.fonts.ready;
      const loaded = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, ''));
      return { sora: loaded.includes('Sora'), unbounded: loaded.includes('Unbounded') };
    });
    if (!fonts.sora || !fonts.unbounded) problems.push(`fonts not loaded from the app: ${JSON.stringify(fonts)}`);

    // Register a throwaway account.
    await page.goto(base + '/auth', { waitUntil: 'networkidle' });
    const createToggle = page.getByRole('button', { name: /create account|sign up|register/i }).first();
    if (await createToggle.count()) await createToggle.click();
    const nameField = page.locator('#auth-name');
    if (await nameField.count()) await nameField.fill('Smoke Test');
    await page.locator('#auth-email').fill(`smoke-${Date.now()}@example.com`);
    await page.locator('#auth-password').fill(`Smoke-${crypto.randomBytes(8).toString('hex')}`);
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL(/\/(onboarding|studio)/, { timeout: 10_000 });

    // Signed in pages.
    for (const p of ['/onboarding', '/account']) {
      const res = await page.goto(base + p, { waitUntil: 'networkidle' });
      if (!res || res.status() !== 200) problems.push(`${p} answered ${res ? res.status() : 'nothing'}`);
      problems.push(...(await checkA11y(page, p)));
    }

    // Account page with its dynamic parts open: a password mismatch error and the delete confirmation.
    await page.locator('#current-password').fill('not-the-password');
    await page.locator('#new-password').fill('first-new-password');
    await page.locator('#confirm-password').fill('second-new-password');
    await page.getByRole('button', { name: 'Change password' }).click();
    await page.locator('#password-error').waitFor({ timeout: 5_000 });
    await page.getByRole('button', { name: 'Delete my account' }).click();
    await page.locator('#delete-password').waitFor({ timeout: 5_000 });
    problems.push(...(await checkA11y(page, '/account with a password error and the delete confirmation open')));

    // Onboarding quiz part way through (question 2, with Back enabled).
    await page.goto(base + '/onboarding', { waitUntil: 'networkidle' });
    await page.locator('#quiz-question').waitFor({ timeout: 5_000 });
    const firstQuestion = await page.locator('#quiz-question').textContent();
    await page.getByRole('group', { name: firstQuestion ?? '' }).getByRole('button').first().click();
    await page.waitForFunction((q) => document.querySelector('#quiz-question')?.textContent !== q, firstQuestion, {
      timeout: 5_000,
    });
    problems.push(...(await checkA11y(page, '/onboarding on question 2')));
    await page.goto(base + '/onboarding', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await page.waitForURL(/\/studio/, { timeout: 10_000 });

    // Paste a dataset, generate a world, play it. An empty paste first shows the paste error.
    await page.getByRole('button', { name: 'Or paste data' }).click();
    await page.getByRole('button', { name: 'Add pasted data' }).click();
    await page.locator('#paste-error').waitFor({ timeout: 5_000 });
    problems.push(...(await checkA11y(page, '/studio with the paste panel showing an error')));
    await page.locator('#paste-panel textarea').fill(SMOKE_CSV);
    await page.getByRole('button', { name: 'Add pasted data' }).click();
    const generate = page.getByRole('button', { name: 'Generate world' });
    await generate.waitFor({ state: 'visible' });
    await page.waitForFunction(
      () => [...document.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Generate world' && !b.disabled),
      null,
      { timeout: 10_000 },
    );
    await generate.click();
    const play = page.getByRole('button', { name: /Play the data/ });
    await page.waitForFunction(
      () => [...document.querySelectorAll('button')].some((b) => /Play the data/.test(b.textContent || '') && !b.disabled),
      null,
      { timeout: 15_000 },
    );
    await play.click();
    await page.getByRole('button', { name: /Pause sonification/ }).waitFor({ timeout: 10_000 });
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: /Pause sonification/ }).click();
    await page.getByRole('button', { name: 'Next point' }).click();
    problems.push(...(await checkA11y(page, '/studio with a world and a selected point')));

    // The delete confirmation for a dataset, then Cancel keeps it.
    await page.locator('button[aria-label^="Delete "]').first().click();
    await page.getByRole('group', { name: /^Confirm delete / }).waitFor({ timeout: 5_000 });
    problems.push(...(await checkA11y(page, '/studio with the delete confirmation open')));
    await page.getByRole('button', { name: 'Cancel' }).click();

    // With the system set to reduce motion, the world and the landing hero hold still.
    const still = async (label) => {
      const canvas = page.locator('canvas').first();
      await canvas.waitFor({ state: 'visible', timeout: 10_000 });
      await page.waitForTimeout(800);
      const a = await canvas.screenshot();
      await page.waitForTimeout(1200);
      const b = await canvas.screenshot();
      return { label, same: a.equals(b) };
    };
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const moving = await still('studio world');
    if (moving.same) problems.push('studio world did not move with full motion, so the reduced motion check proves nothing');
    // Calm scene holds the world still without the system setting, and lets it move again.
    await page.getByRole('button', { name: 'Calm scene' }).click();
    const calmChoice = await still('studio world with Calm scene');
    if (!calmChoice.same) problems.push('studio world kept moving with Calm scene on');
    await page.getByRole('button', { name: 'Calm scene' }).click();
    const movingAgain = await still('studio world after Calm scene off');
    if (movingAgain.same) problems.push('studio world stayed still after Calm scene was turned off');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const calmStudio = await still('studio world');
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    const calmHero = await still('landing hero');
    for (const r of [calmStudio, calmHero]) if (!r.same) problems.push(`${r.label} kept moving with reduced motion on`);
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // Everyone else can stop the hero ribbon with the Pause animation button.
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    const heroMoving = await still('landing hero');
    if (heroMoving.same) problems.push('landing hero did not move with full motion, so the pause check proves nothing');
    await page.getByRole('button', { name: 'Pause animation' }).click();
    const paused = await still('landing hero after Pause animation');
    if (!paused.same) problems.push('landing hero kept moving after Pause animation');
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Play animation' }).waitFor({ timeout: 5_000 });
    await page.getByRole('button', { name: 'Play animation' }).click();

    // Use the rest of the free uploads so the upload limit notice shows.
    await page.goto(base + '/studio', { waitUntil: 'networkidle' });
    for (let i = 0; i < 5 && (await page.getByTestId('upload-limit').count()) === 0; i++) {
      await page.getByRole('button', { name: 'Or paste data' }).click();
      await page.locator('#paste-panel textarea').fill(SMOKE_CSV);
      await page.getByRole('button', { name: 'Add pasted data' }).click();
      await page.waitForFunction(
        () => !document.querySelector('#paste-panel') || !!document.querySelector('#paste-error'),
        null,
        { timeout: 10_000 },
      );
      if (await page.locator('#paste-error').count()) break;
    }
    if ((await page.getByTestId('upload-limit').count()) === 0) {
      problems.push('the upload limit notice never showed after using the free uploads');
    } else {
      problems.push(...(await checkA11y(page, '/studio with the upload limit notice')));
    }

    // Reload a deep link so the SPA fallback is exercised in production.
    const deep = await page.goto(base + '/studio', { waitUntil: 'networkidle' });
    if (!deep || deep.status() !== 200) problems.push('/studio reload did not answer 200');
  } catch (err) {
    problems.push(`journey stopped: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    if (browser) await browser.close();
    if (server.exitCode === null) process.kill(server.pid, 'SIGTERM');
    fs.rmSync(dataDir, { recursive: true, force: true });
  }

  for (const url of blocked) problems.push(`blocked an outbound request: ${url}`);
  if (problems.length) {
    for (const p of problems) fail(p);
    if (serverLog.trim()) console.error(`--- server output ---\n${serverLog.trim()}`);
  } else {
    console.log('smoke: all pages and the upload, generate and play journey passed with no console errors or outbound requests.');
  }
}

await main();
