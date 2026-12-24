// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Browser timings against a running benchmark server. Driven by browser.py:
//   node browser.mjs CONFIG.json   (prints one JSON document)

import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { chromium, devices } from '@playwright/test';

const config = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const TIMEOUT = 120_000;
const QUIET_MS = 500;

const PROFILES = {
  desktop: { context: { viewport: { width: 1440, height: 900 } } },
  mobile: {
    context: { ...devices['Pixel 7'] },
    cpuSlowdown: config.mobile.cpuSlowdown,
    network: config.mobile.network,
  },
};

const rows = (page) => page.locator('#prompts-list .row-link').first();
const row = (page, id) => page.locator(`#prompts-list [data-id="${id}"] .row-link`);
const now = (page) => page.evaluate(() => performance.now());
const historyTab = (page) => page.locator('[data-pane-focus="history-tab"]');

async function until(page, check, arg) {
  const handle = await page.waitForFunction(check, arg, { timeout: TIMEOUT });
  return handle.jsonValue();
}

async function openLibrary(page) {
  await page.goto('/', { timeout: TIMEOUT });
  await rows(page).waitFor({ timeout: TIMEOUT });
}

async function openSkill(page, id) {
  const start = await now(page);
  await row(page, id).click();
  const end = await until(page, () =>
    document.querySelector('.pane-skill .skill-instructions')?.textContent.trim()
      ? performance.now()
      : null
  );
  return end - start;
}

// From the click on the row until the clipboard holds SKILL.md, clicking Copy
// as soon as the button can be clicked.
async function copySkill(page, id) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(() => {
    delete window.__benchCopiedAt;
    if (window.__benchClipboard) return;
    window.__benchClipboard = true;
    for (const name of ['write', 'writeText']) {
      const real = navigator.clipboard[name].bind(navigator.clipboard);
      navigator.clipboard[name] = async (value) => {
        await real(value);
        window.__benchCopiedAt = performance.now();
      };
    }
  });
  const start = await now(page);
  await row(page, id).click();
  await page.locator('.pane-skill .skill-copy-btn').click({ timeout: TIMEOUT });
  const end = await until(page, () => window.__benchCopiedAt ?? null);
  return end - start;
}

// prepare() brings the page to the start of the step; act() returns the
// milliseconds from the user action (or navigation start) to the usable result.
const FLOWS = {
  library: {
    prepare: async () => {},
    act: async (page) => {
      await page.goto('/', { timeout: TIMEOUT });
      return until(page, () =>
        document.querySelector('#prompts-list .row-link') ? performance.now() : null
      );
    },
  },
  search: {
    prepare: openLibrary,
    act: async (page, profile) => {
      const mobile = profile === 'mobile';
      if (mobile) await page.locator('#mobile-search-toggle').click();
      const input = page.locator(mobile ? '#search-input-overlay' : '#search-input');
      await input.waitFor();
      // Desktop and mobile end at the same point: this query's response has
      // arrived and the library list (behind any overlay) has new rows.
      await page.evaluate(() => {
        for (const item of document.querySelectorAll('#prompts-list .row-link')) {
          item.dataset.benchStale = '1';
        }
      });
      const answered = page.waitForResponse(
        (response) => {
          const url = new URL(response.url());
          return (
            url.pathname === '/api/prompts/search' &&
            url.searchParams.get('search') === config.searchTerm
          );
        },
        { timeout: TIMEOUT }
      );
      const start = await now(page);
      await input.fill(config.searchTerm);
      await answered;
      const end = await until(page, () =>
        document.querySelector('#prompts-list .row-link:not([data-bench-stale])')
          ? performance.now()
          : null
      );
      return end - start;
    },
  },
  // A tag filter picked while the next page of the library is still on its way.
  // Both clicks happen in one task, so that page cannot have arrived in between.
  filters_ready: {
    prepare: openLibrary,
    act: async (page, profile) => {
      const list = profile === 'mobile' ? '#tags-list-mobile' : '#tags-list';
      const tag = `${list} li[data-tag]:not([data-tag="all"])`;
      await page.locator(tag).first().waitFor({ state: 'attached', timeout: TIMEOUT });
      const nextPage = page.waitForRequest(
        (request) => new URL(request.url()).searchParams.get('page') === '2',
        { timeout: TIMEOUT }
      );
      const start = await page.evaluate((selector) => {
        for (const item of document.querySelectorAll('#prompts-list .row-link')) {
          item.dataset.benchStale = '1';
        }
        const started = performance.now();
        document.getElementById('load-more-btn').click();
        document.querySelector(selector).click();
        return started;
      }, tag);
      await nextPage;
      const end = await until(page, () =>
        document.querySelector('#prompts-list .row-link:not([data-bench-stale])')
          ? performance.now()
          : null
      );
      return end - start;
    },
  },
  history: {
    prepare: async (page) => {
      await openLibrary(page);
      await row(page, config.longPrompt).click();
      await historyTab(page).waitFor({ timeout: TIMEOUT });
    },
    act: async (page) => {
      const start = await now(page);
      await historyTab(page).click();
      const end = await until(page, () =>
        document.querySelector('.version-item') ? performance.now() : null
      );
      return end - start;
    },
  },
  skill: {
    prepare: openLibrary,
    act: (page) => openSkill(page, config.largeSkill),
  },
  skill_long: {
    prepare: openLibrary,
    act: (page) => openSkill(page, config.longSkill),
  },
  skill_copy: {
    prepare: openLibrary,
    act: (page) => copySkill(page, config.largeSkill),
  },
  skill_long_copy: {
    prepare: openLibrary,
    act: (page) => copySkill(page, config.longSkill),
  },
};

// CDP network emulation does not reach requests made by a service worker, so
// the throttled mobile profile blocks it in both modes. Cold runs block it too.
async function newContext(browser, profile, state, mode) {
  const settings = PROFILES[profile];
  const context = await browser.newContext({
    ...settings.context,
    serviceWorkers: mode === 'repeat' && !settings.network ? 'allow' : 'block',
    baseURL: config.baseUrl,
    locale: 'en-US',
    storageState: state,
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  if (settings.cpuSlowdown) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: settings.cpuSlowdown });
  }
  if (settings.network) {
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: settings.network.latencyMs,
      downloadThroughput: (settings.network.downloadKbps * 1000) / 8,
      uploadThroughput: (settings.network.uploadKbps * 1000) / 8,
    });
  }
  return { context, page };
}

async function serverTotals(request) {
  return (await request.get('/__bench__/stats')).json();
}

async function sample(page, flow, profile, request) {
  await FLOWS[flow].prepare(page);
  await page.waitForLoadState('networkidle', { timeout: TIMEOUT });
  const before = await serverTotals(request);
  const ms = await FLOWS[flow].act(page, profile);
  await page.waitForLoadState('networkidle', { timeout: TIMEOUT });
  await page.waitForTimeout(QUIET_MS);
  const after = await serverTotals(request);
  return {
    ms,
    bytes: after.response_bytes - before.response_bytes,
    requests: after.requests - before.requests,
    queries: after.queries - before.queries,
  };
}

async function measure(browser, state, request, flow, profile, mode) {
  const samples = [];
  if (mode === 'cold') {
    for (let index = 0; index < config.samples; index += 1) {
      const { context, page } = await newContext(browser, profile, state, mode);
      samples.push(await sample(page, flow, profile, request));
      await context.close();
    }
    return samples;
  }
  const { context, page } = await newContext(browser, profile, state, mode);
  // One unmeasured pass fills the HTTP cache (and, unthrottled, installs the
  // service worker).
  await sample(page, flow, profile, request);
  if (!PROFILES[profile].network) {
    await page.evaluate(() => navigator.serviceWorker?.ready.then(() => true));
  }
  await page.waitForTimeout(QUIET_MS);
  for (let index = 0; index < config.samples; index += 1) {
    await page.goto('about:blank');
    samples.push(await sample(page, flow, profile, request));
  }
  await context.close();
  return samples;
}

const browser = await chromium.launch();
try {
  const login = await browser.newContext({ baseURL: config.baseUrl });
  const response = await login.request.post('/api/auth/login', {
    data: { username_or_email: config.username, password: config.password },
  });
  if (!response.ok()) throw new Error(`Login failed: ${response.status()}`);
  const state = await login.storageState();
  const results = [];
  for (const { flow, profile, mode } of config.cells) {
    process.stderr.write(`browser ${flow} ${profile} ${mode}\n`);
    const load1Before = loadavg()[0];
    const samples = await measure(browser, state, login.request, flow, profile, mode);
    results.push({ flow, profile, mode, samples, load1Before, load1After: loadavg()[0] });
  }
  process.stdout.write(JSON.stringify({ browser: browser.version(), results }));
} finally {
  await browser.close();
}
