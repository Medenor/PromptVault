// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { createRegularUser, test } from '../e2e/fixtures/auth';
import { openPrompt, pane } from '../e2e/helpers/library';

/**
 * The library page is loaded without notes or long prompt texts (#357). Rows,
 * filters, sorting and bulk selection must not notice, and opening a prompt
 * must still show all of it.
 */

const WIDTHS = [
  { name: 'desktop', size: { width: 1440, height: 900 } },
  { name: 'mobile', size: { width: 390, height: 844 } },
];

async function createPrompt(
  page: Page,
  fields: { title: string; prompt: string; category?: string; tags?: string }
): Promise<number> {
  const response = await page.request.post('/api/prompts', { multipart: fields });
  expect(response.ok()).toBe(true);
  return ((await response.json()) as { prompt_id: number }).prompt_id;
}

for (const { name, size } of WIDTHS) {
  test(`badges, filters, sorting and bulk selection on a light list page (${name})`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    const narrow = size.width < 1024;
    const suffix = randomUUID().slice(0, 8);
    const category = `Page ${suffix}`;
    const tag = `page-${suffix}`;
    const ending = `ending ${suffix}`;
    const shared = `Zulu ${suffix}`;
    const long = `Alpha ${suffix}`;
    const plain = `Mike ${suffix}`;

    await page.goto('/');
    const reader = await createRegularUser(page);
    // Creation order is the reverse of the default newest-first order.
    const ids = [
      await createPrompt(page, { title: shared, prompt: 'short', category, tags: tag }),
      await createPrompt(page, { title: long, prompt: `${'long text '.repeat(300)}${ending}` }),
      await createPrompt(page, { title: plain, prompt: 'short' }),
    ];
    const grant = await page.request.post(`/api/prompts/${ids[0]}/shares`, {
      data: { identifier: reader.username, permission: 'read' },
    });
    expect(grant.ok()).toBe(true);

    const listed = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/prompts'
    );
    await page.reload();
    const body = (await (await listed).json()) as {
      prompts: Record<string, { prompt?: string; note?: string }>;
    };
    expect(body.prompts[String(ids[1])]).not.toHaveProperty('prompt');
    expect(body.prompts[String(ids[2])]).toHaveProperty('prompt', 'short');

    const rows = page.locator('#prompts-list .prompt-item').filter({ hasText: suffix });
    const row = (title: string) => rows.filter({ hasText: title });
    await expect(rows).toHaveText([new RegExp(plain), new RegExp(long), new RegExp(shared)]);
    await expect(row(shared).locator('.visibility-badge')).toHaveText(/Shared with 1/);
    await expect(row(long).locator('.visibility-badge')).toHaveText(/Private/);
    await expect(row(shared).locator('[data-category-pill]')).toHaveText(category);
    await expect(row(shared).locator('[data-tag-pill]')).toHaveText(tag);

    // The pane fetches the whole text the list left out.
    await openPrompt(page, long);
    await expect(pane(page)).toContainText(ending);
    if (narrow) await page.goBack();

    await page.locator('#sort-order').selectOption('title');
    await expect(rows).toHaveText([new RegExp(long), new RegExp(plain), new RegExp(shared)]);

    const suffixOfLists = narrow ? '-mobile' : '';
    for (const filter of [
      `#categories-list${suffixOfLists} [data-category="${category}"]`,
      `#tags-list${suffixOfLists} [data-tag="${tag}"]`,
    ]) {
      if (narrow) await page.locator('#filters-panel-toggle').click();
      await page.locator(filter).click();
      await expect(rows).toHaveText([new RegExp(shared)]);
      await expect(row(shared).locator('.visibility-badge')).toHaveText(/Shared with 1/);
      await page.locator(`#clear-all-filters-btn${suffixOfLists}`).click();
      await expect(rows).toHaveCount(3);
      if (narrow) await page.locator('#filters-panel-toggle').click();
    }

    await page.locator('#select-mode-btn').click();
    await row(long).locator('.prompt-checkbox').check();
    await row(plain).locator('.prompt-checkbox').check();
    await page.locator('#bulk-delete-btn').click();
    await page.locator('#confirm-bulk-delete-btn').click();
    await expect(rows).toHaveText([new RegExp(shared)]);

    await page.request.delete(`/api/prompts/${ids[0]}`);
  });
}
