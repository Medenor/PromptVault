// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { test } from '../e2e/fixtures/auth';
import { createPrompt, deletePrompts, pane } from '../e2e/helpers/library';

test('a visited version history can be read offline', async ({ page, context }) => {
  const title = `Offline history ${randomUUID()}`;
  await page.goto('/', { waitUntil: 'networkidle' });
  const id = await createPrompt(page, title, 'The first wording.');
  try {
    const saved = await page.request.put(`/api/prompts/${id}`, {
      multipart: { title, prompt: 'The second wording.' },
    });
    expect(saved.ok()).toBeTruthy();
    // The worker controls, and so caches, only loads that follow its activation.
    await page.waitForFunction(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return Boolean(registration?.active) && (await caches.match('/')) !== undefined;
    });

    const reading = pane(page);
    const timeline = reading.getByRole('region', { name: 'Version history', exact: true });
    const diff = reading.getByRole('region', { name: 'Snapshot changes', exact: true });
    await page.goto(`/prompts/${id}?tab=history`, { waitUntil: 'networkidle' });
    await expect(diff.locator('ins')).toContainText('second');

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#offline-indicator')).toBeVisible();
    await expect(timeline.locator('[data-version-id]')).toHaveCount(2);
    await expect(diff.locator('del')).toContainText('first');
    await expect(diff.locator('ins')).toContainText('second');
  } finally {
    await context.setOffline(false);
    await deletePrompts(page, [id]);
  }
});
