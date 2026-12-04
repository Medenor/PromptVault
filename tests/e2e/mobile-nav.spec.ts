// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { test, expect } from '@playwright/test';

test.describe('Mobile navigation drawer', () => {
  test('hamburger opens the unified drawer with the shell navigation', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });

    const toggle = page.locator('#mobile-menu-toggle');
    await expect(toggle).toBeVisible();
    await toggle.click();

    const drawer = page.locator('#mobile-sidebar');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('link', { name: 'Library' })).toBeVisible();
    await expect(drawer.getByRole('link', { name: 'Skills' })).toBeVisible();
    await expect(drawer.getByRole('link', { name: 'Import/Export' })).toBeVisible();
    expect(await toggle.getAttribute('aria-expanded')).toBe('true');
    // The shell drawer is the only #mobile-sidebar on the page.
    await expect(page.locator('#mobile-sidebar')).toHaveCount(1);
  });

  test('outside-tap closes the drawer', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.locator('#mobile-menu-toggle').click();

    const drawer = page.locator('#mobile-sidebar');
    await expect(drawer).toBeVisible();
    await expect(drawer).not.toHaveAttribute('inert', '');

    await page.locator('#sidebar-backdrop').click({ position: { x: 300, y: 400 } });

    await expect(drawer).toHaveAttribute('inert', '');
  });

  test('Escape key closes the drawer', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.locator('#mobile-menu-toggle').click();

    const drawer = page.locator('#mobile-sidebar');
    await expect(drawer).toBeVisible();
    await expect(drawer).not.toHaveAttribute('inert', '');

    await page.keyboard.press('Escape');

    await expect(drawer).toHaveAttribute('inert', '');
  });

  test('close button closes the drawer', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.locator('#mobile-menu-toggle').click();

    const drawer = page.locator('#mobile-sidebar');
    await expect(drawer).toBeVisible();
    await expect(drawer).not.toHaveAttribute('inert', '');

    await page.locator('#sidebar-close').click();

    await expect(drawer).toHaveAttribute('inert', '');
  });

  for (const width of [320, 375, 425, 768]) {
    test(`no horizontal scroll on main content at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/', { waitUntil: 'networkidle' });

      const hasHorizontalScroll = await page.evaluate(() => {
        return document.documentElement.scrollWidth > document.documentElement.clientWidth;
      });

      expect(hasHorizontalScroll).toBe(false);
    });
  }
});
