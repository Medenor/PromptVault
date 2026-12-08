// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { createRegularUser, login, test } from '../e2e/fixtures/auth';
import { openPaneMenu, openPrompt, pane } from '../e2e/helpers/library';

test('copies a prompt with its version label, also after the token goes stale', async ({
  page,
  browser,
  baseURL,
}) => {
  // A user of its own: refreshing rotates tokens, which would break the shared admin state.
  const user = await createRegularUser(page);
  const context = await browser.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  let promptId: number | undefined;
  try {
    const userPage = await context.newPage();
    await login(userPage, user);

    const title = `Copy ${randomUUID()}`;
    await userPage.locator('#new-menu-btn').click();
    await userPage.locator('#new-prompt-btn').click();
    await userPage.locator('#prompt-title').fill(title);
    await userPage.locator('#prompt-content').fill('List three constellations.');
    await userPage.locator('#prompt-form').getByText('Advanced', { exact: true }).click();
    await userPage.locator('#semantic-version').fill('1.2.0');
    const [created] = await Promise.all([
      userPage.waitForResponse(
        (r) => r.url().endsWith('/api/prompts') && r.request().method() === 'POST'
      ),
      userPage.locator('#prompt-form').getByRole('button', { name: 'Save', exact: true }).click(),
    ]);
    promptId = ((await created.json()) as { prompt_id: number }).prompt_id;

    await openPrompt(userPage, title);
    // The row is not clicked again: that would renew the session before the copy does.
    const copy = async () => {
      await userPage.evaluate(() => navigator.clipboard.writeText(''));
      await openPaneMenu(userPage);
      await Promise.all([
        userPage.waitForResponse(
          (r) => r.url().endsWith('/copy-with-version') && r.status() === 200
        ),
        // The pane re-reads the prompt after a copy; let that finish too.
        userPage.waitForResponse(
          (r) => r.url().endsWith(`/api/prompts/${promptId}`) && r.status() === 200
        ),
        pane(userPage).locator('.copy-with-version-btn').click(),
      ]);
      await expect
        .poll(() => userPage.evaluate(() => navigator.clipboard.readText()))
        .toContain('prompt-version: 1.2.0');
    };

    await copy();

    const cookie = (await context.cookies()).find((c) => c.name === 'access_token');
    expect(cookie).toBeDefined();
    await context.addCookies([{ ...cookie!, value: 'stale' }]);
    const refused = userPage.waitForResponse(
      (r) => r.url().endsWith('/copy-with-version') && r.status() === 401
    );
    await copy();
    await refused;
  } finally {
    await context.close();
    // Other journeys compare the whole library, which this database is shared with.
    if (promptId !== undefined) {
      expect((await page.request.delete(`/api/prompts/${promptId}`)).ok()).toBeTruthy();
    }
  }
});
