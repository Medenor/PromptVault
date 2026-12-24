// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { test, adminStatePath } from './fixtures/auth';

/**
 * Mobile Filters panel (spec 012, T017): at 390 px the search field, the case
 * sensitivity toggle, the category and tag lists and "Clear all filters" live in
 * a collapsible panel at the top of the library body, not in the navigation drawer.
 */

test.use({ viewport: { width: 390, height: 844 } });

// Each worker seeds its own pair of uniquely named prompts: one with an own category and tag
// (the filter target) and one plain companion. Unique names keep the filter assertions exact
// whatever else is in the database, including what parallel workers seed for themselves; the
// companion guarantees an unfiltered list holds more than the target.
const SEED_PREFIX = 'zzfilters';
const STAMP = Date.now().toString(36);

interface Seed {
  token: string;
  title: string;
  category: string;
  tag: string;
  companionTitle: string;
}

/** The seed of one worker: every name carries the worker index next to the run stamp. */
function seedFor(workerIndex: number): Seed {
  const suffix = `${STAMP}w${workerIndex}x`;
  const token = `${SEED_PREFIX}${suffix}`;
  return {
    token,
    title: `${token} seeded prompt`,
    category: `ZzFilterCat${suffix}`,
    tag: `zzfiltertag${suffix}`,
    // Shares the prefix but not the token, so a search for the token finds one prompt only.
    companionTitle: `${SEED_PREFIX}${STAMP}w${workerIndex}y companion prompt`,
  };
}

let seededPromptIds: number[] = [];

async function seedPrompt(
  request: APIRequestContext,
  fields: { title: string; category: string; tags: string }
): Promise<number> {
  const response = await request.post('/api/prompts', {
    multipart: { ...fields, prompt: `Body for ${fields.title}` },
  });
  expect(response.ok()).toBe(true);
  return ((await response.json()) as { prompt_id: number }).prompt_id;
}

test.beforeAll(async ({ playwright, baseURL }, testInfo) => {
  const request = await playwright.request.newContext({ baseURL, storageState: adminStatePath });
  const seed = seedFor(testInfo.workerIndex);
  seededPromptIds = [
    await seedPrompt(request, { title: seed.title, category: seed.category, tags: seed.tag }),
    await seedPrompt(request, {
      title: seed.companionTitle,
      category: 'ZzFilterCompanion',
      tags: '',
    }),
  ];
  await request.dispose();
});

test.afterAll(async ({ playwright, baseURL }) => {
  const request = await playwright.request.newContext({ baseURL, storageState: adminStatePath });
  for (const id of seededPromptIds) await request.delete(`/api/prompts/${id}`);
  await request.dispose();
});

async function openLibrary(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('.prompt-item').first()).toBeVisible();
}

async function openFiltersPanel(page: Page): Promise<void> {
  const toggle = page.locator('#filters-panel-toggle');
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
    await toggle.click();
  }
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#filters-panel')).toBeVisible();
}

test.describe('Mobile Filters panel', () => {
  test('is collapsed by default and toggles with aria-expanded / aria-controls', async ({
    page,
  }) => {
    await openLibrary(page);

    const toggle = page.locator('#filters-panel-toggle');
    await expect(toggle).toBeVisible();
    await expect(toggle).toContainText('Filters');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toHaveAttribute('aria-controls', 'filters-panel');
    await expect(page.locator('#filters-panel')).toBeHidden();

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#filters-panel')).toBeVisible();
    await expect(page.locator('#search-input-mobile')).toBeVisible();
    await expect(page.locator('#case-sensitive-toggle-mobile')).toBeVisible();
    await expect(page.locator('#categories-list-mobile')).toBeVisible();
    await expect(page.locator('#tags-list-mobile')).toBeVisible();

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#filters-panel')).toBeHidden();
  });

  test('does not carry the Favorites and Shared with me checkboxes (FR-010)', async ({ page }) => {
    await openLibrary(page);
    await openFiltersPanel(page);

    await expect(page.locator('#favorites-filter-mobile')).toHaveCount(0);
    await expect(page.locator('#shared-with-me-filter-mobile')).toHaveCount(0);
  });

  test('is not shown on a desktop-width viewport', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await openLibrary(page);

    await expect(page.locator('#filters-panel-toggle')).toBeHidden();
    await expect(page.locator('#filters-panel')).toBeHidden();
  });

  test('search through the panel narrows the list and clears again', async ({ page }, testInfo) => {
    const seed = seedFor(testInfo.workerIndex);
    await openLibrary(page);

    await openFiltersPanel(page);
    const searchInput = page.locator('#search-input-mobile');

    // A term that matches nothing leads to the empty state.
    await searchInput.fill('zzz-no-such-prompt-zzz');
    await expect(page.locator('#search-empty-state')).toBeVisible();
    await expect(page.locator('.prompt-item')).toHaveCount(0);

    // The inline clear button resets just the search term and brings the list back.
    const clearBtn = page.locator('#search-input-mobile-clear');
    await expect(clearBtn).toBeVisible();
    await clearBtn.click();
    await expect(searchInput).toHaveValue('');
    // Back to the unfiltered list: more than the single filtered prompt is shown again.
    await expect.poll(() => page.locator('.prompt-item').count()).toBeGreaterThan(1);

    // The seeded token narrows the list to exactly the seeded prompt.
    await searchInput.fill(seed.token);
    await expect(page.locator('.prompt-item')).toHaveCount(1);
    await expect(page.locator('.prompt-item .row-title')).toContainText(seed.title);
  });

  test('a category filter chosen in the panel narrows the list, and Clear all filters restores it', async ({
    page,
  }, testInfo) => {
    const seed = seedFor(testInfo.workerIndex);
    await openLibrary(page);

    await openFiltersPanel(page);
    const categoryItem = page.locator(
      `#categories-list-mobile li[data-category="${seed.category}"]`
    );
    await expect(categoryItem).toBeVisible();

    await categoryItem.click();
    await expect(categoryItem).toHaveClass(/active/);
    await expect(page.locator(`#categories-list li[data-category="${seed.category}"]`)).toHaveClass(
      /active/
    );
    await expect(page.locator('.prompt-item')).toHaveCount(1);
    await expect(page.locator('.prompt-item .row-title')).toContainText(seed.title);

    // Clearing all filters returns to the unfiltered list.
    const clearAll = page.locator('#clear-all-filters-btn-mobile');
    await expect(clearAll).toBeVisible();
    await clearAll.click();
    await expect(page.locator('#categories-list-mobile li[data-category="all"]')).toHaveClass(
      /active/
    );
    // Back to the unfiltered list: more than the single filtered prompt is shown again.
    await expect.poll(() => page.locator('.prompt-item').count()).toBeGreaterThan(1);
  });

  test('a tag filter chosen in the panel narrows the list', async ({ page }, testInfo) => {
    const seed = seedFor(testInfo.workerIndex);
    await openLibrary(page);
    await openFiltersPanel(page);

    const tagItem = page.locator(`#tags-list-mobile li[data-tag="${seed.tag}"]`);
    await expect(tagItem).toBeVisible();
    await tagItem.click();

    await expect(tagItem).toHaveClass(/active/);
    await expect(page.locator('.prompt-item')).toHaveCount(1);
    await expect(page.locator('.prompt-item .row-title')).toContainText(seed.title);
  });

  test('the full-screen search overlay shows counts for matches and no matches', async ({
    page,
  }, testInfo) => {
    const seed = seedFor(testInfo.workerIndex);
    await openLibrary(page);

    const toggle = page.locator('#mobile-search-toggle');
    await expect(toggle).toHaveAttribute('aria-controls', 'mobile-search-overlay');
    await toggle.click();

    const overlay = page.locator('#mobile-search-overlay');
    const status = overlay.getByRole('status');
    const input = page.locator('#search-input-overlay');
    await input.fill(seed.token);
    await expect(status).toBeVisible();
    await expect(status).toHaveText('1 item');
    await expect(page.locator('#main-content')).toHaveAttribute('inert', '');

    await input.fill('zzz-no-such-prompt-zzz');
    await expect(status).toHaveText('0 items');
    await expect(page.locator('.prompt-item')).toHaveCount(0);

    await page.locator('#search-input-overlay-clear').click();
    await expect(status).toBeEmpty();
    await expect(input).toHaveValue('');

    await page.locator('#search-overlay-close').click();
    await expect(overlay).toBeHidden();
    await expect(page.locator('#main-content')).not.toHaveAttribute('inert', '');

    await toggle.click();
    await expect(overlay).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 844 });
    await expect(overlay).toBeHidden();
    await expect(page.locator('#main-content')).not.toHaveAttribute('inert', '');
  });
});
