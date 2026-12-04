// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import type { Page } from '@playwright/test';

const TEST_ADMIN_USERNAME = process.env.TEST_ADMIN_USERNAME ?? 'test_admin_ui';
const TEST_ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD ?? 'TestAdmin@Pass123456';

/**
 * Make sure the page is signed in. When authentication is disabled the app
 * serves the library directly and nothing happens; when it is enabled the
 * test admin (see scripts/init_test_admin.py) signs in through the form and
 * the session cookie stays in the page's context for the rest of the test.
 */
export async function ensureSignedIn(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'networkidle' });
  if (!new URL(page.url()).pathname.startsWith('/auth/login')) return;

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

/** Every signed-in page type of the app shell: the four library views, the settings pages and the admin pages. */
export const SHELL_PAGES: readonly string[] = [
  '/',
  '/favorites',
  '/shared',
  '/skills',
  '/manage-categories',
  '/manage-tags',
  '/import-export',
  '/backup-management',
  '/auth/profile',
  '/admin/users',
  '/admin/sessions',
];
