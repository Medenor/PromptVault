// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { test, expect, type Page } from '@playwright/test';

/**
 * Library views (spec 012, US2): Library, Favorites, Shared with me and Skills
 * are four addresses of the same page. Each one loads directly, survives a
 * reload, opens in a new tab and takes part in browser history, and search runs
 * inside the current view (FR-007, FR-008, FR-009).
 *
 * Needs a running dev server with a test admin (see scripts/init_test_admin.py).
 * Runs at a desktop width so the primary navigation and the sidebar search show.
 */

test.use({ viewport: { width: 1280, height: 800 } });
test.describe.configure({ mode: 'serial' });

const TEST_ADMIN_USERNAME = process.env.TEST_ADMIN_USERNAME ?? 'test_admin_ui';
const TEST_ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD ?? 'TestAdmin@Pass123456';

interface ViewCase {
  view: 'library' | 'favorites' | 'shared' | 'skills';
  path: string;
  title: string;
  link: string;
}

const VIEWS: readonly ViewCase[] = [
  { view: 'library', path: '/', title: 'Library', link: 'Library' },
  { view: 'favorites', path: '/favorites', title: 'Favorites', link: 'Favorites' },
  { view: 'shared', path: '/shared', title: 'Shared with me', link: 'Shared with me' },
  { view: 'skills', path: '/skills', title: 'Skills', link: 'Skills' },
];

// Two uniquely named prompts share one search token: one is a favorite, one is not.
// The token keeps every assertion exact whatever else the database holds.
const STAMP = Date.now().toString(36);
const TOKEN = `zzviews${STAMP}`;
const FAVORITE_TITLE = `${TOKEN} starred alpha`;
const PLAIN_WORD = `zzplain${STAMP}`;
const PLAIN_TITLE = `${TOKEN} ${PLAIN_WORD} beta`;

const seededIds: number[] = [];

async function login(page: Page): Promise<void> {
  await page.goto('/auth/login', { waitUntil: 'networkidle' });
  await page.locator('#username-or-email').fill(TEST_ADMIN_USERNAME);
  await page.locator('#password').fill(TEST_ADMIN_PASSWORD);
  await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/auth/login') && response.request().method() === 'POST'
    ),
    page.locator('#login-form button[type="submit"]').click(),
  ]);
  await page.waitForURL((url) => !url.pathname.startsWith('/auth/'));
}

async function createPrompt(page: Page, title: string): Promise<number> {
  const response = await page.request.post('/api/prompts', {
    multipart: { title, prompt: `Body for ${title}`, category: `ZzViews${STAMP}`, tags: TOKEN },
  });
  expect(response.ok()).toBe(true);
  return ((await response.json()) as { prompt_id: number }).prompt_id;
}

/** The page shows the given view: data attribute, heading, document title and current link. */
async function expectView(page: Page, current: ViewCase): Promise<void> {
  await expect(page.locator('main#main-content')).toHaveAttribute(
    'data-library-view',
    current.view
  );
  await expect(page.locator('#library-view-title')).toHaveText(current.title);
  await expect(page).toHaveTitle(new RegExp(`${current.title}$`));
  await expect(page.locator('nav[aria-label="Primary"] a[aria-current="page"]')).toHaveText(
    current.link
  );
  expect(new URL(page.url()).pathname).toBe(current.path);
}

async function searchFor(page: Page, term: string): Promise<void> {
  await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/prompts/search') &&
        new URL(response.url()).searchParams.get('search') === term
    ),
    page.locator('#search-input').fill(term),
  ]);
}

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page);
  const favoriteId = await createPrompt(page, FAVORITE_TITLE);
  const plainId = await createPrompt(page, PLAIN_TITLE);
  seededIds.push(favoriteId, plainId);
  const toggled = await page.request.put(`/api/prompts/${favoriteId}/favorite`);
  expect(toggled.ok()).toBe(true);
  await context.close();
});

test.afterAll(async ({ browser }) => {
  if (seededIds.length === 0) return;
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page);
  for (const id of seededIds) {
    await page.request.delete(`/api/prompts/${id}`);
  }
  await context.close();
});

test.beforeEach(async ({ page }) => {
  await login(page);
});

test.describe('Library views are addressable', () => {
  for (const current of VIEWS) {
    test(`${current.view} loads at ${current.path} and survives a reload`, async ({ page }) => {
      await page.goto(current.path, { waitUntil: 'networkidle' });
      await expectView(page, current);

      await page.reload({ waitUntil: 'networkidle' });
      await expectView(page, current);
    });

    test(`${current.view} opens in a new tab at ${current.path}`, async ({ page, context }) => {
      await page.goto('/', { waitUntil: 'networkidle' });

      const newTab = await context.newPage();
      await newTab.goto(current.path, { waitUntil: 'networkidle' });
      await expectView(newTab, current);
      await newTab.close();
    });
  }

  test('a navigation link opens its view in a new tab', async ({ page, context }) => {
    await page.goto('/', { waitUntil: 'networkidle' });

    const favorites = page.locator('nav[aria-label="Primary"] a[href="/favorites"]');
    await expect(favorites).toHaveAttribute('href', '/favorites');
    const [newTab] = await Promise.all([
      context.waitForEvent('page'),
      favorites.click({ modifiers: ['ControlOrMeta'] }),
    ]);
    await newTab.waitForLoadState('networkidle');
    await expectView(newTab, VIEWS[1]);
    await newTab.close();
  });
});

test.describe('Browser history moves between views', () => {
  test('back and forward return to each visited view', async ({ page }) => {
    const [library, favorites, , skills] = VIEWS;
    const nav = page.locator('nav[aria-label="Primary"]');

    await page.goto('/', { waitUntil: 'networkidle' });
    await expectView(page, library);

    await nav.getByRole('link', { name: favorites.link }).click();
    await page.waitForURL('**/favorites');
    await expectView(page, favorites);

    await nav.getByRole('link', { name: skills.link }).click();
    await page.waitForURL('**/skills');
    await expectView(page, skills);

    await page.goBack();
    await page.waitForURL('**/favorites');
    await expectView(page, favorites);

    await page.goBack();
    await page.waitForURL((url) => url.pathname === '/');
    await expectView(page, library);

    await page.goForward();
    await page.waitForURL('**/favorites');
    await expectView(page, favorites);

    await page.goForward();
    await page.waitForURL('**/skills');
    await expectView(page, skills);
  });
});

test.describe('Search stays inside the current view', () => {
  test('the Library shows favorite and ordinary prompts for the same search', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await searchFor(page, TOKEN);

    await expect(page.locator('.prompt-item', { hasText: FAVORITE_TITLE })).toBeVisible();
    await expect(page.locator('.prompt-item', { hasText: PLAIN_TITLE })).toBeVisible();

    // The word that finds nothing inside Favorites does find the prompt in the Library.
    await searchFor(page, PLAIN_WORD);
    await expect(page.locator('.prompt-item', { hasText: PLAIN_TITLE })).toBeVisible();
    await expect(page.locator('.prompt-item', { hasText: FAVORITE_TITLE })).toHaveCount(0);
  });

  test('searching within Favorites only returns favorites', async ({ page }) => {
    await page.goto('/favorites', { waitUntil: 'networkidle' });
    await expect(page.locator('.prompt-item', { hasText: FAVORITE_TITLE })).toBeVisible();
    await expect(page.locator('.prompt-item', { hasText: PLAIN_TITLE })).toHaveCount(0);

    // The token matches both prompts, but only the favorite belongs to this view.
    await searchFor(page, TOKEN);
    await expect(page.locator('.prompt-item', { hasText: FAVORITE_TITLE })).toBeVisible();
    await expect(page.locator('.prompt-item', { hasText: PLAIN_TITLE })).toHaveCount(0);

    // A word only the ordinary prompt contains finds nothing inside Favorites.
    await searchFor(page, PLAIN_WORD);
    await expect(page.locator('.prompt-item', { hasText: PLAIN_TITLE })).toHaveCount(0);
    await expect(page.locator('#search-empty-state')).toBeVisible();

    // The address and the view stay the same while searching.
    await expectView(page, VIEWS[1]);
  });

  test('the results line does not list the view itself as a filter', async ({ page }) => {
    await page.goto('/favorites', { waitUntil: 'networkidle' });
    await expect(page.locator('.prompt-item', { hasText: FAVORITE_TITLE })).toBeVisible();

    const info = page.locator('#search-results-info');
    await expect(info).toBeVisible();
    await expect(info).not.toContainText(/filtered by/i);
    await expect(info).not.toContainText(/favorites/i);

    await searchFor(page, TOKEN);
    await expect(info).toContainText(TOKEN);
    await expect(info).not.toContainText(/favorites/i);
  });
});
