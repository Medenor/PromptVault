// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { test, expect } from '@playwright/test';
import { ensureSignedIn } from './helpers/sign-in';

const MIN_TOUCH_TARGET = 44;

test.describe('Mobile touch target sizing (SC-002)', () => {
  test.beforeEach(async ({ page }) => {
    await ensureSignedIn(page);
  });

  test('header hamburger, search and New triggers are >= 44x44px', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });

    for (const selector of ['#mobile-menu-toggle', '#mobile-search-toggle', '#new-menu-btn']) {
      const box = await page.locator(selector).boundingBox();
      expect(box, `${selector} should have a bounding box`).not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
      expect(box!.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    }
  });

  test('drawer close button is >= 44x44px', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.locator('#mobile-menu-toggle').click();

    const box = await page.locator('#sidebar-close').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(box!.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  });

  test('drawer navigation links meet the minimum height', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.locator('#mobile-menu-toggle').click();

    const drawer = page.locator('#mobile-sidebar');
    for (const label of ['Library', 'Skills', 'Import/Export', 'Backups']) {
      const box = await drawer.getByRole('link', { name: label }).boundingBox();
      expect(box, `${label} should have a bounding box`).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    }
  });

  test('compact bar controls are >= 44px high on pages outside the library', async ({ page }) => {
    await page.goto('/manage-tags', { waitUntil: 'networkidle' });

    for (const selector of ['#mobile-menu-toggle', '#new-menu-btn']) {
      const box = await page.locator(selector).boundingBox();
      expect(box, `${selector} should have a bounding box`).not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
      expect(box!.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    }
  });

  test('every drawer row, language button and Log out meet the minimum size', async ({ page }) => {
    for (const path of ['/', '/admin/sessions']) {
      await page.goto(path, { waitUntil: 'networkidle' });
      await page.locator('#mobile-menu-toggle').click();
      await expect(page.locator('#mobile-sidebar')).toBeVisible();

      const sizes = await page.evaluate(() =>
        Array.from(
          document.querySelectorAll<HTMLElement>('#mobile-sidebar a, #mobile-sidebar button')
        ).map((el) => {
          const rect = el.getBoundingClientRect();
          return {
            name: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30),
            width: rect.width,
            height: rect.height,
          };
        })
      );
      for (const size of sizes) {
        expect(size.height, `${path}: ${size.name} height`).toBeGreaterThanOrEqual(
          MIN_TOUCH_TARGET
        );
        expect(size.width, `${path}: ${size.name} width`).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
      }
    }
  });

  test('Filters panel toggle and Clear All Filters are >= 44px high', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });

    const toggle = page.locator('#filters-panel-toggle');
    const toggleBox = await toggle.boundingBox();
    expect(toggleBox).not.toBeNull();
    expect(toggleBox!.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);

    await toggle.click();
    await page.locator('#categories-list-mobile li:not([data-category="all"])').first().click();
    await expect(page.locator('#clear-all-filters-btn-mobile')).toBeVisible();
    const clearBox = await page.locator('#clear-all-filters-btn-mobile').boundingBox();
    expect(clearBox).not.toBeNull();
    expect(clearBox!.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  });

  test('prompt card action buttons meet the minimum height', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });

    // Skill cards have a different action row, so use the first prompt card.
    const firstCard = page
      .locator('.prompt-item')
      .filter({ has: page.locator('.card-menu-btn') })
      .first();
    await expect(firstCard).toBeVisible();

    await firstCard.locator('.card-menu-btn').click();
    for (const selector of [
      '.card-menu-btn',
      '.history-btn',
      '.copy-btn',
      '.edit-btn',
      '.delete-btn',
    ]) {
      const box = await firstCard.locator(selector).first().boundingBox();
      expect(box, `${selector} should have a bounding box`).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    }
  });

  test('favorite button is >= 44x44px', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });

    const firstCard = page.locator('.prompt-item').first();
    await expect(firstCard).toBeVisible();

    const box = await firstCard.locator('.favorite-btn').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(box!.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  });
});
