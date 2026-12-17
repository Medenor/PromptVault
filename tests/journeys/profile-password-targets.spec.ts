// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect } from '@playwright/test';
import { createRegularUser, login, test } from '../e2e/fixtures/auth';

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

test('changing a password signs out other sessions', async ({ browser, page }) => {
  const user = await createRegularUser(page);
  const primary = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const secondary = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const currentPage = await primary.newPage();
    await login(currentPage, user);
    await login(await secondary.newPage(), user);
    expect((await secondary.request.get('/api/auth/me')).status()).toBe(200);

    await currentPage.goto('/auth/profile');
    const form = currentPage.locator('#change-password-form');
    await form.locator('#current-password').fill(user.password);
    await form.locator('#new-password').fill('E2e-Changed-Password123!');
    await form.locator('#confirm-new-password').fill('E2e-Changed-Password123!');
    const [response] = await Promise.all([
      currentPage.waitForResponse('**/api/auth/change-password'),
      form.locator('button[type="submit"]').click(),
    ]);
    expect(response.ok()).toBeTruthy();
    expect((await primary.request.get('/api/auth/me')).status()).toBe(200);
    expect((await secondary.request.get('/api/auth/me')).status()).toBe(401);
  } finally {
    await Promise.all([primary.close(), secondary.close()]);
  }
});
