// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { test as setup } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { adminCredentials, adminStatePath, createRegularUser, login } from './auth';

setup('authenticate the disposable admin', async ({ page, browser, baseURL }) => {
  await login(page, adminCredentials);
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
      await context.storageState({ path: path.join(stateDir, 'user-state.json') });
    } finally {
      await context.close();
    }
  }
});
