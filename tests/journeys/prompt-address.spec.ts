// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { adminCredentials, test } from '../e2e/fixtures/auth';
import { createPrompt, openPrompt, paneTitle } from '../e2e/helpers/library';

test('a prompt has an address that survives sign-in and Back', async ({
  page,
  browser,
  baseURL,
}) => {
  const title = `Address ${randomUUID()}`;
  const id = await createPrompt(page, title, 'Reachable by its own address.');

  await page.goto('/');
  await openPrompt(page, title);
  await expect(page).toHaveURL(new RegExp(`/prompts/${id}$`));
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);

  const guestContext = await browser.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
  });
  try {
    const guest = await guestContext.newPage();
    await guest.goto(`/prompts/${id}`);
    await expect(guest).toHaveURL(/\/auth\/login\?next=/);
    await guest.locator('#username-or-email').fill(adminCredentials.username);
    await guest.locator('#password').fill(adminCredentials.password);
    await guest.locator('#login-form button[type="submit"]').click();
    await guest.waitForURL(`**/prompts/${id}`);
    await expect(paneTitle(guest)).toHaveText(title);
  } finally {
    await guestContext.close();
  }
});
