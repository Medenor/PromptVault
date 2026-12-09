// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test as setup, type BrowserContext } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { adminCredentials, adminStatePath, createRegularUser, login } from './auth';

// Saved states are reused throughout the nightly job, which can run for 75 minutes.
async function expectLongLivedAccessToken(context: BrowserContext) {
  const access = (await context.cookies()).find((cookie) => cookie.name === 'access_token');
  expect(access, 'Disposable auth state should contain an access token').toBeDefined();
  const payloadPart = access?.value.split('.')[1];
  expect(payloadPart, 'Access token should have a JWT payload').toBeTruthy();
  const payload = JSON.parse(Buffer.from(payloadPart!, 'base64url').toString());
  expect(payload.exp - payload.iat).toBeGreaterThanOrEqual(75 * 60);
}

setup('authenticate the disposable admin', async ({ page, browser, baseURL }) => {
  await login(page, adminCredentials);
  if (process.env.E2E_DISPOSABLE === '1') await expectLongLivedAccessToken(page.context());
  await mkdir(path.dirname(adminStatePath), { recursive: true });
  await page.context().storageState({ path: adminStatePath });

  // The legacy accessibility fixtures retain separate admin and user roles.
  // Only the disposable runner supplies this directory and credentials.
  const stateDir =
    process.env.E2E_DISPOSABLE === '1' ? process.env.ACCESSIBILITY_AUTH_STATE_DIR : undefined;
  if (stateDir) {
    const username = process.env.ACCESSIBILITY_USER_USERNAME;
    const password = process.env.ACCESSIBILITY_USER_PASSWORD;
    if (!username || !password)
      throw new Error('Disposable accessibility user credentials missing');
    await mkdir(stateDir, { recursive: true });
    await page.context().storageState({ path: path.join(stateDir, 'admin-state.json') });
    const user = await createRegularUser(page, { username, password });
    const context = await browser.newContext({ baseURL });
    try {
      const userPage = await context.newPage();
      await login(userPage, user);
      await expectLongLivedAccessToken(context);
      await context.storageState({ path: path.join(stateDir, 'user-state.json') });
    } finally {
      await context.close();
    }
  }
});
