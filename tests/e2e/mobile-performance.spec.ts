// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, type Page } from '@playwright/test';
import { test } from './fixtures/auth';
import { firstPromptRow, openFirstPrompt } from './helpers/library';

/**
 * SC-007: on a mid-tier mobile device, the prompt list view becomes
 * interactive within 3 seconds on a simulated 4G connection.
 *
 * Uses Chromium's CDP Network/Emulation domains to simulate "Regular 4G"
 * (per Chrome DevTools' own throttling presets: ~4Mb/s down, ~3Mb/s up,
 * 20ms latency) plus 4x CPU slowdown to approximate a mid-tier device,
 * since Playwright's WebKit/Firefox drivers expose no CDP equivalent.
 */
const REGULAR_4G = {
  offline: false,
  downloadThroughput: (4 * 1024 * 1024) / 8, // 4 Mb/s
  uploadThroughput: (3 * 1024 * 1024) / 8, // 3 Mb/s
  latency: 20,
};

async function throttleToRegular4G(page: Page): Promise<void> {
  const client = await page.context().newCDPSession(page);
  await client.send('Network.enable');
  await client.send('Network.emulateNetworkConditions', REGULAR_4G);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
}

test.describe('Mobile performance (SC-007)', () => {
  test.skip(
    ({ browserName }) => browserName !== 'chromium',
    'CDP network/CPU throttling is Chromium-only'
  );
  test.use({ viewport: { width: 390, height: 844 } });

  test('prompt list is interactive within 3s on simulated Regular 4G', async ({ page }) => {
    await throttleToRegular4G(page);

    const start = Date.now();
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const firstRow = firstPromptRow(page);
    await expect(firstRow).toBeVisible({ timeout: 3000 });

    // "Interactive" means a real control of the list responds to a tap,
    // not just that markup painted. The list is rebuilt once data arrives, so
    // wait for the client's row (it carries the date) before tapping.
    await expect(firstRow.locator('.row-date')).toBeVisible({ timeout: 3000 });
    await openFirstPrompt(page);

    const elapsedMs = Date.now() - start;
    expect(elapsedMs).toBeLessThanOrEqual(3000);
  });
});
