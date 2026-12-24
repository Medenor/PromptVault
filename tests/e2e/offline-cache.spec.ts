// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, type Page } from '@playwright/test';
import { test } from './fixtures/auth';
import { openFirstPrompt } from './helpers/library';

// Playwright's WebKit driver has a known limitation combining Service Worker
// control with context.setOffline() + reload (surfaces as a WebKit-internal
// error even when the SW/cache setup is correct) — this suite runs on
// Chromium-based mobile projects only. Verified manually against real
// Safari/WebKit that the offline cache/indicator behavior works correctly.
test.skip(
  ({ browserName }) => browserName === 'webkit',
  'Playwright WebKit + SW + offline is flaky'
);

test.describe('Offline cache and indicator (FR-009, FR-010)', () => {
  test('cached prompts remain viewable offline with a visible offline indicator', async ({
    page,
    context,
  }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('.prompt-item').first()).toBeVisible();

    // A Service Worker only controls the *next* navigation after it activates —
    // not the load during which it was first registered, so none of this
    // first visit's own fetches (shell HTML, JS/CSS bundle) go through the
    // `fetch` handler. The SW's `install` step precaches the shell + its
    // linked static assets to cover this gap — wait for that precache to
    // finish (rather than reloading, which would mask a regression here) so a
    // single online visit is enough for offline mode to work.
    await page.waitForFunction(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg?.active) return false;
      return (await caches.match('/')) !== undefined;
    });

    // The prompt list fetched during that first visit predates the Service Worker taking
    // control, so it is not in the API cache yet. One online reload (now controlled) fills it.
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(async () => {
      for (const name of await caches.keys()) {
        if (!name.startsWith('promptvault-api-')) continue;
        const cache = await caches.open(name);
        if ((await cache.keys()).some((request) => request.url.includes('/api/prompts'))) {
          return true;
        }
      }
      return false;
    });

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });

    const offlineIndicator = page.locator('#offline-indicator');
    await expect(offlineIndicator).toBeVisible();

    await expect(page.locator('.prompt-item').first()).toBeVisible();

    await context.setOffline(false);
  });

  test('skills view offline with only a cached Library response shows the error state, not ordinary prompts', async ({
    page,
    context,
  }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('.prompt-item').first()).toBeVisible();
    await page.waitForFunction(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg?.active) return false;
      return (await caches.match('/skills')) !== undefined;
    });
    // One controlled reload caches the Library list; the Skills search is never requested online.
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(async () => {
      for (const name of await caches.keys()) {
        if (!name.startsWith('promptvault-api-')) continue;
        const cache = await caches.open(name);
        if ((await cache.keys()).some((request) => request.url.includes('/api/prompts?'))) {
          return true;
        }
      }
      return false;
    });

    await context.setOffline(true);
    await page.goto('/skills', { waitUntil: 'domcontentloaded' });

    await expect(page.locator('main#main-content')).toHaveAttribute('data-library-view', 'skills');
    await expect(page.locator('#prompts-error-state')).toBeVisible();
    await expect(page.locator('#prompts-list .prompt-item')).toHaveCount(0);

    await context.setOffline(false);
  });

  for (const view of ['favorites', 'shared', 'skills'] as const) {
    test(`the ${view} view reloads offline from the warmed shell`, async ({ page, context }) => {
      await page.goto(`/${view}`, { waitUntil: 'networkidle' });
      await expect(page.locator('main#main-content')).toHaveAttribute('data-library-view', view);

      // The install step warms every library view, so one online visit is enough.
      await page.waitForFunction(async (path) => {
        const reg = await navigator.serviceWorker.getRegistration();
        if (!reg?.active) return false;
        return (await caches.match(path)) !== undefined;
      }, `/${view}`);

      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });

      await expect(page.locator('#offline-indicator')).toBeVisible();
      await expect(page.locator('main#main-content')).toHaveAttribute('data-library-view', view);
      await expect(page.locator('#library-view-title')).toBeVisible();

      await context.setOffline(false);
    });
  }
});

// Spec 014 (R10): prompt addresses offline.
test.describe('Prompt addresses offline', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test('a visited prompt reloads from cache; an unvisited one says it is unavailable', async ({
    page,
    context,
  }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('.prompt-item').first()).toBeVisible();
    await page.waitForFunction(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg?.active) return false;
      return (await caches.match('/')) !== undefined;
    });
    // A controlled reload, so that list and prompt responses are cached.
    await page.reload({ waitUntil: 'networkidle' });
    await openFirstPrompt(page);
    const title = await page.locator('#reading-pane .pane-title').textContent();
    const address = new URL(page.url()).pathname;
    await page.waitForLoadState('networkidle');

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#offline-indicator')).toBeVisible();
    await expect(page.locator('#reading-pane .pane-title')).toHaveText(title!);
    expect(new URL(page.url()).pathname).toBe(address);

    await page.goto('/prompts/999999999', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#reading-pane')).toHaveAttribute(
      'data-pane-state',
      'offline-not-found'
    );
    await expect(page.locator('#offline-indicator')).toBeVisible();

    await context.setOffline(false);
  });
});

// #357: the list carries the text of short prompts only.
test.describe('Listed prompts offline', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test('a short prompt never opened is readable; a long one says it is unavailable', async ({
    page,
    context,
  }) => {
    const suffix = Date.now();
    await page.goto('/', { waitUntil: 'networkidle' });
    const create = async (title: string, prompt: string): Promise<number> => {
      const response = await page.request.post('/api/prompts', { multipart: { title, prompt } });
      expect(response.ok()).toBeTruthy();
      return ((await response.json()) as { prompt_id: number }).prompt_id;
    };
    const long = await create(`Offline long ${suffix}`, 'long text '.repeat(300));
    const short = await create(`Offline short ${suffix}`, `short text ${suffix}`);

    await page.waitForFunction(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg?.active) return false;
      return (await caches.match('/')) !== undefined;
    });
    // A controlled reload, so that the list response is cached.
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator(`#prompts-list [data-id="${long}"]`)).toBeVisible();

    await context.setOffline(true);
    await page.locator(`#prompts-list [data-id="${short}"] .row-link`).click();
    await expect(page.locator('#reading-pane')).toContainText(`short text ${suffix}`);

    await page.locator(`#prompts-list [data-id="${long}"] .row-link`).click();
    await expect(page.locator('#reading-pane')).toHaveAttribute(
      'data-pane-state',
      'offline-not-found'
    );

    await context.setOffline(false);
    await page.request.delete(`/api/prompts/${long}`);
    await page.request.delete(`/api/prompts/${short}`);
  });
});

// Spec 012 (T047): shell links to pages that need a connection (FR-018, FR-012).
test.describe('Online-only shell links offline and online (spec 012)', () => {
  // The Settings menu is a desktop control; the mobile projects would show the drawer instead.
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test('offline, Backups shows the unavailable notice and does not navigate; online, it is a normal link', async ({
    page,
    context,
  }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('.prompt-item').first()).toBeVisible();

    const settingsTrigger = page.locator('#settings-menu-btn');
    const backups = page.locator('#settings-menu a[href="/backup-management"]');
    await expect(backups).toHaveAttribute('data-requires-online', '');

    // Offline: the click is intercepted, the existing notice appears, the page stays where it is.
    await context.setOffline(true);
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
    await settingsTrigger.click();
    await backups.click();

    const notice = page.locator('.notification[data-notification-type="error"]');
    await expect(notice).toBeVisible();
    await expect(notice).toHaveAttribute('role', 'alert');
    await expect(notice).toContainText(/internet connection/i);
    await expect(page).toHaveURL(/\/$/);

    // Online again: the same link is a plain link that navigates.
    await context.setOffline(false);
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.locator('#settings-menu-btn').click();
    await expect(backups).toHaveAttribute('href', '/backup-management');
    await backups.click();
    await expect(page).toHaveURL(/\/backup-management$/);
  });

  test('online, a middle click on Backups opens it in a new tab and keeps the current page', async ({
    page,
    context,
  }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.locator('#settings-menu-btn').click();

    const [popup] = await Promise.all([
      context.waitForEvent('page'),
      page.locator('#settings-menu a[href="/backup-management"]').click({ button: 'middle' }),
    ]);
    await popup.waitForURL(/\/backup-management$/);
    await expect(page).toHaveURL(/\/$/);
    await popup.close();
  });
});
