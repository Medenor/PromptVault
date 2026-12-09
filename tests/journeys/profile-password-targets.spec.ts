// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect } from '@playwright/test';
import { test } from '../e2e/fixtures/auth';

test('profile password visibility controls remain usable on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto('/auth/profile', { waitUntil: 'networkidle' });
  for (const field of ['current-password', 'new-password', 'confirm-new-password']) {
    const input = page.locator(`#${field}`);
    const toggle = page.locator(`#toggle-${field}`);
    const box = await toggle.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(
      await input.evaluate((el) => parseFloat(getComputedStyle(el).paddingRight))
    ).toBeGreaterThanOrEqual(box!.width);
    await expect(input).toHaveAttribute('type', 'password');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();
    await expect(input).toHaveAttribute('type', 'text');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await toggle.press('Enter');
    await expect(input).toHaveAttribute('type', 'password');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.press('Space');
    await expect(input).toHaveAttribute('type', 'text');
  }
});
