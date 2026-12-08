// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect } from '@playwright/test';
import { test } from './fixtures/auth';

/**
 * Tablet layout check: the shell switches at 768px (FR-021, spec 004). The
 * library filters follow spec 014: a Filters panel below 1024px, a toolbar from
 * 1024px, and the sidebar from 1280px.
 */
test.describe('Tablet layout adapts by width, not device type (FR-021)', () => {
  const sidebar = 'aside:not(#mobile-sidebar)';

  test('landscape tablet (1024x768) shows the toolbar and hides mobile nav controls', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto('/', { waitUntil: 'networkidle' });

    await expect(page.locator('#library-filters-toolbar')).toBeVisible();
    await expect(page.locator(sidebar).first()).toBeHidden();
    await expect(page.locator('#filters-panel-toggle')).toBeHidden();
    await expect(page.locator('#reading-pane')).toBeVisible();
    await expect(page.locator('#mobile-menu-toggle')).toBeHidden();
    await expect(page.locator('#mobile-search-toggle')).toBeHidden();
  });

  test('exactly 768px width shows the desktop shell and the Filters panel', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/', { waitUntil: 'networkidle' });

    await expect(page.locator('#filters-panel-toggle')).toBeVisible();
    await expect(page.locator(sidebar).first()).toBeHidden();
    await expect(page.locator('#reading-pane')).toBeHidden();
    await expect(page.locator('#mobile-menu-toggle')).toBeHidden();
  });

  test('from 1280px the filters are in the sidebar', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'networkidle' });

    await expect(page.locator(sidebar).first()).toBeVisible();
    await expect(page.locator('#library-filters-toolbar')).toBeHidden();
  });

  test('narrower tablet portrait (767px) uses the mobile layout', async ({ page }) => {
    await page.setViewportSize({ width: 767, height: 1024 });
    await page.goto('/', { waitUntil: 'networkidle' });

    await expect(page.locator('#mobile-menu-toggle')).toBeVisible();

    const desktopSidebar = page.locator('aside:not(#mobile-sidebar)').first();
    await expect(desktopSidebar).toBeHidden();
  });

  test('no horizontal scroll at the tablet-landscape breakpoint', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto('/', { waitUntil: 'networkidle' });

    const hasHorizontalScroll = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });

    expect(hasHorizontalScroll).toBe(false);
  });
});
