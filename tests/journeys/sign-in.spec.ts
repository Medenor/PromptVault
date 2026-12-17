// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from '@playwright/test';
import { adminCredentials, login } from '../e2e/fixtures/auth';

test('sign in, sign out, and deny access to a protected route', async ({ page }) => {
  await login(page, adminCredentials);
  await expect(page).toHaveURL(/\/$/);
  await page.locator('#account-menu-btn').click();
  await page.locator('#logout-btn').click();
  await expect(page).toHaveURL(/\/auth\/login/);
  const response = await page.request.get('/api/auth/me');
  expect(response.status()).toBe(401);
  await page.goto('/admin/users');
  await expect(page).toHaveURL('/auth/login?next=%2Fadmin%2Fusers');
});
