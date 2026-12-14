#!/usr/bin/env node
// Browser smoke test against a local production build.
//
//   npm run build && npm run smoke
//
// Starts the built server on a free port with a throwaway secret and a temporary SQLite file,
// then drives Chromium through every page and the core journey: register, skip the quiz,
// paste a dataset, generate a world and play it, plus retuning the profile and live data on a Pro account. Fails on any console error, any Content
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
import { AXE_TAGS, axeProblems, isLocalUrl, isProblemMessage, oversizedCsv, smokeServerEnv, SMOKE_CSV, smokeXlsx } from './smoke-lib.mjs';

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

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const LIVE_SELECTOR = '[role="status"],[role="alert"],[role="log"],[aria-live="polite"],[aria-live="assertive"]';

/**
 * Screen reader announcements must come from exactly one live region: returns a problem when a
 * live region sits inside another (the message may be read twice), or when the expected message
 * is in no live region or in more than one.
 */
async function announcedOnce(page, label, message) {
  const found = await page.evaluate(
    ({ selector, source, flags }) => {
      const re = new RegExp(source, flags);
      const regions = [...document.querySelectorAll(selector)];
      const nested = regions.filter((r) => r.parentElement?.closest(selector)).length;
      const matching = regions.filter((r) => re.test((r.textContent || '').replace(/\s+/g, ' ').trim())).length;
      return { nested, matching };
    },
    { selector: LIVE_SELECTOR, source: message.source, flags: message.flags },
  );
  const problems = [];
  if (found.nested) problems.push(`screen reader: ${label} has ${found.nested} live region(s) inside another live region`);
  if (found.matching !== 1) problems.push(`screen reader: on ${label}, ${message} is in ${found.matching} live regions, expected exactly 1`);
  return problems;
}

/** What has focus right now, as "tag#id name" so the keyboard journey can find controls and report where focus went. */
async function focused(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body || el === document.documentElement) return null;
    const name = (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim();
    const type = el.getAttribute('type') ? `[type=${el.getAttribute('type')}]` : '';
    return `${el.tagName.toLowerCase()}${type}${el.id ? '#' + el.id : ''} ${name}`.slice(0, 120);
  });
}

/**
 * Presses Tab until the focused control matches, as a keyboard user would. Throws with a readable
 * reason when the control cannot be reached, so an unreachable control fails the run.
 */
async function tabTo(page, match, label, maxTabs = 80) {
  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press('Tab');
    const now = await focused(page);
    if (now && match.test(now)) return;
  }
  throw new Error(`keyboard: could not reach ${label} with Tab (last focus: ${(await focused(page)) ?? 'page body'})`);
}

/** After a key press acts on a control, focus must still be on something, not dropped to the page body. */
async function keepsFocus(page, after) {
  await page.waitForTimeout(150);
  if ((await focused(page)) === null) throw new Error(`keyboard: focus was lost to the page body after ${after}`);
}

/**
 * Register, skip the quiz, paste data, generate, play and step points using only the keyboard,
 * then the dataset delete confirmation and the Account page (password errors, a successful password
 * change, download, delete).
 */
async function keyboardJourney(browser, base, isLocalUrl, problems) {
  const context = await browser.newContext();
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (isLocalUrl(url)) return route.continue();
    problems.push(`blocked an outbound request (keyboard journey): ${url}`);
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', (err) => problems.push(`page error on ${page.url()} (keyboard journey): ${err.message}`));
  const press = async (key, after) => {
    await page.keyboard.press(key);
    await keepsFocus(page, after);
  };
  const password = `Keys-${crypto.randomBytes(8).toString('hex')}`;
  try {
    await page.goto(base + '/auth', { waitUntil: 'networkidle' });
    await tabTo(page, /^button\[type=button\] Create account$/, 'the Create account switch');
    await press('Enter', 'switching to Create account');
    await tabTo(page, /#auth-name /, 'the name field');
    await page.keyboard.type('Keyboard Smoke');
    await tabTo(page, /#auth-email /, 'the email field');
    await page.keyboard.type(`keyboard-${Date.now()}@example.com`);
    await tabTo(page, /#auth-password /, 'the password field');
    await page.keyboard.type(password);
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/(onboarding|studio)/, { timeout: 10_000 });

    if (/\/onboarding/.test(page.url())) {
      await page.locator('#quiz-question').waitFor({ timeout: 5_000 });
      // Answer the first question with the arrow keys and Space, then skip the rest.
      const first = await page.locator('#quiz-question').textContent();
      await tabTo(page, /^button\[type=button\] /, 'the first quiz answer', 1);
      await press('ArrowDown', 'moving between quiz answers');
      await page.keyboard.press('Space');
      await page.waitForFunction((q) => document.querySelector('#quiz-question')?.textContent !== q, first, { timeout: 5_000 });
      await keepsFocus(page, 'answering a quiz question');
      await tabTo(page, /Skip for now$/, 'Skip for now');
      await page.keyboard.press('Enter');
      await page.waitForURL(/\/studio/, { timeout: 10_000 });
    }

    await page.waitForLoadState('networkidle');
    await tabTo(page, /Or paste data$/, 'Or paste data');
    await page.keyboard.press('Space');
    await page.locator('#paste-panel textarea').waitFor({ timeout: 5_000 });
    if (!/^textarea/.test((await focused(page)) ?? '')) throw new Error('keyboard: opening the paste panel did not move focus to the data box');
    await page.keyboard.type(SMOKE_CSV);
    await tabTo(page, /Add pasted data$/, 'Add pasted data');
    await page.keyboard.press('Enter');
    await page.locator('#paste-panel').waitFor({ state: 'detached', timeout: 10_000 });
    await keepsFocus(page, 'adding pasted data');

    await page.waitForFunction(
      () => [...document.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Generate world' && !b.disabled),
      null,
      { timeout: 10_000 },
    );
    await tabTo(page, /Generate world$/, 'Generate world');
    await page.keyboard.press('Enter');
    await page.waitForFunction(
      () => [...document.querySelectorAll('button')].some((b) => /Play the data/.test(b.textContent || '') && !b.disabled),
      null,
      { timeout: 15_000 },
    );
    await keepsFocus(page, 'Generate world finished');
    await tabTo(page, /Play the data$/, 'Play the data');
    await press('Space', 'Play the data');
    await page.getByRole('button', { name: /Pause sonification/ }).waitFor({ timeout: 10_000 });
    await page.waitForTimeout(800);
    if (!/Pause sonification$/.test((await focused(page)) ?? '')) throw new Error('keyboard: focus left the play button while the data played');
    await press('Space', 'Pause sonification');

    await tabTo(page, /^div Data world\./, 'the data world');
    await press('ArrowRight', 'the first arrow key on the data world');
    await page.keyboard.press('ArrowRight');
    const status = await page.getByRole('status').filter({ hasText: /^Point / }).first().textContent({ timeout: 5_000 });
    if (!/^Point 2 of \d+/.test(status ?? '')) throw new Error(`keyboard: two arrow presses should select point 2, status said "${status}"`);
    await page.keyboard.press('ArrowLeft');
    const back = await page.getByRole('status').filter({ hasText: /^Point / }).first().textContent({ timeout: 5_000 });
    if (!/^Point 1 of \d+/.test(back ?? '')) throw new Error(`keyboard: the left arrow should go back to point 1, status said "${back}"`);
    await keepsFocus(page, 'stepping through points');

    // The dataset delete confirmation: it opens on Cancel, and Escape closes it with focus back on Delete.
    await tabTo(page, /^button(\[type=button\])? Delete /, 'the dataset Delete button', 120);
    const deleteButton = await focused(page);
    await page.keyboard.press('Enter');
    await page.getByRole('group', { name: /^Confirm delete / }).waitFor({ timeout: 5_000 });
    await page.waitForTimeout(150);
    if (!/ Cancel$/.test((await focused(page)) ?? '')) throw new Error(`keyboard: the delete confirmation should open on Cancel, focus was on ${await focused(page)}`);
    await page.keyboard.press('Escape');
    await page.getByRole('group', { name: /^Confirm delete / }).waitFor({ state: 'detached', timeout: 5_000 });
    await page.waitForTimeout(150);
    if ((await focused(page)) !== deleteButton) throw new Error(`keyboard: Escape on the delete confirmation should return focus to ${deleteButton}, it went to ${(await focused(page)) ?? 'page body'}`);

    // The Account page: a password error moves focus to the field to fix, Download my data keeps
    // focus, and the delete confirmation opens on the password field and closes with Escape or Keep my account.
    await page.goto(base + '/account', { waitUntil: 'networkidle' });
    await tabTo(page, /#current-password /, 'the current password field');
    await page.keyboard.type('not-the-password');
    await tabTo(page, /#new-password /, 'the new password field');
    await page.keyboard.type('first-new-password');
    await tabTo(page, /#confirm-password /, 'the confirm password field');
    await page.keyboard.type('second-new-password');
    await page.keyboard.press('Enter');
    await page.locator('#password-error').waitFor({ timeout: 5_000 });
    await page.waitForTimeout(150);
    if (!/#confirm-password /.test((await focused(page)) ?? '')) throw new Error(`keyboard: a password mismatch should put focus on the confirm field, it went to ${(await focused(page)) ?? 'page body'}`);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('first-new-password');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /current password/i.test(document.querySelector('#password-error')?.textContent || ''), null, { timeout: 5_000 });
    await page.waitForTimeout(150);
    if (!/#current-password /.test((await focused(page)) ?? '')) throw new Error(`keyboard: a wrong current password should put focus on that field, it went to ${(await focused(page)) ?? 'page body'}`);

    // Fix the current password and press Change password: focus stays on the button and the
    // success is announced by exactly one live region.
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type(password);
    await tabTo(page, /^button\[type=submit\] Change password$/, 'Change password');
    await page.keyboard.press('Enter');
    await page.getByRole('status').filter({ hasText: /^Your password was changed/ }).waitFor({ timeout: 10_000 });
    await page.waitForTimeout(150);
    if (!/^button\[type=submit\] Change password$/.test((await focused(page)) ?? '')) {
      throw new Error(`keyboard: after a password change focus should stay on Change password, it went to ${(await focused(page)) ?? 'page body'}`);
    }
    problems.push(...(await announcedOnce(page, '/account after a password change', /^Your password was changed/)));
    problems.push(...(await checkA11y(page, '/account after a password change')));

    await tabTo(page, /Download my data$/, 'Download my data');
    const download = page.waitForEvent('download', { timeout: 10_000 });
    await page.keyboard.press('Enter');
    await download;
    await page.getByText('Your data was downloaded.').waitFor({ timeout: 5_000 });
    await keepsFocus(page, 'Download my data');
    problems.push(...(await announcedOnce(page, '/account after a download', /^Your data was downloaded\.$/)));

    await tabTo(page, /Delete my account$/, 'Delete my account');
    await page.keyboard.press('Enter');
    await page.locator('#delete-password').waitFor({ timeout: 5_000 });
    await page.waitForTimeout(150);
    if (!/#delete-password /.test((await focused(page)) ?? '')) throw new Error(`keyboard: Delete my account should move focus to the password field, it went to ${(await focused(page)) ?? 'page body'}`);
    await page.keyboard.press('Escape');
    await page.locator('#delete-password').waitFor({ state: 'detached', timeout: 5_000 });
    await page.waitForTimeout(150);
    if (!/Delete my account$/.test((await focused(page)) ?? '')) throw new Error(`keyboard: Escape on the account delete form should return focus to Delete my account, it went to ${(await focused(page)) ?? 'page body'}`);
    await page.keyboard.press('Enter');
    await page.locator('#delete-password').waitFor({ timeout: 5_000 });
    await tabTo(page, /Keep my account$/, 'Keep my account');
    await page.keyboard.press('Enter');
    await page.locator('#delete-password').waitFor({ state: 'detached', timeout: 5_000 });
    await page.waitForTimeout(150);
    if (!/Delete my account$/.test((await focused(page)) ?? '')) throw new Error(`keyboard: Keep my account should return focus to Delete my account, it went to ${(await focused(page)) ?? 'page body'}`);
  } catch (err) {
    problems.push(`keyboard journey stopped: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    await context.close();
  }
}

/**
 * Problems a phone user would hit on the current page: sideways scrolling, and listed controls
 * that are off screen sideways or covered by something else (such as the 3D canvas).
 */
async function phoneLayoutProblems(page, label, controls = []) {
  const found = [];
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) found.push(`phone: ${label} scrolls sideways by ${overflow}px`);
  for (const control of controls) {
    // A plain string is a button name; { role, name } checks another kind of control, such as a link.
    const { role, name } = typeof control === 'string' ? { role: 'button', name: control } : control;
    const button = page.getByRole(role, { name, exact: true }).first();
    if ((await button.count()) === 0) {
      found.push(`phone: ${label} has no "${name}" ${role}`);
      continue;
    }
    await button.scrollIntoViewIfNeeded();
    const hit = await button.evaluate((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return 'has no size';
      if (r.left < 0 || r.right > window.innerWidth + 1) return 'is off screen sideways';
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return top && (top === el || el.contains(top)) ? null : `is covered by ${top ? top.tagName.toLowerCase() : 'nothing'}`;
    });
    if (hit) found.push(`phone: "${name}" on ${label} ${hit}`);
  }
  return found;
}

/**
 * The core journey at a phone size with touch: no sideways scrolling, no covered controls, and
 * the axe pass again at this size (small screens change layout, reflow and target sizes).
 */
async function phoneJourney(browser, devices, base, isLocalUrl, problems) {
  const context = await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined });
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (isLocalUrl(url)) return route.continue();
    problems.push(`blocked an outbound request (phone journey): ${url}`);
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', (err) => problems.push(`page error on ${page.url()} (phone journey): ${err.message}`));
  try {
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    problems.push(...(await phoneLayoutProblems(page, '/')));
    problems.push(...(await checkA11y(page, '/ at phone size')));
    // The pricing cards stack on a phone; each plan's button must still be reachable and uncovered.
    await page.locator('#pricing').scrollIntoViewIfNeeded();
    await page.getByRole('list', { name: 'Plans' }).getByRole('listitem').first().waitFor({ timeout: 5_000 });
    const planLinks = await page.getByRole('list', { name: 'Plans' }).getByRole('link').allTextContents();
    if (planLinks.length === 0) problems.push('phone: the Pricing section shows no plan buttons');
    problems.push(
      ...(await phoneLayoutProblems(
        page,
        '/ Pricing',
        planLinks.map((name) => ({ role: 'link', name: name.trim() })),
      )),
    );
    await page.goto(base + '/auth?mode=register', { waitUntil: 'networkidle' });
    problems.push(...(await phoneLayoutProblems(page, '/auth')));
    problems.push(...(await checkA11y(page, '/auth at phone size')));
    await page.locator('#auth-name').fill('Phone Smoke');
    await page.locator('#auth-email').fill(`phone-${Date.now()}@example.com`);
    await page.locator('#auth-password').fill(`Phone-${crypto.randomBytes(8).toString('hex')}`);
    await page.locator('form button[type="submit"]').tap();
    await page.waitForURL(/\/(onboarding|studio)/, { timeout: 10_000 });
    for (const p of ['/onboarding', '/account']) {
      await page.goto(base + p, { waitUntil: 'networkidle' });
      problems.push(...(await phoneLayoutProblems(page, p)));
      problems.push(...(await checkA11y(page, `${p} at phone size`)));
    }
    await page.goto(base + '/studio', { waitUntil: 'networkidle' });
    problems.push(...(await checkA11y(page, '/studio at phone size')));
    await page.getByRole('button', { name: 'Or paste data' }).tap();
    await page.locator('#paste-panel textarea').waitFor({ timeout: 5_000 });
    problems.push(...(await phoneLayoutProblems(page, '/studio with the paste panel open', ['Add pasted data'])));
    problems.push(...(await checkA11y(page, '/studio with the paste panel open at phone size')));
    await page.locator('#paste-panel textarea').fill(SMOKE_CSV);
    await page.getByRole('button', { name: 'Add pasted data' }).tap();
    await page.waitForFunction(
      () => [...document.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Generate world' && !b.disabled),
      null,
      { timeout: 10_000 },
    );
    await page.getByRole('button', { name: 'Generate world' }).tap();
    await page.waitForFunction(
      () => [...document.querySelectorAll('button')].some((b) => /Play the data/.test(b.textContent || '') && !b.disabled),
      null,
      { timeout: 15_000 },
    );
    problems.push(
      ...(await phoneLayoutProblems(page, '/studio with a world', ['Generate world', 'Play the data', 'Previous point', 'Next point'])),
    );
    problems.push(...(await checkA11y(page, '/studio with a world at phone size')));
    await page.getByRole('button', { name: 'Play the data' }).tap();
    await page.getByRole('button', { name: /Pause sonification/ }).waitFor({ timeout: 10_000 });
    await page.getByRole('button', { name: /Pause sonification/ }).tap();
    await page.getByRole('button', { name: 'Next point' }).tap();
    const status = await page.getByRole('status').filter({ hasText: /^Point / }).first().textContent({ timeout: 5_000 });
    if (!/^Point 1 of \d+/.test(status ?? '')) problems.push(`phone: tapping Next point should select point 1, status said "${status}"`);
  } catch (err) {
    problems.push(`phone journey stopped: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    await context.close();
  }
}

/**
 * Real files through the Studio, as a fresh account: a CSV through the file picker, an Excel
 * workbook dropped on the data sources panel, then a file over the size limit. Each result must
 * be announced in exactly one live region. The browser logs the expected 413 for the large file,
 * so that one console message is the only one allowed.
 */
async function uploadJourney(browser, base, isLocalUrl, problems, limitBytes) {
  const context = await browser.newContext();
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (isLocalUrl(url)) return route.continue();
    problems.push(`blocked an outbound request (upload journey): ${url}`);
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', (err) => problems.push(`page error on ${page.url()} (upload journey): ${err.message}`));
  page.on('console', (msg) => {
    if (!isProblemMessage(msg.type(), msg.text())) return;
    if (/status of 413/.test(msg.text())) return;
    problems.push(`console ${msg.type()} on ${page.url()} (upload journey): ${msg.text()}`);
  });
  const parsed = async (name) => {
    const re = new RegExp(`^"${escapeRegExp(name)}" parsed: 5 rows\\.$`);
    await page.waitForFunction(
      (source) => [...document.querySelectorAll('[role="status"]')].some((r) => new RegExp(source).test((r.textContent || '').trim())),
      re.source,
      { timeout: 10_000 },
    );
    problems.push(...(await announcedOnce(page, `/studio after uploading ${name}`, re)));
  };
  try {
    await page.goto(base + '/auth', { waitUntil: 'networkidle' });
    const createToggle = page.getByRole('button', { name: /create account|sign up|register/i }).first();
    if (await createToggle.count()) await createToggle.click();
    const nameField = page.locator('#auth-name');
    if (await nameField.count()) await nameField.fill('Upload Smoke');
    await page.locator('#auth-email').fill(`upload-${Date.now()}@example.com`);
    await page.locator('#auth-password').fill(`Upload-${crypto.randomBytes(8).toString('hex')}`);
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL(/\/(onboarding|studio)/, { timeout: 10_000 });
    await page.goto(base + '/studio', { waitUntil: 'networkidle' });

    // A CSV through the file picker.
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 5_000 }),
      page.getByRole('button', { name: /^Upload CSV/ }).click(),
    ]);
    await chooser.setFiles({ name: 'smoke-upload.csv', mimeType: 'text/csv', buffer: Buffer.from(SMOKE_CSV) });
    await parsed('smoke-upload');

    // An Excel workbook dropped on the data sources panel.
    const dataTransfer = await page.evaluateHandle((b64) => {
      const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], 'smoke-drop.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      return dt;
    }, Buffer.from(smokeXlsx()).toString('base64'));
    const zone = page.getByTestId('data-drop-zone');
    for (const type of ['dragenter', 'dragover', 'drop']) await zone.dispatchEvent(type, { dataTransfer });
    await parsed('smoke-drop');
    // The dataset takes the file name without its extension.
    for (const name of ['smoke-upload', 'smoke-drop']) {
      if ((await page.getByRole('button', { name: `Delete ${name}` }).count()) !== 1) problems.push(`upload journey: ${name} is not in the dataset list`);
    }

    // A file over the size limit is refused with a plain message, said once.
    const [bigChooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 5_000 }),
      page.getByRole('button', { name: /^Upload CSV/ }).click(),
    ]);
    await bigChooser.setFiles({ name: 'smoke-too-large.csv', mimeType: 'text/csv', buffer: Buffer.from(oversizedCsv(limitBytes)) });
    const tooLarge = /^That file is larger than the [\d.]+ MB upload limit\.$/;
    await page.waitForFunction(
      (source) => [...document.querySelectorAll('[role="status"]')].some((r) => new RegExp(source).test((r.textContent || '').trim())),
      tooLarge.source,
      { timeout: 15_000 },
    );
    problems.push(...(await announcedOnce(page, '/studio after a file over the size limit', tooLarge)));
    if ((await page.getByRole('button', { name: 'Delete smoke-too-large' }).count()) !== 0) {
      problems.push('upload journey: the file over the size limit was added anyway');
    }
    problems.push(...(await checkA11y(page, '/studio after a file over the size limit')));
  } catch (err) {
    const status = await page
      .locator('[role="status"]')
      .allTextContents()
      .catch(() => []);
    problems.push(
      `upload journey stopped: ${err instanceof Error ? err.message : String(err)} (status messages: ${JSON.stringify(status.map((t) => t.trim()).filter(Boolean))})`,
    );
  } finally {
    await context.close();
  }
}

/**
 * Retune profile, as a fresh account: finish the quiz, reopen it from the Studio and check the
 * saved answers are shown as chosen, change one and save, then check the change stuck. Last, a
 * forced save failure must announce the error and put focus back on the chosen answer.
 */
async function retuneJourney(browser, base, isLocalUrl, problems) {
  const context = await browser.newContext();
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (isLocalUrl(url)) return route.continue();
    problems.push(`blocked an outbound request (retune journey): ${url}`);
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', (err) => problems.push(`page error on ${page.url()} (retune journey): ${err.message}`));
  page.on('console', (msg) => {
    if (!isProblemMessage(msg.type(), msg.text())) return;
    // The forced save failure below makes the browser log one 500.
    if (/status of 500/.test(msg.text())) return;
    problems.push(`console ${msg.type()} on ${page.url()} (retune journey): ${msg.text()}`);
  });
  const answers = page.locator('[role="group"][aria-labelledby="quiz-question"] button');
  const pressedIndex = async () => {
    const states = await answers.evaluateAll((els) => els.map((el) => el.getAttribute('aria-pressed') === 'true'));
    return states.filter(Boolean).length === 1 ? states.indexOf(true) : -1;
  };
  const questionText = () => page.locator('#quiz-question').textContent();
  const nextQuestion = (before) =>
    page.waitForFunction((q) => document.querySelector('#quiz-question')?.textContent !== q, before, { timeout: 5_000 });
  const questionCount = async () => Number((await page.locator('#quiz-step').textContent())?.match(/of (\d+)/)?.[1] ?? 0);
  const openRetune = async () => {
    await page.goto(base + '/studio', { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: 'Retune profile' }).first().click();
    await page.waitForURL(/\/onboarding/, { timeout: 5_000 });
    await page.locator('#quiz-question').waitFor({ timeout: 5_000 });
    await page.waitForFunction(
      () => document.querySelectorAll('[role="group"][aria-labelledby="quiz-question"] button[aria-pressed="true"]').length === 1,
      null,
      { timeout: 5_000 },
    );
  };
  try {
    await page.goto(base + '/auth', { waitUntil: 'networkidle' });
    const createToggle = page.getByRole('button', { name: /create account|sign up|register/i }).first();
    if (await createToggle.count()) await createToggle.click();
    const nameField = page.locator('#auth-name');
    if (await nameField.count()) await nameField.fill('Retune Smoke');
    await page.locator('#auth-email').fill(`retune-${Date.now()}@example.com`);
    await page.locator('#auth-password').fill(`Retune-${crypto.randomBytes(8).toString('hex')}`);
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL(/\/(onboarding|studio)/, { timeout: 10_000 });

    // Finish the quiz the first time, always choosing the first answer.
    await page.goto(base + '/onboarding', { waitUntil: 'networkidle' });
    await page.locator('#quiz-question').waitFor({ timeout: 5_000 });
    const total = await questionCount();
    if (!total) throw new Error('could not read the number of quiz questions');
    for (let i = 0; i < total; i++) {
      const before = await questionText();
      await answers.nth(0).click();
      if (i < total - 1) await nextQuestion(before);
    }
    await page.waitForURL(/\/studio/, { timeout: 10_000 });

    // Retune: every saved answer shows as chosen, and the footer leads back to the Studio.
    await openRetune();
    problems.push(...(await checkA11y(page, '/onboarding when retuning')));
    if ((await page.getByRole('button', { name: 'Back to studio' }).count()) !== 1) problems.push('retune journey: the footer does not say Back to studio');
    if ((await page.getByRole('button', { name: 'Skip for now' }).count()) !== 0) problems.push('retune journey: Skip for now is still offered');
    for (let i = 0; i < total; i++) {
      const at = await pressedIndex();
      if (at !== 0) problems.push(`retune journey: question ${i + 1} does not show the saved answer as chosen`);
      const before = await questionText();
      // Change the first answer; keep the others.
      await answers.nth(i === 0 ? 1 : Math.max(at, 0)).click();
      if (i < total - 1) await nextQuestion(before);
    }
    await page.waitForURL(/\/studio/, { timeout: 10_000 });

    // The changed answer was saved.
    await openRetune();
    if ((await pressedIndex()) !== 1) problems.push('retune journey: the changed answer was not saved');

    // A failed save says so once and puts focus back on the chosen answer.
    const failure = 'Could not save your profile. Try again.';
    await page.route('**/api/profile', (route) =>
      route.request().method() === 'PUT'
        ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: failure }) })
        : route.fallback(),
    );
    for (let i = 0; i < total; i++) {
      const at = Math.max(await pressedIndex(), 0);
      const before = await questionText();
      await answers.nth(at).click();
      if (i < total - 1) await nextQuestion(before);
    }
    await page.getByRole('alert').filter({ hasText: failure }).waitFor({ timeout: 5_000 });
    if (!/\/onboarding/.test(page.url())) problems.push('retune journey: left the quiz although the save failed');
    const focusOnChosen = await page.evaluate(
      () => document.activeElement?.getAttribute('aria-pressed') === 'true' && !!document.activeElement.closest('[aria-labelledby="quiz-question"]'),
    );
    if (!focusOnChosen) problems.push(`retune journey: after the failed save focus is on ${await focused(page)}, not the chosen answer`);
    problems.push(...(await checkA11y(page, '/onboarding after a failed save')));
  } catch (err) {
    problems.push(`retune journey stopped: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    await context.close();
  }
}

/**
 * A Pro account turns live data on and off from the Studio: the switch is announced once,
 * simulated ticks for the dataset's number column arrive and change, and turning it off
 * clears the readout. Deleting the dataset in a second tab while live ends the stream with one
 * plain message. The account is promoted to Pro directly in the throwaway database,
 * so no payment provider is involved.
 */
async function liveJourney(browser, base, isLocalUrl, problems, dbPath) {
  const context = await browser.newContext();
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (isLocalUrl(url)) return route.continue();
    problems.push(`blocked an outbound request (live journey): ${url}`);
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', (err) => problems.push(`page error on ${page.url()} (live journey): ${err.message}`));
  page.on('console', (msg) => {
    if (isProblemMessage(msg.type(), msg.text())) problems.push(`console ${msg.type()} on ${page.url()} (live journey): ${msg.text()}`);
  });
  try {
    const email = `live-${Date.now()}@example.com`;
    await page.goto(base + '/auth', { waitUntil: 'networkidle' });
    const createToggle = page.getByRole('button', { name: /create account|sign up|register/i }).first();
    if (await createToggle.count()) await createToggle.click();
    const nameField = page.locator('#auth-name');
    if (await nameField.count()) await nameField.fill('Live Smoke');
    await page.locator('#auth-email').fill(email);
    await page.locator('#auth-password').fill(`Live-${crypto.randomBytes(8).toString('hex')}`);
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL(/\/(onboarding|studio)/, { timeout: 10_000 });

    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
    const db = new DatabaseSync(dbPath);
    try {
      const changed = db.prepare("UPDATE users SET tier = 'pro' WHERE email = ?").run(email).changes;
      if (changed !== 1) throw new Error('could not promote the live journey account to Pro');
    } finally {
      db.close();
    }

    await page.goto(base + '/studio', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Or paste data' }).click();
    await page.locator('#paste-panel textarea').fill(SMOKE_CSV);
    await page.getByRole('button', { name: 'Add pasted data' }).click();
    await page.locator('#paste-panel').waitFor({ state: 'detached', timeout: 10_000 });

    const goLive = page.getByRole('button', { name: /Go live$/ });
    await page.waitForFunction(
      () => [...document.querySelectorAll('button')].some((b) => /Go live$/.test(b.textContent?.trim() ?? '') && !b.disabled),
      null,
      { timeout: 10_000 },
    );
    if ((await goLive.textContent())?.includes('Pro only')) throw new Error('the Pro account still sees Go live as Pro only');
    await goLive.click();
    // Going live is announced once the connection is made, so wait for the first tick.
    const readout = page.locator('main .card').filter({ hasText: /sales: / });
    await readout.waitFor({ timeout: 5_000 });
    problems.push(...(await announcedOnce(page, '/studio after Go live', /^Live data on\.$/)));
    const valueOf = async () => (await readout.textContent())?.match(/sales: (-?[\d.]+)/)?.[1];
    const first = await valueOf();
    if (!first) problems.push('live journey: the live readout shows no value for the sales column');
    await page.waitForFunction(
      (before) => {
        const card = [...document.querySelectorAll('main .card')].find((el) => /sales: /.test(el.textContent ?? ''));
        return card && card.textContent?.match(/sales: (-?[\d.]+)/)?.[1] !== before;
      },
      first,
      { timeout: 5_000 },
    );
    const liveOn = page.getByRole('button', { name: /Live on$/ });
    if ((await liveOn.getAttribute('aria-pressed')) !== 'true') problems.push('live journey: the live switch is not marked as pressed while on');
    problems.push(...(await checkA11y(page, '/studio with live data on')));

    await liveOn.click();
    problems.push(...(await announcedOnce(page, '/studio after turning live data off', /^Live data off\.$/)));
    await readout.waitFor({ state: 'detached', timeout: 5_000 });
    if ((await goLive.getAttribute('aria-pressed')) !== 'false') problems.push('live journey: the live switch still looks pressed after turning it off');

    // Deleting the dataset in another tab while live data is on: the server notices on its next
    // tick, says why once, and the switch turns off.
    await goLive.click();
    await readout.waitFor({ timeout: 5_000 });
    const other = await context.newPage();
    other.on('pageerror', (err) => problems.push(`page error on ${other.url()} (live journey, second tab): ${err.message}`));
    other.on('console', (msg) => {
      if (isProblemMessage(msg.type(), msg.text())) problems.push(`console ${msg.type()} on ${other.url()} (live journey, second tab): ${msg.text()}`);
    });
    await other.goto(base + '/studio', { waitUntil: 'networkidle' });
    await other.locator('button[aria-label^="Delete "]').first().click();
    const confirm = other.getByRole('group', { name: /^Confirm delete / });
    await confirm.waitFor({ timeout: 5_000 });
    await confirm.getByRole('button', { name: 'Delete', exact: true }).click();
    await confirm.waitFor({ state: 'detached', timeout: 5_000 });
    await other.close();
    const deletedMessage = 'This dataset was deleted, so its live data stopped.';
    await page.waitForFunction(
      (text) => [...document.querySelectorAll('[role="status"],[role="alert"]')].some((el) => el.textContent?.trim() === text),
      deletedMessage,
      { timeout: 5_000 },
    );
    problems.push(...(await announcedOnce(page, '/studio after the dataset was deleted in another tab', /^This dataset was deleted, so its live data stopped\.$/)));
    await readout.waitFor({ state: 'detached', timeout: 5_000 });
    if ((await page.getByRole('button', { name: /Live on$/ }).count()) !== 0) problems.push('live journey: the live switch still says Live on after the dataset was deleted');
  } catch (err) {
    problems.push(`live journey stopped: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    await context.close();
  }
}

async function main() {
  if (!fs.existsSync(serverEntry) || !fs.existsSync(clientIndex)) {
    console.error('smoke: build output missing. Run npm run build first.');
    process.exit(2);
  }
  const { chromium, devices } = await loadPlaywright();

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

    // A failed sign in is announced once. Its own page, because the browser logs the expected 401.
    const signInPage = await context.newPage();
    signInPage.on('pageerror', (err) => problems.push(`page error on ${signInPage.url()}: ${err.message}`));
    await signInPage.goto(base + '/auth', { waitUntil: 'networkidle' });
    await signInPage.locator('#auth-email').fill(`nobody-${Date.now()}@example.com`);
    await signInPage.locator('#auth-password').fill('not-a-real-password');
    await signInPage.locator('form button[type="submit"]').click();
    await signInPage.locator('#auth-error').waitFor({ timeout: 5_000 });
    const authError = ((await signInPage.locator('#auth-error').textContent()) ?? '').trim();
    if (!authError) problems.push('/auth showed an empty sign in error');
    else problems.push(...(await announcedOnce(signInPage, '/auth after a failed sign in', new RegExp(`^${escapeRegExp(authError)}$`))));
    await signInPage.close();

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
    problems.push(...(await announcedOnce(page, '/account with a password mismatch', /^The new passwords do not match\.$/)));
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
    const pasteError = ((await page.locator('#paste-error').textContent()) ?? '').replace(/\s+/g, ' ').trim();
    problems.push(
      ...(await announcedOnce(page, '/studio with a paste error', new RegExp(`^${escapeRegExp(pasteError)}$`))),
    );
    await page.locator('#paste-panel textarea').fill(SMOKE_CSV);
    await page.getByRole('button', { name: 'Add pasted data' }).click();
    await page.getByText(/parsed: /).first().waitFor({ timeout: 10_000 });
    problems.push(...(await announcedOnce(page, '/studio after adding pasted data', /parsed: /)));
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
    await page.getByText(/^Point 1 of \d+/).first().waitFor({ timeout: 5_000 });
    problems.push(...(await announcedOnce(page, '/studio with a selected point', /^Point 1 of \d+/)));
    problems.push(...(await checkA11y(page, '/studio with a world and a selected point')));

    // Export image downloads a PNG and says so once; a Pro only control pressed by a free user explains itself once.
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 5_000 }),
      page.getByRole('button', { name: 'Export image' }).click(),
    ]);
    if (!/^aurorasense-.+\.png$/.test(download.suggestedFilename())) {
      problems.push(`Export image saved ${download.suggestedFilename()} instead of an aurorasense PNG`);
    }
    problems.push(...(await announcedOnce(page, '/studio after Export image', /^Image exported\.$/)));
    await page.getByRole('button', { name: /^Record video/ }).click();
    problems.push(
      ...(await announcedOnce(page, '/studio after Record video on the free plan', /^Video capture is a Pro feature\. Image export is free\.$/)),
    );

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

    // The same core journey with the keyboard only, as a fresh account.
    await keyboardJourney(browser, base, isLocalUrl, problems);

    // Real CSV and Excel files through the picker and drag and drop, then one over the size limit.
    await uploadJourney(browser, base, isLocalUrl, problems, Number(env.MAX_UPLOAD_BYTES) || 10 * 1024 * 1024);

    // Retune the profile: saved answers shown, a change saved, and a failed save handled.
    await retuneJourney(browser, base, isLocalUrl, problems);

    // A Pro account turns simulated live data on and off.
    await liveJourney(browser, base, isLocalUrl, problems, env.DATABASE_URL);

    // The core journey again at a phone size with touch.
    await phoneJourney(browser, devices, base, isLocalUrl, problems);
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
