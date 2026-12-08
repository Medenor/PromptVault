// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { test as base, expect, type Page } from '@playwright/test';

export const adminStatePath = process.env.E2E_AUTH_STATE_PATH ?? 'test-results/.auth/admin.json';
export const adminCredentials = {
  username: process.env.TEST_ADMIN_USERNAME ?? 'test_admin_ui',
  password: process.env.TEST_ADMIN_PASSWORD ?? 'TestAdmin@Pass123456',
};

export interface Credentials {
  username: string;
  password: string;
}

/** A clean context can use this to exercise login as a specific user. */
export async function login(page: Page, credentials: Credentials): Promise<void> {
  await page.goto('/auth/login', { waitUntil: 'networkidle' });
  await page.locator('#username-or-email').fill(credentials.username);
  await page.locator('#password').fill(credentials.password);
  const [response] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/auth/login') && response.request().method() === 'POST'
    ),
    page.locator('#login-form button[type="submit"]').click(),
  ]);
  expect(response.ok(), `Login returned ${response.status()}`).toBeTruthy();
  await page.waitForURL((url) => !url.pathname.startsWith('/auth/'));
}

/** Create a distinct non-admin user with known credentials using an admin page. */
export async function createRegularUser(
  page: Page,
  credentials: Credentials = {
    username: `e2e_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
    password: 'E2e-User-Password123!',
  },
  role: 'viewer' | 'editor' = 'editor'
): Promise<Credentials & { id: string }> {
  const { username, password } = credentials;
  const response = await page.request.post('/api/admin/users', {
    data: {
      username,
      email: `${username}@example.com`,
      password,
      confirm_password: password,
      role,
      email_verified: true,
    },
  });
  expect(response.status(), `Creating user failed: ${await response.text()}`).toBe(201);
  const user = (await response.json()) as { id: string };
  return { id: user.id, username, password };
}

/** Authenticated by default; import Playwright's base test for guest journeys. */
export const test = base.extend<{ authenticatedPage: Page }>({
  storageState: async ({}, use) => {
    await use(adminStatePath);
  },
  authenticatedPage: async ({ page }, use) => {
    await use(page);
  },
});
